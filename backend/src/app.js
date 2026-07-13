const express = require('express');
const cookieParser = require('cookie-parser');
const { errorHandler } = require('./shared/middleware/errorHandler');

const authRoutes = require('./modules/auth/auth.routes');
const agenciesRoutes = require('./modules/agencies/agencies.routes');

const app = express();

app.use(express.json());
app.use(cookieParser()); // required to read the httpOnly refreshToken cookie on web

// Base path per api-contracts.md: /api/v1
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/agencies', agenciesRoutes);

// Keep this LAST — errorHandler must be registered after all routes.
app.use(errorHandler);

module.exports = app;
