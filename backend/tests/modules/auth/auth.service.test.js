const authModel = require('../../../src/modules/auth/auth.model');
const notificationsService = require('../../../src/modules/notifications/notifications.service');
const { hashPassword, comparePassword } = require('../../../src/shared/utils/password');
const { signAccessToken, signRefreshToken, verifyRefreshToken } = require('../../../src/shared/utils/jwt');
const { issueOtp, verifyOtp } = require('../../../src/shared/utils/otp');
const { AppError } = require('../../../src/shared/middleware/errorHandler');

jest.mock('../../../src/modules/auth/auth.model');
jest.mock('../../../src/modules/notifications/notifications.service');
jest.mock('../../../src/shared/utils/password');
jest.mock('../../../src/shared/utils/jwt');
jest.mock('../../../src/shared/utils/otp');

const authService = require('../../../src/modules/auth/auth.service');

function makeUser(overrides = {}) {
  return {
    id: 'user-1',
    phone: '+237670000000',
    full_name: 'Test Passenger',
    role: 'passenger',
    agency_id: null,
    password_hash: 'hashed-password',
    phone_verified: true,
    is_active: true,
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  signAccessToken.mockReturnValue('access-token');
  signRefreshToken.mockReturnValue('refresh-token');
});

describe('auth.service.register', () => {
  it('creates a passenger, sends an OTP, and returns the unverified user (happy path)', async () => {
    authModel.findUserByPhone.mockResolvedValue(null);
    hashPassword.mockResolvedValue('hashed-password');
    authModel.insertUser.mockResolvedValue({
      id: 'user-1',
      phone: '+237670000000',
      full_name: 'Test Passenger',
      role: 'passenger',
      phone_verified: false,
    });
    issueOtp.mockResolvedValue({ code: '123456', ttlSeconds: 300 });

    const result = await authService.register({
      phone: '+237670000000',
      password: 'password123',
      fullName: 'Test Passenger',
    });

    expect(authModel.insertUser).toHaveBeenCalledWith({
      phone: '+237670000000',
      passwordHash: 'hashed-password',
      fullName: 'Test Passenger',
      role: 'passenger',
    });
    expect(notificationsService.sendOtpSms).toHaveBeenCalledWith('+237670000000', '123456', 300);
    expect(result.phoneVerified).toBe(false);
  });

  it('throws PHONE_ALREADY_REGISTERED when the phone is already taken (failure path)', async () => {
    authModel.findUserByPhone.mockResolvedValue(makeUser());

    await expect(
      authService.register({ phone: '+237670000000', password: 'password123', fullName: 'X' })
    ).rejects.toMatchObject({ code: 'PHONE_ALREADY_REGISTERED', statusCode: 409 });

    expect(authModel.insertUser).not.toHaveBeenCalled();
  });
});

describe('auth.service.verifyOtpAndLogin', () => {
  it('activates the account and returns tokens on a correct code (happy path)', async () => {
    const user = makeUser({ phone_verified: false });
    authModel.findUserByPhone.mockResolvedValue(user);
    verifyOtp.mockResolvedValue('ok');
    authModel.markPhoneVerified.mockResolvedValue();
    authModel.insertRefreshToken.mockResolvedValue();

    const result = await authService.verifyOtpAndLogin({ phone: user.phone, code: '123456' });

    expect(authModel.markPhoneVerified).toHaveBeenCalledWith(user.id);
    expect(result.accessToken).toBe('access-token');
    expect(result.refreshToken).toBe('refresh-token');
    expect(result.user.phone).toBe(user.phone);
  });

  it('throws OTP_INVALID on an incorrect code (failure path)', async () => {
    const user = makeUser({ phone_verified: false });
    authModel.findUserByPhone.mockResolvedValue(user);
    verifyOtp.mockResolvedValue('invalid');

    await expect(
      authService.verifyOtpAndLogin({ phone: user.phone, code: '000000' })
    ).rejects.toMatchObject({ code: 'OTP_INVALID', statusCode: 400 });

    expect(authModel.markPhoneVerified).not.toHaveBeenCalled();
  });

  it('throws OTP_TOO_MANY_ATTEMPTS after too many incorrect codes', async () => {
    const user = makeUser({ phone_verified: false });
    authModel.findUserByPhone.mockResolvedValue(user);
    verifyOtp.mockResolvedValue('too_many_attempts');

    await expect(
      authService.verifyOtpAndLogin({ phone: user.phone, code: '000000' })
    ).rejects.toMatchObject({ code: 'OTP_TOO_MANY_ATTEMPTS', statusCode: 429 });
  });
});

describe('auth.service.login', () => {
  it('returns tokens for a verified, active user with correct credentials (happy path)', async () => {
    const user = makeUser();
    authModel.findUserByPhone.mockResolvedValue(user);
    comparePassword.mockResolvedValue(true);
    authModel.insertRefreshToken.mockResolvedValue();

    const result = await authService.login({ phone: user.phone, password: 'password123' });

    expect(result.accessToken).toBe('access-token');
    expect(result.user.role).toBe('passenger');
  });

  it('throws INVALID_CREDENTIALS on wrong password (failure path)', async () => {
    const user = makeUser();
    authModel.findUserByPhone.mockResolvedValue(user);
    comparePassword.mockResolvedValue(false);

    await expect(
      authService.login({ phone: user.phone, password: 'wrong-password' })
    ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS', statusCode: 401 });
  });

  it('throws INVALID_CREDENTIALS when the phone is not registered (does not leak existence)', async () => {
    authModel.findUserByPhone.mockResolvedValue(null);

    await expect(
      authService.login({ phone: '+237699999999', password: 'password123' })
    ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS', statusCode: 401 });
  });

  it('throws PHONE_NOT_VERIFIED for an unverified passenger', async () => {
    const user = makeUser({ phone_verified: false });
    authModel.findUserByPhone.mockResolvedValue(user);

    await expect(
      authService.login({ phone: user.phone, password: 'password123' })
    ).rejects.toMatchObject({ code: 'PHONE_NOT_VERIFIED', statusCode: 403 });

    expect(comparePassword).not.toHaveBeenCalled();
  });

  it('does not require phone_verified for staff/superadmin roles', async () => {
    const staff = makeUser({ role: 'agency_staff', agency_id: 'agency-1', phone_verified: false });
    authModel.findUserByPhone.mockResolvedValue(staff);
    comparePassword.mockResolvedValue(true);
    authModel.insertRefreshToken.mockResolvedValue();

    const result = await authService.login({ phone: staff.phone, password: 'password123' });

    expect(result.user.role).toBe('agency_staff');
  });

  it('throws ACCOUNT_DISABLED for a deactivated account', async () => {
    const user = makeUser({ is_active: false });
    authModel.findUserByPhone.mockResolvedValue(user);

    await expect(
      authService.login({ phone: user.phone, password: 'password123' })
    ).rejects.toMatchObject({ code: 'ACCOUNT_DISABLED', statusCode: 403 });
  });
});

describe('auth.service.refresh', () => {
  it('rotates the refresh token on a valid, unrevoked token (happy path)', async () => {
    const user = makeUser();
    verifyRefreshToken.mockReturnValue({ sub: user.id, role: user.role, agencyId: user.agency_id });
    authModel.findValidRefreshToken.mockResolvedValue({ id: 'rt-1' });
    authModel.revokeRefreshTokenById.mockResolvedValue();
    authModel.findUserById.mockResolvedValue(user);
    authModel.insertRefreshToken.mockResolvedValue();

    const tokens = await authService.refresh('some-refresh-token');

    expect(authModel.revokeRefreshTokenById).toHaveBeenCalledWith('rt-1');
    expect(tokens.accessToken).toBe('access-token');
  });

  it('throws INVALID_REFRESH_TOKEN when the JWT itself fails verification (failure path)', async () => {
    verifyRefreshToken.mockImplementation(() => {
      throw new Error('jwt expired');
    });

    await expect(authService.refresh('bad-token')).rejects.toMatchObject({
      code: 'INVALID_REFRESH_TOKEN',
      statusCode: 401,
    });
  });

  it('throws INVALID_REFRESH_TOKEN when the token was already rotated/revoked', async () => {
    verifyRefreshToken.mockReturnValue({ sub: 'user-1', role: 'passenger', agencyId: null });
    authModel.findValidRefreshToken.mockResolvedValue(null);

    await expect(authService.refresh('already-used-token')).rejects.toMatchObject({
      code: 'INVALID_REFRESH_TOKEN',
      statusCode: 401,
    });
  });
});

describe('auth.service.createStaffAccount', () => {
  it('creates a pre-verified staff account tied to the given agency (happy path)', async () => {
    authModel.findUserByPhone.mockResolvedValue(null);
    hashPassword.mockResolvedValue('hashed-password');
    authModel.insertStaffUser.mockResolvedValue({
      id: 'user-2',
      phone: '+237670000001',
      full_name: 'Staff Member',
      role: 'agency_staff',
      agency_id: 'agency-1',
    });

    const result = await authService.createStaffAccount({
      phone: '+237670000001',
      password: 'password123',
      fullName: 'Staff Member',
      role: 'agency_staff',
      agencyId: 'agency-1',
    });

    expect(authModel.insertStaffUser).toHaveBeenCalledWith({
      phone: '+237670000001',
      passwordHash: 'hashed-password',
      fullName: 'Staff Member',
      role: 'agency_staff',
      agencyId: 'agency-1',
    });
    expect(result.agencyId).toBe('agency-1');
  });

  it('throws PHONE_ALREADY_REGISTERED when the phone is already taken (failure path)', async () => {
    authModel.findUserByPhone.mockResolvedValue(makeUser());

    await expect(
      authService.createStaffAccount({
        phone: '+237670000000',
        password: 'password123',
        fullName: 'Staff Member',
        role: 'agency_staff',
        agencyId: 'agency-1',
      })
    ).rejects.toMatchObject({ code: 'PHONE_ALREADY_REGISTERED', statusCode: 409 });

    expect(authModel.insertStaffUser).not.toHaveBeenCalled();
  });
});

describe('auth.service.resetPassword', () => {
  it('updates the password and revokes all sessions on a valid code (happy path)', async () => {
    const user = makeUser();
    authModel.findUserByPhone.mockResolvedValue(user);
    verifyOtp.mockResolvedValue('ok');
    hashPassword.mockResolvedValue('new-hashed-password');
    authModel.updatePasswordHash.mockResolvedValue();
    authModel.revokeAllRefreshTokensForUser.mockResolvedValue();

    const result = await authService.resetPassword({
      phone: user.phone,
      code: '123456',
      newPassword: 'newpassword123',
    });

    expect(authModel.updatePasswordHash).toHaveBeenCalledWith(user.id, 'new-hashed-password');
    expect(authModel.revokeAllRefreshTokensForUser).toHaveBeenCalledWith(user.id);
    expect(result.reset).toBe(true);
  });

  it('throws OTP_INVALID on a wrong/expired code (failure path)', async () => {
    const user = makeUser();
    authModel.findUserByPhone.mockResolvedValue(user);
    verifyOtp.mockResolvedValue('expired');

    await expect(
      authService.resetPassword({ phone: user.phone, code: '000000', newPassword: 'newpassword123' })
    ).rejects.toMatchObject({ code: 'OTP_INVALID', statusCode: 400 });

    expect(authModel.updatePasswordHash).not.toHaveBeenCalled();
  });
});
