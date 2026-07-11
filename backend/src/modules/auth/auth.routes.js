const express = require('express');
const controller = require('./auth.controller');
const validation = require('./auth.validation');
const { validate } = require('../../shared/middleware/validate');
const { authRateLimiter } = require('../../shared/middleware/rateLimiter');

const router = express.Router();

// All endpoints below are rate-limited per api-contracts.md's "Rate limiting" section.
router.post('/register', authRateLimiter(), validate(validation.register), controller.register);
router.post('/resend-otp', authRateLimiter(), validate(validation.resendOtp), controller.resendOtp);
router.post('/verify-otp', authRateLimiter(), validate(validation.verifyOtp), controller.verifyOtp);
router.post('/login', authRateLimiter(), validate(validation.login), controller.login);
router.post('/refresh', validate(validation.refreshBody), controller.refresh);
router.post('/logout', validate(validation.refreshBody), controller.logout);
router.post('/forgot-password', authRateLimiter(), validate(validation.forgotPassword), controller.forgotPassword);
router.post('/reset-password', authRateLimiter(), validate(validation.resetPassword), controller.resetPassword);

module.exports = router;