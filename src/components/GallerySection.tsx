import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { BusinessConfig, GalleryPhoto } from '@shared/types';

interface GallerySectionProps {
  config: BusinessConfig;
  photos: GalleryPhoto[];
}

export function GallerySection({ config, photos }: GallerySectionProps) {
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      if (e.key === 'ArrowRight') {
        setLightboxIdx((prev) => (prev === null ? null : (prev + 1) % photos.length));
      }
      if (e.key === 'ArrowLeft') {
        setLightboxIdx((prev) =>
          prev === null ? null : (prev - 1 + photos.length) % photos.length
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, photos.length]);

  if (photos.length === 0) return null;

  return (
    <section id="galeri" className="border-b" style={{ borderColor: 'var(--border)' }}>
      <div className="mx-auto max-w-6xl px-5 sm:px-8 py-16 md:py-24">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
          <div className="space-y-2.5 max-w-xl">
            <p
              className="text-[11px] font-semibold uppercase tracking-[0.2em]"
              style={{ color: 'var(--muted)' }}
            >
              {config.terminology.studioLabel} Galerisi
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-normal tracking-tight">
              Mekanımızdan ve çalışmalarımızdan kareler.
            </h2>
          </div>
          <p className="text-xs" style={{ color: 'var(--muted)' }}>
            Büyütmek için herhangi bir fotoğrafa tıklayın ({photos.length} görsel)
          </p>
        </div>

        <div
          className={`grid grid-cols-1 gap-5 ${
            photos.length === 1
              ? 'max-w-3xl'
              : photos.length === 2 || photos.length === 4
                ? 'sm:grid-cols-2'
                : 'sm:grid-cols-2 lg:grid-cols-3'
          }`}
        >
          {photos.map((photo, idx) => (
            <button
              key={photo.id}
              type="button"
              onClick={() => setLightboxIdx(idx)}
              className="group cursor-pointer flex flex-col text-left border overflow-hidden transition-colors"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--surface)',
              }}
            >
              <div className="overflow-hidden w-full aspect-[4/3]">
                <img
                  src={photo.url}
                  alt={photo.caption || config.businessName}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                />
              </div>
              <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                <span className="truncate">{photo.caption || config.businessName}</span>
                <span
                  className="shrink-0 uppercase tracking-wider text-[10px]"
                  style={{ color: 'var(--muted)' }}
                >
                  {photo.category}
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Editorial Lightbox */}
      {lightboxIdx !== null && photos[lightboxIdx] && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 sm:p-8 animate-fade-in"
          onClick={() => setLightboxIdx(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Fotoğraf önizleme"
        >
          <div
            className="relative max-w-4xl w-full space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-white/80 text-xs">
              <span>
                {lightboxIdx + 1} / {photos.length} · {photos[lightboxIdx].category}
              </span>
              <button
                type="button"
                onClick={() => setLightboxIdx(null)}
                aria-label="Kapat"
                className="cursor-pointer p-2 text-white hover:opacity-75"
              >
                <X size={20} />
              </button>
            </div>

            <div className="relative bg-black">
              <img
                src={photos[lightboxIdx].url}
                alt={photos[lightboxIdx].caption}
                className="max-h-[75vh] w-full object-contain mx-auto"
              />
              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Önceki fotoğraf"
                    onClick={() =>
                      setLightboxIdx((lightboxIdx - 1 + photos.length) % photos.length)
                    }
                    className="cursor-pointer absolute left-3 top-1/2 -translate-y-1/2 bg-black/60 p-2.5 text-white hover:bg-black/80"
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <button
                    type="button"
                    aria-label="Sonraki fotoğraf"
                    onClick={() => setLightboxIdx((lightboxIdx + 1) % photos.length)}
                    className="cursor-pointer absolute right-3 top-1/2 -translate-y-1/2 bg-black/60 p-2.5 text-white hover:bg-black/80"
                  >
                    <ChevronRight size={20} />
                  </button>
                </>
              )}
            </div>

            {photos[lightboxIdx].caption && (
              <p className="text-center text-sm text-white/90">
                {photos[lightboxIdx].caption}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
