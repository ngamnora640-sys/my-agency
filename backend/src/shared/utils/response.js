function success(data = null, meta = {}) {
  return { success: true, data, error: null, meta };
}

function error(code, message, meta = {}) {
  return { success: false, data: null, error: { code, message }, meta };
}

function paginationMeta(page, pageSize, total) {
  return { page, pageSize, total };
}

function sendSuccess(res, data = null, statusCode = 200, meta = {}) {
  return res.status(statusCode).json(success(data, meta));
}

function sendError(res, code, message, statusCode = 400, meta = {}) {
  return res.status(statusCode).json(error(code, message, meta));
}

module.exports = { success, error, paginationMeta, sendSuccess, sendError };