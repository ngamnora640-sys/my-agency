// Shape is fixed by code-standards.md — success and error responses both always
// carry all four keys (data:null on error, error:null on success), never a subset.

function sendSuccess(res, data = null, statusCode = 200, meta = {}) {
  return res.status(statusCode).json({
    success: true,
    data,
    error: null,
    meta,
  });
}

function sendError(res, code, message, statusCode = 400, meta = {}) {
  return res.status(statusCode).json({
    success: false,
    data: null,
    error: { code, message },
    meta,
  });
}

module.exports = { sendSuccess, sendError };
