const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'salon.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

// Nahrané fotky se ukládají vedle databáze (perzistentní úložiště).
const uploadDir = process.env.UPLOAD_DIR || path.join(path.dirname(dbPath), 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const db = new DatabaseSync(dbPath);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS bookings (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    token        TEXT NOT NULL UNIQUE,
    service_id   TEXT NOT NULL,
    service_name TEXT NOT NULL,
    price        INTEGER,
    date         TEXT NOT NULL,
    start_min    INTEGER NOT NULL,
    end_min      INTEGER NOT NULL,
    name         TEXT NOT NULL,
    email        TEXT,
    phone        TEXT NOT NULL,
    note         TEXT,
    source       TEXT NOT NULL DEFAULT 'web',
    status       TEXT NOT NULL DEFAULT 'confirmed',
    created_at   TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(date, status);

  CREATE TABLE IF NOT EXISTS blocked_days (
    date   TEXT PRIMARY KEY,
    reason TEXT
  );

  CREATE TABLE IF NOT EXISTS messages (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    email      TEXT NOT NULL,
    phone      TEXT,
    message    TEXT NOT NULL,
    is_read    INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Obsah webu upravený v administraci (JSON přepisující config/salon.js)
  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  -- Poznámky ke kartě zákaznice (klíč = normalizovaný telefon / e-mail)
  CREATE TABLE IF NOT EXISTS customer_notes (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_key TEXT NOT NULL,
    text         TEXT NOT NULL,
    created_at   TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_notes_customer ON customer_notes(customer_key);

  CREATE TABLE IF NOT EXISTS voucher_orders (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    code        TEXT NOT NULL UNIQUE,
    amount      INTEGER NOT NULL,
    recipient   TEXT,
    dedication  TEXT,
    delivery    TEXT NOT NULL,
    buyer_name  TEXT NOT NULL,
    buyer_email TEXT NOT NULL,
    buyer_phone TEXT NOT NULL,
    note        TEXT,
    status      TEXT NOT NULL DEFAULT 'new',
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// Jednoduché migrace pro starší databáze
const bookingCols = db.prepare('PRAGMA table_info(bookings)').all().map((c) => c.name);
if (!bookingCols.includes('reminder_sent')) {
  db.exec('ALTER TABLE bookings ADD COLUMN reminder_sent INTEGER NOT NULL DEFAULT 0');
}

db.uploadDir = uploadDir;
module.exports = db;
