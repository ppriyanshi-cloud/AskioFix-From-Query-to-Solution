# Security Summary

**Reviewed Files**: 26
**Issues Resolved**: 6 (plus 2 external secret setup items marked `Needs Follow-Up`)

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Test Data Cleanup & DB Exclusion | `data/askiofix.db`, `.gitignore` | 9 | Three leftover automated smoke/E2E student accounts and their chat sessions remained in the SQLite database, and `data/` / `*.db*` were not ignored by git. | Medium | Fixed | Removed the 3 automated test accounts (and cascaded their test chats/notifications) while preserving real user accounts and ticket `ASK-2026-0001`, and added `data/` and `*.db*` to `.gitignore`. |
| Missing Auth Brute-Force Rate Limiting | `server.ts` | 57–80, 329, 410, 495 | Password login (`/api/auth/login`), registration (`/api/auth/register`), and admin setup (`/api/auth/admin-setup`) had no sliding-window rate limiting against repeated guessing attempts. | High | Fixed | Added per-IP/email sliding-window throttling (`10` failed logins / 15 min, `8` invalid admin-code attempts / 15 min, `15` registrations / 15 min), returning HTTP `429` when exceeded. |
| Ticket Patch Input Validation & Internal Timeline Filtering | `server.ts` | 810–875 | `PATCH /api/tickets/:ticketId` called `.trim()` on unvalidated fields (throwing `500` on non-string values), and `GET /api/tickets/:ticketId` returned `INTERNAL_NOTE` timeline entries to students. | Medium | Fixed | Enforced strict `string \| null` type checks and length bounds on `assignedDepartment`, `assignedTo`, and `resolutionDetails`, and filtered `INTERNAL_NOTE` timeline events for non-admin users. |
| Error Detail Leakage & Security Headers | `server.ts` | 68–75, 1438 | Express exposed `X-Powered-By`, lacked `X-Content-Type-Options: nosniff`, and forwarded raw `err.message` on `500` API errors. | Medium | Fixed | Disabled `x-powered-by`, added `X-Content-Type-Options: nosniff` and `Referrer-Policy`, and sanitized `5xx` API error responses to return generic `'Internal server error.'`. |
| Strict Attachment Payload Validation | `server.ts`, `src/pages/TicketDetailsPage.tsx` | 48–55, 219–227 | Backend attachment validation checked only the `data:` prefix without verifying base64 characters, and the frontend allowed any `data:image/` prefix. | Medium | Fixed | Added strict base64 character validation on the backend and restricted frontend attachment rendering strictly to `png`, `jpeg`, `jpg`, `webp`, and `pdf` base64 prefixes. |
| Sample Personal Placeholders in Auth Forms | `src/pages/AuthPages.tsx` | 162–970 | Login and registration input placeholders included personal-looking sample names and emails (`alex.rivera@college.edu`, `priya.sharma@college.edu`, `Dr. Rajeshwari Iyer`). | Low | Fixed | Replaced placeholders with generic institutional labels (`student@college.edu`, `admin@college.edu`, `Full Name`, `Administrator Name`). |
| Live SMTP Secrets Configuration | `.env.example`, `server/mailer.ts` | 16–22 | `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASS` are not yet set in deployment environment secrets (`POST /api/auth/otp/request` returns HTTP `503`). | Medium | Needs Follow-Up | Configure `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465` (or `587`), `SMTP_USER`, and your Gmail App Password (`SMTP_PASS`) in **Settings → Secrets** before enabling live Email OTP emails. |
| Persistent Session Secret & Admin Access Code | `.env.example`, `server/auth.ts` | 6 | `AUTH_SECRET` falls back to an in-memory random 32-byte key across restarts unless set in secrets, and `ADMIN_ACCESS_CODE` is currently unset (admin setup is locked because an admin account exists). | Low | Needs Follow-Up | Optionally configure `ADMIN_ACCESS_CODE` in **Settings → Secrets** if you want to register additional admins via `/admin/login`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server/gemini.ts`, `server/mailer.ts`, `server/auth.ts` | `GEMINI_API_KEY`, `SMTP_*`, `ADMIN_ACCESS_CODE`, and `AUTH_SECRET` are loaded strictly on the server via `process.env` and never bundled into client code or returned in API responses. |
| Password & OTP Storage | `server/auth.ts`, `server/db.ts` | Passwords use random 16-byte salts with `crypto.scryptSync` and constant-time comparison; 6-digit OTPs are stored as keyed HMAC-SHA256 hashes, expire in 10 minutes, enforce single-use consumption, 30-second cooldowns, and a 5-attempt limit. |
| Authentication & Role Access | `server/auth.ts`, `server.ts` | Every protected route enforces `requireAuth` or `requireAdmin`, students can only read/reply to their own tickets and AI chats, internal staff notes are hidden from students, and `POST /api/auth/register` hardcodes the `student` role. |
| Database Queries & Template Escaping | `server/db.ts`, `server.ts`, `server/mailer.ts` | All SQLite operations use parameterized prepared statements, React renders user content through safe text bindings, and HTML OTP emails escape interpolated values via `escapeHtml`. |
| Cookie & CSRF Protection | `server/auth.ts`, `src/lib/api.ts` | Session tokens support in-memory `Authorization: Bearer` headers plus `HttpOnly; Secure; SameSite=None; Partitioned` cookies, and state-changing requests verify same-origin headers or the custom `X-Requested-With: AskioFix` header. |
| Dependency Security | `package.json`, `bun.lock` | `bun audit` checked all 262 installed packages and found 0 known vulnerabilities. |
| Firestore / Firebase Check | N/A | AskioFix does not use Firebase or Firestore; all persistence and authorization are enforced server-side with SQLite (`data/askiofix.db`). |

---

## PoC Verification

### 1. Auth Brute-Force Rate Limiting
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Brute-Force Rate Limiting |
| Impact | High |
| Affected File | `server.ts:495` |
| Test Scenario | 11 consecutive failed `POST /api/auth/login` requests with `{ email: "poc-ratelimit-...@medicaps.ac.in", password: "wrong-password" }` |

#### How It Was Fixed
Added an in-memory sliding-window rate limiter keyed by client IP and normalized email that locks out further password attempts after 10 failures within 15 minutes (`HTTP 429`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Requests 1–10 reach `POST /api/auth/login` | `verifyPassword` fails; `recordRateAttempt` logs each failure (`HTTP 401`) |
| 2 | Request 11 enters `isRateLimited(loginBucket, 10, 15 * 60 * 1000)` at `server.ts:496` | Threshold reached |
| 3 | Route returns `429` before hashing or DB password verification | **Blocked Safely (`HTTP 429`)** |

#### Conclusion
**Fix Verified** - Repeated password guessing attempts are throttled automatically after 10 failures.

---

### 2. Unauthenticated Access & CSRF Rejection on Protected Routes
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Auth / Cross-Origin Mutation Guard |
| Impact | High |
| Affected File | `server/auth.ts:128–178` |
| Test Scenario | Unauthenticated `GET` to `/api/tickets`, `/api/admin/users`, `/api/admin/analytics`, `/api/ai/chats`, `/api/notifications`, and headerless `POST /api/tickets` |

#### How It Was Fixed
All student and admin routes pass through `requireAuth` / `requireAdmin`, which verify both the CSRF/origin check on state-changing requests and the HMAC-signed session token.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `GET` arrives at protected endpoint | `extractTokenFromRequest` finds no token (`HTTP 401`) |
| 2 | Headerless cross-site `POST /api/tickets` hits `requireAuth` at `server/auth.ts:130–149` | Missing `Origin`/`X-Requested-With` header |
| 3 | Middleware returns `403 Cross-origin / Missing request verification header` | **Handled Safely (`HTTP 401` / `403`)** |

#### Conclusion
**Fix Verified** - Protected student and admin records cannot be accessed without a valid server-verified session, and cross-origin mutations without verification headers are rejected.

---

### 3. Malformed Input & Error Sanitization
#### Summary
| Field | Value |
|---|---|
| Issue Type | Type Errors & Internal Error Disclosure |
| Impact | Medium |
| Affected File | `server.ts:840–875, 1438` |
| Test Scenario | Malformed JSON body `{bad-json` sent to `POST /api/auth/login` and non-string fields on `PATCH /api/tickets/:ticketId` |

#### How It Was Fixed
Added strict `typeof` checks for optional string fields on `PATCH /api/tickets/:ticketId` and restricted the `/api` error middleware so `5xx` errors never expose internal exception messages or stack traces.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Malformed JSON arrives at Express JSON parser | Throws `400` parse error |
| 2 | Error middleware at `server.ts:1438` constructs JSON response | Returns `{ error }` with no `stack` property |
| 3 | Non-string payload on `PATCH /api/tickets/:ticketId` hits `typeof` validation at `server.ts:840–860` | Returns `HTTP 400` instead of crashing (`500`) |

#### Conclusion
**Fix Verified** - Malformed payloads return clean JSON errors without exposing server internals.
