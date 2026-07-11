const rateLimit = require('express-rate-limit');
const { AppError } = require('./errorHandler');

// api-contracts.md: auth endpoints are "rate limited, keyed by phone + IP."
// windowMs/max are intentionally generous placeholders — tune once real traffic
// patterns are known; kept here (not inline in a route file) so there's one place
// to adjust, consistent with code-standards.md's no-magic-numbers-in-services rule.
function authRateLimiter({ windowMs = 15 * 60 * 1000, max = 10 } = {}) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const phone = req.body && req.body.phone ? String(req.body.phone) : 'unknown';
      return `${req.ip}:${phone}`;
    },
    handler: (req, res, next) => {
      next(new AppError('RATE_LIMITED', 'Too many attempts. Please try again later.', 429));
    },
  });
}

module.exports = { authRateLimiter };
