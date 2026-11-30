export type CurrencyCode = 'COP' | 'MXN' | 'USD' | 'EUR';

export type LanguageCode = 'es' | 'en' | 'pt';

export type RegionGroup =
  | 'Norteamérica'
  | 'Centroamérica'
  | 'Caribe'
  | 'Sudamérica'
  | 'España';

export type PaymentProvider = 'wompi' | 'stripe' | 'paypal';

export type PaymentStatus =
  | 'creado'
  | 'pendiente'
  | 'aprobado'
  | 'rechazado'
  | 'cancelado'
  | 'reembolsado'
  | 'disputado';

export type SellerPlanTier = 'FREE' | 'BASIC' | 'PRO' | 'ENTERPRISE';

export interface EmailPreferences {
  marketingNews: boolean;
  featuredProducts: boolean;
  platformUpdates: boolean;
  promotions: boolean;
}

export interface EmailLogEntry {
  id: string;
  recipient: string;
  eventType: string;
  category: 'seguridad' | 'compras' | 'vendedores' | 'novedades';
  subject: string;
  status: 'enviado' | 'fallido' | 'no_configurado';
  messageId?: string;
  errorMessage?: string;
  createdAt: string;
}

export interface SellerPlanConfig {
  tier: SellerPlanTier;
  name: string;
  description: string;
  oneTimePriceByCurrency: Record<CurrencyCode, number>;
  commissionRate: number;
  active: boolean;
  benefits: string[];
  limitsAndConditions?: string;
}

export interface VendorPlanPurchase {
  id: string;
  vendorId: string;
  userId: string;
  vendorName: string;
  tier: SellerPlanTier;
  currency: CurrencyCode;
  amount: number;
  provider: PaymentProvider;
  transactionId: string;
  status: 'pendiente' | 'activado' | 'rechazado' | 'reembolsado';
  activatedAt?: string;
  createdAt: string;
}

export interface PaymentTransaction {
  id: string;
  kind: 'order' | 'seller-plan';
  orderId?: string;
  orderNumber?: string;
  planPurchaseId?: string;
  planTier?: SellerPlanTier;
  provider: PaymentProvider;
  mode: 'test' | 'live';
  providerReference: string;
  providerSessionId?: string;
  providerCaptureId?: string;
  providerEventIds: string[];
  buyerId?: string;
  buyerName: string;
  buyerEmail: string;
  vendorId?: string;
  currency: CurrencyCode;
  amount: number;
  providerFeeEstimate?: number;
  status: PaymentStatus;
  failureReason?: string;
  webhookVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentProviderInfo {
  provider: PaymentProvider;
  name: string;
  configured: boolean;
  webhookConfigured: boolean;
  mode: 'test' | 'live';
  supportedCurrencies: CurrencyCode[];
  payoutApiReady: boolean;
  colombiaNotes: string;
}

export interface OwnerWalletMovement {
  id: string;
  type:
    | 'comision_venta'
    | 'ingreso_plan'
    | 'venta_propia'
    | 'retiro'
    | 'reembolso_ajuste'
    | 'contracargo'
    | 'comision_pasarela';
  concept: string;
  currency: CurrencyCode;
  grossAmount: number;
  feeOrAdjustment: number;
  netAmount: number;
  transactionRef?: string;
  orderNumber?: string;
  vendorName?: string;
  productTitle?: string;
  date: string;
}

export interface OwnerPayoutMethod {
  id: string;
  methodType: 'Bancolombia' | 'Nequi' | 'Daviplata' | 'PayPal' | 'Transferencia Bancaria';
  holderName: string;
  bankName: string;
  accountType: string;
  accountNumberMasked: string;
  country: string;
  currency: CurrencyCode;
  notes?: string;
  updatedAt: string;
}

export interface OwnerWithdrawalRequest {
  id: string;
  amount: number;
  currency: CurrencyCode;
  payoutMethodId: string;
  payoutMethodLabel: string;
  status: 'pendiente' | 'en-revision' | 'aprobado' | 'procesando' | 'completado' | 'rechazado';
  disbursementRef?: string;
  notes?: string;
  requestedAt: string;
  updatedAt: string;
}

export interface CompanyContactVisibility {
  commercialName: boolean;
  mainStudioName: boolean;
  customerServiceEmail: boolean;
  technicalSupportEmail: boolean;
  phone: boolean;
  whatsapp: boolean;
  productionLine: boolean;
  address: boolean;
  cityState: boolean;
  countryPostal: boolean;
  businessHours: boolean;
  socialLinks: boolean;
  websiteUrl: boolean;
}

export interface CompanyContactConfig {
  commercialName: string;
  mainStudioName: string;
  customerServiceEmail: string;
  technicalSupportEmail: string;
  phone: string;
  whatsapp: string;
  productionLine: string;
  mainStudioAddress: string;
  city: string;
  departmentOrState: string;
  country: string;
  postalCode: string;
  businessHours: string;
  socialLinks: SocialLink[];
  websiteUrl: string;
  visibility: CompanyContactVisibility;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  timestamp: string;
}

export interface SupportReport {
  id: string;
  userId?: string;
  reporterName: string;
  reporterEmail: string;
  type: 'problema' | 'soporte';
  category: string;
  subject: string;
  message: string;
  section?: string;
  createdAt: string;
  status: 'abierto' | 'revisado';
}

export type ActiveSection =
  | 'inicio'
  | 'tienda'
  | 'feed'
  | 'guardados'
  | 'vendedores'
  | 'perfil-vendedor'
  | 'perfil-creador'
  | 'perfil-usuario'
  | 'mi-cuenta'
  | 'admin'
  | 'contacto';

export type UserRole = 'comprador' | 'vendedor' | 'admin' | 'OWNER';

export type ProductApprovalStatus = 'aprobado' | 'pendiente' | 'rechazado' | 'pausado';

export type SocialPlatform =
  | 'Instagram'
  | 'YouTube'
  | 'TikTok'
  | 'Facebook'
  | 'Spotify'
  | 'SoundCloud'
  | 'X'
  | 'Otra';

export interface SocialLink {
  id: string;
  platform: SocialPlatform;
  handle: string;
  url: string;
}

export interface ProjectLink {
  id: string;
  title: string;
  platform: string;
  url: string;
}

export interface CategoryItem {
  id: string;
  name: string;
  subtitle: string;
  active: boolean;
}

export interface GenreItem {
  id: string;
  name: string;
  active: boolean;
}

export type ManualBadgeTier =
  | 'owner'
  | 'collaborator'
  | 'enterprise'
  | 'pro'
  | 'basic'
  | 'none'
  | null;

export type TwoFactorMethod = 'totp' | 'email' | 'sms';

export interface CommercialPrivileges {
  effectivePlanTier: SellerPlanTier;
  paidPlanTier: SellerPlanTier;
  unlockedTiers: SellerPlanTier[];
  isOfficialCollaborator: boolean;
  privilegeSource: 'owner' | 'collaborator' | 'manual_badge' | 'paid_plan' | 'free';
  commissionRate: number;
}

export interface AccountRecoveryRequest {
  id: string;
  userId?: string;
  accountIdentifier: string;
  newContactEmail: string;
  newPhoneE164?: string;
  approxJoinedDate: string;
  locationInfo: string;
  verificationEvidence: string;
  additionalNotes?: string;
  status: 'pendiente' | 'aprobada' | 'rechazada';
  reviewerNotes?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface MusicProduct {
  id: string;
  title: string;
  producerId: string;
  producerName: string;
  isOwnerProduct: boolean;
  producerPlanTier?: SellerPlanTier | string;
  producerManualBadgeTier?: ManualBadgeTier;
  category: string;
  genre: string;
  price: number;
  currency: CurrencyCode;
  bpm?: number;
  keySignature?: string;
  coverUrl: string;
  audioDemoUrl?: string;
  hasDigitalFile: boolean;
  digitalFileName?: string;
  durationLabel: string;
  estimatedDeliveryDays?: number;
  serviceConditions?: string;
  description: string;
  deliverables: string[];
  lyricExcerpt?: string;
  approvalStatus: ProductApprovalStatus;
  featured?: boolean;
  salesCount: number;
  createdAt: string;
}

export interface CartItem {
  product: MusicProduct;
  quantity: number;
}

export interface UserAccount {
  id: string;
  name: string;
  artistAlias: string;
  email: string;
  role: UserRole;
  country: string;
  city: string;
  contactPhone?: string;
  phoneCountryCode?: string;
  phoneNumber?: string;
  phoneE164?: string;
  phoneVerified?: boolean;
  avatarUrl?: string;
  preferredLanguage?: LanguageCode;
  preferredCurrency?: CurrencyCode;
  emailVerified?: boolean;
  emailPreferences?: EmailPreferences;
  twoFactorEnabled?: boolean;
  twoFactorMethod?: TwoFactorMethod | null;
  hasPassword?: boolean;
  lastLoginAt?: string;
  status: 'activo' | 'suspendido';
  joinedAt: string;
  planTier?: SellerPlanTier | string;
  paidPlanTier?: SellerPlanTier | string;
  manualBadgeTier?: ManualBadgeTier;
  commercialPrivileges?: CommercialPrivileges;
  followStats?: FollowStats;
}

export interface PublicUserProfile {
  id: string;
  name: string;
  artistAlias: string;
  avatarUrl?: string;
  role: UserRole;
  country: string;
  city: string;
  joinedAt: string;
  isOwnerAccount: boolean;
  vendorId?: string;
  bio?: string;
  specialty?: string;
  userStatus?: 'activo' | 'suspendido';
  planTier?: SellerPlanTier | string;
  manualBadgeTier?: ManualBadgeTier;
  commercialPrivileges?: CommercialPrivileges;
  followStats: FollowStats;
}

export interface VendorProfile {
  id: string;
  userId: string;
  producerName: string;
  isOwnerAccount?: boolean;
  specialty: string;
  country: string;
  city: string;
  bio: string;
  avatarUrl?: string;
  coverUrl?: string;
  genres: string[];
  socialLinks: SocialLink[];
  publicContactEmail?: string;
  publicContactPhone?: string;
  showPublicContact: boolean;
  customCommissionRate?: number | null;
  planTier?: SellerPlanTier;
  paidPlanTier?: SellerPlanTier;
  planActivatedAt?: string;
  manualBadgeTier?: ManualBadgeTier;
  commercialPrivileges?: CommercialPrivileges;
  identityVerificationStatus?: 'no_verificado' | 'pendiente' | 'verificado';
  identityFullName?: string;
  identityDocumentMasked?: string;
  status: 'aprobado' | 'suspendido';
  joinedAt: string;
  followersCount?: number;
  followingCount?: number;
  followers?: FollowRelationItem[];
  following?: FollowRelationItem[];
  isFollowing?: boolean;
}

export interface FollowRelationItem {
  id: string;
  userId: string;
  vendorId?: string;
  name: string;
  artistAlias: string;
  producerName: string;
  avatarUrl?: string;
  role: UserRole;
  isOwnerAccount: boolean;
  planTier?: SellerPlanTier | string;
  manualBadgeTier?: ManualBadgeTier;
  specialty?: string;
  country: string;
  city: string;
  isFollowing?: boolean;
}

export interface PrivateMessage {
  id: string;
  senderId: string;
  recipientId: string;
  content: string;
  createdAt: string;
  read: boolean;
}

export interface ConversationSummary {
  partnerId: string;
  partnerName: string;
  partnerAlias: string;
  partnerAvatar?: string;
  partnerRole: string;
  partnerBadgeTier?: ManualBadgeTier;
  partnerPlanTier?: SellerPlanTier | string;
  isOwnerAccount?: boolean;
  lastMessage: string;
  lastMessageAt: string;
  unreadCount: number;
}

export interface FollowStats {
  followersCount: number;
  followingCount: number;
  followers: FollowRelationItem[];
  following: FollowRelationItem[];
  isFollowing?: boolean;
}

export interface OwnerCreatorProfile {
  artistName: string;
  title: string;
  avatarUrl: string;
  coverUrl: string;
  bio: string;
  artistPresentation: string;
  founderPresentation: string;
  socialLinks: SocialLink[];
  projectLinks: ProjectLink[];
  publicContactEmail: string;
  followStats?: FollowStats;
}

export interface VendorApplication {
  id: string;
  userId?: string;
  applicantName: string;
  artistAlias: string;
  email: string;
  country: string;
  city: string;
  specialty: string;
  genres: string[];
  bio: string;
  avatarUrl?: string;
  coverUrl?: string;
  socialLinks: SocialLink[];
  submittedAt: string;
  status: 'pendiente' | 'aprobada' | 'rechazada';
}

export interface OrderItemSnapshot {
  productId: string;
  productTitle: string;
  category: string;
  producerId: string;
  producerName: string;
  isOwnerProduct: boolean;
  quantity: number;
  unitPrice: number;
  currency: CurrencyCode;
  grossAmount: number;
  commissionRateApplied: number;
  platformFeeAmount: number;
  sellerNetAmount: number;
  hasDigitalFile: boolean;
  digitalFileName?: string;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  buyerId?: string;
  buyerName: string;
  buyerEmail: string;
  buyerCountry: string;
  serviceBriefNote?: string;
  currencyTotals: {
    COP: number;
    MXN: number;
    USD: number;
    EUR: number;
  };
  items: OrderItemSnapshot[];
  date: string;
  status:
    | 'pendiente-pago'
    | 'completada'
    | 'rechazada'
    | 'reembolsada'
    | 'disputada';
  paymentProvider?: PaymentProvider;
  paymentStatus?: PaymentStatus;
  paymentTransactionId?: string;
  providerReference?: string;
  isDemo?: boolean;
}

export interface PayoutMethod {
  id: string;
  vendorId: string;
  methodType: 'Nequi' | 'Bancolombia' | 'Daviplata' | 'PayPal' | 'Transferencia Bancaria';
  accountLabel: string;
  accountHolder: string;
  accountIdentifierMasked: string;
  accountRawForPayout?: string;
  country: string;
  currency: CurrencyCode;
  createdAt: string;
}

export interface WithdrawalRequest {
  id: string;
  vendorId: string;
  vendorName: string;
  amount: number;
  currency: CurrencyCode;
  payoutMethodId?: string;
  payoutMethodLabel: string;
  status:
    | 'pendiente'
    | 'en-revision'
    | 'aprobado'
    | 'procesando'
    | 'completado'
    | 'rechazado'
    | 'rechazada';
  disbursementRef?: string;
  payoutBatchId?: string;
  notes?: string;
  isDemo?: boolean;
  requestedAt: string;
  updatedAt?: string;
}

export interface WalletMovement {
  id: string;
  vendorId: string;
  type: 'venta' | 'comision' | 'retiro' | 'reembolso';
  description: string;
  amount: number;
  currency: CurrencyCode;
  date: string;
  orderNumber?: string;
}

export interface PlatformSettings {
  globalCommissionRate: number;
  ownerCommissionRate: number;
  colombiaCurrency: CurrencyCode;
  internationalCurrency: CurrencyCode;
  autoApproveVendorProducts: boolean;
  referenceExchangeRateCOPPerUSD: number | null;
  platformContactEmail: string;
  platformPhone: string;
  platformLocation: string;
}

export interface PublicBootstrapPayload {
  categories: CategoryItem[];
  genres: GenreItem[];
  products: MusicProduct[];
  vendors: VendorProfile[];
  ownerProfile: OwnerCreatorProfile;
  ownerFollowStats?: FollowStats;
  settings: PlatformSettings;
  publicCompanyContacts: Partial<CompanyContactConfig> | null;
  sellerPlans: SellerPlanConfig[];
  paymentProviders: PaymentProviderInfo[];
  paymentMode: 'test' | 'live';
  ownerClaimRequired: boolean;
}

export type FeedMediaType = 'video' | 'audio';

export type FeedCategoryTag =
  | 'Reel'
  | 'Canción'
  | 'Demo / Maqueta'
  | 'Adelanto'
  | 'Instrumental'
  | 'Freestyle'
  | 'Otro';

export interface FeedComment {
  id: string;
  postId: string;
  authorUserId: string;
  authorName: string;
  authorAlias: string;
  authorAvatar?: string;
  authorRole: UserRole;
  authorPlanTier?: SellerPlanTier | string;
  authorManualBadgeTier?: ManualBadgeTier;
  isOwnerAccount: boolean;
  content: string;
  parentCommentId?: string;
  createdAt: string;
}

export interface FeedPost {
  id: string;
  authorUserId: string;
  authorName: string;
  authorAlias: string;
  authorAvatar?: string;
  authorRole: UserRole;
  authorPlanTier?: SellerPlanTier | string;
  authorManualBadgeTier?: ManualBadgeTier;
  isOwnerAccount: boolean;
  mediaType: FeedMediaType;
  mediaUrl: string;
  coverUrl?: string;
  title?: string;
  categoryTag: FeedCategoryTag | string;
  description: string;
  durationSec?: number;
  createdAt: string;
  updatedAt?: string;
  isHidden?: boolean;
  likes: string[];
  savedBy: string[];
  comments: FeedComment[];
}

export interface FeedPostView {
  id: string;
  authorUserId: string;
  authorName: string;
  authorAlias: string;
  authorAvatar?: string;
  authorRole: UserRole;
  authorPlanTier?: SellerPlanTier | string;
  authorManualBadgeTier?: ManualBadgeTier;
  isOwnerAccount: boolean;
  authorVendorId?: string;
  mediaType: FeedMediaType;
  mediaUrl: string;
  coverUrl?: string;
  title?: string;
  categoryTag: FeedCategoryTag | string;
  description: string;
  durationSec?: number;
  createdAt: string;
  updatedAt?: string;
  isHidden?: boolean;
  likesCount: number;
  commentsCount: number;
  likedByMe: boolean;
  savedByMe: boolean;
  comments: FeedComment[];
}

export interface FeedReport {
  id: string;
  targetType: 'post' | 'comment';
  postId: string;
  commentId?: string;
  postTitle?: string;
  postExcerpt?: string;
  commentExcerpt?: string;
  targetAuthorAlias?: string;
  reporterUserId: string;
  reporterAlias: string;
  reason: string;
  details?: string;
  status: 'pendiente' | 'revisado' | 'descartado';
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

export interface UserNotification {
  id: string;
  userId: string;
  type: 'like' | 'comment' | 'reply' | 'follow';
  actorUserId: string;
  actorAlias: string;
  actorAvatar?: string;
  actorRole: UserRole;
  actorPlanTier?: SellerPlanTier | string;
  actorManualBadgeTier?: ManualBadgeTier;
  isActorOwner?: boolean;
  postId?: string;
  postTitle?: string;
  commentExcerpt?: string;
  read: boolean;
  createdAt: string;
}
