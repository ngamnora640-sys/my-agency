const REDACTED = '[REDACTED]';

const SENSITIVE_KEYS = new Set([
  'cardNumber', 'cvv', 'phone', 'phoneNumber', 'momoNumber',
  'password', 'token', 'accessToken', 'refreshToken', 'rawPayload',
]);

function redact(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(redact);
  const out = {};
  for (const [key, value] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(key)) out[key] = REDACTED;
    else if (typeof value === 'object' && value !== null) out[key] = redact(value);
    else out[key] = value;
  }
  return out;
}

function write(level, payload) {
  const isProduction = process.env.NODE_ENV === 'production';
  if (level === 'debug' && isProduction) return;
  const safePayload = isProduction ? redact(payload) : payload;
  const line = JSON.stringify({ level, timestamp: new Date().toISOString(), ...safePayload });
  if (level === 'error') console.error(line);
  else console.log(line);
}

module.exports = {
  info: (payload) => write('info', payload),
  warn: (payload) => write('warn', payload),
  error: (payload) => write('error', payload),
  debug: (payload) => write('debug', payload),
};