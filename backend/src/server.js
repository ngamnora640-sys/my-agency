require('dotenv').config();
const app = require('./app');
const logger = require('./shared/utils/logger');

const PORT = process.env.PORT || 4000;

app.listen(PORT, () => {
  logger.info({ message: `Server listening on port ${PORT}` });
});
