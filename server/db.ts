import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

const { Pool, types } = pg;

// Ensure PostgreSQL COUNT/SUM (int8 -> oid 20) and AVG/NUMERIC (oid 1700) return JS numbers, matching SQLite.
types.setTypeParser(20, (val: string) => parseInt(val, 10));
types.setTypeParser(1700, (val: string) => parseFloat(val));

export interface DbClient {
  get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]>;
  run(sql: string, ...params: unknown[]): Promise<{ changes: number }>;
}

const PG_KEY_MAP: Record<string, string> = {
  userid: 'userId',
  passwordhash: 'passwordHash',
  studentid: 'studentId',
  collegename: 'collegeName',
  emailverified: 'emailVerified',
  createdat: 'createdAt',
  headname: 'headName',
  heademail: 'headEmail',
  slahours: 'slaHours',
  ticketid: 'ticketId',
  studentname: 'studentName',
  studentemail: 'studentEmail',
  studentidcode: 'studentIdCode',
  assigneddepartment: 'assignedDepartment',
  assignedto: 'assignedTo',
  attachmentname: 'attachmentName',
  attachmentdataurl: 'attachmentDataUrl',
  resolutiondetails: 'resolutionDetails',
  feedbackrating: 'feedbackRating',
  feedbackcomment: 'feedbackComment',
  updatedat: 'updatedAt',
  actorid: 'actorId',
  actorname: 'actorName',
  actorrole: 'actorRole',
  eventtype: 'eventType',
  messageid: 'messageId',
  senderid: 'senderId',
  sendername: 'senderName',
  senderrole: 'senderRole',
  isinternal: 'isInternal',
  notificationid: 'notificationId',
  chatid: 'chatId',
  suggestticket: 'suggestTicket',
  suggesteddepartment: 'suggestedDepartment',
  otpid: 'otpId',
  codehash: 'codeHash',
  expiresat: 'expiresAt',
  opencount: 'openCount',
  maxseq: 'maxSeq',
  avgrating: 'avgRating',
  ticketcount: 'ticketCount',
};

function normalizePgRow<T>(row: Record<string, unknown>): T {
  const mapped: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    const canonicalKey = PG_KEY_MAP[key] ?? key;
    mapped[canonicalKey] = value;
  }
  return mapped as T;
}

function toPgSql(sql: string): string {
  let out = '';
  let paramIndex = 1;
  let inSingleQuote = false;

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "'";
        i += 1;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }
    if (!inSingleQuote && ch === '?') {
      out += `$${paramIndex}`;
      paramIndex += 1;
      continue;
    }
    out += ch;
  }

  return out;
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    userId TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    passwordHash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('student', 'admin')),
    studentId TEXT NOT NULL DEFAULT '',
    department TEXT NOT NULL DEFAULT '',
    collegeName TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    emailVerified INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS departments (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    headName TEXT NOT NULL,
    headEmail TEXT NOT NULL,
    slaHours INTEGER NOT NULL DEFAULT 24,
    description TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS ticket_counter (
    year INTEGER PRIMARY KEY,
    seq INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS tickets (
    ticketId TEXT PRIMARY KEY,
    userId TEXT NOT NULL,
    studentName TEXT NOT NULL,
    studentEmail TEXT NOT NULL,
    studentIdCode TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    priority TEXT NOT NULL,
    status TEXT NOT NULL,
    assignedDepartment TEXT,
    assignedTo TEXT,
    attachmentName TEXT,
    attachmentDataUrl TEXT,
    resolutionDetails TEXT,
    feedbackRating INTEGER,
    feedbackComment TEXT,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    FOREIGN KEY (userId) REFERENCES users(userId) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS ticket_timeline (
    id TEXT PRIMARY KEY,
    ticketId TEXT NOT NULL,
    actorId TEXT NOT NULL,
    actorName TEXT NOT NULL,
    actorRole TEXT NOT NULL,
    eventType TEXT NOT NULL,
    summary TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    FOREIGN KEY (ticketId) REFERENCES tickets(ticketId) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS messages (
    messageId TEXT PRIMARY KEY,
    ticketId TEXT NOT NULL,
    senderId TEXT NOT NULL,
    senderName TEXT NOT NULL,
    senderRole TEXT NOT NULL,
    message TEXT NOT NULL,
    isInternal INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL,
    FOREIGN KEY (ticketId) REFERENCES tickets(ticketId) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
    notificationId TEXT PRIMARY KEY,
    userId TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    ticketId TEXT,
    read INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL,
    FOREIGN KEY (userId) REFERENCES users(userId) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS chat_sessions (
    chatId TEXT PRIMARY KEY,
    userId TEXT NOT NULL,
    title TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    FOREIGN KEY (userId) REFERENCES users(userId) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS chat_messages (
    messageId TEXT PRIMARY KEY,
    chatId TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    suggestTicket INTEGER NOT NULL DEFAULT 0,
    suggestedDepartment TEXT,
    createdAt TEXT NOT NULL,
    FOREIGN KEY (chatId) REFERENCES chat_sessions(chatId) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS email_otps (
    otpId TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('login', 'register', 'verify_email')),
    codeHash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    consumed INTEGER NOT NULL DEFAULT 0,
    expiresAt TEXT NOT NULL,
    createdAt TEXT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_tickets_user ON tickets(userId)',
  'CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status)',
  'CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(userId, read)',
  'CREATE INDEX IF NOT EXISTS idx_messages_ticket ON messages(ticketId)',
  'CREATE INDEX IF NOT EXISTS idx_timeline_ticket ON ticket_timeline(ticketId)',
  'CREATE INDEX IF NOT EXISTS idx_chat_sessions_user ON chat_sessions(userId)',
  'CREATE INDEX IF NOT EXISTS idx_email_otps_lookup ON email_otps(email, purpose, createdAt)',
];

const DEFAULT_COLLEGE_NAME = 'Medi-Caps University, Indore';

const DEFAULT_DEPARTMENTS = [
  {
    id: 'dept-academic',
    name: 'Academic Department',
    headName: 'Dr. Kavita Rao',
    headEmail: 'academics@askiofix.edu',
    slaHours: 24,
    description: 'Course registration, attendance corrections, syllabus inquiries, and faculty advising.',
  },
  {
    id: 'dept-exam',
    name: 'Examination Cell',
    headName: 'Prof. Arvind Menon',
    headEmail: 'exams@askiofix.edu',
    slaHours: 12,
    description: 'Admit cards, exam timetables, revaluation requests, transcripts, and grade sheets.',
  },
  {
    id: 'dept-fees',
    name: 'Accounts and Fees',
    headName: 'Meera Krishnan',
    headEmail: 'accounts@askiofix.edu',
    slaHours: 24,
    description: 'Tuition fee receipts, scholarship disbursements, refund tracking, and installment requests.',
  },
  {
    id: 'dept-it',
    name: 'IT Support',
    headName: 'Rohan Deshmukh',
    headEmail: 'itsupport@askiofix.edu',
    slaHours: 6,
    description: 'Campus Wi-Fi, student portal logins, institutional email, LMS access, and lab software.',
  },
  {
    id: 'dept-hostel',
    name: 'Hostel Management',
    headName: 'Suresh Nair',
    headEmail: 'hostel@askiofix.edu',
    slaHours: 12,
    description: 'Room allotment, maintenance repairs, mess feedback, and hostel leave passes.',
  },
  {
    id: 'dept-transport',
    name: 'Transport Department',
    headName: 'Vikramjit Singh',
    headEmail: 'transport@askiofix.edu',
    slaHours: 18,
    description: 'Campus shuttle passes, route schedules, bus pass renewals, and stop requests.',
  },
  {
    id: 'dept-library',
    name: 'Library',
    headName: 'Ananya Chatterjee',
    headEmail: 'library@askiofix.edu',
    slaHours: 24,
    description: 'Book renewals, digital journal access, library fines, and study room reservations.',
  },
  {
    id: 'dept-admin',
    name: 'Administration',
    headName: 'Rajeshwari Iyer',
    headEmail: 'admin@askiofix.edu',
    slaHours: 24,
    description: 'ID cards, bonafide certificates, campus infrastructure, security, and general governance.',
  },
];

let sqliteDb: DatabaseSync | null = null;
let pgPool: pg.Pool | null = null;
let dbMode: 'postgres' | 'sqlite' = 'sqlite';
let initialized = false;
let initPromise: Promise<void> | null = null;

function getSqliteDbPath(): string {
  const customPath = process.env.SQLITE_DB_PATH?.trim();
  if (customPath) {
    const resolved = path.resolve(customPath);
    const dir = path.dirname(resolved);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return resolved;
  }
  const dataDir = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return path.join(dataDir, 'askiofix.db');
}

function getConfiguredDatabaseUrl(): string | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  if (!/^postgres(ql)?:\/\//i.test(url)) {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection string (postgres:// or postgresql://).');
  }
  return url;
}

function createPgPool(connectionString: string): pg.Pool {
  const lower = connectionString.toLowerCase();
  const isLocalHost =
    lower.includes('@localhost') || lower.includes('@127.0.0.1') || lower.includes('@::1');
  const disableSsl =
    process.env.PGSSLMODE?.toLowerCase() === 'disable' ||
    lower.includes('sslmode=disable') ||
    (isLocalHost && !lower.includes('sslmode=require'));

  const pool = new Pool({
    connectionString,
    ssl: disableSsl ? false : { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
  });

  pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL pool error:', err.message);
  });

  return pool;
}

function makeSqliteClient(db: DatabaseSync): DbClient {
  return {
    async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]) {
      return db.prepare(sql).get(...(params as never[])) as T | undefined;
    },
    async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]) {
      return db.prepare(sql).all(...(params as never[])) as T[];
    },
    async run(sql: string, ...params: unknown[]) {
      const result = db.prepare(sql).run(...(params as never[])) as { changes?: number | bigint };
      return { changes: Number(result?.changes ?? 0) };
    },
  };
}

function makePgClient(queryable: Pick<pg.Pool, 'query'> | Pick<pg.PoolClient, 'query'>): DbClient {
  return {
    async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]) {
      const result = await queryable.query(toPgSql(sql), params);
      if (!result.rows[0]) return undefined;
      return normalizePgRow<T>(result.rows[0] as Record<string, unknown>);
    },
    async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]) {
      const result = await queryable.query(toPgSql(sql), params);
      return result.rows.map((row) => normalizePgRow<T>(row as Record<string, unknown>));
    },
    async run(sql: string, ...params: unknown[]) {
      const result = await queryable.query(toPgSql(sql), params);
      return { changes: result.rowCount ?? 0 };
    },
  };
}

async function seedDefaults(client: DbClient) {
  const existingCollegeSetting = await client.get<{ value: string }>(
    "SELECT value FROM settings WHERE key = 'collegeName'"
  );
  if (!existingCollegeSetting || !existingCollegeSetting.value.trim()) {
    await client.run(
      "INSERT INTO settings (key, value) VALUES ('collegeName', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      DEFAULT_COLLEGE_NAME
    );
  }
  await client.run("UPDATE users SET collegeName = ? WHERE TRIM(collegeName) = ''", DEFAULT_COLLEGE_NAME);

  const deptCountRow = await client.get<{ count: number }>('SELECT COUNT(*) as count FROM departments');
  if ((deptCountRow?.count ?? 0) === 0) {
    for (const d of DEFAULT_DEPARTMENTS) {
      await client.run(
        'INSERT INTO departments (id, name, headName, headEmail, slaHours, description, active) VALUES (?, ?, ?, ?, ?, ?, 1) ON CONFLICT (id) DO NOTHING',
        d.id,
        d.name,
        d.headName,
        d.headEmail,
        d.slaHours,
        d.description
      );
    }
  }
}

async function migrateExistingSqliteDataIfPostgresEmpty(pgClient: DbClient) {
  const localPath = process.env.SQLITE_DB_PATH?.trim()
    ? path.resolve(process.env.SQLITE_DB_PATH.trim())
    : path.resolve(process.cwd(), 'data', 'askiofix.db');
  if (!fs.existsSync(localPath)) return;

  const userCount = await pgClient.get<{ count: number }>('SELECT COUNT(*) as count FROM users');
  const ticketCount = await pgClient.get<{ count: number }>('SELECT COUNT(*) as count FROM tickets');
  if ((userCount?.count ?? 0) > 0 || (ticketCount?.count ?? 0) > 0) {
    return;
  }

  let localSqlite: DatabaseSync | null = null;
  try {
    localSqlite = new DatabaseSync(localPath);
    const localUsers = localSqlite.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
    const localTickets = localSqlite.prepare('SELECT COUNT(*) as count FROM tickets').get() as { count: number };
    if (localUsers.count === 0 && localTickets.count === 0) {
      return;
    }

    const users = localSqlite.prepare('SELECT * FROM users').all() as Record<string, unknown>[];
    for (const u of users) {
      await pgClient.run(
        'INSERT INTO users (userId, name, email, passwordHash, role, studentId, department, collegeName, phone, emailVerified, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (userId) DO NOTHING',
        u.userId,
        u.name,
        u.email,
        u.passwordHash,
        u.role,
        u.studentId ?? '',
        u.department ?? '',
        u.collegeName ?? '',
        u.phone ?? '',
        u.emailVerified ?? 0,
        u.createdAt
      );
    }

    const settings = localSqlite.prepare('SELECT * FROM settings').all() as { key: string; value: string }[];
    for (const s of settings) {
      await pgClient.run(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING',
        s.key,
        s.value
      );
    }

    const depts = localSqlite.prepare('SELECT * FROM departments').all() as Record<string, unknown>[];
    for (const d of depts) {
      await pgClient.run(
        'INSERT INTO departments (id, name, headName, headEmail, slaHours, description, active) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING',
        d.id,
        d.name,
        d.headName,
        d.headEmail,
        d.slaHours,
        d.description,
        d.active ?? 1
      );
    }

    const counters = localSqlite.prepare('SELECT * FROM ticket_counter').all() as { year: number; seq: number }[];
    for (const c of counters) {
      await pgClient.run(
        'INSERT INTO ticket_counter (year, seq) VALUES (?, ?) ON CONFLICT (year) DO NOTHING',
        c.year,
        c.seq
      );
    }

    const tickets = localSqlite.prepare('SELECT * FROM tickets').all() as Record<string, unknown>[];
    for (const t of tickets) {
      await pgClient.run(
        `INSERT INTO tickets (
          ticketId, userId, studentName, studentEmail, studentIdCode, title, description,
          category, priority, status, assignedDepartment, assignedTo, attachmentName,
          attachmentDataUrl, resolutionDetails, feedbackRating, feedbackComment, createdAt, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (ticketId) DO NOTHING`,
        t.ticketId,
        t.userId,
        t.studentName,
        t.studentEmail,
        t.studentIdCode ?? '',
        t.title,
        t.description,
        t.category,
        t.priority,
        t.status,
        t.assignedDepartment ?? null,
        t.assignedTo ?? null,
        t.attachmentName ?? null,
        t.attachmentDataUrl ?? null,
        t.resolutionDetails ?? null,
        t.feedbackRating ?? null,
        t.feedbackComment ?? null,
        t.createdAt,
        t.updatedAt
      );
    }

    const timeline = localSqlite.prepare('SELECT * FROM ticket_timeline').all() as Record<string, unknown>[];
    for (const ev of timeline) {
      await pgClient.run(
        'INSERT INTO ticket_timeline (id, ticketId, actorId, actorName, actorRole, eventType, summary, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING',
        ev.id,
        ev.ticketId,
        ev.actorId,
        ev.actorName,
        ev.actorRole,
        ev.eventType,
        ev.summary,
        ev.createdAt
      );
    }

    const msgs = localSqlite.prepare('SELECT * FROM messages').all() as Record<string, unknown>[];
    for (const m of msgs) {
      await pgClient.run(
        'INSERT INTO messages (messageId, ticketId, senderId, senderName, senderRole, message, isInternal, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (messageId) DO NOTHING',
        m.messageId,
        m.ticketId,
        m.senderId,
        m.senderName,
        m.senderRole,
        m.message,
        m.isInternal ?? 0,
        m.createdAt
      );
    }

    const notifs = localSqlite.prepare('SELECT * FROM notifications').all() as Record<string, unknown>[];
    for (const n of notifs) {
      await pgClient.run(
        'INSERT INTO notifications (notificationId, userId, title, message, ticketId, read, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (notificationId) DO NOTHING',
        n.notificationId,
        n.userId,
        n.title,
        n.message,
        n.ticketId ?? null,
        n.read ?? 0,
        n.createdAt
      );
    }

    const sessions = localSqlite.prepare('SELECT * FROM chat_sessions').all() as Record<string, unknown>[];
    for (const cs of sessions) {
      await pgClient.run(
        'INSERT INTO chat_sessions (chatId, userId, title, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?) ON CONFLICT (chatId) DO NOTHING',
        cs.chatId,
        cs.userId,
        cs.title,
        cs.createdAt,
        cs.updatedAt
      );
    }

    const chatMsgs = localSqlite.prepare('SELECT * FROM chat_messages').all() as Record<string, unknown>[];
    for (const cm of chatMsgs) {
      await pgClient.run(
        'INSERT INTO chat_messages (messageId, chatId, role, content, suggestTicket, suggestedDepartment, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (messageId) DO NOTHING',
        cm.messageId,
        cm.chatId,
        cm.role,
        cm.content,
        cm.suggestTicket ?? 0,
        cm.suggestedDepartment ?? null,
        cm.createdAt
      );
    }

    console.log(
      `Migrated ${users.length} users and ${tickets.length} tickets non-destructively from local SQLite into PostgreSQL.`
    );
  } catch (err) {
    console.warn(
      'Skipped automatic SQLite-to-PostgreSQL copy:',
      err instanceof Error ? err.message : 'Unknown error'
    );
  } finally {
    localSqlite?.close();
  }
}

export async function initDatabase(): Promise<void> {
  if (initialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const databaseUrl = getConfiguredDatabaseUrl();
    if (databaseUrl) {
      dbMode = 'postgres';
      pgPool = createPgPool(databaseUrl);
      const client = makePgClient(pgPool);

      for (const stmt of SCHEMA_STATEMENTS) {
        await pgPool.query(stmt);
      }
      await pgPool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS collegeName TEXT NOT NULL DEFAULT ''");
      await pgPool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS emailVerified INTEGER NOT NULL DEFAULT 0');

      await migrateExistingSqliteDataIfPostgresEmpty(client);
      await seedDefaults(client);

      console.log('AskioFix database connected: PostgreSQL (persistent external storage).');
    } else {
      dbMode = 'sqlite';
      const dbPath = getSqliteDbPath();
      sqliteDb = new DatabaseSync(dbPath);
      sqliteDb.exec('PRAGMA journal_mode = WAL;');
      sqliteDb.exec('PRAGMA foreign_keys = ON;');

      for (const stmt of SCHEMA_STATEMENTS) {
        sqliteDb.exec(stmt);
      }

      const userColumns = sqliteDb.prepare('PRAGMA table_info(users)').all() as { name: string }[];
      if (!userColumns.some((c) => c.name === 'collegeName')) {
        sqliteDb.exec("ALTER TABLE users ADD COLUMN collegeName TEXT NOT NULL DEFAULT ''");
      }
      if (!userColumns.some((c) => c.name === 'emailVerified')) {
        sqliteDb.exec('ALTER TABLE users ADD COLUMN emailVerified INTEGER NOT NULL DEFAULT 0');
      }

      await seedDefaults(makeSqliteClient(sqliteDb));

      if (process.env.NODE_ENV === 'production') {
        console.warn(
          'AskioFix database running on local SQLite (data/askiofix.db) without DATABASE_URL. Configure DATABASE_URL for persistent production storage across deployments and container restarts.'
        );
      } else {
        console.log('AskioFix database connected: local SQLite (Preview mode). Set DATABASE_URL for shared cloud persistence.');
      }
    }
    initialized = true;
  })();

  return initPromise;
}

export function getDatabaseMode(): 'postgres' | 'sqlite' {
  return dbMode;
}

export async function closeDatabase(): Promise<void> {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (sqliteDb) {
    try {
      sqliteDb.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // Ignore checkpoint error on close
    }
    sqliteDb.close();
    sqliteDb = null;
  }
  initialized = false;
  initPromise = null;
}

function getActiveClient(): DbClient {
  if (!initialized) {
    throw new Error('Database has not been initialized yet.');
  }
  if (dbMode === 'postgres') {
    if (!pgPool) throw new Error('PostgreSQL connection pool is unavailable.');
    return makePgClient(pgPool);
  }
  if (!sqliteDb) throw new Error('SQLite database is unavailable.');
  return makeSqliteClient(sqliteDb);
}

export async function dbGet<T = Record<string, unknown>>(
  sql: string,
  ...params: unknown[]
): Promise<T | undefined> {
  return getActiveClient().get<T>(sql, ...params);
}

export async function dbAll<T = Record<string, unknown>>(
  sql: string,
  ...params: unknown[]
): Promise<T[]> {
  return getActiveClient().all<T>(sql, ...params);
}

export async function dbRun(sql: string, ...params: unknown[]): Promise<{ changes: number }> {
  return getActiveClient().run(sql, ...params);
}

export async function dbTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
  if (!initialized) {
    throw new Error('Database has not been initialized yet.');
  }
  if (dbMode === 'postgres') {
    if (!pgPool) throw new Error('PostgreSQL connection pool is unavailable.');
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(makePgClient(client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignore rollback failure
      }
      throw err;
    } finally {
      client.release();
    }
  }

  if (!sqliteDb) throw new Error('SQLite database is unavailable.');
  sqliteDb.exec('BEGIN IMMEDIATE');
  try {
    const result = await fn(makeSqliteClient(sqliteDb));
    sqliteDb.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      sqliteDb.exec('ROLLBACK');
    } catch {
      // Ignore rollback failure
    }
    throw err;
  }
}

export async function generateNextTicketId(): Promise<string> {
  const year = new Date().getFullYear();
  return dbTransaction(async (tx) => {
    if (dbMode === 'postgres') {
      await tx.run('LOCK TABLE ticket_counter IN SHARE ROW EXCLUSIVE MODE');
    }
    const existing = await tx.get<{ seq: number }>('SELECT seq FROM ticket_counter WHERE year = ?', year);
    let nextSeq = 1;
    if (existing) {
      nextSeq = existing.seq + 1;
      await tx.run('UPDATE ticket_counter SET seq = ? WHERE year = ?', nextSeq, year);
    } else {
      const maxRow = await tx.get<{ maxSeq: number | null }>(
        "SELECT MAX(CAST(SUBSTR(ticketId, 10) AS INTEGER)) as maxSeq FROM tickets WHERE ticketId LIKE ?",
        `ASK-${year}-%`
      );
      nextSeq = (maxRow?.maxSeq ?? 0) + 1;
      await tx.run('INSERT INTO ticket_counter (year, seq) VALUES (?, ?)', year, nextSeq);
    }
    return `ASK-${year}-${String(nextSeq).padStart(4, '0')}`;
  });
}

export async function createNotification(
  userId: string,
  title: string,
  message: string,
  ticketId: string | null = null
): Promise<void> {
  const notificationId = `notif_${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();
  await dbRun(
    'INSERT INTO notifications (notificationId, userId, title, message, ticketId, read, createdAt) VALUES (?, ?, ?, ?, ?, 0, ?)',
    notificationId,
    userId,
    title,
    message,
    ticketId,
    createdAt
  );
}

export async function notifyAllAdmins(
  title: string,
  message: string,
  ticketId: string | null = null
): Promise<void> {
  const admins = await dbAll<{ userId: string }>("SELECT userId FROM users WHERE role = 'admin'");
  for (const admin of admins) {
    await createNotification(admin.userId, title, message, ticketId);
  }
}
