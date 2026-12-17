import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  AppointmentRecord,
  AvailabilityResponse,
  BusinessConfig,
  CustomerSessionData,
  ServiceItem,
  StaffMember,
  TimeSlot,
} from '@shared/types';
import { api, ApiError } from '../lib/api';
import {
  buildGoogleCalendarUrl,
  formatDuration,
  formatPhoneInput,
  formatPrice,
  formatTurkishDate,
  getNextDays,
  isValidTurkishPhoneInput,
} from '../lib/format';
import { OtpInput } from './OtpInput';

interface BookingDrawerProps {
  open: boolean;
  config: BusinessConfig;
  services: ServiceItem[];
  staff: StaffMember[];
  todayDate: string;
  selectedServiceIds: number[];
  initialStaffId: number | 'any';
  customerSession: CustomerSessionData;
  onToggleService: (id: number) => void;
  onSetServices: (ids: number[]) => void;
  onClose: () => void;
  onBookingSuccess: (appt: AppointmentRecord) => void;
  onOpenPortal: () => void;
}

type Step = 1 | 2 | 3 | 4;

export function BookingDrawer({
  open,
  config,
  services,
  staff,
  todayDate,
  selectedServiceIds,
  initialStaffId,
  customerSession,
  onToggleService,
  onSetServices,
  onClose,
  onBookingSuccess,
  onOpenPortal,
}: BookingDrawerProps) {
  const [step, setStep] = useState<Step>(1);
  const [staffId, setStaffId] = useState<number | 'any'>(initialStaffId);
  const [selectedDate, setSelectedDate] = useState<string>(todayDate);
  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null);

  // Step 3 form state
  const [customerName, setCustomerName] = useState(customerSession.customerName || '');
  const [phoneInput, setPhoneInput] = useState('');
  const [notes, setNotes] = useState('');
  const [kvkkAccepted, setKvkkAccepted] = useState(false);

  // OTP state
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [otpExpiresLeft, setOtpExpiresLeft] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dailyLimitHit, setDailyLimitHit] = useState(false);

  // Step 4 receipt
  const [confirmedAppt, setConfirmedAppt] = useState<AppointmentRecord | null>(null);

  const days = useMemo(() => getNextDays(todayDate, 14), [todayDate]);

  const selectedServices = useMemo(
    () => services.filter((s) => selectedServiceIds.includes(s.id)),
    [services, selectedServiceIds]
  );

  const totalDurationMin = useMemo(
    () => selectedServices.reduce((acc, s) => acc + s.durationMin, 0),
    [selectedServices]
  );

  const totalPriceTry = useMemo(
    () => selectedServices.reduce((acc, s) => acc + s.priceTry, 0),
    [selectedServices]
  );

  // Sync initial state when drawer opens
  useEffect(() => {
    if (!open) return;
    setStaffId(initialStaffId);
    setSelectedDate(todayDate);
    setSelectedSlot(null);
    setOtpSent(false);
    setOtpCode('');
    setDemoCode(null);
    setErrorMsg(null);
    setDailyLimitHit(false);
    setConfirmedAppt(null);
    if (customerSession.customerName && !customerName) {
      setCustomerName(customerSession.customerName);
    }
    // Jump straight to step 2 if user already picked services on landing page
    setStep(selectedServiceIds.length > 0 ? 2 : 1);
  }, [open, initialStaffId, todayDate]);

  // Lock body scroll & Escape handler
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  // Fetch conflict-free slots when on Step 2
  useEffect(() => {
    if (!open || step !== 2 || selectedServiceIds.length === 0) return;
    let cancelled = false;
    setLoadingSlots(true);
    setSelectedSlot(null);
    api
      .getAvailability({
        date: selectedDate,
        serviceIds: selectedServiceIds,
        staffId,
      })
      .then((res) => {
        if (!cancelled) setAvailability(res);
      })
      .catch(() => {
        if (!cancelled) setAvailability({ date: selectedDate, totalDurationMin, slots: [] });
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, step, selectedDate, staffId, selectedServiceIds, totalDurationMin]);

  // OTP countdown timer
  useEffect(() => {
    if (!otpSent || otpExpiresLeft <= 0) return;
    const timer = window.setInterval(() => {
      setOtpExpiresLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpSent, otpExpiresLeft]);

  if (!open) return null;

  const groupedSlots = {
    morning: (availability?.slots || []).filter((s) => s.period === 'morning'),
    afternoon: (availability?.slots || []).filter((s) => s.period === 'afternoon'),
    evening: (availability?.slots || []).filter((s) => s.period === 'evening'),
  };

  const selectedStaffObj =
    staffId === 'any' ? null : staff.find((m) => m.id === staffId) || null;

  const handleApplyLastTemplate = () => {
    const tpl = customerSession.lastBookingTemplate;
    if (!tpl) return;
    const validIds = tpl.serviceIds.filter((id) => services.some((s) => s.id === id));
    if (validIds.length > 0) {
      onSetServices(validIds);
      if (staff.some((m) => m.id === tpl.staffId)) {
        setStaffId(tpl.staffId);
      }
      setStep(2);
    }
  };

  const handleRequestOtp = async () => {
    setErrorMsg(null);
    setDailyLimitHit(false);

    if (customerName.trim().length < 2) {
      setErrorMsg('Lütfen ad soyad bilginizi girin.');
      return;
    }
    if (!isValidTurkishPhoneInput(phoneInput)) {
      setErrorMsg('Geçerli bir cep telefonu numarası girin (05XX XXX XX XX).');
      return;
    }
    if (!kvkkAccepted) {
      setErrorMsg('Devam etmek için KVKK aydınlatma onayını işaretlemelisiniz.');
      return;
    }

    setSendingOtp(true);
    try {
      const res = await api.requestOtp({
        phone: phoneInput,
        purpose: 'booking',
        appointmentDate: selectedDate,
      });
      setOtpSent(true);
      setOtpCode('');
      setDemoCode(res.demoCode || null);
      setOtpExpiresLeft(res.expiresInSec);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DAILY_LIMIT_REACHED') {
        setDailyLimitHit(true);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Kod gönderilemedi.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlot) return;
    setErrorMsg(null);
    setDailyLimitHit(false);

    if (!/^\d{6}$/.test(otpCode)) {
      setErrorMsg('Lütfen 6 haneli doğrulama kodunu eksiksiz girin.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.createAppointment({
        phone: phoneInput,
        otpCode,
        customerName: customerName.trim(),
        serviceIds: selectedServiceIds,
        staffId,
        appointmentDate: selectedDate,
        startMin: selectedSlot.startMin,
        notes: notes.trim(),
        kvkkAccepted: true,
      });
      setConfirmedAppt(res.appointment);
      setStep(4);
      onBookingSuccess(res.appointment);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DAILY_LIMIT_REACHED') {
        setDailyLimitHit(true);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Randevu oluşturulamadı.');
    } finally {
      setSubmitting(false);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Randevu oluştur"
    >
      <div
        className="relative flex h-full w-full max-w-[540px] flex-col border-l animate-slide-right"
        style={{
          backgroundColor: 'var(--bg)',
          borderColor: 'var(--border)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div
          className="flex items-center justify-between border-b px-6 py-4 shrink-0"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-3">
            {step > 1 && step < 4 && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setDailyLimitHit(false);
                  if (step === 3 && otpSent) {
                    setOtpSent(false);
                    setOtpCode('');
                  } else {
                    setStep((step - 1) as Step);
                  }
                }}
                aria-label="Geri"
                className="cursor-pointer p-1.5 -ml-1.5 border"
                style={{ borderColor: 'var(--border)' }}
              >
                <ArrowLeft size={15} />
              </button>
            )}
            <div>
              <p className="text-[11px] uppercase tracking-[0.18em]" style={{ color: 'var(--muted)' }}>
                {step < 4 ? `Adım ${step} / 3` : 'Randevu Onayı'}
              </p>
              <h2 className="font-display text-xl font-normal leading-tight">
                {step === 1 && 'Hizmet Seçimi'}
                {step === 2 && `${config.terminology.staffSingular}, Tarih & Saat`}
                {step === 3 && 'Telefon Doğrulaması'}
                {step === 4 && 'Randevunuz Oluşturuldu'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="cursor-pointer p-2"
            style={{ color: 'var(--muted)' }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Minimal Progress Bar */}
        {step < 4 && (
          <div className="h-[2px] w-full shrink-0" style={{ backgroundColor: 'var(--border)' }}>
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${(step / 3) * 100}%`,
                backgroundColor: 'var(--accent)',
              }}
            />
          </div>
        )}

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          {/* STEP 1: SERVICES */}
          {step === 1 && (
            <div className="space-y-5">
              {customerSession.authenticated && customerSession.lastBookingTemplate && (
                <div
                  className="flex items-center justify-between gap-3 border p-3.5 text-xs"
                  style={{
                    borderColor: 'var(--accent)',
                    backgroundColor: 'var(--surface)',
                  }}
                >
                  <div className="flex items-center gap-2.5">
                    <RotateCcw size={15} style={{ color: 'var(--accent)' }} />
                    <span>Son randevunuzdaki hizmet ve uzmanı tek tıkla seçin.</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyLastTemplate}
                    className="cursor-pointer shrink-0 font-semibold underline underline-offset-4"
                    style={{ color: 'var(--accent)' }}
                  >
                    Tekrarla
                  </button>
                </div>
              )}

              <div className="divide-y border-y" style={{ borderColor: 'var(--border)' }}>
                {services.map((service) => {
                  const active = selectedServiceIds.includes(service.id);
                  return (
                    <button
                      key={service.id}
                      type="button"
                      onClick={() => onToggleService(service.id)}
                      className="cursor-pointer w-full flex items-center justify-between gap-4 py-4 px-2 text-left transition-colors"
                      style={{
                        backgroundColor: active
                          ? 'color-mix(in srgb, var(--accent) 7%, var(--surface))'
                          : 'transparent',
                      }}
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium">{service.name}</span>
                          <span
                            className="text-[11px] tabular-nums"
                            style={{ color: 'var(--muted)' }}
                          >
                            · {formatDuration(service.durationMin)}
                          </span>
                        </div>
                        <p className="text-xs line-clamp-1" style={{ color: 'var(--muted)' }}>
                          {service.description}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-sm font-semibold tabular-nums">
                          {formatPrice(service.priceTry, config.currencySymbol)}
                        </span>
                        <span
                          className="flex h-5 w-5 items-center justify-center border"
                          style={
                            active
                              ? {
                                  backgroundColor: 'var(--ink)',
                                  borderColor: 'var(--ink)',
                                  color: 'var(--bg)',
                                }
                              : {
                                  borderColor: 'var(--border)',
                                }
                          }
                        >
                          {active && <Check size={12} />}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 2: STAFF + DATE + SMART SLOTS */}
          {step === 2 && (
            <div className="space-y-7">
              {/* Staff picker */}
              <div className="space-y-3">
                <label className="text-xs font-semibold uppercase tracking-[0.14em] block" style={{ color: 'var(--muted)' }}>
                  {config.terminology.staffSingular} Seçimi
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setStaffId('any')}
                    className="cursor-pointer flex items-center gap-3 border p-3 text-left transition-colors"
                    style={{
                      borderColor: staffId === 'any' ? 'var(--ink)' : 'var(--border)',
                      backgroundColor: staffId === 'any' ? 'var(--surface)' : 'transparent',
                    }}
                  >
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center border"
                      style={{
                        borderColor: 'var(--border)',
                        backgroundColor: 'var(--bg)',
                      }}
                    >
                      <Sparkles size={16} style={{ color: 'var(--accent)' }} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">Fark Etmez</p>
                      <p className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                        En erken müsait
                      </p>
                    </div>
                  </button>

                  {staff.map((member) => {
                    const active = staffId === member.id;
                    return (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => setStaffId(member.id)}
                        className="cursor-pointer flex items-center gap-3 border p-3 text-left transition-colors"
                        style={{
                          borderColor: active ? 'var(--ink)' : 'var(--border)',
                          backgroundColor: active ? 'var(--surface)' : 'transparent',
                        }}
                      >
                        <img
                          src={member.photoUrl}
                          alt={member.name}
                          className="h-10 w-10 shrink-0 object-cover object-top border"
                          style={{ borderColor: 'var(--border)' }}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{member.name}</p>
                          <p className="text-[11px] flex items-center gap-1 tabular-nums" style={{ color: 'var(--muted)' }}>
                            <Star size={10} fill="currentColor" style={{ color: 'var(--accent)' }} />
                            <span>
                              {member.ratingCount > 0 ? member.ratingAvg.toFixed(1) : 'Yeni'}
                            </span>
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Horizontal Date Strip */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: 'var(--muted)' }}>
                    Tarih Seçimi
                  </label>
                  <span className="text-xs" style={{ color: 'var(--muted)' }}>
                    {formatTurkishDate(selectedDate)}
                  </span>
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                  {days.map((d) => {
                    const active = d.dateStr === selectedDate;
                    return (
                      <button
                        key={d.dateStr}
                        type="button"
                        onClick={() => setSelectedDate(d.dateStr)}
                        className="cursor-pointer shrink-0 w-[64px] border py-2.5 text-center transition-colors"
                        style={
                          active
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
                        <span className="block text-[10px] uppercase tracking-wider opacity-75">
                          {d.isToday ? 'Bugün' : d.dayShort}
                        </span>
                        <span className="block text-base font-semibold tabular-nums mt-0.5">
                          {d.dayNum}
                        </span>
                        <span className="block text-[10px] opacity-75">{d.monthShort}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Smart Conflict-Free Time Slots */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: 'var(--muted)' }}>
                    Müsait Saatler
                  </label>
                  <span className="text-xs tabular-nums flex items-center gap-1" style={{ color: 'var(--muted)' }}>
                    <Clock size={12} />
                    <span>Toplam {formatDuration(totalDurationMin)}</span>
                  </span>
                </div>

                {loadingSlots ? (
                  <div className="grid grid-cols-4 gap-2">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div
                        key={i}
                        className="h-10 animate-pulse border"
                        style={{
                          borderColor: 'var(--border)',
                          backgroundColor: 'var(--surface)',
                        }}
                      />
                    ))}
                  </div>
                ) : !availability || availability.slots.length === 0 ? (
                  <div
                    className="border p-5 text-center space-y-2"
                    style={{
                      borderColor: 'var(--border)',
                      backgroundColor: 'var(--surface)',
                    }}
                  >
                    <p className="text-sm font-medium">Bu tarih için uygun saat kalmadı.</p>
                    <p className="text-xs" style={{ color: 'var(--muted)' }}>
                      Lütfen başka bir gün veya "Fark Etmez" uzman seçeneğini deneyin.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {(
                      [
                        ['Sabah', groupedSlots.morning],
                        ['Öğle', groupedSlots.afternoon],
                        ['Akşam', groupedSlots.evening],
                      ] as const
                    ).map(([label, list]) =>
                      list.length > 0 ? (
                        <div key={label} className="space-y-2">
                          <p className="text-[11px] font-medium" style={{ color: 'var(--muted)' }}>
                            {label}
                          </p>
                          <div className="grid grid-cols-4 gap-2">
                            {list.map((slot) => {
                              const active = selectedSlot?.startMin === slot.startMin;
                              return (
                                <button
                                  key={slot.startMin}
                                  type="button"
                                  onClick={() => setSelectedSlot(slot)}
                                  className="cursor-pointer border py-2.5 text-xs font-semibold tabular-nums transition-colors"
                                  style={
                                    active
                                      ? {
                                          backgroundColor: 'var(--accent)',
                                          borderColor: 'var(--accent)',
                                          color: 'var(--accent-text)',
                                        }
                                      : {
                                          backgroundColor: 'var(--surface)',
                                          borderColor: 'var(--border)',
                                          color: 'var(--ink)',
                                        }
                                  }
                                >
                                  {slot.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : null
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 3: PHONE VERIFICATION & SUMMARY */}
          {step === 3 && selectedSlot && (
            <form id="booking-confirm-form" onSubmit={handleConfirmBooking} className="space-y-6">
              {/* Compact Booking Summary */}
              <div
                className="border p-4 space-y-3 text-xs"
                style={{
                  borderColor: 'var(--border)',
                  backgroundColor: 'var(--surface)',
                }}
              >
                <div className="flex items-center justify-between font-medium">
                  <span>{formatTurkishDate(selectedDate)}</span>
                  <span className="tabular-nums font-semibold" style={{ color: 'var(--accent)' }}>
                    {selectedSlot.label} ({formatDuration(totalDurationMin)})
                  </span>
                </div>
                <div className="flex items-center justify-between" style={{ color: 'var(--muted)' }}>
                  <span>{config.terminology.staffSingular}</span>
                  <span style={{ color: 'var(--ink)' }}>
                    {selectedStaffObj ? selectedStaffObj.name : 'En Erken Müsait Uzman'}
                  </span>
                </div>
                <div className="border-t pt-2.5 space-y-1.5" style={{ borderColor: 'var(--border)' }}>
                  {selectedServices.map((s) => (
                    <div key={s.id} className="flex justify-between">
                      <span>{s.name}</span>
                      <span className="tabular-nums">
                        {formatPrice(s.priceTry, config.currencySymbol)}
                      </span>
                    </div>
                  ))}
                  <div className="flex justify-between pt-1.5 border-t font-semibold text-sm" style={{ borderColor: 'var(--border)' }}>
                    <span>Ödenecek Toplam</span>
                    <span className="tabular-nums">
                      {formatPrice(totalPriceTry, config.currencySymbol)}
                    </span>
                  </div>
                </div>
              </div>

              {errorMsg && (
                <div
                  className="border p-3.5 text-xs space-y-2"
                  style={{
                    borderColor: '#B91C1C',
                    backgroundColor: '#FEF2F2',
                    color: '#991B1B',
                  }}
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle size={15} className="shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                  {dailyLimitHit && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenPortal();
                      }}
                      className="cursor-pointer underline font-semibold ml-6"
                    >
                      Mevcut randevumu görüntüle / değiştir →
                    </button>
                  )}
                </div>
              )}

              {!otpSent ? (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="bk-name" className="block text-xs font-medium">
                      Ad Soyad
                    </label>
                    <input
                      id="bk-name"
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Örn. Ahmet Yılmaz"
                      className="w-full border px-3.5 py-2.5 text-sm"
                      style={{
                        borderColor: 'var(--border)',
                        backgroundColor: 'var(--surface)',
                      }}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="bk-phone" className="block text-xs font-medium">
                      Cep Telefonu (SMS Doğrulama İçin)
                    </label>
                    <input
                      id="bk-phone"
                      type="tel"
                      required
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(formatPhoneInput(e.target.value))}
                      placeholder="05XX XXX XX XX"
                      className="w-full border px-3.5 py-2.5 text-sm tabular-nums"
                      style={{
                        borderColor: 'var(--border)',
                        backgroundColor: 'var(--surface)',
                      }}
                    />
                    <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
                      Aynı gün içinde telefon numarası başına yalnızca 1 randevu alınabilir.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="bk-notes" className="block text-xs font-medium">
                      Not (İsteğe bağlı)
                    </label>
                    <textarea
                      id="bk-notes"
                      rows={2}
                      maxLength={300}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Özel bir tercihiniz varsa kısaca yazabilirsiniz..."
                      className="w-full border px-3.5 py-2 text-sm resize-none"
                      style={{
                        borderColor: 'var(--border)',
                        backgroundColor: 'var(--surface)',
                      }}
                    />
                  </div>

                  <label className="flex items-start gap-2.5 text-xs cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={kvkkAccepted}
                      onChange={(e) => setKvkkAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-current"
                    />
                    <span className="leading-relaxed" style={{ color: 'var(--muted)' }}>
                      {config.kvkkSummary}
                    </span>
                  </label>
                </div>
              ) : (
                <div className="space-y-5 animate-fade-in">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium">6 Haneli SMS Doğrulama Kodu</p>
                      <span className="text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
                        {otpExpiresLeft > 0 ? formatTimer(otpExpiresLeft) : 'Süre doldu'}
                      </span>
                    </div>
                    <p className="text-xs" style={{ color: 'var(--muted)' }}>
                      <strong style={{ color: 'var(--ink)' }}>{phoneInput}</strong> numarasına
                      gönderilen tek kullanımlık kodu girin.
                    </p>
                  </div>

                  {demoCode && (
                    <div
                      className="flex items-center justify-between gap-3 border px-3.5 py-2.5 text-xs"
                      style={{
                        borderColor: 'var(--accent)',
                        backgroundColor: 'var(--surface)',
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <ShieldCheck size={15} style={{ color: 'var(--accent)' }} />
                        <span>
                          Test Modu SMS Kodu:{' '}
                          <strong className="tabular-nums tracking-widest">{demoCode}</strong>
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setOtpCode(demoCode)}
                        className="cursor-pointer font-semibold underline underline-offset-4"
                        style={{ color: 'var(--accent)' }}
                      >
                        Otomatik Doldur
                      </button>
                    </div>
                  )}

                  <OtpInput value={otpCode} onChange={setOtpCode} disabled={submitting} />

                  <div className="flex items-center justify-between text-xs pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setOtpSent(false);
                        setOtpCode('');
                        setErrorMsg(null);
                      }}
                      className="cursor-pointer underline underline-offset-4"
                      style={{ color: 'var(--muted)' }}
                    >
                      Numarayı değiştir
                    </button>
                    <button
                      type="button"
                      disabled={sendingOtp}
                      onClick={handleRequestOtp}
                      className="cursor-pointer underline underline-offset-4 font-medium"
                      style={{ color: 'var(--ink)' }}
                    >
                      {sendingOtp ? 'Gönderiliyor...' : 'Yeni kod gönder'}
                    </button>
                  </div>
                </div>
              )}
            </form>
          )}

          {/* STEP 4: RECEIPT & CALENDAR */}
          {step === 4 && confirmedAppt && (
            <div className="space-y-6 animate-fade-in">
              <div className="flex items-start gap-3">
                <CheckCircle2 size={24} className="shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
                <div>
                  <h3 className="font-display text-2xl font-normal">
                    Sizi bekliyoruz, {confirmedAppt.customerName}.
                  </h3>
                  <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
                    Randevunuz telefon doğrulamasıyla güvenle onaylandı.
                  </p>
                </div>
              </div>

              <div
                className="border p-5 space-y-4 text-xs"
                style={{
                  borderColor: 'var(--border)',
                  backgroundColor: 'var(--surface)',
                }}
              >
                <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border)' }}>
                  <span style={{ color: 'var(--muted)' }}>Randevu Kodu</span>
                  <span className="font-mono text-sm font-semibold tracking-wider">
                    {confirmedAppt.referenceCode}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p style={{ color: 'var(--muted)' }}>Tarih</p>
                    <p className="font-medium mt-0.5">
                      {formatTurkishDate(confirmedAppt.appointmentDate)}
                    </p>
                  </div>
                  <div>
                    <p style={{ color: 'var(--muted)' }}>Saat</p>
                    <p className="font-medium mt-0.5 tabular-nums">
                      {confirmedAppt.startLabel} – {confirmedAppt.endLabel}
                    </p>
                  </div>
                  <div>
                    <p style={{ color: 'var(--muted)' }}>{config.terminology.staffSingular}</p>
                    <p className="font-medium mt-0.5">{confirmedAppt.staffName}</p>
                  </div>
                  <div>
                    <p style={{ color: 'var(--muted)' }}>Telefon</p>
                    <p className="font-medium mt-0.5 tabular-nums">{confirmedAppt.phoneMasked}</p>
                  </div>
                </div>

                <div className="border-t pt-3 space-y-1.5" style={{ borderColor: 'var(--border)' }}>
                  {confirmedAppt.services.map((s) => (
                    <div key={s.id} className="flex justify-between">
                      <span>{s.name}</span>
                      <span className="tabular-nums">
                        {formatPrice(s.priceTry, config.currencySymbol)}
                      </span>
                    </div>
                  ))}
                  <div className="flex justify-between pt-2 border-t text-sm font-semibold" style={{ borderColor: 'var(--border)' }}>
                    <span>Toplam</span>
                    <span className="tabular-nums">
                      {formatPrice(confirmedAppt.totalPriceTry, config.currencySymbol)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <a
                  href={`/api/appointments/${confirmedAppt.id}/ics`}
                  className="flex items-center justify-center gap-2 border px-4 py-3 text-xs font-medium transition-opacity hover:opacity-80"
                  style={{
                    borderColor: 'var(--ink)',
                    color: 'var(--ink)',
                  }}
                >
                  <Calendar size={14} />
                  <span>Takvime Ekle (.ics)</span>
                </a>
                <a
                  href={buildGoogleCalendarUrl(confirmedAppt, config)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 border px-4 py-3 text-xs font-medium transition-opacity hover:opacity-80"
                  style={{
                    borderColor: 'var(--border)',
                    backgroundColor: 'var(--surface)',
                    color: 'var(--ink)',
                  }}
                >
                  <ExternalLink size={14} />
                  <span>Google Takvim</span>
                </a>
              </div>

              <p className="text-[11px] leading-relaxed" style={{ color: 'var(--muted)' }}>
                Randevunuza {config.cancellationCutoffHours} saat kalana kadar "Randevularım"
                bölümünden saati değiştirebilir veya ücretsiz iptal edebilirsiniz.
              </p>
            </div>
          )}
        </div>

        {/* Sticky Drawer Footer */}
        <div
          className="border-t px-6 py-4 shrink-0"
          style={{
            borderColor: 'var(--border)',
            backgroundColor: 'var(--surface)',
          }}
        >
          {step === 1 && (
            <div className="flex items-center justify-between gap-4">
              <div className="text-xs">
                <p className="font-semibold text-sm tabular-nums">
                  {selectedServices.length > 0
                    ? `${formatPrice(totalPriceTry, config.currencySymbol)} · ${formatDuration(totalDurationMin)}`
                    : 'Hizmet seçilmedi'}
                </p>
                <p style={{ color: 'var(--muted)' }}>{selectedServices.length} hizmet seçildi</p>
              </div>
              <button
                type="button"
                disabled={selectedServices.length === 0}
                onClick={() => setStep(2)}
                className="cursor-pointer px-5 py-3 text-xs font-medium transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: 'var(--ink)',
                  color: 'var(--bg)',
                }}
              >
                Saat Seçimine Geç →
              </button>
            </div>
          )}

          {step === 2 && (
            <div className="flex items-center justify-between gap-4">
              <div className="text-xs">
                <p className="font-semibold text-sm tabular-nums">
                  {selectedSlot
                    ? `${selectedSlot.label} · ${formatPrice(totalPriceTry, config.currencySymbol)}`
                    : 'Bir saat seçin'}
                </p>
                <p style={{ color: 'var(--muted)' }}>{formatDuration(totalDurationMin)}</p>
              </div>
              <button
                type="button"
                disabled={!selectedSlot}
                onClick={() => {
                  setErrorMsg(null);
                  setStep(3);
                }}
                className="cursor-pointer px-5 py-3 text-xs font-medium transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-text)',
                }}
              >
                Doğrulamaya Geç →
              </button>
            </div>
          )}

          {step === 3 && !otpSent && (
            <button
              type="button"
              disabled={sendingOtp}
              onClick={handleRequestOtp}
              className="cursor-pointer w-full py-3.5 text-xs font-semibold tracking-wide transition-opacity disabled:opacity-50"
              style={{
                backgroundColor: 'var(--ink)',
                color: 'var(--bg)',
              }}
            >
              {sendingOtp ? 'Doğrulama Kodu Gönderiliyor...' : 'SMS Doğrulama Kodu Gönder'}
            </button>
          )}

          {step === 3 && otpSent && (
            <button
              type="submit"
              form="booking-confirm-form"
              disabled={submitting || otpCode.length !== 6}
              className="cursor-pointer w-full py-3.5 text-xs font-semibold tracking-wide transition-opacity disabled:opacity-40"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-text)',
              }}
            >
              {submitting ? 'Randevu Onaylanıyor...' : 'Kodu Doğrula ve Randevuyu Onayla'}
            </button>
          )}

          {step === 4 && (
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPortal();
                }}
                className="cursor-pointer text-xs font-medium underline underline-offset-4"
              >
                Randevularımı Yönet
              </button>
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer px-6 py-2.5 text-xs font-medium"
                style={{
                  backgroundColor: 'var(--ink)',
                  color: 'var(--bg)',
                }}
              >
                Tamam
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
