import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ImagePlus,
  KeyRound,
  LogOut,
  Palette,
  Plus,
  RefreshCw,
  Scissors,
  Sparkles,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  AppointmentRecord,
  AppointmentStatus,
  BusinessConfig,
  GalleryPhoto,
  SectorPresetKey,
  ServiceItem,
  StaffMember,
} from '@shared/types';
import { api } from '../lib/api';
import {
  applyThemeToDocument,
  formatDuration,
  formatPrice,
  formatTurkishDate,
  statusLabelTr,
} from '../lib/format';

interface AdminPageProps {
  onBackToStore: () => void;
  onStorefrontChanged: () => Promise<void>;
}

type AdminTab = 'appointments' | 'services' | 'staff' | 'gallery' | 'branding';

const DAY_LABELS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Dosya okunamadı.'));
    reader.readAsDataURL(file);
  });
}

function minToTimeStr(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

function timeStrToMin(str: string): number {
  const [h, m] = str.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function AdminPage({ onBackToStore, onStorefrontChanged }: AdminPageProps) {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [password, setPassword] = useState('');
  const [tab, setTab] = useState<AdminTab>('appointments');

  const [config, setConfig] = useState<BusinessConfig | null>(null);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [gallery, setGallery] = useState<GalleryPhoto[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [stats, setStats] = useState({ total: 0, confirmed: 0, completed: 0, cancelled: 0, revenue: 0 });

  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Service form
  const [editingServiceId, setEditingServiceId] = useState<number | null>(null);
  const [svcForm, setSvcForm] = useState({
    name: '',
    category: 'Saç',
    description: '',
    durationMin: 45,
    priceTry: 600,
    active: true,
  });

  // Staff form
  const [editingStaffId, setEditingStaffId] = useState<number | null>(null);
  const [staffForm, setStaffForm] = useState({
    name: '',
    title: '',
    bio: '',
    photoUrl: '/images/barber/staff-1.jpg',
    specialtiesText: '',
    workDays: [0, 1, 2, 3, 4, 5, 6] as number[],
    startTime: '09:30',
    endTime: '20:30',
    active: true,
  });

  // Gallery upload form
  const [galleryCaption, setGalleryCaption] = useState('');
  const [galleryCategory, setGalleryCategory] = useState('Mekan');

  // Password form
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });

  const loadOverview = useCallback(async () => {
    try {
      const data = await api.adminOverview({
        date: dateFilter || undefined,
        status: statusFilter,
      });
      setConfig(data.config);
      applyThemeToDocument(data.config);
      setServices(data.services);
      setStaff(data.staff);
      setGallery(data.gallery);
      setAppointments(data.appointments);
      setStats(data.stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Veriler yüklenemedi.');
    }
  }, [dateFilter, statusFilter]);

  useEffect(() => {
    api
      .adminMe()
      .then((res) => {
        setAuthenticated(res.authenticated);
      })
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (authenticated) {
      loadOverview();
    }
  }, [authenticated, loadOverview]);

  const showSuccess = (msg: string) => {
    setError(null);
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.adminLogin(password);
      setPassword('');
      setAuthenticated(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Giriş başarısız.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    await api.adminLogout();
    setAuthenticated(false);
  };

  const handleApptStatus = async (id: number, status: AppointmentStatus) => {
    setBusy(true);
    setError(null);
    try {
      await api.adminUpdateAppointmentStatus(id, status);
      await loadOverview();
      showSuccess(`Randevu durumu "${statusLabelTr(status)}" olarak güncellendi.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Durum güncellenemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (editingServiceId) {
        await api.adminUpdateService(editingServiceId, svcForm);
        showSuccess('Hizmet güncellendi.');
      } else {
        await api.adminCreateService(svcForm);
        showSuccess('Yeni hizmet eklendi.');
      }
      setEditingServiceId(null);
      setSvcForm({
        name: '',
        category: services[0]?.category || 'Genel',
        description: '',
        durationMin: 45,
        priceTry: 500,
        active: true,
      });
      await Promise.all([loadOverview(), onStorefrontChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hizmet kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteService = async (id: number) => {
    setBusy(true);
    try {
      await api.adminDeleteService(id);
      await Promise.all([loadOverview(), onStorefrontChanged()]);
      showSuccess('Hizmet silindi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Silinemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleStaffPhotoUpload = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const b64 = await fileToBase64(file);
      const { url } = await api.adminUploadImage(b64);
      setStaffForm((prev) => ({ ...prev, photoUrl: url }));
      showSuccess('Uzman fotoğrafı güvenle yüklendi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Görsel yüklenemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const payload = {
      name: staffForm.name,
      title: staffForm.title,
      bio: staffForm.bio,
      photoUrl: staffForm.photoUrl,
      specialties: staffForm.specialtiesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      workDays: staffForm.workDays,
      startMin: timeStrToMin(staffForm.startTime),
      endMin: timeStrToMin(staffForm.endTime),
      active: staffForm.active,
    };
    try {
      if (editingStaffId) {
        await api.adminUpdateStaff(editingStaffId, payload);
        showSuccess('Uzman bilgileri güncellendi.');
      } else {
        await api.adminCreateStaff(payload);
        showSuccess('Yeni uzman eklendi.');
      }
      setEditingStaffId(null);
      setStaffForm({
        name: '',
        title: '',
        bio: '',
        photoUrl: config?.presetKey === 'nail' ? '/images/nail/staff-1.jpg' : '/images/barber/staff-1.jpg',
        specialtiesText: '',
        workDays: [0, 1, 2, 3, 4, 5, 6],
        startTime: config?.openTime || '09:30',
        endTime: config?.closeTime || '20:30',
        active: true,
      });
      await Promise.all([loadOverview(), onStorefrontChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Uzman kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleGalleryUpload = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const b64 = await fileToBase64(file);
      const { url } = await api.adminUploadImage(b64);
      await api.adminAddGalleryPhoto({
        url,
        caption: galleryCaption.trim() || config?.businessName || 'Stüdyo',
        category: galleryCategory.trim() || 'Mekan',
        isHero: false,
      });
      setGalleryCaption('');
      await Promise.all([loadOverview(), onStorefrontChanged()]);
      showSuccess('Yeni dükkan fotoğrafı galeriye eklendi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fotoğraf yüklenemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.adminUpdateConfig(config);
      setConfig(res.config);
      applyThemeToDocument(res.config);
      await onStorefrontChanged();
      showSuccess('İşletme ve tema ayarları kaydedildi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ayarlar kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchPreset = async (presetKey: SectorPresetKey) => {
    setBusy(true);
    setError(null);
    try {
      await api.adminSwitchPreset(presetKey);
      await Promise.all([loadOverview(), onStorefrontChanged()]);
      showSuccess(
        presetKey === 'barber'
          ? 'Berber Stüdyosu (Atelier Kara) şablonuna geçildi.'
          : 'Nail Art Stüdyosu (Vera Nail Atelier) şablonuna geçildi.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Şablon değiştirilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.adminChangePassword(pwForm.currentPassword, pwForm.newPassword);
      setPwForm({ currentPassword: '', newPassword: '' });
      showSuccess('Yönetici şifresi güncellendi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Şifre değiştirilemedi.');
    } finally {
      setBusy(false);
    }
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm" style={{ color: 'var(--muted)' }}>
        Yükleniyor...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center px-5 py-12">
        <div
          className="w-full max-w-md border p-8 space-y-6"
          style={{
            borderColor: 'var(--border)',
            backgroundColor: 'var(--surface)',
          }}
        >
          <div className="space-y-2">
            <button
              type="button"
              onClick={onBackToStore}
              className="cursor-pointer inline-flex items-center gap-1.5 text-xs mb-2"
              style={{ color: 'var(--muted)' }}
            >
              <ArrowLeft size={14} />
              <span>Siteye dön</span>
            </button>
            <h1 className="font-display text-3xl font-normal">İşletme Paneli</h1>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
              Randevu akışı, personel, hizmet fiyatları, galeri ve marka temasını yönetmek için
              giriş yapın.
            </p>
          </div>

          {error && (
            <div className="border border-red-300 bg-red-50 text-red-800 p-3 text-xs flex gap-2">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="admin-pw" className="block text-xs font-medium">
                Yönetici Şifresi
              </label>
              <input
                id="admin-pw"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full border px-3.5 py-2.5 text-sm"
                style={{ borderColor: 'var(--border)' }}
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
              {busy ? 'Doğrulanıyor...' : 'Panele Giriş Yap'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Admin Header */}
      <header
        className="sticky top-0 z-20 border-b"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--border)',
        }}
      >
        <div className="mx-auto max-w-6xl px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onBackToStore}
              className="cursor-pointer inline-flex items-center gap-1.5 text-xs font-medium border px-3 py-1.5"
              style={{ borderColor: 'var(--border)' }}
            >
              <ArrowLeft size={14} />
              <span>Vitrine Dön</span>
            </button>
            <div className="hidden sm:block">
              <h1 className="font-display text-lg leading-tight">
                {config?.businessName || 'İşletme Paneli'}
              </h1>
              <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
                White-Label Yönetim Merkezi
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => loadOverview()}
              className="cursor-pointer p-2 border"
              style={{ borderColor: 'var(--border)' }}
              aria-label="Yenile"
            >
              <RefreshCw size={15} />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="cursor-pointer inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium"
              style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
            >
              <LogOut size={13} />
              <span>Çıkış</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-5 sm:px-8 py-8 space-y-6 flex-1">
        {/* Notifications */}
        {error && (
          <div className="border border-red-300 bg-red-50 text-red-800 p-3.5 text-xs flex items-center gap-2">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div
            className="border p-3.5 text-xs flex items-center gap-2"
            style={{
              borderColor: 'var(--accent)',
              backgroundColor: 'var(--surface)',
            }}
          >
            <CheckCircle2 size={15} style={{ color: 'var(--accent)' }} />
            <span>{notice}</span>
          </div>
        )}

        {/* Navigation Tabs */}
        <div
          className="flex items-center gap-2 overflow-x-auto pb-1 border-b no-scrollbar"
          style={{ borderColor: 'var(--border)' }}
        >
          {(
            [
              ['appointments', 'Randevular', Check],
              ['services', 'Hizmetler & Fiyatlar', Scissors],
              ['staff', config?.terminology.staffPlural || 'Ekip', Users],
              ['gallery', 'Dükkan Galerisi', ImagePlus],
              ['branding', 'Marka & White-Label', Palette],
            ] as const
          ).map(([key, label, Icon]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className="cursor-pointer whitespace-nowrap inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 -mb-[5px] transition-colors"
                style={{
                  borderColor: active ? 'var(--ink)' : 'transparent',
                  color: active ? 'var(--ink)' : 'var(--muted)',
                }}
              >
                <Icon size={14} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: APPOINTMENTS */}
        {tab === 'appointments' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                ['Aktif Randevu', stats.confirmed],
                ['Tamamlanan', stats.completed],
                ['İptal', stats.cancelled],
                ['Toplam Ciro', formatPrice(stats.revenue, config?.currencySymbol)],
              ].map(([label, val]) => (
                <div
                  key={String(label)}
                  className="border p-4"
                  style={{
                    borderColor: 'var(--border)',
                    backgroundColor: 'var(--surface)',
                  }}
                >
                  <p className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                    {label}
                  </p>
                  <p className="font-display text-2xl mt-1 tabular-nums">{val}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="border px-3 py-2 text-xs"
                style={{
                  borderColor: 'var(--border)',
                  backgroundColor: 'var(--surface)',
                }}
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="border px-3 py-2 text-xs"
                style={{
                  borderColor: 'var(--border)',
                  backgroundColor: 'var(--surface)',
                }}
              >
                <option value="all">Tüm Durumlar</option>
                <option value="confirmed">Onaylandı</option>
                <option value="completed">Tamamlandı</option>
                <option value="cancelled">İptal Edildi</option>
                <option value="no_show">Gelmedi</option>
              </select>
              {dateFilter && (
                <button
                  type="button"
                  onClick={() => setDateFilter('')}
                  className="cursor-pointer text-xs underline"
                  style={{ color: 'var(--muted)' }}
                >
                  Tarih filtresini temizle
                </button>
              )}
            </div>

            <div className="space-y-3">
              {appointments.length === 0 ? (
                <p className="text-sm py-8 text-center border" style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>
                  Seçili filtreye uygun randevu bulunamadı.
                </p>
              ) : (
                appointments.map((appt) => (
                  <div
                    key={appt.id}
                    className="border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    style={{
                      borderColor: 'var(--border)',
                      backgroundColor: 'var(--surface)',
                    }}
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold">{appt.referenceCode}</span>
                        <span
                          className="px-2 py-0.5 border text-[10px] uppercase tracking-wider font-semibold"
                          style={{ borderColor: 'var(--border)' }}
                        >
                          {statusLabelTr(appt.status)}
                        </span>
                        <span className="font-medium tabular-nums">
                          {formatTurkishDate(appt.appointmentDate)} · {appt.startLabel}–{appt.endLabel}
                        </span>
                      </div>
                      <p className="text-sm font-medium">
                        {appt.customerName}{' '}
                        <span className="text-xs font-normal tabular-nums" style={{ color: 'var(--muted)' }}>
                          ({appt.phoneFull || appt.phoneMasked})
                        </span>
                      </p>
                      <p style={{ color: 'var(--muted)' }}>
                        {appt.staffName} · {appt.services.map((s) => s.name).join(', ')} ·{' '}
                        <strong className="tabular-nums" style={{ color: 'var(--ink)' }}>
                          {formatPrice(appt.totalPriceTry, config?.currencySymbol)}
                        </strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {appt.status === 'confirmed' && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleApptStatus(appt.id, 'completed')}
                            className="cursor-pointer px-3 py-1.5 text-xs font-medium"
                            style={{
                              backgroundColor: 'var(--accent)',
                              color: 'var(--accent-text)',
                            }}
                          >
                            Tamamlandı İşaretle
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleApptStatus(appt.id, 'no_show')}
                            className="cursor-pointer border px-3 py-1.5 text-xs"
                            style={{ borderColor: 'var(--border)' }}
                          >
                            Gelmedi
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleApptStatus(appt.id, 'cancelled')}
                            className="cursor-pointer border border-red-200 text-red-700 px-3 py-1.5 text-xs"
                          >
                            İptal Et
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 2: SERVICES CRUD */}
        {tab === 'services' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <form
              onSubmit={handleSaveService}
              className="lg:col-span-5 border p-5 space-y-4 h-fit"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--surface)',
              }}
            >
              <h2 className="font-display text-xl">
                {editingServiceId ? 'Hizmeti Düzenle' : 'Yeni Hizmet Ekle'}
              </h2>
              <div className="space-y-3 text-xs">
                <input
                  required
                  placeholder="Hizmet adı"
                  value={svcForm.name}
                  onChange={(e) => setSvcForm({ ...svcForm, name: e.target.value })}
                  className="w-full border px-3 py-2"
                  style={{ borderColor: 'var(--border)' }}
                />
                <input
                  required
                  placeholder="Kategori (örn. Saç, Sakal, Nail Art)"
                  value={svcForm.category}
                  onChange={(e) => setSvcForm({ ...svcForm, category: e.target.value })}
                  className="w-full border px-3 py-2"
                  style={{ borderColor: 'var(--border)' }}
                />
                <textarea
                  rows={2}
                  placeholder="Kısa açıklama"
                  value={svcForm.description}
                  onChange={(e) => setSvcForm({ ...svcForm, description: e.target.value })}
                  className="w-full border px-3 py-2 resize-none"
                  style={{ borderColor: 'var(--border)' }}
                />
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block mb-1" style={{ color: 'var(--muted)' }}>
                      Süre (dk)
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={300}
                      required
                      value={svcForm.durationMin}
                      onChange={(e) =>
                        setSvcForm({ ...svcForm, durationMin: Number(e.target.value) })
                      }
                      className="w-full border px-3 py-2 tabular-nums"
                      style={{ borderColor: 'var(--border)' }}
                    />
                  </div>
                  <div>
                    <label className="block mb-1" style={{ color: 'var(--muted)' }}>
                      Fiyat ({config?.currencySymbol || '₺'})
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={svcForm.priceTry}
                      onChange={(e) => setSvcForm({ ...svcForm, priceTry: Number(e.target.value) })}
                      className="w-full border px-3 py-2 tabular-nums"
                      style={{ borderColor: 'var(--border)' }}
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={svcForm.active}
                    onChange={(e) => setSvcForm({ ...svcForm, active: e.target.checked })}
                  />
                  <span>Vitrinde aktif</span>
                </label>
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="cursor-pointer flex-1 py-2.5 text-xs font-semibold"
                  style={{ backgroundColor: 'var(--ink)', color: 'var(--bg)' }}
                >
                  {editingServiceId ? 'Değişiklikleri Kaydet' : 'Hizmet Ekle'}
                </button>
                {editingServiceId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingServiceId(null);
                      setSvcForm({
                        name: '',
                        category: 'Saç',
                        description: '',
                        durationMin: 45,
                        priceTry: 600,
                        active: true,
                      });
                    }}
                    className="cursor-pointer border px-3 text-xs"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    Vazgeç
                  </button>
                )}
              </div>
            </form>

            <div className="lg:col-span-7 space-y-2.5">
              {services.map((s) => (
                <div
                  key={s.id}
                  className="border p-4 flex items-center justify-between gap-4"
                  style={{
                    borderColor: 'var(--border)',
                    backgroundColor: 'var(--surface)',
                    opacity: s.active ? 1 : 0.6,
                  }}
                >
                  <div className="text-xs space-y-0.5">
                    <p className="text-sm font-medium">
                      {s.name}{' '}
                      <span className="text-[11px] font-normal" style={{ color: 'var(--muted)' }}>
                        · {s.category}
                      </span>
                    </p>
                    <p style={{ color: 'var(--muted)' }}>
                      {formatDuration(s.durationMin)} · {formatPrice(s.priceTry, config?.currencySymbol)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingServiceId(s.id);
                        setSvcForm({
                          name: s.name,
                          category: s.category,
                          description: s.description,
                          durationMin: s.durationMin,
                          priceTry: s.priceTry,
                          active: s.active,
                        });
                      }}
                      className="cursor-pointer border px-3 py-1.5 text-xs"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      Düzenle
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteService(s.id)}
                      className="cursor-pointer border border-red-200 text-red-700 p-1.5"
                      aria-label="Hizmeti sil"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: STAFF CRUD */}
        {tab === 'staff' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <form
              onSubmit={handleSaveStaff}
              className="lg:col-span-5 border p-5 space-y-4 h-fit"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--surface)',
              }}
            >
              <h2 className="font-display text-xl">
                {editingStaffId ? 'Uzmanı Düzenle' : `Yeni ${config?.terminology.staffSingular || 'Uzman'} Ekle`}
              </h2>
              <div className="space-y-3 text-xs">
                <input
                  required
                  placeholder="Ad Soyad"
                  value={staffForm.name}
                  onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                  className="w-full border px-3 py-2"
                  style={{ borderColor: 'var(--border)' }}
                />
                <input
                  required
                  placeholder="Ünvan (örn. Baş Berber / Senior Nail Artist)"
                  value={staffForm.title}
                  onChange={(e) => setStaffForm({ ...staffForm, title: e.target.value })}
                  className="w-full border px-3 py-2"
                  style={{ borderColor: 'var(--border)' }}
                />
                <textarea
                  rows={2}
                  placeholder="Kısa biyografi"
                  value={staffForm.bio}
                  onChange={(e) => setStaffForm({ ...staffForm, bio: e.target.value })}
                  className="w-full border px-3 py-2 resize-none"
                  style={{ borderColor: 'var(--border)' }}
                />
                <input
                  placeholder="Uzmanlıklar (virgülle ayırın)"
                  value={staffForm.specialtiesText}
                  onChange={(e) =>
                    setStaffForm({ ...staffForm, specialtiesText: e.target.value })
                  }
                  className="w-full border px-3 py-2"
                  style={{ borderColor: 'var(--border)' }}
                />
                <div className="space-y-1.5">
                  <label className="block" style={{ color: 'var(--muted)' }}>
                    Portre Fotoğrafı (JPEG/PNG/WebP, maks 5 MB)
                  </label>
                  <div className="flex items-center gap-3">
                    <img
                      src={staffForm.photoUrl}
                      alt="Önizleme"
                      className="h-12 w-12 object-cover object-top border"
                      style={{ borderColor: 'var(--border)' }}
                    />
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleStaffPhotoUpload(f);
                      }}
                      className="text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block mb-1" style={{ color: 'var(--muted)' }}>
                      Başlangıç
                    </label>
                    <input
                      type="time"
                      value={staffForm.startTime}
                      onChange={(e) => setStaffForm({ ...staffForm, startTime: e.target.value })}
                      className="w-full border px-3 py-2"
                      style={{ borderColor: 'var(--border)' }}
                    />
                  </div>
                  <div>
                    <label className="block mb-1" style={{ color: 'var(--muted)' }}>
                      Bitiş
                    </label>
                    <input
                      type="time"
                      value={staffForm.endTime}
                      onChange={(e) => setStaffForm({ ...staffForm, endTime: e.target.value })}
                      className="w-full border px-3 py-2"
                      style={{ borderColor: 'var(--border)' }}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="block" style={{ color: 'var(--muted)' }}>
                    Çalışma Günleri
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {DAY_LABELS.map((dLabel, idx) => {
                      const active = staffForm.workDays.includes(idx);
                      return (
                        <button
                          key={dLabel}
                          type="button"
                          onClick={() =>
                            setStaffForm((prev) => ({
                              ...prev,
                              workDays: active
                                ? prev.workDays.filter((x) => x !== idx)
                                : [...prev.workDays, idx].sort(),
                            }))
                          }
                          className="cursor-pointer border px-2.5 py-1 text-[11px]"
                          style={
                            active
                              ? {
                                  backgroundColor: 'var(--ink)',
                                  borderColor: 'var(--ink)',
                                  color: 'var(--bg)',
                                }
                              : { borderColor: 'var(--border)' }
                          }
                        >
                          {dLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="cursor-pointer w-full py-2.5 text-xs font-semibold"
                style={{ backgroundColor: 'var(--ink)', color: 'var(--bg)' }}
              >
                {editingStaffId ? 'Uzmanı Güncelle' : 'Uzman Ekle'}
              </button>
            </form>

            <div className="lg:col-span-7 space-y-3">
              {staff.map((m) => (
                <div
                  key={m.id}
                  className="border p-4 flex items-center justify-between gap-4"
                  style={{
                    borderColor: 'var(--border)',
                    backgroundColor: 'var(--surface)',
                  }}
                >
                  <div className="flex items-center gap-3.5">
                    <img
                      src={m.photoUrl}
                      alt={m.name}
                      className="h-14 w-12 object-cover object-top border"
                      style={{ borderColor: 'var(--border)' }}
                    />
                    <div className="text-xs space-y-0.5">
                      <p className="text-sm font-medium">{m.name}</p>
                      <p style={{ color: 'var(--muted)' }}>{m.title}</p>
                      <p className="flex items-center gap-1 tabular-nums">
                        <Star size={11} fill="currentColor" style={{ color: 'var(--accent)' }} />
                        <span>
                          {m.ratingCount > 0
                            ? `${m.ratingAvg.toFixed(1)} (${m.ratingCount} yorum)`
                            : 'Henüz puan yok'}
                        </span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingStaffId(m.id);
                      setStaffForm({
                        name: m.name,
                        title: m.title,
                        bio: m.bio,
                        photoUrl: m.photoUrl,
                        specialtiesText: m.specialties.join(', '),
                        workDays: m.workDays,
                        startTime: minToTimeStr(m.startMin),
                        endTime: minToTimeStr(m.endMin),
                        active: m.active,
                      });
                    }}
                    className="cursor-pointer border px-3 py-1.5 text-xs"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    Düzenle
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: GALLERY */}
        {tab === 'gallery' && (
          <div className="space-y-6">
            <div
              className="border p-5 flex flex-col md:flex-row md:items-end gap-4"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--surface)',
              }}
            >
              <div className="flex-1 space-y-1 text-xs">
                <label className="block font-medium">Fotoğraf Açıklaması</label>
                <input
                  value={galleryCaption}
                  onChange={(e) => setGalleryCaption(e.target.value)}
                  placeholder="Örn. Yeni bakım koltuklarımız ve bekleme köşesi"
                  className="w-full border px-3 py-2"
                  style={{ borderColor: 'var(--border)' }}
                />
              </div>
              <div className="w-full md:w-40 space-y-1 text-xs">
                <label className="block font-medium">Kategori</label>
                <input
                  value={galleryCategory}
                  onChange={(e) => setGalleryCategory(e.target.value)}
                  className="w-full border px-3 py-2"
                  style={{ borderColor: 'var(--border)' }}
                />
              </div>
              <label
                className="cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold"
                style={{ backgroundColor: 'var(--ink)', color: 'var(--bg)' }}
              >
                <Plus size={14} />
                <span>Fotoğraf Yükle</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleGalleryUpload(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {gallery.map((g) => (
                <div
                  key={g.id}
                  className="border overflow-hidden"
                  style={{
                    borderColor: 'var(--border)',
                    backgroundColor: 'var(--surface)',
                  }}
                >
                  <img src={g.url} alt={g.caption} className="aspect-[4/3] w-full object-cover" />
                  <div className="p-3.5 space-y-2.5 text-xs">
                    <p className="font-medium truncate">{g.caption}</p>
                    <div className="flex items-center justify-between gap-2">
                      {g.isHero ? (
                        <span
                          className="text-[11px] font-semibold"
                          style={{ color: 'var(--accent)' }}
                        >
                          ✓ Kapak Görseli
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.adminSetHeroPhoto(g.id);
                            await Promise.all([loadOverview(), onStorefrontChanged()]);
                            showSuccess('Kapak görseli güncellendi.');
                          }}
                          className="cursor-pointer underline"
                          style={{ color: 'var(--muted)' }}
                        >
                          Kapak Yap
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await api.adminDeleteGalleryPhoto(g.id);
                          await Promise.all([loadOverview(), onStorefrontChanged()]);
                          showSuccess('Fotoğraf kaldırıldı.');
                        }}
                        className="cursor-pointer text-red-700 inline-flex items-center gap-1"
                      >
                        <Trash2 size={13} />
                        <span>Sil</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 5: WHITE-LABEL BRANDING & SECURITY */}
        {tab === 'branding' && config && (
          <div className="space-y-8">
            {/* 1-Click Sector Preset Switcher */}
            <div
              className="border p-5 space-y-4"
              style={{
                borderColor: 'var(--accent)',
                backgroundColor: 'var(--surface)',
              }}
            >
              <div className="flex items-center gap-2">
                <Sparkles size={16} style={{ color: 'var(--accent)' }} />
                <h2 className="font-display text-xl">Sektör Şablonu Değiştir (White-Label Demo)</h2>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
                Sistemi farklı işletmelere sunarken tek tıkla Berber veya Nail Art Stüdyosu
                örneğine geçebilir, ardından aşağıdaki formdan dilediğiniz işletmeye özel marka,
                renk, yazı tipi ve terminolojiyi kaydedebilirsiniz.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSwitchPreset('barber')}
                  className="cursor-pointer border px-4 py-2.5 text-xs font-semibold"
                  style={
                    config.presetKey === 'barber'
                      ? { backgroundColor: 'var(--ink)', borderColor: 'var(--ink)', color: 'var(--bg)' }
                      : { borderColor: 'var(--border)' }
                  }
                >
                  Berber Stüdyosu (Atelier Kara)
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSwitchPreset('nail')}
                  className="cursor-pointer border px-4 py-2.5 text-xs font-semibold"
                  style={
                    config.presetKey === 'nail'
                      ? { backgroundColor: 'var(--ink)', borderColor: 'var(--ink)', color: 'var(--bg)' }
                      : { borderColor: 'var(--border)' }
                  }
                >
                  Nail Art Stüdyosu (Vera Nail Atelier)
                </button>
              </div>
            </div>

            <form
              onSubmit={handleSaveConfig}
              className="border p-6 space-y-6"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--surface)',
              }}
            >
              <h2 className="font-display text-2xl">İşletme Kimliği & Tema</h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block mb-1 font-medium">İşletme Adı</label>
                  <input
                    value={config.businessName}
                    onChange={(e) => setConfig({ ...config, businessName: e.target.value })}
                    className="w-full border px-3 py-2"
                    style={{ borderColor: 'var(--border)' }}
                  />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Monogram (1-4 harf)</label>
                  <input
                    maxLength={4}
                    value={config.monogram}
                    onChange={(e) => setConfig({ ...config, monogram: e.target.value })}
                    className="w-full border px-3 py-2"
                    style={{ borderColor: 'var(--border)' }}
                  />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Şehir / Semt</label>
                  <input
                    value={config.cityDistrict}
                    onChange={(e) => setConfig({ ...config, cityDistrict: e.target.value })}
                    className="w-full border px-3 py-2"
                    style={{ borderColor: 'var(--border)' }}
                  />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Telefon</label>
                  <input
                    value={config.phone}
                    onChange={(e) => setConfig({ ...config, phone: e.target.value })}
                    className="w-full border px-3 py-2"
                    style={{ borderColor: 'var(--border)' }}
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block mb-1 font-medium">Adres</label>
                  <input
                    value={config.address}
                    onChange={(e) => setConfig({ ...config, address: e.target.value })}
                    className="w-full border px-3 py-2"
                    style={{ borderColor: 'var(--border)' }}
                  />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Uzman Unvanı (Tekil)</label>
                  <input
                    value={config.terminology.staffSingular}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        terminology: { ...config.terminology, staffSingular: e.target.value },
                      })
                    }
                    className="w-full border px-3 py-2"
                    style={{ borderColor: 'var(--border)' }}
                  />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Mekan Türü (Salon / Stüdyo)</label>
                  <input
                    value={config.terminology.studioLabel}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        terminology: { ...config.terminology, studioLabel: e.target.value },
                      })
                    }
                    className="w-full border px-3 py-2"
                    style={{ borderColor: 'var(--border)' }}
                  />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Açılış – Kapanış</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="time"
                      value={config.openTime}
                      onChange={(e) => setConfig({ ...config, openTime: e.target.value })}
                      className="border px-3 py-2"
                      style={{ borderColor: 'var(--border)' }}
                    />
                    <input
                      type="time"
                      value={config.closeTime}
                      onChange={(e) => setConfig({ ...config, closeTime: e.target.value })}
                      className="border px-3 py-2"
                      style={{ borderColor: 'var(--border)' }}
                    />
                  </div>
                </div>
                <div>
                  <label className="block mb-1 font-medium">İptal Süre Sınırı (Saat)</label>
                  <input
                    type="number"
                    min={0}
                    max={48}
                    value={config.cancellationCutoffHours}
                    onChange={(e) =>
                      setConfig({ ...config, cancellationCutoffHours: Number(e.target.value) })
                    }
                    className="w-full border px-3 py-2 tabular-nums"
                    style={{ borderColor: 'var(--border)' }}
                  />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Başlık Yazı Tipi</label>
                  <select
                    value={config.theme.fontDisplay}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        theme: {
                          ...config.theme,
                          fontDisplay: e.target.value as 'Fraunces' | 'Cormorant Garamond',
                        },
                      })
                    }
                    className="w-full border px-3 py-2"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <option value="Fraunces">Fraunces (Modern Editorial)</option>
                    <option value="Cormorant Garamond">Cormorant Garamond (Zarif Serif)</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block mb-1 font-medium">Arka Plan</label>
                    <input
                      type="color"
                      value={config.theme.bg}
                      onChange={(e) =>
                        setConfig({ ...config, theme: { ...config.theme, bg: e.target.value } })
                      }
                      className="h-9 w-full border p-0.5 cursor-pointer"
                      style={{ borderColor: 'var(--border)' }}
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">Vurgu Rengi</label>
                    <input
                      type="color"
                      value={config.theme.accent}
                      onChange={(e) =>
                        setConfig({ ...config, theme: { ...config.theme, accent: e.target.value } })
                      }
                      className="h-9 w-full border p-0.5 cursor-pointer"
                      style={{ borderColor: 'var(--border)' }}
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">Metin</label>
                    <input
                      type="color"
                      value={config.theme.ink}
                      onChange={(e) =>
                        setConfig({ ...config, theme: { ...config.theme, ink: e.target.value } })
                      }
                      className="h-9 w-full border p-0.5 cursor-pointer"
                      style={{ borderColor: 'var(--border)' }}
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="cursor-pointer px-6 py-3 text-xs font-semibold"
                style={{ backgroundColor: 'var(--ink)', color: 'var(--bg)' }}
              >
                Marka ve Tema Ayarlarını Kaydet
              </button>
            </form>

            {/* Change Admin Password */}
            <form
              onSubmit={handleChangePassword}
              className="border p-6 space-y-4 max-w-md"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--surface)',
              }}
            >
              <div className="flex items-center gap-2">
                <KeyRound size={15} />
                <h3 className="font-display text-lg">Yönetici Şifresini Güncelle</h3>
              </div>
              <div className="space-y-3 text-xs">
                <input
                  type="password"
                  required
                  placeholder="Mevcut şifre"
                  value={pwForm.currentPassword}
                  onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                  className="w-full border px-3 py-2"
                  style={{ borderColor: 'var(--border)' }}
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Yeni şifre (en az 8 karakter)"
                  value={pwForm.newPassword}
                  onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                  className="w-full border px-3 py-2"
                  style={{ borderColor: 'var(--border)' }}
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="cursor-pointer px-4 py-2 text-xs font-semibold border"
                style={{ borderColor: 'var(--ink)' }}
              >
                Şifreyi Değiştir
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
