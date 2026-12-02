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
  active?: boolean;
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
  | 'ruby'
  | 'collaborator'
  | 'enterprise'
  | 'pro'
  | 'basic'
  | 'none'
  | null;

export type TwoFactorMethod = 'totp' | 'email' | 'sms';

export interface AuthorizedSession {
  id: string;
  deviceName: string;
  userAgent: string;
  ip: string;
  trusted: boolean;
  createdAt: string;
  lastActiveAt: string;
  current?: boolean;
}

export interface CommercialPrivileges {
  effectivePlanTier: SellerPlanTier;
  paidPlanTier: SellerPlanTier;
  unlockedTiers: SellerPlanTier[];
  isOfficialCollaborator: boolean;
  isRubyBadge?: boolean;
  privilegeSource: 'owner' | 'ruby' | 'collaborator' | 'manual_badge' | 'paid_plan' | 'free';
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
  likes?: string[];
  likesCount?: number;
  likedByMe?: boolean;
  savedBy?: string[];
  savedByMe?: boolean;
  sharesCount?: number;
  shares?: Array<{ userId?: string; sharedAt: string; platform?: string }>;
  viewsCount?: number;
  playsCount?: number;
  commentsCount?: number;
  comments?: ProductComment[];
}

export interface ProductComment {
  id: string;
  productId: string;
  authorUserId: string;
  authorName: string;
  authorAlias: string;
  authorAvatar?: string;
  authorRole: UserRole;
  authorPlanTier?: SellerPlanTier | string;
  authorManualBadgeTier?: ManualBadgeTier;
  isOwnerAccount: boolean;
  content: string;
  createdAt: string;
}

export interface ProfileVisit {
  id: string;
  targetUserId: string;
  visitorUserId: string;
  visitorName: string;
  visitorAlias: string;
  visitorAvatar?: string;
  visitorRole: UserRole;
  visitorPlanTier?: SellerPlanTier | string;
  visitorBadgeTier?: ManualBadgeTier;
  isVisitorOwner?: boolean;
  visitedAt: string;
}

export interface ContentInteractingUser {
  userId: string;
  name: string;
  artistAlias: string;
  avatarUrl?: string;
  role: UserRole;
  planTier?: SellerPlanTier | string;
  manualBadgeTier?: ManualBadgeTier;
  isOwnerAccount?: boolean;
  interactedAt?: string;
  type: 'like' | 'comment' | 'save' | 'share' | 'play';
  detail?: string;
}

export interface CartItem {
  product: MusicProduct;
  quantity: number;
}

export type UserAccountStatus = 'activo' | 'suspendido' | 'bloqueado';

export type UserAccountCategory =
  | 'comprador'
  | 'vendedor'
  | 'artista'
  | 'administrador'
  | 'propietario';

export type UserFeatureRestriction =
  | 'publicar_feed'
  | 'vender_productos'
  | 'enviar_mensajes'
  | 'retirar_fondos';

export type UserReportReason =
  | 'estafa_o_fraude'
  | 'incumplimiento_servicio'
  | 'comportamiento_abusivo'
  | 'suplantacion_identidad'
  | 'contenido_prohibido'
  | 'spam_o_publicidad'
  | 'otro';

export type UserReportStatus =
  | 'pendiente_revision'
  | 'en_investigacion'
  | 'resuelto'
  | 'desestimado';

export interface UserReportEvidence {
  id: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
}

export interface UserReport {
  id: string;
  reporterUserId: string;
  reporterName: string;
  reporterAlias: string;
  reporterEmail: string;
  reportedUserId: string;
  reportedName: string;
  reportedAlias: string;
  reportedEmail: string;
  reportedRole: UserRole;
  reason: UserReportReason;
  description: string;
  relatedOrderNumber?: string;
  evidenceText?: string;
  evidenceAttachments: UserReportEvidence[];
  status: UserReportStatus;
  adminNotes?: string;
  resolutionSummary?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export type UserSanctionType =
  | 'advertencia'
  | 'suspension_temporal'
  | 'restringir_funciones'
  | 'reactivar'
  | 'bloqueo_permanente'
  | 'eliminacion_definitiva';

export interface UserSanctionAction {
  id: string;
  targetUserId: string;
  targetAlias: string;
  targetEmail: string;
  type: UserSanctionType;
  reason: string;
  details?: string;
  durationDays?: number;
  suspendedUntil?: string | null;
  restrictedFeatures?: UserFeatureRestriction[];
  relatedReportId?: string;
  actorUserId: string;
  actorAlias: string;
  createdAt: string;
}

export interface DeletedAccountArchiveItem {
  id: string;
  emailHash: string;
  artistAlias: string;
  role: UserRole;
  joinedAt: string;
  deletedAt: string;
  reason: string;
  deletedBy: string;
  relatedReportsCount: number;
}

export interface UserAccount {
  id: string;
  name: string;
  artistAlias: string;
  email: string;
  role: UserRole;
  accountProfileType?: 'comprador' | 'artista';
  bio?: string;
  coverUrl?: string;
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
  status: UserAccountStatus;
  suspendedUntil?: string | null;
  suspensionReason?: string | null;
  restrictedFeatures?: UserFeatureRestriction[];
  warningsCount?: number;
  lastWarningMessage?: string | null;
  identityVerificationStatus?: 'no_verificado' | 'pendiente' | 'verificado';
  vendorId?: string;
  feedPostsCount?: number;
  productsCount?: number;
  reportsReceivedCount?: number;
  pendingReportsCount?: number;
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
  coverUrl?: string;
  role: UserRole;
  accountProfileType?: 'comprador' | 'artista';
  country: string;
  city: string;
  joinedAt: string;
  isOwnerAccount: boolean;
  vendorId?: string;
  bio?: string;
  specialty?: string;
  email?: string;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  identityVerificationStatus?: 'no_verificado' | 'pendiente' | 'verificado';
  userStatus?: UserAccountStatus;
  suspendedUntil?: string | null;
  suspensionReason?: string | null;
  restrictedFeatures?: UserFeatureRestriction[];
  warningsCount?: number;
  reportsReceivedCount?: number;
  pendingReportsCount?: number;
  sanctions?: UserSanctionAction[];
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
  profileViewsEnabled?: boolean;
  profileViewsCount?: number;
  totalLikesReceived?: number;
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
  processingStatus?: 'processing' | 'ready' | 'failed';
  processingProgress?: number;
  processingStage?: string;
  videoWidth?: number;
  videoHeight?: number;
  originalSizeBytes?: number;
  optimizedSizeBytes?: number;
  createdAt: string;
  updatedAt?: string;
  isHidden?: boolean;
  likes: string[];
  savedBy: string[];
  comments: FeedComment[];
  viewsCount?: number;
  sharesCount?: number;
  shares?: Array<{ userId?: string; sharedAt: string; platform?: string }>;
  viewedBy?: Array<{ userId?: string; viewedAt: string }>;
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
  processingStatus?: 'processing' | 'ready' | 'failed';
  processingProgress?: number;
  processingStage?: string;
  videoWidth?: number;
  videoHeight?: number;
  originalSizeBytes?: number;
  optimizedSizeBytes?: number;
  createdAt: string;
  updatedAt?: string;
  isHidden?: boolean;
  likesCount: number;
  commentsCount: number;
  likedByMe: boolean;
  savedByMe: boolean;
  viewsCount: number;
  sharesCount: number;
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
  type:
    | 'like'
    | 'comment'
    | 'reply'
    | 'follow'
    | 'report_received'
    | 'report_update'
    | 'new_user_report'
    | 'account_warning'
    | 'account_restriction'
    | 'account_reactivated';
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
  title?: string;
  message?: string;
  reportId?: string;
  targetSection?: ActiveSection;
  read: boolean;
  createdAt: string;
}

export type IntegrationServiceId = 'email' | 'sms' | 'wompi' | 'stripe' | 'paypal';

export interface SmtpIntegrationConfig {
  active: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  passEncrypted?: string;
  fromEmail: string;
  fromName: string;
  lastTestedAt?: string;
  lastTestStatus?: 'success' | 'error' | 'pending';
  lastTestMessage?: string;
}

export interface SmsIntegrationConfig {
  active: boolean;
  provider: 'twilio';
  accountSid: string;
  authTokenEncrypted?: string;
  fromNumber: string;
  lastTestedAt?: string;
  lastTestStatus?: 'success' | 'error' | 'pending';
  lastTestMessage?: string;
}

export interface WompiIntegrationConfig {
  active: boolean;
  mode: 'test' | 'live';
  publicKey: string;
  privateKeyEncrypted?: string;
  integritySecretEncrypted?: string;
  eventsSecretEncrypted?: string;
  lastTestedAt?: string;
  lastTestStatus?: 'success' | 'error' | 'pending';
  lastTestMessage?: string;
}

export interface StripeIntegrationConfig {
  active: boolean;
  mode: 'test' | 'live';
  publishableKey: string;
  secretKeyEncrypted?: string;
  webhookSecretEncrypted?: string;
  lastTestedAt?: string;
  lastTestStatus?: 'success' | 'error' | 'pending';
  lastTestMessage?: string;
}

export interface PayPalIntegrationConfig {
  active: boolean;
  mode: 'sandbox' | 'live';
  clientId: string;
  clientSecretEncrypted?: string;
  webhookId?: string;
  lastTestedAt?: string;
  lastTestStatus?: 'success' | 'error' | 'pending';
  lastTestMessage?: string;
}

export interface IntegrationSettings {
  email: SmtpIntegrationConfig;
  sms: SmsIntegrationConfig;
  wompi: WompiIntegrationConfig;
  stripe: StripeIntegrationConfig;
  paypal: PayPalIntegrationConfig;
  updatedAt?: string;
}

export interface MaskedIntegrationSettings {
  email: {
    active: boolean;
    host: string;
    port: number;
    secure: boolean;
    user: string;
    hasPassword: boolean;
    fromEmail: string;
    fromName: string;
    lastTestedAt?: string;
    lastTestStatus?: 'success' | 'error' | 'pending';
    lastTestMessage?: string;
    isConfigured: boolean;
    source: 'database' | 'environment' | 'unconfigured';
  };
  sms: {
    active: boolean;
    provider: 'twilio';
    accountSid: string;
    hasAuthToken: boolean;
    fromNumber: string;
    lastTestedAt?: string;
    lastTestStatus?: 'success' | 'error' | 'pending';
    lastTestMessage?: string;
    isConfigured: boolean;
    source: 'database' | 'environment' | 'unconfigured';
  };
  wompi: {
    active: boolean;
    mode: 'test' | 'live';
    publicKey: string;
    hasPrivateKey: boolean;
    hasIntegritySecret: boolean;
    hasEventsSecret: boolean;
    lastTestedAt?: string;
    lastTestStatus?: 'success' | 'error' | 'pending';
    lastTestMessage?: string;
    isConfigured: boolean;
    source: 'database' | 'environment' | 'unconfigured';
  };
  stripe: {
    active: boolean;
    mode: 'test' | 'live';
    publishableKey: string;
    hasSecretKey: boolean;
    hasWebhookSecret: boolean;
    lastTestedAt?: string;
    lastTestStatus?: 'success' | 'error' | 'pending';
    lastTestMessage?: string;
    isConfigured: boolean;
    source: 'database' | 'environment' | 'unconfigured';
  };
  paypal: {
    active: boolean;
    mode: 'sandbox' | 'live';
    clientId: string;
    hasClientSecret: boolean;
    webhookId?: string;
    lastTestedAt?: string;
    lastTestStatus?: 'success' | 'error' | 'pending';
    lastTestMessage?: string;
    isConfigured: boolean;
    source: 'database' | 'environment' | 'unconfigured';
  };
  updatedAt?: string;
}

export interface IntegrationLogEntry {
  id: string;
  service: IntegrationServiceId | 'database' | 'system';
  action:
    | 'test_connection'
    | 'config_update'
    | 'toggle_status'
    | 'webhook_received'
    | 'backup_created'
    | 'backup_verified'
    | 'backup_restored'
    | 'dispatch_email'
    | 'dispatch_sms';
  status: 'success' | 'error' | 'info';
  message: string;
  details?: Record<string, unknown>;
  createdAt: string;
  actorUserId?: string;
  actorIp?: string;
}

export interface DatabaseBackupInfo {
  fileName: string;
  sizeBytes: number;
  createdAt: string;
  userCount: number;
  vendorCount: number;
  productCount: number;
  orderCount: number;
  feedPostCount?: number;
  isAutomatic: boolean;
  sha256?: string;
  verified?: boolean;
}

export interface BackupVerificationResult {
  ok: boolean;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  createdAt: string;
  ownerIntact: boolean;
  userCount: number;
  vendorCount: number;
  productCount: number;
  orderCount: number;
  feedPostCount: number;
  missingMediaCount: number;
  errors: string[];
}

export interface DataProtectionCheckItem {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

export interface DataProtectionAuditReport {
  ok: boolean;
  checkedAt: string;
  databasePath: string;
  summary: string;
  checks: DataProtectionCheckItem[];
  stats: {
    totalUsers: number;
    ownerCount: number;
    adminCount: number;
    vendorCount: number;
    buyerCount: number;
    artistCount: number;
    productsCount: number;
    feedPostsCount: number;
    ordersCount: number;
    mediaFilesCount: number;
    deliverableFilesCount: number;
    missingMediaReferences: number;
    syntheticAccountsDetected: number;
    backupsCount: number;
    latestVerifiedBackup?: string | null;
  };
}

export interface OwnerIntegrationsPayload {
  integrations: MaskedIntegrationSettings;
  webhooks: {
    wompi: string;
    stripe: string;
    paypal: string;
  };
  logs: IntegrationLogEntry[];
  backups: DatabaseBackupInfo[];
  protectionStatus: {
    databasePath: string;
    backupsCount: number;
    permanentProtectionActive: boolean;
    lastAutoBackupAt?: string;
    lastVerifiedAudit?: DataProtectionAuditReport;
  };
}

