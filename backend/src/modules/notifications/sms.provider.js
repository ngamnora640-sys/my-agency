const logger = require('../../shared/utils/logger');

// architecture.md lists "SMS via Africa's Talking (or Twilio)" — Africa's Talking
// assumed here since it's named first and code-standards.md's .env.example already
// has SMS_PROVIDER=africastalking configured. Swap this file's internals if that's wrong;
// nothing outside notifications/ should ever need to know which provider is used.
async function sendSms(phone, message) {
  if (process.env.NODE_ENV !== 'production') {
    logger.info({ message: 'DEV SMS (not actually sent)', phone, body: message });
    return { simulated: true };
  }

  if (!process.env.SMS_API_KEY) {
    throw new Error('SMS_API_KEY is not configured');
  }

  // TODO: real Africa's Talking SDK call goes here, e.g.:
  //   const AfricasTalking = require('africastalking')({
  //     apiKey: process.env.SMS_API_KEY,
  //     username: process.env.SMS_SENDER_ID,
  //   });
  //   await AfricasTalking.SMS.send({ to: [phone], message });
  logger.info({ message: 'SMS send stub called (provider integration pending)', phone });
  return { simulated: false };
}

module.exports = { sendSms };
