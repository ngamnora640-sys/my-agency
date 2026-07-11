const crypto = require('crypto');
const { ensureConnected } = require('../redis/client');
const { OTP_TTL_SECONDS, OTP_MAX_ATTEMPTS } = require('../../config/constants');

function otpKey(phone) {
  return `otp:${phone}`;
}

function attemptsKey(phone) {
  return `otp:${phone}:attempts`;
}

function generateCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

async function issueOtp(phone) {
  const client = await ensureConnected();
  const code = generateCode();
  await client.set(otpKey(phone), code, { EX: OTP_TTL_SECONDS });
  await client.del(attemptsKey(phone));
  return { code, ttlSeconds: OTP_TTL_SECONDS };
}

/**
 * Returns one of: 'ok' | 'invalid' | 'expired' | 'too_many_attempts'
 * — maps directly onto the OTP_EXPIRED / OTP_INVALID / OTP_TOO_MANY_ATTEMPTS
 * error codes in api-contracts.md.
 */
async function verifyOtp(phone, submittedCode) {
  const client = await ensureConnected();
  const storedCode = await client.get(otpKey(phone));

  if (!storedCode) {
    return 'expired';
  }

  const attempts = await client.incr(attemptsKey(phone));
  if (attempts === 1) {
    await client.expire(attemptsKey(phone), OTP_TTL_SECONDS);
  }
  if (attempts > OTP_MAX_ATTEMPTS) {
    await client.del(otpKey(phone));
    return 'too_many_attempts';
  }

  if (storedCode !== submittedCode) {
    return 'invalid';
  }

  await client.del(otpKey(phone));
  await client.del(attemptsKey(phone));
  return 'ok';
}

module.exports = { issueOtp, verifyOtp };