const { verifyAccessToken } = require('../utils/jwt');
const { AppError } = require('./errorHandler');

// Reads role/agencyId from the verified token only — never from the request body
// or query params, per architecture.md's "Multi-role access control" rule.
function authGuard(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return next(new AppError('UNAUTHENTICATED', 'Missing or malformed Authorization header', 401));
  }

  try {
    const payload = verifyAccessToken(token);
    req.user = {
      id: payload.sub,
      role: payload.role,
      agencyId: payload.agencyId,
    };
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new AppError('TOKEN_EXPIRED', 'Access token has expired', 401));
    }
    return next(new AppError('UNAUTHENTICATED', 'Invalid access token', 401));
  }
}

module.exports = { authGuard };
