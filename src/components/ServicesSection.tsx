import { Check, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { BusinessConfig, ServiceItem } from '@shared/types';
import { formatDuration, formatPrice } from '../lib/format';

interface ServicesSectionProps {
  config: BusinessConfig;
  services: ServiceItem[];
  selectedServiceIds: number[];
  onToggleService: (id: number) => void;
  onStartBooking: () => void;
}

export function ServicesSection({
  config,
  services,
  selectedServiceIds,
  onToggleService,
  onStartBooking,
}: ServicesSectionProps) {
  const categories = useMemo(() => {
    const uniq = Array.from(new Set(services.map((s) => s.category)));
    return ['Tümü', ...uniq];
  }, [services]);

  const [activeCategory, setActiveCategory] = useState('Tümü');

  const visibleServices = useMemo(() => {
    if (activeCategory === 'Tümü') return services;
    return services.filter((s) => s.category === activeCategory);
  }, [services, activeCategory]);

  const selectedSet = useMemo(() => new Set(selectedServiceIds), [selectedServiceIds]);

  return (
    <section id="hizmetler" className="border-b" style={{ borderColor: 'var(--border)' }}>
      <div className="mx-auto max-w-6xl px-5 sm:px-8 py-16 md:py-24">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div className="space-y-2.5 max-w-xl">
            <p
              className="text-[11px] font-semibold uppercase tracking-[0.2em]"
              style={{ color: 'var(--muted)' }}
            >
              Menü & Fiyat Listesi
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-normal tracking-tight">
              Hizmetinizi seçin, toplam tutarı anında görün.
            </h2>
          </div>

          {/* Clean underline category filter */}
          <div className="flex items-center gap-5 overflow-x-auto no-scrollbar border-b pb-1" style={{ borderColor: 'var(--border)' }}>
            {categories.map((cat) => {
              const isActive = cat === activeCategory;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className="cursor-pointer whitespace-nowrap pb-2 text-[13px] font-medium transition-colors border-b-2 -mb-[5px]"
                  style={{
                    color: isActive ? 'var(--ink)' : 'var(--muted)',
                    borderColor: isActive ? 'var(--ink)' : 'transparent',
                  }}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Wine-list style editorial service rows */}
        <div className="border-t" style={{ borderColor: 'var(--border)' }}>
          {visibleServices.map((service) => {
            const selected = selectedSet.has(service.id);
            return (
              <div
                key={service.id}
                onClick={() => onToggleService(service.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onToggleService(service.id);
                  }
                }}
                className="group cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b py-5 px-3 -mx-3 transition-colors"
                style={{
                  borderColor: 'var(--border)',
                  backgroundColor: selected
                    ? 'color-mix(in srgb, var(--accent) 6%, var(--surface))'
                    : 'transparent',
                }}
              >
                <div className="space-y-1 max-w-xl">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-[16px] font-medium tracking-tight">{service.name}</h3>
                    <span
                      className="text-[11px] font-medium px-2 py-0.5 border tabular-nums"
                      style={{
                        borderColor: 'var(--border)',
                        color: 'var(--muted)',
                      }}
                    >
                      {formatDuration(service.durationMin)}
                    </span>
                    <span
                      className="text-[11px] uppercase tracking-wider"
                      style={{ color: 'var(--muted)' }}
                    >
                      {service.category}
                    </span>
                  </div>
                  {service.description && (
                    <p className="text-[13px] leading-relaxed" style={{ color: 'var(--muted)' }}>
                      {service.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-5 shrink-0">
                  <span className="text-lg font-medium tabular-nums">
                    {formatPrice(service.priceTry, config.currencySymbol)}
                  </span>
                  <span
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border transition-colors"
                    style={
                      selected
                        ? {
                            backgroundColor: 'var(--ink)',
                            borderColor: 'var(--ink)',
                            color: 'var(--bg)',
                          }
                        : {
                            backgroundColor: 'var(--surface)',
                            borderColor: 'var(--border)',
                            color: 'var(--ink)',
                          }
                    }
                  >
                    {selected ? (
                      <>
                        <Check size={14} />
                        <span>Seçildi</span>
                      </>
                    ) : (
                      <>
                        <Plus size={14} />
                        <span>Seç</span>
                      </>
                    )}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {selectedServiceIds.length === 0 && (
          <div className="mt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs" style={{ color: 'var(--muted)' }}>
            <p>
              Birden fazla hizmet seçebilirsiniz; süre ve toplam fiyat otomatik olarak hesaplanır.
            </p>
            <button
              type="button"
              onClick={onStartBooking}
              className="cursor-pointer self-start sm:self-auto underline underline-offset-4 font-medium"
              style={{ color: 'var(--ink)' }}
            >
              Doğrudan randevu ekranını aç →
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
