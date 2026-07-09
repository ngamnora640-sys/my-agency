const { createClient } = require('redis');
const logger = require('../utils/logger');

const client = createClient({ url: process.env.REDIS_URL || 'redis://localhost:6379' });

client.on('error', (err) => {
  logger.error({ message: 'Redis client error', error: err.message });
});

client.on('connect', () => {
  logger.info({ message: 'Redis client connected' });
});

async function connect() {
  if (!client.isOpen) await client.connect();
  return client;
}

async function acquireLock(key, value, ttlSeconds) {
  const result = await client.set(key, value, { NX: true, EX: ttlSeconds });
  return result === 'OK';
}

async function releaseLock(key, value) {
  const script = `
    if redis.call("GET", KEYS[1]) == ARGV[1] then
      return redis.call("DEL", KEYS[1])
    else
      return 0
    end
  `;
  const result = await client.eval(script, { keys: [key], arguments: [value] });
  return result === 1;
}

module.exports = { client, connect, acquireLock, releaseLock };