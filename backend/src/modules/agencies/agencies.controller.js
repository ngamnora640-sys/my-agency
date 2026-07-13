const agenciesService = require('./agencies.service');
const { sendSuccess } = require('../../shared/utils/response');
const { AppError } = require('../../shared/middleware/errorHandler');
const { ROLES } = require('../../config/constants');

// Ownership rule from code-standards.md: agency_staff may only act on their own
// agency_id, derived from the verified JWT (req.user), never the path param alone.
// superadmin may act on any agency.
function assertAgencyAccess(req, agencyId) {
  if (req.user.role === ROLES.SUPERADMIN) return;
  if (req.user.role === ROLES.AGENCY_STAFF && req.user.agencyId === agencyId) return;
  throw new AppError('FORBIDDEN', 'You do not have permission to access this agency', 403);
}

async function createAgency(req, res, next) {
  try {
    const agency = await agenciesService.createAgency(req.body);
    return sendSuccess(res, { agency }, 201);
  } catch (err) {
    return next(err);
  }
}

async function listAgencies(req, res, next) {
  try {
    const { page, pageSize } = req.query;
    const { agencies, total } = await agenciesService.listAgencies({ page, pageSize });
    return sendSuccess(res, { agencies }, 200, { page, pageSize, total });
  } catch (err) {
    return next(err);
  }
}

async function updateAgencyStatus(req, res, next) {
  try {
    // superadmin-only route (enforced by roleGuard in the router) — no ownership
    // check needed here since only superadmin can reach this handler at all.
    const agency = await agenciesService.updateAgencyStatus(req.params.agencyId, req.body.status);
    return sendSuccess(res, { agency });
  } catch (err) {
    return next(err);
  }
}

async function createStaff(req, res, next) {
  try {
    // superadmin-only route — see agencies.routes.js.
    const staff = await agenciesService.createStaff(req.params.agencyId, req.body);
    return sendSuccess(res, { staff }, 201);
  } catch (err) {
    return next(err);
  }
}

async function listStaff(req, res, next) {
  try {
    assertAgencyAccess(req, req.params.agencyId);
    const { page, pageSize } = req.query;
    const { staff, total } = await agenciesService.listStaff(req.params.agencyId, { page, pageSize });
    return sendSuccess(res, { staff }, 200, { page, pageSize, total });
  } catch (err) {
    return next(err);
  }
}

async function createBus(req, res, next) {
  try {
    assertAgencyAccess(req, req.params.agencyId);
    const bus = await agenciesService.createBus(req.params.agencyId, req.body);
    return sendSuccess(res, { bus }, 201);
  } catch (err) {
    return next(err);
  }
}

async function listBuses(req, res, next) {
  try {
    assertAgencyAccess(req, req.params.agencyId);
    const { page, pageSize } = req.query;
    const { buses, total } = await agenciesService.listBuses(req.params.agencyId, { page, pageSize });
    return sendSuccess(res, { buses }, 200, { page, pageSize, total });
  } catch (err) {
    return next(err);
  }
}

async function updateBus(req, res, next) {
  try {
    assertAgencyAccess(req, req.params.agencyId);
    const bus = await agenciesService.updateBus(req.params.agencyId, req.params.busId, req.body);
    return sendSuccess(res, { bus });
  } catch (err) {
    return next(err);
  }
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
