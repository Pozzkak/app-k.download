// db.js — SQLite via sql.js (pure JS, no native build required)
const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');

const DB_PATH = process.env.KDOWNLOAD_DB_PATH || path.join(__dirname, '..', 'ytdl.db');
let _db = null;
let _SQL = null;

// sql.js is async-init but we persist sync via Buffer file I/O
async function initDb() {
  if (_db) return _db;
  _SQL = await initSqlJs();

  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    _db = new _SQL.Database(fileBuffer);
  } else {
    _db = new _SQL.Database();
  }

  migrate();
  return _db;
}

function save() {
  if (!_db) return;
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const data = _db.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

function migrate() {
  _db.run(`PRAGMA journal_mode=WAL;`);
  _db.run(`
    CREATE TABLE IF NOT EXISTS downloads (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id     TEXT    UNIQUE,
      url         TEXT    NOT NULL,
      filename    TEXT,
      filepath    TEXT,
      mode        TEXT    NOT NULL DEFAULT 'video',
      quality     TEXT,
      status      TEXT    NOT NULL DEFAULT 'queued',
      progress    TEXT,
      error       TEXT,
      created_at  TEXT    DEFAULT (datetime('now'))
    );
  `);
  _db.run(`
    CREATE TABLE IF NOT EXISTS edits (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id          TEXT    UNIQUE,
      source_filepath  TEXT    NOT NULL,
      output_filepath  TEXT,
      params           TEXT,
      status           TEXT    NOT NULL DEFAULT 'queued',
      progress         TEXT,
      error            TEXT,
      created_at       TEXT    DEFAULT (datetime('now'))
    );
  `);
  _db.run(`
    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT
    );
  `);
  _db.run(`
    CREATE TABLE IF NOT EXISTS contact_messages (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      name        TEXT    NOT NULL,
      email       TEXT    NOT NULL,
      message     TEXT    NOT NULL,
      created_at  TEXT    DEFAULT (datetime('now'))
    );
  `);
  save();
}

// ── Generic helpers ────────────────────────────────────────────
function run(sql, params = {}) {
  _db.run(sql, params);
  save();
}

function all(sql, params = []) {
  const stmt = _db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

function get(sql, params = []) {
  const rows = all(sql, params);
  return rows[0] || null;
}

// ── Downloads ──────────────────────────────────────────────────
function insertDownload({ task_id, url, mode, quality }) {
  run(
    `INSERT OR REPLACE INTO downloads (task_id, url, mode, quality, status)
     VALUES (:task_id, :url, :mode, :quality, 'queued')`,
    { ':task_id': task_id, ':url': url, ':mode': mode, ':quality': quality }
  );
}

function updateDownload(task_id, fields) {
  const sets = Object.keys(fields).map(k => `${k} = :${k}`).join(', ');
  const params = { ':task_id': task_id };
  for (const [k, v] of Object.entries(fields)) params[`:${k}`] = v;
  run(`UPDATE downloads SET ${sets} WHERE task_id = :task_id`, params);
}

function getDownload(task_id) {
  return get('SELECT * FROM downloads WHERE task_id = ?', [task_id]);
}

function listDownloads(limit = 50) {
  return all('SELECT * FROM downloads ORDER BY id DESC LIMIT ?', [limit]);
}

function deleteAllDownloads() {
  run('DELETE FROM downloads');
}



// ── Settings ───────────────────────────────────────────────────
function getSetting(key, defaultVal = null) {
  const row = get('SELECT value FROM settings WHERE key = ?', [key]);
  return row ? row.value : defaultVal;
}

function setSetting(key, value) {
  run(
    'INSERT OR REPLACE INTO settings (key, value) VALUES (:key, :value)',
    { ':key': key, ':value': String(value) }
  );
}

// ── Contact Messages ───────────────────────────────────────────
function insertContactMessage({ name, email, message }) {
  run(
    `INSERT INTO contact_messages (name, email, message)
     VALUES (:name, :email, :message)`,
    { ':name': name, ':email': email, ':message': message }
  );
}

function listContactMessages(limit = 50) {
  return all('SELECT * FROM contact_messages ORDER BY id DESC LIMIT ?', [limit]);
}

module.exports = {
  initDb,
  insertDownload, updateDownload, getDownload, listDownloads, deleteAllDownloads,
  getSetting, setSetting,
  insertContactMessage, listContactMessages,
};

