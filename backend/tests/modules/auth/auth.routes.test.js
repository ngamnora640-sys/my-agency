const request = require('supertest');
const express = require('express');
const cookieParser = require('cookie-parser');

jest.mock('../../../src/modules/auth/auth.service');
const authService = require('../../../src/modules/auth/auth.service');

const authRoutes = require('../../../src/modules/auth/auth.routes');
const { errorHandler } = require('../../../src/shared/middleware/errorHandler');

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/v1/auth', authRoutes);
  app.use(errorHandler);
  return app;
}

const app = buildApp();

beforeEach(() => {
  jest.clearAllMocks();
});

describe('POST /api/v1/auth/register', () => {
  it('happy path: 201 with the new user on valid input', async () => {
    authService.register.mockResolvedValue({
      id: 'user-1',
      phone: '+237670000000',
      fullName: 'Test Passenger',
      role: 'passenger',
      phoneVerified: false,
    });

    const res = await request(app).post('/api/v1/auth/register').send({
      phone: '+237670000000',
      password: 'password123',
      fullName: 'Test Passenger',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.error).toBeNull();
    expect(res.body.data.user.phone).toBe('+237670000000');
  });

  it('failure path: 422 VALIDATION_ERROR on a malformed phone number', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      phone: 'not-a-phone',
      password: 'password123',
      fullName: 'Test Passenger',
    });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(authService.register).not.toHaveBeenCalled();
  });
});

describe('POST /api/v1/auth/login', () => {
  it('happy path: 200 with user + accessToken, sets refresh cookie on web', async () => {
    authService.login.mockResolvedValue({
      user: { id: 'user-1', phone: '+237670000000', fullName: 'Test', role: 'passenger', agencyId: null },
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
    });

    const res = await request(app).post('/api/v1/auth/login').send({
      phone: '+237670000000',
      password: 'password123',
    });

    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBe('access-token');
    expect(res.body.data.refreshToken).toBeUndefined(); // web: token goes in cookie, not body
    expect(res.headers['set-cookie']).toBeDefined();
    expect(res.headers['set-cookie'][0]).toMatch(/refreshToken=refresh-token/);
    expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly/);
  });

  it('happy path (mobile): refresh token returned in body instead of cookie', async () => {
    authService.login.mockResolvedValue({
      user: { id: 'user-1', phone: '+237670000000', fullName: 'Test', role: 'passenger', agencyId: null },
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
    });

    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Client-Platform', 'mobile')
      .send({ phone: '+237670000000', password: 'password123' });

    expect(res.status).toBe(200);
    expect(res.body.data.refreshToken).toBe('refresh-token');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('failure path: 401 INVALID_CREDENTIALS surfaces from the service', async () => {
    const { AppError } = require('../../../src/shared/middleware/errorHandler');
    authService.login.mockRejectedValue(new AppError('INVALID_CREDENTIALS', 'Incorrect phone number or password', 401));

    const res = await request(app).post('/api/v1/auth/login').send({
      phone: '+237670000000',
      password: 'wrong-password',
    });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });
});

describe('POST /api/v1/auth/verify-otp', () => {
  it('happy path: 200 with tokens on correct code', async () => {
    authService.verifyOtpAndLogin.mockResolvedValue({
      user: { id: 'user-1', phone: '+237670000000', fullName: 'Test', role: 'passenger', agencyId: null },
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
    });

    const res = await request(app).post('/api/v1/auth/verify-otp').send({
      phone: '+237670000000',
      code: '123456',
    });

    expect(res.status).toBe(200);
    expect(res.body.data.user.phone).toBe('+237670000000');
  });

  it('failure path: 422 VALIDATION_ERROR when code is not 6 digits', async () => {
    const res = await request(app).post('/api/v1/auth/verify-otp').send({
      phone: '+237670000000',
      code: '123',
    });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(authService.verifyOtpAndLogin).not.toHaveBeenCalled();
  });
});

describe('POST /api/v1/auth/refresh', () => {
  it('happy path (web): reads refresh token from cookie, sets a new one', async () => {
    authService.refresh.mockResolvedValue({ accessToken: 'new-access', refreshToken: 'new-refresh' });

    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', ['refreshToken=old-refresh-token'])
      .send({});

    expect(res.status).toBe(200);
    expect(authService.refresh).toHaveBeenCalledWith('old-refresh-token');
    expect(res.body.data.accessToken).toBe('new-access');
    expect(res.headers['set-cookie'][0]).toMatch(/refreshToken=new-refresh/);
  });

  it('failure path: 401 INVALID_REFRESH_TOKEN when no token is supplied at all', async () => {
    const res = await request(app).post('/api/v1/auth/refresh').send({});

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_REFRESH_TOKEN');
    expect(authService.refresh).not.toHaveBeenCalled();
  });
});

describe('POST /api/v1/auth/logout', () => {
  it('happy path (web): revokes token and clears the cookie', async () => {
    authService.logout.mockResolvedValue({ loggedOut: true });

    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', ['refreshToken=some-token'])
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.data.loggedOut).toBe(true);
    expect(res.headers['set-cookie'][0]).toMatch(/refreshToken=;/);
  });

  it('does not error when no refresh token is present (idempotent logout)', async () => {
    const res = await request(app).post('/api/v1/auth/logout').send({});

    expect(res.status).toBe(200);
    expect(res.body.data.loggedOut).toBe(true);
    expect(authService.logout).not.toHaveBeenCalled();
  });
});

describe('POST /api/v1/auth/forgot-password', () => {
  it('always returns 200 { sent: true }, never leaking whether the phone exists', async () => {
    authService.forgotPassword.mockResolvedValue({ sent: true });

    const res = await request(app).post('/api/v1/auth/forgot-password').send({ phone: '+237670000000' });

    expect(res.status).toBe(200);
    expect(res.body.data.sent).toBe(true);
  });

  it('failure path: 422 VALIDATION_ERROR on missing phone', async () => {
    const res = await request(app).post('/api/v1/auth/forgot-password').send({});

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
