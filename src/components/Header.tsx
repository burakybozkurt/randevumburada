import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import type { BusinessConfig } from '@shared/types';

interface HeaderProps {
  config: BusinessConfig;
  activeAppointmentCount: number;
  onOpenBooking: () => void;
  onOpenPortal: () => void;
}

export function Header({
  config,
  activeAppointmentCount,
  onOpenBooking,
  onOpenPortal,
}: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur-md"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg) 90%, transparent)',
        borderColor: 'var(--border)',
      }}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <a href="#top" className="flex items-center gap-3 group">
          <span
            className="flex h-8 w-8 items-center justify-center border text-xs font-semibold tracking-widest transition-colors"
            style={{
              borderColor: 'var(--ink)',
              color: 'var(--ink)',
            }}
          >
            {config.monogram}
          </span>
          <div className="leading-tight">
            <span className="font-display text-lg font-medium tracking-tight block">
              {config.businessName}
            </span>
          </div>
        </a>

        <nav className="hidden md:flex items-center gap-8 text-[13px] font-medium tracking-wide">
          <a href="#hizmetler" className="editorial-link py-1" style={{ color: 'var(--muted)' }}>
            Hizmetler
          </a>
          <a href="#ekip" className="editorial-link py-1" style={{ color: 'var(--muted)' }}>
            {config.terminology.staffPlural}
          </a>
          <a href="#galeri" className="editorial-link py-1" style={{ color: 'var(--muted)' }}>
            Galeri
          </a>
          <button
            type="button"
            onClick={onOpenPortal}
            className="editorial-link py-1 flex items-center gap-1.5 cursor-pointer"
            style={{ color: 'var(--ink)' }}
          >
            <span>Randevularım</span>
            {activeAppointmentCount > 0 && (
              <span
                className="inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold tabular-nums"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-text)',
                }}
              >
                {activeAppointmentCount}
              </span>
            )}
          </button>
        </nav>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenBooking}
            className="cursor-pointer px-4 py-2 text-[13px] font-medium tracking-wide transition-opacity hover:opacity-90 active:scale-[0.99]"
            style={{
              backgroundColor: 'var(--ink)',
              color: 'var(--bg)',
            }}
          >
            {config.terminology.bookingCta}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Menüyü aç veya kapat"
            className="md:hidden p-2 border cursor-pointer"
            style={{ borderColor: 'var(--border)' }}
          >
            {mobileOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div
          className="md:hidden border-t px-5 py-4 space-y-3 animate-fade-in"
          style={{
            backgroundColor: 'var(--bg)',
            borderColor: 'var(--border)',
          }}
        >
          <a
            href="#hizmetler"
            onClick={() => setMobileOpen(false)}
            className="block py-1.5 text-sm font-medium"
          >
            Hizmetler & Fiyatlar
          </a>
          <a
            href="#ekip"
            onClick={() => setMobileOpen(false)}
            className="block py-1.5 text-sm font-medium"
          >
            {config.terminology.staffPlural}
          </a>
          <a
            href="#galeri"
            onClick={() => setMobileOpen(false)}
            className="block py-1.5 text-sm font-medium"
          >
            Galeri
          </a>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onOpenPortal();
            }}
            className="block w-full text-left py-1.5 text-sm font-medium"
            style={{ color: 'var(--accent)' }}
          >
            Randevularım {activeAppointmentCount > 0 ? `(${activeAppointmentCount})` : ''}
          </button>
        </div>
      )}
    </header>
  );
}
