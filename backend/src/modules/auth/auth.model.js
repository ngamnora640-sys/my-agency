const crypto = require('crypto');
const { query } = require('../../shared/db/pool');

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function findUserByPhone(phone) {
  const { rows } = await query('SELECT * FROM users WHERE phone = $1', [phone]);
  return rows[0] || null;
}

async function findUserById(id) {
  const { rows } = await query('SELECT * FROM users WHERE id = $1', [id]);
  return rows[0] || null;
}

async function insertUser({ phone, passwordHash, fullName, role }) {
  const { rows } = await query(
    `INSERT INTO users (phone, password_hash, full_name, role, phone_verified)
     VALUES ($1, $2, $3, $4, FALSE)
     RETURNING id, phone, full_name, role, phone_verified, agency_id, created_at`,
    [phone, passwordHash, fullName, role]
  );
  return rows[0];
}

// Staff/superadmin accounts are provisioned pre-verified (no OTP step) — see
// api-contracts.md's Auth section and workflows.md §7 (agency onboarding).
async function insertStaffUser({ phone, passwordHash, fullName, role, agencyId }) {
  const { rows } = await query(
    `INSERT INTO users (phone, password_hash, full_name, role, agency_id, phone_verified)
     VALUES ($1, $2, $3, $4, $5, TRUE)
     RETURNING id, phone, full_name, role, agency_id, phone_verified, created_at`,
    [phone, passwordHash, fullName, role, agencyId]
  );
  return rows[0];
}

async function markPhoneVerified(userId) {
  await query('UPDATE users SET phone_verified = TRUE, updated_at = now() WHERE id = $1', [userId]);
}

async function updatePasswordHash(userId, passwordHash) {
  await query('UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2', [passwordHash, userId]);
}

async function insertRefreshToken(userId, refreshToken, expiresAt) {
  const tokenHash = hashToken(refreshToken);
  await query(
    'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [userId, tokenHash, expiresAt]
  );
}

async function findValidRefreshToken(userId, refreshToken) {
  const tokenHash = hashToken(refreshToken);
  const { rows } = await query(
    `SELECT * FROM refresh_tokens
     WHERE user_id = $1 AND token_hash = $2 AND revoked_at IS NULL AND expires_at > now()`,
    [userId, tokenHash]
  );
  return rows[0] || null;
}

async function revokeRefreshTokenById(id) {
  await query('UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1', [id]);
}

async function revokeRefreshTokenByRawToken(refreshToken) {
  const tokenHash = hashToken(refreshToken);
  await query(
    'UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL',
    [tokenHash]
  );
}

async function revokeAllRefreshTokensForUser(userId) {
  await query(
    'UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
    [userId]
  );
}

module.exports = {
  findUserByPhone,
  findUserById,
  insertUser,
  insertStaffUser,
  markPhoneVerified,
  updatePasswordHash,
  insertRefreshToken,
  findValidRefreshToken,
  revokeRefreshTokenById,
  revokeRefreshTokenByRawToken,
  revokeAllRefreshTokensForUser,
};
