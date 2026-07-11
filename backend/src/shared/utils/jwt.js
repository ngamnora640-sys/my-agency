const jwt = require('jsonwebtoken');
const { ACCESS_TOKEN_TTL_MINUTES, REFRESH_TOKEN_TTL_DAYS } = require('../../config/constants');

// Claims match architecture.md's "Multi-role access control": role and, for staff,
// agency_id are baked into the access token so roleGuard reads from the verified
// token, never from a request body or query param.
function signAccessToken({ id, role, agencyId }) {
  return jwt.sign(
    { sub: id, role, agencyId: agencyId || null },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: `${ACCESS_TOKEN_TTL_MINUTES}m` }
  );
}

function signRefreshToken({ id, role, agencyId }) {
  return jwt.sign(
    { sub: id, role, agencyId: agencyId || null },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: `${REFRESH_TOKEN_TTL_DAYS}d` }
  );
}

function verifyAccessToken(token) {
  return jwt.verify(token, process.env.JWT_ACCESS_SECRET);
}

function verifyRefreshToken(token) {
  return jwt.verify(token, process.env.JWT_REFRESH_SECRET);
}

module.exports = {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
};
