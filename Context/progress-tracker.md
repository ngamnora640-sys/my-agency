# Progress tracker

Update this file after completing any tracked task, per `project-overview.md`'s
instructions for how these context files are used. Status values: `not started`,
`in progress`, `done`, `blocked`.

## Context / planning
| Task | Status | Notes |
|---|---|---|
| project-overview.md | done | |
| ui-context.md | done | |
| code-standards.md | done | |
| file-structure.md | done | |
| architecture.md | done | |
| database-schema.md | done | initial version â€” extend as new modules are built |
| api-contracts.md | done | initial version â€” auth, trips (search/seat-map), bookings, payments contracts drafted; extend as agencies/staff-management endpoints are designed |
| workflows.md | done | seat lock, payment webhook idempotency, notifications, sweep job, cancellation, counter booking, agency onboarding |

## Backend â€” scaffolding
| Task | Status | Notes |
|---|---|---|
| Repo structure (`backend/`, `web/`, `mobile/`, `.gitignore`) | done | |
| `backend/package.json` deps | done | added `express`, `cookie-parser`, `dotenv`, `bcrypt`, `jsonwebtoken`, `zod`, `express-rate-limit`, `jest`, `supertest` on top of `pg`/`redis` |
| `shared/db/pool.js` | done | |
| `shared/db/migrations/001_create_users_and_refresh_tokens.sql` | done | `agency_id` column present but FK to `agencies(id)` deferred until the agencies migration exists |
| `shared/middleware/errorHandler.js` | done | |
| `shared/utils/response.js` | done | matches the exact envelope (`success`, `data`, `error`, `meta` all present every time) |
| `shared/utils/logger.js` | done | |
| `shared/utils/password.js`, `jwt.js`, `otp.js` | done | implementation helpers under the existing `utils/` directory; hand-rolled JWT per decision made 2026-07-10 |
| `shared/redis/client.js` | done | |
| `shared/middleware/validate.js` | done | Zod, per decision made 2026-07-10 |
| `shared/middleware/authGuard.js` | done | |
| `shared/middleware/roleGuard.js` | done | |
| `shared/middleware/rateLimiter.js` | done | added `RATE_LIMITED` (429) to `api-contracts.md`'s error code table since it's new |
| `shared/events/eventBus.js` | not started | not needed yet â€” `auth` has no domain events in `workflows.md`; build when `bookings`/`payments` need it |
| `app.js` | done | mounts `/api/v1/auth` only so far |
| `server.js` | done | |

## Backend â€” modules
| Module | Status | Notes |
|---|---|---|
| `auth` | done | `auth.routes.js`, `auth.controller.js`, `auth.service.js`, `auth.model.js`, `auth.validation.js` â€” all endpoints from `api-contracts.md`. Refresh token: httpOnly cookie on web, JSON body on mobile, switched on `X-Client-Platform` header â€” flag this specific mechanism for review, it was a design decision made to reconcile the two transports, not dictated verbatim by the source docs. Tests: `tests/modules/auth/auth.service.test.js` (unit, 8 functions) + `auth.routes.test.js` (integration, all 8 routes, happy + failure paths) â€” 29/29 passing.
| `agencies` | not started | includes staff-management endpoints (superadmin creates `agency_staff` users) â€” `auth.model.js` assumes `agencies` table will add the FK to `users.agency_id` later; not yet detailed in `api-contracts.md` beyond that |
| `trips` | not started | search + seat-map contracts drafted in `api-contracts.md`; CRUD for routes/buses/schedules (staff-facing) not yet drafted |
| `bookings` | not started | hold/counter/cancel contracts drafted; `seatLock.service.js` is the Redis lock logic per `workflows.md` Â§1 |
| `payments` | not started | initiate/status/webhook contracts drafted; specific aggregator (Campay/CinetPay/Monetbil) integration detail not yet chosen |
| `notifications` | in progress | `sms.provider.js` (stub, logs in dev) and `notifications.service.js` (`sendOtpSms`) built to support `auth`'s OTP flow only; `email.provider.js` and the `bookingConfirmed`-style event listeners from `workflows.md` Â§3 not yet built |

## Web (`/web`)
| Task | Status | Notes |
|---|---|---|
| Project scaffold (Vite/CRA + Tailwind) | not started | |
| `i18n/en.json`, `i18n/fr.json` | not started | |
| `lib/apiClient.js` | not started | |
| Auth pages (`features/auth/`) | not started | depends on backend `auth` module contract above |
| Search / seat map / checkout | not started | |
| Admin dashboard (`features/admin/`) | not started | |

## Mobile (`/mobile`)
| Task | Status | Notes |
|---|---|---|
| Project scaffold | not started | |
| `assets/i18n/app_en.arb`, `app_fr.arb` | not started | |
| `core/network/api_client.dart` | not started | |
| `core/theme/app_theme.dart` | not started | must mirror web Tailwind tokens once those are finalized in `ui-context.md` |
| Auth flow | not started | |
| Search / booking flow | not started | |

## Known open decisions (flag before building the relevant piece)
- JWT vs. Better Auth for the `auth` module â€” decided 2026-07-10: hand-rolled JWT.
- Zod vs. Joi for validation â€” decided 2026-07-10: Zod.
- Which Mobile Money aggregator ships first (Campay, CinetPay, or Monetbil) â€”
  `architecture.md` lists all three as candidates, none chosen yet. Needed before
  the `payments` module can be built for real (currently only an enum placeholder
  in `api-contracts.md`).
- Exact brand secondary color and verified-contrast hex values â€” `ui-context.md`
  flags these as "define once" but doesn't fix final values yet.
- Refresh-token transport switch via `X-Client-Platform` header (built into
  `auth.controller.js`) â€” confirm this is the right mechanism before `web`/`mobile`
  clients are built against it.
