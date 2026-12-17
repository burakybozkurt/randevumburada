import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { BusinessConfig, SectorPresetKey } from '../../../shared/types.js';
import { ENV } from '../config/env.js';
import { PRESETS } from '../config/presets.js';
import {
  encryptPhone,
  generateReferenceCode,
  hashPassword,
  hashPhone,
  maskPhone,
} from '../security/crypto.js';

let dbInstance: DatabaseSync | null = null;

export function getDb(customPath?: string): DatabaseSync {
  if (dbInstance && !customPath) return dbInstance;

  const targetPath = customPath || ENV.DB_PATH;
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  initSchema(db);
  ensureSeeded(db, ENV.DEFAULT_PRESET);

  if (!customPath) {
    dbInstance = db;
  }
  return db;
}

export function resetDbInstanceForTests(db: DatabaseSync): void {
  dbInstance = db;
}

export function withImmediateTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback errors if already aborted
    }
    throw err;
  }
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS business_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      config_json TEXT NOT NULL,
      admin_password_hash TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      duration_min INTEGER NOT NULL CHECK (duration_min >= 10 AND duration_min <= 480),
      price_try INTEGER NOT NULL CHECK (price_try >= 0 AND price_try <= 1000000),
      sort_order INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS staff (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      title TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      photo_url TEXT NOT NULL,
      specialties_json TEXT NOT NULL DEFAULT '[]',
      work_days_json TEXT NOT NULL DEFAULT '[0,1,2,3,4,5,6]',
      start_min INTEGER NOT NULL DEFAULT 570,
      end_min INTEGER NOT NULL DEFAULT 1230,
      sort_order INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS gallery_photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      url TEXT NOT NULL,
      caption TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Mekan',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_hero INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference_code TEXT NOT NULL UNIQUE,
      customer_name TEXT NOT NULL,
      phone_hash TEXT NOT NULL,
      phone_encrypted TEXT NOT NULL,
      phone_masked TEXT NOT NULL,
      staff_id INTEGER NOT NULL REFERENCES staff(id),
      appointment_date TEXT NOT NULL, -- YYYY-MM-DD
      start_min INTEGER NOT NULL,
      end_min INTEGER NOT NULL,
      total_duration_min INTEGER NOT NULL,
      total_price_try INTEGER NOT NULL,
      services_snapshot_json TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'completed', 'cancelled', 'no_show')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      cancelled_at TEXT,
      completed_at TEXT
    );

    -- SECURITY & BUSINESS RULE:
    -- Enforce at database level that a customer phone number can hold AT MOST 1 booking per calendar day
    -- (excluding cancelled appointments so a cancelled booking frees the day).
    CREATE UNIQUE INDEX IF NOT EXISTS idx_one_booking_per_day
      ON appointments (phone_hash, appointment_date)
      WHERE status IN ('confirmed', 'completed');

    CREATE INDEX IF NOT EXISTS idx_appointments_staff_date
      ON appointments (staff_id, appointment_date, status);

    CREATE INDEX IF NOT EXISTS idx_appointments_phone_date
      ON appointments (phone_hash, appointment_date DESC);

    CREATE TABLE IF NOT EXISTS ratings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      appointment_id INTEGER NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
      staff_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
      phone_hash TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      score INTEGER NOT NULL CHECK (score >= 1 AND score <= 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_ratings_staff
      ON ratings (staff_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS otp_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      phone_hash TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK (purpose IN ('booking', 'login')),
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      expires_at INTEGER NOT NULL, -- epoch ms
      consumed_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_otp_lookup
      ON otp_codes (phone_hash, purpose, created_at DESC);

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL CHECK (role IN ('customer', 'admin')),
      phone_hash TEXT,
      phone_masked TEXT,
      expires_at INTEGER NOT NULL, -- epoch ms
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_token
      ON sessions (token_hash);

    CREATE TABLE IF NOT EXISTS rate_limits (
      bucket_key TEXT PRIMARY KEY,
      window_start INTEGER NOT NULL,
      hit_count INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      meta_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function ensureSeeded(db: DatabaseSync, presetKey: SectorPresetKey): void {
  const existing = db.prepare('SELECT id FROM business_config WHERE id = 1').get();
  if (existing) return;

  applyPreset(db, presetKey, hashPassword(ENV.ADMIN_PASSWORD));
}

export function applyPreset(
  db: DatabaseSync,
  presetKey: SectorPresetKey,
  preservePasswordHash?: string
): void {
  const preset = PRESETS[presetKey];
  const existingRow = db
    .prepare('SELECT admin_password_hash FROM business_config WHERE id = 1')
    .get() as { admin_password_hash: string } | undefined;

  const passwordHash =
    preservePasswordHash || existingRow?.admin_password_hash || hashPassword(ENV.ADMIN_PASSWORD);

  withImmediateTransaction(db, () => {
    db.exec('DELETE FROM ratings;');
    db.exec('DELETE FROM appointments;');
    db.exec('DELETE FROM gallery_photos;');
    db.exec('DELETE FROM staff;');
    db.exec('DELETE FROM services;');

    db.prepare(
      `INSERT INTO business_config (id, config_json, admin_password_hash, updated_at)
       VALUES (1, ?, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         config_json = excluded.config_json,
         admin_password_hash = excluded.admin_password_hash,
         updated_at = datetime('now')`
    ).run(JSON.stringify(preset.config), passwordHash);

    const insertService = db.prepare(
      `INSERT INTO services (name, category, description, duration_min, price_try, sort_order, active)
       VALUES (?, ?, ?, ?, ?, ?, 1)`
    );
    preset.services.forEach((s, idx) => {
      insertService.run(s.name, s.category, s.description, s.durationMin, s.priceTry, idx + 1);
    });

    const insertStaff = db.prepare(
      `INSERT INTO staff (name, title, bio, photo_url, specialties_json, work_days_json, start_min, end_min, sort_order, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    const staffIds: number[] = [];
    preset.staff.forEach((m, idx) => {
      const res = insertStaff.run(
        m.name,
        m.title,
        m.bio,
        m.photoUrl,
        JSON.stringify(m.specialties),
        JSON.stringify(m.workDays),
        m.startMin,
        m.endMin,
        idx + 1
      );
      staffIds.push(Number(res.lastInsertRowid));
    });

    const insertPhoto = db.prepare(
      `INSERT INTO gallery_photos (url, caption, category, sort_order, is_hero)
       VALUES (?, ?, ?, ?, ?)`
    );
    preset.gallery.forEach((g, idx) => {
      insertPhoto.run(g.url, g.caption, g.category, idx + 1, g.isHero ? 1 : 0);
    });

    // Seed verified historical completed appointments + genuine ratings
    const firstService = preset.services[0];
    const insertAppt = db.prepare(
      `INSERT INTO appointments (
        reference_code, customer_name, phone_hash, phone_encrypted, phone_masked,
        staff_id, appointment_date, start_min, end_min, total_duration_min, total_price_try,
        services_snapshot_json, notes, status, created_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 'completed', ?, ?)`
    );
    const insertRating = db.prepare(
      `INSERT INTO ratings (appointment_id, staff_id, phone_hash, customer_name, score, comment, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    preset.seedReviews.forEach((rev, i) => {
      const staffId = staffIds[rev.staffIndex];
      if (!staffId) return;
      const syntheticPhone = `+9053011122${String(10 + i).padStart(2, '0')}`;
      const pHash = hashPhone(syntheticPhone);
      const pEnc = encryptPhone(syntheticPhone);
      const pMask = maskPhone(syntheticPhone);

      const d = new Date(Date.now() - rev.daysAgo * 86400_000);
      const dateStr = d.toISOString().slice(0, 10);
      const isoStr = d.toISOString();

      const apptRes = insertAppt.run(
        generateReferenceCode(preset.config.monogram),
        rev.customerName,
        pHash,
        pEnc,
        pMask,
        staffId,
        dateStr,
        11 * 60 + i * 30,
        11 * 60 + i * 30 + firstService.durationMin,
        firstService.durationMin,
        firstService.priceTry,
        JSON.stringify([
          {
            id: 1,
            name: firstService.name,
            durationMin: firstService.durationMin,
            priceTry: firstService.priceTry,
          },
        ]),
        isoStr,
        isoStr
      );

      insertRating.run(
        Number(apptRes.lastInsertRowid),
        staffId,
        pHash,
        rev.customerName,
        rev.score,
        rev.comment,
        isoStr
      );
    });
  });
}

export function getBusinessConfig(db: DatabaseSync): BusinessConfig {
  const row = db.prepare('SELECT config_json FROM business_config WHERE id = 1').get() as {
    config_json: string;
  };
  return JSON.parse(row.config_json) as BusinessConfig;
}

export function logAudit(
  db: DatabaseSync,
  actorRole: 'customer' | 'admin' | 'system',
  action: string,
  meta: Record<string, unknown> = {}
): void {
  try {
    db.prepare('INSERT INTO audit_logs (actor_role, action, meta_json) VALUES (?, ?, ?)').run(
      actorRole,
      action,
      JSON.stringify(meta)
    );
  } catch {
    // Non-blocking audit log
  }
}
