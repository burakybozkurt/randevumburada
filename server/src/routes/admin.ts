import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { BusinessConfig } from '../../../shared/types.js';
import { UPLOADS_DIR } from '../config/env.js';
import { applyPreset, getBusinessConfig, logAudit } from '../db/database.js';
import {
  detectSafeImageType,
  hashPassword,
  sanitizePlainText,
  verifyPassword,
} from '../security/crypto.js';
import {
  type AuthenticatedRequest,
  checkRateLimit,
  clearSession,
  createSession,
  getClientIp,
  requireAdminAuth,
  resolveAdminSession,
} from '../security/middleware.js';
import {
  listAllAppointmentsAdmin,
  listGallery,
  listServices,
  listStaff,
} from '../services/queries.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const adminLoginSchema = z.object({
  password: z.string().min(4).max(128),
});

const serviceSchema = z.object({
  name: z.string().min(2).max(100),
  category: z.string().min(2).max(50),
  description: z.string().max(300).optional().default(''),
  durationMin: z.number().int().min(10).max(300),
  priceTry: z.number().int().min(0).max(500000),
  active: z.boolean().optional().default(true),
});

const staffSchema = z.object({
  name: z.string().min(2).max(80),
  title: z.string().min(2).max(80),
  bio: z.string().max(300).optional().default(''),
  photoUrl: z.string().min(1).max(300),
  specialties: z.array(z.string().min(1).max(40)).max(6).default([]),
  workDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  startMin: z.number().int().min(300).max(1380),
  endMin: z.number().int().min(360).max(1439),
  active: z.boolean().optional().default(true),
});

const uploadImageSchema = z.object({
  dataBase64: z.string().min(16),
});

const galleryCreateSchema = z.object({
  url: z.string().min(1).max(300),
  caption: z.string().max(200).optional().default(''),
  category: z.string().min(1).max(50).optional().default('Mekan'),
  isHero: z.boolean().optional().default(false),
});

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Geçerli HEX renk kodu girin.');

const configUpdateSchema = z.object({
  presetKey: z.enum(['barber', 'nail']),
  businessName: z.string().min(2).max(80),
  monogram: z.string().min(1).max(4),
  tagline: z.string().min(2).max(140),
  heroTitle: z.string().min(4).max(120),
  heroSubtitle: z.string().min(10).max(320),
  cityDistrict: z.string().min(2).max(80),
  address: z.string().min(5).max(200),
  phone: z.string().min(7).max(30),
  instagram: z.string().max(60),
  openTime: z.string().regex(/^\d{2}:\d{2}$/),
  closeTime: z.string().regex(/^\d{2}:\d{2}$/),
  slotIntervalMin: z.number().int().min(15).max(60),
  cancellationCutoffHours: z.number().int().min(0).max(48),
  currencySymbol: z.string().min(1).max(4),
  kvkkSummary: z.string().min(10).max(600),
  theme: z.object({
    bg: hexColor,
    surface: hexColor,
    ink: hexColor,
    muted: hexColor,
    accent: hexColor,
    accentText: hexColor,
    border: hexColor,
    fontDisplay: z.enum(['Fraunces', 'Cormorant Garamond']),
  }),
  terminology: z.object({
    staffSingular: z.string().min(2).max(40),
    staffPlural: z.string().min(2).max(40),
    studioLabel: z.string().min(2).max(40),
    bookingCta: z.string().min(2).max(40),
  }),
});

const statusUpdateSchema = z.object({
  status: z.enum(['confirmed', 'completed', 'cancelled', 'no_show']),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(4).max(128),
  newPassword: z.string().min(8, 'Yeni şifre en az 8 karakter olmalıdır.').max(128),
});

function isSafeImagePath(url: string): boolean {
  return (
    (url.startsWith('/images/') || url.startsWith('/uploads/')) &&
    !url.includes('..') &&
    !url.includes('\\')
  );
}

export function createAdminRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/me', (req: AuthenticatedRequest, res) => {
    res.json({ authenticated: resolveAdminSession(db, req) });
  });

  router.post('/login', (req: AuthenticatedRequest, res) => {
    const parsed = adminLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Şifre girin.' });
      return;
    }

    const ip = getClientIp(req);
    const limit = checkRateLimit(db, `admin:login:${ip}`, 8, 15 * 60 * 1000);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        error: `Çok fazla başarısız giriş denemesi. ${Math.ceil(limit.retryAfterSec / 60)} dakika sonra tekrar deneyin.`,
      });
      return;
    }

    const row = db
      .prepare('SELECT admin_password_hash FROM business_config WHERE id = 1')
      .get() as { admin_password_hash: string };

    if (!verifyPassword(parsed.data.password, row.admin_password_hash)) {
      logAudit(db, 'admin', 'login_failed', { ip });
      res.status(401).json({ error: 'Yönetici şifresi hatalı.' });
      return;
    }

    createSession(db, res, 'admin');
    logAudit(db, 'admin', 'login_success', {});
    res.json({ authenticated: true });
  });

  router.post('/logout', (req: AuthenticatedRequest, res) => {
    clearSession(db, req, res, 'admin');
    res.json({ ok: true });
  });

  // Protected admin routes below
  router.use(requireAdminAuth(db));

  router.get('/overview', (req, res) => {
    const date = typeof req.query.date === 'string' && req.query.date ? req.query.date : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const staffId = req.query.staffId ? Number(req.query.staffId) : undefined;

    const appointments = listAllAppointmentsAdmin(db, {
      date,
      status,
      staffId: staffId && Number.isInteger(staffId) ? staffId : undefined,
    });

    const stats = db
      .prepare(
        `SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END) AS confirmed,
          SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
          SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled,
          COALESCE(SUM(CASE WHEN status IN ('confirmed', 'completed') THEN total_price_try ELSE 0 END), 0) AS revenue
         FROM appointments`
      )
      .get() as {
      total: number;
      confirmed: number;
      completed: number;
      cancelled: number;
      revenue: number;
    };

    const audits = db
      .prepare(
        `SELECT id, actor_role, action, meta_json, created_at
         FROM audit_logs ORDER BY id DESC LIMIT 25`
      )
      .all();

    res.json({
      config: getBusinessConfig(db),
      services: listServices(db, true),
      staff: listStaff(db, true),
      gallery: listGallery(db),
      appointments,
      stats,
      audits,
    });
  });

  router.patch('/appointments/:id/status', (req, res) => {
    const id = Number(req.params.id);
    const parsed = statusUpdateSchema.safeParse(req.body);
    if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
      res.status(400).json({ error: 'Geçersiz durum güncellemesi.' });
      return;
    }

    const status = parsed.data.status;
    try {
      db.prepare(
        `UPDATE appointments
         SET status = ?,
             completed_at = CASE WHEN ? = 'completed' THEN datetime('now') ELSE completed_at END,
             cancelled_at = CASE WHEN ? = 'cancelled' THEN datetime('now') ELSE cancelled_at END,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(status, status, status, id);
      logAudit(db, 'admin', 'appointment_status_changed', { id, status });
      res.json({ ok: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Durum güncellenemedi.';
      res.status(409).json({
        error: msg.includes('UNIQUE')
          ? 'Bu müşteri aynı gün başka bir aktif randevuya sahip olduğu için bu randevu yeniden aktifleştirilemez.'
          : msg,
      });
    }
  });

  // Services CRUD
  router.post('/services', (req, res) => {
    const parsed = serviceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Geçersiz hizmet bilgisi.' });
      return;
    }
    const maxOrder = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM services').get() as { m: number }).m;
    const result = db
      .prepare(
        `INSERT INTO services (name, category, description, duration_min, price_try, sort_order, active)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        sanitizePlainText(parsed.data.name, 100),
        sanitizePlainText(parsed.data.category, 50),
        sanitizePlainText(parsed.data.description, 300),
        parsed.data.durationMin,
        parsed.data.priceTry,
        maxOrder + 1,
        parsed.data.active ? 1 : 0
      );
    logAudit(db, 'admin', 'service_created', { id: Number(result.lastInsertRowid) });
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  });

  router.put('/services/:id', (req, res) => {
    const id = Number(req.params.id);
    const parsed = serviceSchema.safeParse(req.body);
    if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
      res.status(400).json({ error: 'Geçersiz hizmet bilgisi.' });
      return;
    }
    db.prepare(
      `UPDATE services
       SET name = ?, category = ?, description = ?, duration_min = ?, price_try = ?, active = ?
       WHERE id = ?`
    ).run(
      sanitizePlainText(parsed.data.name, 100),
      sanitizePlainText(parsed.data.category, 50),
      sanitizePlainText(parsed.data.description, 300),
      parsed.data.durationMin,
      parsed.data.priceTry,
      parsed.data.active ? 1 : 0,
      id
    );
    logAudit(db, 'admin', 'service_updated', { id });
    res.json({ ok: true });
  });

  router.delete('/services/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Geçersiz hizmet.' });
      return;
    }
    db.prepare('DELETE FROM services WHERE id = ?').run(id);
    logAudit(db, 'admin', 'service_deleted', { id });
    res.json({ ok: true });
  });

  // Staff CRUD
  router.post('/staff', (req, res) => {
    const parsed = staffSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Geçersiz uzman bilgisi.' });
      return;
    }
    if (!isSafeImagePath(parsed.data.photoUrl)) {
      res.status(400).json({ error: 'Geçersiz fotoğraf yolu.' });
      return;
    }
    if (parsed.data.endMin <= parsed.data.startMin) {
      res.status(400).json({ error: 'Bitiş saati başlangıç saatinden sonra olmalıdır.' });
      return;
    }
    const maxOrder = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM staff').get() as { m: number }).m;
    const result = db
      .prepare(
        `INSERT INTO staff (name, title, bio, photo_url, specialties_json, work_days_json, start_min, end_min, sort_order, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        sanitizePlainText(parsed.data.name, 80),
        sanitizePlainText(parsed.data.title, 80),
        sanitizePlainText(parsed.data.bio, 300),
        parsed.data.photoUrl,
        JSON.stringify(parsed.data.specialties.map((s) => sanitizePlainText(s, 40))),
        JSON.stringify(parsed.data.workDays),
        parsed.data.startMin,
        parsed.data.endMin,
        maxOrder + 1,
        parsed.data.active ? 1 : 0
      );
    logAudit(db, 'admin', 'staff_created', { id: Number(result.lastInsertRowid) });
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  });

  router.put('/staff/:id', (req, res) => {
    const id = Number(req.params.id);
    const parsed = staffSchema.safeParse(req.body);
    if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
      res.status(400).json({ error: 'Geçersiz uzman bilgisi.' });
      return;
    }
    if (!isSafeImagePath(parsed.data.photoUrl)) {
      res.status(400).json({ error: 'Geçersiz fotoğraf yolu.' });
      return;
    }
    db.prepare(
      `UPDATE staff
       SET name = ?, title = ?, bio = ?, photo_url = ?, specialties_json = ?, work_days_json = ?,
           start_min = ?, end_min = ?, active = ?
       WHERE id = ?`
    ).run(
      sanitizePlainText(parsed.data.name, 80),
      sanitizePlainText(parsed.data.title, 80),
      sanitizePlainText(parsed.data.bio, 300),
      parsed.data.photoUrl,
      JSON.stringify(parsed.data.specialties.map((s) => sanitizePlainText(s, 40))),
      JSON.stringify(parsed.data.workDays),
      parsed.data.startMin,
      parsed.data.endMin,
      parsed.data.active ? 1 : 0,
      id
    );
    logAudit(db, 'admin', 'staff_updated', { id });
    res.json({ ok: true });
  });

  // Secure image upload (validates magic bytes, max 5MB, blocks SVG/HTML/executables)
  router.post('/upload-image', (req, res) => {
    const parsed = uploadImageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Görsel verisi geçersiz.' });
      return;
    }

    const base64Body = parsed.data.dataBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    let buffer: Buffer;
    try {
      buffer = Buffer.from(base64Body, 'base64');
    } catch {
      res.status(400).json({ error: 'Görsel çözümlenemedi.' });
      return;
    }

    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
      res.status(400).json({ error: 'Görsel boyutu en fazla 5 MB olabilir.' });
      return;
    }

    const detected = detectSafeImageType(buffer);
    if (!detected) {
      res.status(400).json({
        error: 'Yalnızca geçerli JPEG, PNG veya WebP görseller yüklenebilir (SVG ve diğer türler engellenir).',
      });
      return;
    }

    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    const filename = `${crypto.randomUUID()}.${detected.ext}`;
    const fullPath = path.join(UPLOADS_DIR, filename);
    fs.writeFileSync(fullPath, buffer);
    logAudit(db, 'admin', 'image_uploaded', { ext: detected.ext, size: buffer.length });
    res.status(201).json({ url: `/uploads/${filename}` });
  });

  // Gallery CRUD
  router.post('/gallery', (req, res) => {
    const parsed = galleryCreateSchema.safeParse(req.body);
    if (!parsed.success || !isSafeImagePath(parsed.data.url)) {
      res.status(400).json({ error: 'Geçersiz galeri fotoğrafı.' });
      return;
    }

    if (parsed.data.isHero) {
      db.prepare('UPDATE gallery_photos SET is_hero = 0').run();
    }
    const maxOrder = (
      db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM gallery_photos').get() as { m: number }
    ).m;
    const result = db
      .prepare(
        `INSERT INTO gallery_photos (url, caption, category, sort_order, is_hero)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(
        parsed.data.url,
        sanitizePlainText(parsed.data.caption, 200),
        sanitizePlainText(parsed.data.category, 50),
        maxOrder + 1,
        parsed.data.isHero ? 1 : 0
      );
    logAudit(db, 'admin', 'gallery_added', { id: Number(result.lastInsertRowid) });
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  });

  router.patch('/gallery/:id/hero', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Geçersiz fotoğraf.' });
      return;
    }
    db.prepare('UPDATE gallery_photos SET is_hero = 0').run();
    db.prepare('UPDATE gallery_photos SET is_hero = 1 WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  router.delete('/gallery/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Geçersiz fotoğraf.' });
      return;
    }
    const row = db.prepare('SELECT url FROM gallery_photos WHERE id = ?').get(id) as
      | { url: string }
      | undefined;
    db.prepare('DELETE FROM gallery_photos WHERE id = ?').run(id);
    if (row && row.url.startsWith('/uploads/')) {
      const target = path.join(UPLOADS_DIR, path.basename(row.url));
      if (fs.existsSync(target)) {
        try {
          fs.unlinkSync(target);
        } catch {
          // Ignore unlink error
        }
      }
    }
    logAudit(db, 'admin', 'gallery_deleted', { id });
    res.json({ ok: true });
  });

  // White-label Business Config & Preset Switcher
  router.put('/config', (req, res) => {
    const parsed = configUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Geçersiz yapılandırma.' });
      return;
    }

    const sanitized: BusinessConfig = {
      ...parsed.data,
      businessName: sanitizePlainText(parsed.data.businessName, 80),
      monogram: sanitizePlainText(parsed.data.monogram, 4).toUpperCase(),
      tagline: sanitizePlainText(parsed.data.tagline, 140),
      heroTitle: sanitizePlainText(parsed.data.heroTitle, 120),
      heroSubtitle: sanitizePlainText(parsed.data.heroSubtitle, 320),
      cityDistrict: sanitizePlainText(parsed.data.cityDistrict, 80),
      address: sanitizePlainText(parsed.data.address, 200),
      phone: sanitizePlainText(parsed.data.phone, 30),
      instagram: sanitizePlainText(parsed.data.instagram, 60),
      kvkkSummary: sanitizePlainText(parsed.data.kvkkSummary, 600),
      terminology: {
        staffSingular: sanitizePlainText(parsed.data.terminology.staffSingular, 40),
        staffPlural: sanitizePlainText(parsed.data.terminology.staffPlural, 40),
        studioLabel: sanitizePlainText(parsed.data.terminology.studioLabel, 40),
        bookingCta: sanitizePlainText(parsed.data.terminology.bookingCta, 40),
      },
    };

    db.prepare(
      `UPDATE business_config SET config_json = ?, updated_at = datetime('now') WHERE id = 1`
    ).run(JSON.stringify(sanitized));
    logAudit(db, 'admin', 'config_updated', { businessName: sanitized.businessName });
    res.json({ config: sanitized });
  });

  router.post('/preset/:key', (req, res) => {
    const key = req.params.key;
    if (key !== 'barber' && key !== 'nail') {
      res.status(400).json({ error: 'Desteklenmeyen sektör şablonu.' });
      return;
    }
    applyPreset(db, key);
    logAudit(db, 'admin', 'preset_switched', { presetKey: key });
    res.json({ ok: true, config: getBusinessConfig(db) });
  });

  router.put('/password', (req, res) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Geçersiz şifre.' });
      return;
    }
    const row = db
      .prepare('SELECT admin_password_hash FROM business_config WHERE id = 1')
      .get() as { admin_password_hash: string };

    if (!verifyPassword(parsed.data.currentPassword, row.admin_password_hash)) {
      res.status(400).json({ error: 'Mevcut şifre hatalı.' });
      return;
    }

    db.prepare(
      `UPDATE business_config SET admin_password_hash = ?, updated_at = datetime('now') WHERE id = 1`
    ).run(hashPassword(parsed.data.newPassword));
    logAudit(db, 'admin', 'password_changed', {});
    res.json({ ok: true });
  });

  return router;
}
