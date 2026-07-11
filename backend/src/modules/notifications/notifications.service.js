const smsProvider = require('./sms.provider');
const logger = require('../../shared/utils/logger');

// Other modules call sendOtpSms() (never sms.provider.js directly) — this is the
// module-boundary rule from architecture.md: "a module may only call another
// module through its *.service.js exported functions."
async function sendOtpSms(phone, code, ttlSeconds) {
  const minutes = Math.floor(ttlSeconds / 60);
  const message = `Your verification code is ${code}. It expires in ${minutes} minutes.`;
  try {
    return await smsProvider.sendSms(phone, message);
  } catch (err) {
    // No silent catch per code-standards.md — log with context, then re-throw so
    // the caller (auth.service.js) knows the OTP was not actually delivered.
    logger.error({ message: 'Failed to send OTP SMS', phone, error: err.message });
    throw err;
  }
}

module.exports = { sendOtpSms };
