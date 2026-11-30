import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  closeDatabase,
  createNotification,
  dbAll,
  dbGet,
  dbRun,
  dbTransaction,
  generateNextTicketId,
  initDatabase,
  notifyAllAdmins,
} from './server/db.ts';
import {
  AuthenticatedRequest,
  clearSessionCookie,
  extractTokenFromRequest,
  hashOtpCode,
  hashPassword,
  OtpPurpose,
  requireAdmin,
  requireAuth,
  setSessionCookie,
  signSessionToken,
  verifyOtpHash,
  verifyPassword,
  verifySessionToken,
} from './server/auth.ts';
import { sendOtpEmail, SmtpConfigurationError } from './server/mailer.ts';
import { extractTicketFromConversation, GeminiApiError, generateAskioReply } from './server/gemini.ts';
import {
  DEPARTMENT_NAMES,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  Ticket,
  User,
} from './src/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_ATTACHMENT_PREFIXES = [
  'data:image/png;base64,',
  'data:image/jpeg;base64,',
  'data:image/jpg;base64,',
  'data:image/webp;base64,',
  'data:application/pdf;base64,',
];

function isValidAttachment(dataUrl: unknown): dataUrl is string {
  if (typeof dataUrl !== 'string' || !dataUrl) return false;
  if (dataUrl.length > 3_000_000) return false; // ~2.2MB base64 limit
  const matchedPrefix = ALLOWED_ATTACHMENT_PREFIXES.find((prefix) => dataUrl.startsWith(prefix));
  if (!matchedPrefix) return false;
  const payload = dataUrl.slice(matchedPrefix.length);
  return payload.length > 0 && /^[A-Za-z0-9+/=]+$/.test(payload);
}

const asyncHandler =
  (
    fn: (req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) => Promise<void> | void
  ): express.RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req as AuthenticatedRequest, res, next)).catch(next);
  };

// In-memory sliding-window rate limiter for authentication endpoints
const authRateMap = new Map<string, number[]>();

function isRateLimited(bucket: string, maxAttempts: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (authRateMap.get(bucket) || []).filter((ts) => now - ts < windowMs);
  if (recent.length === 0) {
    authRateMap.delete(bucket);
  } else {
    authRateMap.set(bucket, recent);
  }
  return recent.length >= maxAttempts;
}

function recordRateAttempt(bucket: string, windowMs: number) {
  const now = Date.now();
  const recent = (authRateMap.get(bucket) || []).filter((ts) => now - ts < windowMs);
  recent.push(now);
  authRateMap.set(bucket, recent);
}

function clearRateAttempts(bucket: string) {
  authRateMap.delete(bucket);
}

async function addTimelineEvent(
  ticketId: string,
  actorId: string,
  actorName: string,
  actorRole: string,
  eventType: string,
  summary: string
): Promise<void> {
  await dbRun(
    'INSERT INTO ticket_timeline (id, ticketId, actorId, actorName, actorRole, eventType, summary, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    `tl_${crypto.randomUUID()}`,
    ticketId,
    actorId,
    actorName,
    actorRole,
    eventType,
    summary,
    new Date().toISOString()
  );
}

async function verifyAndConsumeEmailOtp(
  normalizedEmail: string,
  purpose: OtpPurpose,
  otp: unknown
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (typeof otp !== 'string' || !/^\d{6}$/.test(otp.trim())) {
    return { ok: false, status: 400, error: 'Please enter the 6-digit verification code sent to your email.' };
  }

  const row = await dbGet<{ otpId: string; codeHash: string; attempts: number; expiresAt: string }>(
    'SELECT otpId, codeHash, attempts, expiresAt FROM email_otps WHERE email = ? AND purpose = ? AND consumed = 0 ORDER BY createdAt DESC LIMIT 1',
    normalizedEmail,
    purpose
  );

  if (!row) {
    return { ok: false, status: 400, error: 'No active verification code found. Please request a new code.' };
  }

  if (Date.now() > Date.parse(row.expiresAt)) {
    await dbRun('UPDATE email_otps SET consumed = 1 WHERE otpId = ?', row.otpId);
    return { ok: false, status: 400, error: 'Verification code has expired. Please request a new code.' };
  }

  if (row.attempts >= 5) {
    await dbRun('UPDATE email_otps SET consumed = 1 WHERE otpId = ?', row.otpId);
    return { ok: false, status: 429, error: 'Too many incorrect attempts. Please request a new code.' };
  }

  if (!verifyOtpHash(normalizedEmail, purpose, otp.trim(), row.codeHash)) {
    const nextAttempts = row.attempts + 1;
    await dbRun(
      'UPDATE email_otps SET attempts = ?, consumed = ? WHERE otpId = ?',
      nextAttempts,
      nextAttempts >= 5 ? 1 : 0,
      row.otpId
    );
    return { ok: false, status: 401, error: 'Invalid verification code. Please check and try again.' };
  }

  await dbRun(
    'UPDATE email_otps SET consumed = 1 WHERE email = ? AND purpose = ? AND consumed = 0',
    normalizedEmail,
    purpose
  );
  return { ok: true };
}

async function startServer() {
  await initDatabase();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '4mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Campus / College Name setting
  app.get(
    '/api/settings/college',
    asyncHandler(async (_req, res) => {
      const row = await dbGet<{ value: string }>("SELECT value FROM settings WHERE key = 'collegeName'");
      res.json({ collegeName: row?.value || '' });
    })
  );

  app.patch(
    '/api/settings/college',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const { collegeName } = req.body ?? {};
      if (typeof collegeName !== 'string' || collegeName.trim().length < 2 || collegeName.trim().length > 140) {
        res.status(400).json({ error: 'College name must be between 2 and 140 characters.' });
        return;
      }
      const clean = collegeName.trim();
      await dbRun(
        "INSERT INTO settings (key, value) VALUES ('collegeName', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        clean
      );
      res.json({ collegeName: clean });
    })
  );

  // Check whether first-run admin setup is needed
  app.get(
    '/api/auth/admin-status',
    asyncHandler(async (_req, res) => {
      const row = await dbGet<{ count: number }>("SELECT COUNT(*) as count FROM users WHERE role = 'admin'");
      res.json({
        hasAdmin: (row?.count ?? 0) > 0,
        requiresAccessCode: Boolean(process.env.ADMIN_ACCESS_CODE?.trim()),
      });
    })
  );

  // Request 6-digit Email Authentication OTP
  app.post(
    '/api/auth/otp/request',
    asyncHandler(async (req, res) => {
      const { email, purpose, portal } = req.body ?? {};
      if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (purpose !== 'login' && purpose !== 'register' && purpose !== 'verify_email') {
        res.status(400).json({ error: 'Invalid verification purpose.' });
        return;
      }

      const normalizedEmail = email.trim().toLowerCase();
      const existing = await dbGet<{ userId: string; role: 'student' | 'admin' }>(
        'SELECT userId, role FROM users WHERE email = ?',
        normalizedEmail
      );

      if (purpose === 'register' && existing) {
        res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
        return;
      }

      if (purpose === 'login') {
        if (!existing) {
          res.status(404).json({ error: 'No account found with this email. Please create an account first.' });
          return;
        }
        if (portal === 'admin' && existing.role !== 'admin') {
          res.status(403).json({
            error: 'This account is registered as a student. Please use the Student Login portal.',
          });
          return;
        }
      }

      if (purpose === 'verify_email') {
        const token = extractTokenFromRequest(req);
        const session = token ? verifySessionToken(token) : null;
        if (!session) {
          res.status(401).json({ error: 'Please sign in to verify your email address.' });
          return;
        }
        if (!existing || existing.userId !== session.userId) {
          res.status(403).json({ error: 'You can only request a verification code for your own account.' });
          return;
        }
      }

      // Cooldown & rate limiting
      const latest = await dbGet<{ createdAt: string }>(
        'SELECT createdAt FROM email_otps WHERE email = ? AND purpose = ? ORDER BY createdAt DESC LIMIT 1',
        normalizedEmail,
        purpose
      );
      if (latest && Date.now() - Date.parse(latest.createdAt) < 30_000) {
        res.status(429).json({ error: 'Please wait 30 seconds before requesting another verification code.' });
        return;
      }

      const windowStart = new Date(Date.now() - 15 * 60 * 1000).toISOString();
      const recentCountRow = await dbGet<{ count: number }>(
        'SELECT COUNT(*) as count FROM email_otps WHERE email = ? AND createdAt >= ?',
        normalizedEmail,
        windowStart
      );
      if ((recentCountRow?.count ?? 0) >= 6) {
        res.status(429).json({ error: 'Too many OTP requests. Please try again in 15 minutes.' });
        return;
      }

      const otpCode = String(crypto.randomInt(100000, 1000000));
      const otpId = `otp_${crypto.randomUUID()}`;
      const now = new Date();
      const createdAt = now.toISOString();
      const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
      const codeHash = hashOtpCode(normalizedEmail, purpose, otpCode);

      // Invalidate earlier unconsumed codes for this email+purpose
      await dbRun(
        'UPDATE email_otps SET consumed = 1 WHERE email = ? AND purpose = ? AND consumed = 0',
        normalizedEmail,
        purpose
      );
      await dbRun(
        'INSERT INTO email_otps (otpId, email, purpose, codeHash, attempts, consumed, expiresAt, createdAt) VALUES (?, ?, ?, ?, 0, 0, ?, ?)',
        otpId,
        normalizedEmail,
        purpose,
        codeHash,
        expiresAt,
        createdAt
      );

      try {
        await sendOtpEmail(normalizedEmail, otpCode, purpose);
        res.json({
          ok: true,
          delivery: 'email',
          expiresInSeconds: 600,
          message: 'A 6-digit verification code has been sent to your email address.',
        });
      } catch (err) {
        await dbRun('DELETE FROM email_otps WHERE otpId = ?', otpId);
        if (err instanceof SmtpConfigurationError) {
          res.status(503).json({ error: err.message });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Unable to send verification email right now.';
        res.status(502).json({ error: msg });
      }
    })
  );

  // Sign in using Email + 6-digit OTP
  app.post(
    '/api/auth/otp/verify-login',
    asyncHandler(async (req, res) => {
      const { email, otp, portal } = req.body ?? {};
      if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }

      const normalizedEmail = email.trim().toLowerCase();
      const row = await dbGet<User & { passwordHash: string; emailVerified?: number }>(
        'SELECT * FROM users WHERE email = ?',
        normalizedEmail
      );

      if (!row) {
        res.status(404).json({ error: 'No account found with this email.' });
        return;
      }
      if (portal === 'admin' && row.role !== 'admin') {
        res.status(403).json({
          error: 'This account is registered as a student. Please use the Student Login portal.',
        });
        return;
      }

      const check = await verifyAndConsumeEmailOtp(normalizedEmail, 'login', otp);
      if (!check.ok) {
        res.status(check.status).json({ error: check.error });
        return;
      }

      await dbRun('UPDATE users SET emailVerified = 1 WHERE userId = ?', row.userId);

      const user: User = {
        userId: row.userId,
        name: row.name,
        email: row.email,
        role: row.role,
        studentId: row.studentId,
        department: row.department,
        collegeName: row.collegeName || '',
        phone: row.phone,
        emailVerified: true,
        createdAt: row.createdAt,
      };

      const token = signSessionToken(user.userId, user.role);
      setSessionCookie(res, token);
      res.json({ user, token });
    })
  );

  // Verify email address for signed-in user
  app.post(
    '/api/auth/otp/verify-email',
    requireAuth,
    asyncHandler(async (req, res) => {
      const activeUser = req.user!;
      const { otp } = req.body ?? {};
      const check = await verifyAndConsumeEmailOtp(activeUser.email.toLowerCase(), 'verify_email', otp);
      if (!check.ok) {
        res.status(check.status).json({ error: check.error });
        return;
      }

      await dbRun('UPDATE users SET emailVerified = 1 WHERE userId = ?', activeUser.userId);
      res.json({
        user: {
          ...activeUser,
          emailVerified: true,
        },
      });
    })
  );

  // Student Registration (requires verified Email OTP)
  app.post(
    '/api/auth/register',
    asyncHandler(async (req, res) => {
      const ip = req.ip || 'unknown';
      const regBucket = `register:${ip}`;
      if (isRateLimited(regBucket, 15, 15 * 60 * 1000)) {
        res.status(429).json({ error: 'Too many registration attempts. Please try again later.' });
        return;
      }
      recordRateAttempt(regBucket, 15 * 60 * 1000);

      const { name, email, password, studentId, department, collegeName, phone, otp } = req.body ?? {};
      if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
        res.status(400).json({ error: 'Please enter a valid full name (2–100 characters).' });
        return;
      }
      if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
        res.status(400).json({ error: 'Please enter a valid college email address.' });
        return;
      }
      if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
        res.status(400).json({ error: 'Password must be at least 8 characters long.' });
        return;
      }
      if (typeof studentId !== 'string' || studentId.trim().length < 3 || studentId.trim().length > 40) {
        res.status(400).json({ error: 'Please enter a valid Student ID (e.g., STU-2026-0412).' });
        return;
      }
      if (typeof collegeName !== 'string' || collegeName.trim().length < 2 || collegeName.trim().length > 140) {
        res.status(400).json({ error: 'Please enter your College / Institution name.' });
        return;
      }

      const normalizedEmail = email.trim().toLowerCase();
      const existing = await dbGet('SELECT userId FROM users WHERE email = ?', normalizedEmail);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const otpCheck = await verifyAndConsumeEmailOtp(normalizedEmail, 'register', otp);
      if (!otpCheck.ok) {
        res.status(otpCheck.status).json({ error: otpCheck.error });
        return;
      }

      const userId = `usr_${crypto.randomUUID()}`;
      const createdAt = new Date().toISOString();
      const passwordHash = hashPassword(password);
      const cleanCollege = collegeName.trim().slice(0, 140);

      await dbRun(
        'INSERT INTO users (userId, name, email, passwordHash, role, studentId, department, collegeName, phone, emailVerified, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)',
        userId,
        name.trim(),
        normalizedEmail,
        passwordHash,
        'student',
        studentId.trim(),
        typeof department === 'string' ? department.trim().slice(0, 80) : '',
        cleanCollege,
        typeof phone === 'string' ? phone.trim().slice(0, 30) : '',
        createdAt
      );

      const user: User = {
        userId,
        name: name.trim(),
        email: normalizedEmail,
        role: 'student',
        studentId: studentId.trim(),
        department: typeof department === 'string' ? department.trim().slice(0, 80) : '',
        collegeName: cleanCollege,
        phone: typeof phone === 'string' ? phone.trim().slice(0, 30) : '',
        emailVerified: true,
        createdAt,
      };

      await createNotification(
        userId,
        'Welcome to AskioFix',
        'Your student helpdesk account is verified and ready. Ask Askio AI or raise a complaint anytime.',
        null
      );

      const token = signSessionToken(userId, 'student');
      setSessionCookie(res, token);
      res.status(201).json({ user, token });
    })
  );

  // First-Run Admin Setup / Claim (or Admin Registration when ADMIN_ACCESS_CODE matches)
  app.post(
    '/api/auth/admin-setup',
    asyncHandler(async (req, res) => {
      const setupBucket = `admin-setup:${req.ip || 'unknown'}`;
      if (isRateLimited(setupBucket, 8, 15 * 60 * 1000)) {
        res.status(429).json({ error: 'Too many setup attempts. Please wait 15 minutes and try again.' });
        return;
      }

      const { name, email, password, accessCode, department, collegeName } = req.body ?? {};
      const adminCountRow = await dbGet<{ count: number }>("SELECT COUNT(*) as count FROM users WHERE role = 'admin'");
      const adminCount = adminCountRow?.count ?? 0;
      const configuredCode = process.env.ADMIN_ACCESS_CODE?.trim();

      if (adminCount > 0 && !configuredCode) {
        res.status(403).json({
          error: 'Initial admin setup is already locked. Ask an existing administrator to sign in or add you.',
        });
        return;
      }

      if (configuredCode) {
        if (typeof accessCode !== 'string' || accessCode.trim() !== configuredCode) {
          recordRateAttempt(setupBucket, 15 * 60 * 1000);
          res.status(403).json({ error: 'Invalid Admin Access Code.' });
          return;
        }
      }

      if (typeof name !== 'string' || name.trim().length < 2) {
        res.status(400).json({ error: 'Please enter your full name.' });
        return;
      }
      if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
        res.status(400).json({ error: 'Please enter a valid admin email address.' });
        return;
      }
      if (typeof password !== 'string' || password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }

      const normalizedEmail = email.trim().toLowerCase();
      const existing = await dbGet('SELECT userId FROM users WHERE email = ?', normalizedEmail);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const userId = `adm_${crypto.randomUUID()}`;
      const createdAt = new Date().toISOString();
      const passwordHash = hashPassword(password);
      const cleanCollege = typeof collegeName === 'string' ? collegeName.trim().slice(0, 140) : '';

      await dbRun(
        'INSERT INTO users (userId, name, email, passwordHash, role, studentId, department, collegeName, phone, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        userId,
        name.trim(),
        normalizedEmail,
        passwordHash,
        'admin',
        'STAFF-ADMIN',
        typeof department === 'string' && department.trim() ? department.trim() : 'Administration',
        cleanCollege,
        '',
        createdAt
      );

      if (cleanCollege) {
        await dbRun(
          "INSERT INTO settings (key, value) VALUES ('collegeName', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
          cleanCollege
        );
      }

      const user: User = {
        userId,
        name: name.trim(),
        email: normalizedEmail,
        role: 'admin',
        studentId: 'STAFF-ADMIN',
        department: typeof department === 'string' && department.trim() ? department.trim() : 'Administration',
        collegeName: cleanCollege,
        phone: '',
        createdAt,
      };

      const token = signSessionToken(userId, 'admin');
      setSessionCookie(res, token);
      res.status(201).json({ user, token });
    })
  );

  // Login (Student or Admin)
  app.post(
    '/api/auth/login',
    asyncHandler(async (req, res) => {
      const { email, password, portal } = req.body ?? {};
      if (typeof email !== 'string' || typeof password !== 'string') {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }
      const normalizedEmail = email.trim().toLowerCase();
      const loginBucket = `login:${req.ip || 'unknown'}:${normalizedEmail}`;
      if (isRateLimited(loginBucket, 10, 15 * 60 * 1000)) {
        res.status(429).json({
          error: 'Too many failed sign-in attempts. Please wait 15 minutes or sign in via Email OTP.',
        });
        return;
      }

      const row = await dbGet<User & { passwordHash: string; emailVerified?: number }>(
        'SELECT * FROM users WHERE email = ?',
        normalizedEmail
      );

      if (!row || !verifyPassword(password, row.passwordHash)) {
        recordRateAttempt(loginBucket, 15 * 60 * 1000);
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      clearRateAttempts(loginBucket);

      if (portal === 'admin' && row.role !== 'admin') {
        res.status(403).json({
          error: 'This account is registered as a student. Please use the Student Login portal.',
        });
        return;
      }

      const user: User = {
        userId: row.userId,
        name: row.name,
        email: row.email,
        role: row.role,
        studentId: row.studentId,
        department: row.department,
        collegeName: row.collegeName || '',
        phone: row.phone,
        emailVerified: Boolean(row.emailVerified),
        createdAt: row.createdAt,
      };

      const token = signSessionToken(user.userId, user.role);
      setSessionCookie(res, token);
      res.json({ user, token });
    })
  );

  // Current User Session
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  // Profile & Settings update
  app.patch(
    '/api/profile',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = req.user!;
      const { name, studentId, department, collegeName, phone } = req.body ?? {};
      if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
        res.status(400).json({ error: 'Name must be 2–100 characters.' });
        return;
      }

      const nextStudentId =
        user.role === 'student' && typeof studentId === 'string' && studentId.trim()
          ? studentId.trim().slice(0, 40)
          : user.studentId;
      const nextDepartment = typeof department === 'string' ? department.trim().slice(0, 80) : user.department;
      const nextCollege =
        typeof collegeName === 'string' ? collegeName.trim().slice(0, 140) : user.collegeName || '';
      const nextPhone = typeof phone === 'string' ? phone.trim().slice(0, 30) : user.phone;

      await dbRun(
        'UPDATE users SET name = ?, studentId = ?, department = ?, collegeName = ?, phone = ? WHERE userId = ?',
        name.trim(),
        nextStudentId,
        nextDepartment,
        nextCollege,
        nextPhone,
        user.userId
      );

      const updated = (await dbGet<Omit<User, 'emailVerified'> & { emailVerified?: number }>(
        'SELECT userId, name, email, role, studentId, department, collegeName, phone, emailVerified, createdAt FROM users WHERE userId = ?',
        user.userId
      ))!;

      res.json({
        user: {
          ...updated,
          emailVerified: Boolean(updated.emailVerified),
        },
      });
    })
  );

  app.post(
    '/api/profile/password',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = req.user!;
      const { currentPassword, newPassword } = req.body ?? {};
      if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
        res.status(400).json({ error: 'Current and new passwords are required.' });
        return;
      }
      if (newPassword.length < 8 || newPassword.length > 128) {
        res.status(400).json({ error: 'New password must be at least 8 characters.' });
        return;
      }

      const row = (await dbGet<{ passwordHash: string }>(
        'SELECT passwordHash FROM users WHERE userId = ?',
        user.userId
      ))!;
      if (!verifyPassword(currentPassword, row.passwordHash)) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }

      await dbRun('UPDATE users SET passwordHash = ? WHERE userId = ?', hashPassword(newPassword), user.userId);
      res.json({ ok: true });
    })
  );

  // Public Departments list (for Contact Support & forms)
  app.get(
    '/api/departments',
    asyncHandler(async (_req, res) => {
      const depts = await dbAll<{
        id: string;
        name: string;
        headName: string;
        headEmail: string;
        slaHours: number;
        description: string;
        active: number;
      }>('SELECT * FROM departments ORDER BY name ASC');

      const counts = await dbAll<{ dept: string; total: number; openCount: number }>(
        "SELECT assignedDepartment as dept, COUNT(*) as total, SUM(CASE WHEN status IN ('Pending','Assigned','In Progress') THEN 1 ELSE 0 END) as openCount FROM tickets WHERE assignedDepartment IS NOT NULL GROUP BY assignedDepartment"
      );
      const countMap = new Map(counts.map((c) => [c.dept, c]));

      res.json({
        departments: depts.map((d) => ({
          ...d,
          active: Boolean(d.active),
          ticketCount: countMap.get(d.name)?.total ?? 0,
          openCount: countMap.get(d.name)?.openCount ?? 0,
        })),
      });
    })
  );

  // Admin: update department details
  app.patch(
    '/api/departments/:id',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const { headName, headEmail, slaHours, description, active } = req.body ?? {};
      const dept = await dbGet('SELECT * FROM departments WHERE id = ?', id);
      if (!dept) {
        res.status(404).json({ error: 'Department not found.' });
        return;
      }
      if (typeof headName !== 'string' || headName.trim().length < 2) {
        res.status(400).json({ error: 'Department head name is required.' });
        return;
      }
      if (typeof headEmail !== 'string' || !EMAIL_REGEX.test(headEmail.trim())) {
        res.status(400).json({ error: 'Valid department email is required.' });
        return;
      }
      const sla = Number(slaHours);
      if (!Number.isFinite(sla) || sla < 1 || sla > 720) {
        res.status(400).json({ error: 'SLA hours must be between 1 and 720.' });
        return;
      }

      await dbRun(
        'UPDATE departments SET headName = ?, headEmail = ?, slaHours = ?, description = ?, active = ? WHERE id = ?',
        headName.trim().slice(0, 100),
        headEmail.trim().toLowerCase(),
        Math.round(sla),
        typeof description === 'string' ? description.trim().slice(0, 400) : '',
        active === false ? 0 : 1,
        id
      );

      const updated = (await dbGet<Record<string, unknown>>('SELECT * FROM departments WHERE id = ?', id))!;
      res.json({ department: { ...updated, active: Boolean(updated.active) } });
    })
  );

  // Create Ticket (Student or Admin)
  app.post(
    '/api/tickets',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = req.user!;
      const { title, description, category, priority, attachmentName, attachmentDataUrl } = req.body ?? {};

      if (typeof title !== 'string' || title.trim().length < 4 || title.trim().length > 160) {
        res.status(400).json({ error: 'Complaint title must be between 4 and 160 characters.' });
        return;
      }
      if (typeof description !== 'string' || description.trim().length < 10 || description.trim().length > 5000) {
        res.status(400).json({ error: 'Detailed description must be between 10 and 5000 characters.' });
        return;
      }
      if (!TICKET_CATEGORIES.includes(category)) {
        res.status(400).json({ error: 'Please select a valid complaint category.' });
        return;
      }
      if (!TICKET_PRIORITIES.includes(priority)) {
        res.status(400).json({ error: 'Please select a valid priority level.' });
        return;
      }

      let safeAttachmentName: string | null = null;
      let safeAttachmentUrl: string | null = null;
      if (attachmentDataUrl) {
        if (!isValidAttachment(attachmentDataUrl)) {
          res.status(400).json({ error: 'Invalid attachment. Upload PNG, JPG, WebP, or PDF under 2 MB.' });
          return;
        }
        safeAttachmentUrl = attachmentDataUrl;
        safeAttachmentName =
          typeof attachmentName === 'string' && attachmentName.trim()
            ? attachmentName.trim().slice(0, 120)
            : 'attachment';
      }

      const ticketId = await generateNextTicketId();
      const now = new Date().toISOString();

      await dbRun(
        `INSERT INTO tickets (
          ticketId, userId, studentName, studentEmail, studentIdCode, title, description,
          category, priority, status, assignedDepartment, assignedTo,
          attachmentName, attachmentDataUrl, resolutionDetails, feedbackRating, feedbackComment,
          createdAt, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', NULL, NULL, ?, ?, NULL, NULL, NULL, ?, ?)`,
        ticketId,
        user.userId,
        user.name,
        user.email,
        user.studentId,
        title.trim(),
        description.trim(),
        category,
        priority,
        safeAttachmentName,
        safeAttachmentUrl,
        now,
        now
      );

      await addTimelineEvent(
        ticketId,
        user.userId,
        user.name,
        user.role,
        'CREATED',
        `Ticket ${ticketId} submitted under ${category} (${priority} priority).`
      );

      await createNotification(
        user.userId,
        `Ticket ${ticketId} Created`,
        `Your complaint "${title.trim()}" has been registered with status Pending.`,
        ticketId
      );

      await notifyAllAdmins(
        `New Ticket ${ticketId}`,
        `${user.name} submitted a ${priority} priority ${category} complaint: "${title.trim()}".`,
        ticketId
      );

      const created = (await dbGet<Ticket>('SELECT * FROM tickets WHERE ticketId = ?', ticketId))!;
      res.status(201).json({ ticket: created });
    })
  );

  // List Tickets (Scoped: Student sees own tickets, Admin sees all with filters)
  app.get(
    '/api/tickets',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = req.user!;
      const { search, status, category, priority, department } = req.query;

      const conditions: string[] = [];
      const params: (string | number)[] = [];

      if (user.role !== 'admin') {
        conditions.push('userId = ?');
        params.push(user.userId);
      }

      if (typeof status === 'string' && status !== 'All' && TICKET_STATUSES.includes(status as Ticket['status'])) {
        conditions.push('status = ?');
        params.push(status);
      }
      if (
        typeof category === 'string' &&
        category !== 'All' &&
        TICKET_CATEGORIES.includes(category as Ticket['category'])
      ) {
        conditions.push('category = ?');
        params.push(category);
      }
      if (
        typeof priority === 'string' &&
        priority !== 'All' &&
        TICKET_PRIORITIES.includes(priority as Ticket['priority'])
      ) {
        conditions.push('priority = ?');
        params.push(priority);
      }
      if (typeof department === 'string' && department !== 'All') {
        if (department === 'Unassigned') {
          conditions.push('assignedDepartment IS NULL');
        } else {
          conditions.push('assignedDepartment = ?');
          params.push(department);
        }
      }
      if (typeof search === 'string' && search.trim()) {
        const q = `%${search.trim().toLowerCase()}%`;
        conditions.push(
          '(LOWER(ticketId) LIKE ? OR LOWER(title) LIKE ? OR LOWER(studentName) LIKE ? OR LOWER(studentIdCode) LIKE ?)'
        );
        params.push(q, q, q, q);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const tickets = await dbAll<Ticket>(`SELECT * FROM tickets ${whereClause} ORDER BY updatedAt DESC`, ...params);

      res.json({ tickets });
    })
  );

  // Get Ticket Details + Timeline + Messages (Internal messages hidden from students)
  app.get(
    '/api/tickets/:ticketId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = req.user!;
      const { ticketId } = req.params;
      const ticket = await dbGet<Ticket>('SELECT * FROM tickets WHERE ticketId = ?', ticketId);

      if (!ticket) {
        res.status(404).json({ error: 'Ticket not found.' });
        return;
      }

      if (user.role !== 'admin' && ticket.userId !== user.userId) {
        res.status(403).json({ error: 'You do not have permission to view this ticket.' });
        return;
      }

      const timeline =
        user.role === 'admin'
          ? await dbAll('SELECT * FROM ticket_timeline WHERE ticketId = ? ORDER BY createdAt ASC', ticketId)
          : await dbAll(
              "SELECT * FROM ticket_timeline WHERE ticketId = ? AND eventType != 'INTERNAL_NOTE' ORDER BY createdAt ASC",
              ticketId
            );

      const messages =
        user.role === 'admin'
          ? await dbAll<Record<string, unknown>>(
              'SELECT * FROM messages WHERE ticketId = ? ORDER BY createdAt ASC',
              ticketId
            )
          : await dbAll<Record<string, unknown>>(
              'SELECT * FROM messages WHERE ticketId = ? AND isInternal = 0 ORDER BY createdAt ASC',
              ticketId
            );

      res.json({
        ticket,
        timeline,
        messages: messages.map((m) => ({
          ...m,
          isInternal: Boolean(m.isInternal),
        })),
      });
    })
  );

  // Delete Ticket (Admin can delete any ticket; Student can delete only their own ticket)
  app.delete(
    '/api/tickets/:ticketId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = req.user!;
      const { ticketId } = req.params;

      const existing = await dbGet<Ticket>('SELECT * FROM tickets WHERE ticketId = ?', ticketId);
      if (!existing) {
        res.status(404).json({ error: 'Ticket not found.' });
        return;
      }

      if (user.role !== 'admin' && existing.userId !== user.userId) {
        res.status(403).json({ error: 'You do not have permission to delete this ticket.' });
        return;
      }

      await dbTransaction(async (tx) => {
        await tx.run('DELETE FROM notifications WHERE ticketId = ?', ticketId);
        await tx.run('DELETE FROM messages WHERE ticketId = ?', ticketId);
        await tx.run('DELETE FROM ticket_timeline WHERE ticketId = ?', ticketId);
        await tx.run('DELETE FROM tickets WHERE ticketId = ?', ticketId);
      });

      res.json({ ok: true, ticketId });
    })
  );

  // Admin: Update Ticket (Assign department/staff, change status, priority, resolutionDetails)
  app.patch(
    '/api/tickets/:ticketId',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const admin = req.user!;
      const { ticketId } = req.params;
      const existing = await dbGet<Ticket>('SELECT * FROM tickets WHERE ticketId = ?', ticketId);

      if (!existing) {
        res.status(404).json({ error: 'Ticket not found.' });
        return;
      }

      const { status, priority, assignedDepartment, assignedTo, resolutionDetails } = req.body ?? {};
      if (
        assignedDepartment !== undefined &&
        assignedDepartment !== null &&
        typeof assignedDepartment !== 'string'
      ) {
        res.status(400).json({ error: 'Invalid department value.' });
        return;
      }
      if (assignedTo !== undefined && assignedTo !== null && typeof assignedTo !== 'string') {
        res.status(400).json({ error: 'Invalid assigned staff value.' });
        return;
      }
      if (
        resolutionDetails !== undefined &&
        resolutionDetails !== null &&
        typeof resolutionDetails !== 'string'
      ) {
        res.status(400).json({ error: 'Invalid resolution details value.' });
        return;
      }

      const nextPriority = priority ?? existing.priority;
      const nextDept =
        assignedDepartment !== undefined
          ? assignedDepartment?.trim().slice(0, 100) || null
          : existing.assignedDepartment;
      const nextAssignee =
        assignedTo !== undefined ? assignedTo?.trim().slice(0, 100) || null : existing.assignedTo;
      const nextResolution =
        resolutionDetails !== undefined
          ? resolutionDetails?.trim().slice(0, 4000) || null
          : existing.resolutionDetails;

      let nextStatus = status ?? existing.status;
      if (existing.status === 'Pending' && nextStatus === 'Pending' && (nextDept || nextAssignee)) {
        nextStatus = 'Assigned';
      }

      if (!TICKET_STATUSES.includes(nextStatus)) {
        res.status(400).json({ error: 'Invalid ticket status.' });
        return;
      }
      if (!TICKET_PRIORITIES.includes(nextPriority)) {
        res.status(400).json({ error: 'Invalid ticket priority.' });
        return;
      }
      if (nextDept && !(DEPARTMENT_NAMES as readonly string[]).includes(nextDept)) {
        const deptExists = await dbGet('SELECT id FROM departments WHERE name = ?', nextDept);
        if (!deptExists) {
          res.status(400).json({ error: 'Selected department does not exist.' });
          return;
        }
      }

      const now = new Date().toISOString();
      await dbRun(
        `UPDATE tickets
         SET status = ?, priority = ?, assignedDepartment = ?, assignedTo = ?, resolutionDetails = ?, updatedAt = ?
         WHERE ticketId = ?`,
        nextStatus,
        nextPriority,
        nextDept,
        nextAssignee,
        nextResolution,
        now,
        ticketId
      );

      const changes: string[] = [];
      if (nextDept !== existing.assignedDepartment || nextAssignee !== existing.assignedTo) {
        const deptLabel = nextDept || 'Unassigned';
        const staffLabel = nextAssignee ? ` (${nextAssignee})` : '';
        changes.push(`Assigned to ${deptLabel}${staffLabel}`);
        await createNotification(
          existing.userId,
          `Ticket ${ticketId} Assigned`,
          `Your ticket has been assigned to ${deptLabel}${staffLabel}.`,
          ticketId
        );
      }
      if (nextStatus !== existing.status) {
        changes.push(`Status changed from ${existing.status} to ${nextStatus}`);
        const notifTitle =
          nextStatus === 'Resolved'
            ? `Ticket ${ticketId} Resolved`
            : nextStatus === 'Closed'
              ? `Ticket ${ticketId} Closed`
              : `Ticket ${ticketId} Updated`;
        await createNotification(
          existing.userId,
          notifTitle,
          `Ticket status updated to ${nextStatus}.${nextResolution && nextStatus === 'Resolved' ? ` Resolution: ${nextResolution}` : ''}`,
          ticketId
        );
      }
      if (nextPriority !== existing.priority) {
        changes.push(`Priority changed from ${existing.priority} to ${nextPriority}`);
      }
      if (nextResolution !== existing.resolutionDetails && nextResolution) {
        changes.push(`Resolution notes updated`);
      }

      if (changes.length > 0) {
        await addTimelineEvent(ticketId, admin.userId, admin.name, 'admin', 'UPDATED', changes.join(' · '));
      }

      const updated = (await dbGet<Ticket>('SELECT * FROM tickets WHERE ticketId = ?', ticketId))!;
      res.json({ ticket: updated });
    })
  );

  // Post Message on Ticket (Student reply OR Admin student-visible reply / internal remark)
  app.post(
    '/api/tickets/:ticketId/messages',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = req.user!;
      const { ticketId } = req.params;
      const { message, isInternal } = req.body ?? {};

      const ticket = await dbGet<Ticket>('SELECT * FROM tickets WHERE ticketId = ?', ticketId);
      if (!ticket) {
        res.status(404).json({ error: 'Ticket not found.' });
        return;
      }
      if (user.role !== 'admin' && ticket.userId !== user.userId) {
        res.status(403).json({ error: 'You cannot post messages on this ticket.' });
        return;
      }
      if (typeof message !== 'string' || message.trim().length < 1 || message.trim().length > 3000) {
        res.status(400).json({ error: 'Message must be between 1 and 3000 characters.' });
        return;
      }

      const internalFlag = user.role === 'admin' && Boolean(isInternal) ? 1 : 0;
      const messageId = `msg_${crypto.randomUUID()}`;
      const now = new Date().toISOString();

      await dbRun(
        'INSERT INTO messages (messageId, ticketId, senderId, senderName, senderRole, message, isInternal, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        messageId,
        ticketId,
        user.userId,
        user.name,
        user.role,
        message.trim(),
        internalFlag,
        now
      );

      await dbRun('UPDATE tickets SET updatedAt = ? WHERE ticketId = ?', now, ticketId);

      if (internalFlag) {
        await addTimelineEvent(ticketId, user.userId, user.name, 'admin', 'INTERNAL_NOTE', 'Added an internal staff remark.');
      } else if (user.role === 'admin') {
        await addTimelineEvent(ticketId, user.userId, user.name, 'admin', 'ADMIN_REPLY', 'Sent a response to the student.');
        await createNotification(
          ticket.userId,
          `New Reply on ${ticketId}`,
          `${user.name} responded: "${message.trim().slice(0, 100)}"`,
          ticketId
        );
      } else {
        await addTimelineEvent(ticketId, user.userId, user.name, 'student', 'STUDENT_REPLY', 'Student added a follow-up message.');
        await notifyAllAdmins(
          `Student Reply on ${ticketId}`,
          `${user.name} replied on ticket ${ticketId}: "${message.trim().slice(0, 100)}"`,
          ticketId
        );
      }

      res.status(201).json({
        message: {
          messageId,
          ticketId,
          senderId: user.userId,
          senderName: user.name,
          senderRole: user.role,
          message: message.trim(),
          isInternal: Boolean(internalFlag),
          createdAt: now,
        },
      });
    })
  );

  // Student Feedback & Rating on Resolved/Closed Ticket
  app.post(
    '/api/tickets/:ticketId/feedback',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = req.user!;
      const { ticketId } = req.params;
      const { rating, comment } = req.body ?? {};

      const ticket = await dbGet<Ticket>('SELECT * FROM tickets WHERE ticketId = ?', ticketId);
      if (!ticket) {
        res.status(404).json({ error: 'Ticket not found.' });
        return;
      }
      if (ticket.userId !== user.userId) {
        res.status(403).json({ error: 'Only the ticket owner can submit feedback.' });
        return;
      }
      if (ticket.status !== 'Resolved' && ticket.status !== 'Closed') {
        res.status(400).json({ error: 'Feedback can be submitted once the ticket is Resolved or Closed.' });
        return;
      }
      const numRating = Number(rating);
      if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
        res.status(400).json({ error: 'Rating must be an integer between 1 and 5.' });
        return;
      }

      const safeComment = typeof comment === 'string' ? comment.trim().slice(0, 1000) : '';
      const now = new Date().toISOString();

      await dbRun(
        'UPDATE tickets SET feedbackRating = ?, feedbackComment = ?, updatedAt = ? WHERE ticketId = ?',
        numRating,
        safeComment,
        now,
        ticketId
      );

      await addTimelineEvent(
        ticketId,
        user.userId,
        user.name,
        'student',
        'FEEDBACK',
        `Student rated resolution ${numRating}/5.`
      );

      const updated = (await dbGet<Ticket>('SELECT * FROM tickets WHERE ticketId = ?', ticketId))!;
      res.json({ ticket: updated });
    })
  );

  // Notifications
  app.get(
    '/api/notifications',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = req.user!;
      const rows = await dbAll<Record<string, unknown>>(
        'SELECT * FROM notifications WHERE userId = ? ORDER BY createdAt DESC LIMIT 50',
        user.userId
      );

      res.json({
        notifications: rows.map((r) => ({ ...r, read: Boolean(r.read) })),
      });
    })
  );

  app.patch(
    '/api/notifications/:id/read',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = req.user!;
      await dbRun(
        'UPDATE notifications SET read = 1 WHERE notificationId = ? AND userId = ?',
        req.params.id,
        user.userId
      );
      res.json({ ok: true });
    })
  );

  app.post(
    '/api/notifications/read-all',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = req.user!;
      await dbRun('UPDATE notifications SET read = 1 WHERE userId = ?', user.userId);
      res.json({ ok: true });
    })
  );

  // Askio AI Chat History & Gemini Endpoint
  app.get(
    '/api/ai/chats',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = req.user!;
      const sessions = await dbAll('SELECT * FROM chat_sessions WHERE userId = ? ORDER BY updatedAt DESC', user.userId);
      res.json({ sessions });
    })
  );

  app.post(
    '/api/ai/chats',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = req.user!;
      const chatId = `chat_${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      const title =
        typeof req.body?.title === 'string' && req.body.title.trim()
          ? req.body.title.trim().slice(0, 80)
          : 'New Helpdesk Inquiry';
      await dbRun(
        'INSERT INTO chat_sessions (chatId, userId, title, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?)',
        chatId,
        user.userId,
        title,
        now,
        now
      );
      res.status(201).json({
        session: { chatId, userId: user.userId, title, createdAt: now, updatedAt: now, messages: [] },
      });
    })
  );

  app.get(
    '/api/ai/chats/:chatId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = req.user!;
      const session = await dbGet<Record<string, unknown>>(
        'SELECT * FROM chat_sessions WHERE chatId = ? AND userId = ?',
        req.params.chatId,
        user.userId
      );
      if (!session) {
        res.status(404).json({ error: 'Chat session not found.' });
        return;
      }
      const messages = await dbAll<Record<string, unknown>>(
        'SELECT * FROM chat_messages WHERE chatId = ? ORDER BY createdAt ASC',
        req.params.chatId
      );
      res.json({
        session: {
          ...session,
          messages: messages.map((m) => ({ ...m, suggestTicket: Boolean(m.suggestTicket) })),
        },
      });
    })
  );

  app.post(
    '/api/ai/chat',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = req.user!;
      const { chatId: providedChatId, message } = req.body ?? {};
      if (typeof message !== 'string' || !message.trim() || message.trim().length > 3000) {
        res.status(400).json({ error: 'Please enter a message (max 3000 characters).' });
        return;
      }

      let chatId = typeof providedChatId === 'string' ? providedChatId : '';
      const now = new Date().toISOString();

      if (chatId) {
        const owned = await dbGet('SELECT chatId FROM chat_sessions WHERE chatId = ? AND userId = ?', chatId, user.userId);
        if (!owned) {
          res.status(404).json({ error: 'Chat session not found.' });
          return;
        }
      } else {
        chatId = `chat_${crypto.randomUUID()}`;
        const title = message.trim().slice(0, 60) + (message.trim().length > 60 ? '...' : '');
        await dbRun(
          'INSERT INTO chat_sessions (chatId, userId, title, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?)',
          chatId,
          user.userId,
          title,
          now,
          now
        );
      }

      const history = await dbAll<{ role: 'user' | 'assistant'; content: string }>(
        'SELECT role, content FROM chat_messages WHERE chatId = ? ORDER BY createdAt ASC',
        chatId
      );

      try {
        const campusSetting = await dbGet<{ value: string }>("SELECT value FROM settings WHERE key = 'collegeName'");
        const activeCollege = user.collegeName || campusSetting?.value || 'Medi-Caps University, Indore';
        const aiReply = await generateAskioReply(history, message.trim(), user.name, activeCollege);

        const userMsgId = `cm_${crypto.randomUUID()}`;
        const aiMsgId = `cm_${crypto.randomUUID()}`;
        const userTime = new Date().toISOString();
        const aiTime = new Date(Date.now() + 1).toISOString();

        await dbRun(
          'INSERT INTO chat_messages (messageId, chatId, role, content, suggestTicket, suggestedDepartment, createdAt) VALUES (?, ?, ?, ?, 0, NULL, ?)',
          userMsgId,
          chatId,
          'user',
          message.trim(),
          userTime
        );

        await dbRun(
          'INSERT INTO chat_messages (messageId, chatId, role, content, suggestTicket, suggestedDepartment, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
          aiMsgId,
          chatId,
          'assistant',
          aiReply.reply,
          aiReply.suggestTicket ? 1 : 0,
          aiReply.suggestedDepartment,
          aiTime
        );

        const currentSession = await dbGet<{ title: string }>('SELECT title FROM chat_sessions WHERE chatId = ?', chatId);
        const nextTitle =
          currentSession?.title === 'New Helpdesk Inquiry'
            ? message.trim().slice(0, 60) + (message.trim().length > 60 ? '...' : '')
            : currentSession?.title || message.trim().slice(0, 60);

        await dbRun('UPDATE chat_sessions SET title = ?, updatedAt = ? WHERE chatId = ?', nextTitle, aiTime, chatId);

        res.json({
          chatId,
          title: nextTitle,
          userMessage: {
            messageId: userMsgId,
            chatId,
            role: 'user',
            content: message.trim(),
            suggestTicket: false,
            createdAt: userTime,
          },
          assistantMessage: {
            messageId: aiMsgId,
            chatId,
            role: 'assistant',
            content: aiReply.reply,
            suggestTicket: aiReply.suggestTicket,
            suggestedDepartment: aiReply.suggestedDepartment,
            createdAt: aiTime,
          },
        });
      } catch (err) {
        const status = err instanceof GeminiApiError ? err.status : 502;
        const msg = err instanceof Error ? err.message : 'Failed to communicate with Askio AI.';
        res.status(status).json({ error: msg });
      }
    })
  );

  app.post(
    '/api/ai/extract-ticket',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = req.user!;
      const { chatId } = req.body ?? {};
      if (typeof chatId !== 'string' || !chatId) {
        res.status(400).json({ error: 'Chat session ID is required.' });
        return;
      }

      const owned = await dbGet('SELECT chatId FROM chat_sessions WHERE chatId = ? AND userId = ?', chatId, user.userId);
      if (!owned) {
        res.status(404).json({ error: 'Chat session not found.' });
        return;
      }

      const messages = await dbAll<{ role: 'user' | 'assistant'; content: string }>(
        'SELECT role, content FROM chat_messages WHERE chatId = ? ORDER BY createdAt ASC',
        chatId
      );

      if (messages.length === 0) {
        res.status(400).json({ error: 'Send at least one message in the chat before creating a ticket.' });
        return;
      }

      try {
        const draft = await extractTicketFromConversation(messages);
        res.json({ draft });
      } catch (err) {
        const status = err instanceof GeminiApiError ? err.status : 502;
        const msg = err instanceof Error ? err.message : 'Could not extract ticket details.';
        res.status(status).json({ error: msg });
      }
    })
  );

  // Admin: Analytics
  app.get(
    '/api/admin/analytics',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const summaryRow = await dbGet<{
        total: number | null;
        pending: number | null;
        active: number | null;
        resolved: number | null;
        closed: number | null;
        avgRating: number | null;
      }>(
        `SELECT
          COUNT(*) as total,
          SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) as pending,
          SUM(CASE WHEN status IN ('Assigned', 'In Progress') THEN 1 ELSE 0 END) as active,
          SUM(CASE WHEN status = 'Resolved' THEN 1 ELSE 0 END) as resolved,
          SUM(CASE WHEN status = 'Closed' THEN 1 ELSE 0 END) as closed,
          AVG(feedbackRating) as avgRating
        FROM tickets`
      );

      const byCategory = await dbAll<{ category: string; count: number }>(
        'SELECT category, COUNT(*) as count FROM tickets GROUP BY category ORDER BY count DESC'
      );

      const byStatusRaw = await dbAll<{ status: string; count: number }>(
        'SELECT status, COUNT(*) as count FROM tickets GROUP BY status'
      );
      const statusMap = new Map(byStatusRaw.map((s) => [s.status, s.count]));
      const byStatus = TICKET_STATUSES.map((s) => ({ status: s, count: statusMap.get(s) ?? 0 }));

      const deptList = await dbAll<{ name: string }>('SELECT name FROM departments ORDER BY name ASC');
      const deptStatsRaw = await dbAll<{ department: string; total: number; open: number; resolved: number }>(
        `SELECT
          COALESCE(assignedDepartment, 'Unassigned') as department,
          COUNT(*) as total,
          SUM(CASE WHEN status IN ('Pending','Assigned','In Progress') THEN 1 ELSE 0 END) as open,
          SUM(CASE WHEN status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved
        FROM tickets
        GROUP BY COALESCE(assignedDepartment, 'Unassigned')`
      );
      const deptMap = new Map(deptStatsRaw.map((d) => [d.department, d]));
      const byDepartment = deptList.map((d) => ({
        department: d.name,
        total: deptMap.get(d.name)?.total ?? 0,
        open: deptMap.get(d.name)?.open ?? 0,
        resolved: deptMap.get(d.name)?.resolved ?? 0,
      }));
      if (deptMap.has('Unassigned')) {
        byDepartment.unshift(deptMap.get('Unassigned')!);
      }

      const monthlyRows = await dbAll<{ month: string; created: number; resolved: number }>(
        `SELECT
          SUBSTR(createdAt, 1, 7) as month,
          COUNT(*) as created,
          SUM(CASE WHEN status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) as resolved
        FROM tickets
        GROUP BY SUBSTR(createdAt, 1, 7)
        ORDER BY month ASC
        LIMIT 12`
      );

      res.json({
        analytics: {
          summary: {
            total: summaryRow?.total ?? 0,
            pending: summaryRow?.pending ?? 0,
            active: summaryRow?.active ?? 0,
            resolved: summaryRow?.resolved ?? 0,
            closed: summaryRow?.closed ?? 0,
            avgRating: summaryRow?.avgRating ? Number(Number(summaryRow.avgRating).toFixed(1)) : null,
          },
          byCategory,
          byStatus,
          byDepartment,
          monthly: monthlyRows,
        },
      });
    })
  );

  // Admin: User Management
  app.get(
    '/api/admin/users',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const users = await dbAll(
        `SELECT u.userId, u.name, u.email, u.role, u.studentId, u.department, u.collegeName, u.phone, u.createdAt,
          (SELECT COUNT(*) FROM tickets t WHERE t.userId = u.userId) as ticketCount
         FROM users u
         ORDER BY u.createdAt DESC`
      );
      res.json({ users });
    })
  );

  app.post(
    '/api/admin/users',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const { name, email, password, role, studentId, department, collegeName } = req.body ?? {};
      if (typeof name !== 'string' || name.trim().length < 2) {
        res.status(400).json({ error: 'Name must be at least 2 characters.' });
        return;
      }
      if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
        res.status(400).json({ error: 'Valid email is required.' });
        return;
      }
      if (typeof password !== 'string' || password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }
      if (role !== 'student' && role !== 'admin') {
        res.status(400).json({ error: 'Role must be student or admin.' });
        return;
      }
      const normalizedEmail = email.trim().toLowerCase();
      const existing = await dbGet('SELECT userId FROM users WHERE email = ?', normalizedEmail);
      if (existing) {
        res.status(409).json({ error: 'A user with this email already exists.' });
        return;
      }

      const userId = `${role === 'admin' ? 'adm' : 'usr'}_${crypto.randomUUID()}`;
      const createdAt = new Date().toISOString();
      await dbRun(
        'INSERT INTO users (userId, name, email, passwordHash, role, studentId, department, collegeName, phone, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        userId,
        name.trim(),
        normalizedEmail,
        hashPassword(password),
        role,
        typeof studentId === 'string' && studentId.trim() ? studentId.trim() : role === 'admin' ? 'STAFF' : 'STU-NEW',
        typeof department === 'string' ? department.trim() : '',
        typeof collegeName === 'string' ? collegeName.trim().slice(0, 140) : '',
        '',
        createdAt
      );

      const created = (await dbGet<Record<string, unknown>>(
        'SELECT userId, name, email, role, studentId, department, collegeName, phone, createdAt FROM users WHERE userId = ?',
        userId
      ))!;
      res.status(201).json({ user: { ...created, ticketCount: 0 } });
    })
  );

  app.patch(
    '/api/admin/users/:userId/role',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const actor = req.user!;
      const { userId } = req.params;
      const { role } = req.body ?? {};
      if (role !== 'student' && role !== 'admin') {
        res.status(400).json({ error: 'Role must be student or admin.' });
        return;
      }
      if (actor.userId === userId && role !== 'admin') {
        res.status(400).json({ error: 'You cannot demote your own active admin account.' });
        return;
      }
      if (role === 'student') {
        const adminCountRow = await dbGet<{ count: number }>(
          "SELECT COUNT(*) as count FROM users WHERE role = 'admin'"
        );
        if ((adminCountRow?.count ?? 0) <= 1) {
          res.status(400).json({ error: 'Cannot remove the last administrator account.' });
          return;
        }
      }
      await dbRun('UPDATE users SET role = ? WHERE userId = ?', role, userId);
      const updated = await dbGet(
        'SELECT userId, name, email, role, studentId, department, collegeName, phone, createdAt FROM users WHERE userId = ?',
        userId
      );
      if (!updated) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      res.json({ user: updated });
    })
  );

  // Ensure unmatched /api/* routes return JSON 404 rather than HTML SPA fallback
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Ensure any middleware/body-parser/runtime errors on /api/* always return JSON without internal details
  app.use(
    '/api',
    (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      const status =
        typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 500;
      if (status >= 500) {
        console.error('API internal error:', err instanceof Error ? err.message : 'Unexpected failure');
      }
      const message =
        status >= 400 && status < 500 && err instanceof Error
          ? err.message
          : 'Internal server error.';
      res.status(status).json({ error: message });
    }
  );

  // Vite dev middleware or static dist serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`AskioFix server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    httpServer.close(() => {
      void closeDatabase().finally(() => process.exit(0));
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start AskioFix server:', err);
  process.exit(1);
});
