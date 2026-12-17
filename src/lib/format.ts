import type { AppointmentRecord, BusinessConfig } from '@shared/types';

export function formatPrice(amount: number, symbol = '₺'): string {
  return `${symbol}${new Intl.NumberFormat('tr-TR').format(amount)}`;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} dk`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} sa` : `${h} sa ${m} dk`;
}

export function formatPhoneInput(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('90') && digits.length > 10) {
    digits = `0${digits.slice(2)}`;
  }
  if (digits.length > 0 && digits[0] === '5') {
    digits = `0${digits}`;
  }
  digits = digits.slice(0, 11);

  const p1 = digits.slice(0, 4);
  const p2 = digits.slice(4, 7);
  const p3 = digits.slice(7, 9);
  const p4 = digits.slice(9, 11);

  return [p1, p2, p3, p4].filter(Boolean).join(' ');
}

export function isValidTurkishPhoneInput(formatted: string): boolean {
  const digits = formatted.replace(/\D/g, '');
  return /^05\d{9}$/.test(digits);
}

const TR_DAYS_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const TR_MONTHS_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const TR_MONTHS_LONG = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

export interface DayOption {
  dateStr: string;
  dayShort: string;
  dayNum: number;
  monthShort: string;
  isToday: boolean;
  isTomorrow: boolean;
}

export function getNextDays(startDateStr: string, count = 14): DayOption[] {
  const [y, m, d] = startDateStr.split('-').map(Number);
  const baseMs = Date.UTC(y, m - 1, d);
  const result: DayOption[] = [];

  for (let i = 0; i < count; i++) {
    const dt = new Date(baseMs + i * 86400_000);
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    result.push({
      dateStr: `${yyyy}-${mm}-${dd}`,
      dayShort: TR_DAYS_SHORT[dt.getUTCDay()],
      dayNum: dt.getUTCDate(),
      monthShort: TR_MONTHS_SHORT[dt.getUTCMonth()],
      isToday: i === 0,
      isTomorrow: i === 1,
    });
  }
  return result;
}

export function formatTurkishDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${d} ${TR_MONTHS_LONG[m - 1]} ${y}, ${TR_DAYS_SHORT[dt.getUTCDay()]}`;
}

export function formatShortReviewDate(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return `${dt.getDate()} ${TR_MONTHS_SHORT[dt.getMonth()]} ${dt.getFullYear()}`;
}

export function buildGoogleCalendarUrl(appt: AppointmentRecord, config: BusinessConfig): string {
  const ymd = appt.appointmentDate.replace(/-/g, '');
  const toHHMM = (min: number) =>
    `${String(Math.floor(min / 60)).padStart(2, '0')}${String(min % 60).padStart(2, '0')}00`;

  const dates = `${ymd}T${toHHMM(appt.startMin)}/${ymd}T${toHHMM(appt.endMin)}`;
  const servicesText = appt.services
    .map((s) => `${s.name} (${formatPrice(s.priceTry, config.currencySymbol)})`)
    .join(', ');

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${config.businessName} — ${appt.staffName}`,
    dates,
    ctz: 'Europe/Istanbul',
    location: config.address,
    details: `Randevu Kodu: ${appt.referenceCode}\nHizmetler: ${servicesText}\nToplam: ${formatPrice(appt.totalPriceTry, config.currencySymbol)} (${formatDuration(appt.totalDurationMin)})`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function statusLabelTr(status: AppointmentRecord['status']): string {
  switch (status) {
    case 'confirmed':
      return 'Onaylandı';
    case 'completed':
      return 'Tamamlandı';
    case 'cancelled':
      return 'İptal Edildi';
    case 'no_show':
      return 'Gelmedi';
  }
}

export function applyThemeToDocument(config: BusinessConfig): void {
  const root = document.documentElement;
  root.style.setProperty('--bg', config.theme.bg);
  root.style.setProperty('--surface', config.theme.surface);
  root.style.setProperty('--ink', config.theme.ink);
  root.style.setProperty('--muted', config.theme.muted);
  root.style.setProperty('--accent', config.theme.accent);
  root.style.setProperty('--accent-text', config.theme.accentText);
  root.style.setProperty('--border', config.theme.border);
  root.style.setProperty(
    '--font-display',
    `'${config.theme.fontDisplay}', Georgia, serif`
  );
  document.title = `${config.businessName} — Randevu`;
}
