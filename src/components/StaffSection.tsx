import { ArrowUpRight, Star } from 'lucide-react';
import type { BusinessConfig, StaffMember } from '@shared/types';

interface StaffSectionProps {
  config: BusinessConfig;
  staff: StaffMember[];
  onBookWithStaff: (staffId: number) => void;
  onViewReviews: (member: StaffMember) => void;
}

export function StaffSection({
  config,
  staff,
  onBookWithStaff,
  onViewReviews,
}: StaffSectionProps) {
  return (
    <section id="ekip" className="border-b" style={{ borderColor: 'var(--border)' }}>
      <div className="mx-auto max-w-6xl px-5 sm:px-8 py-16 md:py-24">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
          <div className="space-y-2.5 max-w-xl">
            <p
              className="text-[11px] font-semibold uppercase tracking-[0.2em]"
              style={{ color: 'var(--muted)' }}
            >
              {config.terminology.staffPlural}
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-normal tracking-tight">
              İşinin ustasıyla birebir randevu.
            </h2>
          </div>
          <p className="text-xs max-w-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
            Tüm puan ve yorumlar yalnızca randevusu tamamlanmış gerçek müşteriler tarafından
            doğrulanmış telefon numaralarıyla verilir.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {staff.map((member) => (
            <article
              key={member.id}
              className="flex flex-col border transition-colors"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--surface)',
              }}
            >
              <div className="aspect-[3/4] w-full overflow-hidden border-b" style={{ borderColor: 'var(--border)' }}>
                <img
                  src={member.photoUrl}
                  alt={member.name}
                  className="h-full w-full object-cover object-top transition-transform duration-500 hover:scale-[1.02]"
                />
              </div>

              <div className="flex flex-1 flex-col p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-2xl font-normal leading-tight">
                      {member.name}
                    </h3>
                    <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
                      {member.title}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onViewReviews(member)}
                    className="cursor-pointer shrink-0 inline-flex items-center gap-1 border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors hover:opacity-80"
                    style={{
                      borderColor: 'var(--border)',
                      color: 'var(--ink)',
                    }}
                    title="Doğrulanmış müşteri yorumlarını görüntüle"
                  >
                    <Star size={12} fill="currentColor" style={{ color: 'var(--accent)' }} />
                    <span>{member.ratingCount > 0 ? member.ratingAvg.toFixed(1) : 'Yeni'}</span>
                    {member.ratingCount > 0 && (
                      <span style={{ color: 'var(--muted)' }}>({member.ratingCount})</span>
                    )}
                  </button>
                </div>

                {member.bio && (
                  <p className="text-[13px] leading-relaxed" style={{ color: 'var(--muted)' }}>
                    {member.bio}
                  </p>
                )}

                {member.specialties.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {member.specialties.map((tag) => (
                      <span
                        key={tag}
                        className="text-[11px] px-2 py-0.5 border"
                        style={{
                          borderColor: 'var(--border)',
                          color: 'var(--muted)',
                        }}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-auto pt-4 border-t flex items-center justify-between gap-3" style={{ borderColor: 'var(--border)' }}>
                  <button
                    type="button"
                    onClick={() => onViewReviews(member)}
                    className="cursor-pointer text-xs font-medium underline underline-offset-4"
                    style={{ color: 'var(--muted)' }}
                  >
                    {member.ratingCount > 0
                      ? `${member.ratingCount} yorumu oku`
                      : 'Yorumları gör'}
                  </button>

                  <button
                    type="button"
                    onClick={() => onBookWithStaff(member.id)}
                    className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium transition-opacity hover:opacity-90"
                    style={{
                      backgroundColor: 'var(--ink)',
                      color: 'var(--bg)',
                    }}
                  >
                    <span>Randevu Al</span>
                    <ArrowUpRight size={14} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
