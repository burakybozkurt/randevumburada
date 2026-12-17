import { Instagram, Lock, MapPin, Phone } from 'lucide-react';
import type { BusinessConfig } from '@shared/types';

interface FooterProps {
  config: BusinessConfig;
  onOpenBooking: () => void;
  onOpenPortal: () => void;
  onNavigateAdmin: () => void;
}

export function Footer({
  config,
  onOpenBooking,
  onOpenPortal,
  onNavigateAdmin,
}: FooterProps) {
  return (
    <footer>
      <div className="mx-auto max-w-6xl px-5 sm:px-8 py-14 md:py-18">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b" style={{ borderColor: 'var(--border)' }}>
          <div className="md:col-span-5 space-y-4">
            <div className="flex items-center gap-3">
              <span
                className="flex h-8 w-8 items-center justify-center border text-xs font-semibold tracking-widest"
                style={{ borderColor: 'var(--ink)' }}
              >
                {config.monogram}
              </span>
              <span className="font-display text-2xl font-normal">{config.businessName}</span>
            </div>
            <p className="text-sm max-w-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
              {config.tagline}
            </p>
            <div className="flex items-center gap-4 pt-2">
              <button
                type="button"
                onClick={onOpenBooking}
                className="cursor-pointer px-4 py-2.5 text-xs font-medium"
                style={{ backgroundColor: 'var(--ink)', color: 'var(--bg)' }}
              >
                {config.terminology.bookingCta}
              </button>
              <button
                type="button"
                onClick={onOpenPortal}
                className="cursor-pointer text-xs font-medium underline underline-offset-4"
              >
                Randevumu Yönet
              </button>
            </div>
          </div>

          <div className="md:col-span-4 space-y-3 text-xs">
            <p className="font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--muted)' }}>
              İletişim & Konum
            </p>
            <div className="space-y-2.5" style={{ color: 'var(--muted)' }}>
              <p className="flex items-start gap-2.5">
                <MapPin size={14} className="shrink-0 mt-0.5" style={{ color: 'var(--ink)' }} />
                <span>{config.address}</span>
              </p>
              <p className="flex items-center gap-2.5">
                <Phone size={14} className="shrink-0" style={{ color: 'var(--ink)' }} />
                <span className="tabular-nums">{config.phone}</span>
              </p>
              {config.instagram && (
                <p className="flex items-center gap-2.5">
                  <Instagram size={14} className="shrink-0" style={{ color: 'var(--ink)' }} />
                  <span>{config.instagram}</span>
                </p>
              )}
            </div>
          </div>

          <div className="md:col-span-3 space-y-3 text-xs">
            <p className="font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--muted)' }}>
              Çalışma Saatleri
            </p>
            <div className="space-y-1.5" style={{ color: 'var(--muted)' }}>
              <p className="font-medium tabular-nums" style={{ color: 'var(--ink)' }}>
                Her Gün · {config.openTime} – {config.closeTime}
              </p>
              <p>
                İptal Politikası: Randevudan en az {config.cancellationCutoffHours} saat önce
                ücretsiz değişiklik veya iptal.
              </p>
              <p>Kural: Müşteri başına aynı gün en fazla 1 randevu.</p>
            </div>
          </div>
        </div>

        <div
          className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-[11px]"
          style={{ color: 'var(--muted)' }}
        >
          <p>
            © {new Date().getFullYear()} {config.businessName}. KVKK kapsamında şifreli randevu
            altyapısı.
          </p>
          <button
            type="button"
            onClick={onNavigateAdmin}
            className="cursor-pointer inline-flex items-center gap-1.5 self-start sm:self-auto hover:underline underline-offset-4"
            style={{ color: 'var(--muted)' }}
          >
            <Lock size={11} />
            <span>İşletme Paneli</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
