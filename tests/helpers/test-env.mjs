import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MIGRATIONS_DIR = path.join(ROOT, 'migrations');
const SEED_PATH = path.join(ROOT, 'seed', 'seed.sql');

function normalizeParams(params) {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p;
  });
}

class MockD1PreparedStatement {
  constructor(sqlite, sql, params = []) {
    this.sqlite = sqlite;
    this.sql = sql;
    this.params = params;
  }

  bind(...params) {
    return new MockD1PreparedStatement(this.sqlite, this.sql, normalizeParams(params));
  }

  _execAll() {
    const stmt = this.sqlite.prepare(this.sql);
    return stmt.all(...this.params);
  }

  _execRun() {
    const stmt = this.sqlite.prepare(this.sql);
    const info = stmt.run(...this.params);
    return {
      success: true,
      results: [],
      meta: {
        changes: Number(info.changes ?? 0),
        last_row_id: Number(info.lastInsertRowid ?? 0),
      },
    };
  }

  async first(colName) {
    const stmt = this.sqlite.prepare(this.sql);
    const row = stmt.get(...this.params);
    if (!row) return null;
    const plain = { ...row };
    if (colName !== undefined) return plain[colName] ?? null;
    return plain;
  }

  async all() {
    const rows = this._execAll().map((r) => ({ ...r }));
    return { success: true, results: rows, meta: {} };
  }

  async run() {
    return this._execRun();
  }
}

export class MockD1Database {
  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    this.sqlite.exec('PRAGMA foreign_keys = ON;');
  }

  prepare(sql) {
    return new MockD1PreparedStatement(this.sqlite, sql);
  }

  async batch(statements) {
    const results = [];
    this.sqlite.exec('BEGIN IMMEDIATE');
    try {
      for (const s of statements) {
        const trimmed = s.sql.trim().toUpperCase();
        if (trimmed.startsWith('SELECT') || trimmed.startsWith('WITH') || trimmed.includes('RETURNING')) {
          const rows = s._execAll().map((r) => ({ ...r }));
          results.push({ success: true, results: rows, meta: {} });
        } else {
          results.push(s._execRun());
        }
      }
      this.sqlite.exec('COMMIT');
      return results;
    } catch (e) {
      this.sqlite.exec('ROLLBACK');
      throw e;
    }
  }

  async exec(sql) {
    this.sqlite.exec(sql);
    return { count: 1, duration: 0 };
  }

  close() {
    this.sqlite.close();
  }
}

export class MockR2Bucket {
  constructor() {
    this.store = new Map();
  }

  async put(key, value, options = {}) {
    let bytes;
    if (value instanceof ArrayBuffer) {
      bytes = new Uint8Array(value.slice(0));
    } else if (ArrayBuffer.isView(value)) {
      bytes = new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength));
    } else if (typeof value === 'string') {
      bytes = new TextEncoder().encode(value);
    } else if (value && typeof value.arrayBuffer === 'function') {
      bytes = new Uint8Array(await value.arrayBuffer());
    } else {
      bytes = new Uint8Array(0);
    }
    this.store.set(key, {
      bytes,
      httpMetadata: options.httpMetadata ?? {},
      size: bytes.byteLength,
    });
    return { key, size: bytes.byteLength };
  }

  async get(key) {
    const item = this.store.get(key);
    if (!item) return null;
    const copy = item.bytes.slice(0);
    return {
      key,
      size: item.size,
      httpMetadata: item.httpMetadata,
      body: copy,
      async arrayBuffer() {
        return copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength);
      },
      async text() {
        return new TextDecoder().decode(copy);
      },
    };
  }

  async delete(key) {
    if (Array.isArray(key)) {
      for (const k of key) this.store.delete(k);
    } else {
      this.store.delete(key);
    }
  }

  has(key) {
    return this.store.has(key);
  }
}

export function listMigrationFiles() {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d+_.*\.sql$/.test(f))
    .sort();
}

export function applyMigrations(db, { from = 1, to = Infinity } = {}) {
  for (const file of listMigrationFiles()) {
    const num = Number(file.slice(0, 4));
    if (num < from || num > to) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    db.sqlite.exec(sql);
  }
}

export function applySeed(db) {
  const sql = fs.readFileSync(SEED_PATH, 'utf8');
  const hasPortal = db.sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='classes'").get();
  db.sqlite.exec(hasPortal ? sql : sql.split('-- migration:0011')[0]);
}

export function createTestEnv({ upToMigration = Infinity, withSeed = true, envOverrides = {} } = {}) {
  const db = new MockD1Database();
  const files = new MockR2Bucket();
  applyMigrations(db, { from: 1, to: upToMigration });
  if (withSeed) applySeed(db);
  const env = {
    DB: db,
    FILES: files,
    AGENT_TOKEN: 'test-agent-token',
    ...envOverrides,
  };
  return { db, files, env };
}

export function makeRequest(urlPath, { method = 'GET', body, headers = {} } = {}) {
  const url = urlPath.startsWith('http') ? urlPath : `http://localhost:8788${urlPath}`;
  const hdrs = new Headers(headers);
  let rawBody;
  if (body !== undefined) {
    if (typeof body === 'string' || body instanceof Uint8Array || body instanceof ArrayBuffer || body instanceof FormData) {
      rawBody = body;
    } else {
      rawBody = JSON.stringify(body);
      if (!hdrs.has('content-type')) hdrs.set('content-type', 'application/json');
    }
  }
  return new Request(url, { method, headers: hdrs, body: rawBody });
}

export function makeContext({ env, request, user = { id: 1, username: 'xiaoming' }, params = {} }) {
  return {
    env,
    request,
    params,
    data: user ? { user } : {},
    next: async () => new Response('ok'),
    waitUntil: () => {},
    passThroughOnException: () => {},
  };
}

export async function callHandler(handler, opts) {
  const res = await handler(makeContext(opts));
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json, res };
}
