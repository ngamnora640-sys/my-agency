# API contracts

Base path: `/api/v1`. All routes return the response envelope defined in
`code-standards.md` — reproduced here as the non-negotiable shape:

```json
{
  "success": true,
  "data": {},
  "error": null,
  "meta": {}
}
```
```json
{
  "success": false,
  "data": null,
  "error": { "code": "SEAT_ALREADY_LOCKED", "message": "This seat is currently being booked by another passenger." },
  "meta": {}
}
```
`meta` carries `{ page, pageSize, total }` on paginated list endpoints, `{}` otherwise.
Built exclusively via `shared/utils/response.js` — never hand-rolled in a controller.

Frontend and mobile branch on `error.code` only, never `error.message`.

---

## Auth (`modules/auth`)

One module for all three roles (`architecture.md` — "Multi-role access control": one
`users` table). Staff and superadmin log in through the same endpoints as passengers;
there is no separate admin-auth module. What differs by role is what `register` even
means: only `passenger` can self-register. `agency_staff` and `superadmin` accounts
are created by an existing `superadmin` via the `agencies` module's staff-management
endpoints (not shown here — see that module's contract when written), then the staff
member logs in through the same `/auth/login`.

Refresh tokens travel as an **httpOnly, secure, sameSite=strict cookie** named
`refreshToken` on web (set by the API on `/register`→verify, `/login`, and
`/refresh`; cleared on `/logout`) — never in the JSON response body. Mobile has no
cookie jar in the same sense, so mobile receives the refresh token in the JSON body
instead and stores it in secure storage; the API detects platform via a required
`X-Client-Platform: web|mobile` request header and only sets the cookie for `web`.

Access tokens are always returned in the JSON body (`data.accessToken`) regardless of
platform — they're short-lived and held in memory, not persisted.

### POST /auth/register
Passenger self-registration only.

Request:
```json
{ "phone": "+237670000000", "password": "string, min 8", "fullName": "string" }
```
Success (`201`):
```json
{ "success": true, "data": { "user": { "id": "uuid", "phone": "+237670000000", "fullName": "string", "role": "passenger", "phoneVerified": false } }, "error": null, "meta": {} }
```
Side effect: an OTP is sent via SMS to `phone`. The account exists but cannot log in
until `/auth/verify-otp` succeeds.

Error codes: `PHONE_ALREADY_REGISTERED` (409), `VALIDATION_ERROR` (422).

### POST /auth/resend-otp
Request: `{ "phone": "+237670000000" }`
Error codes: `USER_NOT_FOUND` (404), `ALREADY_VERIFIED` (400).

### POST /auth/verify-otp
Request: `{ "phone": "+237670000000", "code": "123456" }`
Success: same shape as login (see below) — verification also logs the user in.
Error codes: `USER_NOT_FOUND` (404), `ALREADY_VERIFIED` (400), `OTP_EXPIRED` (400),
`OTP_INVALID` (400), `OTP_TOO_MANY_ATTEMPTS` (429).

### POST /auth/login
All roles.

Request: `{ "phone": "+237670000000", "password": "string" }`
Success (`200`):
```json
{
  "success": true,
  "data": {
    "user": { "id": "uuid", "phone": "+237670000000", "fullName": "string", "role": "passenger", "agencyId": null },
    "accessToken": "jwt"
  },
  "error": null,
  "meta": {}
}
```
(Refresh token: cookie on web, `data.refreshToken` on mobile per the platform-header
rule above.)

Error codes: `INVALID_CREDENTIALS` (401), `ACCOUNT_DISABLED` (403),
`PHONE_NOT_VERIFIED` (403 — passengers only; staff/superadmin accounts are created
pre-verified by a superadmin).

### POST /auth/refresh
Reads the refresh token from the `refreshToken` cookie (web) or request body (mobile).
Rotates it — old one revoked, new one issued the same way it arrived (cookie/body).

Success: `{ "success": true, "data": { "accessToken": "jwt" }, "error": null, "meta": {} }`
Error codes: `INVALID_REFRESH_TOKEN` (401), `ACCOUNT_DISABLED` (403).

### POST /auth/logout
Revokes the refresh token (from cookie or body, same rule) and clears the cookie on web.
Success: `{ "success": true, "data": { "loggedOut": true }, "error": null, "meta": {} }`

### POST /auth/forgot-password
Request: `{ "phone": "+237670000000" }`
Always responds `{ "success": true, "data": { "sent": true }, "error": null, "meta": {} }`
regardless of whether the phone exists, to avoid leaking account existence.

### POST /auth/reset-password
Request: `{ "phone": "+237670000000", "code": "123456", "newPassword": "string, min 8" }`
Error codes: `OTP_INVALID` (400). Success revokes all existing refresh tokens for that user.

---

## Rate limiting (applies to all endpoints above per `code-standards.md`)
`POST /auth/login`, `/auth/register`, `/auth/verify-otp`, `/auth/resend-otp`,
`/auth/forgot-password`, `/auth/reset-password` are all behind `rateLimiter`
middleware, keyed by `phone` + IP.

---

## Agencies (`modules/agencies`)

Per `architecture.md`'s module table, `agencies` owns agency profile, buses, and
staff assignment. (Note: `file-structure.md`'s original comment on the `trips/`
folder listed buses there too — that was an inconsistency in the docs, corrected in
favor of `architecture.md`'s module table, which is the more deliberate design
source for module boundaries.)

All endpoints below require authentication. Ownership rule throughout: an
`agency_staff` caller may only read/write rows where `agency_id` matches their own
JWT claim — never a client-supplied `agencyId` (`code-standards.md`). A
`superadmin` may act across all agencies.

### POST /agencies
`superadmin` only — onboards a new agency (`workflows.md` §7).

Request: `{ "name": "string", "contactPhone": "+237...", "contactEmail": "string|null" }`
Success (`201`): `{ "success": true, "data": { "agency": { "id": "uuid", "name": "string", "slug": "string", "status": "pending" } }, "error": null, "meta": {} }`
`slug` is derived server-side from `name` (not client-supplied).

Error codes: `FORBIDDEN` (403, non-superadmin caller), `VALIDATION_ERROR` (422).

### GET /agencies
`superadmin`: lists all agencies, paginated. `agency_staff`/`passenger`: not permitted
(this is an admin listing endpoint, not the public agency directory — passengers see
agency name/logo only as part of `GET /trips/search` results per the existing Trips
contract, not through this endpoint).

Error codes: `FORBIDDEN` (403).

### PATCH /agencies/:agencyId/status
`superadmin` only — sets `status` to `active`, `suspended`, or `pending`
(`workflows.md` §7: manual business decision, no automatic validation).

Request: `{ "status": "active|suspended|pending" }`
Success: `{ "success": true, "data": { "agency": { "id": "uuid", "status": "active" } }, "error": null, "meta": {} }`

Error codes: `FORBIDDEN` (403), `AGENCY_NOT_FOUND` (404), `VALIDATION_ERROR` (422).

### POST /agencies/:agencyId/staff
`superadmin` only — provisions an `agency_staff` account directly, pre-verified, no
OTP (per `api-contracts.md`'s Auth section: staff accounts are never self-registered).

Request: `{ "phone": "+237...", "password": "string, min 8", "fullName": "string" }`
Success (`201`): `{ "success": true, "data": { "staff": { "id": "uuid", "phone": "string", "fullName": "string", "role": "agency_staff", "agencyId": "uuid" } }, "error": null, "meta": {} }`

Error codes: `FORBIDDEN` (403), `AGENCY_NOT_FOUND` (404), `PHONE_ALREADY_REGISTERED` (409), `VALIDATION_ERROR` (422).

### GET /agencies/:agencyId/staff
`superadmin`, or `agency_staff` scoped to their own `agencyId` (path param must match
their JWT claim or `FORBIDDEN`).

Error codes: `FORBIDDEN` (403), `AGENCY_NOT_FOUND` (404).

### POST /agencies/:agencyId/buses
`agency_staff` (own agency only) or `superadmin`.

Request: `{ "plateNumber": "string", "model": "string|null", "totalSeats": 30, "seatLayout": { } }`
`seatLayout` shape is the seat-map definition consumed by the `SeatMap` component
(`ui-context.md`) — exact schema TBD when the seat-map UI is built; treated as opaque
JSON for now, validated only as "is an object."

Success (`201`): `{ "success": true, "data": { "bus": { "id": "uuid", "plateNumber": "string", "totalSeats": 30 } }, "error": null, "meta": {} }`

Error codes: `FORBIDDEN` (403 — wrong agency), `AGENCY_NOT_FOUND` (404), `VALIDATION_ERROR` (422).

### GET /agencies/:agencyId/buses
Same access rule as staff listing above. Paginated.

### PATCH /agencies/:agencyId/buses/:busId
`agency_staff` (own agency) or `superadmin`. Partial update — same body shape as
create, all fields optional.

Error codes: `FORBIDDEN` (403), `BUS_NOT_FOUND` (404), `VALIDATION_ERROR` (422).

---

## Trips (`modules/trips`) — search surface only, MVP scope

### GET /trips/search
Query params: `originCity`, `destinationCity`, `date` (`YYYY-MM-DD`).

Success:
```json
{
  "success": true,
  "data": {
    "trips": [
      {
        "id": "uuid",
        "agency": { "id": "uuid", "name": "string", "logoUrl": "string|null" },
        "originCity": "string",
        "destinationCity": "string",
        "departureDate": "2026-07-12",
        "departureTime": "14:30",
        "basePrice": 2500,
        "seatsAvailable": 12
      }
    ]
  },
  "error": null,
  "meta": { "page": 1, "pageSize": 20, "total": 3 }
}
```
Empty result is `success: true`, `data.trips: []` — not an error (per `ui-context.md`
empty-state requirement).

Error codes: `VALIDATION_ERROR` (422, e.g. malformed date).

### GET /trips/:tripId/seat-map
Success:
```json
{
  "success": true,
  "data": {
    "tripId": "uuid",
    "seats": [
      { "seatNumber": "12A", "status": "available" },
      { "seatNumber": "12B", "status": "held" },
      { "seatNumber": "13A", "status": "sold" }
    ],
    "lockTtlSeconds": 600
  },
  "error": null,
  "meta": {}
}
```
`status` is one of `available | held | sold | blocked` — matches `seat_availability`
and the `SeatMap`/`SeatLegend` component states in `ui-context.md`. Note: `held` here
does not distinguish "held by me" vs "held by someone else" — that distinction is
resolved client-side by comparing against the current user's own active hold(s),
returned separately if the caller is authenticated (`data.myHeldSeats: ["12B"]`).

Error codes: `TRIP_NOT_FOUND` (404).

---

## Bookings (`modules/bookings`)

### POST /bookings/hold
Acquires the Redis seat lock and creates a `pending` booking row (`workflows.md` has
the full sequence). Requires passenger auth.

Request: `{ "tripId": "uuid", "seatNumbers": ["12A", "12B"] }`
Success (`201`):
```json
{ "success": true, "data": { "bookingId": "uuid", "bookingReference": "string", "status": "pending", "expiresAt": "2026-07-12T14:20:00Z", "totalAmount": 5000 }, "error": null, "meta": {} }
```
Error codes: `SEAT_ALREADY_LOCKED` (409), `SEAT_ALREADY_SOLD` (409), `TRIP_NOT_FOUND` (404).

### POST /bookings/counter
Agency staff only; creates a `confirmed` booking directly (cash, no payment step).

Request: `{ "tripId": "uuid", "seatNumbers": ["12A"], "passengerFullName": "string", "passengerPhone": "+237..." }`
`agencyId` is never accepted from the client — derived from the staff member's JWT
`agency_id` claim (`code-standards.md`).

Error codes: `SEAT_ALREADY_SOLD` (409), `TRIP_NOT_FOUND` (404), `FORBIDDEN` (403 — if
the trip does not belong to the staff member's own agency).

### GET /bookings/mine
Passenger auth required. Paginated. Returns the caller's own bookings only.

### POST /bookings/:bookingId/cancel
Passenger (own booking) or agency staff (own agency's booking).

Error codes: `BOOKING_NOT_FOUND` (404), `CANCELLATION_WINDOW_PASSED` (400 — see
`CANCELLATION_WINDOW_HOURS` in `workflows.md`), `FORBIDDEN` (403).

---

## Payments (`modules/payments`)

### POST /payments/initiate
Request: `{ "bookingId": "uuid", "provider": "campay|cinetpay|monetbil|card", "phone": "+237..." }`
(`phone` required for Mobile Money providers, omitted for `card`.)

Success (`202` — async by nature, per `architecture.md`):
```json
{ "success": true, "data": { "paymentId": "uuid", "status": "pending" }, "error": null, "meta": {} }
```
The client must poll `GET /payments/:paymentId` or rely on a push notification —
this endpoint never blocks on the user's phone confirmation.

### GET /payments/:paymentId
Success: `{ "success": true, "data": { "status": "pending|confirmed|failed" }, "error": null, "meta": {} }`

### POST /webhooks/payments
Aggregator callback. Not behind `authGuard`/`roleGuard` — authenticated instead via
the aggregator's documented signature scheme (`code-standards.md` security checklist).
Idempotent on `providerReference` (see `workflows.md`). Always returns `200` once the
signature is valid, even if the reference was already processed.

---

## Common error codes reference (uppercase snake_case, stable — per `code-standards.md`)

| Code | HTTP status | Meaning |
|---|---|---|
| VALIDATION_ERROR | 422 | request body/query/params failed schema validation |
| UNAUTHENTICATED | 401 | missing/malformed access token |
| TOKEN_EXPIRED | 401 | access token expired, client should call `/auth/refresh` |
| INVALID_CREDENTIALS | 401 | login failed |
| INVALID_REFRESH_TOKEN | 401 | refresh token invalid, expired, or already rotated |
| FORBIDDEN | 403 | authenticated but not permitted (role or agency mismatch) |
| ACCOUNT_DISABLED | 403 | `users.is_active = false` |
| PHONE_NOT_VERIFIED | 403 | OTP verification not yet completed |
| USER_NOT_FOUND | 404 | |
| AGENCY_NOT_FOUND | 404 | |
| BUS_NOT_FOUND | 404 | |
| TRIP_NOT_FOUND | 404 | |
| BOOKING_NOT_FOUND | 404 | |
| PHONE_ALREADY_REGISTERED | 409 | |
| SEAT_ALREADY_LOCKED | 409 | another passenger currently holds this seat |
| SEAT_ALREADY_SOLD | 409 | seat is permanently unavailable for this trip |
| CANCELLATION_WINDOW_PASSED | 400 | past `CANCELLATION_WINDOW_HOURS` |
| OTP_EXPIRED / OTP_INVALID / OTP_TOO_MANY_ATTEMPTS | 400 / 400 / 429 | |
| PAYMENT_DECLINED | 402 | |
| RATE_LIMITED | 429 | too many requests to a rate-limited endpoint (auth, payment initiation) within the window |
| INTERNAL_SERVER_ERROR | 500 | unhandled error, generic message per `errorHandler.js` |

This table is the canonical list — extend it here first whenever a new failure mode
is introduced, so frontend/mobile always have a single reference to branch against.
