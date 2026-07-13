const authModel = require('./auth.model');
const notificationsService = require('../notifications/notifications.service');
const { hashPassword, comparePassword } = require('../../shared/utils/password');
const { signAccessToken, signRefreshToken, verifyRefreshToken } = require('../../shared/utils/jwt');
const { issueOtp, verifyOtp: checkOtp } = require('../../shared/utils/otp');
const { AppError } = require('../../shared/middleware/errorHandler');
const { REFRESH_TOKEN_TTL_DAYS, ROLES } = require('../../config/constants');

function toPublicUser(user) {
  return {
    id: user.id,
    phone: user.phone,
    fullName: user.full_name,
    role: user.role,
    agencyId: user.agency_id,
  };
}

function buildTokenPair(user) {
  const claims = { id: user.id, role: user.role, agencyId: user.agency_id };
  return {
    accessToken: signAccessToken(claims),
    refreshToken: signRefreshToken(claims),
  };
}

async function issueAndStoreTokens(user) {
  const tokens = buildTokenPair(user);
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  await authModel.insertRefreshToken(user.id, tokens.refreshToken, expiresAt);
  return tokens;
}

// --- POST /auth/register (passenger self-registration only, api-contracts.md) ---
async function register({ phone, password, fullName }) {
  const existing = await authModel.findUserByPhone(phone);
  if (existing) {
    throw new AppError('PHONE_ALREADY_REGISTERED', 'This phone number is already registered', 409);
  }

  const passwordHash = await hashPassword(password);
  const user = await authModel.insertUser({
    phone,
    passwordHash,
    fullName,
    role: ROLES.PASSENGER,
  });

  const { code, ttlSeconds } = await issueOtp(phone);
  await notificationsService.sendOtpSms(phone, code, ttlSeconds);

  return {
    id: user.id,
    phone: user.phone,
    fullName: user.full_name,
    role: user.role,
    phoneVerified: user.phone_verified,
  };
}

// Called by agencies.service.js (never directly from agencies.model.js — see
// architecture.md's module-boundary rule) when a superadmin provisions a staff
// account. Pre-verified, no OTP step, per api-contracts.md's Auth section.
async function createStaffAccount({ phone, password, fullName, role, agencyId }) {
  const existing = await authModel.findUserByPhone(phone);
  if (existing) {
    throw new AppError('PHONE_ALREADY_REGISTERED', 'This phone number is already registered', 409);
  }

  const passwordHash = await hashPassword(password);
  const user = await authModel.insertStaffUser({ phone, passwordHash, fullName, role, agencyId });

  return toPublicUser(user);
}

// --- POST /auth/resend-otp ---
async function resendOtp(phone) {
  const user = await authModel.findUserByPhone(phone);
  if (!user) {
    throw new AppError('USER_NOT_FOUND', 'No account found for this phone number', 404);
  }
  if (user.phone_verified) {
    throw new AppError('ALREADY_VERIFIED', 'This phone number is already verified', 400);
  }

  const { code, ttlSeconds } = await issueOtp(phone);
  await notificationsService.sendOtpSms(phone, code, ttlSeconds);
  return { sent: true };
}

// --- POST /auth/verify-otp (also logs the user in, per api-contracts.md) ---
async function verifyOtpAndLogin({ phone, code }) {
  const user = await authModel.findUserByPhone(phone);
  if (!user) {
    throw new AppError('USER_NOT_FOUND', 'No account found for this phone number', 404);
  }
  if (user.phone_verified) {
    throw new AppError('ALREADY_VERIFIED', 'This phone number is already verified', 400);
  }

  const result = await checkOtp(phone, code);
  if (result === 'expired') {
    throw new AppError('OTP_EXPIRED', 'The verification code has expired. Request a new one.', 400);
  }
  if (result === 'too_many_attempts') {
    throw new AppError('OTP_TOO_MANY_ATTEMPTS', 'Too many incorrect attempts. Request a new code.', 429);
  }
  if (result === 'invalid') {
    throw new AppError('OTP_INVALID', 'Incorrect verification code', 400);
  }

  await authModel.markPhoneVerified(user.id);
  const verifiedUser = { ...user, phone_verified: true };
  const tokens = await issueAndStoreTokens(verifiedUser);

  return { user: toPublicUser(verifiedUser), ...tokens };
}

// --- POST /auth/login (all roles, per api-contracts.md) ---
async function login({ phone, password }) {
  const user = await authModel.findUserByPhone(phone);
  if (!user) {
    throw new AppError('INVALID_CREDENTIALS', 'Incorrect phone number or password', 401);
  }
  if (!user.is_active) {
    throw new AppError('ACCOUNT_DISABLED', 'This account has been disabled', 403);
  }
  // PHONE_NOT_VERIFIED applies to passengers only — staff/superadmin accounts are
  // provisioned pre-verified (api-contracts.md).
  if (user.role === ROLES.PASSENGER && !user.phone_verified) {
    throw new AppError('PHONE_NOT_VERIFIED', 'Please verify your phone number before logging in', 403);
  }

  const passwordMatches = await comparePassword(password, user.password_hash);
  if (!passwordMatches) {
    throw new AppError('INVALID_CREDENTIALS', 'Incorrect phone number or password', 401);
  }

  const tokens = await issueAndStoreTokens(user);
  return { user: toPublicUser(user), ...tokens };
}

// --- POST /auth/refresh ---
// Takes the raw refresh token string; the controller is responsible for reading it
// from the cookie (web) or request body (mobile) per api-contracts.md's platform rule.
async function refresh(rawRefreshToken) {
  let payload;
  try {
    payload = verifyRefreshToken(rawRefreshToken);
  } catch (err) {
    throw new AppError('INVALID_REFRESH_TOKEN', 'Invalid or expired refresh token', 401);
  }

  const stored = await authModel.findValidRefreshToken(payload.sub, rawRefreshToken);
  if (!stored) {
    throw new AppError('INVALID_REFRESH_TOKEN', 'Refresh token not recognized or already revoked', 401);
  }

  // Rotate: revoke the old one, issue a new pair.
  await authModel.revokeRefreshTokenById(stored.id);

  const user = await authModel.findUserById(payload.sub);
  if (!user || !user.is_active) {
    throw new AppError('ACCOUNT_DISABLED', 'This account is no longer active', 403);
  }

  return issueAndStoreTokens(user);
}

// --- POST /auth/logout ---
async function logout(rawRefreshToken) {
  await authModel.revokeRefreshTokenByRawToken(rawRefreshToken);
  return { loggedOut: true };
}

// --- POST /auth/forgot-password ---
async function forgotPassword(phone) {
  const user = await authModel.findUserByPhone(phone);
  // Deliberately does not reveal whether the phone exists, per api-contracts.md.
  if (user) {
    const { code, ttlSeconds } = await issueOtp(phone);
    await notificationsService.sendOtpSms(phone, code, ttlSeconds);
  }
  return { sent: true };
}

// --- POST /auth/reset-password ---
async function resetPassword({ phone, code, newPassword }) {
  const user = await authModel.findUserByPhone(phone);
  if (!user) {
    throw new AppError('OTP_INVALID', 'Incorrect or expired verification code', 400);
  }

  const result = await checkOtp(phone, code);
  if (result !== 'ok') {
    throw new AppError('OTP_INVALID', 'Incorrect or expired verification code', 400);
  }

  const passwordHash = await hashPassword(newPassword);
  await authModel.updatePasswordHash(user.id, passwordHash);
  await authModel.revokeAllRefreshTokensForUser(user.id);

  return { reset: true };
}

module.exports = {
  register,
  createStaffAccount,
  resendOtp,
  verifyOtpAndLogin,
  login,
  refresh,
  logout,
  forgotPassword,
  resetPassword,
};
