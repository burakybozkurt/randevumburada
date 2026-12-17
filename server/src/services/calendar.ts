import type { AppointmentRecord, BusinessConfig } from '../../../shared/types.js';

function escapeIcs(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatIcsLocal(dateStr: string, minutes: number): string {
  const ymd = dateStr.replace(/-/g, '');
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return `${ymd}T${hh}${mm}00`;
}

export function generateAppointmentIcs(
  appointment: AppointmentRecord,
  config: BusinessConfig
): string {
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const dtStart = formatIcsLocal(appointment.appointmentDate, appointment.startMin);
  const dtEnd = formatIcsLocal(appointment.appointmentDate, appointment.endMin);
  const servicesList = appointment.services.map((s) => `${s.name} (${config.currencySymbol}${s.priceTry})`).join(', ');

  const summary = `${config.businessName} — ${appointment.staffName}`;
  const description = [
    `Randevu Kodu: ${appointment.referenceCode}`,
    `${config.terminology.staffSingular}: ${appointment.staffName}`,
    `Hizmetler: ${servicesList}`,
    `Toplam: ${config.currencySymbol}${appointment.totalPriceTry} (${appointment.totalDurationMin} dk)`,
    `Telefon: ${config.phone}`,
  ].join('\n');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RandevumBurada//Booking//TR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${appointment.referenceCode}@randevumburada.local`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART;TZID=Europe/Istanbul:${dtStart}`,
    `DTEND;TZID=Europe/Istanbul:${dtEnd}`,
    `SUMMARY:${escapeIcs(summary)}`,
    `DESCRIPTION:${escapeIcs(description)}`,
    `LOCATION:${escapeIcs(config.address)}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return lines.join('\r\n');
}
