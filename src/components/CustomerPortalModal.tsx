import {
  AlertCircle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  LogOut,
  RotateCcw,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  AppointmentRecord,
  AvailabilityResponse,
  BusinessConfig,
  CustomerSessionData,
  TimeSlot,
} from '@shared/types';
import { api } from '../lib/api';
import {
  buildGoogleCalendarUrl,
  formatDuration,
  formatPhoneInput,
  formatPrice,
  formatTurkishDate,
  getNextDays,
  isValidTurkishPhoneInput,
  statusLabelTr,
} from '../lib/format';
import { OtpInput } from './OtpInput';

interface CustomerPortalModalProps {
  open: boolean;
  config: BusinessConfig;
  todayDate: string;
  session: CustomerSessionData;
  onClose: () => void;
  onSessionUpdated: () => Promise<void>;
  onStorefrontRefresh: () => Promise<void>;
  onRebook: (staffId: number, serviceIds: number[]) => void;
}

export function CustomerPortalModal({
  open,
  config,
  todayDate,
  session,
  onClose,
  onSessionUpdated,
  onStorefrontRefresh,
  onRebook,
}: CustomerPortalModalProps) {
  // Login state
  const [phone, setPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Cancel confirmation state
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);

  // Reschedule state
  const [rescheduleAppt, setRescheduleAppt] = useState<AppointmentRecord | null>(null);
  const [newDate, setNewDate] = useState(todayDate);
  const [rescheduleAvail, setRescheduleAvail] = useState<AvailabilityResponse | null>(null);
  const [loadingRescheduleSlots, setLoadingRescheduleSlots] = useState(false);
  const [newSlot, setNewSlot] = useState<TimeSlot | null>(null);

  // Rating state
  const [ratingApptId, setRatingApptId] = useState<number | null>(null);
  const [ratingScore, setRatingScore] = useState<number>(5);
  const [ratingComment, setRatingComment] = useState('');

  const days = useMemo(() => getNextDays(todayDate, 14), [todayDate]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setNotice(null);
    setConfirmCancelId(null);
    setRescheduleAppt(null);
    setRatingApptId(null);
  }, [open]);

  useEffect(() => {
    if (!rescheduleAppt) return;
    let cancelled = false;
    setLoadingRescheduleSlots(true);
    setNewSlot(null);
    api
      .getAvailability({
        date: newDate,
        serviceIds: rescheduleAppt.services.map((s) => s.id),
        staffId: rescheduleAppt.staffId,
        excludeAppointmentId: rescheduleAppt.id,
      })
      .then((res) => {
        if (!cancelled) setRescheduleAvail(res);
      })
      .catch(() => {
        if (!cancelled) setRescheduleAvail(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingRescheduleSlots(false);
      });
    return () => {
      cancelled = true;
    };
  }, [rescheduleAppt, newDate]);

  if (!open) return null;

  const handleRequestLoginOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isValidTurkishPhoneInput(phone)) {
      setError('Geçerli bir cep telefonu numarası girin (05XX XXX XX XX).');
      return;
    }
    setBusy(true);
    try {
      const res = await api.requestOtp({ phone, purpose: 'login' });
      setOtpSent(true);
      setOtpCode('');
      setDemoCode(res.demoCode || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Doğrulama kodu gönderilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoginVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(otpCode)) {
      setError('6 haneli doğrulama kodunu girin.');
      return;
    }
    setBusy(true);
    try {
      await api.customerLogin({ phone, otpCode });
      setOtpSent(false);
      setOtpCode('');
      setDemoCode(null);
      await onSessionUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Giriş başarısız.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    await api.customerLogout();
    await onSessionUpdated();
  };

  const handleCancel = async (id: number) => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await api.cancelAppointment(id);
      setConfirmCancelId(null);
      setNotice('Randevunuz iptal edildi.');
      await onSessionUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Randevu iptal edilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReschedule = async () => {
    if (!rescheduleAppt || !newSlot) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await api.rescheduleAppointment(rescheduleAppt.id, {
        appointmentDate: newDate,
        startMin: newSlot.startMin,
        staffId: rescheduleAppt.staffId,
      });
      setRescheduleAppt(null);
      setNewSlot(null);
      setNotice('Randevu saatiniz güncellendi.');
      await onSessionUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saat güncellenemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitRating = async (e: React.FormEvent, apptId: number) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await api.rateAppointment(apptId, {
        score: ratingScore,
        comment: ratingComment.trim(),
      });
      setRatingApptId(null);
      setRatingComment('');
      setRatingScore(5);
      setNotice('Doğrulanmış değerlendirmeniz kaydedildi. Teşekkür ederiz.');
      await Promise.all([onSessionUpdated(), onStorefrontRefresh()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Puan kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const activeAppointments = session.appointments.filter((a) => a.status === 'confirmed');
  const pastAppointments = session.appointments.filter((a) => a.status !== 'confirmed');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Randevularım"
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col border"
        style={{
          backgroundColor: 'var(--bg)',
          borderColor: 'var(--border)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between border-b px-6 py-4 shrink-0"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em]" style={{ color: 'var(--muted)' }}>
              Müşteri Portalı
            </p>
            <h2 className="font-display text-2xl font-normal">Randevularım</h2>
          </div>

          <div className="flex items-center gap-3">
            {session.authenticated && (
              <button
                type="button"
                onClick={handleLogout}
                className="cursor-pointer inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium"
                style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
              >
                <LogOut size={13} />
                <span>Çıkış</span>
              </button>
            )}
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
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          {error && (
            <div
              className="flex items-start gap-2 border p-3.5 text-xs"
              style={{
                borderColor: '#B91C1C',
                backgroundColor: '#FEF2F2',
                color: '#991B1B',
              }}
            >
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div
              className="flex items-start gap-2 border p-3.5 text-xs"
              style={{
                borderColor: 'var(--accent)',
                backgroundColor: 'var(--surface)',
                color: 'var(--ink)',
              }}
            >
              <CheckCircle2 size={15} className="shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
              <span>{notice}</span>
            </div>
          )}

          {!session.authenticated ? (
            <div className="max-w-md mx-auto py-4 space-y-5">
              <p className="text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
                Randevularınızı görüntülemek, saat değiştirmek, iptal etmek veya tamamlanan
                ziyaretinizi puanlamak için telefon numaranızla doğrulama yapın.
              </p>

              {!otpSent ? (
                <form onSubmit={handleRequestLoginOtp} className="space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="portal-phone" className="block text-xs font-medium">
                      Cep Telefonu
                    </label>
                    <input
                      id="portal-phone"
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(formatPhoneInput(e.target.value))}
                      placeholder="05XX XXX XX XX"
                      className="w-full border px-3.5 py-2.5 text-sm tabular-nums"
                      style={{
                        borderColor: 'var(--border)',
                        backgroundColor: 'var(--surface)',
                      }}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="cursor-pointer w-full py-3 text-xs font-semibold tracking-wide"
                    style={{
                      backgroundColor: 'var(--ink)',
                      color: 'var(--bg)',
                    }}
                  >
                    {busy ? 'Gönderiliyor...' : 'SMS Giriş Kodu Gönder'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleLoginVerify} className="space-y-4">
                  <p className="text-xs" style={{ color: 'var(--muted)' }}>
                    <strong style={{ color: 'var(--ink)' }}>{phone}</strong> numarasına gelen 6
                    haneli kodu girin.
                  </p>

                  {demoCode && (
                    <div
                      className="flex items-center justify-between gap-3 border px-3.5 py-2.5 text-xs"
                      style={{
                        borderColor: 'var(--accent)',
                        backgroundColor: 'var(--surface)',
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <ShieldCheck size={14} style={{ color: 'var(--accent)' }} />
                        <span>
                          Test Kodu: <strong className="tabular-nums">{demoCode}</strong>
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setOtpCode(demoCode)}
                        className="cursor-pointer font-semibold underline"
                        style={{ color: 'var(--accent)' }}
                      >
                        Doldur
                      </button>
                    </div>
                  )}

                  <OtpInput value={otpCode} onChange={setOtpCode} disabled={busy} />

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setOtpSent(false);
                        setOtpCode('');
                      }}
                      className="cursor-pointer text-xs underline underline-offset-4"
                      style={{ color: 'var(--muted)' }}
                    >
                      Numarayı değiştir
                    </button>
                    <button
                      type="submit"
                      disabled={busy || otpCode.length !== 6}
                      className="cursor-pointer px-6 py-2.5 text-xs font-semibold disabled:opacity-40"
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-text)',
                      }}
                    >
                      {busy ? 'Doğrulanıyor...' : 'Giriş Yap'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              <div
                className="flex items-center justify-between border px-4 py-3 text-xs"
                style={{
                  borderColor: 'var(--border)',
                  backgroundColor: 'var(--surface)',
                }}
              >
                <span>
                  Doğrulanmış hesap:{' '}
                  <strong className="tabular-nums">{session.phoneMasked}</strong>
                </span>
                <span style={{ color: 'var(--muted)' }}>
                  Toplam {session.appointments.length} kayıt
                </span>
              </div>

              {session.appointments.length === 0 ? (
                <div className="text-center py-10 space-y-2">
                  <p className="text-sm font-medium">Henüz kayıtlı randevunuz yok.</p>
                  <p className="text-xs" style={{ color: 'var(--muted)' }}>
                    Ana sayfadan dilediğiniz hizmetleri seçerek hemen randevu oluşturabilirsiniz.
                  </p>
                </div>
              ) : (
                <>
                  {/* ACTIVE APPOINTMENTS */}
                  {activeAppointments.length > 0 && (
                    <div className="space-y-3">
                      <h3
                        className="text-xs font-semibold uppercase tracking-[0.15em]"
                        style={{ color: 'var(--muted)' }}
                      >
                        Aktif Randevular ({activeAppointments.length})
                      </h3>

                      {activeAppointments.map((appt) => (
                        <div
                          key={appt.id}
                          className="border p-5 space-y-4"
                          style={{
                            borderColor: 'var(--border)',
                            backgroundColor: 'var(--surface)',
                          }}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <span
                                className="inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 border mb-2"
                                style={{
                                  borderColor: 'var(--accent)',
                                  color: 'var(--accent)',
                                }}
                              >
                                {statusLabelTr(appt.status)} · {appt.referenceCode}
                              </span>
                              <p className="font-display text-xl font-normal">
                                {formatTurkishDate(appt.appointmentDate)}
                              </p>
                              <p className="text-xs mt-0.5 tabular-nums" style={{ color: 'var(--muted)' }}>
                                {appt.startLabel} – {appt.endLabel} ({formatDuration(appt.totalDurationMin)}) ·{' '}
                                {appt.staffName}
                              </p>
                            </div>
                            <span className="text-lg font-semibold tabular-nums">
                              {formatPrice(appt.totalPriceTry, config.currencySymbol)}
                            </span>
                          </div>

                          <div
                            className="border-t pt-3 text-xs space-y-1"
                            style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
                          >
                            {appt.services.map((s) => (
                              <div key={s.id} className="flex justify-between">
                                <span>{s.name}</span>
                                <span className="tabular-nums">
                                  {formatPrice(s.priceTry, config.currencySymbol)}
                                </span>
                              </div>
                            ))}
                          </div>

                          {/* Action Buttons */}
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <a
                              href={`/api/appointments/${appt.id}/ics`}
                              className="inline-flex items-center gap-1.5 border px-3 py-2 text-xs font-medium"
                              style={{ borderColor: 'var(--border)' }}
                            >
                              <Calendar size={13} />
                              <span>.ics</span>
                            </a>
                            <a
                              href={buildGoogleCalendarUrl(appt, config)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 border px-3 py-2 text-xs font-medium"
                              style={{ borderColor: 'var(--border)' }}
                            >
                              <ExternalLink size={13} />
                              <span>Google Takvim</span>
                            </a>

                            {appt.canReschedule && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRescheduleAppt(appt);
                                  setNewDate(appt.appointmentDate);
                                  setConfirmCancelId(null);
                                }}
                                className="cursor-pointer inline-flex items-center gap-1.5 border px-3 py-2 text-xs font-medium"
                                style={{
                                  borderColor: 'var(--ink)',
                                  color: 'var(--ink)',
                                }}
                              >
                                <CalendarClock size={13} />
                                <span>Saat Değiştir</span>
                              </button>
                            )}

                            {appt.canCancel ? (
                              confirmCancelId === appt.id ? (
                                <div className="flex items-center gap-2 ml-auto">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleCancel(appt.id)}
                                    className="cursor-pointer px-3 py-2 text-xs font-semibold text-white bg-red-700"
                                  >
                                    İptali Onayla
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmCancelId(null)}
                                    className="cursor-pointer px-2 py-2 text-xs"
                                    style={{ color: 'var(--muted)' }}
                                  >
                                    Vazgeç
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmCancelId(appt.id);
                                    setRescheduleAppt(null);
                                  }}
                                  className="cursor-pointer inline-flex items-center gap-1.5 border px-3 py-2 text-xs font-medium text-red-700 border-red-200 ml-auto"
                                >
                                  <Trash2 size={13} />
                                  <span>İptal Et</span>
                                </button>
                              )
                            ) : (
                              <span className="text-[11px] ml-auto" style={{ color: 'var(--muted)' }}>
                                Son {config.cancellationCutoffHours} saat içinde değişiklik için: {config.phone}
                              </span>
                            )}
                          </div>

                          {/* Inline Reschedule Panel */}
                          {rescheduleAppt?.id === appt.id && (
                            <div
                              className="border-t pt-4 space-y-4 animate-fade-in"
                              style={{ borderColor: 'var(--border)' }}
                            >
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold">Yeni Tarih ve Saat Seçin</span>
                                <button
                                  type="button"
                                  onClick={() => setRescheduleAppt(null)}
                                  className="cursor-pointer underline"
                                  style={{ color: 'var(--muted)' }}
                                >
                                  Kapat
                                </button>
                              </div>

                              <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                                {days.map((d) => (
                                  <button
                                    key={d.dateStr}
                                    type="button"
                                    onClick={() => setNewDate(d.dateStr)}
                                    className="cursor-pointer shrink-0 w-14 border py-2 text-center text-[11px]"
                                    style={
                                      newDate === d.dateStr
                                        ? {
                                            backgroundColor: 'var(--ink)',
                                            borderColor: 'var(--ink)',
                                            color: 'var(--bg)',
                                          }
                                        : { borderColor: 'var(--border)' }
                                    }
                                  >
                                    <span className="block opacity-75">{d.dayShort}</span>
                                    <span className="font-semibold tabular-nums">{d.dayNum}</span>
                                  </button>
                                ))}
                              </div>

                              {loadingRescheduleSlots ? (
                                <p className="text-xs" style={{ color: 'var(--muted)' }}>
                                  Müsait saatler yükleniyor...
                                </p>
                              ) : !rescheduleAvail || rescheduleAvail.slots.length === 0 ? (
                                <p className="text-xs" style={{ color: 'var(--muted)' }}>
                                  Bu gün için uygun saat bulunmuyor.
                                </p>
                              ) : (
                                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                                  {rescheduleAvail.slots.map((slot) => (
                                    <button
                                      key={slot.startMin}
                                      type="button"
                                      onClick={() => setNewSlot(slot)}
                                      className="cursor-pointer border py-2 text-xs font-medium tabular-nums"
                                      style={
                                        newSlot?.startMin === slot.startMin
                                          ? {
                                              backgroundColor: 'var(--accent)',
                                              borderColor: 'var(--accent)',
                                              color: 'var(--accent-text)',
                                            }
                                          : { borderColor: 'var(--border)' }
                                      }
                                    >
                                      {slot.label}
                                    </button>
                                  ))}
                                </div>
                              )}

                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  disabled={!newSlot || busy}
                                  onClick={handleConfirmReschedule}
                                  className="cursor-pointer px-4 py-2 text-xs font-semibold disabled:opacity-40"
                                  style={{
                                    backgroundColor: 'var(--accent)',
                                    color: 'var(--accent-text)',
                                  }}
                                >
                                  Yeni Saati Kaydet
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* PAST & COMPLETED APPOINTMENTS */}
                  {pastAppointments.length > 0 && (
                    <div className="space-y-3">
                      <h3
                        className="text-xs font-semibold uppercase tracking-[0.15em]"
                        style={{ color: 'var(--muted)' }}
                      >
                        Geçmiş Randevular ({pastAppointments.length})
                      </h3>

                      {pastAppointments.map((appt) => (
                        <div
                          key={appt.id}
                          className="border p-4 space-y-3"
                          style={{
                            borderColor: 'var(--border)',
                            backgroundColor: 'var(--surface)',
                          }}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2 text-xs">
                            <div>
                              <span
                                className="inline-block text-[10px] uppercase tracking-wider px-2 py-0.5 border mb-1.5"
                                style={{
                                  borderColor: 'var(--border)',
                                  color: 'var(--muted)',
                                }}
                              >
                                {statusLabelTr(appt.status)}
                              </span>
                              <p className="text-sm font-medium">
                                {formatTurkishDate(appt.appointmentDate)} · {appt.startLabel}
                              </p>
                              <p style={{ color: 'var(--muted)' }}>
                                {appt.staffName} · {appt.services.map((s) => s.name).join(', ')}
                              </p>
                            </div>
                            <span className="font-semibold tabular-nums">
                              {formatPrice(appt.totalPriceTry, config.currencySymbol)}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onRebook(
                                  appt.staffId,
                                  appt.services.map((s) => s.id)
                                );
                              }}
                              className="cursor-pointer inline-flex items-center gap-1.5 text-xs font-medium underline underline-offset-4"
                            >
                              <RotateCcw size={13} />
                              <span>Tekrar Randevu Al</span>
                            </button>

                            {appt.canRate && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRatingApptId(appt.id);
                                  setRatingScore(5);
                                  setRatingComment('');
                                }}
                                className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
                                style={{
                                  backgroundColor: 'var(--accent)',
                                  color: 'var(--accent-text)',
                                }}
                              >
                                <Star size={12} />
                                <span>{appt.staffName}’ı Puanla</span>
                              </button>
                            )}

                            {appt.hasRated && appt.ratingScore && (
                              <span className="inline-flex items-center gap-1 text-xs font-medium tabular-nums" style={{ color: 'var(--accent)' }}>
                                <Star size={12} fill="currentColor" />
                                <span>{appt.ratingScore} / 5 puanlandı</span>
                              </span>
                            )}
                          </div>

                          {/* Verified Staff Rating Form */}
                          {ratingApptId === appt.id && (
                            <form
                              onSubmit={(e) => handleSubmitRating(e, appt.id)}
                              className="border-t pt-4 space-y-3 animate-fade-in"
                              style={{ borderColor: 'var(--border)' }}
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-medium">
                                  {appt.staffName} için puanınız:
                                </span>
                                <div className="flex items-center gap-1">
                                  {[1, 2, 3, 4, 5].map((star) => (
                                    <button
                                      key={star}
                                      type="button"
                                      onClick={() => setRatingScore(star)}
                                      aria-label={`${star} yıldız`}
                                      className="cursor-pointer p-1"
                                      style={{ color: 'var(--accent)' }}
                                    >
                                      <Star
                                        size={18}
                                        fill={star <= ratingScore ? 'currentColor' : 'none'}
                                      />
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <textarea
                                rows={2}
                                maxLength={400}
                                value={ratingComment}
                                onChange={(e) => setRatingComment(e.target.value)}
                                placeholder="Deneyiminizi kısaca paylaşabilirsiniz (isteğe bağlı)..."
                                className="w-full border px-3 py-2 text-xs resize-none"
                                style={{ borderColor: 'var(--border)' }}
                              />

                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setRatingApptId(null)}
                                  className="cursor-pointer px-3 py-1.5 text-xs"
                                  style={{ color: 'var(--muted)' }}
                                >
                                  Vazgeç
                                </button>
                                <button
                                  type="submit"
                                  disabled={busy}
                                  className="cursor-pointer px-4 py-1.5 text-xs font-semibold"
                                  style={{
                                    backgroundColor: 'var(--ink)',
                                    color: 'var(--bg)',
                                  }}
                                >
                                  Değerlendirmeyi Gönder
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
