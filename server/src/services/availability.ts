import type { DatabaseSync } from 'node:sqlite';
import type { AvailabilityResponse, TimeSlot } from '../../../shared/types.js';
import { getBusinessConfig } from '../db/database.js';

export function parseTimeToMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function formatMinToTime(totalMin: number): string {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getIstanbulNow(): { dateStr: string; minutesNow: number; epochMs: number } {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  const dateStr = `${get('year')}-${get('month')}-${get('day')}`;
  const hour = Number(get('hour')) % 24;
  const minute = Number(get('minute'));
  return {
    dateStr,
    minutesNow: hour * 60 + minute,
    epochMs: now.getTime(),
  };
}

export function isValidDateStr(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function getDayOfWeek(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function minutesUntilAppointment(dateStr: string, startMin: number): number {
  const now = getIstanbulNow();
  const [ny, nm, nd] = now.dateStr.split('-').map(Number);
  const [ay, am, ad] = dateStr.split('-').map(Number);
  const nowDayMs = Date.UTC(ny, nm - 1, nd);
  const apptDayMs = Date.UTC(ay, am - 1, ad);
  const dayDiffMin = Math.round((apptDayMs - nowDayMs) / 60000);
  return dayDiffMin + (startMin - now.minutesNow);
}

interface StaffRow {
  id: number;
  work_days_json: string;
  start_min: number;
  end_min: number;
}

interface BusyRow {
  staff_id: number;
  start_min: number;
  end_min: number;
}

export function computeAvailability(
  db: DatabaseSync,
  options: {
    date: string;
    totalDurationMin: number;
    staffId: number | 'any';
    excludeAppointmentId?: number;
  }
): AvailabilityResponse {
  const config = getBusinessConfig(db);
  const studioOpen = parseTimeToMin(config.openTime);
  const studioClose = parseTimeToMin(config.closeTime);
  const interval = Math.max(15, config.slotIntervalMin || 30);
  const dayOfWeek = getDayOfWeek(options.date);
  const now = getIstanbulNow();

  // Cannot book past dates
  if (options.date < now.dateStr) {
    return { date: options.date, totalDurationMin: options.totalDurationMin, slots: [] };
  }

  // Max 30 days ahead
  const maxDate = new Date(now.epochMs + 31 * 86400_000).toISOString().slice(0, 10);
  if (options.date > maxDate) {
    return { date: options.date, totalDurationMin: options.totalDurationMin, slots: [] };
  }

  const staffRows = (
    options.staffId === 'any'
      ? db.prepare('SELECT id, work_days_json, start_min, end_min FROM staff WHERE active = 1 ORDER BY sort_order ASC, id ASC').all()
      : db.prepare('SELECT id, work_days_json, start_min, end_min FROM staff WHERE active = 1 AND id = ?').all(options.staffId)
  ) as unknown as StaffRow[];

  const workingStaff = staffRows.filter((s) => {
    const days = JSON.parse(s.work_days_json) as number[];
    return days.includes(dayOfWeek);
  });

  if (workingStaff.length === 0) {
    return { date: options.date, totalDurationMin: options.totalDurationMin, slots: [] };
  }

  const busyRows = (
    options.excludeAppointmentId
      ? db
          .prepare(
            `SELECT staff_id, start_min, end_min FROM appointments
             WHERE appointment_date = ? AND status = 'confirmed' AND id != ?`
          )
          .all(options.date, options.excludeAppointmentId)
      : db
          .prepare(
            `SELECT staff_id, start_min, end_min FROM appointments
             WHERE appointment_date = ? AND status = 'confirmed'`
          )
          .all(options.date)
  ) as unknown as BusyRow[];

  const busyByStaff = new Map<number, Array<{ start: number; end: number }>>();
  for (const b of busyRows) {
    const arr = busyByStaff.get(b.staff_id) || [];
    arr.push({ start: b.start_min, end: b.end_min });
    busyByStaff.set(b.staff_id, arr);
  }

  const minAllowedStartToday = options.date === now.dateStr ? now.minutesNow + 20 : 0;
  const slots: TimeSlot[] = [];

  for (let start = studioOpen; start + options.totalDurationMin <= studioClose; start += interval) {
    if (start < minAllowedStartToday) continue;
    const end = start + options.totalDurationMin;
    const availableStaffIds: number[] = [];

    for (const s of workingStaff) {
      if (start < s.start_min || end > s.end_min) continue;
      const busy = busyByStaff.get(s.id) || [];
      const hasConflict = busy.some((b) => b.start < end && b.end > start);
      if (!hasConflict) {
        availableStaffIds.push(s.id);
      }
    }

    if (availableStaffIds.length > 0) {
      const period: TimeSlot['period'] =
        start < 12 * 60 ? 'morning' : start < 17 * 60 ? 'afternoon' : 'evening';
      slots.push({
        startMin: start,
        endMin: end,
        label: formatMinToTime(start),
        period,
        availableStaffIds,
      });
    }
  }

  return {
    date: options.date,
    totalDurationMin: options.totalDurationMin,
    slots,
  };
}

/**
 * Inside an active BEGIN IMMEDIATE transaction, verifies slot availability and selects the
 * concrete staffId (balancing load when 'any' is requested).
 */
export function resolveAvailableStaffForSlot(
  db: DatabaseSync,
  options: {
    date: string;
    startMin: number;
    totalDurationMin: number;
    staffId: number | 'any';
    excludeAppointmentId?: number;
  }
): number | null {
  const availability = computeAvailability(db, {
    date: options.date,
    totalDurationMin: options.totalDurationMin,
    staffId: options.staffId,
    excludeAppointmentId: options.excludeAppointmentId,
  });

  const matchingSlot = availability.slots.find((s) => s.startMin === options.startMin);
  if (!matchingSlot || matchingSlot.availableStaffIds.length === 0) {
    return null;
  }

  if (options.staffId !== 'any') {
    return matchingSlot.availableStaffIds.includes(options.staffId) ? options.staffId : null;
  }

  // Pick the available staff member with the fewest confirmed appointments on that date
  let bestStaffId = matchingSlot.availableStaffIds[0];
  let bestCount = Number.POSITIVE_INFINITY;
  const countStmt = db.prepare(
    `SELECT COUNT(*) AS cnt FROM appointments
     WHERE staff_id = ? AND appointment_date = ? AND status = 'confirmed'`
  );

  for (const candidateId of matchingSlot.availableStaffIds) {
    const row = countStmt.get(candidateId, options.date) as { cnt: number };
    if (row.cnt < bestCount) {
      bestCount = row.cnt;
      bestStaffId = candidateId;
    }
  }
  return bestStaffId;
}
