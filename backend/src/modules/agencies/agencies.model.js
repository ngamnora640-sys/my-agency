const { query } = require('../../shared/db/pool');

async function insertAgency({ name, slug, contactPhone, contactEmail }) {
  const { rows } = await query(
    `INSERT INTO agencies (name, slug, contact_phone, contact_email)
     VALUES ($1, $2, $3, $4)
     RETURNING id, name, slug, status, created_at`,
    [name, slug, contactPhone || null, contactEmail || null]
  );
  return rows[0];
}

async function findAgencyBySlug(slug) {
  const { rows } = await query('SELECT * FROM agencies WHERE slug = $1', [slug]);
  return rows[0] || null;
}

async function findAgencyById(id) {
  const { rows } = await query('SELECT * FROM agencies WHERE id = $1', [id]);
  return rows[0] || null;
}

async function listAgencies({ page, pageSize }) {
  const offset = (page - 1) * pageSize;
  const { rows } = await query(
    'SELECT * FROM agencies ORDER BY created_at DESC LIMIT $1 OFFSET $2',
    [pageSize, offset]
  );
  const { rows: countRows } = await query('SELECT COUNT(*)::int AS total FROM agencies');
  return { rows, total: countRows[0].total };
}

async function updateAgencyStatus(id, status) {
  const { rows } = await query(
    `UPDATE agencies SET status = $1, updated_at = now() WHERE id = $2
     RETURNING id, name, slug, status, updated_at`,
    [status, id]
  );
  return rows[0] || null;
}

async function listStaffByAgency(agencyId, { page, pageSize }) {
  const offset = (page - 1) * pageSize;
  const { rows } = await query(
    `SELECT id, phone, full_name, role, phone_verified, is_active, created_at
     FROM users WHERE agency_id = $1 AND role = 'agency_staff'
     ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
    [agencyId, pageSize, offset]
  );
  const { rows: countRows } = await query(
    `SELECT COUNT(*)::int AS total FROM users WHERE agency_id = $1 AND role = 'agency_staff'`,
    [agencyId]
  );
  return { rows, total: countRows[0].total };
}

async function insertBus({ agencyId, plateNumber, model, totalSeats, seatLayout }) {
  const { rows } = await query(
    `INSERT INTO buses (agency_id, plate_number, model, total_seats, seat_layout)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, agency_id, plate_number, model, total_seats, seat_layout, is_active, created_at`,
    [agencyId, plateNumber, model || null, totalSeats, JSON.stringify(seatLayout)]
  );
  return rows[0];
}

async function findBusById(id) {
  const { rows } = await query('SELECT * FROM buses WHERE id = $1', [id]);
  return rows[0] || null;
}

async function listBusesByAgency(agencyId, { page, pageSize }) {
  const offset = (page - 1) * pageSize;
  const { rows } = await query(
    'SELECT * FROM buses WHERE agency_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3',
    [agencyId, pageSize, offset]
  );
  const { rows: countRows } = await query('SELECT COUNT(*)::int AS total FROM buses WHERE agency_id = $1', [agencyId]);
  return { rows, total: countRows[0].total };
}

async function updateBus(id, fields) {
  const setClauses = [];
  const values = [];
  let i = 1;

  for (const [column, value] of Object.entries(fields)) {
    setClauses.push(`${column} = $${i}`);
    values.push(column === 'seat_layout' ? JSON.stringify(value) : value);
    i += 1;
  }
  setClauses.push(`updated_at = now()`);
  values.push(id);

  const { rows } = await query(
    `UPDATE buses SET ${setClauses.join(', ')} WHERE id = $${i} RETURNING *`,
    values
  );
  return rows[0] || null;
}

module.exports = {
  insertAgency,
  findAgencyBySlug,
  findAgencyById,
  listAgencies,
  updateAgencyStatus,
  listStaffByAgency,
  insertBus,
  findBusById,
  listBusesByAgency,
  updateBus,
};
