const express = require('express');
const controller = require('./agencies.controller');
const validation = require('./agencies.validation');
const { validate } = require('../../shared/middleware/validate');
const { authGuard } = require('../../shared/middleware/authGuard');
const { roleGuard } = require('../../shared/middleware/roleGuard');
const { ROLES } = require('../../config/constants');

const router = express.Router();

// All routes require authentication.
router.use(authGuard);

// superadmin-only
router.post('/', roleGuard(ROLES.SUPERADMIN), validate(validation.createAgency), controller.createAgency);
router.get('/', roleGuard(ROLES.SUPERADMIN), validate(validation.pagination, 'query'), controller.listAgencies);
router.patch(
  '/:agencyId/status',
  roleGuard(ROLES.SUPERADMIN),
  validate(validation.updateAgencyStatus),
  controller.updateAgencyStatus
);
router.post(
  '/:agencyId/staff',
  roleGuard(ROLES.SUPERADMIN),
  validate(validation.createStaff),
  controller.createStaff
);

// superadmin or the agency's own staff (ownership checked in the controller,
// since it depends on the :agencyId path param matching the JWT's agencyId claim)
router.get(
  '/:agencyId/staff',
  roleGuard(ROLES.SUPERADMIN, ROLES.AGENCY_STAFF),
  validate(validation.pagination, 'query'),
  controller.listStaff
);
router.post(
  '/:agencyId/buses',
  roleGuard(ROLES.SUPERADMIN, ROLES.AGENCY_STAFF),
  validate(validation.createBus),
  controller.createBus
);
router.get(
  '/:agencyId/buses',
  roleGuard(ROLES.SUPERADMIN, ROLES.AGENCY_STAFF),
  validate(validation.pagination, 'query'),
  controller.listBuses
);
router.patch(
  '/:agencyId/buses/:busId',
  roleGuard(ROLES.SUPERADMIN, ROLES.AGENCY_STAFF),
  validate(validation.updateBus),
  controller.updateBus
);

module.exports = router;
