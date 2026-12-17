import { ShieldCheck, Star, X } from 'lucide-react';
import type { StaffMember } from '@shared/types';
import { formatShortReviewDate } from '../lib/format';

interface StaffReviewsModalProps {
  member: StaffMember | null;
  onClose: () => void;
  onBookWithStaff: (staffId: number) => void;
}

export function StaffReviewsModal({
  member,
  onClose,
  onBookWithStaff,
}: StaffReviewsModalProps) {
  if (!member) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${member.name} değerlendirmeleri`}
    >
      <div
        className="w-full max-w-lg max-h-[85vh] overflow-y-auto border p-6 sm:p-7 space-y-6"
        style={{
          backgroundColor: 'var(--bg)',
          borderColor: 'var(--border)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b pb-5" style={{ borderColor: 'var(--border)' }}>
          <div className="flex items-center gap-4">
            <img
              src={member.photoUrl}
              alt={member.name}
              className="h-14 w-14 object-cover object-top border"
              style={{ borderColor: 'var(--border)' }}
            />
            <div>
              <h3 className="font-display text-2xl font-normal">{member.name}</h3>
              <p className="text-xs" style={{ color: 'var(--muted)' }}>
                {member.title}
              </p>
              <div className="flex items-center gap-1.5 mt-1 text-xs font-medium tabular-nums">
                <Star size={13} fill="currentColor" style={{ color: 'var(--accent)' }} />
                <span>{member.ratingCount > 0 ? member.ratingAvg.toFixed(1) : 'Yeni'}</span>
                <span style={{ color: 'var(--muted)' }}>
                  · {member.ratingCount} doğrulanmış değerlendirme
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="cursor-pointer p-1.5"
            style={{ color: 'var(--muted)' }}
          >
            <X size={20} />
          </button>
        </div>

        <div
          className="flex items-center gap-2 text-xs px-3 py-2.5 border"
          style={{
            borderColor: 'var(--border)',
            backgroundColor: 'var(--surface)',
            color: 'var(--muted)',
          }}
        >
          <ShieldCheck size={15} className="shrink-0" style={{ color: 'var(--accent)' }} />
          <span>
            Yalnızca randevusu tamamlanan müşteriler, telefon doğrulaması ile puan verebilir.
          </span>
        </div>

        <div className="space-y-4">
          {member.recentReviews.length === 0 ? (
            <p className="text-sm py-4 text-center" style={{ color: 'var(--muted)' }}>
              Henüz değerlendirme yapılmamış.
            </p>
          ) : (
            member.recentReviews.map((rev) => (
              <div
                key={rev.id}
                className="border p-4 space-y-2"
                style={{
                  borderColor: 'var(--border)',
                  backgroundColor: 'var(--surface)',
                }}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">{rev.customerName}</span>
                  <span style={{ color: 'var(--muted)' }}>
                    {formatShortReviewDate(rev.createdAt)}
                  </span>
                </div>
                <div className="flex items-center gap-0.5" style={{ color: 'var(--accent)' }}>
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      size={12}
                      fill={i < rev.score ? 'currentColor' : 'none'}
                    />
                  ))}
                </div>
                {rev.comment && (
                  <p className="text-[13px] leading-relaxed" style={{ color: 'var(--muted)' }}>
                    {rev.comment}
                  </p>
                )}
              </div>
            ))
          )}
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={() => {
              onClose();
              onBookWithStaff(member.id);
            }}
            className="cursor-pointer px-5 py-2.5 text-xs font-medium"
            style={{
              backgroundColor: 'var(--ink)',
              color: 'var(--bg)',
            }}
          >
            {member.name} ile Randevu Al
          </button>
        </div>
      </div>
    </div>
  );
}
