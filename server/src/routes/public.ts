import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { BookedServiceSnapshot, CustomerSessionData } from '../../../shared/types.js';
import { getBusinessConfig, logAudit, withImmediateTransaction } from '../db/database.js';
import {
  encryptPhone,
  generateOtpCode,
  generateReferenceCode,
  hashOtpCode,
  hashPhone,
  maskPhone,
  normalizeTurkishPhone,
  sanitizePlainText,
  timingSafeHexEqual,
} from '../security/crypto.js';
import {
  type AuthenticatedRequest,
  checkRateLimit,
  clearSession,
  createSession,
  getClientIp,
  issueCsrfCookie,
  requireCustomerAuth,
  resolveAdminSession,
  resolveCustomerSession,
} from '../security/middleware.js';
import {
  computeAvailability,
  isValidDateStr,
  minutesUntilAppointment,
  resolveAvailableStaffForSlot,
} from '../services/availability.js';
import { generateAppointmentIcs } from '../services/calendar.js';
import {
  getAppointmentById,
  getStorefrontData,
  listAppointmentsForPhone,
} from '../services/queries.js';
import { getSmsProvider } from '../services/sms.js';

const otpRequestSchema = z.object({
  phone: z.string().min(10).max(24),
  purpose: z.enum(['booking', 'login']),
  appointmentDate: z.string().optional(),
});

const createBookingSchema = z.object({
  phone: z.string().min(10).max(24),
  otpCode: z.string().regex(/^\d{6}$/, 'Doğrulama kodu 6 haneli olmalıdır.'),
  customerName: z.string().min(2, 'Lütfen ad soyad girin.').max(80),
  serviceIds: z.array(z.number().int().positive()).min(1, 'En az bir hizmet seçin.').max(10),
  staffId: z.union([z.literal('any'), z.number().int().positive()]),
  appointmentDate: z.string().refine(isValidDateStr, 'Geçersiz tarih formatı.'),
  startMin: z.number().int().min(0).max(1439),
  notes: z.string().max(300).optional().default(''),
  kvkkAccepted: z.literal(true, {
    errorMap: () => ({ message: 'Devam etmek için KVKK aydınlatma metnini onaylamalısınız.' }),
  }),
});

const customerLoginSchema = z.object({
  phone: z.string().min(10).max(24),
  otpCode: z.string().regex(/^\d{6}$/, 'Doğrulama kodu 6 haneli olmalıdır.'),
});

const rescheduleSchema = z.object({
  appointmentDate: z.string().refine(isValidDateStr, 'Geçersiz tarih formatı.'),
  startMin: z.number().int().min(0).max(1439),
  staffId: z.union([z.literal('any'), z.number().int().positive()]).optional(),
});

const ratingSchema = z.object({
  score: z.number().int().min(1).max(5),
  comment: z.string().max(400).optional().default(''),
});

const OTP_TTL_MS = 3 * 60 * 1000; // 3 minutes

function verifyAndConsumeOtp(
  db: DatabaseSync,
  phoneHash: string,
  purpose: 'booking' | 'login',
  otpCode: string
): { ok: true } | { ok: false; error: string; status: number } {
  const now = Date.now();
  const row = db
    .prepare(
      `SELECT id, code_hash, attempts, max_attempts, expires_at, consumed_at
       FROM otp_codes
       WHERE phone_hash = ? AND purpose = ?
       ORDER BY created_at DESC, id DESC
       LIMIT 1`
    )
    .get(phoneHash, purpose) as
    | {
        id: number;
        code_hash: string;
        attempts: number;
        max_attempts: number;
        expires_at: number;
        consumed_at: number | null;
      }
    | undefined;

  if (!row || row.consumed_at !== null) {
    return {
      ok: false,
      status: 400,
      error: 'Aktif bir doğrulama kodu bulunamadı. Lütfen yeni kod isteyin.',
    };
  }
  if (row.expires_at < now) {
    return {
      ok: false,
      status: 400,
      error: 'Doğrulama kodunun süresi doldu (3 dk). Lütfen yeni kod isteyin.',
    };
  }
  if (row.attempts >= row.max_attempts) {
    return {
      ok: false,
      status: 429,
      error: 'Çok fazla hatalı deneme yaptınız. Lütfen yeni doğrulama kodu isteyin.',
    };
  }

  const expectedHash = hashOtpCode(otpCode, phoneHash, purpose);
  const matches = timingSafeHexEqual(row.code_hash, expectedHash);
  if (!matches) {
    db.prepare('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?').run(row.id);
    const remaining = Math.max(0, row.max_attempts - (row.attempts + 1));
    return {
      ok: false,
      status: 400,
      error:
        remaining > 0
          ? `Doğrulama kodu hatalı. Kalan deneme hakkı: ${remaining}`
          : 'Hatalı deneme sınırı aşıldı. Lütfen yeni kod isteyin.',
    };
  }

  db.prepare('UPDATE otp_codes SET consumed_at = ? WHERE id = ?').run(now, row.id);
  return { ok: true };
}

export function createPublicRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/csrf', (req: AuthenticatedRequest, res) => {
    const token = issueCsrfCookie(req, res);
    res.json({ csrfToken: token });
  });

  router.get('/storefront', (req: AuthenticatedRequest, res) => {
    issueCsrfCookie(req, res);
    res.json(getStorefrontData(db));
  });

  router.get('/availability', (req, res) => {
    const date = String(req.query.date || '');
    const serviceIdsRaw = String(req.query.serviceIds || '');
    const staffIdRaw = String(req.query.staffId || 'any');
    const excludeRaw = req.query.excludeAppointmentId
      ? Number(req.query.excludeAppointmentId)
      : undefined;

    if (!isValidDateStr(date)) {
      res.status(400).json({ error: 'Geçersiz tarih.' });
      return;
    }

    const serviceIds = serviceIdsRaw
      .split(',')
      .map((x) => Number(x.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);

    let totalDurationMin = 30;
    if (serviceIds.length > 0) {
      const placeholders = serviceIds.map(() => '?').join(',');
      const rows = db
        .prepare(`SELECT duration_min FROM services WHERE active = 1 AND id IN (${placeholders})`)
        .all(...serviceIds) as Array<{ duration_min: number }>;
      if (rows.length === 0) {
        res.status(400).json({ error: 'Seçilen hizmetler bulunamadı.' });
        return;
      }
      totalDurationMin = rows.reduce((sum, r) => sum + r.duration_min, 0);
    }

    const staffId: number | 'any' =
      staffIdRaw === 'any' ? 'any' : Number.isInteger(Number(staffIdRaw)) ? Number(staffIdRaw) : 'any';

    const result = computeAvailability(db, {
      date,
      totalDurationMin,
      staffId,
      excludeAppointmentId: excludeRaw && Number.isInteger(excludeRaw) ? excludeRaw : undefined,
    });
    res.json(result);
  });

  router.post('/otp/request', async (req: AuthenticatedRequest, res) => {
    const parsed = otpRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Geçersiz telefon bilgisi.' });
      return;
    }

    const normalized = normalizeTurkishPhone(parsed.data.phone);
    if (!normalized) {
      res.status(400).json({ error: 'Geçerli bir Türkiye cep telefonu numarası girin (05XX XXX XX XX).' });
      return;
    }

    const phoneHash = hashPhone(normalized);
    const clientIp = getClientIp(req);

    // Rate limit per IP (15/hour) and per phone (cooldown 30s, max 6/hour)
    const ipLimit = checkRateLimit(db, `otp:ip:${clientIp}`, 15, 60 * 60 * 1000);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
      res.status(429).json({
        error: `Çok fazla SMS talebi. Lütfen ${ipLimit.retryAfterSec} saniye sonra tekrar deneyin.`,
      });
      return;
    }

    const phoneHourly = checkRateLimit(db, `otp:phone:hr:${phoneHash}`, 6, 60 * 60 * 1000);
    if (!phoneHourly.allowed) {
      res.setHeader('Retry-After', String(phoneHourly.retryAfterSec));
      res.status(429).json({
        error: 'Bu numara için saatlik doğrulama kodu sınırına ulaşıldı. Lütfen daha sonra deneyin.',
      });
      return;
    }

    // Early check for 1-appointment-per-day rule BEFORE OTP cooldown or SMS dispatch!
    if (parsed.data.purpose === 'booking' && parsed.data.appointmentDate) {
      if (!isValidDateStr(parsed.data.appointmentDate)) {
        res.status(400).json({ error: 'Geçersiz randevu tarihi.' });
        return;
      }
      const existingSameDay = db
        .prepare(
          `SELECT id, reference_code, start_min FROM appointments
           WHERE phone_hash = ? AND appointment_date = ? AND status IN ('confirmed', 'completed')
           LIMIT 1`
        )
        .get(phoneHash, parsed.data.appointmentDate) as
        | { id: number; reference_code: string; start_min: number }
        | undefined;

      if (existingSameDay) {
        res.status(409).json({
          code: 'DAILY_LIMIT_REACHED',
          error:
            'Aynı gün içinde yalnızca 1 randevu alabilirsiniz. Mevcut randevunuzu "Randevularım" bölümünden değiştirebilir veya iptal edebilirsiniz.',
        });
        return;
      }
    }

    // Cooldown check (short in mock mode for rapid testing, 45s in live SMS mode)
    const cooldownMs = getSmsProvider().name === 'mock' ? 5_000 : 45_000;
    const lastOtp = db
      .prepare(
        `SELECT created_at FROM otp_codes
         WHERE phone_hash = ? AND purpose = ?
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(phoneHash, parsed.data.purpose) as { created_at: number } | undefined;

    if (lastOtp && Date.now() - lastOtp.created_at < cooldownMs) {
      const waitSec = Math.ceil((cooldownMs - (Date.now() - lastOtp.created_at)) / 1000);
      res.status(429).json({
        error: `Yeni kod istemek için ${waitSec} saniye bekleyin.`,
      });
      return;
    }

    const code = generateOtpCode();
    const codeHash = hashOtpCode(code, phoneHash, parsed.data.purpose);
    const now = Date.now();

    // Invalidate any previous unconsumed OTPs for same phone+purpose
    db.prepare(
      `UPDATE otp_codes SET consumed_at = ? WHERE phone_hash = ? AND purpose = ? AND consumed_at IS NULL`
    ).run(now, phoneHash, parsed.data.purpose);

    db.prepare(
      `INSERT INTO otp_codes (phone_hash, purpose, code_hash, attempts, max_attempts, expires_at, created_at)
       VALUES (?, ?, ?, 0, 5, ?, ?)`
    ).run(phoneHash, parsed.data.purpose, codeHash, now + OTP_TTL_MS, now);

    const config = getBusinessConfig(db);
    const provider = getSmsProvider();
    try {
      const dispatch = await provider.sendOtp(normalized, code, config.businessName);
      logAudit(db, 'customer', 'otp_sent', { purpose: parsed.data.purpose, provider: dispatch.provider });
      res.json({
        sent: true,
        phoneMasked: maskPhone(normalized),
        expiresInSec: Math.round(OTP_TTL_MS / 1000),
        smsMode: dispatch.provider === 'mock' ? 'mock' : 'live',
        ...(dispatch.demoCode ? { demoCode: dispatch.demoCode } : {}),
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'SMS gönderilemedi. Lütfen tekrar deneyin.',
      });
    }
  });

  router.post('/appointments', (req: AuthenticatedRequest, res) => {
    const parsed = createBookingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Geçersiz randevu bilgileri.' });
      return;
    }

    const normalized = normalizeTurkishPhone(parsed.data.phone);
    if (!normalized) {
      res.status(400).json({ error: 'Geçersiz telefon numarası.' });
      return;
    }

    const phoneHash = hashPhone(normalized);
    const phoneEncrypted = encryptPhone(normalized);
    const phoneMasked = maskPhone(normalized);
    const customerName = sanitizePlainText(parsed.data.customerName, 80);
    const notes = sanitizePlainText(parsed.data.notes, 300);

    if (customerName.length < 2) {
      res.status(400).json({ error: 'Lütfen geçerli bir ad soyad girin.' });
      return;
    }

    try {
      const createdId = withImmediateTransaction(db, () => {
        // 1. Verify OTP inside the atomic transaction
        const otpCheck = verifyAndConsumeOtp(db, phoneHash, 'booking', parsed.data.otpCode);
        if (!otpCheck.ok) {
          throw Object.assign(new Error(otpCheck.error), { statusCode: otpCheck.status });
        }

        // 2. Enforce 1 appointment per day per customer
        const sameDay = db
          .prepare(
            `SELECT id FROM appointments
             WHERE phone_hash = ? AND appointment_date = ? AND status IN ('confirmed', 'completed')`
          )
          .get(phoneHash, parsed.data.appointmentDate);

        if (sameDay) {
          throw Object.assign(
            new Error(
              'Aynı gün içinde yalnızca 1 randevu alabilirsiniz. Mevcut randevunuzu "Randevularım" bölümünden yönetebilirsiniz.'
            ),
            { statusCode: 409, code: 'DAILY_LIMIT_REACHED' }
          );
        }

        // 3. Validate & snapshot selected services
        const uniqueServiceIds = [...new Set(parsed.data.serviceIds)];
        const placeholders = uniqueServiceIds.map(() => '?').join(',');
        const serviceRows = db
          .prepare(
            `SELECT id, name, duration_min, price_try FROM services
             WHERE active = 1 AND id IN (${placeholders})
             ORDER BY sort_order ASC, id ASC`
          )
          .all(...uniqueServiceIds) as Array<{
          id: number;
          name: string;
          duration_min: number;
          price_try: number;
        }>;

        if (serviceRows.length !== uniqueServiceIds.length) {
          throw Object.assign(new Error('Seçilen hizmetlerden biri artık aktif değil.'), {
            statusCode: 400,
          });
        }

        const snapshot: BookedServiceSnapshot[] = serviceRows.map((s) => ({
          id: s.id,
          name: s.name,
          durationMin: s.duration_min,
          priceTry: s.price_try,
        }));
        const totalDurationMin = snapshot.reduce((acc, s) => acc + s.durationMin, 0);
        const totalPriceTry = snapshot.reduce((acc, s) => acc + s.priceTry, 0);

        // 4. Verify conflict-free slot & resolve staff
        const resolvedStaffId = resolveAvailableStaffForSlot(db, {
          date: parsed.data.appointmentDate,
          startMin: parsed.data.startMin,
          totalDurationMin,
          staffId: parsed.data.staffId,
        });

        if (!resolvedStaffId) {
          throw Object.assign(
            new Error('Seçtiğiniz saat az önce doldu. Lütfen başka bir saat seçin.'),
            { statusCode: 409, code: 'SLOT_UNAVAILABLE' }
          );
        }

        const config = getBusinessConfig(db);
        const referenceCode = generateReferenceCode(config.monogram || 'RB');
        const endMin = parsed.data.startMin + totalDurationMin;

        const insert = db
          .prepare(
            `INSERT INTO appointments (
              reference_code, customer_name, phone_hash, phone_encrypted, phone_masked,
              staff_id, appointment_date, start_min, end_min, total_duration_min, total_price_try,
              services_snapshot_json, notes, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed')`
          )
          .run(
            referenceCode,
            customerName,
            phoneHash,
            phoneEncrypted,
            phoneMasked,
            resolvedStaffId,
            parsed.data.appointmentDate,
            parsed.data.startMin,
            endMin,
            totalDurationMin,
            totalPriceTry,
            JSON.stringify(snapshot),
            notes
          );

        return Number(insert.lastInsertRowid);
      });

      // Automatically start customer session after verified booking
      createSession(db, res, 'customer', phoneHash, phoneMasked);
      logAudit(db, 'customer', 'appointment_created', { appointmentId: createdId });

      const appointment = getAppointmentById(db, createdId, false);
      res.status(201).json({ appointment });
    } catch (err: unknown) {
      const e = err as { statusCode?: number; code?: string; message?: string };
      if (e.message && e.message.includes('UNIQUE constraint failed: appointments.phone_hash')) {
        res.status(409).json({
          code: 'DAILY_LIMIT_REACHED',
          error: 'Aynı gün içinde yalnızca 1 randevu alabilirsiniz.',
        });
        return;
      }
      res.status(e.statusCode || 500).json({
        code: e.code,
        error: e.message || 'Randevu oluşturulamadı.',
      });
    }
  });

  router.post('/customer/login', (req: AuthenticatedRequest, res) => {
    const parsed = customerLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Geçersiz giriş bilgisi.' });
      return;
    }
    const normalized = normalizeTurkishPhone(parsed.data.phone);
    if (!normalized) {
      res.status(400).json({ error: 'Geçersiz telefon numarası.' });
      return;
    }

    const phoneHash = hashPhone(normalized);
    const phoneMasked = maskPhone(normalized);
    const otpCheck = verifyAndConsumeOtp(db, phoneHash, 'login', parsed.data.otpCode);
    if (!otpCheck.ok) {
      res.status(otpCheck.status).json({ error: otpCheck.error });
      return;
    }

    createSession(db, res, 'customer', phoneHash, phoneMasked);
    logAudit(db, 'customer', 'customer_login', {});

    const appointments = listAppointmentsForPhone(db, phoneHash);
    const payload: CustomerSessionData = {
      authenticated: true,
      phoneMasked,
      customerName: appointments[0]?.customerName,
      appointments,
      lastBookingTemplate: buildLastBookingTemplate(appointments),
    };
    res.json(payload);
  });

  router.get('/customer/me', (req: AuthenticatedRequest, res) => {
    const sess = resolveCustomerSession(db, req);
    if (!sess) {
      const unauth: CustomerSessionData = { authenticated: false, appointments: [] };
      res.json(unauth);
      return;
    }
    const appointments = listAppointmentsForPhone(db, sess.phoneHash);
    const payload: CustomerSessionData = {
      authenticated: true,
      phoneMasked: sess.phoneMasked,
      customerName: appointments[0]?.customerName,
      appointments,
      lastBookingTemplate: buildLastBookingTemplate(appointments),
    };
    res.json(payload);
  });

  router.post('/customer/logout', (req: AuthenticatedRequest, res) => {
    clearSession(db, req, res, 'customer');
    res.json({ ok: true });
  });

  router.post('/appointments/:id/cancel', requireCustomerAuth(db), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Geçersiz randevu.' });
      return;
    }
    const appt = getAppointmentById(db, id, false);
    if (!appt || appt.phoneHash !== req.customerSession!.phoneHash) {
      res.status(404).json({ error: 'Randevu bulunamadı.' });
      return;
    }
    if (appt.status !== 'confirmed') {
      res.status(400).json({ error: 'Yalnızca aktif randevular iptal edilebilir.' });
      return;
    }

    const config = getBusinessConfig(db);
    const minsLeft = minutesUntilAppointment(appt.appointmentDate, appt.startMin);
    if (minsLeft < config.cancellationCutoffHours * 60) {
      res.status(400).json({
        error: `Randevuya ${config.cancellationCutoffHours} saatten az kaldığı için online iptal yapılamıyor. Lütfen ${config.phone} numarasından bizimle iletişime geçin.`,
      });
      return;
    }

    db.prepare(
      `UPDATE appointments
       SET status = 'cancelled', cancelled_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ?`
    ).run(id);

    logAudit(db, 'customer', 'appointment_cancelled', { appointmentId: id });
    const updated = getAppointmentById(db, id, false);
    res.json({ appointment: updated });
  });

  router.post('/appointments/:id/reschedule', requireCustomerAuth(db), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Geçersiz randevu.' });
      return;
    }
    const parsed = rescheduleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Geçersiz tarih veya saat.' });
      return;
    }

    const phoneHash = req.customerSession!.phoneHash;
    const config = getBusinessConfig(db);

    try {
      withImmediateTransaction(db, () => {
        const appt = getAppointmentById(db, id, false);
        if (!appt || appt.phoneHash !== phoneHash) {
          throw Object.assign(new Error('Randevu bulunamadı.'), { statusCode: 404 });
        }
        if (appt.status !== 'confirmed') {
          throw Object.assign(new Error('Yalnızca aktif randevular yeniden planlanabilir.'), {
            statusCode: 400,
          });
        }

        const minsLeft = minutesUntilAppointment(appt.appointmentDate, appt.startMin);
        if (minsLeft < config.cancellationCutoffHours * 60) {
          throw Object.assign(
            new Error(
              `Randevuya ${config.cancellationCutoffHours} saatten az kaldığı için saat değişikliği yapılamıyor.`
            ),
            { statusCode: 400 }
          );
        }

        // If moving to a new calendar date, verify 1-booking-per-day rule
        if (parsed.data.appointmentDate !== appt.appointmentDate) {
          const conflictDay = db
            .prepare(
              `SELECT id FROM appointments
               WHERE phone_hash = ? AND appointment_date = ? AND status IN ('confirmed', 'completed') AND id != ?`
            )
            .get(phoneHash, parsed.data.appointmentDate, id);
          if (conflictDay) {
            throw Object.assign(
              new Error('Seçtiğiniz günde zaten başka bir randevunuz bulunuyor (günde en fazla 1 randevu).'),
              { statusCode: 409, code: 'DAILY_LIMIT_REACHED' }
            );
          }
        }

        const targetStaff = parsed.data.staffId ?? appt.staffId;
        const resolvedStaffId = resolveAvailableStaffForSlot(db, {
          date: parsed.data.appointmentDate,
          startMin: parsed.data.startMin,
          totalDurationMin: appt.totalDurationMin,
          staffId: targetStaff,
          excludeAppointmentId: id,
        });

        if (!resolvedStaffId) {
          throw Object.assign(new Error('Seçtiğiniz yeni saat artık müsait değil.'), {
            statusCode: 409,
          });
        }

        db.prepare(
          `UPDATE appointments
           SET staff_id = ?, appointment_date = ?, start_min = ?, end_min = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          resolvedStaffId,
          parsed.data.appointmentDate,
          parsed.data.startMin,
          parsed.data.startMin + appt.totalDurationMin,
          id
        );
      });

      logAudit(db, 'customer', 'appointment_rescheduled', { appointmentId: id });
      res.json({ appointment: getAppointmentById(db, id, false) });
    } catch (err: unknown) {
      const e = err as { statusCode?: number; code?: string; message?: string };
      res.status(e.statusCode || 500).json({ code: e.code, error: e.message || 'Saat değiştirilemedi.' });
    }
  });

  router.post('/appointments/:id/rate', requireCustomerAuth(db), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Geçersiz randevu.' });
      return;
    }
    const parsed = ratingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Puan 1 ile 5 arasında olmalıdır.' });
      return;
    }

    const phoneHash = req.customerSession!.phoneHash;
    const comment = sanitizePlainText(parsed.data.comment, 400);

    try {
      withImmediateTransaction(db, () => {
        const appt = getAppointmentById(db, id, false);
        if (!appt || appt.phoneHash !== phoneHash) {
          throw Object.assign(new Error('Randevu bulunamadı.'), { statusCode: 404 });
        }
        if (appt.status !== 'completed') {
          throw Object.assign(
            new Error('Yalnızca tamamlanmış randevular için değerlendirme yapılabilir.'),
            { statusCode: 400 }
          );
        }
        if (appt.hasRated) {
          throw Object.assign(new Error('Bu randevu için zaten puan verdiniz.'), { statusCode: 409 });
        }

        // Format public reviewer display name as "Ad S." for privacy (KVKK)
        const nameParts = appt.customerName.trim().split(/\s+/);
        const publicName =
          nameParts.length > 1
            ? `${nameParts[0]} ${nameParts[nameParts.length - 1][0]}.`
            : nameParts[0];

        db.prepare(
          `INSERT INTO ratings (appointment_id, staff_id, phone_hash, customer_name, score, comment)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(id, appt.staffId, phoneHash, publicName, parsed.data.score, comment);
      });

      logAudit(db, 'customer', 'staff_rated', { appointmentId: id, score: parsed.data.score });
      res.status(201).json({ ok: true });
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Değerlendirme kaydedilemedi.' });
    }
  });

  router.get('/appointments/:id/ics', (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Geçersiz randevu.' });
      return;
    }

    const cust = resolveCustomerSession(db, req);
    const isAdmin = resolveAdminSession(db, req);
    const appt = getAppointmentById(db, id, false);

    if (!appt || (!isAdmin && (!cust || cust.phoneHash !== appt.phoneHash))) {
      res.status(403).json({ error: 'Bu takvim dosyasına erişim yetkiniz yok.' });
      return;
    }

    const config = getBusinessConfig(db);
    const ics = generateAppointmentIcs(appt, config);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="randevu-${appt.referenceCode}.ics"`);
    res.send(ics);
  });

  return router;
}

function buildLastBookingTemplate(
  appointments: CustomerSessionData['appointments']
): CustomerSessionData['lastBookingTemplate'] {
  const latest = appointments.find((a) => a.status !== 'cancelled');
  if (!latest) return undefined;
  return {
    staffId: latest.staffId,
    serviceIds: latest.services.map((s) => s.id),
  };
}
