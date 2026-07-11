module.exports = {
  SEAT_LOCK_TTL_SECONDS: Number(process.env.SEAT_LOCK_TTL_SECONDS || 600),
  CANCELLATION_WINDOW_HOURS: Number(process.env.CANCELLATION_WINDOW_HOURS || 3),
  COMMISSION_RATE: Number(process.env.COMMISSION_RATE || 0.1),
  ACCESS_TOKEN_TTL_MINUTES: Number(process.env.ACCESS_TOKEN_TTL_MINUTES || 15),
  REFRESH_TOKEN_TTL_DAYS: Number(process.env.REFRESH_TOKEN_TTL_DAYS || 30),
  OTP_TTL_SECONDS: Number(process.env.OTP_TTL_SECONDS || 300),
  OTP_MAX_ATTEMPTS: Number(process.env.OTP_MAX_ATTEMPTS || 5),
  BCRYPT_SALT_ROUNDS: Number(process.env.BCRYPT_SALT_ROUNDS || 12),
  CURRENCY: 'XAF',
  ROLES: { PASSENGER: 'passenger', AGENCY_STAFF: 'agency_staff', SUPERADMIN: 'superadmin' },
  BOOKING_STATUS: { PENDING: 'pending', CONFIRMED: 'confirmed', CANCELLED: 'cancelled', EXPIRED: 'expired' },
  SEAT_STATUS: { AVAILABLE: 'available', HELD: 'held', SOLD: 'sold', BLOCKED: 'blocked' },
};
