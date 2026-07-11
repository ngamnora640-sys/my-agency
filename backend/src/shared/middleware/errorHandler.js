const { sendError } = require('../utils/response');
const logger = require('../utils/logger');

class AppError extends Error {
  constructor(code, message, statusCode = 400, meta = {}) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.meta = meta;
  }
}

const UNKNOWN_ERROR_CODE = 'INTERNAL_SERVER_ERROR';

function errorHandler(err, req, res, next) {
  const requestId = req.id || req.headers['x-request-id'] || null;

  if (err instanceof AppError) {
    logger.warn({ requestId, route: req.originalUrl, code: err.code, message: err.message });
    return sendError(res, err.code, err.message, err.statusCode, err.meta);
  }

  logger.error({ requestId, route: req.originalUrl, message: err.message, stack: err.stack });
  return sendError(res, UNKNOWN_ERROR_CODE, 'Something went wrong on our end. Please try again.', 500);
}

module.exports = { errorHandler, AppError };
