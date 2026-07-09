const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1';

export class ApiError extends Error {
  constructor(code, message, statusCode, meta = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.statusCode = statusCode;
    this.meta = meta;
  }
}

function getAccessToken() {
  return window.__ACCESS_TOKEN__ || null;
}

async function request(path, options = {}) {
  const { method = 'GET', body, headers = {}, skipAuth = false } = options;

  const finalHeaders = { 'Content-Type': 'application/json', ...headers };

  if (!skipAuth) {
    const token = getAccessToken();
    if (token) finalHeaders.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: finalHeaders,
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (networkErr) {
    throw new ApiError('NETWORK_ERROR', 'Could not reach the server. Check your connection and try again.', 0);
  }

  let envelope;
  try {
    envelope = await response.json();
  } catch (parseErr) {
    throw new ApiError('INVALID_RESPONSE', 'The server returned an unexpected response.', response.status);
  }

  if (!envelope.success) {
    const { code, message } = envelope.error || {};
    throw new ApiError(code || 'UNKNOWN_ERROR', message || 'Something went wrong.', response.status, envelope.meta);
  }

  return { data: envelope.data, meta: envelope.meta };
}

export const apiClient = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  del: (path, options) => request(path, { ...options, method: 'DELETE' }),
};