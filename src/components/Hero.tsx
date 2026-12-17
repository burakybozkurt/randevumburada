import { ArrowRight, Clock, ShieldCheck } from 'lucide-react';
import type { BusinessConfig, GalleryPhoto } from '@shared/types';

interface HeroProps {
  config: BusinessConfig;
  heroPhoto?: GalleryPhoto;
  staffCount: number;
  avgRating: number;
  onOpenBooking: () => void;
  onOpenPortal: () => void;
}

export function Hero({
  config,
  heroPhoto,
  staffCount,
  avgRating,
  onOpenBooking,
  onOpenPortal,
}: HeroProps) {
  const titleLines = config.heroTitle.split('\n');

  return (
    <section id="top" className="border-b" style={{ borderColor: 'var(--border)' }}>
      <div className="mx-auto max-w-6xl px-5 sm:px-8 py-12 md:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Editorial Copy Column */}
          <div className="lg:col-span-5 space-y-7">
            <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: 'var(--muted)' }}>
              <span>{config.cityDistrict}</span>
              <span className="h-px w-6" style={{ backgroundColor: 'var(--border)' }} />
              <span>{config.terminology.studioLabel}</span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-[56px] font-normal leading-[1.06] tracking-[-0.02em]">
              {titleLines.map((line, i) => (
                <span key={i} className={i === 1 ? 'italic block' : 'block'}>
                  {line}
                </span>
              ))}
            </h1>

            <p className="text-[15px] leading-relaxed max-w-md" style={{ color: 'var(--muted)' }}>
              {config.heroSubtitle}
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                type="button"
                onClick={onOpenBooking}
                className="group cursor-pointer inline-flex items-center gap-3 px-6 py-3.5 text-sm font-medium tracking-wide transition-opacity hover:opacity-90 active:scale-[0.99]"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-text)',
                }}
              >
                <span>Randevu Oluştur</span>
                <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
              </button>

              <button
                type="button"
                onClick={onOpenPortal}
                className="cursor-pointer px-5 py-3.5 text-sm font-medium border transition-colors hover:opacity-80"
                style={{
                  borderColor: 'var(--ink)',
                  color: 'var(--ink)',
                }}
              >
                Randevumu Yönet
              </button>
            </div>

            <div
              className="grid grid-cols-2 gap-4 border-t pt-6 text-xs"
              style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
            >
              <div className="flex items-start gap-2.5">
                <Clock size={15} className="mt-0.5 shrink-0" style={{ color: 'var(--accent)' }} />
                <div>
                  <p className="font-semibold" style={{ color: 'var(--ink)' }}>
                    {config.openTime} – {config.closeTime}
                  </p>
                  <p>Haftanın 7 günü açık</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck size={15} className="mt-0.5 shrink-0" style={{ color: 'var(--accent)' }} />
                <div>
                  <p className="font-semibold" style={{ color: 'var(--ink)' }}>
                    SMS Doğrulamalı
                  </p>
                  <p>
                    {staffCount} uzman{avgRating > 0 ? ` · ${avgRating.toFixed(1)} ★` : ''}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Architectural Studio Photograph Column */}
          <div className="lg:col-span-7">
            <figure className="space-y-3">
              <div
                className="overflow-hidden border aspect-[4/3] w-full"
                style={{
                  borderColor: 'var(--border)',
                  backgroundColor: 'var(--surface)',
                }}
              >
                {heroPhoto ? (
                  <img
                    src={heroPhoto.url}
                    alt={heroPhoto.caption || config.businessName}
                    className="h-full w-full object-cover"
                    loading="eager"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-sm" style={{ color: 'var(--muted)' }}>
                    {config.businessName}
                  </div>
                )}
              </div>
              {heroPhoto?.caption && (
                <figcaption
                  className="flex items-center justify-between text-xs"
                  style={{ color: 'var(--muted)' }}
                >
                  <span>{heroPhoto.caption}</span>
                  <span className="tabular-nums hidden sm:inline">{config.tagline}</span>
                </figcaption>
              )}
            </figure>
          </div>
        </div>
      </div>
    </section>
  );
}
