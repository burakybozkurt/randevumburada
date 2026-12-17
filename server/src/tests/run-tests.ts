import assert from 'node:assert/strict';
import http from 'node:http';
import { getDb, resetDbInstanceForTests } from '../db/database.js';
import { createApp } from '../app.js';
import { ENV } from '../config/env.js';

class TestClient {
  private cookies = new Map<string, string>();
  constructor(private baseUrl: string) {}

  get csrfToken(): string {
    return this.cookies.get('rb_csrf') || '';
  }

  private cookieHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  private absorbCookies(setCookies: string[]): void {
    for (const raw of setCookies) {
      const [pair] = raw.split(';');
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      const val = pair.slice(eq + 1).trim();
      if (val === '' || raw.includes('Max-Age=0')) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, val);
      }
    }
  }

  async req(
    method: string,
    path: string,
    options: {
      body?: unknown;
      includeCsrf?: boolean;
      extraHeaders?: Record<string, string>;
    } = {}
  ) {
    const headers: Record<string, string> = { ...(options.extraHeaders || {}) };
    const cookieStr = this.cookieHeader();
    if (cookieStr) headers['Cookie'] = cookieStr;
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.includeCsrf !== false && method !== 'GET' && this.csrfToken) {
      headers['X-CSRF-Token'] = this.csrfToken;
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    const rawSetCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    this.absorbCookies(rawSetCookies);

    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, headers: res.headers, text, json, rawSetCookies };
  }
}

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) + days * 86400_000);
  return dt.toISOString().slice(0, 10);
}

async function run(): Promise<void> {
  const db = getDb(':memory:');
  resetDbInstanceForTests(db);
  const app = createApp(db);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Failed to bind test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const results: string[] = [];
  const check = async (name: string, fn: () => Promise<void>) => {
    await fn();
    results.push(`PASS  ${name}`);
    console.log(`PASS  ${name}`);
  };

  try {
    const customerA = new TestClient(baseUrl);
    const customerB = new TestClient(baseUrl);
    const admin = new TestClient(baseUrl);

    let storefront: any;
    let targetDate = '';
    let nextDate = '';

    await check('1. Security headers & CSRF token issuance', async () => {
      const res = await customerA.req('GET', '/api/storefront');
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('x-frame-options'), 'DENY');
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('x-powered-by'), null);
      assert.ok(res.headers.get('content-security-policy')?.includes("frame-ancestors 'none'"));
      assert.ok(customerA.csrfToken.length === 64);
      storefront = res.json;
      assert.equal(storefront.config.businessName, 'Atelier Kara');
      assert.ok(storefront.services.length >= 6);
      assert.ok(storefront.staff.length >= 3);
      assert.ok(storefront.gallery.length >= 4);
      targetDate = addDays(storefront.todayDate, 2);
      nextDate = addDays(storefront.todayDate, 3);
    });

    await check('2. CSRF & Origin enforcement blocks forged state-changing requests', async () => {
      const noCsrf = await customerA.req('POST', '/api/otp/request', {
        body: { phone: '05321112233', purpose: 'booking', appointmentDate: targetDate },
        includeCsrf: false,
      });
      assert.equal(noCsrf.status, 403);

      const badOrigin = await customerA.req('POST', '/api/otp/request', {
        body: { phone: '05321112233', purpose: 'booking', appointmentDate: targetDate },
        extraHeaders: { Origin: 'https://evil-attacker.example' },
      });
      assert.equal(badOrigin.status, 403);
    });

    const svc1 = storefront.services[0]; // 45m
    const svc2 = storefront.services[2]; // 30m -> combined 75m
    const barber1 = storefront.staff[0];
    let bookedSlot: any;
    let apptA: any;

    await check('3. Multi-service duration availability calculation', async () => {
      const avail = await customerA.req(
        'GET',
        `/api/availability?date=${targetDate}&serviceIds=${svc1.id},${svc2.id}&staffId=${barber1.id}`
      );
      assert.equal(avail.status, 200);
      assert.equal(avail.json.totalDurationMin, svc1.durationMin + svc2.durationMin);
      assert.ok(avail.json.slots.length > 0);
      bookedSlot = avail.json.slots[2]; // e.g. 10:30
    });

    await check('4. SMS OTP validation rejects wrong code, accepts valid code, prevents replay', async () => {
      const otpRes = await customerA.req('POST', '/api/otp/request', {
        body: { phone: '0532 555 44 33', purpose: 'booking', appointmentDate: targetDate },
      });
      assert.equal(otpRes.status, 200);
      assert.match(otpRes.json.demoCode, /^\d{6}$/);

      const wrongCode = otpRes.json.demoCode === '000000' ? '111111' : '000000';
      const badBooking = await customerA.req('POST', '/api/appointments', {
        body: {
          phone: '05325554433',
          otpCode: wrongCode,
          customerName: 'Deneme Müşteri',
          serviceIds: [svc1.id, svc2.id],
          staffId: barber1.id,
          appointmentDate: targetDate,
          startMin: bookedSlot.startMin,
          notes: '<script>alert(1)</script>Kısa olsun',
          kvkkAccepted: true,
        },
      });
      assert.equal(badBooking.status, 400);

      const goodBooking = await customerA.req('POST', '/api/appointments', {
        body: {
          phone: '0532 555 44 33',
          otpCode: otpRes.json.demoCode,
          customerName: 'Deneme Müşteri',
          serviceIds: [svc1.id, svc2.id],
          staffId: barber1.id,
          appointmentDate: targetDate,
          startMin: bookedSlot.startMin,
          notes: '<script>alert(1)</script>Kısa olsun',
          kvkkAccepted: true,
        },
      });
      assert.equal(goodBooking.status, 201);
      apptA = goodBooking.json.appointment;
      assert.equal(apptA.totalPriceTry, svc1.priceTry + svc2.priceTry);
      assert.equal(apptA.totalDurationMin, svc1.durationMin + svc2.durationMin);
      assert.ok(!apptA.notes.includes('<script>'), 'XSS brackets should be stripped');
      assert.ok(
        goodBooking.rawSetCookies.some(
          (c) => c.startsWith('rb_customer_sid=') && c.includes('HttpOnly') && c.includes('SameSite=Strict')
        ),
        'Session cookie must be HttpOnly and SameSite=Strict'
      );

      // Replay of consumed OTP must fail even on another day
      const replay = await customerA.req('POST', '/api/appointments', {
        body: {
          phone: '05325554433',
          otpCode: otpRes.json.demoCode,
          customerName: 'Deneme Müşteri',
          serviceIds: [svc1.id],
          staffId: barber1.id,
          appointmentDate: nextDate,
          startMin: bookedSlot.startMin,
          notes: '',
          kvkkAccepted: true,
        },
      });
      assert.equal(replay.status, 400);
    });

    await check('5. KVKK encryption at rest (no plaintext phone in SQLite)', async () => {
      const row = db
        .prepare('SELECT phone_hash, phone_encrypted, phone_masked FROM appointments WHERE id = ?')
        .get(apptA.id) as { phone_hash: string; phone_encrypted: string; phone_masked: string };
      assert.ok(!row.phone_hash.includes('5554433'));
      assert.ok(!row.phone_encrypted.includes('5554433'));
      assert.equal(row.phone_masked, '0532 *** ** 33');
    });

    await check('6. Same-day 1-appointment-per-customer rule enforced at API + DB levels', async () => {
      // Wait for mock cooldown? Actually DB check runs after cooldown, so delete previous OTP created_at back in time
      db.prepare('UPDATE otp_codes SET created_at = created_at - 60000').run();
      const secondOtp = await customerA.req('POST', '/api/otp/request', {
        body: { phone: '05325554433', purpose: 'booking', appointmentDate: targetDate },
      });
      assert.equal(secondOtp.status, 409);
      assert.equal(secondOtp.json.code, 'DAILY_LIMIT_REACHED');

      // Verify raw DB unique partial index also rejects duplicate same-day confirmed row
      const existing = db.prepare('SELECT * FROM appointments WHERE id = ?').get(apptA.id) as any;
      assert.throws(() => {
        db.prepare(
          `INSERT INTO appointments (
            reference_code, customer_name, phone_hash, phone_encrypted, phone_masked,
            staff_id, appointment_date, start_min, end_min, total_duration_min, total_price_try,
            services_snapshot_json, status
          ) VALUES ('RB-DUP001', 'Dup', ?, ?, ?, ?, ?, ?, ?, 30, 300, '[]', 'confirmed')`
        ).run(
          existing.phone_hash,
          existing.phone_encrypted,
          existing.phone_masked,
          barber1.id,
          targetDate,
          bookedSlot.startMin + 180,
          bookedSlot.startMin + 210
        );
      }, /UNIQUE constraint failed/);
    });

    await check('7. Time slot overlap prevention blocks conflicting customer booking', async () => {
      await customerB.req('GET', '/api/csrf');
      const otpB = await customerB.req('POST', '/api/otp/request', {
        body: { phone: '0533 888 77 66', purpose: 'booking', appointmentDate: targetDate },
      });
      assert.equal(otpB.status, 200);

      // Overlap with apptA (starts 30 mins into apptA's 75 min block)
      const overlap = await customerB.req('POST', '/api/appointments', {
        body: {
          phone: '05338887766',
          otpCode: otpB.json.demoCode,
          customerName: 'İkinci Müşteri',
          serviceIds: [svc1.id],
          staffId: barber1.id,
          appointmentDate: targetDate,
          startMin: bookedSlot.startMin + 30,
          notes: '',
          kvkkAccepted: true,
        },
      });
      assert.equal(overlap.status, 409);
      assert.equal(overlap.json.code, 'SLOT_UNAVAILABLE');
    });

    await check('8. Customer isolation, reschedule, .ics calendar, and pre-completion rating guard', async () => {
      // Unauthenticated Customer B cannot cancel Customer A's appointment
      const unauthCancel = await customerB.req('POST', `/api/appointments/${apptA.id}/cancel`);
      assert.equal(unauthCancel.status, 401);

      // Customer A cannot rate before appointment is completed
      const earlyRate = await customerA.req('POST', `/api/appointments/${apptA.id}/rate`, {
        body: { score: 5, comment: 'Harika' },
      });
      assert.equal(earlyRate.status, 400);

      // Customer A downloads .ics calendar file
      const icsRes = await customerA.req('GET', `/api/appointments/${apptA.id}/ics`);
      assert.equal(icsRes.status, 200);
      assert.ok(icsRes.text.includes('BEGIN:VCALENDAR'));
      assert.ok(icsRes.text.includes(apptA.referenceCode));

      // Customer A reschedules to nextDate
      const resched = await customerA.req('POST', `/api/appointments/${apptA.id}/reschedule`, {
        body: { appointmentDate: nextDate, startMin: bookedSlot.startMin, staffId: barber1.id },
      });
      assert.equal(resched.status, 200);
      assert.equal(resched.json.appointment.appointmentDate, nextDate);
    });

    await check('9. Admin auth, appointment completion, verified single rating, and magic-byte image security', async () => {
      await admin.req('GET', '/api/csrf');
      const unauthOverview = await admin.req('GET', '/api/admin/overview');
      assert.equal(unauthOverview.status, 401);

      const badLogin = await admin.req('POST', '/api/admin/login', {
        body: { password: 'WrongPassword123' },
      });
      assert.equal(badLogin.status, 401);

      const goodLogin = await admin.req('POST', '/api/admin/login', {
        body: { password: ENV.ADMIN_PASSWORD },
      });
      assert.equal(goodLogin.status, 200);

      // Admin marks apptA completed
      const complete = await admin.req('PATCH', `/api/admin/appointments/${apptA.id}/status`, {
        body: { status: 'completed' },
      });
      assert.equal(complete.status, 200);

      // Customer A can now submit verified rating ONCE
      const rateOk = await customerA.req('POST', `/api/appointments/${apptA.id}/rate`, {
        body: { score: 5, comment: 'Mükemmel hizmet ve sakin ortam.' },
      });
      assert.equal(rateOk.status, 201);

      // Second rating attempt is blocked
      const rateDup = await customerA.req('POST', `/api/appointments/${apptA.id}/rate`, {
        body: { score: 1, comment: 'Spam' },
      });
      assert.equal(rateDup.status, 409);

      // Malicious SVG upload disguised as base64 must be rejected by magic-byte validator
      const fakeSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64');
      const uploadBad = await admin.req('POST', '/api/admin/upload-image', {
        body: { dataBase64: `data:image/png;base64,${fakeSvg}` },
      });
      assert.equal(uploadBad.status, 400);
    });

    await check('10. Cancellation frees the calendar day for rebooking', async () => {
      db.prepare('UPDATE otp_codes SET created_at = created_at - 60000').run();
      const otp = await customerA.req('POST', '/api/otp/request', {
        body: { phone: '05325554433', purpose: 'booking', appointmentDate: targetDate },
      });
      assert.equal(otp.status, 200);

      const create = await customerA.req('POST', '/api/appointments', {
        body: {
          phone: '05325554433',
          otpCode: otp.json.demoCode,
          customerName: 'Deneme Müşteri',
          serviceIds: [svc1.id],
          staffId: barber1.id,
          appointmentDate: targetDate,
          startMin: bookedSlot.startMin,
          notes: '',
          kvkkAccepted: true,
        },
      });
      assert.equal(create.status, 201);
      const id = create.json.appointment.id;

      const cancel = await customerA.req('POST', `/api/appointments/${id}/cancel`);
      assert.equal(cancel.status, 200);
      assert.equal(cancel.json.appointment.status, 'cancelled');

      // Now requesting OTP for the same targetDate succeeds because previous was cancelled!
      db.prepare('UPDATE otp_codes SET created_at = created_at - 60000').run();
      const rebookOtp = await customerA.req('POST', '/api/otp/request', {
        body: { phone: '05325554433', purpose: 'booking', appointmentDate: targetDate },
      });
      assert.equal(rebookOtp.status, 200);
    });

    await check('11. White-label preset switch (Barber -> Nail Art Studio)', async () => {
      const switched = await admin.req('POST', '/api/admin/preset/nail');
      assert.equal(switched.status, 200);
      assert.equal(switched.json.config.businessName, 'Vera Nail Atelier');
      assert.equal(switched.json.config.terminology.staffSingular, 'Nail Artist');

      const sf = await customerA.req('GET', '/api/storefront');
      assert.equal(sf.json.config.businessName, 'Vera Nail Atelier');
      assert.ok(sf.json.staff.some((s: any) => s.name === 'Selin Kaya'));
    });

    console.log(`\nALL ${results.length} AUTOMATED SECURITY & BUSINESS RULE TESTS PASSED.`);
  } finally {
    server.close();
  }
}

run().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
