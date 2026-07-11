// Structured JSON logs, one log line per event. code-standards.md requires:
// "one log line per request with request ID, route, status code, duration" (that
// request-logging middleware is separate, not yet built — this file is just the
// underlying logger it and everything else calls) and "never log full card numbers,
// Mobile Money phone numbers, or raw payment payloads at info level."

function log(level, payload) {
  const entry = {
    level,
    timestamp: new Date().toISOString(),
    ...payload,
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else if (level === 'debug') {
    if (process.env.NODE_ENV !== 'production') {
      console.debug(line);
    }
  } else {
    console.log(line);
  }
}

module.exports = {
  info: (payload) => log('info', payload),
  warn: (payload) => log('warn', payload),
  error: (payload) => log('error', payload),
  // Restricted to non-production per code-standards.md — use for anything
  // containing PII/payment payloads that must never reach info-level prod logs.
  debug: (payload) => log('debug', payload),
};
