const agenciesModel = require('../../../src/modules/agencies/agencies.model');
const authService = require('../../../src/modules/auth/auth.service');

jest.mock('../../../src/modules/agencies/agencies.model');
jest.mock('../../../src/modules/auth/auth.service');

const agenciesService = require('../../../src/modules/agencies/agencies.service');

function makeAgency(overrides = {}) {
  return {
    id: 'agency-1',
    name: 'Vatican Express',
    slug: 'vatican-express',
    status: 'pending',
    logo_url: null,
    contact_phone: null,
    contact_email: null,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  };
}

function makeBus(overrides = {}) {
  return {
    id: 'bus-1',
    agency_id: 'agency-1',
    plate_number: 'CE-123-AB',
    model: 'Toyota Coaster',
    total_seats: 30,
    seat_layout: { rows: 8, columns: 4 },
    is_active: true,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('agenciesService.createAgency', () => {
  it('generates a slug from the name and creates the agency (happy path)', async () => {
    agenciesModel.findAgencyBySlug.mockResolvedValue(null);
    agenciesModel.insertAgency.mockResolvedValue(makeAgency());

    const result = await agenciesService.createAgency({
      name: 'Vatican Express',
      contactPhone: '+237670000000',
      contactEmail: null,
    });

    expect(agenciesModel.insertAgency).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Vatican Express', slug: 'vatican-express' })
    );
    expect(result.slug).toBe('vatican-express');
  });

  it('appends a numeric suffix when the slug is already taken (collision handling)', async () => {
    agenciesModel.findAgencyBySlug
      .mockResolvedValueOnce(makeAgency()) // 'vatican-express' taken
      .mockResolvedValueOnce(null); // 'vatican-express-2' free
    agenciesModel.insertAgency.mockResolvedValue(makeAgency({ slug: 'vatican-express-2' }));

    const result = await agenciesService.createAgency({ name: 'Vatican Express' });

    expect(agenciesModel.insertAgency).toHaveBeenCalledWith(
      expect.objectContaining({ slug: 'vatican-express-2' })
    );
    expect(result.slug).toBe('vatican-express-2');
  });
});

describe('agenciesService.updateAgencyStatus', () => {
  it('updates status when the agency exists (happy path)', async () => {
    agenciesModel.findAgencyById.mockResolvedValue(makeAgency());
    agenciesModel.updateAgencyStatus.mockResolvedValue(makeAgency({ status: 'active' }));

    const result = await agenciesService.updateAgencyStatus('agency-1', 'active');

    expect(result.status).toBe('active');
  });

  it('throws AGENCY_NOT_FOUND when the agency does not exist (failure path)', async () => {
    agenciesModel.findAgencyById.mockResolvedValue(null);

    await expect(agenciesService.updateAgencyStatus('missing-agency', 'active')).rejects.toMatchObject({
      code: 'AGENCY_NOT_FOUND',
      statusCode: 404,
    });

    expect(agenciesModel.updateAgencyStatus).not.toHaveBeenCalled();
  });
});

describe('agenciesService.createStaff', () => {
  it('delegates account creation to auth.service.js (module-boundary rule, happy path)', async () => {
    agenciesModel.findAgencyById.mockResolvedValue(makeAgency());
    authService.createStaffAccount.mockResolvedValue({
      id: 'user-1',
      phone: '+237670000001',
      fullName: 'Staff Member',
      role: 'agency_staff',
      agencyId: 'agency-1',
    });

    const result = await agenciesService.createStaff('agency-1', {
      phone: '+237670000001',
      password: 'password123',
      fullName: 'Staff Member',
    });

    expect(authService.createStaffAccount).toHaveBeenCalledWith(
      expect.objectContaining({ agencyId: 'agency-1', role: 'agency_staff' })
    );
    expect(result.role).toBe('agency_staff');
  });

  it('throws AGENCY_NOT_FOUND before ever calling auth.service.js (failure path)', async () => {
    agenciesModel.findAgencyById.mockResolvedValue(null);

    await expect(
      agenciesService.createStaff('missing-agency', {
        phone: '+237670000001',
        password: 'password123',
        fullName: 'Staff Member',
      })
    ).rejects.toMatchObject({ code: 'AGENCY_NOT_FOUND', statusCode: 404 });

    expect(authService.createStaffAccount).not.toHaveBeenCalled();
  });
});

describe('agenciesService.createBus', () => {
  it('creates a bus for an existing agency (happy path)', async () => {
    agenciesModel.findAgencyById.mockResolvedValue(makeAgency());
    agenciesModel.insertBus.mockResolvedValue(makeBus());

    const result = await agenciesService.createBus('agency-1', {
      plateNumber: 'CE-123-AB',
      model: 'Toyota Coaster',
      totalSeats: 30,
      seatLayout: { rows: 8, columns: 4 },
    });

    expect(result.plateNumber).toBe('CE-123-AB');
    expect(result.agencyId).toBe('agency-1');
  });

  it('throws AGENCY_NOT_FOUND for a non-existent agency (failure path)', async () => {
    agenciesModel.findAgencyById.mockResolvedValue(null);

    await expect(
      agenciesService.createBus('missing-agency', {
        plateNumber: 'CE-123-AB',
        totalSeats: 30,
        seatLayout: {},
      })
    ).rejects.toMatchObject({ code: 'AGENCY_NOT_FOUND', statusCode: 404 });

    expect(agenciesModel.insertBus).not.toHaveBeenCalled();
  });
});

describe('agenciesService.updateBus', () => {
  it('updates a bus that belongs to the given agency (happy path)', async () => {
    agenciesModel.findAgencyById.mockResolvedValue(makeAgency());
    agenciesModel.findBusById.mockResolvedValue(makeBus());
    agenciesModel.updateBus.mockResolvedValue(makeBus({ total_seats: 32 }));

    const result = await agenciesService.updateBus('agency-1', 'bus-1', { totalSeats: 32 });

    expect(result.totalSeats).toBe(32);
  });

  it('throws BUS_NOT_FOUND when the bus belongs to a different agency (failure path)', async () => {
    agenciesModel.findAgencyById.mockResolvedValue(makeAgency());
    agenciesModel.findBusById.mockResolvedValue(makeBus({ agency_id: 'some-other-agency' }));

    await expect(
      agenciesService.updateBus('agency-1', 'bus-1', { totalSeats: 32 })
    ).rejects.toMatchObject({ code: 'BUS_NOT_FOUND', statusCode: 404 });

    expect(agenciesModel.updateBus).not.toHaveBeenCalled();
  });

  it('throws BUS_NOT_FOUND when the bus does not exist at all', async () => {
    agenciesModel.findAgencyById.mockResolvedValue(makeAgency());
    agenciesModel.findBusById.mockResolvedValue(null);

    await expect(
      agenciesService.updateBus('agency-1', 'missing-bus', { totalSeats: 32 })
    ).rejects.toMatchObject({ code: 'BUS_NOT_FOUND', statusCode: 404 });
  });
});
