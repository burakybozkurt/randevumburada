export type SectorPresetKey = 'barber' | 'nail';

export type AppointmentStatus = 'confirmed' | 'completed' | 'cancelled' | 'no_show';

export interface ThemeConfig {
  bg: string;
  surface: string;
  ink: string;
  muted: string;
  accent: string;
  accentText: string;
  border: string;
  fontDisplay: 'Fraunces' | 'Cormorant Garamond';
}

export interface TerminologyConfig {
  staffSingular: string;
  staffPlural: string;
  studioLabel: string;
  bookingCta: string;
}

export interface BusinessConfig {
  presetKey: SectorPresetKey;
  businessName: string;
  monogram: string;
  tagline: string;
  heroTitle: string;
  heroSubtitle: string;
  cityDistrict: string;
  address: string;
  phone: string;
  instagram: string;
  openTime: string; // HH:MM
  closeTime: string; // HH:MM
  slotIntervalMin: number;
  cancellationCutoffHours: number;
  currencySymbol: string;
  kvkkSummary: string;
  theme: ThemeConfig;
  terminology: TerminologyConfig;
}

export interface ServiceItem {
  id: number;
  name: string;
  category: string;
  description: string;
  durationMin: number;
  priceTry: number;
  sortOrder: number;
  active: boolean;
}

export interface StaffReview {
  id: number;
  staffId: number;
  customerName: string;
  score: number;
  comment: string;
  createdAt: string;
}

export interface StaffMember {
  id: number;
  name: string;
  title: string;
  bio: string;
  photoUrl: string;
  specialties: string[];
  workDays: number[]; // 0 = Sun, 1 = Mon ... 6 = Sat
  startMin: number; // minutes from midnight
  endMin: number;
  sortOrder: number;
  active: boolean;
  ratingAvg: number;
  ratingCount: number;
  recentReviews: StaffReview[];
}

export interface GalleryPhoto {
  id: number;
  url: string;
  caption: string;
  category: string;
  sortOrder: number;
  isHero: boolean;
}

export interface StorefrontData {
  config: BusinessConfig;
  services: ServiceItem[];
  staff: StaffMember[];
  gallery: GalleryPhoto[];
  smsMode: 'mock' | 'live';
  todayDate: string;
}

export interface TimeSlot {
  startMin: number;
  endMin: number;
  label: string; // HH:MM
  period: 'morning' | 'afternoon' | 'evening';
  availableStaffIds: number[];
}

export interface AvailabilityResponse {
  date: string;
  totalDurationMin: number;
  slots: TimeSlot[];
}

export interface BookedServiceSnapshot {
  id: number;
  name: string;
  durationMin: number;
  priceTry: number;
}

export interface AppointmentRecord {
  id: number;
  referenceCode: string;
  customerName: string;
  phoneMasked: string;
  phoneFull?: string; // Admin only
  staffId: number;
  staffName: string;
  staffTitle: string;
  staffPhotoUrl: string;
  appointmentDate: string; // YYYY-MM-DD
  startMin: number;
  endMin: number;
  startLabel: string;
  endLabel: string;
  totalDurationMin: number;
  totalPriceTry: number;
  services: BookedServiceSnapshot[];
  notes: string;
  status: AppointmentStatus;
  createdAt: string;
  canCancel: boolean;
  canReschedule: boolean;
  canRate: boolean;
  hasRated: boolean;
  ratingScore?: number;
}

export interface CustomerSessionData {
  authenticated: boolean;
  phoneMasked?: string;
  customerName?: string;
  appointments: AppointmentRecord[];
  lastBookingTemplate?: {
    staffId: number;
    serviceIds: number[];
  };
}
