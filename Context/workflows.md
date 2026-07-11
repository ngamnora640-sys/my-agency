# Workflows

Business-logic sequences that span multiple requests or multiple modules. Each
service function referenced here lives in its module's `*.service.js`
(`architecture.md` — MVC boundaries); this file describes the sequence, not the code.

---

## 1. Seat hold → booking → payment (the core invariant)

Reference: `architecture.md` "Seat locking" section. This is the single most
important flow in the system (`project-overview.md`: "a seat can never be sold
twice").

1. Passenger calls `POST /bookings/hold` with `tripId` + `seatNumbers`.
2. `bookings.service.js` calls `seatLock.service.js` to acquire a Redis key per seat:
   `lock:trip:{tripId}:seat:{seatNumber}`, `SET NX EX {SEAT_LOCK_TTL_SECONDS}`.
   - If **any** seat in the request fails to lock (already held or already sold in
     `seat_availability`), the whole hold fails — release any locks acquired earlier
     in the same request before returning the error. Partial holds are not allowed;
     a passenger booking 2 seats together must get both or neither.
3. On successful lock acquisition for all requested seats:
   - Insert a `bookings` row, `status = 'pending'`, plus one `booking_seats` row per seat.
   - Update the corresponding `seat_availability` rows to `status = 'held'`,
     `booking_id = <new booking>`.
   - Both writes happen in a single DB transaction.
4. Response includes `expiresAt` = now + `SEAT_LOCK_TTL_SECONDS`, so the web/mobile
   `SeatMap` can render the live countdown required by `ui-context.md`.
5. Passenger calls `POST /payments/initiate`. This returns immediately with
   `status: pending` — the API never blocks on the Mobile Money USSD confirmation
   (`architecture.md` payments flow).
6. Aggregator eventually calls `POST /webhooks/payments` (see §2 below).
   - On success: `bookings.status = 'confirmed'`, `seat_availability.status = 'sold'`
     for each seat, Redis locks deleted, `bookingConfirmed` event emitted (§3).
   - On failure: `bookings.status = 'cancelled'`, `seat_availability.status` reverts
     to `'available'`, Redis locks deleted.
7. **TTL expiry with no webhook at all** (passenger abandoned payment, or the
   aggregator never called back): once the Redis key expires, the seat is
   selectable again by others, but the `bookings` row may still read `pending` in
   Postgres if no explicit update happened. This is reconciled by the sweep job in §4.

Never trust Redis alone as the record of what happened — every state transition
above that matters for money or seat ownership is also written to Postgres in the
same request/webhook handler, not only reflected as a Redis key disappearing.

---

## 2. Payment webhook idempotency

Reference: `architecture.md` payments flow, point 3; `code-standards.md` security
checklist ("payment webhook signature verified before processing").

1. Verify the aggregator's signature on the raw request body first, before touching
   the database. Reject with `401`/`403` (aggregator-specific) on failure — do not
   process an unverified payload even if it looks well-formed.
2. Extract `providerReference` from the verified payload.
3. `SELECT ... FROM payments WHERE provider_reference = $1 FOR UPDATE` inside a
   transaction.
   - If a row exists and its `status` is already `confirmed` or `refunded`: return
     `200` immediately, do nothing further. This is what makes retried webhook
     deliveries safe.
   - If a row exists and is `pending`: proceed to update it based on the payload's
     result.
   - If no row exists yet (webhook arrived before `/payments/initiate` finished
     writing its row — a race, not expected but possible under retries/timeouts):
     insert it now with the terminal status from the payload.
4. Store the full `raw_payload` on the `payments` row regardless of outcome, for
   reconciliation (`database-schema.md`).
5. On a `confirmed` result, proceed to step 6 of §1 above (confirm booking, mark
   seats sold, emit `bookingConfirmed`).
6. On a `failed` result, proceed to the failure branch of step 6 of §1.
7. Respond `200` to the aggregator once processing completes, whether this call did
   the work or found it already done — aggregators retry on any non-2xx, and a retry
   storm must not be able to double-confirm a booking or double-charge the ledger.

---

## 3. Notifications (fire-and-forget)

Reference: `architecture.md` "Notifications" — in-process `EventEmitter` today,
swappable for a queue later without touching module code.

1. A module (e.g. `bookings.service.js`) completes a business action and emits a
   named event on `shared/events/eventBus.js` — e.g. `bookingConfirmed`,
   `seatHoldExpiringSoon`, `paymentFailed`. The emitting module does not know or care
   who's listening.
2. `notifications` module's listener(s) receive the event, look up the
   passenger/staff contact info needed, and call `sms.provider.js` /
   `email.provider.js`.
3. Emission is synchronous but listener execution must never block the HTTP
   response of the request that triggered it — the emitting code returns its HTTP
   response as soon as the event is emitted, not after the SMS/email send completes.
4. A failed send inside a listener is caught and logged (never a silent catch, per
   `code-standards.md`) and written to the `notifications` table with
   `status = 'failed'` — it does not propagate back to the module that emitted the
   event, since by then the HTTP response may already be sent.

---

## 4. Seat-lock reconciliation sweep

Reference: `architecture.md` — "A scheduled sweep job ... reconciles any `pending`
booking whose lock has expired but whose row was never updated."

Runs on a schedule (e.g. every minute):
1. Query `bookings` where `status = 'pending'` and `created_at` is older than
   `SEAT_LOCK_TTL_SECONDS` (with a small grace margin).
2. For each match, check whether a webhook already resolved it in the gap between
   query and now (re-check `status` inside the transaction before mutating).
3. If still `pending` past its lock window: set `bookings.status = 'expired'`,
   revert the associated `seat_availability` rows to `'available'`. This is a pure
   defensive cleanup against crashed processes or lost webhook deliveries — the
   Redis key will already have expired naturally by this point in the normal case.

---

## 5. Cancellation

Reference: `project-overview.md` glossary + functional scope ("cancel within policy
window"); `CANCELLATION_WINDOW_HOURS` constant (`code-standards.md`: no magic numbers).

1. `POST /bookings/:bookingId/cancel` — caller is either the passenger who owns the
   booking, or `agency_staff` scoped to the booking's `agency_id` (never a
   client-supplied `agency_id` — derived from the JWT).
2. Reject with `CANCELLATION_WINDOW_PASSED` if `now()` is within
   `CANCELLATION_WINDOW_HOURS` of the trip's `departure_date` + `departure_time`.
3. On success: `bookings.status = 'cancelled'`, `cancelled_at = now()`,
   `cancellation_reason` recorded. Associated `seat_availability` rows revert to
   `'available'` (never deleted — `booking_seats` and the `bookings` row itself are
   retained permanently for audit, per `code-standards.md`: "no hard deletes on
   financial records").
4. Refund logic (if payment was already confirmed) is out of MVP scope beyond
   marking the `payments` row `refunded` once a refund is actually issued through the
   aggregator — the refund initiation call itself belongs in `payments.service.js`
   and is not detailed further here pending aggregator-specific documentation.

---

## 6. Counter (walk-in) booking

Reference: `project-overview.md` glossary ("Counter booking"); functional scope
("Agency staff: ... create walk-in bookings at the counter").

1. `POST /bookings/counter` — `agency_staff` only. `agencyId` is taken from the
   staff member's JWT claim; the request body's `tripId` must belong to that same
   agency or the request fails with `FORBIDDEN`.
2. No Redis lock step and no `pending` intermediate state — this booking skips the
   online payment flow entirely (cash already collected in person) and is created
   directly as `status = 'confirmed'`, `channel = 'counter'`.
3. `seat_availability` rows go straight to `'sold'` in the same transaction that
   inserts the booking.
4. `bookingConfirmed` is still emitted (§3) so the passenger receives their SMS
   e-ticket even though they booked in person, provided `passengerPhone` was
   captured.

---

## 7. Agency onboarding

Reference: `project-overview.md` — superadmin responsibilities; "add a new agency
without a code change."

1. Superadmin creates an `agencies` row via the agencies module, `status = 'pending'`.
2. Superadmin (or an invited agency admin) creates the first `agency_staff` user for
   that agency, `agency_id` set, `phone_verified = true` (staff accounts are
   provisioned directly, not through the public OTP self-registration flow — see
   `api-contracts.md` auth section).
3. Superadmin flips `agencies.status` to `'active'` once the agency has at least one
   bus and one route configured — this is a manual/business decision, not a
   validation the API enforces automatically at MVP.
4. Suspending an agency (`status = 'suspended'`) must be checked wherever a trip
   search or booking touches that agency — a suspended agency's trips stop
   appearing in passenger search and its staff can no longer create new bookings,
   but existing confirmed bookings/tickets already issued remain valid and
   unaffected (they are historical/financial records, per the no-hard-delete rule).
