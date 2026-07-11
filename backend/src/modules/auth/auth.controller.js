javascriptconst authService = require('./auth.service');
const { sendSuccess } = require('../../shared/utils/response');
const { AppError } = require('../../shared/middleware/errorHandler');
const { REFRESH_TOKEN_TTL_DAYS } = require('../../config/constants');

const REFRESH_COOKIE_NAME = 'refreshToken';
const REFRESH_COOKIE_MAX_AGE_MS = REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;

// api-contracts.md: refresh token is an httpOnly/secure/sameSite=strict cookie on
// web, JSON body on mobile, switched on the required X-Client-Platform header.
function isMobile(req) {
  return req.headers['x-client-platform'] === 'mobile';
}

function setRefreshCookie(res, refreshToken) {
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
  });
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME);
}

// Shared by verify-otp and login responses: puts the refresh token in the cookie
// (web) or the JSON body (mobile), access token always in the JSON body.
function respondWithSession(req, res, statusCode, { user, accessToken, refreshToken }) {
  if (isMobile(req)) {
    return sendSuccess(res, { user, accessToken, refreshToken }, statusCode);
  }
  setRefreshCookie(res, refreshToken);
  return sendSuccess(res, { user, accessToken }, statusCode);
}

function getRawRefreshToken(req) {
  if (isMobile(req)) {
    return req.body.refreshToken;
  }
  return req.cookies ? req.cookies[REFRESH_COOKIE_NAME] : undefined;
}

async function register(req, res, next) {
  try {
    const user = await authService.register(req.body);
    return sendSuccess(res, { user }, 201);
  } catch (err) {
    return next(err);
  }
}

async function resendOtp(req, res, next) {
  try {
    const result = await authService.resendOtp(req.body.phone);
    return sendSuccess(res, result);
  } catch (err) {
    return next(err);
  }
}

async function verifyOtp(req, res, next) {
  try {
    const result = await authService.verifyOtpAndLogin(req.body);
    return respondWithSession(req, res, 200, result);
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const result = await authService.login(req.body);
    return respondWithSession(req, res, 200, result);
  } catch (err) {
    return next(err);
  }
}

async function refresh(req, res, next) {
  try {
    const rawRefreshToken = getRawRefreshToken(req);
    if (!rawRefreshToken) {
      throw new AppError('INVALID_REFRESH_TOKEN', 'No refresh token supplied', 401);
    }
    const tokens = await authService.refresh(rawRefreshToken);

    if (isMobile(req)) {
      return sendSuccess(res, { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken });
    }
    setRefreshCookie(res, tokens.refreshToken);
    return sendSuccess(res, { accessToken: tokens.accessToken });
  } catch (err) {
    return next(err);
  }
}

async function logout(req, res, next) {
  try {
    const rawRefreshToken = getRawRefreshToken(req);
    const result = rawRefreshToken
      ? await authService.logout(rawRefreshToken)
      : { loggedOut: true };

    if (!isMobile(req)) {
      clearRefreshCookie(res);
    }
    return sendSuccess(res, result);
  } catch (err) {
    return next(err);
  }
}

async function forgotPassword(req, res, next) {
  try {
    const result = await authService.forgotPassword(req.body.phone);
    return sendSuccess(res, result);
  } catch (err) {
    return next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    const result = await authService.resetPassword(req.body);
    return sendSuccess(res, result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  register,
  resendOtp,
  verifyOtp,
  login,
  refresh,
  logout,
  forgotPassword,
  resetPassword,
};