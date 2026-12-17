import type {
  AppointmentRecord,
  AppointmentStatus,
  AvailabilityResponse,
  BusinessConfig,
  CustomerSessionData,
  GalleryPhoto,
  SectorPresetKey,
  ServiceItem,
  StaffMember,
  StorefrontData,
} from '@shared/types';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let cachedCsrfToken: string | null = null;

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : null;
}

async function ensureCsrfToken(): Promise<string> {
  const fromCookie = readCookie('rb_csrf');
  if (fromCookie && /^[a-f0-9]{64}$/.test(fromCookie)) {
    cachedCsrfToken = fromCookie;
    return fromCookie;
  }
  if (cachedCsrfToken) return cachedCsrfToken;

  const res = await fetch('/api/csrf', { credentials: 'same-origin' });
  const data = (await res.json()) as { csrfToken: string };
  cachedCsrfToken = data.csrfToken;
  return data.csrfToken;
}

async function request<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
  } = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {};

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (method !== 'GET' && method !== 'HEAD') {
    headers['X-CSRF-Token'] = await ensureCsrfToken();
  }

  const res = await fetch(url, {
    method,
    headers,
    credentials: 'same-origin',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = {};
    }
  }

  if (!res.ok) {
    const errMsg =
      typeof json.error === 'string' ? json.error : 'İşlem sırasında bir hata oluştu.';
    const code = typeof json.code === 'string' ? json.code : undefined;
    throw new ApiError(errMsg, res.status, code);
  }

  return json as T;
}

export const api = {
  getStorefront: () => request<StorefrontData>('/api/storefront'),

  getAvailability: (params: {
    date: string;
    serviceIds: number[];
    staffId: number | 'any';
    excludeAppointmentId?: number;
  }) => {
    const q = new URLSearchParams({
      date: params.date,
      serviceIds: params.serviceIds.join(','),
      staffId: String(params.staffId),
    });
    if (params.excludeAppointmentId) {
      q.set('excludeAppointmentId', String(params.excludeAppointmentId));
    }
    return request<AvailabilityResponse>(`/api/availability?${q.toString()}`);
  },

  requestOtp: (payload: {
    phone: string;
    purpose: 'booking' | 'login';
    appointmentDate?: string;
  }) =>
    request<{
      sent: boolean;
      phoneMasked: string;
      expiresInSec: number;
      smsMode: 'mock' | 'live';
      demoCode?: string;
    }>('/api/otp/request', { method: 'POST', body: payload }),

  createAppointment: (payload: {
    phone: string;
    otpCode: string;
    customerName: string;
    serviceIds: number[];
    staffId: number | 'any';
    appointmentDate: string;
    startMin: number;
    notes: string;
    kvkkAccepted: true;
  }) => request<{ appointment: AppointmentRecord }>('/api/appointments', { method: 'POST', body: payload }),

  customerLogin: (payload: { phone: string; otpCode: string }) =>
    request<CustomerSessionData>('/api/customer/login', { method: 'POST', body: payload }),

  getCustomerMe: () => request<CustomerSessionData>('/api/customer/me'),

  customerLogout: () => request<{ ok: true }>('/api/customer/logout', { method: 'POST' }),

  cancelAppointment: (id: number) =>
    request<{ appointment: AppointmentRecord }>(`/api/appointments/${id}/cancel`, {
      method: 'POST',
    }),

  rescheduleAppointment: (
    id: number,
    payload: { appointmentDate: string; startMin: number; staffId?: number | 'any' }
  ) =>
    request<{ appointment: AppointmentRecord }>(`/api/appointments/${id}/reschedule`, {
      method: 'POST',
      body: payload,
    }),

  rateAppointment: (id: number, payload: { score: number; comment: string }) =>
    request<{ ok: true }>(`/api/appointments/${id}/rate`, { method: 'POST', body: payload }),

  // Admin endpoints
  adminMe: () => request<{ authenticated: boolean }>('/api/admin/me'),

  adminLogin: (password: string) =>
    request<{ authenticated: boolean }>('/api/admin/login', {
      method: 'POST',
      body: { password },
    }),

  adminLogout: () => request<{ ok: true }>('/api/admin/logout', { method: 'POST' }),

  adminOverview: (filters?: { date?: string; status?: string; staffId?: number }) => {
    const q = new URLSearchParams();
    if (filters?.date) q.set('date', filters.date);
    if (filters?.status && filters.status !== 'all') q.set('status', filters.status);
    if (filters?.staffId) q.set('staffId', String(filters.staffId));
    const qs = q.toString();
    return request<{
      config: BusinessConfig;
      services: ServiceItem[];
      staff: StaffMember[];
      gallery: GalleryPhoto[];
      appointments: AppointmentRecord[];
      stats: { total: number; confirmed: number; completed: number; cancelled: number; revenue: number };
      audits: Array<{ id: number; actor_role: string; action: string; meta_json: string; created_at: string }>;
    }>(`/api/admin/overview${qs ? `?${qs}` : ''}`);
  },

  adminUpdateAppointmentStatus: (id: number, status: AppointmentStatus) =>
    request<{ ok: true }>(`/api/admin/appointments/${id}/status`, {
      method: 'PATCH',
      body: { status },
    }),

  adminCreateService: (payload: Omit<ServiceItem, 'id' | 'sortOrder'>) =>
    request<{ id: number }>('/api/admin/services', { method: 'POST', body: payload }),

  adminUpdateService: (id: number, payload: Omit<ServiceItem, 'id' | 'sortOrder'>) =>
    request<{ ok: true }>(`/api/admin/services/${id}`, { method: 'PUT', body: payload }),

  adminDeleteService: (id: number) =>
    request<{ ok: true }>(`/api/admin/services/${id}`, { method: 'DELETE' }),

  adminCreateStaff: (payload: {
    name: string;
    title: string;
    bio: string;
    photoUrl: string;
    specialties: string[];
    workDays: number[];
    startMin: number;
    endMin: number;
    active: boolean;
  }) => request<{ id: number }>('/api/admin/staff', { method: 'POST', body: payload }),

  adminUpdateStaff: (
    id: number,
    payload: {
      name: string;
      title: string;
      bio: string;
      photoUrl: string;
      specialties: string[];
      workDays: number[];
      startMin: number;
      endMin: number;
      active: boolean;
    }
  ) => request<{ ok: true }>(`/api/admin/staff/${id}`, { method: 'PUT', body: payload }),

  adminUploadImage: (dataBase64: string) =>
    request<{ url: string }>('/api/admin/upload-image', {
      method: 'POST',
      body: { dataBase64 },
    }),

  adminAddGalleryPhoto: (payload: {
    url: string;
    caption: string;
    category: string;
    isHero?: boolean;
  }) => request<{ id: number }>('/api/admin/gallery', { method: 'POST', body: payload }),

  adminSetHeroPhoto: (id: number) =>
    request<{ ok: true }>(`/api/admin/gallery/${id}/hero`, { method: 'PATCH' }),

  adminDeleteGalleryPhoto: (id: number) =>
    request<{ ok: true }>(`/api/admin/gallery/${id}`, { method: 'DELETE' }),

  adminUpdateConfig: (config: BusinessConfig) =>
    request<{ config: BusinessConfig }>('/api/admin/config', { method: 'PUT', body: config }),

  adminSwitchPreset: (key: SectorPresetKey) =>
    request<{ ok: true; config: BusinessConfig }>(`/api/admin/preset/${key}`, { method: 'POST' }),

  adminChangePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: true }>('/api/admin/password', {
      method: 'PUT',
      body: { currentPassword, newPassword },
    }),
};
