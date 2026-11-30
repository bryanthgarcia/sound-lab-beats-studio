import fs from 'node:fs';
import path from 'node:path';
import type {
  AccountRecoveryRequest,
  AuditLogEntry,
  CategoryItem,
  CompanyContactConfig,
  EmailLogEntry,
  EmailPreferences,
  FeedPost,
  FeedReport,
  GenreItem,
  ManualBadgeTier,
  MusicProduct,
  OrderRecord,
  OwnerCreatorProfile,
  OwnerPayoutMethod,
  OwnerWalletMovement,
  OwnerWithdrawalRequest,
  PaymentTransaction,
  PayoutMethod,
  PlatformSettings,
  PrivateMessage,
  SellerPlanConfig,
  SupportReport,
  TwoFactorMethod,
  UserAccount,
  UserNotification,
  VendorApplication,
  VendorPlanPurchase,
  VendorProfile,
  WalletMovement,
  WithdrawalRequest,
} from '../src/types.ts';
import {
  normalizeSellerPlanTier,
  resolveCommercialPrivileges,
} from './privileges.ts';

export interface OtpChallengeState {
  id: string;
  purpose:
    | 'password-recovery'
    | 'verify-email'
    | 'verify-phone'
    | 'change-email'
    | 'change-phone'
    | 'login-2fa'
    | 'setup-2fa';
  channel: 'email' | 'sms';
  targetValue: string;
  codeHash: string;
  expiresAt: number;
  resendAvailableAt: number;
  attempts: number;
  maxAttempts: number;
  consumedAt?: number | null;
  pendingPayload?: Record<string, string>;
}

export interface StoredUser extends UserAccount {
  passwordHash: string | null;
  recoveryCodeHash?: string | null;
  recoveryExpiresAt?: number | null;
  passwordResetTokenHash?: string | null;
  passwordResetExpiresAt?: number | null;
  emailVerificationTokenId?: string | null;
  twoFactorEnabled?: boolean;
  twoFactorMethod?: TwoFactorMethod | null;
  twoFactorSecret?: string | null;
  twoFactorPendingSecret?: string | null;
  twoFactorPendingMethod?: TwoFactorMethod | null;
  twoFactorRecoveryHashes?: string[];
  otpChallenges?: Record<string, OtpChallengeState | null>;
  otpSendHistory?: number[];
  tokenVersion?: number;
}

export interface StoredDigitalFileMeta {
  productId: string;
  fileName: string;
  mimeType: string;
  storedFileName: string;
  uploadedAt: string;
}

export interface ServerDatabase {
  ownerPasswordHash: string | null;
  settings: PlatformSettings;
  companyContacts: CompanyContactConfig;
  ownerProfile: OwnerCreatorProfile;
  sellerPlans: SellerPlanConfig[];
  categories: CategoryItem[];
  genres: GenreItem[];
  users: StoredUser[];
  vendors: VendorProfile[];
  applications: VendorApplication[];
  products: MusicProduct[];
  orders: OrderRecord[];
  paymentTransactions: PaymentTransaction[];
  planPurchases: VendorPlanPurchase[];
  payoutMethods: PayoutMethod[];
  withdrawals: WithdrawalRequest[];
  walletMovements: WalletMovement[];
  ownerWalletMovements: OwnerWalletMovement[];
  ownerPayoutMethods: OwnerPayoutMethod[];
  ownerWithdrawals: OwnerWithdrawalRequest[];
  emailLogs: EmailLogEntry[];
  auditLogs: AuditLogEntry[];
  digitalFiles: Record<string, StoredDigitalFileMeta>;
  supportReports: SupportReport[];
  follows: Array<{
    id: string;
    followerUserId: string;
    targetUserId?: string;
    targetVendorId?: string;
    createdAt: string;
  }>;
  messages: PrivateMessage[];
  feedPosts: FeedPost[];
  feedReports: FeedReport[];
  notifications: UserNotification[];
  accountRecoveryRequests: AccountRecoveryRequest[];
}

export const DEFAULT_EMAIL_PREFERENCES: EmailPreferences = {
  marketingNews: true,
  featuredProducts: true,
  platformUpdates: true,
  promotions: true,
};

export function createDefaultSellerPlans(): SellerPlanConfig[] {
  return [
    {
      tier: 'FREE',
      name: 'FREE',
      description: 'Plan inicial gratuito para publicar tu catálogo y empezar a vender.',
      oneTimePriceByCurrency: { COP: 0, MXN: 0, USD: 0, EUR: 0 },
      commissionRate: 15,
      active: true,
      benefits: [
        'Publicación de beats, letras, canciones y servicios',
        'Billetera separada por moneda (COP, MXN, USD, EUR)',
        'Comisión de plataforma configurable sobre ventas',
      ],
      limitsAndConditions:
        'Aplica comisión estándar de plataforma sobre cada venta. No incluye exención de comisiones ni prioridad en revisiones.',
    },
    {
      tier: 'BASIC',
      name: 'BASIC',
      description: 'Pago único para reducir la comisión de Sound Lab Beats en cada venta.',
      oneTimePriceByCurrency: { COP: 79000, MXN: 390, USD: 19, EUR: 18 },
      commissionRate: 8,
      active: true,
      benefits: [
        'Pago único sin suscripciones recurrentes',
        'Comisión reducida en todas tus ventas',
        'Prioridad en revisión y verificación de cuenta',
      ],
      limitsAndConditions:
        'Pago único definitivo (no recurrente). Las comisiones de pasarelas bancarias/procesadores e impuestos aplicables son independientes.',
    },
    {
      tier: 'PRO',
      name: 'PRO',
      description: 'Pago único profesional con 0% de comisión de Sound Lab Beats.',
      oneTimePriceByCurrency: { COP: 199000, MXN: 990, USD: 49, EUR: 45 },
      commissionRate: 0,
      active: true,
      benefits: [
        'Pago único sin renovaciones mensuales ni anuales',
        '0% de comisión de Sound Lab Beats en tus ventas',
        'Conservas el 100% neto del valor configurado de tus productos',
      ],
      limitsAndConditions:
        'Pago único con 0% de comisión de plataforma Sound Lab Beats; no exime tarifas propias de pasarelas (Wompi, Stripe, PayPal) ni retenciones legales.',
    },
    {
      tier: 'ENTERPRISE',
      name: 'ENTERPRISE',
      description: 'Pago único para estudios, productoras y vendedores de mayor escala con 0% de comisión.',
      oneTimePriceByCurrency: { COP: 499000, MXN: 2490, USD: 119, EUR: 110 },
      commissionRate: 0,
      active: true,
      benefits: [
        'Pago único definitivo para sellos y estudios musicales',
        '0% de comisión de Sound Lab Beats en todo tu catálogo',
        'Soporte comercial prioritario y gestión de retiros de alto volumen',
      ],
      limitsAndConditions:
        'Pago único para estudios y productoras con 0% de comisión de Sound Lab Beats. Tarifas externas de procesador de pago e impuestos aplican según jurisdicción.',
    },
  ];
}

export function createDefaultCompanyContacts(): CompanyContactConfig {
  return {
    commercialName: 'Sound Lab Beats',
    mainStudioName: '',
    customerServiceEmail: '',
    technicalSupportEmail: '',
    phone: '',
    whatsapp: '',
    productionLine: '',
    mainStudioAddress: '',
    city: '',
    departmentOrState: '',
    country: 'Colombia',
    postalCode: '',
    businessHours: '',
    socialLinks: [],
    websiteUrl: '',
    visibility: {
      commercialName: true,
      mainStudioName: true,
      customerServiceEmail: true,
      technicalSupportEmail: true,
      phone: true,
      whatsapp: true,
      productionLine: true,
      address: false,
      cityState: true,
      countryPostal: true,
      businessHours: true,
      socialLinks: true,
      websiteUrl: true,
    },
    updatedAt: '',
  };
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const DELIVERABLES_DIR = path.resolve(DATA_DIR, 'deliverables');
export const FEED_MEDIA_DIR = path.resolve(DATA_DIR, 'feed-media');
export const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
const DB_FILE = path.resolve(DATA_DIR, 'soundlab-store.json');

const COVER_ASSETS = {
  urban: '/src/assets/images/cover_beat_urban_1795971679007.jpg',
  synth: '/src/assets/images/cover_beat_synth_1795971680166.jpg',
  lyrics: '/src/assets/images/cover_lyrics_notebook_1795971680421.jpg',
  vocal: '/src/assets/images/cover_full_song_vocal_1795971680962.jpg',
  mastering: '/src/assets/images/cover_custom_mastering_1795971681507.jpg',
  hero: '/src/assets/images/hero_recording_studio_1795971679266.jpg',
};

function createInitialDatabase(): ServerDatabase {
  const categories: CategoryItem[] = [
    {
      id: 'cat-1',
      name: 'Beats instrumentales',
      subtitle: 'Instrumentales listas en WAV, MP3 y stems multipista.',
      active: true,
    },
    {
      id: 'cat-2',
      name: 'Letras de canciones',
      subtitle: 'Composiciones originales con guía melódica de referencia.',
      active: true,
    },
    {
      id: 'cat-3',
      name: 'Canciones completas',
      subtitle: 'Obras integrales con instrumental, letra y arreglos vocales.',
      active: true,
    },
    {
      id: 'cat-4',
      name: 'Composiciones personalizadas',
      subtitle: 'Creación musical exclusiva pensada para tu proyecto artístico.',
      active: true,
    },
    {
      id: 'cat-5',
      name: 'Servicios de composición',
      subtitle: 'Top-line, coros, métricas y desarrollo lírico profesional.',
      active: true,
    },
    {
      id: 'cat-6',
      name: 'Servicios de producción musical',
      subtitle: 'Arreglos, diseño sonoro, dirección vocal y producción completa.',
      active: true,
    },
    {
      id: 'cat-7',
      name: 'Servicios personalizados',
      subtitle: 'Mezcla analógica, masterización, grabación y edición vocal.',
      active: true,
    },
    {
      id: 'cat-8',
      name: 'Otros productos digitales',
      subtitle: 'Librerías de drums, presets, loops y recursos de estudio.',
      active: true,
    },
  ];

  const genreNames = [
    'Reggaetón',
    'Trap',
    'Rap',
    'Boom bap',
    'R&B',
    'Soul',
    'Vallenato',
    'Champeta',
    'Salsa',
    'Cumbia',
    'Merengue',
    'Afrobeat',
    'Pop',
    'Rock',
    'Electrónica',
    'Otros géneros musicales',
  ];

  const genres: GenreItem[] = genreNames.map((name, idx) => ({
    id: `gen-${idx + 1}`,
    name,
    active: true,
  }));

  const users: StoredUser[] = [
    {
      id: 'usr-owner',
      name: 'Bryanth García',
      artistAlias: 'BRYANTH GARCIA',
      email: 'bryansmithgarciavargas@gmail.com',
      role: 'OWNER',
      country: 'Colombia',
      city: 'Medellín',
      status: 'activo',
      joinedAt: '2026-01-10',
      passwordHash: 'ea996265ce04d0c1259c0ac83670a531:aed6654450c863ebc5916d52a7936783700b7cb7726086e3fffa7f86c213488f20d22be25eb65b85dd27869f27b949213045dd6f8b799bd2b5de3f8166d886e3',
    },
  ];

  const vendors: VendorProfile[] = [
    {
      id: 'ven-owner',
      userId: 'usr-owner',
      producerName: 'BRYANTH GARCIA',
      isOwnerAccount: true,
      specialty: 'Dirección Musical, Producción & Composiciones Oficiales',
      country: 'Colombia',
      city: 'Medellín',
      bio: '',
      avatarUrl: COVER_ASSETS.vocal,
      coverUrl: COVER_ASSETS.hero,
      genres: ['Reggaetón', 'Trap', 'R&B', 'Pop'],
      socialLinks: [],
      publicContactEmail: '',
      publicContactPhone: '',
      showPublicContact: false,
      customCommissionRate: 0,
      status: 'aprobado',
      joinedAt: '2026-01-10',
    },
  ];

  const applications: VendorApplication[] = [];

  const products: MusicProduct[] = [];

  const orders: OrderRecord[] = [];

  const walletMovements: WalletMovement[] = [];

  return {
    ownerPasswordHash: 'ea996265ce04d0c1259c0ac83670a531:aed6654450c863ebc5916d52a7936783700b7cb7726086e3fffa7f86c213488f20d22be25eb65b85dd27869f27b949213045dd6f8b799bd2b5de3f8166d886e3',
    settings: {
      globalCommissionRate: 10,
      ownerCommissionRate: 0,
      colombiaCurrency: 'COP',
      internationalCurrency: 'USD',
      autoApproveVendorProducts: true,
      referenceExchangeRateCOPPerUSD: null,
      platformContactEmail: '',
      platformPhone: '',
      platformLocation: '',
    },
    companyContacts: createDefaultCompanyContacts(),
    ownerProfile: {
      artistName: 'BRYANTH GARCIA',
      title: 'Artista Musical · Creador y Propietario de Sound Lab Beats',
      avatarUrl: COVER_ASSETS.vocal,
      coverUrl: COVER_ASSETS.hero,
      bio: '',
      artistPresentation: '',
      founderPresentation: '',
      socialLinks: [],
      projectLinks: [],
      publicContactEmail: '',
    },
    sellerPlans: createDefaultSellerPlans(),
    categories,
    genres,
    users: users.map((u) => ({
      ...u,
      emailVerified: u.role === 'OWNER',
      emailPreferences: { ...DEFAULT_EMAIL_PREFERENCES },
      twoFactorEnabled: false,
      tokenVersion: 1,
    })),
    vendors: vendors.map((v) => ({
      ...v,
      paidPlanTier: v.isOwnerAccount ? 'ENTERPRISE' : 'FREE',
      planTier: v.isOwnerAccount ? 'ENTERPRISE' : 'FREE',
      identityVerificationStatus: v.isOwnerAccount ? 'verificado' : 'no_verificado',
    })),
    applications,
    products,
    orders,
    paymentTransactions: [],
    planPurchases: [],
    payoutMethods: [],
    withdrawals: [],
    walletMovements,
    ownerWalletMovements: [],
    ownerPayoutMethods: [],
    ownerWithdrawals: [],
    emailLogs: [],
    auditLogs: [],
    digitalFiles: {},
    supportReports: [],
    follows: [],
    messages: [],
    feedPosts: [],
    feedReports: [],
    notifications: [],
    accountRecoveryRequests: [],
  };
}

export interface FollowRelationItem {
  id: string;
  userId: string;
  vendorId?: string;
  name: string;
  artistAlias: string;
  producerName: string;
  avatarUrl?: string;
  role: string;
  specialty?: string;
  country: string;
  city: string;
  planTier?: string;
  manualBadgeTier?: ManualBadgeTier;
  isOwnerAccount: boolean;
  isFollowing?: boolean;
}

export function computeUserFollowStats(
  targetUserId: string,
  db = getDb(),
  currentAuthUserId?: string
) {
  const follows = db.follows || [];
  const followers: FollowRelationItem[] = [];
  const following: FollowRelationItem[] = [];

  // Find vendor if target is a vendor or owner
  const targetVendor = db.vendors.find(
    (v) => v.userId === targetUserId || (targetUserId === 'usr-owner' && v.isOwnerAccount)
  );

  // Incoming follows (people following targetUserId)
  const incoming = follows.filter((f) => {
    if (f.targetUserId && f.targetUserId === targetUserId) return true;
    if (targetVendor && f.targetVendorId && f.targetVendorId === targetVendor.id) return true;
    return false;
  });

  for (const rel of incoming) {
    const followerUser = db.users.find((u) => u.id === rel.followerUserId);
    if (!followerUser) continue;
    const followerVendor = db.vendors.find((v) => v.userId === followerUser.id);
    const isOwner = followerUser.role === 'OWNER' || Boolean(followerVendor?.isOwnerAccount);
    const manualBadgeTier: ManualBadgeTier =
      followerUser.manualBadgeTier !== undefined
        ? followerUser.manualBadgeTier
        : (followerVendor?.manualBadgeTier ?? null);
    const privs = resolveCommercialPrivileges({
      role: followerUser.role,
      isOwnerAccount: isOwner,
      paidPlanTier: followerVendor?.paidPlanTier ?? followerVendor?.planTier,
      manualBadgeTier,
      sellerPlans: db.sellerPlans,
      globalCommissionRate: db.settings.globalCommissionRate,
    });

    const isFollowing = currentAuthUserId
      ? follows.some(
          (f) =>
            f.followerUserId === currentAuthUserId &&
            (f.targetUserId === followerUser.id ||
              (followerVendor && f.targetVendorId === followerVendor.id))
        )
      : false;

    followers.push({
      id: rel.id,
      userId: followerUser.id,
      vendorId: followerVendor?.id,
      name: followerUser.name,
      artistAlias: followerUser.artistAlias || followerUser.name,
      producerName: followerVendor?.producerName || followerUser.artistAlias || followerUser.name,
      avatarUrl: followerVendor?.avatarUrl || followerUser.avatarUrl,
      role: followerUser.role,
      specialty:
        followerVendor?.specialty ||
        (isOwner ? 'Creador & Propietario' : 'Artista / Comprador'),
      country: followerVendor?.country || followerUser.country || 'Colombia',
      city: followerVendor?.city || followerUser.city || 'Medellín',
      planTier: privs.effectivePlanTier,
      manualBadgeTier,
      isOwnerAccount: isOwner,
      isFollowing,
    });
  }

  // Outgoing follows (people targetUserId is following)
  const outgoing = follows.filter((f) => f.followerUserId === targetUserId);
  for (const rel of outgoing) {
    let destUser = rel.targetUserId
      ? db.users.find((u) => u.id === rel.targetUserId)
      : undefined;
    let destVendor = rel.targetVendorId
      ? db.vendors.find((v) => v.id === rel.targetVendorId)
      : undefined;

    const currentDestVendor = destVendor;
    if (!destUser && currentDestVendor) {
      const vendorUserId = currentDestVendor.userId;
      destUser = db.users.find((u) => u.id === vendorUserId);
    }
    const currentDestUser = destUser;
    if (!destVendor && currentDestUser) {
      const userId = currentDestUser.id;
      destVendor = db.vendors.find((v) => v.userId === userId);
    }

    if (!destUser) continue;
    const isOwner = destUser.role === 'OWNER' || Boolean(destVendor?.isOwnerAccount);
    const manualBadgeTier: ManualBadgeTier =
      destUser.manualBadgeTier !== undefined
        ? destUser.manualBadgeTier
        : (destVendor?.manualBadgeTier ?? null);
    const privs = resolveCommercialPrivileges({
      role: destUser.role,
      isOwnerAccount: isOwner,
      paidPlanTier: destVendor?.paidPlanTier ?? destVendor?.planTier,
      manualBadgeTier,
      sellerPlans: db.sellerPlans,
      globalCommissionRate: db.settings.globalCommissionRate,
    });

    const resolvedDestUserId = destUser.id;
    const resolvedDestVendorId = destVendor?.id;

    const isFollowing = currentAuthUserId
      ? follows.some(
          (f) =>
            f.followerUserId === currentAuthUserId &&
            (f.targetUserId === resolvedDestUserId ||
              (resolvedDestVendorId && f.targetVendorId === resolvedDestVendorId))
        )
      : false;

    following.push({
      id: rel.id,
      userId: destUser.id,
      vendorId: destVendor?.id,
      name: destUser.name,
      artistAlias: destUser.artistAlias || destUser.name,
      producerName: destVendor?.producerName || destUser.artistAlias || destUser.name,
      avatarUrl: destVendor?.avatarUrl || destUser.avatarUrl,
      role: destUser.role,
      specialty:
        destVendor?.specialty ||
        (isOwner ? 'Creador & Propietario' : 'Artista / Comprador'),
      country: destVendor?.country || destUser.country || 'Colombia',
      city: destVendor?.city || destUser.city || 'Medellín',
      planTier: privs.effectivePlanTier,
      manualBadgeTier,
      isOwnerAccount: isOwner,
      isFollowing,
    });
  }

  const isFollowing = currentAuthUserId
    ? follows.some(
        (f) =>
          f.followerUserId === currentAuthUserId &&
          (f.targetUserId === targetUserId ||
            (targetVendor && f.targetVendorId === targetVendor.id))
      )
    : false;

  return {
    followersCount: followers.length,
    followingCount: following.length,
    followers,
    following,
    isFollowing,
  };
}

export function computeVendorFollowStats(
  vendorId: string,
  db = getDb(),
  currentAuthUserId?: string
) {
  const vendor = db.vendors.find((v) => v.id === vendorId);
  const targetUserId = vendor ? vendor.userId : vendorId;
  return computeUserFollowStats(targetUserId, db, currentAuthUserId);
}

let cachedDb: ServerDatabase | null = null;

export function ensureStorageDirs() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DELIVERABLES_DIR)) {
    fs.mkdirSync(DELIVERABLES_DIR, { recursive: true });
  }
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
  if (!fs.existsSync(FEED_MEDIA_DIR)) {
    fs.mkdirSync(FEED_MEDIA_DIR, { recursive: true });
  }
}

export function getDb(): ServerDatabase {
  if (cachedDb) return cachedDb;
  ensureStorageDirs();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as ServerDatabase;
      // Non-destructive additive normalization for 4 currencies, payments, plans, contacts & audit
      if (!Array.isArray(parsed.supportReports)) {
        parsed.supportReports = [];
      }
      if (!Array.isArray(parsed.sellerPlans) || parsed.sellerPlans.length === 0) {
        parsed.sellerPlans = createDefaultSellerPlans();
      }
      if (!parsed.companyContacts) {
        parsed.companyContacts = createDefaultCompanyContacts();
      }
      if (!Array.isArray(parsed.paymentTransactions)) parsed.paymentTransactions = [];
      if (!Array.isArray(parsed.planPurchases)) parsed.planPurchases = [];
      if (!Array.isArray(parsed.ownerWalletMovements)) parsed.ownerWalletMovements = [];
      if (!Array.isArray(parsed.ownerPayoutMethods)) parsed.ownerPayoutMethods = [];
      if (!Array.isArray(parsed.ownerWithdrawals)) parsed.ownerWithdrawals = [];
      if (!Array.isArray(parsed.emailLogs)) parsed.emailLogs = [];
      if (!Array.isArray(parsed.auditLogs)) parsed.auditLogs = [];
      if (!Array.isArray(parsed.follows)) parsed.follows = [];
      if (!Array.isArray(parsed.messages)) parsed.messages = [];
      if (!Array.isArray(parsed.feedPosts)) parsed.feedPosts = [];
      if (!Array.isArray(parsed.feedReports)) parsed.feedReports = [];
      if (!Array.isArray(parsed.notifications)) parsed.notifications = [];
      if (!Array.isArray(parsed.accountRecoveryRequests)) parsed.accountRecoveryRequests = [];

      if (!parsed.ownerPasswordHash) {
        parsed.ownerPasswordHash = 'ea996265ce04d0c1259c0ac83670a531:aed6654450c863ebc5916d52a7936783700b7cb7726086e3fffa7f86c213488f20d22be25eb65b85dd27869f27b949213045dd6f8b799bd2b5de3f8166d886e3';
      }
      const envOwnerEmail = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
      if (Array.isArray(parsed.users)) {
        for (const u of parsed.users) {
          if ((u.role as string) === 'propietario') {
            u.role = 'OWNER';
          }
          if (u.role === 'OWNER') {
            if (envOwnerEmail) {
              u.email = envOwnerEmail;
            }
            if (!u.passwordHash) {
              u.passwordHash = parsed.ownerPasswordHash;
            }
          }
          if (typeof u.emailVerified !== 'boolean') {
            u.emailVerified = u.role === 'OWNER';
          }
          if (typeof u.phoneVerified !== 'boolean') {
            u.phoneVerified = false;
          }
          if (!u.emailPreferences) {
            u.emailPreferences = { ...DEFAULT_EMAIL_PREFERENCES };
          }
          if (typeof u.tokenVersion !== 'number') {
            u.tokenVersion = 1;
          }
          if (u.twoFactorEnabled && !u.twoFactorMethod) {
            u.twoFactorMethod = 'totp';
          }
        }
      }
      if (Array.isArray(parsed.vendors)) {
        for (const v of parsed.vendors) {
          const linkedUser = parsed.users?.find((u) => u.id === v.userId);
          if (!v.paidPlanTier) {
            v.paidPlanTier = v.isOwnerAccount
              ? 'ENTERPRISE'
              : normalizeSellerPlanTier(v.planTier);
          }
          const manualBadge =
            linkedUser?.manualBadgeTier !== undefined
              ? linkedUser.manualBadgeTier
              : v.manualBadgeTier;
          const privs = resolveCommercialPrivileges({
            role: linkedUser?.role,
            isOwnerAccount: v.isOwnerAccount,
            paidPlanTier: v.paidPlanTier,
            manualBadgeTier: manualBadge,
            customCommissionRate: v.customCommissionRate,
            sellerPlans: parsed.sellerPlans,
            globalCommissionRate: parsed.settings?.globalCommissionRate,
          });
          v.planTier = privs.effectivePlanTier;
          if (!v.identityVerificationStatus) {
            v.identityVerificationStatus = v.isOwnerAccount
              ? 'verificado'
              : 'no_verificado';
          }
        }
      }
      if (Array.isArray(parsed.orders)) {
        for (const o of parsed.orders) {
          o.currencyTotals = {
            COP: Number(o.currencyTotals?.COP || 0),
            MXN: Number(o.currencyTotals?.MXN || 0),
            USD: Number(o.currencyTotals?.USD || 0),
            EUR: Number(o.currencyTotals?.EUR || 0),
          };
        }
      }
      cachedDb = parsed;
      return cachedDb;
    } catch (err) {
      // CRITICAL DATA PROTECTION: Never overwrite an existing database file on parse error.
      const corruptBackup = path.join(BACKUPS_DIR, `soundlab-store-corrupt-${Date.now()}.json`);
      try {
        fs.copyFileSync(DB_FILE, corruptBackup);
      } catch {
        // Ignore backup copy error
      }
      console.error('[Sound Lab Beats] Error crítico leyendo soundlab-store.json. Archivo preservado en:', corruptBackup, err);
      throw new Error('No se pudo cargar la base de datos existente. El archivo original fue protegido sin sobrescribirse.');
    }
  }
  cachedDb = createInitialDatabase();
  saveDb(cachedDb);
  return cachedDb;
}

export function saveDb(db: ServerDatabase) {
  ensureStorageDirs();
  cachedDb = db;
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}
