const { AppError } = require('./errorHandler');

// Must run after authGuard. Only checks req.user (set from the verified token) —
// never a client-supplied role/agencyId, per code-standards.md/architecture.md.
function roleGuard(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError('UNAUTHENTICATED', 'Not authenticated', 401));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError('FORBIDDEN', 'You do not have permission to perform this action', 403));
    }
    return next();
  };
}

module.exports = { roleGuard };
