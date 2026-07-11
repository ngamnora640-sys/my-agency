const { createClient } = require('redis');
const logger = require('../utils/logger');

const client = createClient({
  url: process.env.REDIS_URL,
});

client.on('error', (err) => {
  logger.error({ message: 'Unexpected Redis client error', error: err.message });
});

let connectingPromise = null;

async function ensureConnected() {
  if (client.isOpen) return client;
  if (!connectingPromise) {
    connectingPromise = client.connect();
  }
  await connectingPromise;
  return client;
}

module.exports = { client, ensureConnected };
