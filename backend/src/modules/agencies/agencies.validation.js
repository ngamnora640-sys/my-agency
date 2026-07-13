const { z } = require('zod');

const phone = z.string().regex(/^\+?[0-9]{8,15}$/, 'Invalid phone number format');

const createAgency = z.object({
  name: z.string().min(2, 'Agency name is required'),
  contactPhone: phone.optional(),
  contactEmail: z.string().email('Invalid email').optional().nullable(),
});

const updateAgencyStatus = z.object({
  status: z.enum(['active', 'suspended', 'pending'], {
    errorMap: () => ({ message: 'status must be active, suspended, or pending' }),
  }),
});

const createStaff = z.object({
  phone,
  password: z.string().min(8, 'Password must be at least 8 characters'),
  fullName: z.string().min(2, 'Full name is required'),
});

// z.record's default mismatch message ("Expected object, received ...") is clear
// enough on its own; no custom errorMap needed (and z.record's 2nd positional arg
// must be a value-type schema, not an options object).
const seatLayout = z.record(z.unknown());

const createBus = z.object({
  plateNumber: z.string().min(1, 'Plate number is required'),
  model: z.string().optional().nullable(),
  totalSeats: z.number().int().positive('totalSeats must be a positive integer'),
  seatLayout,
});

// Partial update — same shape as create, all fields optional (api-contracts.md).
const updateBus = createBus.partial();

const pagination = z.object({
  page: z.coerce.number().int().positive().optional().default(1),
  pageSize: z.coerce.number().int().positive().max(100).optional().default(20),
});

module.exports = {
  createAgency,
  updateAgencyStatus,
  createStaff,
  createBus,
  updateBus,
  pagination,
};
