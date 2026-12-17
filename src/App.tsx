import { ArrowRight, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CustomerSessionData, StaffMember, StorefrontData } from '@shared/types';
import { AdminPage } from './components/AdminPage';
import { BookingDrawer } from './components/BookingDrawer';
import { CustomerPortalModal } from './components/CustomerPortalModal';
import { Footer } from './components/Footer';
import { GallerySection } from './components/GallerySection';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { ServicesSection } from './components/ServicesSection';
import { StaffReviewsModal } from './components/StaffReviewsModal';
import { StaffSection } from './components/StaffSection';
import { api } from './lib/api';
import { applyThemeToDocument, formatDuration, formatPrice } from './lib/format';

export function App() {
  const [route, setRoute] = useState<'store' | 'admin'>(() =>
    window.location.pathname.startsWith('/admin') ? 'admin' : 'store'
  );
  const [storefront, setStorefront] = useState<StorefrontData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [customerSession, setCustomerSession] = useState<CustomerSessionData>({
    authenticated: false,
    appointments: [],
  });

  // Booking & modal UI state
  const [selectedServiceIds, setSelectedServiceIds] = useState<number[]>([]);
  const [bookingStaffId, setBookingStaffId] = useState<number | 'any'>('any');
  const [bookingOpen, setBookingOpen] = useState(false);
  const [portalOpen, setPortalOpen] = useState(false);
  const [reviewsMember, setReviewsMember] = useState<StaffMember | null>(null);

  const loadStorefront = useCallback(async () => {
    try {
      const data = await api.getStorefront();
      setStorefront(data);
      applyThemeToDocument(data.config);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Veriler yüklenemedi.');
    }
  }, []);

  const loadCustomerSession = useCallback(async () => {
    try {
      const sess = await api.getCustomerMe();
      setCustomerSession(sess);
    } catch {
      setCustomerSession({ authenticated: false, appointments: [] });
    }
  }, []);

  useEffect(() => {
    loadStorefront();
    loadCustomerSession();
  }, [loadStorefront, loadCustomerSession]);

  useEffect(() => {
    const onPop = () => {
      setRoute(window.location.pathname.startsWith('/admin') ? 'admin' : 'store');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigateTo = (target: 'store' | 'admin') => {
    const targetPath = target === 'admin' ? '/admin' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setRoute(target);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const toggleService = (id: number) => {
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectedSummary = useMemo(() => {
    if (!storefront) return { count: 0, duration: 0, price: 0 };
    const picked = storefront.services.filter((s) => selectedServiceIds.includes(s.id));
    return {
      count: picked.length,
      duration: picked.reduce((acc, s) => acc + s.durationMin, 0),
      price: picked.reduce((acc, s) => acc + s.priceTry, 0),
    };
  }, [storefront, selectedServiceIds]);

  const activeAppointmentCount = useMemo(
    () => customerSession.appointments.filter((a) => a.status === 'confirmed').length,
    [customerSession.appointments]
  );

  const avgStudioRating = useMemo(() => {
    if (!storefront) return 0;
    const rated = storefront.staff.filter((s) => s.ratingCount > 0);
    if (rated.length === 0) return 0;
    const totalScore = rated.reduce((sum, s) => sum + s.ratingAvg * s.ratingCount, 0);
    const totalCount = rated.reduce((sum, s) => sum + s.ratingCount, 0);
    return totalCount > 0 ? totalScore / totalCount : 0;
  }, [storefront]);

  if (route === 'admin') {
    return (
      <AdminPage
        onBackToStore={() => navigateTo('store')}
        onStorefrontChanged={loadStorefront}
      />
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 text-center">
        <div className="space-y-3 max-w-sm">
          <p className="font-display text-2xl">Bağlantı kurulamadı</p>
          <p className="text-xs" style={{ color: 'var(--muted)' }}>
            {loadError}
          </p>
          <button
            type="button"
            onClick={loadStorefront}
            className="cursor-pointer px-4 py-2 text-xs font-medium"
            style={{ backgroundColor: 'var(--ink)', color: 'var(--bg)' }}
          >
            Tekrar Dene
          </button>
        </div>
      </div>
    );
  }

  if (!storefront) {
    return (
      <div className="min-h-screen flex items-center justify-center text-xs tracking-widest uppercase" style={{ color: 'var(--muted)' }}>
        Yükleniyor
      </div>
    );
  }

  const heroPhoto = storefront.gallery.find((g) => g.isHero) || storefront.gallery[0];

  return (
    <div className="min-h-screen flex flex-col">
      <Header
        config={storefront.config}
        activeAppointmentCount={activeAppointmentCount}
        onOpenBooking={() => {
          setBookingStaffId('any');
          setBookingOpen(true);
        }}
        onOpenPortal={() => setPortalOpen(true)}
      />

      <main className="flex-1">
        <Hero
          config={storefront.config}
          heroPhoto={heroPhoto}
          staffCount={storefront.staff.length}
          avgRating={avgStudioRating}
          onOpenBooking={() => {
            setBookingStaffId('any');
            setBookingOpen(true);
          }}
          onOpenPortal={() => setPortalOpen(true)}
        />

        <ServicesSection
          config={storefront.config}
          services={storefront.services}
          selectedServiceIds={selectedServiceIds}
          onToggleService={toggleService}
          onStartBooking={() => {
            setBookingStaffId('any');
            setBookingOpen(true);
          }}
        />

        <StaffSection
          config={storefront.config}
          staff={storefront.staff}
          onBookWithStaff={(id) => {
            setBookingStaffId(id);
            setBookingOpen(true);
          }}
          onViewReviews={(member) => setReviewsMember(member)}
        />

        <GallerySection config={storefront.config} photos={storefront.gallery} />
      </main>

      <Footer
        config={storefront.config}
        onOpenBooking={() => {
          setBookingStaffId('any');
          setBookingOpen(true);
        }}
        onOpenPortal={() => setPortalOpen(true)}
        onNavigateAdmin={() => navigateTo('admin')}
      />

      {/* Calm Sticky Service Selection Bar */}
      {selectedSummary.count > 0 && !bookingOpen && (
        <div
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-2xl border px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4 animate-fade-in"
          style={{
            backgroundColor: 'var(--ink)',
            borderColor: 'var(--ink)',
            color: 'var(--bg)',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedServiceIds([])}
              aria-label="Seçimi temizle"
              className="cursor-pointer p-1 opacity-70 hover:opacity-100"
            >
              <X size={16} />
            </button>
            <div className="text-xs sm:text-sm truncate">
              <span className="font-semibold tabular-nums">
                {formatPrice(selectedSummary.price, storefront.config.currencySymbol)}
              </span>
              <span className="opacity-75">
                {' '}
                · {selectedSummary.count} hizmet · {formatDuration(selectedSummary.duration)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setBookingOpen(true)}
            className="cursor-pointer shrink-0 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-text)',
            }}
          >
            <span>Tarih & Saat Seç</span>
            <ArrowRight size={14} />
          </button>
        </div>
      )}

      {/* Booking Slide-Over Drawer */}
      <BookingDrawer
        open={bookingOpen}
        config={storefront.config}
        services={storefront.services}
        staff={storefront.staff}
        todayDate={storefront.todayDate}
        selectedServiceIds={selectedServiceIds}
        initialStaffId={bookingStaffId}
        customerSession={customerSession}
        onToggleService={toggleService}
        onSetServices={setSelectedServiceIds}
        onClose={() => setBookingOpen(false)}
        onBookingSuccess={() => {
          setSelectedServiceIds([]);
          loadCustomerSession();
        }}
        onOpenPortal={() => setPortalOpen(true)}
      />

      {/* Customer Self-Service Portal */}
      <CustomerPortalModal
        open={portalOpen}
        config={storefront.config}
        todayDate={storefront.todayDate}
        session={customerSession}
        onClose={() => setPortalOpen(false)}
        onSessionUpdated={loadCustomerSession}
        onStorefrontRefresh={loadStorefront}
        onRebook={(staffId, serviceIds) => {
          const validIds = serviceIds.filter((id) =>
            storefront.services.some((s) => s.id === id)
          );
          setSelectedServiceIds(validIds);
          setBookingStaffId(staffId);
          setBookingOpen(true);
        }}
      />

      {/* Verified Staff Reviews Modal */}
      <StaffReviewsModal
        member={reviewsMember}
        onClose={() => setReviewsMember(null)}
        onBookWithStaff={(id) => {
          setBookingStaffId(id);
          setBookingOpen(true);
        }}
      />
    </div>
  );
}
export default App;
