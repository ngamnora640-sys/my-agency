const agenciesModel = require('./agencies.model');
const authService = require('../auth/auth.service');
const { AppError } = require('../../shared/middleware/errorHandler');
const { ROLES } = require('../../config/constants');

function toPublicAgency(agency) {
  return {
    id: agency.id,
    name: agency.name,
    slug: agency.slug,
    status: agency.status,
    logoUrl: agency.logo_url,
    contactPhone: agency.contact_phone,
    contactEmail: agency.contact_email,
    createdAt: agency.created_at,
    updatedAt: agency.updated_at,
  };
}

function toPublicBus(bus) {
  return {
    id: bus.id,
    agencyId: bus.agency_id,
    plateNumber: bus.plate_number,
    model: bus.model,
    totalSeats: bus.total_seats,
    seatLayout: bus.seat_layout,
    isActive: bus.is_active,
    createdAt: bus.created_at,
    updatedAt: bus.updated_at,
  };
}

function slugify(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

async function generateUniqueSlug(name) {
  const base = slugify(name);
  let candidate = base;
  let suffix = 1;

  // Practically this loop runs once for almost every agency name; only collides
  // when two agencies would slugify to the same base (e.g. two agencies both
  // named "Express").
  while (await agenciesModel.findAgencyBySlug(candidate)) {
    suffix += 1;
    candidate = `${base}-${suffix}`;
  }
  return candidate;
}

async function requireAgency(agencyId) {
  const agency = await agenciesModel.findAgencyById(agencyId);
  if (!agency) {
    throw new AppError('AGENCY_NOT_FOUND', 'Agency not found', 404);
  }
  return agency;
}

// --- POST /agencies (superadmin only, workflows.md §7) ---
async function createAgency({ name, contactPhone, contactEmail }) {
  const slug = await generateUniqueSlug(name);
  const agency = await agenciesModel.insertAgency({ name, slug, contactPhone, contactEmail });
  return toPublicAgency(agency);
}

// --- GET /agencies (superadmin only) ---
async function listAgencies({ page, pageSize }) {
  const { rows, total } = await agenciesModel.listAgencies({ page, pageSize });
  return { agencies: rows.map(toPublicAgency), total };
}

// --- PATCH /agencies/:agencyId/status (superadmin only) ---
async function updateAgencyStatus(agencyId, status) {
  await requireAgency(agencyId);
  const updated = await agenciesModel.updateAgencyStatus(agencyId, status);
  return toPublicAgency(updated);
}

// --- POST /agencies/:agencyId/staff (superadmin only) ---
async function createStaff(agencyId, { phone, password, fullName }) {
  await requireAgency(agencyId);
  const staff = await authService.createStaffAccount({
    phone,
    password,
    fullName,
    role: ROLES.AGENCY_STAFF,
    agencyId,
  });
  return staff;
}

// --- GET /agencies/:agencyId/staff ---
async function listStaff(agencyId, { page, pageSize }) {
  await requireAgency(agencyId);
  const { rows, total } = await agenciesModel.listStaffByAgency(agencyId, { page, pageSize });
  const staff = rows.map((row) => ({
    id: row.id,
    phone: row.phone,
    fullName: row.full_name,
    role: row.role,
    phoneVerified: row.phone_verified,
    isActive: row.is_active,
    createdAt: row.created_at,
  }));
  return { staff, total };
}

// --- POST /agencies/:agencyId/buses ---
async function createBus(agencyId, { plateNumber, model, totalSeats, seatLayout }) {
  await requireAgency(agencyId);
  const bus = await agenciesModel.insertBus({ agencyId, plateNumber, model, totalSeats, seatLayout });
  return toPublicBus(bus);
}

// --- GET /agencies/:agencyId/buses ---
async function listBuses(agencyId, { page, pageSize }) {
  await requireAgency(agencyId);
  const { rows, total } = await agenciesModel.listBusesByAgency(agencyId, { page, pageSize });
  return { buses: rows.map(toPublicBus), total };
}

// --- PATCH /agencies/:agencyId/buses/:busId ---
async function updateBus(agencyId, busId, fields) {
  await requireAgency(agencyId);
  const bus = await agenciesModel.findBusById(busId);
  if (!bus || bus.agency_id !== agencyId) {
    throw new AppError('BUS_NOT_FOUND', 'Bus not found', 404);
  }

  const columnMap = {
    plateNumber: 'plate_number',
    model: 'model',
    totalSeats: 'total_seats',
    seatLayout: 'seat_layout',
  };
  const dbFields = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && columnMap[key]) {
      dbFields[columnMap[key]] = value;
    }
  }

  const updated = await agenciesModel.updateBus(busId, dbFields);
  return toPublicBus(updated);
}

module.exports = {
  createAgency,
  listAgencies,
  updateAgencyStatus,
  createStaff,
  listStaff,
  createBus,
  listBuses,
  updateBus,
};
