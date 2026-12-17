import type { DatabaseSync } from 'node:sqlite';
import type {
  AppointmentRecord,
  AppointmentStatus,
  BookedServiceSnapshot,
  GalleryPhoto,
  ServiceItem,
  StaffMember,
  StaffReview,
  StorefrontData,
} from '../../../shared/types.js';
import { ENV } from '../config/env.js';
import { getBusinessConfig } from '../db/database.js';
import { decryptPhone, formatPhoneDisplay } from '../security/crypto.js';
import { formatMinToTime, getIstanbulNow, minutesUntilAppointment } from './availability.js';

export function listServices(db: DatabaseSync, includeInactive = false): ServiceItem[] {
  const rows = db
    .prepare(
      `SELECT id, name, category, description, duration_min, price_try, sort_order, active
       FROM services ${includeInactive ? '' : 'WHERE active = 1'}
       ORDER BY sort_order ASC, id ASC`
    )
    .all() as Array<{
    id: number;
    name: string;
    category: string;
    description: string;
    duration_min: number;
    price_try: number;
    sort_order: number;
    active: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    category: r.category,
    description: r.description,
    durationMin: r.duration_min,
    priceTry: r.price_try,
    sortOrder: r.sort_order,
    active: r.active === 1,
  }));
}

export function listStaff(db: DatabaseSync, includeInactive = false): StaffMember[] {
  const rows = db
    .prepare(
      `SELECT
        s.id, s.name, s.title, s.bio, s.photo_url, s.specialties_json,
        s.work_days_json, s.start_min, s.end_min, s.sort_order, s.active,
        COALESCE(ROUND(AVG(r.score), 1), 0) AS rating_avg,
        COUNT(r.id) AS rating_count
       FROM staff s
       LEFT JOIN ratings r ON r.staff_id = s.id
       ${includeInactive ? '' : 'WHERE s.active = 1'}
       GROUP BY s.id
       ORDER BY s.sort_order ASC, s.id ASC`
    )
    .all() as Array<{
    id: number;
    name: string;
    title: string;
    bio: string;
    photo_url: string;
    specialties_json: string;
    work_days_json: string;
    start_min: number;
    end_min: number;
    sort_order: number;
    active: number;
    rating_avg: number;
    rating_count: number;
  }>;

  const reviewRows = db
    .prepare(
      `SELECT id, staff_id, customer_name, score, comment, created_at
       FROM ratings
       ORDER BY created_at DESC, id DESC`
    )
    .all() as Array<{
    id: number;
    staff_id: number;
    customer_name: string;
    score: number;
    comment: string;
    created_at: string;
  }>;

  const reviewsByStaff = new Map<number, StaffReview[]>();
  for (const rev of reviewRows) {
    const arr = reviewsByStaff.get(rev.staff_id) || [];
    if (arr.length < 8) {
      arr.push({
        id: rev.id,
        staffId: rev.staff_id,
        customerName: rev.customer_name,
        score: rev.score,
        comment: rev.comment,
        createdAt: rev.created_at,
      });
      reviewsByStaff.set(rev.staff_id, arr);
    }
  }

  return rows.map((s) => ({
    id: s.id,
    name: s.name,
    title: s.title,
    bio: s.bio,
    photoUrl: s.photo_url,
    specialties: JSON.parse(s.specialties_json) as string[],
    workDays: JSON.parse(s.work_days_json) as number[],
    startMin: s.start_min,
    endMin: s.end_min,
    sortOrder: s.sort_order,
    active: s.active === 1,
    ratingAvg: Number(s.rating_avg || 0),
    ratingCount: Number(s.rating_count || 0),
    recentReviews: reviewsByStaff.get(s.id) || [],
  }));
}

export function listGallery(db: DatabaseSync): GalleryPhoto[] {
  const rows = db
    .prepare(
      `SELECT id, url, caption, category, sort_order, is_hero
       FROM gallery_photos
       ORDER BY is_hero DESC, sort_order ASC, id ASC`
    )
    .all() as Array<{
    id: number;
    url: string;
    caption: string;
    category: string;
    sort_order: number;
    is_hero: number;
  }>;

  return rows.map((g) => ({
    id: g.id,
    url: g.url,
    caption: g.caption,
    category: g.category,
    sortOrder: g.sort_order,
    isHero: g.is_hero === 1,
  }));
}

export function getStorefrontData(db: DatabaseSync): StorefrontData {
  return {
    config: getBusinessConfig(db),
    services: listServices(db, false),
    staff: listStaff(db, false),
    gallery: listGallery(db),
    smsMode: ENV.SMS_PROVIDER === 'mock' ? 'mock' : 'live',
    todayDate: getIstanbulNow().dateStr,
  };
}

interface RawAppointmentRow {
  id: number;
  reference_code: string;
  customer_name: string;
  phone_encrypted: string;
  phone_masked: string;
  staff_id: number;
  staff_name: string;
  staff_title: string;
  staff_photo_url: string;
  appointment_date: string;
  start_min: number;
  end_min: number;
  total_duration_min: number;
  total_price_try: number;
  services_snapshot_json: string;
  notes: string;
  status: AppointmentStatus;
  created_at: string;
  rating_score: number | null;
}

export function mapAppointmentRow(
  row: RawAppointmentRow,
  cutoffHours: number,
  includeFullPhone = false
): AppointmentRecord {
  const minsUntil = minutesUntilAppointment(row.appointment_date, row.start_min);
  const cutoffMin = Math.max(0, cutoffHours) * 60;
  const isConfirmedFuture = row.status === 'confirmed' && minsUntil >= cutoffMin;
  const hasRated = row.rating_score !== null && row.rating_score !== undefined;

  let phoneFull: string | undefined;
  if (includeFullPhone) {
    try {
      phoneFull = formatPhoneDisplay(decryptPhone(row.phone_encrypted));
    } catch {
      phoneFull = row.phone_masked;
    }
  }

  return {
    id: row.id,
    referenceCode: row.reference_code,
    customerName: row.customer_name,
    phoneMasked: row.phone_masked,
    phoneFull,
    staffId: row.staff_id,
    staffName: row.staff_name,
    staffTitle: row.staff_title,
    staffPhotoUrl: row.staff_photo_url,
    appointmentDate: row.appointment_date,
    startMin: row.start_min,
    endMin: row.end_min,
    startLabel: formatMinToTime(row.start_min),
    endLabel: formatMinToTime(row.end_min),
    totalDurationMin: row.total_duration_min,
    totalPriceTry: row.total_price_try,
    services: JSON.parse(row.services_snapshot_json) as BookedServiceSnapshot[],
    notes: row.notes,
    status: row.status,
    createdAt: row.created_at,
    canCancel: isConfirmedFuture,
    canReschedule: isConfirmedFuture,
    canRate: row.status === 'completed' && !hasRated,
    hasRated,
    ratingScore: hasRated ? Number(row.rating_score) : undefined,
  };
}

const BASE_APPOINTMENT_SELECT = `
  SELECT
    a.id, a.reference_code, a.customer_name, a.phone_encrypted, a.phone_masked,
    a.staff_id, s.name AS staff_name, s.title AS staff_title, s.photo_url AS staff_photo_url,
    a.appointment_date, a.start_min, a.end_min, a.total_duration_min, a.total_price_try,
    a.services_snapshot_json, a.notes, a.status, a.created_at,
    r.score AS rating_score
  FROM appointments a
  JOIN staff s ON s.id = a.staff_id
  LEFT JOIN ratings r ON r.appointment_id = a.id
`;

export function listAppointmentsForPhone(db: DatabaseSync, phoneHash: string): AppointmentRecord[] {
  const config = getBusinessConfig(db);
  const rows = db
    .prepare(
      `${BASE_APPOINTMENT_SELECT}
       WHERE a.phone_hash = ?
       ORDER BY a.appointment_date DESC, a.start_min DESC`
    )
    .all(phoneHash) as unknown as RawAppointmentRow[];

  return rows.map((r) => mapAppointmentRow(r, config.cancellationCutoffHours, false));
}

export function getAppointmentById(
  db: DatabaseSync,
  id: number,
  includeFullPhone = false
): (AppointmentRecord & { phoneHash: string }) | null {
  const config = getBusinessConfig(db);
  const row = db
    .prepare(
      `SELECT
        a.id, a.reference_code, a.customer_name, a.phone_hash, a.phone_encrypted, a.phone_masked,
        a.staff_id, s.name AS staff_name, s.title AS staff_title, s.photo_url AS staff_photo_url,
        a.appointment_date, a.start_min, a.end_min, a.total_duration_min, a.total_price_try,
        a.services_snapshot_json, a.notes, a.status, a.created_at,
        r.score AS rating_score
      FROM appointments a
      JOIN staff s ON s.id = a.staff_id
      LEFT JOIN ratings r ON r.appointment_id = a.id
      WHERE a.id = ?`
    )
    .get(id) as (RawAppointmentRow & { phone_hash: string }) | undefined;

  if (!row) return null;
  return {
    ...mapAppointmentRow(row, config.cancellationCutoffHours, includeFullPhone),
    phoneHash: row.phone_hash,
  };
}

export function listAllAppointmentsAdmin(
  db: DatabaseSync,
  filters?: { date?: string; status?: string; staffId?: number }
): AppointmentRecord[] {
  const config = getBusinessConfig(db);
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (filters?.date) {
    clauses.push('a.appointment_date = ?');
    params.push(filters.date);
  }
  if (filters?.status && filters.status !== 'all') {
    clauses.push('a.status = ?');
    params.push(filters.status);
  }
  if (filters?.staffId) {
    clauses.push('a.staff_id = ?');
    params.push(filters.staffId);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `${BASE_APPOINTMENT_SELECT}
       ${where}
       ORDER BY a.appointment_date DESC, a.start_min ASC`
    )
    .all(...params) as unknown as RawAppointmentRow[];

  return rows.map((r) => mapAppointmentRow(r, config.cancellationCutoffHours, true));
}
