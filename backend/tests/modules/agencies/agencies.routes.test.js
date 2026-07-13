process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret';

const request = require('supertest');
const express = require('express');

jest.mock('../../../src/modules/agencies/agencies.service');
const agenciesService = require('../../../src/modules/agencies/agencies.service');

const agenciesRoutes = require('../../../src/modules/agencies/agencies.routes');
const { errorHandler } = require('../../../src/shared/middleware/errorHandler');
const { signAccessToken } = require('../../../src/shared/utils/jwt');

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/agencies', agenciesRoutes);
  app.use(errorHandler);
  return app;
}

const app = buildApp();

function tokenFor({ id = 'user-1', role, agencyId = null }) {
  return signAccessToken({ id, role, agencyId });
}

const superadminToken = tokenFor({ role: 'superadmin' });
const ownStaffToken = tokenFor({ id: 'staff-1', role: 'agency_staff', agencyId: 'agency-1' });
const otherStaffToken = tokenFor({ id: 'staff-2', role: 'agency_staff', agencyId: 'agency-2' });
const passengerToken = tokenFor({ id: 'passenger-1', role: 'passenger' });

beforeEach(() => {
  jest.clearAllMocks();
});

describe('POST /api/v1/agencies', () => {
  it('happy path: superadmin can create an agency', async () => {
    agenciesService.createAgency.mockResolvedValue({ id: 'agency-1', name: 'Vatican Express', slug: 'vatican-express', status: 'pending' });

    const res = await request(app)
      .post('/api/v1/agencies')
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ name: 'Vatican Express' });

    expect(res.status).toBe(201);
    expect(res.body.data.agency.slug).toBe('vatican-express');
  });

  it('failure path: 403 FORBIDDEN for a non-superadmin caller', async () => {
    const res = await request(app)
      .post('/api/v1/agencies')
      .set('Authorization', `Bearer ${ownStaffToken}`)
      .send({ name: 'Vatican Express' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(agenciesService.createAgency).not.toHaveBeenCalled();
  });

  it('failure path: 401 UNAUTHENTICATED with no Authorization header at all', async () => {
    const res = await request(app).post('/api/v1/agencies').send({ name: 'Vatican Express' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });
});

describe('POST /api/v1/agencies/:agencyId/staff', () => {
  it('happy path: superadmin provisions a pre-verified staff account', async () => {
    agenciesService.createStaff.mockResolvedValue({
      id: 'user-2',
      phone: '+237670000001',
      fullName: 'Staff Member',
      role: 'agency_staff',
      agencyId: 'agency-1',
    });

    const res = await request(app)
      .post('/api/v1/agencies/agency-1/staff')
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ phone: '+237670000001', password: 'password123', fullName: 'Staff Member' });

    expect(res.status).toBe(201);
    expect(res.body.data.staff.role).toBe('agency_staff');
  });

  it('failure path: 403 FORBIDDEN when an agency_staff tries to create another staff account', async () => {
    const res = await request(app)
      .post('/api/v1/agencies/agency-1/staff')
      .set('Authorization', `Bearer ${ownStaffToken}`)
      .send({ phone: '+237670000001', password: 'password123', fullName: 'Staff Member' });

    expect(res.status).toBe(403);
    expect(agenciesService.createStaff).not.toHaveBeenCalled();
  });
});

describe('GET /api/v1/agencies/:agencyId/buses (ownership scoping)', () => {
  it('happy path: agency_staff can list their own agency\'s buses', async () => {
    agenciesService.listBuses.mockResolvedValue({ buses: [], total: 0 });

    const res = await request(app)
      .get('/api/v1/agencies/agency-1/buses')
      .set('Authorization', `Bearer ${ownStaffToken}`);

    expect(res.status).toBe(200);
    expect(agenciesService.listBuses).toHaveBeenCalledWith('agency-1', expect.any(Object));
  });

  it('failure path: 403 FORBIDDEN when agency_staff requests a different agency\'s buses', async () => {
    const res = await request(app)
      .get('/api/v1/agencies/agency-1/buses')
      .set('Authorization', `Bearer ${otherStaffToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(agenciesService.listBuses).not.toHaveBeenCalled();
  });

  it('happy path: superadmin can list buses for any agency', async () => {
    agenciesService.listBuses.mockResolvedValue({ buses: [], total: 0 });

    const res = await request(app)
      .get('/api/v1/agencies/agency-2/buses')
      .set('Authorization', `Bearer ${superadminToken}`);

    expect(res.status).toBe(200);
  });

  it('failure path: 403 FORBIDDEN for a passenger role entirely', async () => {
    const res = await request(app)
      .get('/api/v1/agencies/agency-1/buses')
      .set('Authorization', `Bearer ${passengerToken}`);

    expect(res.status).toBe(403);
    expect(agenciesService.listBuses).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/v1/agencies/:agencyId/buses/:busId', () => {
  it('happy path: agency_staff updates their own bus', async () => {
    agenciesService.updateBus.mockResolvedValue({ id: 'bus-1', agencyId: 'agency-1', totalSeats: 32 });

    const res = await request(app)
      .patch('/api/v1/agencies/agency-1/buses/bus-1')
      .set('Authorization', `Bearer ${ownStaffToken}`)
      .send({ totalSeats: 32 });

    expect(res.status).toBe(200);
    expect(res.body.data.bus.totalSeats).toBe(32);
  });

  it('failure path: 422 VALIDATION_ERROR when totalSeats is not a positive integer', async () => {
    const res = await request(app)
      .patch('/api/v1/agencies/agency-1/buses/bus-1')
      .set('Authorization', `Bearer ${ownStaffToken}`)
      .send({ totalSeats: -5 });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(agenciesService.updateBus).not.toHaveBeenCalled();
  });
});
