const { z } = require('zod');

const phone = z.string().regex(/^\+?[0-9]{8,15}$/, 'Invalid phone number format');

const register = z.object({
  phone,
  password: z.string().min(8, 'Password must be at least 8 characters'),
  fullName: z.string().min(2, 'Full name is required'),
});

const resendOtp = z.object({
  phone,
});

const verifyOtp = z.object({
  phone,
  code: z.string().regex(/^[0-9]{6}$/, 'Code must be 6 digits'),
});

const login = z.object({
  phone,
  password: z.string().min(1, 'Password is required'),
});

// Refresh token arrives in the body only on mobile (X-Client-Platform: mobile);
// on web it comes from the httpOnly cookie instead, so the body may legitimately
// be empty there. Presence is enforced by the controller based on platform, not here.
const refreshBody = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required').optional(),
});

const forgotPassword = z.object({
  phone,
});

const resetPassword = z.object({
  phone,
  code: z.string().regex(/^[0-9]{6}$/, 'Code must be 6 digits'),
  newPassword: z.string().min(8, 'Password must be at least 8 characters'),
});

module.exports = {
  register,
  resendOtp,
  verifyOtp,
  login,
  refreshBody,
  forgotPassword,
  resetPassword,
};
