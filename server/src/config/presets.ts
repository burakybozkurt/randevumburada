import type { BusinessConfig, SectorPresetKey } from '../../../shared/types.js';

export interface PresetSeed {
  config: BusinessConfig;
  services: Array<{
    name: string;
    category: string;
    description: string;
    durationMin: number;
    priceTry: number;
  }>;
  staff: Array<{
    name: string;
    title: string;
    bio: string;
    photoUrl: string;
    specialties: string[];
    workDays: number[];
    startMin: number;
    endMin: number;
  }>;
  gallery: Array<{
    url: string;
    caption: string;
    category: string;
    isHero: boolean;
  }>;
  seedReviews: Array<{
    staffIndex: number;
    customerName: string;
    score: number;
    comment: string;
    daysAgo: number;
  }>;
}

export const PRESETS: Record<SectorPresetKey, PresetSeed> = {
  barber: {
    config: {
      presetKey: 'barber',
      businessName: 'Atelier Kara',
      monogram: 'AK',
      tagline: 'Ölçülü kesim, sakin ritüel.',
      heroTitle: 'Özenli kesim,\nsıfır bekleme.',
      heroSubtitle:
        'Beşiktaş’ta randevu odaklı modern erkek berberi. Hizmetini seç, ustanı belirle, telefon doğrulamasıyla saniyeler içinde yerini ayırt.',
      cityDistrict: 'Beşiktaş · İstanbul',
      address: 'Sinanpaşa Mah. Şair Nedim Cad. No:42/A, Beşiktaş / İstanbul',
      phone: '0212 258 44 10',
      instagram: '@atelierkara.ist',
      openTime: '09:30',
      closeTime: '20:30',
      slotIntervalMin: 30,
      cancellationCutoffHours: 2,
      currencySymbol: '₺',
      kvkkSummary:
        'Telefon numaranız yalnızca randevu doğrulama (SMS kodu), hatırlatma ve randevu yönetimi amacıyla 6698 sayılı KVKK kapsamında şifreli olarak işlenir; üçüncü taraflarla paylaşılmaz.',
      theme: {
        bg: '#F7F5F0',
        surface: '#FFFFFF',
        ink: '#181715',
        muted: '#6E685F',
        accent: '#7A5037',
        accentText: '#FAF8F4',
        border: '#E2DCD2',
        fontDisplay: 'Fraunces',
      },
      terminology: {
        staffSingular: 'Berber',
        staffPlural: 'Ekibimiz',
        studioLabel: 'Salon',
        bookingCta: 'Randevu Al',
      },
    },
    services: [
      {
        name: 'Klasik & Modern Saç Kesimi',
        category: 'Saç',
        description: 'Kişisel yüz hattı analizi, yıkama, makas/makine kesimi ve doğal fön şekillendirme.',
        durationMin: 45,
        priceTry: 650,
      },
      {
        name: 'Skin Fade & Geçişli Kesim',
        category: 'Saç',
        description: 'Sıfırdan yumuşak geçişli hassas fade tekniği, ense temizliği ve mat bitiş.',
        durationMin: 45,
        priceTry: 720,
      },
      {
        name: 'Sakal Tasarımı & Sıcak Havlu',
        category: 'Sakal',
        description: 'Ustura ile hat belirleme, okaliptüs esanslı sıcak havlu kompresi ve bakım yağı.',
        durationMin: 30,
        priceTry: 400,
      },
      {
        name: 'Geleneksel Ustura Tıraşı',
        category: 'Sakal',
        description: 'Çift aşamalı sıcak köpük, ustura tıraşı, soğuk taş ve yatıştırıcı losyon.',
        durationMin: 30,
        priceTry: 450,
      },
      {
        name: 'Saç + Sakal Tam Paket',
        category: 'Paketler',
        description: 'Saç kesimi, sakal tasarımı, çift sıcak havlu ritüeli ve saç yıkama tek seansta.',
        durationMin: 75,
        priceTry: 950,
      },
      {
        name: 'Atelier İmza Bakım Paketi',
        category: 'Paketler',
        description: 'Saç kesimi, sakal şekillendirme, siyah kil maskesi, kaş düzeltme ve kafa masajı.',
        durationMin: 90,
        priceTry: 1250,
      },
      {
        name: 'Yüz Kil Maskesi & Buhar Bakımı',
        category: 'Bakım',
        description: 'Gözenek arındırıcı doğal kil maskesi ve nemlendirici serum uygulaması.',
        durationMin: 30,
        priceTry: 350,
      },
      {
        name: 'Saç Yıkama & Şekillendirme',
        category: 'Bakım',
        description: 'Arındırıcı şampuan, kısa baş masajı ve toplantı/davet öncesi doğal şekillendirme.',
        durationMin: 20,
        priceTry: 280,
      },
    ],
    staff: [
      {
        name: 'Kerem Aydın',
        title: 'Kurucu & Baş Berber',
        bio: '11 yıllık makas kesimi ve klasik form deneyimi. Uzun ve doğal dokulu saç kesimlerinde uzman.',
        photoUrl: '/images/barber/staff-1.jpg',
        specialties: ['Makas Kesimi', 'Klasik Form', 'Sakal Tasarımı'],
        workDays: [0, 1, 2, 3, 4, 5, 6],
        startMin: 9 * 60 + 30,
        endMin: 20 * 60 + 30,
      },
      {
        name: 'Emre Yılmaz',
        title: 'Kıdemli Saç Tasarımcısı',
        bio: 'Modern fade geçişleri ve geometrik hatlarda titiz işçilik. Londra eğitimli modern stil uzmanı.',
        photoUrl: '/images/barber/staff-2.jpg',
        specialties: ['Skin Fade', 'Modern Stil', 'Doku Şekillendirme'],
        workDays: [0, 1, 2, 3, 4, 5, 6],
        startMin: 10 * 60,
        endMin: 20 * 60 + 30,
      },
      {
        name: 'Mert Demir',
        title: 'Sakal & Bakım Uzmanı',
        bio: 'Geleneksel sıcak havlu tıraşı, yüz oranına uygun sakal simetrisi ve cilt bakım ritüelleri.',
        photoUrl: '/images/barber/staff-3.jpg',
        specialties: ['Ustura Tıraşı', 'Sıcak Havlu', 'Cilt Bakımı'],
        workDays: [0, 1, 2, 3, 4, 5, 6],
        startMin: 9 * 60 + 30,
        endMin: 19 * 60 + 30,
      },
    ],
    gallery: [
      {
        url: '/images/barber/hero.jpg',
        caption: 'Gün ışığı alan ana kesim alanı ve traverten tezgahlar',
        category: 'Mekan',
        isHero: true,
      },
      {
        url: '/images/barber/gallery-craft.jpg',
        caption: 'Detaylara odaklanan kişiye özel makas işçiliği',
        category: 'Ustalık',
        isHero: false,
      },
      {
        url: '/images/barber/gallery-tools.jpg',
        caption: 'Her müşteri sonrası sterilize edilen Japon çeliği ekipmanlar',
        category: 'Ekipman',
        isHero: false,
      },
      {
        url: '/images/barber/gallery-lounge.jpg',
        caption: 'Randevu öncesi taze filtre kahve ve sakin bekleme köşesi',
        category: 'Mekan',
        isHero: false,
      },
    ],
    seedReviews: [
      {
        staffIndex: 0,
        customerName: 'Caner T.',
        score: 5,
        comment: 'Kerem Bey saçı yıkayıp keserken her adımı anlatıyor, bekleme sıfır. Tertemiz bir ortam.',
        daysAgo: 4,
      },
      {
        staffIndex: 0,
        customerName: 'Oğuzhan K.',
        score: 5,
        comment: 'Uzun saçta form tutturmak zordur ama ilk seferde tam istediğim gibi oldu.',
        daysAgo: 11,
      },
      {
        staffIndex: 1,
        customerName: 'Burak S.',
        score: 5,
        comment: 'Skin fade geçişi kusursuz. Randevu saatinde koltukta olmak büyük konfor.',
        daysAgo: 3,
      },
      {
        staffIndex: 1,
        customerName: 'Arda M.',
        score: 4,
        comment: 'Çok özenli çalışıyor, dükkan atmosferi gerçekten sakin ve şık.',
        daysAgo: 9,
      },
      {
        staffIndex: 2,
        customerName: 'Selçuk E.',
        score: 5,
        comment: 'Sıcak havlu ve sakal şekillendirme mükemmeldi, kesinlikle tavsiye ederim.',
        daysAgo: 5,
      },
    ],
  },
  nail: {
    config: {
      presetKey: 'nail',
      businessName: 'Vera Nail Atelier',
      monogram: 'VN',
      tagline: 'Minimalist tırnak sanatı ve doğal bakım.',
      heroTitle: 'Zarif dokunuş,\nsakin stüdyo.',
      heroSubtitle:
        'Nişantaşı’nda hijyen ve estetik odaklı butik nail art stüdyosu. Uygulamanı seç, uzmanını belirle, birkaç saniyede randevunu onayla.',
      cityDistrict: 'Nişantaşı · İstanbul',
      address: 'Teşvikiye Mah. Ahmet Fetgari Sok. No:18/B, Şişli / İstanbul',
      phone: '0212 241 88 20',
      instagram: '@veranail.atelier',
      openTime: '10:00',
      closeTime: '20:00',
      slotIntervalMin: 30,
      cancellationCutoffHours: 3,
      currencySymbol: '₺',
      kvkkSummary:
        'Telefon numaranız yalnızca SMS doğrulama ve randevu yönetimi amacıyla KVKK kapsamında şifreli saklanır; reklam veya üçüncü taraflarla paylaşılmaz.',
      theme: {
        bg: '#FAF8F4',
        surface: '#FFFFFF',
        ink: '#1E1D1B',
        muted: '#736E67',
        accent: '#647360',
        accentText: '#FAF8F4',
        border: '#E6E1D8',
        fontDisplay: 'Cormorant Garamond',
      },
      terminology: {
        staffSingular: 'Nail Artist',
        staffPlural: 'Sanatçılarımız',
        studioLabel: 'Stüdyo',
        bookingCta: 'Randevu Al',
      },
    },
    services: [
      {
        name: 'Rus Manikürü (Kuru Manikür)',
        category: 'Manikür',
        description: 'Kütikül derin temizliği, tırnak formu düzenleme ve besleyici yağ masajı.',
        durationMin: 45,
        priceTry: 600,
      },
      {
        name: 'Kalıcı Oje & Rus Manikürü',
        category: 'Kalıcı & Jel',
        description: 'Kuru manikür sonrası ince yapılı baz ve seçtiğiniz renkte uzun ömürlü kalıcı oje.',
        durationMin: 60,
        priceTry: 850,
      },
      {
        name: 'Doğal Jel Güçlendirme (BIAB)',
        category: 'Kalıcı & Jel',
        description: 'Kırılgan tırnaklar için doğal süt tonlarında builder gel güçlendirme.',
        durationMin: 75,
        priceTry: 1100,
      },
      {
        name: 'Minimalist Micro Nail Art',
        category: 'Nail Art',
        description: 'İnce altın varak, mikro french veya soyut çizgi tasarımı (10 tırnak).',
        durationMin: 30,
        priceTry: 350,
      },
      {
        name: 'Protez Tırnak & Şekillendirme',
        category: 'Kalıcı & Jel',
        description: 'Kişiye özel uzunluk ve badem/kare form ile doğal görünümlü protez uygulama.',
        durationMin: 90,
        priceTry: 1550,
      },
      {
        name: 'Spa Pedikür & Kalıcı Oje',
        category: 'Bakım',
        description: 'Aromatik tuz banyosu, topuk bakımı, manikür tekniği ve kalıcı oje.',
        durationMin: 60,
        priceTry: 1050,
      },
      {
        name: 'Hassas Kalıcı Oje Çıkarma & Bakım',
        category: 'Bakım',
        description: 'Tırnak plağına zarar vermeden çıkarma, keratin serumu ve parlatma.',
        durationMin: 30,
        priceTry: 300,
      },
    ],
    staff: [
      {
        name: 'Selin Kaya',
        title: 'Kurucu & Baş Nail Artist',
        bio: 'Minimalist çizgi tasarımları, ince french ve doğal jel mimarisi üzerine 8 yıllık uzmanlık.',
        photoUrl: '/images/nail/staff-1.jpg',
        specialties: ['Micro Nail Art', 'BIAB Jel', 'Rus Manikürü'],
        workDays: [0, 1, 2, 3, 4, 5, 6],
        startMin: 10 * 60,
        endMin: 20 * 60,
      },
      {
        name: 'Defne Arslan',
        title: 'Kıdemli Manikür & Protez Uzmanı',
        bio: 'Hassas tırnak bakımı, medikal seviye sterilizasyon ve doğal formlu protez tırnak uzmanı.',
        photoUrl: '/images/nail/staff-2.jpg',
        specialties: ['Protez Tırnak', 'Kalıcı Oje', 'Spa Pedikür'],
        workDays: [0, 1, 2, 3, 4, 5, 6],
        startMin: 10 * 60,
        endMin: 19 * 60 + 30,
      },
    ],
    gallery: [
      {
        url: '/images/nail/hero.jpg',
        caption: 'Gün ışığı alan traverten manikür masamız ve sakin bekleme alanı',
        category: 'Stüdyo',
        isHero: true,
      },
      {
        url: '/images/nail/gallery-manicure.jpg',
        caption: 'Süt tonu baz üzerine mikro altın çizgi nail art uygulaması',
        category: 'Nail Art',
        isHero: false,
      },
      {
        url: '/images/nail/gallery-polish.jpg',
        caption: 'Organik bakım yağları ve küratörlüğünü yaptığımız nötr renk paleti',
        category: 'Ürünler',
        isHero: false,
      },
    ],
    seedReviews: [
      {
        staffIndex: 0,
        customerName: 'Zeynep Ö.',
        score: 5,
        comment: 'Selin’in mikro french işçiliği inanılmaz temiz, 4 hafta hiç bozulmadan kaldı.',
        daysAgo: 2,
      },
      {
        staffIndex: 0,
        customerName: 'Elif A.',
        score: 5,
        comment: 'Sterilizasyon ve sakinlik açısından İstanbul’daki en iyi stüdyo.',
        daysAgo: 7,
      },
      {
        staffIndex: 1,
        customerName: 'Melis D.',
        score: 5,
        comment: 'Defne Hanım çok nazik ve titiz, tırnaklarım hiç incelmeden güçlendi.',
        daysAgo: 5,
      },
    ],
  },
};
