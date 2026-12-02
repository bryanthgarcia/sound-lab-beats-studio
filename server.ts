import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { createServer as createViteServer } from 'vite';
import type { Plugin as VitePlugin } from 'vite';
import {
  computeUserFollowStats,
  computeVendorFollowStats,
  DEFAULT_EMAIL_PREFERENCES,
  DELIVERABLES_DIR,
  ensureStorageDirs,
  FEED_MEDIA_DIR,
  getDb,
  saveDb,
} from './server/store.ts';
import type { OtpChallengeState, ServerDatabase, StoredUser } from './server/store.ts';
import {
  buildTotpOtpAuthUrl,
  checkAuthRateLimit,
  clearAuthFailures,
  generateNumericOtpCode,
  generateRecoveryCodes,
  generateTotpSecret,
  hashOtpCode,
  hashPassword,
  parseDeviceSummary,
  recordAuthFailure,
  revokeSessionToken,
  safePathInside,
  sanitizeAudioDataUrl,
  sanitizeHttpUrl,
  sanitizeImageInput,
  sanitizeRecoveryCodeInput,
  shouldRefreshSessionToken,
  signEmailActionToken,
  signRecoverySessionToken,
  signSessionToken,
  signTwoFactorChallengeToken,
  timingSafeStringMatch,
  validatePasswordStrength,
  verifyEmailActionToken,
  verifyOtpCode,
  verifyPassword,
  verifyRecoverySessionToken,
  verifySessionToken,
  verifyTotpCode,
  verifyTwoFactorChallengeToken,
} from './server/security.ts';
import type { TokenPayload, TwoFactorChallengeMethod } from './server/security.ts';
import {
  dispatchPlatformEmail,
  getAppBaseUrl,
  getSmtpStatus,
} from './server/mailer.ts';
import {
  dispatchPlatformSms,
  getSmsStatus,
  maskEmailAddress,
  maskPhoneNumber,
  normalizePhoneNumber,
} from './server/sms.ts';
import {
  resolveCommercialPrivileges,
  SELLER_TIER_ORDER,
} from './server/privileges.ts';
import {
  appendAuditLog,
  applyRefundOrDispute,
  capturePayPalOrder,
  computeOwnerWalletSummary,
  confirmPaymentTransaction,
  createPayPalOrder,
  createStripeCheckoutSession,
  createWompiCheckoutUrl,
  executePayPalPayout,
  executePayPalRefund,
  executeStripeRefund,
  fetchWompiTransaction,
  findPlanConfig,
  getEffectiveVendorCommissionRate,
  getPaymentMode,
  getPaymentProvidersStatus,
  getPublicCompanyContacts,
  isProviderCurrencySupported,
  retrieveStripeSession,
  updateFailedOrCancelledTransaction,
  verifyPayPalWebhookSignature,
  verifyStripeWebhookEvent,
  verifyWompiWebhookSignature,
} from './server/payments.ts';
import {
  getMaskedIntegrations,
  encryptSecret,
  testEmailConnection,
  testSmsConnection,
  testWompiConnection,
  testStripeConnection,
  testPayPalConnection,
  listDatabaseBackups,
  createDatabaseBackup,
  appendIntegrationLog,
  getEffectiveSmtpConfig,
  getEffectiveSmsConfig,
  getEffectiveWompiConfig,
  getEffectiveStripeConfig,
  getEffectivePayPalConfig,
} from './server/integrations.ts';
import {
  restoreDatabaseBackupSafely,
  runDataProtectionAudit,
  verifyBackupFile,
} from './server/dataProtection.ts';
import {
  abortResumableUploadForUser,
  checkAvailableDiskSpace,
  detectVerifiedMedia,
  FEED_EXT_TO_MIME,
  finalizeResumableUpload,
  getResumableUploadStatusForUser,
  initResumableUploadSession,
  streamChunkToSession,
  type UploadMediaKind,
} from './server/mediaUpload.ts';
import {
  attachPostToOptimizationJob,
  enqueueVideoOptimization,
  getVideoOptimizationJob,
  MAX_FEED_VIDEO_DURATION_SEC,
  MAX_FEED_VIDEO_PROBE_GRACE_SEC,
  optimizeUploadedImage,
  probeMediaFile,
  recoverStalledProcessingPosts,
  repairExistingReadyVideos,
} from './server/mediaProcessor.ts';
import type {
  AccountRecoveryRequest,
  CurrencyCode,
  FeedComment,
  IntegrationServiceId,
  FeedMediaType,
  FeedPost,
  FeedPostView,
  FeedReport,
  LanguageCode,
  ManualBadgeTier,
  MusicProduct,
  OrderItemSnapshot,
  OrderRecord,
  OwnerPayoutMethod,
  OwnerWithdrawalRequest,
  PaymentProvider,
  PaymentTransaction,
  PayoutMethod,
  PlatformSettings,
  PrivateMessage,
  SellerPlanTier,
  SocialLink,
  SocialPlatform,
  SupportReport,
  TwoFactorMethod,
  UserAccount,
  UserFeatureRestriction,
  UserNotification,
  UserReport,
  UserReportReason,
  UserReportStatus,
  UserRole,
  UserSanctionAction,
  UserSanctionType,
  VendorApplication,
  VendorPlanPurchase,
  VendorProfile,
  WalletMovement,
  WithdrawalRequest,
} from './src/types.ts';

interface AuthenticatedRequest extends Request {
  authUser?: StoredUser;
  authToken?: string;
  authMethod?: 'bearer' | 'cookie';
  authSessionId?: string;
  authTokenPayload?: TokenPayload;
  rawBody?: Buffer;
}

const VALID_PLATFORMS: SocialPlatform[] = [
  'Instagram',
  'YouTube',
  'TikTok',
  'Facebook',
  'Spotify',
  'SoundCloud',
  'X',
  'Otra',
];

const VALID_CURRENCIES: CurrencyCode[] = ['COP', 'MXN', 'USD', 'EUR'];
const VALID_LANGUAGES: LanguageCode[] = ['es', 'en', 'pt'];

function parseCurrency(val: unknown, fallback: CurrencyCode = 'COP'): CurrencyCode {
  return VALID_CURRENCIES.includes(val as CurrencyCode) ? (val as CurrencyCode) : fallback;
}

function parseLanguage(val: unknown, fallback: LanguageCode = 'es'): LanguageCode {
  return VALID_LANGUAGES.includes(val as LanguageCode) ? (val as LanguageCode) : fallback;
}

function getUserCommercialPrivileges(
  user: StoredUser,
  db: ServerDatabase,
  vendor?: VendorProfile | null
) {
  const linkedVendor =
    vendor !== undefined ? vendor : db.vendors.find((v) => v.userId === user.id);
  const manualBadgeTier: ManualBadgeTier =
    user.manualBadgeTier !== undefined
      ? user.manualBadgeTier
      : (linkedVendor?.manualBadgeTier ?? null);
  return resolveCommercialPrivileges({
    role: user.role,
    isOwnerAccount: Boolean(user.role === 'OWNER' || linkedVendor?.isOwnerAccount),
    paidPlanTier: linkedVendor?.paidPlanTier ?? linkedVendor?.planTier,
    manualBadgeTier,
    customCommissionRate: linkedVendor?.customCommissionRate,
    sellerPlans: db.sellerPlans,
    globalCommissionRate: db.settings.globalCommissionRate,
  });
}

function sanitizeVendorResponse(
  vendor: VendorProfile | null | undefined,
  db: ServerDatabase,
  user?: StoredUser | null
): VendorProfile | null {
  if (!vendor) return null;
  const linkedUser = user || db.users.find((u) => u.id === vendor.userId);
  const manualBadgeTier: ManualBadgeTier =
    linkedUser?.manualBadgeTier !== undefined
      ? linkedUser.manualBadgeTier
      : (vendor.manualBadgeTier ?? null);
  const privs = resolveCommercialPrivileges({
    role: linkedUser?.role,
    isOwnerAccount: vendor.isOwnerAccount,
    paidPlanTier: vendor.paidPlanTier ?? vendor.planTier,
    manualBadgeTier,
    customCommissionRate: vendor.customCommissionRate,
    sellerPlans: db.sellerPlans,
    globalCommissionRate: db.settings.globalCommissionRate,
  });
  return {
    ...vendor,
    manualBadgeTier,
    paidPlanTier: privs.paidPlanTier,
    planTier: privs.effectivePlanTier,
    commercialPrivileges: privs,
  };
}

function sanitizeUserResponse(
  user: StoredUser,
  db: ServerDatabase = getDb()
): UserAccount {
  const linkedVendor = db.vendors.find((v) => v.userId === user.id);
  const privs = getUserCommercialPrivileges(user, db, linkedVendor);
  const envOwnerTotp =
    user.role === 'OWNER' && (process.env.OWNER_TOTP_SECRET || '').trim().length > 0;
  const twoFactorEnabled = Boolean(user.twoFactorEnabled || envOwnerTotp);
  const twoFactorMethod: TwoFactorMethod | null = twoFactorEnabled
    ? envOwnerTotp
      ? 'totp'
      : user.twoFactorMethod || 'totp'
    : null;
  const manualBadgeTier: ManualBadgeTier =
    user.manualBadgeTier !== undefined
      ? user.manualBadgeTier
      : (linkedVendor?.manualBadgeTier ?? null);
  const feedPostsCount = (db.feedPosts || []).filter(
    (p) => p.authorUserId === user.id && !p.isHidden
  ).length;
  const productsCount = linkedVendor
    ? db.products.filter((p) => p.producerId === linkedVendor.id).length
    : 0;
  const userReports = (db.userReports || []).filter(
    (r) => r.reportedUserId === user.id
  );
  const pendingReportsCount = userReports.filter(
    (r) => r.status === 'pendiente_revision' || r.status === 'en_investigacion'
  ).length;

  return {
    id: user.id,
    name: user.name,
    artistAlias: user.artistAlias,
    email: user.email,
    role: user.role,
    accountProfileType:
      user.accountProfileType || (feedPostsCount > 0 && !linkedVendor ? 'artista' : 'comprador'),
    bio: user.bio || linkedVendor?.bio || undefined,
    coverUrl: user.coverUrl || linkedVendor?.coverUrl || undefined,
    country: user.country,
    city: user.city,
    contactPhone: user.contactPhone,
    phoneCountryCode: user.phoneCountryCode,
    phoneNumber: user.phoneNumber,
    phoneE164: user.phoneE164,
    phoneVerified: Boolean(user.phoneVerified && user.phoneE164),
    avatarUrl: user.avatarUrl || linkedVendor?.avatarUrl,
    preferredLanguage: user.preferredLanguage,
    preferredCurrency: user.preferredCurrency,
    emailVerified: Boolean(user.emailVerified),
    emailPreferences: user.emailPreferences || { ...DEFAULT_EMAIL_PREFERENCES },
    twoFactorEnabled,
    twoFactorMethod,
    hasPassword: Boolean(user.passwordHash),
    lastLoginAt: user.lastLoginAt,
    status: user.status,
    suspendedUntil: user.suspendedUntil || null,
    suspensionReason: user.suspensionReason || null,
    restrictedFeatures: Array.isArray(user.restrictedFeatures)
      ? user.restrictedFeatures
      : [],
    warningsCount: Number(user.warningsCount || 0),
    lastWarningMessage: user.lastWarningMessage || null,
    identityVerificationStatus:
      linkedVendor?.identityVerificationStatus ||
      user.identityVerificationStatus ||
      (user.role === 'OWNER' ? 'verificado' : 'no_verificado'),
    vendorId: linkedVendor?.status === 'aprobado' ? linkedVendor.id : undefined,
    feedPostsCount,
    productsCount,
    reportsReceivedCount: userReports.length,
    pendingReportsCount,
    joinedAt: user.joinedAt,
    planTier: privs.effectivePlanTier,
    paidPlanTier: privs.paidPlanTier,
    manualBadgeTier,
    commercialPrivileges: privs,
  };
}

function sanitizeSocialLinks(input: unknown): SocialLink[] {
  if (!Array.isArray(input)) return [];
  const results: SocialLink[] = [];
  for (const raw of input.slice(0, 10)) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const platform = VALID_PLATFORMS.includes(item.platform as SocialPlatform)
      ? (item.platform as SocialPlatform)
      : 'Otra';
    const handle = typeof item.handle === 'string' ? item.handle.trim().slice(0, 60) : '';
    const url = typeof item.url === 'string' ? sanitizeHttpUrl(item.url) : null;
    if (handle && url) {
      results.push({
        id:
          typeof item.id === 'string' && item.id.trim()
            ? item.id.trim().slice(0, 40)
            : `soc-${Date.now()}-${results.length}`,
        platform,
        handle,
        url,
      });
    }
  }
  return results;
}

function getEffectiveCommissionRate(
  vendor: VendorProfile | undefined,
  _globalRate: number
): number {
  return getEffectiveVendorCommissionRate(vendor, getDb());
}

function getConfiguredEnvOwnerPassword(): string {
  return (
    (process.env.OWNER_PASSWORD || '').trim() ||
    (process.env.OWNER_ACCESS_CODE || '').trim()
  );
}

function isOwnerClaimRequired(): boolean {
  if (getConfiguredEnvOwnerPassword().length > 0) return false;
  const db = getDb();
  const ownerUser = db.users.find((u) => u.role === 'OWNER');
  return !db.ownerPasswordHash && !ownerUser?.passwordHash;
}

const SESSION_COOKIE_NAME = 'soundlab_session';
const SESSION_COOKIE_MAX_AGE = 7 * 24 * 60 * 60; // 7 days
const DEVICE_COOKIE_NAME = 'soundlab_dev';
const DEVICE_COOKIE_MAX_AGE = 365 * 24 * 60 * 60; // 1 year

function getRequestedTabId(req: Request): string | null {
  const raw = String(req.headers['x-soundlab-tab'] || '').trim();
  if (/^[a-z0-9_-]{8,24}$/i.test(raw)) {
    return raw;
  }
  return null;
}

function getSessionCookieName(req: Request): string {
  const tabId = getRequestedTabId(req);
  return tabId ? `soundlab_ses_${tabId}` : SESSION_COOKIE_NAME;
}

function resolveTimedSuspensionIfExpired(
  user: StoredUser,
  db: ServerDatabase
): boolean {
  if (
    user.status === 'suspendido' &&
    user.suspendedUntil &&
    Number.isFinite(Date.parse(user.suspendedUntil)) &&
    Date.parse(user.suspendedUntil) <= Date.now()
  ) {
    user.status = 'activo';
    user.suspendedUntil = null;
    user.suspensionReason = null;
    const vendor = db.vendors.find((v) => v.userId === user.id);
    if (vendor && vendor.status === 'suspendido') {
      vendor.status = 'aprobado';
    }
    appendAuditLog(db, {
      actorId: 'system',
      actorRole: 'system',
      action: 'reactivacion_automatica_suspension',
      targetType: 'user',
      targetId: user.id,
      summary: `Suspensión temporal expirada y cuenta reactivada automáticamente (${user.artistAlias || user.email}).`,
    });
    saveDb(db);
    return true;
  }
  return false;
}

function getFeatureRestrictionMessage(feature: UserFeatureRestriction): string {
  switch (feature) {
    case 'publicar_feed':
      return 'Tu cuenta tiene restringida temporalmente la publicación y comentarios en el Feed / Reels.';
    case 'vender_productos':
      return 'Tu cuenta tiene restringida temporalmente la publicación o edición de productos en venta.';
    case 'enviar_mensajes':
      return 'Tu cuenta tiene restringido temporalmente el envío de mensajes privados.';
    case 'retirar_fondos':
      return 'Tu cuenta tiene restringida temporalmente la solicitud de retiros de fondos.';
    default:
      return 'Tu cuenta tiene una restricción administrativa sobre esta acción.';
  }
}

function isFeatureRestricted(user: StoredUser | undefined, feature: UserFeatureRestriction): boolean {
  if (!user || user.role === 'OWNER') return false;
  return Array.isArray(user.restrictedFeatures) && user.restrictedFeatures.includes(feature);
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function isSecureRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (proto === 'https') return true;
  const forwardedSsl = String(req.headers['x-forwarded-ssl'] || '').trim().toLowerCase();
  const scheme = String(req.headers['x-url-scheme'] || '').trim().toLowerCase();
  if (forwardedSsl === 'on' || scheme === 'https') return true;
  const origin = String(req.headers.origin || '').trim().toLowerCase();
  const referer = String(req.headers.referer || '').trim().toLowerCase();
  if (origin.startsWith('https://') || referer.startsWith('https://')) return true;
  return false;
}

function getClientIp(req: Request): string {
  const xff = String(req.headers['x-forwarded-for'] || '')
    .split(',')[0]
    .trim();
  return xff || req.ip || 'desconocido';
}

function setSessionCookie(req: Request, res: Response, token: string) {
  const cookieName = getSessionCookieName(req);
  const secure = isSecureRequest(req);
  const parts = [
    `${cookieName}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${SESSION_COOKIE_MAX_AGE}`,
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response) {
  const cookieName = getSessionCookieName(req);
  const secure = isSecureRequest(req);
  const parts = [
    `${cookieName}=`,
    'Path=/',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function getOrEnsureDeviceId(req: Request, res: Response): string {
  const cookies = parseCookies(req.headers.cookie);
  const existing = (cookies[DEVICE_COOKIE_NAME] || '').trim();
  if (/^[a-f0-9]{16,64}$/i.test(existing)) {
    return existing;
  }
  const fresh = crypto.randomBytes(16).toString('hex');
  const secure = isSecureRequest(req);
  const parts = [
    `${DEVICE_COOKIE_NAME}=${encodeURIComponent(fresh)}`,
    'Path=/',
    `Max-Age=${DEVICE_COOKIE_MAX_AGE}`,
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
  return fresh;
}

function notifyNewDeviceLoginIfNeeded(
  db: ServerDatabase,
  user: StoredUser,
  deviceName: string,
  ip: string
) {
  const smtp = getSmtpStatus();
  if (!smtp.configured) return;
  void dispatchPlatformEmail({
    db,
    recipient: user.email,
    eventType: 'nuevo_dispositivo',
    category: 'seguridad',
    subject: 'Nuevo dispositivo detectado en tu cuenta · Sound Lab Beats',
    title: 'Inicio de sesión desde un nuevo dispositivo',
    greeting: `Hola ${user.artistAlias},`,
    paragraphs: [
      `Detectamos un nuevo inicio de sesión en tu cuenta de Sound Lab Beats desde ${deviceName}.`,
      'Si fuiste tú, no necesitas hacer nada. Si no reconoces este acceso, entra a Mi Cuenta → Seguridad y cierra las sesiones activas inmediatamente.',
    ],
    highlightBox: [
      { label: 'Dispositivo', value: deviceName },
      { label: 'Dirección IP aproximada', value: ip },
      { label: 'Fecha (UTC)', value: new Date().toISOString().replace('T', ' ').slice(0, 19) },
    ],
    userForPreferences: user,
  }).catch(() => {});
}

function createAndAttachUserSession(
  req: Request,
  res: Response,
  db: ServerDatabase,
  user: StoredUser,
  options: { markTrusted?: boolean; resetAllSessions?: boolean } = {}
): { token: string; sessionId: string; isNewDevice: boolean; deviceName: string } {
  const deviceId = getOrEnsureDeviceId(req, res);
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 220);
  const deviceName = parseDeviceSummary(userAgent);
  const ip = getClientIp(req);
  const nowIso = new Date().toISOString();

  if (!Array.isArray(user.trustedDevices)) user.trustedDevices = [];
  if (!Array.isArray(user.sessions)) user.sessions = [];

  const existingTrust = user.trustedDevices.find((d) => d.fingerprint === deviceId);
  const isNewDevice = !existingTrust;

  if (options.resetAllSessions) {
    user.sessions = [];
  }

  const sessionId = `ses-${crypto.randomBytes(8).toString('hex')}`;
  user.sessions.unshift({
    id: sessionId,
    deviceName,
    userAgent,
    ip,
    trusted: Boolean(existingTrust || options.markTrusted),
    createdAt: nowIso,
    lastActiveAt: nowIso,
  });
  user.sessions = user.sessions.slice(0, 15);

  if (options.markTrusted) {
    if (existingTrust) {
      existingTrust.deviceName = deviceName;
      existingTrust.lastUsedAt = nowIso;
    } else {
      user.trustedDevices.unshift({
        fingerprint: deviceId,
        deviceName,
        trustedAt: nowIso,
        lastUsedAt: nowIso,
      });
      user.trustedDevices = user.trustedDevices.slice(0, 15);
    }
  }

  saveDb(db);
  const token = signSessionToken(user.id, user.role, user.tokenVersion ?? 1, sessionId);
  setSessionCookie(req, res, token);
  return { token, sessionId, isNewDevice, deviceName };
}

function csrfCookieGuard(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (
    req.authMethod === 'cookie' &&
    req.path.startsWith('/api/') &&
    !req.path.startsWith('/api/webhooks/') &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())
  ) {
    const xrw = String(req.headers['x-requested-with'] || '');
    const originHeader = String(req.headers.origin || '');
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();

    let sameOrigin = false;
    if (originHeader && expectedHost) {
      try {
        const originUrl = new URL(originHeader);
        sameOrigin = originUrl.host.toLowerCase() === expectedHost;
      } catch {
        sameOrigin = false;
      }
    }

    if (xrw !== 'XMLHttpRequest' && !sameOrigin) {
      res.status(403).json({
        error: 'Solicitud bloqueada por validación de seguridad CSRF.',
      });
      return;
    }
  }
  next();
}

function attachUser(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  let candidateToken = '';
  let source: 'bearer' | 'cookie' | undefined;

  if (header && header.startsWith('Bearer ')) {
    const bearer = header.slice('Bearer '.length).trim();
    if (bearer) {
      candidateToken = bearer;
      source = 'bearer';
    }
  }

  if (!candidateToken) {
    const cookies = parseCookies(req.headers.cookie);
    const cookieName = getSessionCookieName(req);
    const cookieToken = (cookies[cookieName] || '').trim();
    if (cookieToken) {
      candidateToken = cookieToken;
      source = 'cookie';
    }
  }

  if (candidateToken) {
    const payload = verifySessionToken(candidateToken);
    if (payload) {
      const db = getDb();
      const user = db.users.find((u) => u.id === payload.userId);
      if (user) {
        resolveTimedSuspensionIfExpired(user, db);
      }
      const payloadTv = payload.tv ?? 1;
      const userTv = user?.tokenVersion ?? 1;
      if (user && user.status === 'activo' && payloadTv === userTv) {
        if (payload.sid && Array.isArray(user.sessions)) {
          const activeSession = user.sessions.find((s) => s.id === payload.sid);
          if (!activeSession) {
            return next();
          }
          const lastMs = Date.parse(activeSession.lastActiveAt || '');
          if (!Number.isFinite(lastMs) || Date.now() - lastMs > 5 * 60 * 1000) {
            activeSession.lastActiveAt = new Date().toISOString();
            saveDb(db);
          }
        }
        req.authUser = user;
        req.authToken = candidateToken;
        req.authMethod = source;
        req.authSessionId = payload.sid;
        req.authTokenPayload = payload;
      }
    }
  }
  next();
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    res.status(401).json({ error: 'Debes iniciar sesión para realizar esta acción.' });
    return;
  }
  next();
}

function requireOwnerOnly(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    res.status(401).json({ error: 'Autenticación requerida.' });
    return;
  }
  if (req.authUser.role !== 'OWNER') {
    res.status(403).json({
      error: 'Acceso exclusivo para el propietario (OWNER) de Sound Lab Beats.',
    });
    return;
  }
  next();
}

function requireOwnerOrAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    res.status(401).json({ error: 'Autenticación requerida.' });
    return;
  }
  if (req.authUser.role !== 'OWNER' && req.authUser.role !== 'admin') {
    res.status(403).json({
      error: 'Acceso restringido exclusivamente al propietario (OWNER) o administrador autorizado.',
    });
    return;
  }
  next();
}

function requireApprovedVendor(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  if (!req.authUser) {
    res.status(401).json({ error: 'Autenticación requerida.' });
    return;
  }
  const db = getDb();
  const vendor = db.vendors.find((v) => v.userId === req.authUser?.id);
  const isOwner = req.authUser.role === 'OWNER' || req.authUser.role === 'admin';
  if (!isOwner && (!vendor || vendor.status !== 'aprobado')) {
    res.status(403).json({
      error:
        'Tu cuenta de vendedor aún no está aprobada o fue suspendida por el administrador.',
    });
    return;
  }
  next();
}

function computeVendorWallet(vendorId: string, db = getDb()) {
  const vendorOrders = db.orders.filter(
    (o) => !o.isDemo && o.items.some((item) => item.producerId === vendorId)
  );

  const accumulated = { COP: 0, MXN: 0, USD: 0, EUR: 0 };
  const commissions = { COP: 0, MXN: 0, USD: 0, EUR: 0 };
  const pending = { COP: 0, MXN: 0, USD: 0, EUR: 0 };

  for (const order of vendorOrders) {
    if (
      order.status === 'pendiente-pago' ||
      order.status === 'rechazada' ||
      order.status === 'reembolsada' ||
      order.status === 'disputada'
    ) {
      if (order.status === 'pendiente-pago') {
        for (const item of order.items) {
          if (item.producerId !== vendorId) continue;
          const cur = parseCurrency(item.currency);
          pending[cur] += item.sellerNetAmount;
        }
      }
      continue;
    }

    if (order.status !== 'completada') continue;

    for (const item of order.items) {
      if (item.producerId !== vendorId) continue;
      const cur = parseCurrency(item.currency);
      accumulated[cur] += item.sellerNetAmount;
      commissions[cur] += item.platformFeeAmount;
    }
  }

  const withdrawn = { COP: 0, MXN: 0, USD: 0, EUR: 0 };
  for (const w of db.withdrawals) {
    if (
      w.vendorId === vendorId &&
      !w.isDemo &&
      w.status !== 'rechazada' &&
      w.status !== 'rechazado'
    ) {
      const cur = parseCurrency(w.currency);
      withdrawn[cur] += w.amount;
    }
  }

  const available = {
    COP: Math.max(0, accumulated.COP - withdrawn.COP),
    MXN: Math.max(0, accumulated.MXN - withdrawn.MXN),
    USD: Math.max(0, accumulated.USD - withdrawn.USD),
    EUR: Math.max(0, accumulated.EUR - withdrawn.EUR),
  };

  return {
    accumulated,
    realAccumulated: accumulated,
    commissions,
    pending,
    available,
    realAvailable: available,
    withdrawn,
    movements: db.walletMovements.filter((m) => m.vendorId === vendorId),
    withdrawals: db.withdrawals.filter((w) => w.vendorId === vendorId && !w.isDemo),
    payoutMethods: db.payoutMethods
      .filter((p) => p.vendorId === vendorId)
      .map(({ accountRawForPayout: _hidden, ...safe }) => safe),
    orders: vendorOrders,
  };
}

async function startServer() {
  ensureStorageDirs();
  const initialDb = getDb();
  const startupAudit = runDataProtectionAudit(initialDb);
  recoverStalledProcessingPosts();
  void repairExistingReadyVideos();
  console.log(
    `[DataProtection] Estado inicial: ${startupAudit.ok ? 'OK' : 'ADVERTENCIA'} · Usuarios=${startupAudit.stats.totalUsers} (OWNER=${startupAudit.stats.ownerCount}) · Productos=${startupAudit.stats.productsCount} · Feed=${startupAudit.stats.feedPostsCount} · Backups=${startupAudit.stats.backupsCount}`
  );

  const app = express();
  app.set('trust proxy', 1);
  app.use(
    express.json({
      limit: '18mb',
      verify: (req, _res, buf) => {
        (req as AuthenticatedRequest).rawBody = buf;
      },
    })
  );
  app.use(attachUser);
  app.use(csrfCookieGuard);

  // 1. Public Marketplace Bootstrap
  app.get('/api/bootstrap', (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const publicProducts = db.products
      .filter((p) => p.approvalStatus === 'aprobado')
      .map((p) => {
        const prodVendor = db.vendors.find((v) => v.id === p.producerId);
        const prodUser = prodVendor ? db.users.find((u) => u.id === prodVendor.userId) : undefined;
        const manualBadgeTier: ManualBadgeTier =
          prodUser?.manualBadgeTier !== undefined
            ? prodUser.manualBadgeTier
            : (prodVendor?.manualBadgeTier ?? null);
        const privs = resolveCommercialPrivileges({
          role: prodUser?.role,
          isOwnerAccount: Boolean(p.isOwnerProduct || prodVendor?.isOwnerAccount),
          paidPlanTier: prodVendor?.paidPlanTier ?? prodVendor?.planTier,
          manualBadgeTier,
          customCommissionRate: prodVendor?.customCommissionRate,
          sellerPlans: db.sellerPlans,
          globalCommissionRate: db.settings.globalCommissionRate,
        });
        const commentsArr = Array.isArray(p.comments) ? p.comments : [];
        const enrichedComments: ProductComment[] = commentsArr.map((c) => {
          const cMeta = resolveUserSocialMeta(c.authorUserId, db);
          return {
            ...c,
            authorName: cMeta.name,
            authorAlias: cMeta.alias,
            authorAvatar: cMeta.avatar,
            authorRole: cMeta.role,
            authorPlanTier: cMeta.planTier,
            authorManualBadgeTier: cMeta.manualBadgeTier,
            isOwnerAccount: cMeta.isOwnerAccount,
          };
        });
        const likesArr = Array.isArray(p.likes) ? p.likes : [];
        const savedArr = Array.isArray(p.savedBy) ? p.savedBy : [];
        const sharesArr = Array.isArray(p.shares) ? p.shares : [];
        return {
          ...p,
          producerPlanTier: privs.effectivePlanTier,
          producerManualBadgeTier: manualBadgeTier,
          likesCount: likesArr.length,
          likedByMe: req.authUser?.id ? likesArr.includes(req.authUser.id) : false,
          savedByMe: req.authUser?.id ? savedArr.includes(req.authUser.id) : false,
          sharesCount: Math.max(p.sharesCount || 0, sharesArr.length),
          viewsCount: p.viewsCount || 0,
          playsCount: p.playsCount || 0,
          commentsCount: enrichedComments.length,
          comments: enrichedComments,
        };
      });
    const publicVendors = db.vendors.filter((v) => v.status === 'aprobado');
    const ownerUser = db.users.find((u) => u.role === 'OWNER') || { id: 'usr-owner' };
    const ownerFollowStats = computeUserFollowStats(ownerUser.id, db, req.authUser?.id);

    res.json({
      categories: db.categories.filter((c) => c.active),
      genres: db.genres.filter((g) => g.active),
      products: publicProducts,
      vendors: publicVendors.map((v) => {
        const stats = computeVendorFollowStats(v.id, db, req.authUser?.id);
        const vendorUser = db.users.find((u) => u.id === v.userId);
        const enrichedVendor = sanitizeVendorResponse(v, db, vendorUser) || v;
        const vendorVisits = (db.profileVisits || []).filter((pv) => pv.targetUserId === v.userId).length;
        const vendorLikes = computeTotalLikesReceived(v.userId, db);
        return {
          ...enrichedVendor,
          publicContactEmail: v.showPublicContact ? v.publicContactEmail : '',
          publicContactPhone: v.showPublicContact ? v.publicContactPhone : '',
          followersCount: stats.followersCount,
          followingCount: stats.followingCount,
          followers: stats.followers,
          following: stats.following,
          isFollowing: stats.isFollowing,
          profileViewsEnabled: vendorUser?.profileViewsEnabled !== false,
          profileViewsCount: vendorVisits,
          totalLikesReceived: vendorLikes,
        };
      }),
      ownerProfile: {
        ...db.ownerProfile,
        followStats: ownerFollowStats,
        profileViewsEnabled: (db.users.find((u) => u.id === ownerUser.id)?.profileViewsEnabled) !== false,
        profileViewsCount: (db.profileVisits || []).filter((pv) => pv.targetUserId === ownerUser.id).length,
        totalLikesReceived: computeTotalLikesReceived(ownerUser.id, db),
      },
      ownerFollowStats,
      settings: db.settings,
      publicCompanyContacts: getPublicCompanyContacts(db),
      sellerPlans: db.sellerPlans.filter((p) => p.active),
      paymentProviders: getPaymentProvidersStatus(db),
      paymentMode: getPaymentMode(db),
      ownerClaimRequired: isOwnerClaimRequired(),
    });
  });

  // Universal Follow / Unfollow Helper & Routes (buyers, vendors, and owner)
  function handleFollowToggle(
    targetIdentifier: string,
    req: AuthenticatedRequest,
    res: Response
  ) {
    const db = getDb();
    const authUserId = req.authUser?.id;
    if (!authUserId) {
      res.status(401).json({ error: 'Debes iniciar sesión para seguir usuarios.' });
      return;
    }

    let targetUser = db.users.find((u) => u.id === targetIdentifier);
    let targetVendor = db.vendors.find((v) => v.id === targetIdentifier);

    if (targetIdentifier === 'ven-owner' || targetIdentifier === 'usr-owner') {
      targetUser = db.users.find((u) => u.role === 'OWNER') || targetUser;
      targetVendor = db.vendors.find((v) => v.isOwnerAccount) || targetVendor;
    }

    const currentTargetVendor = targetVendor;
    if (!targetUser && currentTargetVendor) {
      const vendorUserId = currentTargetVendor.userId;
      targetUser = db.users.find((u) => u.id === vendorUserId);
    }
    const currentTargetUser = targetUser;
    if (!targetVendor && currentTargetUser) {
      const userId = currentTargetUser.id;
      targetVendor = db.vendors.find((v) => v.userId === userId);
    }

    if (!targetUser) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }

    if (targetUser.id === authUserId) {
      res.status(400).json({ error: 'No puedes seguir tu propia cuenta.' });
      return;
    }

    const resolvedTargetUserId = targetUser.id;
    const resolvedTargetVendorId = targetVendor?.id;

    if (!Array.isArray(db.follows)) db.follows = [];
    const existingIndex = db.follows.findIndex(
      (f) =>
        f.followerUserId === authUserId &&
        (f.targetUserId === resolvedTargetUserId ||
          (resolvedTargetVendorId && f.targetVendorId === resolvedTargetVendorId))
    );

    let isFollowing = false;
    if (existingIndex !== -1) {
      db.follows.splice(existingIndex, 1);
      isFollowing = false;
    } else {
      db.follows.unshift({
        id: `fol-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        followerUserId: authUserId,
        targetUserId: targetUser.id,
        targetVendorId: targetVendor?.id,
        createdAt: new Date().toISOString(),
      });
      isFollowing = true;

      if (req.authUser) {
        const actorVendor = db.vendors.find((v) => v.userId === req.authUser?.id);
        const isActorOwner = req.authUser.role === 'OWNER' || Boolean(actorVendor?.isOwnerAccount);
        if (!Array.isArray(db.notifications)) db.notifications = [];
        db.notifications.unshift({
          id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          userId: targetUser.id,
          type: 'follow',
          actorUserId: req.authUser.id,
          actorAlias: req.authUser.artistAlias || req.authUser.name,
          actorAvatar: actorVendor?.avatarUrl || req.authUser.avatarUrl,
          actorRole: req.authUser.role,
          actorPlanTier: actorVendor?.planTier || (isActorOwner ? 'ENTERPRISE' : 'FREE'),
          actorManualBadgeTier:
            req.authUser.manualBadgeTier !== undefined
              ? req.authUser.manualBadgeTier
              : (actorVendor?.manualBadgeTier ?? null),
          isActorOwner,
          read: false,
          createdAt: new Date().toISOString(),
        });
      }
    }

    saveDb(db);
    const stats = computeUserFollowStats(targetUser.id, db, authUserId);
    res.json({
      ...stats,
      isFollowing,
    });
  }

  app.post('/api/follow/:targetId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    handleFollowToggle(req.params.targetId, req, res);
  });

  app.post('/api/vendors/:id/follow', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    handleFollowToggle(req.params.id, req, res);
  });

  app.get('/api/follow/:targetId/stats', (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const targetIdentifier = req.params.targetId;
    let targetUser = db.users.find((u) => u.id === targetIdentifier);
    let targetVendor = db.vendors.find((v) => v.id === targetIdentifier);
    if (targetIdentifier === 'ven-owner' || targetIdentifier === 'usr-owner') {
      targetUser = db.users.find((u) => u.role === 'OWNER') || targetUser;
    }
    if (!targetUser && targetVendor) {
      targetUser = db.users.find((u) => u.id === targetVendor.userId);
    }
    if (!targetUser) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    const stats = computeUserFollowStats(targetUser.id, db, req.authUser?.id);
    res.json(stats);
  });

  // Public profile lookup for any registered user (buyers, vendors, or owner)
  app.get('/api/users/:id/public-profile', (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const targetId = String(req.params.id || '').trim();
    const targetUser = db.users.find((u) => u.id === targetId);
    if (!targetUser) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    const linkedVendor = db.vendors.find((v) => v.userId === targetUser.id);
    const isOwner = targetUser.role === 'OWNER' || Boolean(linkedVendor?.isOwnerAccount);
    const followStats = computeUserFollowStats(targetUser.id, db, req.authUser?.id);
    const manualBadgeTier: ManualBadgeTier =
      targetUser.manualBadgeTier !== undefined
        ? targetUser.manualBadgeTier
        : (linkedVendor?.manualBadgeTier ?? null);
    const privs = getUserCommercialPrivileges(targetUser, db, linkedVendor);

    const isReviewer = req.authUser?.role === 'OWNER' || req.authUser?.role === 'admin';
    const targetReports = (db.userReports || []).filter(
      (r) => r.reportedUserId === targetUser.id
    );
    const targetSanctions = (db.userSanctions || []).filter(
      (s) => s.targetUserId === targetUser.id
    );
    res.json({
      profile: {
        id: targetUser.id,
        name: targetUser.name,
        artistAlias: targetUser.artistAlias || targetUser.name,
        avatarUrl: linkedVendor?.avatarUrl || targetUser.avatarUrl,
        coverUrl: linkedVendor?.coverUrl || targetUser.coverUrl,
        role: targetUser.role,
        accountProfileType: targetUser.accountProfileType || 'comprador',
        country: linkedVendor?.country || targetUser.country || 'Colombia',
        city: linkedVendor?.city || targetUser.city || 'Medellín',
        joinedAt: targetUser.joinedAt,
        isOwnerAccount: isOwner,
        vendorId: linkedVendor?.status === 'aprobado' ? linkedVendor.id : undefined,
        bio: linkedVendor?.bio || targetUser.bio || '',
        specialty: linkedVendor?.specialty || '',
        emailVerified: Boolean(targetUser.emailVerified),
        phoneVerified: Boolean(targetUser.phoneVerified && targetUser.phoneE164),
        identityVerificationStatus:
          linkedVendor?.identityVerificationStatus ||
          targetUser.identityVerificationStatus ||
          (targetUser.role === 'OWNER' ? 'verificado' : 'no_verificado'),
        email: req.authUser?.role === 'OWNER' ? targetUser.email : undefined,
        userStatus: isReviewer ? targetUser.status : undefined,
        suspendedUntil: isReviewer ? targetUser.suspendedUntil || null : undefined,
        suspensionReason: isReviewer ? targetUser.suspensionReason || null : undefined,
        restrictedFeatures: isReviewer ? targetUser.restrictedFeatures || [] : undefined,
        warningsCount: isReviewer ? Number(targetUser.warningsCount || 0) : undefined,
        reportsReceivedCount: isReviewer ? targetReports.length : undefined,
        pendingReportsCount: isReviewer
          ? targetReports.filter(
              (r) => r.status === 'pendiente_revision' || r.status === 'en_investigacion'
            ).length
          : undefined,
        sanctions: isReviewer ? targetSanctions : undefined,
        planTier: privs.effectivePlanTier,
        manualBadgeTier,
        commercialPrivileges: privs,
        followStats,
        profileViewsEnabled: targetUser.profileViewsEnabled !== false,
        profileViewsCount: (db.profileVisits || []).filter((pv) => pv.targetUserId === targetUser.id).length,
        totalLikesReceived: computeTotalLikesReceived(targetUser.id, db),
      },
    });
  });

  // --- PRIVATE MESSAGING ROUTES ---
  app.get('/api/messages', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const userId = req.authUser!.id;
    if (!Array.isArray(db.messages)) db.messages = [];
    const messages = db.messages;

    const partnerIds = new Set<string>();
    for (const m of messages) {
      if (m.senderId === userId) partnerIds.add(m.recipientId);
      if (m.recipientId === userId) partnerIds.add(m.senderId);
    }

    const conversations = [];
    for (const pid of partnerIds) {
      const partnerUser = db.users.find((u) => u.id === pid);
      if (!partnerUser) continue;
      const partnerVendor = db.vendors.find((v) => v.userId === pid);
      const isOwner = partnerUser.role === 'OWNER' || Boolean(partnerVendor?.isOwnerAccount);
      const privs = getUserCommercialPrivileges(partnerUser, db, partnerVendor);
      const partnerManualBadge =
        partnerUser.manualBadgeTier !== undefined
          ? partnerUser.manualBadgeTier
          : (partnerVendor?.manualBadgeTier ?? null);

      const thread = messages.filter(
        (m) =>
          (m.senderId === userId && m.recipientId === pid) ||
          (m.senderId === pid && m.recipientId === userId)
      );
      thread.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const lastMsg = thread[0];
      const unreadCount = thread.filter((m) => m.recipientId === userId && !m.read).length;

      conversations.push({
        partnerId: partnerUser.id,
        partnerName: partnerUser.name,
        partnerAlias: partnerUser.artistAlias || partnerUser.name,
        partnerAvatar: partnerVendor?.avatarUrl || partnerUser.avatarUrl,
        partnerRole: partnerUser.role,
        partnerBadgeTier: partnerManualBadge,
        partnerPlanTier: privs.effectivePlanTier,
        isOwnerAccount: isOwner,
        lastMessage: lastMsg?.content || '',
        lastMessageAt: lastMsg?.createdAt || new Date().toISOString(),
        unreadCount,
      });
    }

    conversations.sort(
      (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
    );

    const totalUnread = conversations.reduce((sum, c) => sum + c.unreadCount, 0);
    res.json({ conversations, totalUnread });
  });

  app.get('/api/messages/:otherUserId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const userId = req.authUser!.id;
    const otherUserId = String(req.params.otherUserId || '').trim();
    if (!otherUserId || otherUserId === userId) {
      res.status(400).json({ error: 'Conversación inválida.' });
      return;
    }
    const partnerUser = db.users.find((u) => u.id === otherUserId);
    if (!partnerUser) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    const partnerVendor = db.vendors.find((v) => v.userId === otherUserId);
    const isOwner = partnerUser.role === 'OWNER' || Boolean(partnerVendor?.isOwnerAccount);
    const privs = getUserCommercialPrivileges(partnerUser, db, partnerVendor);

    if (!Array.isArray(db.messages)) db.messages = [];

    let updated = false;
    for (const m of db.messages) {
      if (m.senderId === otherUserId && m.recipientId === userId && !m.read) {
        m.read = true;
        updated = true;
      }
    }
    if (updated) saveDb(db);

    const thread = db.messages.filter(
      (m) =>
        (m.senderId === userId && m.recipientId === otherUserId) ||
        (m.senderId === otherUserId && m.recipientId === userId)
    );
    thread.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    res.json({
      messages: thread,
      partner: {
        partnerId: partnerUser.id,
        partnerName: partnerUser.name,
        partnerAlias: partnerUser.artistAlias || partnerUser.name,
        partnerAvatar: partnerVendor?.avatarUrl || partnerUser.avatarUrl,
        partnerRole: partnerUser.role,
        partnerBadgeTier:
          partnerUser.manualBadgeTier !== undefined
            ? partnerUser.manualBadgeTier
            : (partnerVendor?.manualBadgeTier ?? null),
        partnerPlanTier: privs.effectivePlanTier,
        isOwnerAccount: isOwner,
      },
    });
  });

  app.post('/api/messages', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    if (isFeatureRestricted(req.authUser, 'enviar_mensajes')) {
      res.status(403).json({ error: getFeatureRestrictionMessage('enviar_mensajes') });
      return;
    }
    const senderId = req.authUser!.id;
    const body = (req.body || {}) as Record<string, unknown>;
    const recipientId = typeof body.recipientId === 'string' ? body.recipientId.trim() : '';
    const content = typeof body.content === 'string' ? body.content.trim().slice(0, 2000) : '';

    if (!recipientId || !content) {
      res.status(400).json({ error: 'Destinatario y contenido del mensaje requeridos.' });
      return;
    }
    if (recipientId === senderId) {
      res.status(400).json({ error: 'No puedes enviarte mensajes privados a ti mismo.' });
      return;
    }

    const recipientUser = db.users.find((u) => u.id === recipientId);
    if (!recipientUser) {
      res.status(404).json({ error: 'Destinatario no encontrado.' });
      return;
    }

    if (!Array.isArray(db.messages)) db.messages = [];
    const newMsg: PrivateMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      senderId,
      recipientId,
      content,
      createdAt: new Date().toISOString(),
      read: false,
    };

    db.messages.push(newMsg);
    saveDb(db);

    res.json({ message: newMsg });
  });

  // --- FEED / REELS (100% FREE FOR ALL AUTHENTICATED USERS) & NOTIFICATIONS ---

  function resolveUserSocialMeta(userId: string, db = getDb()) {
    const user = db.users.find((u) => u.id === userId);
    const vendor = db.vendors.find((v) => v.userId === userId);
    const isOwnerAccount = Boolean(user?.role === 'OWNER' || vendor?.isOwnerAccount);
    const manualBadgeTier: ManualBadgeTier =
      user?.manualBadgeTier !== undefined
        ? user.manualBadgeTier
        : (vendor?.manualBadgeTier ?? null);
    const privs = resolveCommercialPrivileges({
      role: user?.role,
      isOwnerAccount,
      paidPlanTier: vendor?.paidPlanTier ?? vendor?.planTier,
      manualBadgeTier,
      customCommissionRate: vendor?.customCommissionRate,
      sellerPlans: db.sellerPlans,
      globalCommissionRate: db.settings.globalCommissionRate,
    });
    return {
      name: user?.name || vendor?.producerName || 'Artista',
      alias: user?.artistAlias || vendor?.producerName || user?.name || 'Artista',
      avatar: vendor?.avatarUrl || user?.avatarUrl,
      role: (user?.role || 'comprador') as UserRole,
      planTier: privs.effectivePlanTier,
      manualBadgeTier,
      isOwnerAccount,
      vendorId: vendor?.status === 'aprobado' ? vendor.id : undefined,
    };
  }

  function computeTotalLikesReceived(userId: string, db = getDb()): number {
    let count = 0;
    for (const post of db.feedPosts || []) {
      if (post.authorUserId === userId && Array.isArray(post.likes)) {
        count += post.likes.length;
      }
    }
    const vendor = db.vendors.find((v) => v.userId === userId);
    if (vendor) {
      for (const prod of db.products || []) {
        if (prod.producerId === vendor.id && Array.isArray(prod.likes)) {
          count += prod.likes.length;
        }
      }
    }
    return count;
  }

  function buildFeedPostView(post: FeedPost, db = getDb(), authUserId?: string): FeedPostView {
    const authorMeta = resolveUserSocialMeta(post.authorUserId, db);
    const likesArr = Array.isArray(post.likes) ? post.likes : [];
    const savedArr = Array.isArray(post.savedBy) ? post.savedBy : [];
    const commentsArr = Array.isArray(post.comments) ? post.comments : [];

    const enrichedComments: FeedComment[] = commentsArr.map((c) => {
      const cMeta = resolveUserSocialMeta(c.authorUserId, db);
      return {
        ...c,
        authorName: cMeta.name,
        authorAlias: cMeta.alias,
        authorAvatar: cMeta.avatar,
        authorRole: cMeta.role,
        authorPlanTier: cMeta.planTier,
        authorManualBadgeTier: cMeta.manualBadgeTier,
        isOwnerAccount: cMeta.isOwnerAccount,
      };
    });

    const liveJob =
      post.mediaType === 'video'
        ? getVideoOptimizationJob({ postId: post.id, mediaUrl: post.mediaUrl })
        : null;
    const effectiveMediaUrl =
      liveJob?.status === 'ready' && liveJob.finalMediaUrl
        ? liveJob.finalMediaUrl
        : post.mediaUrl;
    const effectiveCoverUrl = post.coverUrl || liveJob?.posterUrl;
    const effectiveProcessingStatus = liveJob?.status || post.processingStatus || 'ready';
    const effectiveProcessingProgress =
      typeof liveJob?.progress === 'number'
        ? liveJob.progress
        : typeof post.processingProgress === 'number'
        ? post.processingProgress
        : effectiveProcessingStatus === 'ready'
        ? 100
        : 0;
    const effectiveProcessingStage = liveJob?.stage || post.processingStage;

    return {
      id: post.id,
      authorUserId: post.authorUserId,
      authorName: authorMeta.name,
      authorAlias: authorMeta.alias,
      authorAvatar: authorMeta.avatar,
      authorRole: authorMeta.role,
      authorPlanTier: authorMeta.planTier,
      authorManualBadgeTier: authorMeta.manualBadgeTier,
      isOwnerAccount: authorMeta.isOwnerAccount,
      authorVendorId: authorMeta.vendorId,
      mediaType: post.mediaType,
      mediaUrl: effectiveMediaUrl,
      coverUrl: effectiveCoverUrl,
      title: post.title,
      categoryTag: post.categoryTag,
      description: post.description,
      durationSec: post.durationSec ?? (liveJob?.durationSec ? Math.round(liveJob.durationSec) : undefined),
      processingStatus: effectiveProcessingStatus,
      processingProgress: effectiveProcessingProgress,
      processingStage: effectiveProcessingStage,
      videoWidth: post.videoWidth ?? liveJob?.width,
      videoHeight: post.videoHeight ?? liveJob?.height,
      originalSizeBytes: post.originalSizeBytes ?? liveJob?.originalSizeBytes,
      optimizedSizeBytes: post.optimizedSizeBytes ?? liveJob?.optimizedSizeBytes,
      createdAt: post.createdAt,
      updatedAt: post.updatedAt,
      isHidden: post.isHidden,
      likesCount: likesArr.length,
      commentsCount: enrichedComments.length,
      likedByMe: authUserId ? likesArr.includes(authUserId) : false,
      savedByMe: authUserId ? savedArr.includes(authUserId) : false,
      viewsCount: Math.max(post.viewsCount || 0, Array.isArray(post.viewedBy) ? post.viewedBy.length : 0),
      sharesCount: Math.max(post.sharesCount || 0, Array.isArray(post.shares) ? post.shares.length : 0),
      comments: enrichedComments,
    };
  }

  function pushFeedNotification(
    db: ReturnType<typeof getDb>,
    params: {
      targetUserId: string;
      actorUser: StoredUser;
      type: UserNotification['type'];
      postId?: string;
      postTitle?: string;
      commentExcerpt?: string;
      title?: string;
      message?: string;
      reportId?: string;
      targetSection?: UserNotification['targetSection'];
    }
  ) {
    if (!params.targetUserId || params.targetUserId === params.actorUser.id) return;
    if (!Array.isArray(db.notifications)) db.notifications = [];
    const actorMeta = resolveUserSocialMeta(params.actorUser.id, db);
    db.notifications.unshift({
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: params.targetUserId,
      type: params.type,
      actorUserId: params.actorUser.id,
      actorAlias: actorMeta.alias,
      actorAvatar: actorMeta.avatar,
      actorRole: actorMeta.role,
      actorPlanTier: actorMeta.planTier,
      actorManualBadgeTier: actorMeta.manualBadgeTier,
      isActorOwner: actorMeta.isOwnerAccount,
      postId: params.postId,
      postTitle: params.postTitle,
      commentExcerpt: params.commentExcerpt,
      title: params.title,
      message: params.message,
      reportId: params.reportId,
      targetSection: params.targetSection,
      read: false,
      createdAt: new Date().toISOString(),
    });
    if (db.notifications.length > 2000) {
      db.notifications = db.notifications.slice(0, 2000);
    }
  }

  function pushSystemNotification(
    db: ReturnType<typeof getDb>,
    params: {
      targetUserId: string;
      type: UserNotification['type'];
      actorUserId?: string;
      actorAlias?: string;
      title: string;
      message: string;
      reportId?: string;
      targetSection?: UserNotification['targetSection'];
    }
  ) {
    if (!params.targetUserId) return;
    if (!Array.isArray(db.notifications)) db.notifications = [];
    const fallbackOwner = db.users.find((u) => u.role === 'OWNER');
    const actorId = params.actorUserId || fallbackOwner?.id || 'usr-owner';
    const actorMeta = resolveUserSocialMeta(actorId, db);
    db.notifications.unshift({
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: params.targetUserId,
      type: params.type,
      actorUserId: actorId,
      actorAlias: params.actorAlias || 'Administración · Sound Lab Beats',
      actorAvatar: actorMeta.avatar,
      actorRole: 'OWNER',
      actorPlanTier: actorMeta.planTier,
      actorManualBadgeTier: actorMeta.manualBadgeTier,
      isActorOwner: true,
      title: params.title,
      message: params.message,
      reportId: params.reportId,
      targetSection: params.targetSection,
      read: false,
      createdAt: new Date().toISOString(),
    });
    if (db.notifications.length > 2000) {
      db.notifications = db.notifications.slice(0, 2000);
    }
  }

  function isValidFeedMediaPath(url: string | undefined): url is string {
    if (!url || typeof url !== 'string') return false;
    return /^\/api\/feed\/media\/[a-zA-Z0-9._-]+$/.test(url.trim());
  }

  function tryDeleteStoredFeedMediaIfUnused(mediaUrl: string | undefined, db: ReturnType<typeof getDb>) {
    if (!isValidFeedMediaPath(mediaUrl)) return;
    const stillUsedInFeed = (db.feedPosts || []).some(
      (p) => p.mediaUrl === mediaUrl || p.coverUrl === mediaUrl
    );
    const stillUsedInProfiles =
      db.ownerProfile?.avatarUrl === mediaUrl ||
      db.ownerProfile?.coverUrl === mediaUrl ||
      (db.users || []).some((u) => u.avatarUrl === mediaUrl || u.coverUrl === mediaUrl) ||
      (db.vendors || []).some((v) => v.avatarUrl === mediaUrl || v.coverUrl === mediaUrl) ||
      (db.products || []).some((p) => p.coverUrl === mediaUrl || p.audioDemoUrl === mediaUrl) ||
      (db.userReports || []).some((r) =>
        (r.evidenceAttachments || []).some((a) => a.dataUrl === mediaUrl)
      );
    if (stillUsedInFeed || stillUsedInProfiles) return;
    const fileName = mediaUrl.slice('/api/feed/media/'.length);
    const resolved = safePathInside(FEED_MEDIA_DIR, fileName);
    if (resolved && fs.existsSync(resolved)) {
      try {
        fs.unlinkSync(resolved);
      } catch {
        // Ignore cleanup failure
      }
    }
    if (fileName.endsWith('_opt.webp')) {
      const origPrefix = fileName.slice(0, -'_opt.webp'.length);
      try {
        const siblings = fs.readdirSync(FEED_MEDIA_DIR);
        for (const sib of siblings) {
          if (sib !== fileName && sib.startsWith(`${origPrefix}.`)) {
            const sibUrl = `/api/feed/media/${sib}`;
            const sibUsed =
              (db.feedPosts || []).some((p) => p.mediaUrl === sibUrl || p.coverUrl === sibUrl) ||
              db.ownerProfile?.avatarUrl === sibUrl ||
              db.ownerProfile?.coverUrl === sibUrl ||
              (db.users || []).some((u) => u.avatarUrl === sibUrl || u.coverUrl === sibUrl) ||
              (db.vendors || []).some((v) => v.avatarUrl === sibUrl || v.coverUrl === sibUrl) ||
              (db.products || []).some((p) => p.coverUrl === sibUrl || p.audioDemoUrl === sibUrl);
            if (!sibUsed) {
              const sibPath = safePathInside(FEED_MEDIA_DIR, sib);
              if (sibPath && fs.existsSync(sibPath)) fs.unlinkSync(sibPath);
            }
          }
        }
      } catch {
        // ignore companion cleanup failure
      }
    }
  }

  // Resumable Chunked Upload Endpoints (no artificial weight limits; avoids proxy single-request body caps)
  app.post(
    '/api/feed/media/upload/init',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const kindRaw = String(body.kind || '').toLowerCase();
      const kind: UploadMediaKind | null =
        kindRaw === 'video' || kindRaw === 'audio' || kindRaw === 'cover' || kindRaw === 'image'
          ? kindRaw
          : null;
      if (!kind) {
        res.status(400).json({ error: 'Tipo de archivo no válido (video, audio, cover o image).' });
        return;
      }

      try {
        const session = initResumableUploadSession({
          userId: req.authUser!.id,
          kind,
          fileName: String(body.fileName || 'archivo'),
          mimeType: String(body.mimeType || 'application/octet-stream'),
          totalSize: Number(body.totalSize || 0),
          chunkSize: typeof body.chunkSize === 'number' ? body.chunkSize : undefined,
          fingerprint: typeof body.fingerprint === 'string' ? body.fingerprint : undefined,
        });
        res.json(session);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'No se pudo iniciar la subida.';
        const status = msg.includes('Espacio insuficiente') ? 507 : 400;
        res.status(status).json({ error: msg });
      }
    }
  );

  app.put(
    '/api/feed/media/upload/chunk/:uploadId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      streamChunkToSession(
        req,
        res,
        String(req.params.uploadId || ''),
        req.authUser!.id,
        req.query.index
      );
    }
  );

  app.get(
    '/api/feed/media/upload/status/:uploadId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const status = getResumableUploadStatusForUser(
        String(req.params.uploadId || ''),
        req.authUser!.id
      );
      if (!status) {
        res.status(404).json({ error: 'Sesión de carga no encontrada o expirada.' });
        return;
      }
      res.json(status);
    }
  );

  app.post(
    '/api/feed/media/upload/complete/:uploadId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const result = await finalizeResumableUpload(
          String(req.params.uploadId || ''),
          req.authUser!.id
        );
        res.status(201).json(result);
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'No fue posible finalizar la carga del archivo.';
        res.status(400).json({ error: msg });
      }
    }
  );

  app.delete(
    '/api/feed/media/upload/:uploadId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const aborted = abortResumableUploadForUser(
        String(req.params.uploadId || ''),
        req.authUser!.id
      );
      res.json({ ok: aborted });
    }
  );

  app.get(
    '/api/feed/media/job-status',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const mediaUrl = typeof req.query.mediaUrl === 'string' ? req.query.mediaUrl.trim() : undefined;
      const postId = typeof req.query.postId === 'string' ? req.query.postId.trim() : undefined;
      const job = getVideoOptimizationJob({ postId, mediaUrl });
      if (!job) {
        res.status(404).json({ error: 'Trabajo de optimización no encontrado.' });
        return;
      }
      res.json({
        jobId: job.jobId,
        status: job.status,
        progress: job.progress,
        stage: job.stage,
        mediaUrl: job.finalMediaUrl || job.rawMediaUrl,
        posterUrl: job.posterUrl,
        durationSec: job.durationSec ? Math.round(job.durationSec) : undefined,
        width: job.width,
        height: job.height,
        originalSizeBytes: job.originalSizeBytes,
        optimizedSizeBytes: job.optimizedSizeBytes,
      });
    }
  );

  // Direct streaming upload endpoint for Feed / Reels / Photographs (no artificial weight limits)
  app.post(
    '/api/feed/media/upload',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const kindRaw = String(req.query.kind || '').toLowerCase();
      const kind: UploadMediaKind | null =
        kindRaw === 'video' || kindRaw === 'audio' || kindRaw === 'cover' || kindRaw === 'image'
          ? kindRaw
          : null;
      if (!kind) {
        res.status(400).json({ error: 'Tipo de archivo no válido (video, audio, cover o image).' });
        return;
      }

      const contentLength = Number(req.headers['content-length'] || 0);
      if (Number.isFinite(contentLength) && contentLength > 0) {
        const spaceCheck = checkAvailableDiskSpace(contentLength);
        if (!spaceCheck.ok) {
          res.status(507).json({
            error: spaceCheck.error || 'Espacio insuficiente en almacenamiento del servidor.',
          });
          req.resume();
          return;
        }
      }

      const rawNameHeader =
        typeof req.headers['x-file-name'] === 'string'
          ? req.headers['x-file-name']
          : String(req.query.fileName || '');
      let rawName = rawNameHeader;
      try {
        rawName = decodeURIComponent(rawNameHeader);
      } catch {
        // keep raw name if malformed encoding
      }
      const rawExt = path.extname(rawName).replace('.', '').toLowerCase();
      const declaredMime = String(req.headers['content-type'] || '').toLowerCase();

      const tmpName = `.upload_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.tmp`;
      const tmpPath = safePathInside(FEED_MEDIA_DIR, tmpName);
      if (!tmpPath) {
        res.status(400).json({ error: 'Ruta de almacenamiento inválida.' });
        return;
      }

      const writeStream = fs.createWriteStream(tmpPath);
      const headerChunks: Buffer[] = [];
      let headerBytes = 0;
      let totalBytes = 0;
      let finished = false;

      const cleanupTmp = () => {
        try {
          if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
        } catch {
          // ignore cleanup failure
        }
      };

      const fail = (status: number, message: string) => {
        if (finished) return;
        finished = true;
        writeStream.destroy();
        cleanupTmp();
        if (!res.headersSent) {
          res.status(status).json({ error: message });
        }
      };

      req.on('data', (chunk: Buffer) => {
        if (finished) return;
        totalBytes += chunk.length;
        if (headerBytes < 64) {
          const slice = chunk.subarray(0, 64 - headerBytes);
          headerChunks.push(slice);
          headerBytes += slice.length;
        }
        if (!writeStream.write(chunk)) {
          req.pause();
        }
      });

      writeStream.on('drain', () => {
        if (!finished) req.resume();
      });

      writeStream.on('error', () => {
        fail(500, 'No fue posible guardar el archivo en el servidor (verifica espacio disponible).');
      });

      req.on('aborted', () => {
        fail(400, 'La carga del archivo fue interrumpida.');
      });

      req.on('error', () => {
        fail(400, 'Error de conexión durante la carga del archivo.');
      });

      req.on('end', () => {
        if (finished) return;
        writeStream.end(() => {
          if (finished) return;
          if (totalBytes === 0) {
            fail(400, 'No se recibió contenido de archivo.');
            return;
          }

          const headerBuf = Buffer.concat(headerChunks);
          const verifyKind: 'video' | 'audio' | 'cover' =
            kind === 'image' ? 'cover' : kind;
          const verified = detectVerifiedMedia(headerBuf, verifyKind, declaredMime, rawExt);
          if (!verified) {
            fail(
              400,
              verifyKind === 'video'
                ? 'Formato de video no compatible. Usa MP4, WebM o MOV.'
                : verifyKind === 'audio'
                ? 'Formato de audio no compatible. Usa MP3, WAV, OGG, M4A o AAC.'
                : 'Formato de fotografía no compatible. Usa JPG, PNG o WebP.'
            );
            return;
          }

          const storedPrefix = kind === 'image' ? 'image' : verifyKind;
          const storedFileName = `slb_${storedPrefix}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${verified.ext}`;
          const targetPath = safePathInside(FEED_MEDIA_DIR, storedFileName);
          if (!targetPath) {
            fail(400, 'Ruta de almacenamiento inválida.');
            return;
          }

          try {
            fs.renameSync(tmpPath, targetPath);
          } catch {
            fail(500, 'No se pudo finalizar el guardado del archivo.');
            return;
          }

          finished = true;
          const rawUrl = `/api/feed/media/${storedFileName}`;

          if (kind === 'video') {
            probeMediaFile(targetPath)
              .then((probe) => {
                if (probe.durationSec && probe.durationSec > MAX_FEED_VIDEO_PROBE_GRACE_SEC) {
                  try {
                    if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
                  } catch {
                    // ignore
                  }
                  res.status(400).json({
                    error: 'El video supera la duración máxima permitida de 5 minutos.',
                  });
                  return;
                }
                const job = enqueueVideoOptimization({
                  rawMediaUrl: rawUrl,
                  rawFilePath: targetPath,
                  originalSizeBytes: totalBytes,
                  durationSec: probe.durationSec,
                  width: probe.width,
                  height: probe.height,
                });
                res.status(201).json({
                  url: rawUrl,
                  mimeType: verified.mime,
                  size: totalBytes,
                  durationSec: probe.durationSec ? Math.round(probe.durationSec) : undefined,
                  width: probe.width,
                  height: probe.height,
                  processingStatus: job.status,
                  processingProgress: job.progress,
                  jobId: job.jobId,
                });
              })
              .catch(() => {
                res.status(201).json({
                  url: rawUrl,
                  mimeType: verified.mime,
                  size: totalBytes,
                });
              });
            return;
          }

          if (kind === 'image' || kind === 'cover') {
            optimizeUploadedImage(targetPath, storedFileName, verified.mime)
              .then((opt) => {
                res.status(201).json({
                  url: opt.url,
                  originalUrl: opt.originalUrl,
                  optimizedUrl: opt.optimizedUrl,
                  mimeType: opt.mimeType,
                  size: opt.size,
                  originalSize: opt.originalSize,
                  width: opt.width,
                  height: opt.height,
                });
              })
              .catch(() => {
                res.status(201).json({
                  url: rawUrl,
                  mimeType: verified.mime,
                  size: totalBytes,
                });
              });
            return;
          }

          res.status(201).json({
            url: rawUrl,
            mimeType: verified.mime,
            size: totalBytes,
          });
        });
      });
    }
  );

  // Range-capable media streaming for Feed / Reels / Audio / Store demos (supports GET & HEAD)
  // Chunked 206 windows stay well under Cloud Run / proxy 32 MiB HTTP/1.1 response limits.
  const DEFAULT_MEDIA_STREAM_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MiB per open-ended Range response
  const MAX_MEDIA_STREAM_CHUNK_BYTES = 8 * 1024 * 1024; // 8 MiB hard per-response cap
  const LARGE_UNRANGED_MEDIA_THRESHOLD_BYTES = 16 * 1024 * 1024;

  const handleServeFeedMedia = (req: Request, res: Response) => {
    const fileName = String(req.params.fileName || '');
    const resolved = safePathInside(FEED_MEDIA_DIR, fileName);
    if (!resolved || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Archivo multimedia no encontrado.' });
      return;
    }

    const ext = path.extname(resolved).replace('.', '').toLowerCase();
    const contentType =
      ext === 'webm' && path.basename(resolved).startsWith('slb_audio_')
        ? 'audio/webm'
        : FEED_EXT_TO_MIME[ext] || 'application/octet-stream';
    const stat = fs.statSync(resolved);
    const total = stat.size;
    const range = req.headers.range;
    const isMediaStream =
      contentType.startsWith('video/') || contentType.startsWith('audio/');
    const forceDownload = req.query.download === '1';

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Vary', 'Range');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('Content-Type', contentType);

    if (total === 0) {
      res.setHeader('Content-Length', '0');
      res.status(200).end();
      return;
    }

    const serveRangeSlice = (start: number, end: number) => {
      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', String(chunkSize));
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      const stream = fs.createReadStream(resolved, { start, end });
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
        else res.end();
      });
      res.on('close', () => {
        if (!stream.destroyed) stream.destroy();
      });
      stream.pipe(res);
    };

    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (!match || (!match[1] && !match[2])) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }

      let start: number;
      let end: number;

      if (!match[1] && match[2]) {
        // Suffix byte range: bytes=-N
        const suffixLen = Number(match[2]);
        if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        start = Math.max(0, total - suffixLen);
        end = Math.min(total - 1, start + MAX_MEDIA_STREAM_CHUNK_BYTES - 1);
      } else {
        start = Number(match[1]);
        if (match[2]) {
          const requestedEnd = Number(match[2]);
          end = Math.min(requestedEnd, total - 1, start + MAX_MEDIA_STREAM_CHUNK_BYTES - 1);
        } else {
          // Open-ended Range (e.g. Range: bytes=0-): cap chunk to 4 MiB so Cloud Run never aborts >32 MiB
          end = Math.min(total - 1, start + DEFAULT_MEDIA_STREAM_CHUNK_BYTES - 1);
        }
      }

      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        start >= total ||
        end < start
      ) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }

      serveRangeSlice(start, end);
      return;
    }

    // If a client or proxy sends an un-ranged GET for a >16 MiB video/audio stream,
    // initiate progressive 206 streaming from byte 0 instead of overflowing Cloud Run's 32 MiB cap.
    if (
      req.method === 'GET' &&
      !forceDownload &&
      isMediaStream &&
      total > LARGE_UNRANGED_MEDIA_THRESHOLD_BYTES
    ) {
      const end = Math.min(total - 1, DEFAULT_MEDIA_STREAM_CHUNK_BYTES - 1);
      serveRangeSlice(0, end);
      return;
    }

    res.setHeader('Content-Length', String(total));
    if (req.method === 'HEAD') {
      res.status(200).end();
      return;
    }
    const stream = fs.createReadStream(resolved);
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    res.on('close', () => {
      if (!stream.destroyed) stream.destroy();
    });
    stream.pipe(res);
  };

  app.head('/api/feed/media/:fileName', handleServeFeedMedia);
  app.get('/api/feed/media/:fileName', handleServeFeedMedia);

  // List Feed / Reels posts (paginated, supports tab=all|reels|audio|following, authorId)
  app.get('/api/feed', (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    if (!Array.isArray(db.feedPosts)) db.feedPosts = [];
    const tab = String(req.query.tab || 'all').toLowerCase();
    const authorId = typeof req.query.authorId === 'string' ? req.query.authorId.trim() : '';
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const limit = Math.max(1, Math.min(24, Number(req.query.limit) || 8));

    let items = db.feedPosts.filter((p) => !p.isHidden);

    if (authorId) {
      items = items.filter((p) => p.authorUserId === authorId);
    } else if (tab === 'reels') {
      items = items.filter((p) => p.mediaType === 'video');
    } else if (tab === 'audio') {
      items = items.filter((p) => p.mediaType === 'audio');
    } else if (tab === 'following') {
      if (!req.authUser) {
        res.json({ posts: [], total: 0, hasMore: false });
        return;
      }
      const followedUserIds = new Set<string>();
      for (const f of db.follows || []) {
        if (f.followerUserId !== req.authUser.id) continue;
        if (f.targetUserId) followedUserIds.add(f.targetUserId);
        if (f.targetVendorId) {
          const v = db.vendors.find((ven) => ven.id === f.targetVendorId);
          if (v?.userId) followedUserIds.add(v.userId);
        }
      }
      items = items.filter((p) => followedUserIds.has(p.authorUserId));
    }

    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const total = items.length;
    const sliced = items.slice(offset, offset + limit);
    const posts = sliced.map((p) => buildFeedPostView(p, db, req.authUser?.id));

    res.json({
      posts,
      total,
      hasMore: offset + sliced.length < total,
    });
  });

  // Private Saved Posts for authenticated user only
  app.get('/api/feed/saved', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const uid = req.authUser!.id;
    const items = (db.feedPosts || [])
      .filter((p) => !p.isHidden && Array.isArray(p.savedBy) && p.savedBy.includes(uid))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    res.json({
      posts: items.map((p) => buildFeedPostView(p, db, uid)),
    });
  });

  // Single Feed Post lookup (for shared links & notifications)
  app.get('/api/feed/:postId', (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const post = (db.feedPosts || []).find((p) => p.id === req.params.postId);
    if (!post) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }
    const isAdminOrAuthor =
      req.authUser &&
      (req.authUser.id === post.authorUserId ||
        req.authUser.role === 'OWNER' ||
        req.authUser.role === 'admin');
    if (post.isHidden && !isAdminOrAuthor) {
      res.status(404).json({ error: 'Publicación no disponible.' });
      return;
    }
    res.json({ post: buildFeedPostView(post, db, req.authUser?.id) });
  });

  // Create Free Feed/Reel Post (completely independent of seller plans)
  app.post('/api/feed', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const authUser = req.authUser!;
    if (isFeatureRestricted(authUser, 'publicar_feed')) {
      res.status(403).json({ error: getFeatureRestrictionMessage('publicar_feed') });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;

    const mediaType: FeedMediaType | null =
      body.mediaType === 'video' || body.mediaType === 'audio' ? body.mediaType : null;
    const mediaUrl = typeof body.mediaUrl === 'string' ? body.mediaUrl.trim() : '';
    const coverUrlRaw = typeof body.coverUrl === 'string' ? body.coverUrl.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
    const categoryTag =
      typeof body.categoryTag === 'string' && body.categoryTag.trim()
        ? body.categoryTag.trim().slice(0, 40)
        : mediaType === 'video'
        ? 'Reel'
        : 'Canción';
    const description =
      typeof body.description === 'string' ? body.description.trim().slice(0, 1000) : '';
    const durationSec =
      typeof body.durationSec === 'number' && Number.isFinite(body.durationSec) && body.durationSec > 0
        ? Math.round(body.durationSec)
        : undefined;

    if (!mediaType || !isValidFeedMediaPath(mediaUrl)) {
      res.status(400).json({ error: 'Debes adjuntar un archivo válido de video o audio.' });
      return;
    }

    if (durationSec && mediaType === 'video' && durationSec > MAX_FEED_VIDEO_DURATION_SEC) {
      res.status(400).json({
        error: 'El video supera la duración máxima permitida de 5 minutos (300 segundos).',
      });
      return;
    }
    if (durationSec && mediaType === 'audio' && durationSec > 600) {
      res.status(400).json({
        error: 'El audio supera la duración máxima gratuita de 10 minutos (600 segundos).',
      });
      return;
    }

    const activeVideoJob =
      mediaType === 'video' ? getVideoOptimizationJob({ mediaUrl }) : null;
    if (
      mediaType === 'video' &&
      activeVideoJob?.durationSec &&
      activeVideoJob.durationSec > MAX_FEED_VIDEO_PROBE_GRACE_SEC
    ) {
      res.status(400).json({
        error: 'El video supera la duración máxima permitida de 5 minutos (300 segundos).',
      });
      return;
    }

    let coverUrl: string | undefined;
    if (coverUrlRaw) {
      if (isValidFeedMediaPath(coverUrlRaw)) {
        coverUrl = coverUrlRaw;
      } else {
        const sanitizedCover = sanitizeImageInput(coverUrlRaw);
        if (sanitizedCover) coverUrl = sanitizedCover;
      }
    } else if (activeVideoJob?.posterUrl) {
      coverUrl = activeVideoJob.posterUrl;
    }

    if (!Array.isArray(db.feedPosts)) db.feedPosts = [];

    // Anti-duplicate guard (double clicks / retries within 15 seconds)
    const nowMs = Date.now();
    const effectiveInitialUrl =
      activeVideoJob?.status === 'ready' && activeVideoJob.finalMediaUrl
        ? activeVideoJob.finalMediaUrl
        : mediaUrl;
    const recentDup = db.feedPosts.find(
      (p) =>
        p.authorUserId === authUser.id &&
        (p.mediaUrl === mediaUrl || p.mediaUrl === effectiveInitialUrl) &&
        nowMs - new Date(p.createdAt).getTime() < 15000
    );
    if (recentDup) {
      res.status(200).json({ post: buildFeedPostView(recentDup, db, authUser.id) });
      return;
    }

    const authorMeta = resolveUserSocialMeta(authUser.id, db);
    const newPostId = `post-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    if (activeVideoJob) {
      attachPostToOptimizationJob(newPostId, mediaUrl);
    }

    const newPost: FeedPost = {
      id: newPostId,
      authorUserId: authUser.id,
      authorName: authorMeta.name,
      authorAlias: authorMeta.alias,
      authorAvatar: authorMeta.avatar,
      authorRole: authorMeta.role,
      authorPlanTier: authorMeta.planTier,
      authorManualBadgeTier: authorMeta.manualBadgeTier,
      isOwnerAccount: authorMeta.isOwnerAccount,
      mediaType,
      mediaUrl: effectiveInitialUrl,
      coverUrl,
      title: title || undefined,
      categoryTag,
      description,
      durationSec:
        durationSec ??
        (activeVideoJob?.durationSec ? Math.round(activeVideoJob.durationSec) : undefined),
      processingStatus: activeVideoJob ? activeVideoJob.status : 'ready',
      processingProgress: activeVideoJob ? activeVideoJob.progress : 100,
      processingStage: activeVideoJob?.stage,
      videoWidth: activeVideoJob?.width,
      videoHeight: activeVideoJob?.height,
      originalSizeBytes: activeVideoJob?.originalSizeBytes,
      optimizedSizeBytes: activeVideoJob?.optimizedSizeBytes,
      createdAt: new Date().toISOString(),
      likes: [],
      savedBy: [],
      comments: [],
    };

    db.feedPosts.unshift(newPost);
    saveDb(db);
    res.status(201).json({ post: buildFeedPostView(newPost, db, authUser.id) });
  });

  // Update own Feed post (title, categoryTag, description)
  app.put('/api/feed/:postId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const post = (db.feedPosts || []).find((p) => p.id === req.params.postId);
    if (!post) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }
    if (post.authorUserId !== req.authUser!.id) {
      res.status(403).json({ error: 'Solo el autor puede editar esta publicación.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    if (typeof body.title === 'string') {
      post.title = body.title.trim().slice(0, 120) || undefined;
    }
    if (typeof body.categoryTag === 'string' && body.categoryTag.trim()) {
      post.categoryTag = body.categoryTag.trim().slice(0, 40);
    }
    if (typeof body.description === 'string') {
      post.description = body.description.trim().slice(0, 1000);
    }
    post.updatedAt = new Date().toISOString();

    saveDb(db);
    res.json({ post: buildFeedPostView(post, db, req.authUser!.id) });
  });

  // Delete Feed post (author or OWNER/admin)
  app.delete('/api/feed/:postId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const idx = (db.feedPosts || []).findIndex((p) => p.id === req.params.postId);
    if (idx === -1) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }
    const post = db.feedPosts[idx];
    const isAdminOrOwner = req.authUser!.role === 'OWNER' || req.authUser!.role === 'admin';
    if (post.authorUserId !== req.authUser!.id && !isAdminOrOwner) {
      res.status(403).json({ error: 'No tienes permiso para eliminar esta publicación.' });
      return;
    }

    db.feedPosts.splice(idx, 1);
    tryDeleteStoredFeedMediaIfUnused(post.mediaUrl, db);
    tryDeleteStoredFeedMediaIfUnused(post.coverUrl, db);

    if (isAdminOrOwner && post.authorUserId !== req.authUser!.id) {
      appendAuditLog(db, {
        actorId: req.authUser!.id,
        actorRole: req.authUser!.role,
        action: 'eliminar_publicacion_feed',
        targetType: 'feed_post',
        targetId: post.id,
        summary: `Publicación de ${post.authorAlias} eliminada por moderación.`,
      });
    }

    saveDb(db);
    res.json({ ok: true, deletedPostId: post.id });
  });

  // Toggle Like on Feed post (1 per user enforced server-side; supports forceLike for double tap)
  app.post('/api/feed/:postId/like', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const post = (db.feedPosts || []).find((p) => p.id === req.params.postId);
    if (!post || post.isHidden) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }
    if (!Array.isArray(post.likes)) post.likes = [];
    const uid = req.authUser!.id;
    const forceLike = Boolean(req.body?.forceLike);
    const idx = post.likes.indexOf(uid);
    let likedByMe = false;

    if (idx !== -1) {
      if (forceLike) {
        res.json({ likedByMe: true, likesCount: post.likes.length, alreadyLiked: true });
        return;
      }
      post.likes.splice(idx, 1);
      likedByMe = false;
    } else {
      post.likes.push(uid);
      likedByMe = true;
      pushFeedNotification(db, {
        targetUserId: post.authorUserId,
        actorUser: req.authUser!,
        type: 'like',
        postId: post.id,
        postTitle: post.title || post.categoryTag,
      });
    }

    saveDb(db);
    res.json({ likedByMe, likesCount: post.likes.length });
  });

  // Increment view on Feed post
  app.post('/api/feed/:postId/view', (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const post = (db.feedPosts || []).find((p) => p.id === req.params.postId);
    if (!post || post.isHidden) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }
    if (!Array.isArray(post.viewedBy)) post.viewedBy = [];
    post.viewsCount = (post.viewsCount || 0) + 1;
    post.viewedBy.push({
      userId: req.authUser?.id,
      viewedAt: new Date().toISOString(),
    });
    if (post.viewedBy.length > 5000) {
      post.viewedBy = post.viewedBy.slice(-5000);
    }
    saveDb(db);
    res.json({ ok: true, viewsCount: post.viewsCount });
  });

  // Record share on Feed post
  app.post('/api/feed/:postId/share', (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const post = (db.feedPosts || []).find((p) => p.id === req.params.postId);
    if (!post || post.isHidden) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }
    if (!Array.isArray(post.shares)) post.shares = [];
    post.sharesCount = (post.sharesCount || 0) + 1;
    post.shares.push({
      userId: req.authUser?.id,
      sharedAt: new Date().toISOString(),
      platform: typeof req.body?.platform === 'string' ? req.body.platform.slice(0, 50) : 'direct',
    });
    saveDb(db);
    res.json({ ok: true, sharesCount: post.sharesCount });
  });

  // Inspect interactions on Feed post
  app.get('/api/feed/:postId/interactions', (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const post = (db.feedPosts || []).find((p) => p.id === req.params.postId);
    if (!post) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }
    const likesArr = Array.isArray(post.likes) ? post.likes : [];
    const savedArr = Array.isArray(post.savedBy) ? post.savedBy : [];
    const commentsArr = Array.isArray(post.comments) ? post.comments : [];

    const likedUsers = likesArr.map((uid) => {
      const meta = resolveUserSocialMeta(uid, db);
      return {
        userId: uid,
        name: meta.name,
        artistAlias: meta.alias,
        avatarUrl: meta.avatar,
        role: meta.role,
        planTier: meta.planTier,
        manualBadgeTier: meta.manualBadgeTier,
        isOwnerAccount: meta.isOwnerAccount,
      };
    });

    const savedUsers = savedArr.map((uid) => {
      const meta = resolveUserSocialMeta(uid, db);
      return {
        userId: uid,
        name: meta.name,
        artistAlias: meta.alias,
        avatarUrl: meta.avatar,
        role: meta.role,
        planTier: meta.planTier,
        manualBadgeTier: meta.manualBadgeTier,
        isOwnerAccount: meta.isOwnerAccount,
      };
    });

    res.json({
      postId: post.id,
      viewsCount: post.viewsCount || 0,
      sharesCount: post.sharesCount || 0,
      likesCount: likesArr.length,
      commentsCount: commentsArr.length,
      likedUsers,
      savedUsers,
      comments: commentsArr,
      shares: Array.isArray(post.shares) ? post.shares : [],
    });
  });

  // Toggle Save on Feed post (strictly private per user)
  app.post('/api/feed/:postId/save', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const post = (db.feedPosts || []).find((p) => p.id === req.params.postId);
    if (!post || post.isHidden) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }
    if (!Array.isArray(post.savedBy)) post.savedBy = [];
    const uid = req.authUser!.id;
    const idx = post.savedBy.indexOf(uid);
    let savedByMe = false;

    if (idx !== -1) {
      post.savedBy.splice(idx, 1);
      savedByMe = false;
    } else {
      post.savedBy.push(uid);
      savedByMe = true;
    }

    saveDb(db);
    res.json({ savedByMe });
  });

  // Add Comment / Reply on Feed post
  app.post('/api/feed/:postId/comments', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    if (isFeatureRestricted(req.authUser, 'publicar_feed')) {
      res.status(403).json({ error: getFeatureRestrictionMessage('publicar_feed') });
      return;
    }
    const post = (db.feedPosts || []).find((p) => p.id === req.params.postId);
    if (!post || post.isHidden) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const content = typeof body.content === 'string' ? body.content.trim().slice(0, 500) : '';
    const parentCommentId =
      typeof body.parentCommentId === 'string' && body.parentCommentId.trim()
        ? body.parentCommentId.trim()
        : undefined;

    if (!content) {
      res.status(400).json({ error: 'Escribe un comentario antes de enviar.' });
      return;
    }

    if (!Array.isArray(post.comments)) post.comments = [];
    const actorMeta = resolveUserSocialMeta(req.authUser!.id, db);
    const parentComment = parentCommentId
      ? post.comments.find((c) => c.id === parentCommentId)
      : undefined;

    const newComment: FeedComment = {
      id: `cmt-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      postId: post.id,
      authorUserId: req.authUser!.id,
      authorName: actorMeta.name,
      authorAlias: actorMeta.alias,
      authorAvatar: actorMeta.avatar,
      authorRole: actorMeta.role,
      authorPlanTier: actorMeta.planTier,
      authorManualBadgeTier: actorMeta.manualBadgeTier,
      isOwnerAccount: actorMeta.isOwnerAccount,
      content,
      parentCommentId: parentComment ? parentComment.id : undefined,
      createdAt: new Date().toISOString(),
    };

    post.comments.push(newComment);

    // Notify post author
    pushFeedNotification(db, {
      targetUserId: post.authorUserId,
      actorUser: req.authUser!,
      type: 'comment',
      postId: post.id,
      postTitle: post.title || post.categoryTag,
      commentExcerpt: content.slice(0, 90),
    });

    // Notify parent comment author if reply and distinct from post author
    if (
      parentComment &&
      parentComment.authorUserId !== post.authorUserId &&
      parentComment.authorUserId !== req.authUser!.id
    ) {
      pushFeedNotification(db, {
        targetUserId: parentComment.authorUserId,
        actorUser: req.authUser!,
        type: 'reply',
        postId: post.id,
        postTitle: post.title || post.categoryTag,
        commentExcerpt: content.slice(0, 90),
      });
    }

    saveDb(db);
    const view = buildFeedPostView(post, db, req.authUser!.id);
    res.status(201).json({
      comment: newComment,
      comments: view.comments,
      commentsCount: view.commentsCount,
    });
  });

  // Delete Comment (comment author, post author, or OWNER/admin)
  app.delete(
    '/api/feed/:postId/comments/:commentId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const post = (db.feedPosts || []).find((p) => p.id === req.params.postId);
      if (!post) {
        res.status(404).json({ error: 'Publicación no encontrada.' });
        return;
      }
      const comment = (post.comments || []).find((c) => c.id === req.params.commentId);
      if (!comment) {
        res.status(404).json({ error: 'Comentario no encontrado.' });
        return;
      }

      const uid = req.authUser!.id;
      const isAdminOrOwner = req.authUser!.role === 'OWNER' || req.authUser!.role === 'admin';
      if (comment.authorUserId !== uid && post.authorUserId !== uid && !isAdminOrOwner) {
        res.status(403).json({ error: 'No tienes permiso para eliminar este comentario.' });
        return;
      }

      post.comments = (post.comments || []).filter(
        (c) => c.id !== comment.id && c.parentCommentId !== comment.id
      );
      saveDb(db);
      const view = buildFeedPostView(post, db, uid);
      res.json({ comments: view.comments, commentsCount: view.commentsCount });
    }
  );

  // Report Post or Comment
  app.post('/api/feed/:postId/report', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const post = (db.feedPosts || []).find((p) => p.id === req.params.postId);
    if (!post) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const reason =
      typeof body.reason === 'string' && body.reason.trim()
        ? body.reason.trim().slice(0, 120)
        : 'Contenido inapropiado';
    const details =
      typeof body.details === 'string' ? body.details.trim().slice(0, 500) : undefined;

    if (!Array.isArray(db.feedReports)) db.feedReports = [];
    const report: FeedReport = {
      id: `frep-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      targetType: 'post',
      postId: post.id,
      postTitle: post.title || post.categoryTag,
      postExcerpt: post.description.slice(0, 140),
      targetAuthorAlias: post.authorAlias,
      reporterUserId: req.authUser!.id,
      reporterAlias: req.authUser!.artistAlias || req.authUser!.name,
      reason,
      details,
      status: 'pendiente',
      createdAt: new Date().toISOString(),
    };
    db.feedReports.unshift(report);
    saveDb(db);
    res.status(201).json({ report });
  });

  app.post(
    '/api/feed/:postId/comments/:commentId/report',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const post = (db.feedPosts || []).find((p) => p.id === req.params.postId);
      const comment = post?.comments?.find((c) => c.id === req.params.commentId);
      if (!post || !comment) {
        res.status(404).json({ error: 'Comentario no encontrado.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const reason =
        typeof body.reason === 'string' && body.reason.trim()
          ? body.reason.trim().slice(0, 120)
          : 'Comentario ofensivo o spam';
      const details =
        typeof body.details === 'string' ? body.details.trim().slice(0, 500) : undefined;

      if (!Array.isArray(db.feedReports)) db.feedReports = [];
      const report: FeedReport = {
        id: `frep-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        targetType: 'comment',
        postId: post.id,
        commentId: comment.id,
        postTitle: post.title || post.categoryTag,
        commentExcerpt: comment.content.slice(0, 140),
        targetAuthorAlias: comment.authorAlias,
        reporterUserId: req.authUser!.id,
        reporterAlias: req.authUser!.artistAlias || req.authUser!.name,
        reason,
        details,
        status: 'pendiente',
        createdAt: new Date().toISOString(),
      };
      db.feedReports.unshift(report);
      saveDb(db);
      res.status(201).json({ report });
    }
  );

  // User Notifications Routes
  app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const uid = req.authUser!.id;
    const items = (db.notifications || [])
      .filter((n) => n.userId === uid)
      .slice(0, 60)
      .map((n) => {
        if (
          n.type === 'report_received' ||
          n.type === 'report_update' ||
          n.type === 'new_user_report' ||
          n.type === 'account_warning' ||
          n.type === 'account_restriction' ||
          n.type === 'account_reactivated'
        ) {
          return n;
        }
        const actorMeta = resolveUserSocialMeta(n.actorUserId, db);
        return {
          ...n,
          actorAlias: actorMeta.alias,
          actorAvatar: actorMeta.avatar,
          actorRole: actorMeta.role,
          actorPlanTier: actorMeta.planTier,
          actorManualBadgeTier: actorMeta.manualBadgeTier,
          isActorOwner: actorMeta.isOwnerAccount,
        };
      });
    const unreadCount = items.filter((n) => !n.read).length;
    res.json({ notifications: items, unreadCount });
  });

  app.put('/api/notifications/read', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const uid = req.authUser!.id;
    const body = (req.body || {}) as Record<string, unknown>;
    const notifId = typeof body.id === 'string' ? body.id : '';
    const markAll = Boolean(body.all) || !notifId;

    for (const n of db.notifications || []) {
      if (n.userId !== uid) continue;
      if (markAll || n.id === notifId) {
        n.read = true;
      }
    }
    saveDb(db);
    const unreadCount = (db.notifications || []).filter((n) => n.userId === uid && !n.read).length;
    res.json({ ok: true, unreadCount });
  });

  // ==========================================
  // STORE PRODUCT SOCIAL INTERACTIONS & METRICS
  // ==========================================

  // 1. Toggle or Force Like on Product (🎵 Note like)
  app.post('/api/products/:productId/like', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const product = (db.products || []).find((p) => p.id === req.params.productId);
    if (!product) {
      res.status(404).json({ error: 'Producto no encontrado.' });
      return;
    }
    if (!Array.isArray(product.likes)) product.likes = [];
    const uid = req.authUser!.id;
    const forceLike = Boolean(req.body?.forceLike);
    const idx = product.likes.indexOf(uid);
    let likedByMe = false;

    if (idx !== -1) {
      if (forceLike) {
        res.json({ likedByMe: true, likesCount: product.likes.length, alreadyLiked: true });
        return;
      }
      product.likes.splice(idx, 1);
      likedByMe = false;
    } else {
      product.likes.push(uid);
      likedByMe = true;
      const vendor = db.vendors.find((v) => v.id === product.producerId);
      if (vendor?.userId) {
        pushFeedNotification(db, {
          targetUserId: vendor.userId,
          actorUser: req.authUser!,
          type: 'like',
          title: 'Nuevo Me gusta en tu producto musical 🎵',
          message: `${req.authUser!.artistAlias || req.authUser!.name} dio me gusta a ${product.title}`,
        });
      }
    }
    product.likesCount = product.likes.length;
    saveDb(db);
    res.json({ likedByMe, likesCount: product.likes.length });
  });

  // 2. Toggle Save on Product
  app.post('/api/products/:productId/save', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const product = (db.products || []).find((p) => p.id === req.params.productId);
    if (!product) {
      res.status(404).json({ error: 'Producto no encontrado.' });
      return;
    }
    if (!Array.isArray(product.savedBy)) product.savedBy = [];
    const uid = req.authUser!.id;
    const idx = product.savedBy.indexOf(uid);
    let savedByMe = false;
    if (idx !== -1) {
      product.savedBy.splice(idx, 1);
      savedByMe = false;
    } else {
      product.savedBy.push(uid);
      savedByMe = true;
    }
    saveDb(db);
    res.json({ savedByMe });
  });

  // 3. Add Comment to Product («¡Hey bro, me gustó esa canción!»)
  app.post('/api/products/:productId/comments', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const product = (db.products || []).find((p) => p.id === req.params.productId);
    if (!product) {
      res.status(404).json({ error: 'Producto no encontrado.' });
      return;
    }
    const rawContent = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    if (!rawContent || rawContent.length < 2) {
      res.status(400).json({ error: 'El comentario debe contener al menos 2 caracteres.' });
      return;
    }
    if (rawContent.length > 500) {
      res.status(400).json({ error: 'El comentario no puede superar los 500 caracteres.' });
      return;
    }
    if (!Array.isArray(product.comments)) product.comments = [];
    const actorMeta = resolveUserSocialMeta(req.authUser!.id, db);
    const newComment: ProductComment = {
      id: `pcom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: product.id,
      authorUserId: req.authUser!.id,
      authorName: actorMeta.name,
      authorAlias: actorMeta.alias,
      authorAvatar: actorMeta.avatar,
      authorRole: actorMeta.role,
      authorPlanTier: actorMeta.planTier,
      authorManualBadgeTier: actorMeta.manualBadgeTier,
      isOwnerAccount: actorMeta.isOwnerAccount,
      content: rawContent,
      createdAt: new Date().toISOString(),
    };
    product.comments.push(newComment);
    product.commentsCount = product.comments.length;

    const vendor = db.vendors.find((v) => v.id === product.producerId);
    if (vendor?.userId) {
      pushFeedNotification(db, {
        targetUserId: vendor.userId,
        actorUser: req.authUser!,
        type: 'comment',
        title: 'Nuevo comentario en tu producto musical',
        message: `${actorMeta.alias}: "${rawContent.slice(0, 60)}"`,
      });
    }

    saveDb(db);
    res.json({ comment: newComment, commentsCount: product.comments.length });
  });

  // 4. Delete Comment on Product
  app.delete('/api/products/:productId/comments/:commentId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const product = (db.products || []).find((p) => p.id === req.params.productId);
    if (!product) {
      res.status(404).json({ error: 'Producto no encontrado.' });
      return;
    }
    if (!Array.isArray(product.comments)) product.comments = [];
    const comment = product.comments.find((c) => c.id === req.params.commentId);
    if (!comment) {
      res.status(404).json({ error: 'Comentario no encontrado.' });
      return;
    }
    const vendor = db.vendors.find((v) => v.id === product.producerId);
    const canDelete =
      comment.authorUserId === req.authUser!.id ||
      vendor?.userId === req.authUser!.id ||
      req.authUser!.role === 'OWNER' ||
      req.authUser!.role === 'admin';
    if (!canDelete) {
      res.status(403).json({ error: 'No tienes permiso para eliminar este comentario.' });
      return;
    }
    product.comments = product.comments.filter((c) => c.id !== comment.id);
    product.commentsCount = product.comments.length;
    saveDb(db);
    res.json({ ok: true, commentId: comment.id });
  });

  // 5. Share Product
  app.post('/api/products/:productId/share', (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const product = (db.products || []).find((p) => p.id === req.params.productId);
    if (!product) {
      res.status(404).json({ error: 'Producto no encontrado.' });
      return;
    }
    if (!Array.isArray(product.shares)) product.shares = [];
    product.shares.push({
      userId: req.authUser?.id,
      sharedAt: new Date().toISOString(),
      platform: typeof req.body?.platform === 'string' ? req.body.platform.slice(0, 50) : 'direct',
    });
    product.sharesCount = product.shares.length;
    saveDb(db);
    res.json({ ok: true, sharesCount: product.sharesCount });
  });

  // 6. View Product (increment views counter)
  app.post('/api/products/:productId/view', (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const product = (db.products || []).find((p) => p.id === req.params.productId);
    if (!product) {
      res.status(404).json({ error: 'Producto no encontrado.' });
      return;
    }
    product.viewsCount = (product.viewsCount || 0) + 1;
    saveDb(db);
    res.json({ ok: true, viewsCount: product.viewsCount });
  });

  // 7. Play Product Demo / Beat / Song (Requires strictly >= 5 seconds of continuous listening)
  app.post('/api/products/:productId/play', (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const product = (db.products || []).find((p) => p.id === req.params.productId);
    if (!product) {
      res.status(404).json({ error: 'Producto no encontrado.' });
      return;
    }
    const durationSec = Number(req.body?.durationSec) || 0;
    if (durationSec < 5) {
      res.status(400).json({ error: 'La reproducción solo se contabiliza tras 5 segundos de escucha continua.' });
      return;
    }
    if (!Array.isArray(db.productPlays)) db.productPlays = [];
    product.playsCount = (product.playsCount || 0) + 1;
    db.productPlays.push({
      id: `play-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: product.id,
      userId: req.authUser?.id,
      playedAt: new Date().toISOString(),
      durationSec: Math.round(durationSec),
    });
    if (db.productPlays.length > 50000) {
      db.productPlays = db.productPlays.slice(-50000);
    }
    saveDb(db);
    res.json({ ok: true, playsCount: product.playsCount });
  });

  // 8. Get Product Interactions summary
  app.get('/api/products/:productId/interactions', (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const product = (db.products || []).find((p) => p.id === req.params.productId);
    if (!product) {
      res.status(404).json({ error: 'Producto no encontrado.' });
      return;
    }
    const likesArr = Array.isArray(product.likes) ? product.likes : [];
    const savedArr = Array.isArray(product.savedBy) ? product.savedBy : [];
    const commentsArr = Array.isArray(product.comments) ? product.comments : [];
    const playsArr = (db.productPlays || []).filter((pl) => pl.productId === product.id);

    const likedUsers = likesArr.map((uid) => {
      const meta = resolveUserSocialMeta(uid, db);
      return {
        userId: uid,
        name: meta.name,
        artistAlias: meta.alias,
        avatarUrl: meta.avatar,
        role: meta.role,
        planTier: meta.planTier,
        manualBadgeTier: meta.manualBadgeTier,
        isOwnerAccount: meta.isOwnerAccount,
      };
    });

    const savedUsers = savedArr.map((uid) => {
      const meta = resolveUserSocialMeta(uid, db);
      return {
        userId: uid,
        name: meta.name,
        artistAlias: meta.alias,
        avatarUrl: meta.avatar,
        role: meta.role,
      };
    });

    const recentPlays = playsArr.slice(-20).reverse().map((pl) => {
      const meta = pl.userId ? resolveUserSocialMeta(pl.userId, db) : null;
      return {
        userId: pl.userId,
        name: meta ? meta.name : 'Oyente Anónimo',
        artistAlias: meta ? meta.alias : 'Oyente Anónimo',
        avatarUrl: meta?.avatar,
        playedAt: pl.playedAt,
        durationSec: pl.durationSec,
      };
    });

    res.json({
      productId: product.id,
      likesCount: likesArr.length,
      savedCount: savedArr.length,
      sharesCount: product.sharesCount || 0,
      viewsCount: product.viewsCount || 0,
      playsCount: product.playsCount || 0,
      commentsCount: commentsArr.length,
      likedUsers,
      savedUsers,
      comments: commentsArr,
      recentPlays,
    });
  });

  // ==========================================
  // PROFILE VISITS & HISTORY (TIKTOK STYLE)
  // ==========================================

  // 1. Get my visitor history with mutual consent rule
  app.get('/api/profile/visits', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const myUser = db.users.find((u) => u.id === req.authUser!.id);
    if (!myUser) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    const myViewsEnabled = myUser.profileViewsEnabled !== false;

    if (!myViewsEnabled) {
      res.json({
        enabled: false,
        visits: [],
        totalVisits: (db.profileVisits || []).filter((v) => v.targetUserId === myUser.id).length,
      });
      return;
    }

    const allVisits = (db.profileVisits || []).filter((v) => v.targetUserId === myUser.id);
    // Mutual consent: only show visitors who also have profileViewsEnabled !== false
    const filteredVisits = allVisits.filter((visit) => {
      const visitor = db.users.find((u) => u.id === visit.visitorUserId);
      return visitor ? visitor.profileViewsEnabled !== false : false;
    });

    filteredVisits.sort((a, b) => new Date(b.visitedAt).getTime() - new Date(a.visitedAt).getTime());

    const enriched = filteredVisits.map((v) => {
      const meta = resolveUserSocialMeta(v.visitorUserId, db);
      return {
        ...v,
        visitorName: meta.name,
        visitorAlias: meta.alias,
        visitorAvatar: meta.avatar,
        visitorRole: meta.role,
        visitorPlanTier: meta.planTier,
        visitorBadgeTier: meta.manualBadgeTier,
        isVisitorOwner: meta.isOwnerAccount,
      };
    });

    res.json({
      enabled: true,
      visits: enriched,
      totalVisits: allVisits.length,
    });
  });

  // 2. Update my profile views privacy setting (toggle on/off)
  app.put('/api/profile/visits/settings', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const myUser = db.users.find((u) => u.id === req.authUser!.id);
    if (!myUser) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    const enabled = Boolean(req.body?.enabled);
    myUser.profileViewsEnabled = enabled;
    saveDb(db);
    res.json({ ok: true, profileViewsEnabled: enabled });
  });

  // 3. Record a profile visit
  app.post('/api/profile/visits/record/:targetUserId', (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const targetUserId = String(req.params.targetUserId || '').trim();
    if (!targetUserId) {
      res.status(400).json({ error: 'ID de usuario requerido.' });
      return;
    }
    const targetUser = db.users.find((u) => u.id === targetUserId);
    if (!targetUser) {
      res.status(404).json({ error: 'Usuario destino no encontrado.' });
      return;
    }

    if (!Array.isArray(db.profileVisits)) db.profileVisits = [];
    const visitorUser = req.authUser;

    if (visitorUser && visitorUser.id !== targetUserId) {
      const meta = resolveUserSocialMeta(visitorUser.id, db);
      const existing = db.profileVisits.find(
        (pv) => pv.targetUserId === targetUserId && pv.visitorUserId === visitorUser.id
      );
      if (existing) {
        existing.visitedAt = new Date().toISOString();
        existing.visitorName = meta.name;
        existing.visitorAlias = meta.alias;
        existing.visitorAvatar = meta.avatar;
      } else {
        db.profileVisits.push({
          id: `pvis-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          targetUserId,
          visitorUserId: visitorUser.id,
          visitorName: meta.name,
          visitorAlias: meta.alias,
          visitorAvatar: meta.avatar,
          visitorRole: meta.role,
          visitorPlanTier: meta.planTier,
          visitorBadgeTier: meta.manualBadgeTier,
          isVisitorOwner: meta.isOwnerAccount,
          visitedAt: new Date().toISOString(),
        });
      }
      if (db.profileVisits.length > 10000) {
        db.profileVisits = db.profileVisits.slice(-10000);
      }
    }

    targetUser.profileViewsCount = (targetUser.profileViewsCount || 0) + 1;
    saveDb(db);
    res.json({ ok: true, viewsCount: targetUser.profileViewsCount });
  });

  // ==========================================
  // CREATOR & ADMIN ANALYTICS
  // ==========================================

  // Creator analytics endpoint
  app.get('/api/creator/analytics', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const myUser = req.authUser!;
    const vendor = db.vendors.find((v) => v.userId === myUser.id);

    const myPosts = (db.feedPosts || []).filter((p) => p.authorUserId === myUser.id);
    const myProducts = vendor ? (db.products || []).filter((p) => p.producerId === vendor.id) : [];

    let totalVideoViews = 0;
    let totalPostLikes = 0;
    let totalPostComments = 0;
    let totalPostShares = 0;
    for (const post of myPosts) {
      totalVideoViews += post.viewsCount || 0;
      totalPostLikes += Array.isArray(post.likes) ? post.likes.length : 0;
      totalPostComments += Array.isArray(post.comments) ? post.comments.length : 0;
      totalPostShares += post.sharesCount || (Array.isArray(post.shares) ? post.shares.length : 0);
    }

    let totalProductViews = 0;
    let totalProductPlays = 0;
    let totalProductLikes = 0;
    let totalProductComments = 0;
    let totalProductShares = 0;
    for (const prod of myProducts) {
      totalProductViews += prod.viewsCount || 0;
      totalProductPlays += prod.playsCount || 0;
      totalProductLikes += Array.isArray(prod.likes) ? prod.likes.length : 0;
      totalProductComments += Array.isArray(prod.comments) ? prod.comments.length : 0;
      totalProductShares += prod.sharesCount || (Array.isArray(prod.shares) ? prod.shares.length : 0);
    }

    const profileVisits = (db.profileVisits || []).filter((pv) => pv.targetUserId === myUser.id);

    res.json({
      creatorId: myUser.id,
      vendorId: vendor?.id,
      profileViewsCount: profileVisits.length,
      totalPlays: totalVideoViews + totalProductPlays,
      totalLikesReceived: totalPostLikes + totalProductLikes,
      totalCommentsReceived: totalPostComments + totalProductComments,
      totalSharesCount: totalPostShares + totalProductShares,
      postsBreakdown: myPosts.map((p) => ({
        id: p.id,
        title: p.title || p.categoryTag,
        mediaType: p.mediaType,
        coverUrl: p.coverUrl,
        viewsCount: p.viewsCount || 0,
        likesCount: Array.isArray(p.likes) ? p.likes.length : 0,
        commentsCount: Array.isArray(p.comments) ? p.comments.length : 0,
        sharesCount: p.sharesCount || 0,
        createdAt: p.createdAt,
      })),
      productsBreakdown: myProducts.map((p) => ({
        id: p.id,
        title: p.title,
        category: p.category,
        coverUrl: p.coverUrl,
        price: p.price,
        currency: p.currency,
        viewsCount: p.viewsCount || 0,
        playsCount: p.playsCount || 0,
        likesCount: Array.isArray(p.likes) ? p.likes.length : 0,
        commentsCount: Array.isArray(p.comments) ? p.comments.length : 0,
        sharesCount: p.sharesCount || 0,
        salesCount: p.salesCount || 0,
        createdAt: p.createdAt,
      })),
      recentVisitors: profileVisits.slice(-10).reverse().map((pv) => {
        const meta = resolveUserSocialMeta(pv.visitorUserId, db);
        return {
          userId: pv.visitorUserId,
          name: meta.name,
          artistAlias: meta.alias,
          avatarUrl: meta.avatar,
          visitedAt: pv.visitedAt,
        };
      }),
    });
  });

  // Admin general analytics endpoint
  app.get('/api/admin/analytics', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.authUser?.role !== 'OWNER' && req.authUser?.role !== 'admin') {
      res.status(403).json({ error: 'Acceso restringido a administradores.' });
      return;
    }
    const db = getDb();
    let totalFeedViews = 0;
    let totalReelPlays = 0;
    let totalPostLikes = 0;
    let totalPostComments = 0;
    let totalPostShares = 0;

    for (const post of db.feedPosts || []) {
      totalFeedViews += post.viewsCount || 0;
      if (post.mediaType === 'video') {
        totalReelPlays += post.viewsCount || 0;
      }
      totalPostLikes += Array.isArray(post.likes) ? post.likes.length : 0;
      totalPostComments += Array.isArray(post.comments) ? post.comments.length : 0;
      totalPostShares += post.sharesCount || 0;
    }

    let totalDemoPlays = 0;
    let totalProductLikes = 0;
    let totalProductComments = 0;
    let totalProductShares = 0;
    let totalProductViews = 0;

    for (const prod of db.products || []) {
      totalProductViews += prod.viewsCount || 0;
      totalDemoPlays += prod.playsCount || 0;
      totalProductLikes += Array.isArray(prod.likes) ? prod.likes.length : 0;
      totalProductComments += Array.isArray(prod.comments) ? prod.comments.length : 0;
      totalProductShares += prod.sharesCount || 0;
    }

    const totalProfileVisits = (db.profileVisits || []).length;
    const totalGlobalViews = totalFeedViews + totalProductViews + totalProfileVisits;
    const totalGlobalLikes = totalPostLikes + totalProductLikes;
    const totalGlobalComments = totalPostComments + totalProductComments;
    const totalGlobalShares = totalPostShares + totalProductShares;

    // Top Reels
    const topReels = (db.feedPosts || [])
      .filter((p) => p.mediaType === 'video' && !p.isHidden)
      .sort((a, b) => ((b.viewsCount || 0) + (b.likes?.length || 0) * 2) - ((a.viewsCount || 0) + (a.likes?.length || 0) * 2))
      .slice(0, 8)
      .map((p) => ({
        id: p.id,
        title: p.title || p.categoryTag,
        authorAlias: p.authorAlias,
        authorUserId: p.authorUserId,
        viewsCount: p.viewsCount || 0,
        likesCount: p.likes?.length || 0,
        commentsCount: p.comments?.length || 0,
        coverUrl: p.coverUrl,
      }));

    // Top Products
    const topProducts = (db.products || [])
      .slice()
      .sort((a, b) => ((b.playsCount || 0) + (b.likes?.length || 0) * 2 + (b.salesCount || 0) * 5) - ((a.playsCount || 0) + (a.likes?.length || 0) * 2 + (a.salesCount || 0) * 5))
      .slice(0, 8)
      .map((p) => ({
        id: p.id,
        title: p.title,
        producerName: p.producerName,
        category: p.category,
        playsCount: p.playsCount || 0,
        likesCount: p.likes?.length || 0,
        salesCount: p.salesCount || 0,
        coverUrl: p.coverUrl,
      }));

    // Top Creators
    const creatorStatsMap = new Map<string, { userId: string; alias: string; avatarUrl?: string; totalEngagement: number; postsCount: number; productsCount: number }>();
    for (const u of db.users || []) {
      const likes = computeTotalLikesReceived(u.id, db);
      const visits = (db.profileVisits || []).filter((pv) => pv.targetUserId === u.id).length;
      creatorStatsMap.set(u.id, {
        userId: u.id,
        alias: u.artistAlias || u.name,
        avatarUrl: u.avatarUrl,
        totalEngagement: likes * 2 + visits,
        postsCount: (db.feedPosts || []).filter((p) => p.authorUserId === u.id).length,
        productsCount: (db.products || []).filter((p) => {
          const v = db.vendors.find((ven) => ven.id === p.producerId);
          return v?.userId === u.id;
        }).length,
      });
    }

    const topCreators = Array.from(creatorStatsMap.values())
      .filter((c) => c.postsCount > 0 || c.productsCount > 0)
      .sort((a, b) => b.totalEngagement - a.totalEngagement)
      .slice(0, 6);

    res.json({
      totalGlobalViews,
      totalReelPlays,
      totalDemoPlays,
      totalFeedViews,
      totalProductViews,
      totalProfileVisits,
      totalGlobalLikes,
      totalGlobalComments,
      totalGlobalShares,
      topReels,
      topProducts,
      topCreators,
      totalUsers: (db.users || []).length,
      totalProducts: (db.products || []).length,
      totalPosts: (db.feedPosts || []).length,
    });
  });

  // OTP & Account Security Helpers (strictly real channels, no code leaks)
  const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
  const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
  const OTP_MAX_ATTEMPTS = 5;
  const OTP_MAX_HOURLY_SENDS = 5;

  function pruneOtpHistory(history: number[] | undefined): number[] {
    const cutoff = Date.now() - 60 * 60 * 1000;
    return (history || []).filter((ts) => ts > cutoff);
  }

  async function issueUserOtpChallenge(params: {
    db: ServerDatabase;
    user: StoredUser;
    slotKey: string;
    purpose: OtpChallengeState['purpose'];
    channel: 'email' | 'sms';
    targetValue: string;
    pendingPayload?: Record<string, string>;
    emailSubject?: string;
    emailTitle?: string;
    emailParagraphs?: string[];
    smsBodyBuilder?: (code: string) => string;
    ctaLabel?: string;
    ctaUrl?: string;
  }): Promise<{
    ok: boolean;
    status: number;
    error?: string;
    providerConfigured: boolean;
    resendAfterSec?: number;
  }> {
    const { db, user, slotKey, purpose, channel, targetValue } = params;
    const now = Date.now();
    if (!user.otpChallenges) user.otpChallenges = {};
    const existing = user.otpChallenges[slotKey];

    if (existing && !existing.consumedAt && existing.resendAvailableAt > now) {
      const waitSec = Math.max(1, Math.ceil((existing.resendAvailableAt - now) / 1000));
      return {
        ok: false,
        status: 429,
        providerConfigured: true,
        resendAfterSec: waitSec,
        error: `Espera ${waitSec} segundos antes de solicitar otro código.`,
      };
    }

    const recentHistory = pruneOtpHistory(user.otpSendHistory);
    if (recentHistory.length >= OTP_MAX_HOURLY_SENDS) {
      user.otpSendHistory = recentHistory;
      return {
        ok: false,
        status: 429,
        providerConfigured: true,
        error: 'Alcanzaste el límite temporal de envíos de verificación por hora. Intenta más tarde.',
      };
    }

    if (channel === 'email') {
      const smtp = getSmtpStatus();
      if (!smtp.configured) {
        return {
          ok: false,
          status: 503,
          providerConfigured: false,
          error:
            'El servicio de correo SMTP no está configurado en el servidor todavía. No es posible enviar códigos por correo hasta configurar las variables SMTP.',
        };
      }
    } else {
      const sms = getSmsStatus();
      if (!sms.configured) {
        return {
          ok: false,
          status: 503,
          providerConfigured: false,
          error:
            'El servicio SMS real (Twilio) no está configurado en el servidor todavía. Configura TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN y TWILIO_FROM_NUMBER o usa otro método.',
        };
      }
    }

    const code = generateNumericOtpCode(6);
    const scope = `${user.id}:${purpose}:${targetValue}`;
    const challenge: OtpChallengeState = {
      id: `otp-${now}-${crypto.randomBytes(3).toString('hex')}`,
      purpose,
      channel,
      targetValue,
      codeHash: hashOtpCode(code, scope),
      expiresAt: now + OTP_TTL_MS,
      resendAvailableAt: now + OTP_RESEND_COOLDOWN_MS,
      attempts: 0,
      maxAttempts: OTP_MAX_ATTEMPTS,
      consumedAt: null,
      pendingPayload: params.pendingPayload,
    };

    if (channel === 'email') {
      const emailRes = await dispatchPlatformEmail({
        db,
        recipient: targetValue,
        eventType: `otp_${purpose}`,
        category: 'seguridad',
        subject: params.emailSubject || 'Código de verificación · Sound Lab Beats',
        title: params.emailTitle || 'Código de verificación de seguridad',
        greeting: `Hola ${user.artistAlias || user.name},`,
        paragraphs: params.emailParagraphs || [
          'Usa el siguiente código de 6 dígitos para continuar con tu verificación en Sound Lab Beats:',
          'Este código es de un solo uso y expira en 10 minutos.',
        ],
        highlightBox: [
          { label: 'Código de verificación', value: code },
          { label: 'Validez', value: '10 minutos (un solo uso)' },
        ],
        ctaLabel: params.ctaLabel,
        ctaUrl: params.ctaUrl,
        footerNote:
          'Si no solicitaste este código, ignora este mensaje y considera revisar la seguridad de tu cuenta.',
        userForPreferences: user,
      });

      if (!emailRes.ok) {
        return {
          ok: false,
          status: emailRes.status === 'no_configurado' ? 503 : 502,
          providerConfigured: emailRes.status !== 'no_configurado',
          error: emailRes.error || 'No se pudo enviar el correo de verificación.',
        };
      }
    } else {
      const smsMsg = params.smsBodyBuilder
        ? params.smsBodyBuilder(code)
        : `Sound Lab Beats: Tu codigo de verificacion es ${code}. Valido por 10 min. No lo compartas.`;
      const smsRes = await dispatchPlatformSms({
        toE164: targetValue,
        body: smsMsg,
      });

      if (!smsRes.ok) {
        return {
          ok: false,
          status: smsRes.status === 'no_configurado' ? 503 : 502,
          providerConfigured: smsRes.status !== 'no_configurado',
          error: smsRes.error || 'No se pudo enviar el SMS de verificación.',
        };
      }
    }

    recentHistory.push(now);
    user.otpSendHistory = recentHistory;
    user.otpChallenges[slotKey] = challenge;
    saveDb(db);

    return {
      ok: true,
      status: 200,
      providerConfigured: true,
      resendAfterSec: 60,
    };
  }

  function verifyUserOtpChallenge(params: {
    db: ServerDatabase;
    user: StoredUser;
    slotKey: string;
    expectedTarget?: string;
    code: string;
  }): { ok: boolean; error?: string; pendingPayload?: Record<string, string> } {
    const { db, user, slotKey, expectedTarget, code } = params;
    const challenge = user.otpChallenges?.[slotKey];
    if (!challenge || challenge.consumedAt) {
      return { ok: false, error: 'No hay un código activo. Solicita uno nuevo.' };
    }
    if (challenge.expiresAt < Date.now()) {
      challenge.consumedAt = Date.now();
      saveDb(db);
      return { ok: false, error: 'El código expiró. Solicita un nuevo código.' };
    }
    if (challenge.attempts >= challenge.maxAttempts) {
      challenge.consumedAt = Date.now();
      saveDb(db);
      return {
        ok: false,
        error: 'Se agotaron los intentos permitidos para este código. Solicita uno nuevo.',
      };
    }
    if (expectedTarget && challenge.targetValue !== expectedTarget) {
      return { ok: false, error: 'El código no corresponde al destinatario ingresado.' };
    }

    const cleanCode = code.replace(/\s+/g, '');
    const scope = `${user.id}:${challenge.purpose}:${challenge.targetValue}`;
    if (!/^\d{6}$/.test(cleanCode) || !verifyOtpCode(cleanCode, scope, challenge.codeHash)) {
      challenge.attempts += 1;
      const remaining = Math.max(0, challenge.maxAttempts - challenge.attempts);
      if (remaining === 0) {
        challenge.consumedAt = Date.now();
      }
      saveDb(db);
      return {
        ok: false,
        error:
          remaining > 0
            ? `Código incorrecto. Te quedan ${remaining} intento(s).`
            : 'Demasiados intentos incorrectos. Solicita un código nuevo.',
      };
    }

    const payloadCopy = challenge.pendingPayload ? { ...challenge.pendingPayload } : undefined;
    challenge.consumedAt = Date.now();
    saveDb(db);
    return { ok: true, pendingPayload: payloadCopy };
  }

  function verifyUserTwoFactorSubmission(
    user: StoredUser,
    code: string,
    db: ServerDatabase,
    challengeMethod?: TwoFactorMethod
  ): boolean {
    const clean = (code || '').trim();
    if (!clean) return false;

    const envTotpSecret =
      user.role === 'OWNER' ? (process.env.OWNER_TOTP_SECRET || '').trim() : '';
    const activeMethod: TwoFactorMethod =
      challengeMethod || (envTotpSecret ? 'totp' : user.twoFactorMethod || 'totp');

    if (activeMethod === 'totp') {
      const secret = envTotpSecret || user.twoFactorSecret;
      if (verifyTotpCode(secret, clean)) return true;
    } else if (activeMethod === 'email' || activeMethod === 'sms') {
      const check = verifyUserOtpChallenge({
        db,
        user,
        slotKey: 'login-2fa',
        code: clean,
      });
      if (check.ok) return true;
    }

    // Fallback: single-use backup recovery code
    const sanitizedBackup = sanitizeRecoveryCodeInput(clean);
    if (
      sanitizedBackup.includes('-') &&
      Array.isArray(user.twoFactorRecoveryHashes) &&
      user.twoFactorRecoveryHashes.length > 0
    ) {
      const idx = user.twoFactorRecoveryHashes.findIndex((h) =>
        verifyPassword(sanitizedBackup, h)
      );
      if (idx !== -1) {
        user.twoFactorRecoveryHashes.splice(idx, 1);
        return true;
      }
    }

    return false;
  }

  // 2. Auth, Recovery & Security Routes
  app.get('/api/auth/security-capabilities', (_req: Request, res: Response) => {
    const smtp = getSmtpStatus();
    const sms = getSmsStatus();
    res.json({
      emailConfigured: smtp.configured,
      smsConfigured: sms.configured,
      smsProvider: sms.provider,
    });
  });

  app.get('/api/auth/me', (req: AuthenticatedRequest, res: Response) => {
    if (!req.authUser) {
      res.json({ user: null, ownerClaimRequired: isOwnerClaimRequired() });
      return;
    }
    const db = getDb();
    let activeToken = req.authToken || null;
    if (req.authTokenPayload && shouldRefreshSessionToken(req.authTokenPayload)) {
      activeToken = signSessionToken(
        req.authUser.id,
        req.authUser.role,
        req.authUser.tokenVersion ?? 1,
        req.authSessionId
      );
      setSessionCookie(req, res, activeToken);
    }

    const rawVendor = db.vendors.find((v) => v.userId === req.authUser?.id) || null;
    const vendor = sanitizeVendorResponse(rawVendor, db, req.authUser);
    const pendingApplication =
      db.applications.find(
        (a) =>
          (a.userId === req.authUser?.id ||
            a.email.toLowerCase() === req.authUser?.email.toLowerCase()) &&
          a.status === 'pendiente'
      ) || null;
    const followStats = computeUserFollowStats(req.authUser.id, db, req.authUser.id);

    res.json({
      token: activeToken,
      user: {
        ...sanitizeUserResponse(req.authUser, db),
        followStats,
      },
      vendor,
      followStats,
      pendingApplication,
      ownerClaimRequired: isOwnerClaimRequired(),
    });
  });

  app.post('/api/auth/refresh', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const user = req.authUser!;
    const freshToken = signSessionToken(
      user.id,
      user.role,
      user.tokenVersion ?? 1,
      req.authSessionId
    );
    setSessionCookie(req, res, freshToken);
    res.json({
      ok: true,
      token: freshToken,
      user: sanitizeUserResponse(user, db),
    });
  });

  app.post('/api/auth/register', async (req: Request, res: Response) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const artistAlias =
      typeof body.artistAlias === 'string' ? body.artistAlias.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const country = typeof body.country === 'string' ? body.country.trim() : 'Colombia';
    const city = typeof body.city === 'string' ? body.city.trim() : 'Bogotá';
    const phoneCountryCode =
      typeof body.phoneCountryCode === 'string' ? body.phoneCountryCode.trim() : '';
    const phoneNumber =
      typeof body.phoneNumber === 'string' ? body.phoneNumber.trim() : '';
    const requestSeller = Boolean(body.requestSeller);
    const accountProfileType =
      body.accountProfileType === 'artista' ? 'artista' : 'comprador';
    const initialBio =
      typeof body.bio === 'string' ? body.bio.trim().slice(0, 600) : '';

    if (!name || !email || !email.includes('@')) {
      res.status(400).json({
        error: 'Ingresa nombre y un correo electrónico válido.',
      });
      return;
    }

    const strength = validatePasswordStrength(password, 8);
    if (!strength.valid) {
      res.status(400).json({ error: strength.reason });
      return;
    }

    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'Ya existe una cuenta registrada con ese correo.' });
      return;
    }

    let normalizedPhone: ReturnType<typeof normalizePhoneNumber> | null = null;
    if (phoneNumber.trim()) {
      normalizedPhone = normalizePhoneNumber(phoneCountryCode || '+57', phoneNumber);
      if (!normalizedPhone.ok || !normalizedPhone.e164) {
        res.status(400).json({
          error:
            normalizedPhone.error ||
            'El número telefónico no es válido. Selecciona el indicativo del país e ingresa entre 6 y 14 dígitos.',
        });
        return;
      }
      if (db.users.some((u) => u.phoneE164 && u.phoneE164 === normalizedPhone!.e164)) {
        res.status(409).json({
          error: 'Ese número telefónico ya está asociado a otra cuenta.',
        });
        return;
      }
    }

    // Security rule: public registration ALWAYS assigns 'comprador'; never 'admin' or 'OWNER'.
    const newUserId = `usr-${Date.now()}`;
    const today = new Date().toISOString().slice(0, 10);
    const newUser: StoredUser = {
      id: newUserId,
      name,
      artistAlias: artistAlias || name,
      email,
      role: 'comprador',
      accountProfileType,
      bio: initialBio || undefined,
      country: country || 'Colombia',
      city: city || 'Bogotá',
      contactPhone: normalizedPhone?.e164 || undefined,
      phoneCountryCode: normalizedPhone?.countryCode,
      phoneNumber: normalizedPhone?.nationalNumber,
      phoneE164: normalizedPhone?.e164,
      phoneVerified: false,
      emailVerified: false,
      emailPreferences: { ...DEFAULT_EMAIL_PREFERENCES },
      twoFactorEnabled: false,
      twoFactorMethod: null,
      tokenVersion: 1,
      status: 'activo',
      restrictedFeatures: [],
      warningsCount: 0,
      identityVerificationStatus: 'no_verificado',
      joinedAt: today,
      passwordHash: hashPassword(password),
    };

    db.users.unshift(newUser);

    let application: VendorApplication | null = null;
    if (requestSeller) {
      const genres = Array.isArray(body.genres)
        ? body.genres.filter((g): g is string => typeof g === 'string').slice(0, 6)
        : ['Reggaetón'];
      const specialty =
        typeof body.specialty === 'string' && body.specialty.trim()
          ? body.specialty.trim().slice(0, 100)
          : 'Producción Musical';
      const bio =
        typeof body.bio === 'string' ? body.bio.trim().slice(0, 600) : '';
      const avatarUrl = sanitizeImageInput(
        typeof body.avatarUrl === 'string' ? body.avatarUrl : undefined
      );
      const coverUrl = sanitizeImageInput(
        typeof body.coverUrl === 'string' ? body.coverUrl : undefined
      );
      const socialLinks = sanitizeSocialLinks(body.socialLinks);

      application = {
        id: `app-${Date.now()}`,
        userId: newUserId,
        applicantName: name,
        artistAlias: artistAlias || name,
        email,
        country: country || 'Colombia',
        city: city || 'Bogotá',
        specialty,
        genres,
        bio,
        avatarUrl: avatarUrl || undefined,
        coverUrl: coverUrl || undefined,
        socialLinks,
        submittedAt: today,
        status: 'pendiente',
      };
      db.applications.unshift(application);
    }

    saveDb(db);

    const verifyToken = signEmailActionToken(newUser.id, newUser.email, 'verify-email');
    const verifyUrl = `${getAppBaseUrl()}/api/auth/verify-email?token=${encodeURIComponent(
      verifyToken
    )}`;
    const otpDispatch = await issueUserOtpChallenge({
      db,
      user: newUser,
      slotKey: 'verify-email',
      purpose: 'verify-email',
      channel: 'email',
      targetValue: newUser.email,
      emailSubject: 'Bienvenido a Sound Lab Beats · Verifica tu correo electrónico',
      emailTitle: '¡Bienvenido a Sound Lab Beats!',
      emailParagraphs: [
        'Tu cuenta en Sound Lab Beats fue creada correctamente.',
        'Puedes verificar tu correo ingresando el código de 6 dígitos en Mi Cuenta o haciendo clic en el botón de abajo.',
      ],
      ctaLabel: 'Verificar correo electrónico',
      ctaUrl: verifyUrl,
    });

    const session = createAndAttachUserSession(req, res, db, newUser, {
      markTrusted: true,
    });
    res.status(201).json({
      token: session.token,
      user: sanitizeUserResponse(newUser, db),
      vendor: null,
      pendingApplication: application,
      verificationEmailStatus: otpDispatch.ok
        ? 'enviado'
        : otpDispatch.providerConfigured
        ? 'fallido'
        : 'no_configurado',
    });
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Ingresa tu correo y contraseña.' });
      return;
    }

    const rateKey = `${req.ip || 'ip'}:${email}`;
    const rateCheck = checkAuthRateLimit(rateKey);
    if (!rateCheck.allowed) {
      res.status(429).json({
        error: `Demasiados intentos fallidos. Espera ${Math.ceil(
          rateCheck.retryAfterSec / 60
        )} minutos antes de intentar nuevamente.`,
      });
      return;
    }

    const user = db.users.find((u) => u.email.toLowerCase() === email);
    if (!user) {
      recordAuthFailure(rateKey);
      res.status(401).json({ error: 'Credenciales inválidas.' });
      return;
    }
    if (user) {
      resolveTimedSuspensionIfExpired(user, db);
    }
    if (user.status !== 'activo') {
      const reasonSuffix = user.suspensionReason ? ` Motivo: ${user.suspensionReason}` : '';
      if (user.status === 'bloqueado') {
        res.status(403).json({
          error: `Esta cuenta se encuentra bloqueada permanentemente.${reasonSuffix}`,
        });
        return;
      }
      const untilSuffix = user.suspendedUntil
        ? ` Hasta: ${new Date(user.suspendedUntil).toLocaleString()}.`
        : '';
      res.status(403).json({
        error: `Esta cuenta se encuentra suspendida.${untilSuffix}${reasonSuffix}`,
      });
      return;
    }

    if (user.role === 'OWNER') {
      const envPass = getConfiguredEnvOwnerPassword();
      const storedHash =
        user.passwordHash ||
        db.ownerPasswordHash ||
        'ea996265ce04d0c1259c0ac83670a531:aed6654450c863ebc5916d52a7936783700b7cb7726086e3fffa7f86c213488f20d22be25eb65b85dd27869f27b949213045dd6f8b799bd2b5de3f8166d886e3';
      const validEnv = envPass.length > 0 && timingSafeStringMatch(password, envPass);
      const validHash = Boolean(storedHash && verifyPassword(password, storedHash));
      if (!validEnv && !validHash) {
        const fail = recordAuthFailure(rateKey);
        appendAuditLog(db, {
          actorId: req.ip || 'desconocido',
          actorRole: 'externo',
          action: 'intento_fallido_login_owner',
          targetType: 'user',
          targetId: user.id,
          summary: `Intento fallido de acceso a cuenta OWNER (${email}). ${
            fail.locked
              ? 'Bloqueo temporal activado.'
              : `Intentos restantes: ${fail.attemptsRemaining}.`
          }`,
        });
        saveDb(db);
        res.status(fail.locked ? 429 : 401).json({
          error: fail.locked
            ? 'Acceso bloqueado temporalmente por múltiples intentos fallidos.'
            : 'Credenciales inválidas.',
        });
        return;
      }
    } else if (!verifyPassword(password, user.passwordHash)) {
      recordAuthFailure(rateKey);
      res.status(401).json({ error: 'Credenciales inválidas.' });
      return;
    }

    // Generalized optional Two-Factor Authentication for ALL user roles
    const cookies = parseCookies(req.headers.cookie);
    const currentDeviceId = (cookies[DEVICE_COOKIE_NAME] || '').trim();
    const deviceName = parseDeviceSummary(String(req.headers['user-agent'] || ''));
    const isUnrecognizedDevice =
      !currentDeviceId ||
      !Array.isArray(user.trustedDevices) ||
      !user.trustedDevices.some((d) => d.fingerprint === currentDeviceId);

    const envTotpSecret =
      user.role === 'OWNER' ? (process.env.OWNER_TOTP_SECRET || '').trim() : '';
    const hasTwoFactor = Boolean(envTotpSecret || user.twoFactorEnabled);

    if (hasTwoFactor) {
      clearAuthFailures(rateKey);
      const method: TwoFactorChallengeMethod = envTotpSecret
        ? 'totp'
        : user.twoFactorMethod || 'totp';
      const challengeToken = signTwoFactorChallengeToken(user.id, method);
      const newDevicePrefix = isUnrecognizedDevice
        ? `Nuevo dispositivo detectado (${deviceName}). `
        : '';

      if (method === 'totp') {
        res.json({
          requiresTwoFactor: true,
          method: 'totp',
          isNewDevice: isUnrecognizedDevice,
          deviceName,
          challengeToken,
          message:
            `${newDevicePrefix}Ingresa el código de 6 dígitos de tu aplicación autenticadora o un código de recuperación.`,
        });
        return;
      }

      if (method === 'email') {
        const sendRes = await issueUserOtpChallenge({
          db,
          user,
          slotKey: 'login-2fa',
          purpose: 'login-2fa',
          channel: 'email',
          targetValue: user.email,
          emailSubject: 'Código de verificación en dos pasos · Sound Lab Beats',
          emailTitle: isUnrecognizedDevice
            ? 'Verificación desde un nuevo dispositivo'
            : 'Verificación de inicio de sesión',
          emailParagraphs: [
            isUnrecognizedDevice
              ? `Se intentó iniciar sesión desde un nuevo dispositivo (${deviceName}).`
              : 'Se inició sesión con tu correo y contraseña en Sound Lab Beats.',
            'Ingresa este código de 6 dígitos para completar tu acceso (válido por 10 minutos):',
          ],
        });
        res.json({
          requiresTwoFactor: true,
          method: 'email',
          isNewDevice: isUnrecognizedDevice,
          deviceName,
          maskedTarget: maskEmailAddress(user.email),
          challengeToken,
          deliveryOk: sendRes.ok,
          resendAfterSec: sendRes.resendAfterSec || 60,
          message: sendRes.ok
            ? `${newDevicePrefix}Enviamos un código de 6 dígitos a ${maskEmailAddress(user.email)}.`
            : `${sendRes.error} También puedes usar uno de tus códigos de recuperación de un solo uso.`,
        });
        return;
      }

      if (method === 'sms' && user.phoneE164) {
        const sendRes = await issueUserOtpChallenge({
          db,
          user,
          slotKey: 'login-2fa',
          purpose: 'login-2fa',
          channel: 'sms',
          targetValue: user.phoneE164,
          smsBodyBuilder: (c) =>
            `Sound Lab Beats: Tu codigo 2FA de acceso es ${c}. Valido por 10 min.`,
        });
        res.json({
          requiresTwoFactor: true,
          method: 'sms',
          isNewDevice: isUnrecognizedDevice,
          deviceName,
          maskedTarget: maskPhoneNumber(user.phoneE164),
          challengeToken,
          deliveryOk: sendRes.ok,
          resendAfterSec: sendRes.resendAfterSec || 60,
          message: sendRes.ok
            ? `${newDevicePrefix}Enviamos un código SMS a ${maskPhoneNumber(user.phoneE164)}.`
            : `${sendRes.error} También puedes usar uno de tus códigos de recuperación de un solo uso.`,
        });
        return;
      }
    }

    clearAuthFailures(rateKey);
    user.lastLoginAt = new Date().toISOString();
    if (user.role === 'OWNER') {
      appendAuditLog(db, {
        actorId: user.id,
        actorRole: 'OWNER',
        action: 'acceso_owner_exitoso',
        targetType: 'user',
        targetId: user.id,
        summary: `Inicio de sesión verificado en cuenta OWNER (${user.email}) desde ${deviceName}.`,
      });
    }

    const session = createAndAttachUserSession(req, res, db, user, {
      markTrusted: true,
    });
    if (session.isNewDevice) {
      notifyNewDeviceLoginIfNeeded(db, user, session.deviceName, getClientIp(req));
    }

    const rawVendor = db.vendors.find((v) => v.userId === user.id) || null;
    const pendingApplication =
      db.applications.find(
        (a) => a.userId === user.id && a.status === 'pendiente'
      ) || null;

    res.json({
      token: session.token,
      user: sanitizeUserResponse(user, db),
      vendor: sanitizeVendorResponse(rawVendor, db, user),
      pendingApplication,
    });
  });

  app.post('/api/auth/login-2fa/resend', async (req: Request, res: Response) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const challengeToken =
      typeof body.challengeToken === 'string' ? body.challengeToken.trim() : '';
    const challenge = verifyTwoFactorChallengeToken(challengeToken);
    if (!challenge) {
      res.status(401).json({ error: 'La sesión de verificación expiró. Inicia sesión de nuevo.' });
      return;
    }

    const user = db.users.find((u) => u.id === challenge.userId);
    if (!user || user.status !== 'activo') {
      res.status(404).json({ error: 'Cuenta no disponible.' });
      return;
    }

    if (challenge.method === 'email') {
      const sendRes = await issueUserOtpChallenge({
        db,
        user,
        slotKey: 'login-2fa',
        purpose: 'login-2fa',
        channel: 'email',
        targetValue: user.email,
        emailSubject: 'Nuevo código 2FA · Sound Lab Beats',
        emailTitle: 'Código de verificación en dos pasos',
        emailParagraphs: [
          'Solicitaste reenviar tu código de verificación en dos pasos en Sound Lab Beats.',
        ],
      });
      if (!sendRes.ok) {
        res.status(sendRes.status).json({
          error: sendRes.error,
          resendAfterSec: sendRes.resendAfterSec,
        });
        return;
      }
      res.json({
        ok: true,
        resendAfterSec: sendRes.resendAfterSec || 60,
        message: `Nuevo código enviado a ${maskEmailAddress(user.email)}.`,
      });
      return;
    }

    if (challenge.method === 'sms' && user.phoneE164) {
      const sendRes = await issueUserOtpChallenge({
        db,
        user,
        slotKey: 'login-2fa',
        purpose: 'login-2fa',
        channel: 'sms',
        targetValue: user.phoneE164,
        smsBodyBuilder: (c) =>
          `Sound Lab Beats: Tu nuevo codigo 2FA es ${c}. Valido por 10 min.`,
      });
      if (!sendRes.ok) {
        res.status(sendRes.status).json({
          error: sendRes.error,
          resendAfterSec: sendRes.resendAfterSec,
        });
        return;
      }
      res.json({
        ok: true,
        resendAfterSec: sendRes.resendAfterSec || 60,
        message: `Nuevo código SMS enviado a ${maskPhoneNumber(user.phoneE164)}.`,
      });
      return;
    }

    res.status(400).json({
      error: 'La verificación por app autenticadora genera códigos automáticamente cada 30 segundos.',
    });
  });

  app.post('/api/auth/login-2fa', (req: Request, res: Response) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const challengeToken =
      typeof body.challengeToken === 'string' ? body.challengeToken.trim() : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';

    const challenge = verifyTwoFactorChallengeToken(challengeToken);
    if (!challenge) {
      res.status(401).json({ error: 'La verificación 2FA expiró. Inicia sesión nuevamente.' });
      return;
    }

    const rateKey = `2fa:${req.ip || 'ip'}:${challenge.userId}`;
    const rateCheck = checkAuthRateLimit(rateKey);
    if (!rateCheck.allowed) {
      res.status(429).json({
        error: 'Demasiados códigos 2FA inválidos. Espera 15 minutos antes de reintentar.',
      });
      return;
    }

    const user = db.users.find((u) => u.id === challenge.userId);
    if (!user || user.status !== 'activo') {
      res.status(401).json({ error: 'Cuenta no disponible.' });
      return;
    }

    const valid = verifyUserTwoFactorSubmission(user, code, db, challenge.method);
    if (!valid) {
      const fail = recordAuthFailure(rateKey);
      appendAuditLog(db, {
        actorId: req.ip || 'desconocido',
        actorRole: 'externo',
        action: user.role === 'OWNER' ? 'intento_fallido_2fa_owner' : 'intento_fallido_2fa',
        targetType: 'user',
        targetId: user.id,
        summary: `Código 2FA incorrecto para ${user.email} (${challenge.method}).`,
      });
      saveDb(db);
      res.status(fail.locked ? 429 : 401).json({
        error: fail.locked
          ? 'Demasiados intentos inválidos. Espera 15 minutos.'
          : 'Código de verificación 2FA inválido.',
      });
      return;
    }

    clearAuthFailures(rateKey);
    user.lastLoginAt = new Date().toISOString();
    appendAuditLog(db, {
      actorId: user.id,
      actorRole: user.role,
      action: user.role === 'OWNER' ? 'acceso_owner_2fa_exitoso' : 'acceso_2fa_exitoso',
      targetType: 'user',
      targetId: user.id,
      summary: `Inicio de sesión verificado con 2FA (${challenge.method}) para ${user.email}.`,
    });
    const session = createAndAttachUserSession(req, res, db, user, {
      markTrusted: true,
    });
    if (session.isNewDevice) {
      notifyNewDeviceLoginIfNeeded(db, user, session.deviceName, getClientIp(req));
    }
    const rawVendor = db.vendors.find((v) => v.userId === user.id) || null;
    const pendingApplication =
      db.applications.find(
        (a) => a.userId === user.id && a.status === 'pendiente'
      ) || null;

    res.json({
      token: session.token,
      user: sanitizeUserResponse(user, db),
      vendor: sanitizeVendorResponse(rawVendor, db, user),
      pendingApplication,
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.authToken) {
      revokeSessionToken(req.authToken);
    }
    const db = getDb();
    const user = req.authUser
      ? db.users.find((u) => u.id === req.authUser?.id)
      : undefined;
    let changed = false;
    if (user && req.authSessionId && Array.isArray(user.sessions)) {
      const before = user.sessions.length;
      user.sessions = user.sessions.filter((s) => s.id !== req.authSessionId);
      if (user.sessions.length !== before) changed = true;
    }
    if (req.authUser?.role === 'OWNER') {
      appendAuditLog(db, {
        actorId: req.authUser.id,
        actorRole: 'OWNER',
        action: 'cierre_sesion_owner',
        targetType: 'user',
        targetId: req.authUser.id,
        summary: `Sesión cerrada y revocada para OWNER (${req.authUser.email}).`,
      });
      changed = true;
    }
    if (changed) {
      saveDb(db);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // First-run OWNER initial password setup (only available when no env password & no claimed hash exist)
  app.post('/api/auth/owner-claim', (req: Request, res: Response) => {
    if (!isOwnerClaimRequired()) {
      res.status(403).json({
        error: 'La cuenta OWNER ya está configurada. Inicia sesión desde el formulario estándar.',
      });
      return;
    }

    const db = getDb();
    const ownerUser = db.users.find((u) => u.role === 'OWNER');
    if (!ownerUser) {
      res.status(500).json({ error: 'Perfil de propietario no inicializado.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || email !== ownerUser.email.toLowerCase()) {
      res.status(403).json({
        error: 'El correo no coincide con la cuenta OWNER autorizada en el servidor.',
      });
      return;
    }

    const strength = validatePasswordStrength(password, 10);
    if (!strength.valid) {
      res.status(400).json({ error: strength.reason });
      return;
    }

    db.ownerPasswordHash = hashPassword(password);
    ownerUser.passwordHash = db.ownerPasswordHash;
    ownerUser.lastLoginAt = new Date().toISOString();
    appendAuditLog(db, {
      actorId: ownerUser.id,
      actorRole: 'OWNER',
      action: 'configuracion_inicial_owner',
      targetType: 'user',
      targetId: ownerUser.id,
      summary: `Contraseña inicial OWNER configurada para ${ownerUser.email}.`,
    });
    const session = createAndAttachUserSession(req, res, db, ownerUser, {
      markTrusted: true,
      resetAllSessions: true,
    });
    const rawVendor = db.vendors.find((v) => v.userId === ownerUser.id) || null;

    res.json({
      token: session.token,
      user: sanitizeUserResponse(ownerUser, db),
      vendor: sanitizeVendorResponse(rawVendor, db, ownerUser),
      pendingApplication: null,
      ownerClaimRequired: false,
    });
  });

  // Legacy OWNER Security aliases preserved for backwards compatibility
  app.post(
    '/api/owner/security/2fa/setup',
    requireOwnerOnly,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const owner = db.users.find((u) => u.id === req.authUser?.id && u.role === 'OWNER');
      if (!owner) {
        res.status(404).json({ error: 'Cuenta OWNER no encontrada.' });
        return;
      }
      const secret = generateTotpSecret();
      const otpauthUrl = buildTotpOtpAuthUrl(owner.email, secret);
      const qrDataUrl = await QRCode.toDataURL(otpauthUrl, { width: 220, margin: 1 });
      owner.twoFactorPendingSecret = secret;
      owner.twoFactorPendingMethod = 'totp';
      saveDb(db);
      res.json({ secret, otpauthUrl, qrDataUrl });
    }
  );

  app.post(
    '/api/owner/security/2fa/enable',
    requireOwnerOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const owner = db.users.find((u) => u.id === req.authUser?.id && u.role === 'OWNER');
      if (!owner || !owner.twoFactorPendingSecret) {
        res.status(400).json({ error: 'Genera primero una clave secreta 2FA.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const code = typeof body.code === 'string' ? body.code.trim() : '';
      if (!verifyTotpCode(owner.twoFactorPendingSecret, code)) {
        res.status(400).json({
          error: 'El código de 6 dígitos no coincide con la clave secreta generada.',
        });
        return;
      }

      const recoveryCodes = generateRecoveryCodes(8);
      owner.twoFactorSecret = owner.twoFactorPendingSecret;
      owner.twoFactorPendingSecret = null;
      owner.twoFactorPendingMethod = null;
      owner.twoFactorEnabled = true;
      owner.twoFactorMethod = 'totp';
      owner.twoFactorRecoveryHashes = recoveryCodes.map((c) => hashPassword(c));

      appendAuditLog(db, {
        actorId: owner.id,
        actorRole: 'OWNER',
        action: 'activar_2fa_owner',
        targetType: 'user',
        targetId: owner.id,
        summary: 'Autenticación de dos factores (2FA TOTP) activada en cuenta OWNER.',
      });
      saveDb(db);

      res.json({
        user: sanitizeUserResponse(owner, db),
        recoveryCodes,
      });
    }
  );

  app.post(
    '/api/owner/security/2fa/disable',
    requireOwnerOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const owner = db.users.find((u) => u.id === req.authUser?.id && u.role === 'OWNER');
      if (!owner) {
        res.status(404).json({ error: 'Cuenta OWNER no encontrada.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const password = typeof body.password === 'string' ? body.password : '';
      const envPass = getConfiguredEnvOwnerPassword();
      const storedHash = owner.passwordHash || db.ownerPasswordHash;
      const validPass =
        (envPass.length > 0 && timingSafeStringMatch(password, envPass)) ||
        Boolean(storedHash && verifyPassword(password, storedHash));

      if (!validPass) {
        res.status(401).json({ error: 'Contraseña actual incorrecta.' });
        return;
      }

      owner.twoFactorEnabled = false;
      owner.twoFactorMethod = null;
      owner.twoFactorSecret = null;
      owner.twoFactorPendingSecret = null;
      owner.twoFactorPendingMethod = null;
      owner.twoFactorRecoveryHashes = [];
      appendAuditLog(db, {
        actorId: owner.id,
        actorRole: 'OWNER',
        action: 'desactivar_2fa_owner',
        targetType: 'user',
        targetId: owner.id,
        summary: 'Autenticación de dos factores (2FA) desactivada en cuenta OWNER.',
      });
      saveDb(db);
      res.json({ user: sanitizeUserResponse(owner, db) });
    }
  );

  app.post(
    '/api/owner/security/change-password',
    requireOwnerOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const owner = db.users.find((u) => u.id === req.authUser?.id && u.role === 'OWNER');
      if (!owner) {
        res.status(404).json({ error: 'Cuenta OWNER no encontrada.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const currentPassword =
        typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

      const envPass = getConfiguredEnvOwnerPassword();
      const storedHash = owner.passwordHash || db.ownerPasswordHash;
      const validCurrent =
        (envPass.length > 0 && timingSafeStringMatch(currentPassword, envPass)) ||
        Boolean(storedHash && verifyPassword(currentPassword, storedHash));

      if (!validCurrent) {
        res.status(401).json({ error: 'La contraseña actual no es válida.' });
        return;
      }
      const strength = validatePasswordStrength(newPassword, 10);
      if (!strength.valid) {
        res.status(400).json({ error: strength.reason });
        return;
      }

      const newHash = hashPassword(newPassword);
      owner.passwordHash = newHash;
      db.ownerPasswordHash = newHash;
      owner.tokenVersion = (owner.tokenVersion ?? 1) + 1;

      appendAuditLog(db, {
        actorId: owner.id,
        actorRole: 'OWNER',
        action: 'cambiar_contrasena_owner',
        targetType: 'user',
        targetId: owner.id,
        summary: 'Contraseña OWNER actualizada y sesiones anteriores invalidadas.',
      });
      const session = createAndAttachUserSession(req, res, db, owner, {
        markTrusted: true,
        resetAllSessions: true,
      });
      res.json({
        token: session.token,
        user: sanitizeUserResponse(owner, db),
      });
    }
  );

  // Email verification (link OR 6-digit OTP code)
  app.post(
    '/api/auth/send-verification',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.authUser?.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      if (user.emailVerified) {
        res.json({ ok: true, alreadyVerified: true, status: 'enviado' });
        return;
      }
      const verifyToken = signEmailActionToken(user.id, user.email, 'verify-email');
      const verifyUrl = `${getAppBaseUrl()}/api/auth/verify-email?token=${encodeURIComponent(
        verifyToken
      )}`;
      const result = await issueUserOtpChallenge({
        db,
        user,
        slotKey: 'verify-email',
        purpose: 'verify-email',
        channel: 'email',
        targetValue: user.email,
        emailSubject: 'Verifica tu correo electrónico · Sound Lab Beats',
        emailTitle: 'Verificación de correo electrónico',
        emailParagraphs: [
          'Solicitaste verificar tu dirección de correo en Sound Lab Beats.',
          'Ingresa el siguiente código de 6 dígitos en Mi Cuenta → Seguridad o haz clic en el botón de confirmación.',
        ],
        ctaLabel: 'Confirmar correo ahora',
        ctaUrl: verifyUrl,
      });

      if (!result.ok) {
        res.status(result.status).json({
          ok: false,
          status: result.providerConfigured ? 'fallido' : 'no_configurado',
          providerConfigured: result.providerConfigured,
          resendAfterSec: result.resendAfterSec,
          error: result.error,
          message: result.error,
        });
        return;
      }

      res.json({
        ok: true,
        status: 'enviado',
        resendAfterSec: result.resendAfterSec || 60,
        message: 'Enviamos un código de verificación de 6 dígitos y un enlace a tu correo.',
      });
    }
  );

  app.post(
    '/api/auth/verify-email-code',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.authUser?.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      if (user.emailVerified) {
        res.json({ ok: true, user: sanitizeUserResponse(user, db) });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const code = typeof body.code === 'string' ? body.code.trim() : '';
      const check = verifyUserOtpChallenge({
        db,
        user,
        slotKey: 'verify-email',
        expectedTarget: user.email,
        code,
      });
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      user.emailVerified = true;
      appendAuditLog(db, {
        actorId: user.id,
        actorRole: user.role,
        action: 'correo_verificado_codigo',
        targetType: 'user',
        targetId: user.id,
        summary: `Correo verificado con código de 6 dígitos para ${user.email}.`,
      });
      saveDb(db);
      res.json({ ok: true, user: sanitizeUserResponse(user, db) });
    }
  );

  app.get('/api/auth/verify-email', (req: Request, res: Response) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const payload = verifyEmailActionToken(token, 'verify-email');
    if (!payload) {
      if ((req.headers.accept || '').includes('application/json')) {
        res.status(400).json({ error: 'El enlace de verificación es inválido o expiró.' });
      } else {
        res
          .status(400)
          .send(
            '<html><body style="background:#09090D;color:#F8FAFC;font-family:sans-serif;padding:40px;text-align:center;"><h2>Enlace inválido o expirado</h2><p>Solicita un nuevo código o enlace de verificación desde Mi Cuenta en Sound Lab Beats.</p></body></html>'
          );
      }
      return;
    }

    const db = getDb();
    const user = db.users.find(
      (u) => u.id === payload.userId && u.email.toLowerCase() === payload.email
    );
    if (!user) {
      res.status(404).json({ error: 'Cuenta no encontrada.' });
      return;
    }
    user.emailVerified = true;
    appendAuditLog(db, {
      actorId: user.id,
      actorRole: user.role,
      action: 'correo_verificado',
      targetType: 'user',
      targetId: user.id,
      summary: `Correo verificado para ${user.email}.`,
    });
    saveDb(db);

    if ((req.headers.accept || '').includes('application/json')) {
      res.json({ ok: true, emailVerified: true });
    } else {
      res.send(
        '<html><body style="background:#09090D;color:#F8FAFC;font-family:sans-serif;padding:40px;text-align:center;"><h2 style="color:#A78BFA;">¡Correo verificado en Sound Lab Beats!</h2><p>Ya puedes cerrar esta pestaña y regresar a la plataforma.</p></body></html>'
      );
    }
  });

  // Real Account Recovery Flow (Email OTP, SMS OTP, or Alternative Verification Queue)
  app.post('/api/auth/recovery/send-code', async (req: Request, res: Response) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const method = body.method === 'sms' ? 'sms' : 'email';
    const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
    const countryCode =
      typeof body.phoneCountryCode === 'string' ? body.phoneCountryCode.trim() : '';

    const ipRateKey = `rec-send:${req.ip || 'ip'}:${method}`;
    const ipRateCheck = checkAuthRateLimit(ipRateKey);
    if (!ipRateCheck.allowed) {
      res.status(429).json({
        error: `Demasiadas solicitudes de recuperación. Espera ${Math.ceil(
          ipRateCheck.retryAfterSec / 60
        )} minutos.`,
      });
      return;
    }

    if (method === 'email') {
      if (!identifier || !identifier.includes('@')) {
        res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
        return;
      }
      const smtp = getSmtpStatus();
      if (!smtp.configured) {
        res.status(503).json({
          providerConfigured: false,
          error:
            'El envío de correos SMTP no está configurado en el servidor todavía. Utiliza la verificación por SMS si tienes teléfono registrado o la solicitud alternativa.',
        });
        return;
      }

      const normalizedEmail = identifier.toLowerCase();
      const user = db.users.find(
        (u) => u.email.toLowerCase() === normalizedEmail && u.status === 'activo'
      );
      if (user) {
        const result = await issueUserOtpChallenge({
          db,
          user,
          slotKey: 'password-recovery',
          purpose: 'password-recovery',
          channel: 'email',
          targetValue: user.email,
          emailSubject: 'Código de recuperación de cuenta · Sound Lab Beats',
          emailTitle: 'Recuperación de contraseña',
          emailParagraphs: [
            'Recibimos una solicitud para restablecer la contraseña de tu cuenta en Sound Lab Beats.',
            'Ingresa este código de 6 dígitos en la pantalla de recuperación (válido por 10 minutos, de un solo uso):',
          ],
        });
        if (!result.ok && result.status === 429) {
          res.status(429).json({
            error: result.error,
            resendAfterSec: result.resendAfterSec,
          });
          return;
        }
        if (!result.ok && result.status >= 500) {
          res.status(result.status).json({
            providerConfigured: result.providerConfigured,
            error: result.error,
          });
          return;
        }
      }

      recordAuthFailure(ipRateKey);
      res.json({
        ok: true,
        providerConfigured: true,
        resendAfterSec: 60,
        message:
          'Si el correo corresponde a una cuenta activa, enviamos un código de 6 dígitos válido por 10 minutos.',
      });
      return;
    }

    // SMS method
    const sms = getSmsStatus();
    if (!sms.configured) {
      res.status(503).json({
        providerConfigured: false,
        error:
          'El servicio SMS real (Twilio) no está configurado en el servidor todavía. Utiliza recuperación por correo o el formulario alternativo de verificación de identidad.',
      });
      return;
    }

    const normalized = normalizePhoneNumber(countryCode || undefined, identifier);
    if (!normalized.ok || !normalized.e164) {
      res.status(400).json({
        error:
          normalized.error ||
          'Ingresa un número telefónico válido con indicativo de país (ej: +57 300...).',
      });
      return;
    }

    const user = db.users.find(
      (u) => u.phoneE164 === normalized.e164 && u.status === 'activo'
    );
    if (user && user.phoneE164) {
      const result = await issueUserOtpChallenge({
        db,
        user,
        slotKey: 'password-recovery',
        purpose: 'password-recovery',
        channel: 'sms',
        targetValue: user.phoneE164,
        smsBodyBuilder: (c) =>
          `Sound Lab Beats: Tu codigo de recuperacion es ${c}. Valido por 10 min. No lo compartas.`,
      });
      if (!result.ok && result.status === 429) {
        res.status(429).json({
          error: result.error,
          resendAfterSec: result.resendAfterSec,
        });
        return;
      }
      if (!result.ok && result.status >= 500) {
        res.status(result.status).json({
          providerConfigured: result.providerConfigured,
          error: result.error,
        });
        return;
      }
    }

    recordAuthFailure(ipRateKey);
    res.json({
      ok: true,
      providerConfigured: true,
      resendAfterSec: 60,
      message:
        'Si el número telefónico está vinculado a una cuenta activa, enviamos un código SMS de 6 dígitos válido por 10 minutos.',
    });
  });

  app.post('/api/auth/recovery/verify-code', (req: Request, res: Response) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const method = body.method === 'sms' ? 'sms' : 'email';
    const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
    const countryCode =
      typeof body.phoneCountryCode === 'string' ? body.phoneCountryCode.trim() : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';

    if (!identifier || !/^\d{6}$/.test(code.replace(/\s+/g, ''))) {
      res.status(400).json({ error: 'Ingresa tu correo/teléfono y el código de 6 dígitos.' });
      return;
    }

    const ipKey = `rec-verify:${req.ip || 'ip'}`;
    const rate = checkAuthRateLimit(ipKey);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Demasiados intentos inválidos. Espera ${Math.ceil(
          rate.retryAfterSec / 60
        )} minutos.`,
      });
      return;
    }

    let user: StoredUser | undefined;
    let expectedTarget = '';
    if (method === 'email') {
      expectedTarget = identifier.toLowerCase();
      user = db.users.find(
        (u) => u.email.toLowerCase() === expectedTarget && u.status === 'activo'
      );
    } else {
      const normalized = normalizePhoneNumber(countryCode || undefined, identifier);
      if (normalized.ok && normalized.e164) {
        expectedTarget = normalized.e164;
        user = db.users.find(
          (u) => u.phoneE164 === expectedTarget && u.status === 'activo'
        );
      }
    }

    if (!user) {
      recordAuthFailure(ipKey);
      res.status(400).json({ error: 'Código inválido o expirado.' });
      return;
    }

    const check = verifyUserOtpChallenge({
      db,
      user,
      slotKey: 'password-recovery',
      expectedTarget,
      code,
    });

    if (!check.ok) {
      recordAuthFailure(ipKey);
      res.status(400).json({ error: check.error || 'Código inválido o expirado.' });
      return;
    }

    clearAuthFailures(ipKey);
    const tokenId = crypto.randomBytes(16).toString('hex');
    user.passwordResetTokenHash = hashOtpCode(tokenId, `reset:${user.id}`);
    user.passwordResetExpiresAt = Date.now() + 15 * 60 * 1000;
    saveDb(db);

    res.json({
      ok: true,
      resetSessionToken: signRecoverySessionToken(user.id, tokenId),
    });
  });

  app.post('/api/auth/recovery/reset-password', async (req: Request, res: Response) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const resetSessionToken =
      typeof body.resetSessionToken === 'string' ? body.resetSessionToken.trim() : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    const confirmPassword =
      typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
    const revokeAllSessions = body.revokeAllSessions !== false;

    if (!resetSessionToken) {
      res.status(400).json({ error: 'Sesión de restablecimiento requerida.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      res.status(400).json({ error: 'Las contraseñas no coinciden.' });
      return;
    }

    const payload = verifyRecoverySessionToken(resetSessionToken);
    if (!payload) {
      res.status(400).json({
        error: 'La sesión de recuperación expiró o no es válida. Solicita un código nuevo.',
      });
      return;
    }

    const user = db.users.find((u) => u.id === payload.userId && u.status === 'activo');
    if (
      !user ||
      !user.passwordResetExpiresAt ||
      user.passwordResetExpiresAt < Date.now() ||
      !verifyOtpCode(payload.tokenId, `reset:${user.id}`, user.passwordResetTokenHash)
    ) {
      res.status(400).json({ error: 'La autorización de restablecimiento ya fue usada o expiró.' });
      return;
    }

    const strength = validatePasswordStrength(newPassword, user.role === 'OWNER' ? 10 : 8);
    if (!strength.valid) {
      res.status(400).json({ error: strength.reason });
      return;
    }

    const newHash = hashPassword(newPassword);
    user.passwordHash = newHash;
    if (user.role === 'OWNER') {
      db.ownerPasswordHash = newHash;
    }
    user.passwordResetTokenHash = null;
    user.passwordResetExpiresAt = null;
    if (revokeAllSessions) {
      user.tokenVersion = (user.tokenVersion ?? 1) + 1;
      user.sessions = [];
    }

    appendAuditLog(db, {
      actorId: user.id,
      actorRole: user.role,
      action: 'contrasena_recuperada_otp',
      targetType: 'user',
      targetId: user.id,
      summary: `Contraseña restablecida por recuperación verificada para ${user.email}${
        revokeAllSessions ? ' (sesiones previas cerradas)' : ''
      }.`,
    });
    saveDb(db);

    await dispatchPlatformEmail({
      db,
      recipient: user.email,
      eventType: 'alerta_cambio_contrasena',
      category: 'seguridad',
      subject: 'Alerta de seguridad: contraseña actualizada · Sound Lab Beats',
      title: 'Contraseña restablecida',
      greeting: `Hola ${user.artistAlias},`,
      paragraphs: [
        'Tu contraseña en Sound Lab Beats acaba de ser restablecida exitosamente.',
        revokeAllSessions
          ? 'Todas tus sesiones anteriores fueron cerradas por seguridad.'
          : 'Si no realizaste esta acción, cambia tu contraseña inmediatamente.',
      ],
      userForPreferences: user,
    });

    res.json({
      ok: true,
      message: 'Contraseña actualizada correctamente. Ya puedes iniciar sesión.',
    });
  });

  app.post('/api/auth/recovery/alternative-request', async (req: Request, res: Response) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const ipKey = `alt-rec:${req.ip || 'ip'}`;
    const rate = checkAuthRateLimit(ipKey);
    if (!rate.allowed) {
      res.status(429).json({
        error: 'Demasiadas solicitudes enviadas. Intenta nuevamente más tarde.',
      });
      return;
    }

    const accountIdentifier =
      typeof body.accountIdentifier === 'string' ? body.accountIdentifier.trim().slice(0, 140) : '';
    const newContactEmail =
      typeof body.newContactEmail === 'string'
        ? body.newContactEmail.trim().toLowerCase().slice(0, 140)
        : '';
    const approxJoinedDate =
      typeof body.approxJoinedDate === 'string' ? body.approxJoinedDate.trim().slice(0, 60) : '';
    const locationInfo =
      typeof body.locationInfo === 'string' ? body.locationInfo.trim().slice(0, 100) : '';
    const verificationEvidence =
      typeof body.verificationEvidence === 'string'
        ? body.verificationEvidence.trim().slice(0, 800)
        : '';
    const additionalNotes =
      typeof body.additionalNotes === 'string' ? body.additionalNotes.trim().slice(0, 500) : '';
    const newPhoneRaw =
      typeof body.newPhoneNumber === 'string' ? body.newPhoneNumber.trim() : '';
    const newPhoneCode =
      typeof body.newPhoneCountryCode === 'string' ? body.newPhoneCountryCode.trim() : '+57';

    if (!accountIdentifier || !newContactEmail || !newContactEmail.includes('@')) {
      res.status(400).json({
        error: 'Indica el identificador de tu cuenta anterior y un nuevo correo de contacto válido.',
      });
      return;
    }
    if (!approxJoinedDate || !locationInfo || verificationEvidence.length < 15) {
      res.status(400).json({
        error:
          'Por seguridad, proporciona fecha aproximada de registro, ciudad/país y evidencia no pública concreta (número de orden, producto adquirido o últimos 4 dígitos de retiro).',
      });
      return;
    }

    let newPhoneE164: string | undefined;
    if (newPhoneRaw) {
      const normalizedPhone = normalizePhoneNumber(newPhoneCode, newPhoneRaw);
      if (!normalizedPhone.ok || !normalizedPhone.e164) {
        res.status(400).json({
          error: normalizedPhone.error || 'El nuevo número telefónico ingresado no es válido.',
        });
        return;
      }
      newPhoneE164 = normalizedPhone.e164;
    }

    const idLower = accountIdentifier.toLowerCase();
    const matchedUser = db.users.find(
      (u) =>
        u.email.toLowerCase() === idLower ||
        u.artistAlias.toLowerCase() === idLower ||
        (u.phoneE164 && u.phoneE164 === accountIdentifier.replace(/\s+/g, ''))
    );

    if (matchedUser?.role === 'OWNER') {
      recordAuthFailure(ipKey);
      res.status(403).json({
        error:
          'Por seguridad, la cuenta principal del propietario no puede restablecerse mediante solicitudes públicas.',
      });
      return;
    }

    if (!Array.isArray(db.accountRecoveryRequests)) db.accountRecoveryRequests = [];
    const reqEntry: AccountRecoveryRequest = {
      id: `accrec-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      userId: matchedUser?.id,
      accountIdentifier,
      newContactEmail,
      newPhoneE164,
      approxJoinedDate,
      locationInfo,
      verificationEvidence,
      additionalNotes: additionalNotes || undefined,
      status: 'pendiente',
      createdAt: new Date().toISOString(),
    };
    db.accountRecoveryRequests.unshift(reqEntry);
    appendAuditLog(db, {
      actorId: 'externo',
      actorRole: 'externo',
      action: 'solicitud_recuperacion_alternativa',
      targetType: 'account_recovery_request',
      targetId: reqEntry.id,
      summary: `Nueva solicitud alternativa de recuperación para "${accountIdentifier}" -> ${newContactEmail}.`,
    });
    saveDb(db);
    recordAuthFailure(ipKey);

    const ownerUser = db.users.find((u) => u.role === 'OWNER');
    if (ownerUser) {
      await dispatchPlatformEmail({
        db,
        recipient: ownerUser.email,
        eventType: 'aviso_recuperacion_alternativa',
        category: 'seguridad',
        subject: `Nueva solicitud de recuperación alternativa (${reqEntry.id}) · Sound Lab Beats`,
        title: 'Solicitud de verificación alternativa de cuenta',
        greeting: `Hola ${ownerUser.artistAlias},`,
        paragraphs: [
          `Un usuario solicitó recuperar su cuenta sin acceso al correo ni teléfono previos.`,
          `Revisa la evidencia en Panel del Propietario → Recuperación cuentas antes de aprobar.`,
        ],
        highlightBox: [
          { label: 'Identificador indicado', value: accountIdentifier },
          { label: 'Nuevo correo de contacto', value: newContactEmail },
          { label: 'Ubicación declarada', value: locationInfo },
        ],
      });
    }

    res.status(201).json({
      ok: true,
      requestId: reqEntry.id,
      message:
        'Tu solicitud segura de verificación de identidad fue registrada. El equipo de Sound Lab Beats revisará la evidencia y te contactará a tu nuevo correo si se aprueba.',
    });
  });

  // Legacy token/link recovery routes (used by alternative-recovery email link)
  app.post('/api/auth/request-recovery', async (req: Request, res: Response) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
      return;
    }

    const user = db.users.find(
      (u) => u.email.toLowerCase() === email && u.role !== 'OWNER'
    );

    const smtp = getSmtpStatus();
    if (user && smtp.configured) {
      const resetToken = signEmailActionToken(
        user.id,
        user.email,
        'reset-password',
        1000 * 60 * 30
      );
      user.recoveryCodeHash = hashPassword(resetToken);
      user.recoveryExpiresAt = Date.now() + 30 * 60 * 1000;
      saveDb(db);

      const emailRes = await dispatchPlatformEmail({
        db,
        recipient: user.email,
        eventType: 'recuperacion_contrasena',
        category: 'seguridad',
        subject: 'Recuperación de contraseña · Sound Lab Beats',
        title: 'Restablece tu contraseña',
        greeting: `Hola ${user.artistAlias},`,
        paragraphs: [
          'Recibimos una solicitud para restablecer la contraseña de tu cuenta en Sound Lab Beats.',
          'Usa el siguiente token de recuperación (válido por 30 minutos):',
        ],
        highlightBox: [{ label: 'Token de recuperación', value: resetToken }],
        userForPreferences: user,
      });

      res.json({
        emailSent: emailRes.ok,
        smtpConfigured: smtp.configured,
        status: emailRes.status,
        message: emailRes.ok
          ? 'Enviamos un correo con tu token seguro de recuperación.'
          : `No se pudo enviar el correo: ${emailRes.error}`,
      });
      return;
    }

    res.status(smtp.configured ? 200 : 503).json({
      emailSent: false,
      smtpConfigured: smtp.configured,
      message: smtp.configured
        ? 'Si el correo corresponde a una cuenta registrada, recibirás instrucciones para restablecer tu acceso.'
        : 'El servicio SMTP no está configurado en el servidor todavía.',
    });
  });

  app.post('/api/auth/reset-password', async (req: Request, res: Response) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!token) {
      res.status(400).json({ error: 'Token de recuperación requerido.' });
      return;
    }

    const strength = validatePasswordStrength(newPassword, 8);
    if (!strength.valid) {
      res.status(400).json({ error: strength.reason });
      return;
    }

    const payload = verifyEmailActionToken(token, 'reset-password');
    if (!payload) {
      res.status(400).json({ error: 'El token de recuperación es inválido o expiró.' });
      return;
    }

    const user = db.users.find(
      (u) => u.id === payload.userId && u.role !== 'OWNER'
    );
    if (
      !user ||
      !user.recoveryExpiresAt ||
      user.recoveryExpiresAt < Date.now() ||
      !verifyPassword(token, user.recoveryCodeHash)
    ) {
      res.status(400).json({ error: 'Token ya utilizado, inválido o expirado.' });
      return;
    }

    user.passwordHash = hashPassword(newPassword);
    user.recoveryCodeHash = null;
    user.recoveryExpiresAt = null;
    user.tokenVersion = (user.tokenVersion ?? 1) + 1;
    user.sessions = [];
    appendAuditLog(db, {
      actorId: user.id,
      actorRole: user.role,
      action: 'contrasena_restablecida',
      targetType: 'user',
      targetId: user.id,
      summary: `Contraseña restablecida mediante token seguro para ${user.email}.`,
    });
    saveDb(db);

    await dispatchPlatformEmail({
      db,
      recipient: user.email,
      eventType: 'alerta_cambio_contrasena',
      category: 'seguridad',
      subject: 'Alerta de seguridad: contraseña actualizada · Sound Lab Beats',
      title: 'Contraseña actualizada',
      greeting: `Hola ${user.artistAlias},`,
      paragraphs: [
        'Tu contraseña en Sound Lab Beats acaba de ser actualizada exitosamente y tus sesiones previas fueron cerradas.',
        'Si no realizaste esta acción, contacta inmediatamente al soporte oficial de Sound Lab Beats.',
      ],
      userForPreferences: user,
    });

    res.json({ ok: true, message: 'Contraseña actualizada correctamente.' });
  });

  // Authenticated Account Security Panel Routes (ALL roles)
  app.get(
    '/api/account/security/overview',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.authUser?.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      const sessions = (user.sessions || [])
        .map((s) => ({
          ...s,
          current: Boolean(req.authSessionId && s.id === req.authSessionId),
        }))
        .sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt));

      res.json({
        user: sanitizeUserResponse(user, db),
        capabilities: {
          emailConfigured: getSmtpStatus().configured,
          smsConfigured: getSmsStatus().configured,
          smsProvider: 'twilio',
        },
        recoveryCodesRemaining: (user.twoFactorRecoveryHashes || []).length,
        sessions,
      });
    }
  );

  app.post(
    '/api/account/security/phone/send-code',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.authUser?.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const countryCode =
        typeof body.phoneCountryCode === 'string'
          ? body.phoneCountryCode.trim()
          : user.phoneCountryCode || '+57';
      const phoneNumber =
        typeof body.phoneNumber === 'string'
          ? body.phoneNumber.trim()
          : user.phoneNumber || user.phoneE164 || '';

      const normalized = normalizePhoneNumber(countryCode, phoneNumber);
      if (!normalized.ok || !normalized.e164 || !normalized.countryCode || !normalized.nationalNumber) {
        res.status(400).json({
          error: normalized.error || 'Ingresa un número telefónico válido con su indicativo de país.',
        });
        return;
      }

      if (
        db.users.some(
          (u) => u.id !== user.id && u.phoneE164 && u.phoneE164 === normalized.e164
        )
      ) {
        res.status(409).json({
          error: 'Ese número telefónico ya está vinculado a otra cuenta.',
        });
        return;
      }

      const result = await issueUserOtpChallenge({
        db,
        user,
        slotKey: 'verify-phone',
        purpose: 'verify-phone',
        channel: 'sms',
        targetValue: normalized.e164,
        pendingPayload: {
          countryCode: normalized.countryCode,
          nationalNumber: normalized.nationalNumber,
          e164: normalized.e164,
        },
        smsBodyBuilder: (c) =>
          `Sound Lab Beats: Tu codigo para verificar telefono es ${c}. Valido 10 min.`,
      });

      if (!result.ok) {
        res.status(result.status).json({
          error: result.error,
          providerConfigured: result.providerConfigured,
          resendAfterSec: result.resendAfterSec,
        });
        return;
      }

      res.json({
        ok: true,
        maskedTarget: maskPhoneNumber(normalized.e164),
        resendAfterSec: result.resendAfterSec || 60,
        message: `Enviamos un código SMS a ${maskPhoneNumber(normalized.e164)}.`,
      });
    }
  );

  app.post(
    '/api/account/security/phone/verify',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.authUser?.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const code = typeof body.code === 'string' ? body.code.trim() : '';

      const check = verifyUserOtpChallenge({
        db,
        user,
        slotKey: 'verify-phone',
        code,
      });
      if (!check.ok || !check.pendingPayload?.e164) {
        res.status(400).json({ error: check.error || 'Código SMS inválido.' });
        return;
      }

      user.phoneCountryCode = check.pendingPayload.countryCode;
      user.phoneNumber = check.pendingPayload.nationalNumber;
      user.phoneE164 = check.pendingPayload.e164;
      user.contactPhone = check.pendingPayload.e164;
      user.phoneVerified = true;

      appendAuditLog(db, {
        actorId: user.id,
        actorRole: user.role,
        action: 'telefono_verificado',
        targetType: 'user',
        targetId: user.id,
        summary: `Teléfono verificado vía SMS (${maskPhoneNumber(user.phoneE164)}) para ${user.email}.`,
      });
      saveDb(db);

      res.json({
        ok: true,
        user: sanitizeUserResponse(user, db),
        message: 'Teléfono verificado correctamente.',
      });
    }
  );

  app.post(
    '/api/account/security/contact/request-change',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.authUser?.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const type = body.type === 'sms' ? 'sms' : 'email';
      const currentPassword =
        typeof body.currentPassword === 'string' ? body.currentPassword : '';

      const validPass =
        user.role === 'OWNER'
          ? (getConfiguredEnvOwnerPassword().length > 0 &&
              timingSafeStringMatch(currentPassword, getConfiguredEnvOwnerPassword())) ||
            verifyPassword(currentPassword, user.passwordHash || db.ownerPasswordHash)
          : verifyPassword(currentPassword, user.passwordHash);

      if (!validPass) {
        res.status(401).json({ error: 'Tu contraseña actual es incorrecta.' });
        return;
      }

      if (type === 'email') {
        const newEmail =
          typeof body.newEmail === 'string' ? body.newEmail.trim().toLowerCase() : '';
        if (!newEmail || !newEmail.includes('@')) {
          res.status(400).json({ error: 'Ingresa un nuevo correo electrónico válido.' });
          return;
        }
        if (newEmail === user.email.toLowerCase()) {
          res.status(400).json({ error: 'El nuevo correo debe ser diferente al actual.' });
          return;
        }
        if (db.users.some((u) => u.id !== user.id && u.email.toLowerCase() === newEmail)) {
          res.status(409).json({ error: 'Ese correo ya está en uso por otra cuenta.' });
          return;
        }

        const result = await issueUserOtpChallenge({
          db,
          user,
          slotKey: 'change-email',
          purpose: 'change-email',
          channel: 'email',
          targetValue: newEmail,
          pendingPayload: { newEmail },
          emailSubject: 'Confirma el cambio de correo · Sound Lab Beats',
          emailTitle: 'Confirmar nuevo correo electrónico',
          emailParagraphs: [
            'Solicitaste vincular este correo electrónico a tu cuenta de Sound Lab Beats.',
            'Ingresa el código de 6 dígitos en Mi Cuenta → Seguridad para confirmar el cambio:',
          ],
        });

        if (!result.ok) {
          res.status(result.status).json({
            error: result.error,
            providerConfigured: result.providerConfigured,
            resendAfterSec: result.resendAfterSec,
          });
          return;
        }

        res.json({
          ok: true,
          maskedTarget: maskEmailAddress(newEmail),
          resendAfterSec: result.resendAfterSec || 60,
          message: `Enviamos un código de confirmación a ${maskEmailAddress(newEmail)}.`,
        });
        return;
      }

      // Change phone via SMS
      const countryCode =
        typeof body.phoneCountryCode === 'string' ? body.phoneCountryCode.trim() : '+57';
      const phoneNumber =
        typeof body.phoneNumber === 'string' ? body.phoneNumber.trim() : '';
      const normalized = normalizePhoneNumber(countryCode, phoneNumber);
      if (!normalized.ok || !normalized.e164 || !normalized.countryCode || !normalized.nationalNumber) {
        res.status(400).json({ error: normalized.error || 'Ingresa un número telefónico válido.' });
        return;
      }
      if (
        db.users.some(
          (u) => u.id !== user.id && u.phoneE164 && u.phoneE164 === normalized.e164
        )
      ) {
        res.status(409).json({ error: 'Ese teléfono ya pertenece a otra cuenta.' });
        return;
      }

      const result = await issueUserOtpChallenge({
        db,
        user,
        slotKey: 'change-phone',
        purpose: 'change-phone',
        channel: 'sms',
        targetValue: normalized.e164,
        pendingPayload: {
          countryCode: normalized.countryCode,
          nationalNumber: normalized.nationalNumber,
          e164: normalized.e164,
        },
        smsBodyBuilder: (c) =>
          `Sound Lab Beats: Tu codigo para cambiar telefono es ${c}. Valido 10 min.`,
      });

      if (!result.ok) {
        res.status(result.status).json({
          error: result.error,
          providerConfigured: result.providerConfigured,
          resendAfterSec: result.resendAfterSec,
        });
        return;
      }

      res.json({
        ok: true,
        maskedTarget: maskPhoneNumber(normalized.e164),
        resendAfterSec: result.resendAfterSec || 60,
        message: `Enviamos un código SMS a ${maskPhoneNumber(normalized.e164)}.`,
      });
    }
  );

  app.post(
    '/api/account/security/contact/confirm-change',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.authUser?.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const type = body.type === 'sms' ? 'sms' : 'email';
      const code = typeof body.code === 'string' ? body.code.trim() : '';

      if (type === 'email') {
        const check = verifyUserOtpChallenge({
          db,
          user,
          slotKey: 'change-email',
          code,
        });
        const newEmail = check.pendingPayload?.newEmail;
        if (!check.ok || !newEmail) {
          res.status(400).json({ error: check.error || 'Código de verificación inválido.' });
          return;
        }
        const oldEmail = user.email;
        user.email = newEmail;
        user.emailVerified = true;
        appendAuditLog(db, {
          actorId: user.id,
          actorRole: user.role,
          action: 'correo_actualizado_verificado',
          targetType: 'user',
          targetId: user.id,
          summary: `Correo actualizado de ${oldEmail} a ${newEmail}.`,
        });
        saveDb(db);

        await dispatchPlatformEmail({
          db,
          recipient: oldEmail,
          eventType: 'alerta_cambio_correo',
          category: 'seguridad',
          subject: 'Aviso de seguridad: cambio de correo electrónico · Sound Lab Beats',
          title: 'Se actualizó el correo de tu cuenta',
          greeting: `Hola ${user.artistAlias},`,
          paragraphs: [
            `El correo electrónico de tu cuenta en Sound Lab Beats fue cambiado a ${newEmail}.`,
            'Si no reconoces este cambio, contacta inmediatamente al soporte de Sound Lab Beats.',
          ],
        });

        res.json({
          ok: true,
          user: sanitizeUserResponse(user, db),
          message: 'Correo actualizado y verificado correctamente.',
        });
        return;
      }

      const check = verifyUserOtpChallenge({
        db,
        user,
        slotKey: 'change-phone',
        code,
      });
      if (!check.ok || !check.pendingPayload?.e164) {
        res.status(400).json({ error: check.error || 'Código SMS inválido.' });
        return;
      }

      user.phoneCountryCode = check.pendingPayload.countryCode;
      user.phoneNumber = check.pendingPayload.nationalNumber;
      user.phoneE164 = check.pendingPayload.e164;
      user.contactPhone = check.pendingPayload.e164;
      user.phoneVerified = true;
      appendAuditLog(db, {
        actorId: user.id,
        actorRole: user.role,
        action: 'telefono_actualizado_verificado',
        targetType: 'user',
        targetId: user.id,
        summary: `Teléfono actualizado y verificado (${maskPhoneNumber(user.phoneE164)}) para ${user.email}.`,
      });
      saveDb(db);

      res.json({
        ok: true,
        user: sanitizeUserResponse(user, db),
        message: 'Número telefónico actualizado y verificado correctamente.',
      });
    }
  );

  app.post(
    '/api/account/security/password',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.authUser?.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const currentPassword =
        typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      const confirmPassword =
        typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
      const revokeAllSessions = body.revokeAllSessions !== false;

      const validCurrent =
        user.role === 'OWNER'
          ? (getConfiguredEnvOwnerPassword().length > 0 &&
              timingSafeStringMatch(currentPassword, getConfiguredEnvOwnerPassword())) ||
            verifyPassword(currentPassword, user.passwordHash || db.ownerPasswordHash)
          : verifyPassword(currentPassword, user.passwordHash);

      if (!validCurrent) {
        res.status(401).json({ error: 'La contraseña actual no es correcta.' });
        return;
      }
      if (newPassword !== confirmPassword) {
        res.status(400).json({ error: 'La nueva contraseña y su confirmación no coinciden.' });
        return;
      }

      const strength = validatePasswordStrength(newPassword, user.role === 'OWNER' ? 10 : 8);
      if (!strength.valid) {
        res.status(400).json({ error: strength.reason });
        return;
      }

      const newHash = hashPassword(newPassword);
      user.passwordHash = newHash;
      if (user.role === 'OWNER') {
        db.ownerPasswordHash = newHash;
      }
      if (revokeAllSessions) {
        user.tokenVersion = (user.tokenVersion ?? 1) + 1;
      }

      appendAuditLog(db, {
        actorId: user.id,
        actorRole: user.role,
        action: 'cambiar_contrasena_cuenta',
        targetType: 'user',
        targetId: user.id,
        summary: `Contraseña actualizada desde Mi Cuenta para ${user.email}${
          revokeAllSessions ? ' (sesiones cerradas)' : ''
        }.`,
      });
      saveDb(db);

      await dispatchPlatformEmail({
        db,
        recipient: user.email,
        eventType: 'alerta_cambio_contrasena',
        category: 'seguridad',
        subject: 'Alerta de seguridad: contraseña actualizada · Sound Lab Beats',
        title: 'Tu contraseña fue modificada',
        greeting: `Hola ${user.artistAlias},`,
        paragraphs: [
          'Confirmamos que la contraseña de tu cuenta en Sound Lab Beats fue cambiada.',
          'Si no realizaste esta acción, restablece tu acceso inmediatamente.',
        ],
        userForPreferences: user,
      });

      const session = createAndAttachUserSession(req, res, db, user, {
        markTrusted: true,
        resetAllSessions: revokeAllSessions,
      });
      res.json({
        ok: true,
        token: session.token,
        user: sanitizeUserResponse(user, db),
        message: 'Contraseña actualizada correctamente.',
      });
    }
  );

  app.post(
    '/api/account/security/sessions/revoke',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.authUser?.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const currentPassword =
        typeof body.currentPassword === 'string' ? body.currentPassword : '';

      const validCurrent =
        user.role === 'OWNER'
          ? (getConfiguredEnvOwnerPassword().length > 0 &&
              timingSafeStringMatch(currentPassword, getConfiguredEnvOwnerPassword())) ||
            verifyPassword(currentPassword, user.passwordHash || db.ownerPasswordHash)
          : verifyPassword(currentPassword, user.passwordHash);

      if (!validCurrent) {
        res.status(401).json({ error: 'Confirma tu contraseña actual para cerrar las sesiones.' });
        return;
      }

      user.tokenVersion = (user.tokenVersion ?? 1) + 1;
      appendAuditLog(db, {
        actorId: user.id,
        actorRole: user.role,
        action: 'cerrar_todas_las_sesiones',
        targetType: 'user',
        targetId: user.id,
        summary: `Cierre de todas las sesiones activas solicitado para ${user.email}.`,
      });

      const session = createAndAttachUserSession(req, res, db, user, {
        markTrusted: true,
        resetAllSessions: true,
      });
      res.json({
        ok: true,
        token: session.token,
        user: sanitizeUserResponse(user, db),
        sessions: (user.sessions || []).map((s) => ({
          ...s,
          current: s.id === session.sessionId,
        })),
        message: 'Se cerraron todas las demás sesiones activas en otros dispositivos.',
      });
    }
  );

  app.delete(
    '/api/account/security/sessions/:sessionId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.authUser?.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      const targetId = String(req.params.sessionId || '').trim();
      if (!targetId) {
        res.status(400).json({ error: 'Identificador de sesión requerido.' });
        return;
      }
      if (req.authSessionId && targetId === req.authSessionId) {
        res.status(400).json({
          error: 'No puedes revocar tu sesión actual desde esta lista; usa "Cerrar sesión" si deseas salir.',
        });
        return;
      }
      const list = Array.isArray(user.sessions) ? user.sessions : [];
      const found = list.find((s) => s.id === targetId);
      if (!found) {
        res.status(404).json({ error: 'Sesión no encontrada o ya cerrada.' });
        return;
      }
      user.sessions = list.filter((s) => s.id !== targetId);
      appendAuditLog(db, {
        actorId: user.id,
        actorRole: user.role,
        action: 'cerrar_sesion_dispositivo',
        targetType: 'user',
        targetId: user.id,
        summary: `Sesión revocada en dispositivo "${found.deviceName}" (${found.ip}) para ${user.email}.`,
      });
      saveDb(db);
      res.json({
        ok: true,
        sessions: user.sessions.map((s) => ({
          ...s,
          current: Boolean(req.authSessionId && s.id === req.authSessionId),
        })),
        message: `Sesión cerrada en ${found.deviceName}.`,
      });
    }
  );

  app.post(
    '/api/account/security/2fa/totp/setup',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.authUser?.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      const secret = generateTotpSecret();
      const otpauthUrl = buildTotpOtpAuthUrl(user.email, secret);
      const qrDataUrl = await QRCode.toDataURL(otpauthUrl, { width: 220, margin: 1 });
      user.twoFactorPendingSecret = secret;
      user.twoFactorPendingMethod = 'totp';
      saveDb(db);
      res.json({ secret, otpauthUrl, qrDataUrl });
    }
  );

  app.post(
    '/api/account/security/2fa/send-setup-code',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.authUser?.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const method = body.method === 'sms' ? 'sms' : 'email';
      const purposeMode = body.purpose === 'disable' ? '2fa-disable' : 'setup-2fa';

      if (method === 'email') {
        if (!user.emailVerified) {
          res.status(400).json({
            error: 'Verifica primero tu correo electrónico antes de activarlo como método 2FA.',
          });
          return;
        }
        const sendRes = await issueUserOtpChallenge({
          db,
          user,
          slotKey: purposeMode,
          purpose: 'setup-2fa',
          channel: 'email',
          targetValue: user.email,
          emailSubject:
            purposeMode === '2fa-disable'
              ? 'Código para desactivar 2FA · Sound Lab Beats'
              : 'Código para activar 2FA por correo · Sound Lab Beats',
          emailTitle:
            purposeMode === '2fa-disable'
              ? 'Confirmar desactivación de 2FA'
              : 'Activar verificación en dos pasos',
          emailParagraphs: [
            purposeMode === '2fa-disable'
              ? 'Ingresa este código de 6 dígitos para confirmar la desactivación de la verificación en dos pasos:'
              : 'Ingresa este código de 6 dígitos para activar la verificación en dos pasos por correo:',
          ],
        });
        if (!sendRes.ok) {
          res.status(sendRes.status).json({
            error: sendRes.error,
            providerConfigured: sendRes.providerConfigured,
            resendAfterSec: sendRes.resendAfterSec,
          });
          return;
        }
        res.json({
          ok: true,
          maskedTarget: maskEmailAddress(user.email),
          resendAfterSec: sendRes.resendAfterSec || 60,
          message: `Código enviado a ${maskEmailAddress(user.email)}.`,
        });
        return;
      }

      if (!user.phoneVerified || !user.phoneE164) {
        res.status(400).json({
          error: 'Primero agrega y verifica tu número telefónico antes de usar SMS 2FA.',
        });
        return;
      }

      const sendRes = await issueUserOtpChallenge({
        db,
        user,
        slotKey: purposeMode,
        purpose: 'setup-2fa',
        channel: 'sms',
        targetValue: user.phoneE164,
        smsBodyBuilder: (c) =>
          purposeMode === '2fa-disable'
            ? `Sound Lab Beats: Codigo para desactivar 2FA: ${c}. Valido 10 min.`
            : `Sound Lab Beats: Codigo para activar 2FA por SMS: ${c}. Valido 10 min.`,
      });
      if (!sendRes.ok) {
        res.status(sendRes.status).json({
          error: sendRes.error,
          providerConfigured: sendRes.providerConfigured,
          resendAfterSec: sendRes.resendAfterSec,
        });
        return;
      }
      res.json({
        ok: true,
        maskedTarget: maskPhoneNumber(user.phoneE164),
        resendAfterSec: sendRes.resendAfterSec || 60,
        message: `Código SMS enviado a ${maskPhoneNumber(user.phoneE164)}.`,
      });
    }
  );

  app.post(
    '/api/account/security/2fa/enable',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.authUser?.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const method: TwoFactorMethod =
        body.method === 'email' || body.method === 'sms' ? body.method : 'totp';
      const code = typeof body.code === 'string' ? body.code.trim() : '';

      if (method === 'totp') {
        if (!user.twoFactorPendingSecret) {
          res.status(400).json({ error: 'Genera primero el código QR y la clave secreta TOTP.' });
          return;
        }
        if (!verifyTotpCode(user.twoFactorPendingSecret, code)) {
          res.status(400).json({
            error: 'El código de 6 dígitos de tu app autenticadora no coincide.',
          });
          return;
        }
        user.twoFactorSecret = user.twoFactorPendingSecret;
        user.twoFactorPendingSecret = null;
        user.twoFactorPendingMethod = null;
      } else {
        const expectedTarget = method === 'email' ? user.email : user.phoneE164;
        if (!expectedTarget) {
          res.status(400).json({ error: 'Canal de verificación no disponible.' });
          return;
        }
        const check = verifyUserOtpChallenge({
          db,
          user,
          slotKey: 'setup-2fa',
          expectedTarget,
          code,
        });
        if (!check.ok) {
          res.status(400).json({ error: check.error || 'Código de verificación inválido.' });
          return;
        }
        user.twoFactorSecret = null;
      }

      const recoveryCodes = generateRecoveryCodes(8);
      user.twoFactorEnabled = true;
      user.twoFactorMethod = method;
      user.twoFactorRecoveryHashes = recoveryCodes.map((c) => hashPassword(c));

      appendAuditLog(db, {
        actorId: user.id,
        actorRole: user.role,
        action: 'activar_2fa_cuenta',
        targetType: 'user',
        targetId: user.id,
        summary: `Verificación en dos pasos (${method}) activada para ${user.email}.`,
      });
      saveDb(db);

      await dispatchPlatformEmail({
        db,
        recipient: user.email,
        eventType: '2fa_activado',
        category: 'seguridad',
        subject: 'Verificación en dos pasos activada · Sound Lab Beats',
        title: 'Seguridad reforzada en tu cuenta',
        greeting: `Hola ${user.artistAlias},`,
        paragraphs: [
          `Activaste correctamente la verificación en dos pasos mediante ${
            method === 'totp'
              ? 'Aplicación Autenticadora'
              : method === 'sms'
              ? 'SMS'
              : 'Correo electrónico'
          }.`,
          'Guarda en un lugar seguro tus códigos de recuperación de un solo uso.',
        ],
        userForPreferences: user,
      });

      res.json({
        ok: true,
        user: sanitizeUserResponse(user, db),
        recoveryCodes,
      });
    }
  );

  app.post(
    '/api/account/security/2fa/recovery-codes/regenerate',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.authUser?.id);
      if (!user || !user.twoFactorEnabled) {
        res.status(400).json({ error: 'La verificación en dos pasos no está activa.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const currentPassword =
        typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const validPass =
        user.role === 'OWNER'
          ? (getConfiguredEnvOwnerPassword().length > 0 &&
              timingSafeStringMatch(currentPassword, getConfiguredEnvOwnerPassword())) ||
            verifyPassword(currentPassword, user.passwordHash || db.ownerPasswordHash)
          : verifyPassword(currentPassword, user.passwordHash);

      if (!validPass) {
        res.status(401).json({ error: 'Contraseña actual incorrecta.' });
        return;
      }

      const recoveryCodes = generateRecoveryCodes(8);
      user.twoFactorRecoveryHashes = recoveryCodes.map((c) => hashPassword(c));
      appendAuditLog(db, {
        actorId: user.id,
        actorRole: user.role,
        action: 'regenerar_codigos_2fa',
        targetType: 'user',
        targetId: user.id,
        summary: `Códigos de recuperación 2FA regenerados para ${user.email}.`,
      });
      saveDb(db);
      res.json({ ok: true, recoveryCodes });
    }
  );

  app.post(
    '/api/account/security/2fa/disable',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.authUser?.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const currentPassword =
        typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const code = typeof body.code === 'string' ? body.code.trim() : '';

      const validPass =
        user.role === 'OWNER'
          ? (getConfiguredEnvOwnerPassword().length > 0 &&
              timingSafeStringMatch(currentPassword, getConfiguredEnvOwnerPassword())) ||
            verifyPassword(currentPassword, user.passwordHash || db.ownerPasswordHash)
          : verifyPassword(currentPassword, user.passwordHash);

      if (!validPass) {
        res.status(401).json({ error: 'La contraseña actual no es correcta.' });
        return;
      }

      if (user.twoFactorEnabled) {
        const method = user.twoFactorMethod || 'totp';
        let codeValid = false;
        if (method === 'totp') {
          codeValid = verifyUserTwoFactorSubmission(user, code, db, 'totp');
        } else {
          const otpCheck = verifyUserOtpChallenge({
            db,
            user,
            slotKey: '2fa-disable',
            code,
          });
          codeValid = otpCheck.ok || verifyUserTwoFactorSubmission(user, code, db, 'totp');
        }
        if (!codeValid) {
          res.status(400).json({
            error:
              'Ingresa un código válido de verificación 2FA o un código de recuperación para desactivar.',
          });
          return;
        }
      }

      user.twoFactorEnabled = false;
      user.twoFactorMethod = null;
      user.twoFactorSecret = null;
      user.twoFactorPendingSecret = null;
      user.twoFactorPendingMethod = null;
      user.twoFactorRecoveryHashes = [];

      appendAuditLog(db, {
        actorId: user.id,
        actorRole: user.role,
        action: 'desactivar_2fa_cuenta',
        targetType: 'user',
        targetId: user.id,
        summary: `Verificación en dos pasos desactivada para ${user.email}.`,
      });
      saveDb(db);

      await dispatchPlatformEmail({
        db,
        recipient: user.email,
        eventType: '2fa_desactivado',
        category: 'seguridad',
        subject: 'Verificación en dos pasos desactivada · Sound Lab Beats',
        title: 'Cambio en seguridad de tu cuenta',
        greeting: `Hola ${user.artistAlias},`,
        paragraphs: [
          'La verificación en dos pasos fue desactivada en tu cuenta de Sound Lab Beats.',
          'Si no reconoces esta acción, cambia tu contraseña inmediatamente.',
        ],
        userForPreferences: user,
      });

      res.json({ ok: true, user: sanitizeUserResponse(user, db) });
    }
  );

  app.get('/api/email/unsubscribe', (req: Request, res: Response) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const payload = verifyEmailActionToken(token, 'unsubscribe-news');
    if (!payload) {
      res
        .status(400)
        .send(
          '<html><body style="background:#09090D;color:#F8FAFC;font-family:sans-serif;padding:40px;text-align:center;"><h2>Enlace inválido o expirado</h2><p>Puedes administrar tus preferencias de correo desde Mi Cuenta.</p></body></html>'
        );
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === payload.userId);
    if (user) {
      user.emailPreferences = {
        marketingNews: false,
        featuredProducts: false,
        platformUpdates: false,
        promotions: false,
      };
      saveDb(db);
    }
    res.send(
      '<html><body style="background:#09090D;color:#F8FAFC;font-family:sans-serif;padding:40px;text-align:center;"><h2 style="color:#A78BFA;">Suscripción cancelada</h2><p>Ya no recibirás correos de novedades o promociones. Seguirás recibiendo correos de seguridad, compras y soporte.</p></body></html>'
    );
  });

  // 3. Buyer Profile, Email Preferences & Orders
  app.put('/api/account/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.authUser?.id);
    if (!user) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    if (typeof body.name === 'string' && body.name.trim()) {
      user.name = body.name.trim().slice(0, 80);
    }
    if (typeof body.artistAlias === 'string' && body.artistAlias.trim()) {
      user.artistAlias = body.artistAlias.trim().slice(0, 80);
    }
    if (body.accountProfileType === 'comprador' || body.accountProfileType === 'artista') {
      user.accountProfileType = body.accountProfileType;
    }
    if (typeof body.bio === 'string') {
      user.bio = body.bio.trim().slice(0, 600);
    }
    if (typeof body.country === 'string' && body.country.trim()) {
      user.country = body.country.trim().slice(0, 60);
    }
    if (typeof body.city === 'string' && body.city.trim()) {
      user.city = body.city.trim().slice(0, 60);
    }
    if (typeof body.contactPhone === 'string') {
      user.contactPhone = body.contactPhone.trim().slice(0, 30);
    }
    if (typeof body.avatarUrl === 'string') {
      const sanitized = sanitizeImageInput(body.avatarUrl);
      if (sanitized) user.avatarUrl = sanitized;
    }
    if (typeof body.coverUrl === 'string') {
      const sanitizedCover = sanitizeImageInput(body.coverUrl);
      if (sanitizedCover) user.coverUrl = sanitizedCover;
    }
    if (body.preferredLanguage !== undefined) {
      user.preferredLanguage = parseLanguage(body.preferredLanguage, 'es');
    }
    if (body.preferredCurrency !== undefined) {
      user.preferredCurrency = parseCurrency(body.preferredCurrency, 'COP');
    }
    saveDb(db);
    res.json({ user: sanitizeUserResponse(user, db) });
  });

  app.put(
    '/api/account/email-preferences',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.authUser?.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const prev = user.emailPreferences || { ...DEFAULT_EMAIL_PREFERENCES };
      user.emailPreferences = {
        marketingNews:
          typeof body.marketingNews === 'boolean' ? body.marketingNews : prev.marketingNews,
        featuredProducts:
          typeof body.featuredProducts === 'boolean'
            ? body.featuredProducts
            : prev.featuredProducts,
        platformUpdates:
          typeof body.platformUpdates === 'boolean'
            ? body.platformUpdates
            : prev.platformUpdates,
        promotions:
          typeof body.promotions === 'boolean' ? body.promotions : prev.promotions,
      };
      saveDb(db);
      res.json({ user: sanitizeUserResponse(user) });
    }
  );

  app.get('/api/account/orders', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const uid = req.authUser?.id;
    const email = req.authUser?.email.toLowerCase();
    const orders = db.orders.filter(
      (o) => o.buyerId === uid || o.buyerEmail.toLowerCase() === email
    );
    res.json({ orders });
  });

  // Protected digital deliverable download (requires confirmed paid order)
  app.get(
    '/api/orders/:orderId/download/:productId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const { orderId, productId } = req.params;
      const order = db.orders.find((o) => o.id === orderId);
      if (!order) {
        res.status(404).json({ error: 'Pedido no encontrado.' });
        return;
      }

      const isBuyer =
        order.buyerId === req.authUser?.id ||
        order.buyerEmail.toLowerCase() === req.authUser?.email.toLowerCase();
      const isOwner =
        req.authUser?.role === 'OWNER' || req.authUser?.role === 'admin';

      if (!isBuyer && !isOwner) {
        res.status(403).json({
          error: 'No tienes permiso para descargar los archivos de este pedido.',
        });
        return;
      }

      if (!isOwner && order.status !== 'completada') {
        res.status(403).json({
          error:
            'La descarga digital se habilita únicamente cuando el pago de la orden ha sido aprobado.',
        });
        return;
      }

      const purchasedItem = order.items.find((i) => i.productId === productId);
      if (!purchasedItem) {
        res.status(404).json({ error: 'Producto no incluido en este pedido.' });
        return;
      }

      const fileMeta = db.digitalFiles[productId];
      if (!fileMeta) {
        res.status(404).json({
          error:
            'El vendedor aún no ha cargado un archivo digital descargable para este producto.',
        });
        return;
      }

      const resolved = safePathInside(DELIVERABLES_DIR, fileMeta.storedFileName);
      if (!resolved || !fs.existsSync(resolved)) {
        res.status(404).json({ error: 'Archivo digital no disponible en almacenamiento.' });
        return;
      }

      res.download(resolved, fileMeta.fileName);
    }
  );

  // 4. REAL PAYMENTS CHECKOUT & WEBHOOKS (Wompi, Stripe, PayPal)
  app.post('/api/payments/checkout', async (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const provider = String(body.provider || '') as PaymentProvider;
    if (provider !== 'wompi' && provider !== 'stripe' && provider !== 'paypal') {
      res.status(400).json({ error: 'Selecciona una pasarela válida: Wompi, Stripe o PayPal.' });
      return;
    }

    const rawItems = Array.isArray(body.items) ? body.items : [];
    const buyerName =
      typeof body.buyerName === 'string' && body.buyerName.trim()
        ? body.buyerName.trim().slice(0, 80)
        : req.authUser?.name || '';
    const buyerEmail =
      typeof body.buyerEmail === 'string' && body.buyerEmail.trim()
        ? body.buyerEmail.trim().toLowerCase().slice(0, 120)
        : req.authUser?.email || '';
    const buyerCountry =
      typeof body.buyerCountry === 'string' && body.buyerCountry.trim()
        ? body.buyerCountry.trim().slice(0, 60)
        : req.authUser?.country || 'Colombia';
    const serviceBriefNote =
      typeof body.serviceBriefNote === 'string'
        ? body.serviceBriefNote.trim().slice(0, 600)
        : undefined;

    if (!buyerName || !buyerEmail || rawItems.length === 0) {
      res.status(400).json({
        error: 'Completa nombre, correo y agrega al menos un producto al carrito.',
      });
      return;
    }

    const orderItems: OrderItemSnapshot[] = [];
    const totals: { COP: number; MXN: number; USD: number; EUR: number } = {
      COP: 0,
      MXN: 0,
      USD: 0,
      EUR: 0,
    };
    const itemCurrencies = new Set<CurrencyCode>();

    for (const rawItem of rawItems) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const { productId, quantity } = rawItem as { productId?: unknown; quantity?: unknown };
      const product = db.products.find(
        (p) => p.id === productId && p.approvalStatus === 'aprobado'
      );
      if (!product) {
        res.status(400).json({ error: 'Uno de los productos ya no está disponible.' });
        return;
      }

      const qty = Math.max(1, Math.min(20, Math.floor(Number(quantity) || 1)));
      const vendor = db.vendors.find((v) => v.id === product.producerId);
      const sellerUser = vendor ? db.users.find((u) => u.id === vendor.userId) : undefined;
      const isOwner = Boolean(product.isOwnerProduct || vendor?.isOwnerAccount);
      const commissionRateApplied = isOwner
        ? 0
        : getEffectiveVendorCommissionRate(vendor, db, sellerUser);
      const grossAmount = product.price * qty;
      const platformFeeAmount = Number(
        ((grossAmount * commissionRateApplied) / 100).toFixed(2)
      );
      const sellerNetAmount = Number((grossAmount - platformFeeAmount).toFixed(2));
      const itemCurrency = parseCurrency(product.currency);
      itemCurrencies.add(itemCurrency);
      totals[itemCurrency] += grossAmount;

      orderItems.push({
        productId: product.id,
        productTitle: product.title,
        category: product.category,
        producerId: product.producerId,
        producerName: product.producerName,
        isOwnerProduct: isOwner,
        quantity: qty,
        unitPrice: product.price,
        currency: product.currency,
        grossAmount,
        commissionRateApplied,
        platformFeeAmount,
        sellerNetAmount,
        hasDigitalFile: product.hasDigitalFile,
        digitalFileName: product.digitalFileName,
      });
    }

    if (itemCurrencies.size !== 1) {
      res.status(400).json({
        error:
          'Los pagos reales requieren procesar una sola moneda por operación (separa productos en COP de USD/EUR/MXN antes de pagar).',
      });
      return;
    }

    const chargeCurrency = Array.from(itemCurrencies)[0];
    const chargeAmount = totals[chargeCurrency];
    if (!isProviderCurrencySupported(provider, chargeCurrency)) {
      res.status(400).json({
        error: `${provider.toUpperCase()} no admite cobros en ${chargeCurrency}. Usa una pasarela compatible con ${chargeCurrency}.`,
      });
      return;
    }

    const providerStatus = getPaymentProvidersStatus().find((p) => p.provider === provider);
    if (!providerStatus?.configured) {
      res.status(503).json({
        error: `La pasarela ${provider.toUpperCase()} aún no tiene credenciales configuradas en el servidor.`,
      });
      return;
    }

    const orderNumber = `SLB-${2044 + db.orders.length}`;
    const nowIso = new Date().toISOString();
    const orderId = `ord-${Date.now()}`;
    const txId = `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const providerReference = `${orderNumber}-${txId.slice(-6).toUpperCase()}`;

    const newOrder: OrderRecord = {
      id: orderId,
      orderNumber,
      buyerId: req.authUser?.id,
      buyerName,
      buyerEmail,
      buyerCountry,
      serviceBriefNote,
      currencyTotals: totals,
      items: orderItems,
      date: nowIso.slice(0, 10),
      status: 'pendiente-pago',
      paymentProvider: provider,
      paymentStatus: 'creado',
      paymentTransactionId: txId,
      providerReference,
      isDemo: false,
    };

    const newTx: PaymentTransaction = {
      id: txId,
      kind: 'order',
      orderId,
      orderNumber,
      provider,
      mode: getPaymentMode(),
      providerReference,
      providerEventIds: [],
      buyerId: req.authUser?.id,
      buyerName,
      buyerEmail,
      currency: chargeCurrency,
      amount: chargeAmount,
      status: 'creado',
      webhookVerified: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const baseUrl = getAppBaseUrl();
    try {
      let checkoutUrl = '';
      if (provider === 'wompi') {
        checkoutUrl = createWompiCheckoutUrl({
          reference: providerReference,
          amount: chargeAmount,
          currency: chargeCurrency,
          redirectUrl: `${baseUrl}/?payment_return=wompi&txId=${encodeURIComponent(txId)}`,
          buyerEmail,
        });
      } else if (provider === 'stripe') {
        const session = await createStripeCheckoutSession({
          reference: providerReference,
          title: `Pedido #${orderNumber} · Sound Lab Beats`,
          description: orderItems.map((i) => `${i.quantity}x ${i.productTitle}`).join(', '),
          amount: chargeAmount,
          currency: chargeCurrency,
          buyerEmail,
          successUrl: `${baseUrl}/?payment_return=stripe&txId=${encodeURIComponent(
            txId
          )}&session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${baseUrl}/?payment_return=cancelled&txId=${encodeURIComponent(txId)}`,
          metadata: { txId, orderId, orderNumber, kind: 'order' },
        });
        newTx.providerSessionId = session.sessionId;
        checkoutUrl = session.checkoutUrl;
      } else if (provider === 'paypal') {
        const pp = await createPayPalOrder({
          reference: providerReference,
          amount: chargeAmount,
          currency: chargeCurrency,
          description: `Orden #${orderNumber} Sound Lab Beats`,
          returnUrl: `${baseUrl}/?payment_return=paypal&txId=${encodeURIComponent(txId)}`,
          cancelUrl: `${baseUrl}/?payment_return=cancelled&txId=${encodeURIComponent(txId)}`,
        });
        newTx.providerSessionId = pp.paypalOrderId;
        checkoutUrl = pp.approveUrl;
      }

      newTx.status = 'pendiente';
      newOrder.paymentStatus = 'pendiente';
      db.orders.unshift(newOrder);
      db.paymentTransactions.unshift(newTx);
      saveDb(db);

      res.status(201).json({
        order: newOrder,
        transaction: newTx,
        checkoutUrl,
      });
    } catch (err) {
      const reason =
        err instanceof Error ? err.message : 'Error iniciando pasarela de pago.';
      newTx.status = 'rechazado';
      newTx.failureReason = reason;
      db.paymentTransactions.unshift(newTx);
      saveDb(db);
      res.status(502).json({ error: reason });
    }
  });

  app.post('/api/payments/paypal/capture', async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const txId = typeof body.txId === 'string' ? body.txId : '';
    const paypalOrderId =
      typeof body.paypalOrderId === 'string' ? body.paypalOrderId : '';
    const db = getDb();
    const tx = db.paymentTransactions.find((t) => t.id === txId);
    if (!tx || tx.provider !== 'paypal') {
      res.status(404).json({ error: 'Transacción PayPal no encontrada.' });
      return;
    }
    if (tx.status === 'aprobado') {
      res.json({ tx, alreadyProcessed: true });
      return;
    }

    try {
      const targetOrderId = paypalOrderId || tx.providerSessionId || '';
      const captured = await capturePayPalOrder(targetOrderId);
      if (captured.status !== 'COMPLETED') {
        await updateFailedOrCancelledTransaction({
          transactionId: tx.id,
          status: 'rechazado',
          reason: `PayPal devolvió estado ${captured.status}.`,
        });
        res.status(402).json({ error: `Pago no completado (${captured.status}).` });
        return;
      }
      const result = await confirmPaymentTransaction({
        transactionId: tx.id,
        providerCaptureId: captured.captureId,
        webhookVerified: false,
      });
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error capturando pago PayPal.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/payments/verify-return', async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const txId = typeof body.txId === 'string' ? body.txId : '';
    const statusParam = typeof body.status === 'string' ? body.status : '';
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId : '';
    const wompiTxId = typeof body.wompiTxId === 'string' ? body.wompiTxId : '';

    const db = getDb();
    const tx = db.paymentTransactions.find((t) => t.id === txId);
    if (!tx) {
      res.status(404).json({ error: 'Transacción no encontrada.' });
      return;
    }

    if (statusParam === 'cancelled') {
      await updateFailedOrCancelledTransaction({
        transactionId: tx.id,
        status: 'cancelado',
        reason: 'El comprador canceló el pago en la pasarela.',
      });
      res.json({ tx: db.paymentTransactions.find((t) => t.id === tx.id) });
      return;
    }

    if (tx.status === 'aprobado') {
      res.json({ tx, alreadyProcessed: true });
      return;
    }

    try {
      if (tx.provider === 'stripe') {
        const sid = sessionId || tx.providerSessionId || '';
        const session = await retrieveStripeSession(sid);
        if (session.payment_status === 'paid') {
          const result = await confirmPaymentTransaction({
            transactionId: tx.id,
            providerSessionId: session.id,
            providerCaptureId:
              typeof session.payment_intent === 'string'
                ? session.payment_intent
                : undefined,
            webhookVerified: false,
          });
          res.json(result);
          return;
        }
        res.json({ tx });
        return;
      }

      if (tx.provider === 'wompi' && wompiTxId) {
        const wtx = await fetchWompiTransaction(wompiTxId);
        if (wtx && wtx.reference === tx.providerReference) {
          if (wtx.status === 'APPROVED') {
            const result = await confirmPaymentTransaction({
              transactionId: tx.id,
              providerCaptureId: wtx.id,
              webhookVerified: false,
            });
            res.json(result);
            return;
          }
          if (
            wtx.status === 'DECLINED' ||
            wtx.status === 'VOIDED' ||
            wtx.status === 'ERROR'
          ) {
            await updateFailedOrCancelledTransaction({
              transactionId: tx.id,
              status: 'rechazado',
              reason: `Wompi reportó estado ${wtx.status}.`,
            });
          }
        }
      }
      res.json({ tx: db.paymentTransactions.find((t) => t.id === tx.id) });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Error verificando transacción.',
      });
    }
  });

  // Verified Webhooks (Wompi, Stripe, PayPal)
  app.post('/api/webhooks/wompi', async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const checksumHeader =
      typeof req.headers['x-event-checksum'] === 'string'
        ? req.headers['x-event-checksum']
        : undefined;

    if (!verifyWompiWebhookSignature(body, checksumHeader)) {
      res.status(401).json({ error: 'Firma de webhook Wompi inválida.' });
      return;
    }

    const data = body.data as
      | {
          transaction?: {
            id?: string;
            reference?: string;
            status?: string;
            amount_in_cents?: number;
            currency?: string;
          };
        }
      | undefined;
    const wtx = data?.transaction;
    if (!wtx?.reference) {
      res.status(200).json({ received: true });
      return;
    }

    const db = getDb();
    const tx = db.paymentTransactions.find(
      (t) => t.provider === 'wompi' && t.providerReference === wtx.reference
    );
    if (!tx) {
      res.status(200).json({ received: true, ignored: true });
      return;
    }

    const eventId = `wompi-${wtx.id || wtx.reference}-${wtx.status}-${body.timestamp || ''}`;
    if (wtx.status === 'APPROVED') {
      await confirmPaymentTransaction({
        transactionId: tx.id,
        eventId,
        providerCaptureId: wtx.id,
        webhookVerified: true,
      });
    } else if (
      wtx.status === 'DECLINED' ||
      wtx.status === 'VOIDED' ||
      wtx.status === 'ERROR'
    ) {
      await updateFailedOrCancelledTransaction({
        transactionId: tx.id,
        status: wtx.status === 'VOIDED' ? 'cancelado' : 'rechazado',
        reason: `Webhook Wompi: ${wtx.status}`,
        eventId,
        webhookVerified: true,
      });
    }
    res.json({ received: true });
  });

  app.post('/api/webhooks/stripe', async (req: AuthenticatedRequest, res: Response) => {
    const sig = req.headers['stripe-signature'];
    if (typeof sig !== 'string' || !req.rawBody) {
      res.status(400).json({ error: 'Falta firma Stripe o cuerpo raw.' });
      return;
    }

    let event;
    try {
      event = verifyStripeWebhookEvent(req.rawBody, sig);
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Firma Stripe inválida.',
      });
      return;
    }

    const db = getDb();
    if (
      event.type === 'checkout.session.completed' ||
      event.type === 'checkout.session.async_payment_succeeded'
    ) {
      const session = event.data.object as {
        id: string;
        client_reference_id?: string | null;
        metadata?: Record<string, string>;
        payment_intent?: string | null;
        payment_status?: string;
      };
      const txId = session.metadata?.txId;
      const tx = db.paymentTransactions.find(
        (t) =>
          t.provider === 'stripe' &&
          (t.id === txId ||
            t.providerSessionId === session.id ||
            t.providerReference === session.client_reference_id)
      );
      if (tx && session.payment_status === 'paid') {
        await confirmPaymentTransaction({
          transactionId: tx.id,
          eventId: event.id,
          providerSessionId: session.id,
          providerCaptureId:
            typeof session.payment_intent === 'string'
              ? session.payment_intent
              : undefined,
          webhookVerified: true,
        });
      }
    } else if (event.type === 'checkout.session.async_payment_failed') {
      const session = event.data.object as { id: string; metadata?: Record<string, string> };
      const tx = db.paymentTransactions.find(
        (t) => t.provider === 'stripe' && (t.id === session.metadata?.txId || t.providerSessionId === session.id)
      );
      if (tx) {
        await updateFailedOrCancelledTransaction({
          transactionId: tx.id,
          status: 'rechazado',
          reason: 'Pago Stripe rechazado.',
          eventId: event.id,
          webhookVerified: true,
        });
      }
    } else if (event.type === 'charge.refunded' || event.type === 'charge.dispute.created') {
      const obj = event.data.object as { payment_intent?: string | null };
      const tx = db.paymentTransactions.find(
        (t) => t.provider === 'stripe' && t.providerCaptureId === obj.payment_intent
      );
      if (tx) {
        await applyRefundOrDispute({
          transactionId: tx.id,
          targetStatus: event.type === 'charge.refunded' ? 'reembolsado' : 'disputado',
          reason: `Notificación Stripe: ${event.type}`,
          actorId: 'stripe-webhook',
          actorRole: 'pasarela',
          eventId: event.id,
        });
      }
    }

    res.json({ received: true });
  });

  app.post('/api/webhooks/paypal', async (req: Request, res: Response) => {
    const valid = await verifyPayPalWebhookSignature(req.headers, req.body);
    if (!valid) {
      res.status(401).json({ error: 'Firma de webhook PayPal inválida.' });
      return;
    }

    const event = (req.body || {}) as {
      id?: string;
      event_type?: string;
      resource?: {
        id?: string;
        custom_id?: string;
        supplementary_data?: { related_ids?: { order_id?: string; capture_id?: string } };
      };
    };

    const db = getDb();
    const resObj = event.resource || {};
    const relatedOrderId = resObj.supplementary_data?.related_ids?.order_id;
    const relatedCaptureId = resObj.supplementary_data?.related_ids?.capture_id || resObj.id;

    const tx = db.paymentTransactions.find(
      (t) =>
        t.provider === 'paypal' &&
        (t.providerReference === resObj.custom_id ||
          (relatedOrderId && t.providerSessionId === relatedOrderId) ||
          (relatedCaptureId && t.providerCaptureId === relatedCaptureId))
    );

    if (tx) {
      if (event.event_type === 'PAYMENT.CAPTURE.COMPLETED') {
        await confirmPaymentTransaction({
          transactionId: tx.id,
          eventId: event.id,
          providerCaptureId: relatedCaptureId,
          webhookVerified: true,
        });
      } else if (event.event_type === 'PAYMENT.CAPTURE.DENIED') {
        await updateFailedOrCancelledTransaction({
          transactionId: tx.id,
          status: 'rechazado',
          reason: 'PayPal rechazó la captura del pago.',
          eventId: event.id,
          webhookVerified: true,
        });
      } else if (
        event.event_type === 'PAYMENT.CAPTURE.REFUNDED' ||
        event.event_type === 'CUSTOMER.DISPUTE.CREATED'
      ) {
        await applyRefundOrDispute({
          transactionId: tx.id,
          targetStatus:
            event.event_type === 'PAYMENT.CAPTURE.REFUNDED'
              ? 'reembolsado'
              : 'disputado',
          reason: `Webhook PayPal: ${event.event_type}`,
          actorId: 'paypal-webhook',
          actorRole: 'pasarela',
          eventId: event.id,
        });
      }
    }

    res.json({ received: true });
  });

  // 5. Vendor Application Route (for logged-in buyers or guests)
  app.post('/api/vendor/apply', (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const applicantName =
      typeof body.applicantName === 'string'
        ? body.applicantName.trim()
        : req.authUser?.name || '';
    const artistAlias =
      typeof body.artistAlias === 'string'
        ? body.artistAlias.trim()
        : req.authUser?.artistAlias || '';
    const email =
      typeof body.email === 'string'
        ? body.email.trim().toLowerCase()
        : req.authUser?.email || '';
    const country =
      typeof body.country === 'string' ? body.country.trim() : req.authUser?.country || 'Colombia';
    const city =
      typeof body.city === 'string' ? body.city.trim() : req.authUser?.city || 'Medellín';
    const specialty =
      typeof body.specialty === 'string' ? body.specialty.trim() : 'Producción Musical';
    const bio = typeof body.bio === 'string' ? body.bio.trim().slice(0, 600) : '';
    const genres = Array.isArray(body.genres)
      ? body.genres.filter((g): g is string => typeof g === 'string').slice(0, 6)
      : ['Reggaetón'];
    const avatarUrl = sanitizeImageInput(
      typeof body.avatarUrl === 'string' ? body.avatarUrl : undefined
    );
    const coverUrl = sanitizeImageInput(
      typeof body.coverUrl === 'string' ? body.coverUrl : undefined
    );
    const socialLinks = sanitizeSocialLinks(body.socialLinks);

    if (!applicantName || !artistAlias || !email) {
      res.status(400).json({ error: 'Completa nombre, nombre artístico y correo.' });
      return;
    }

    const newApp: VendorApplication = {
      id: `app-${Date.now()}`,
      userId: req.authUser?.id,
      applicantName,
      artistAlias,
      email,
      country,
      city,
      specialty,
      genres,
      bio,
      avatarUrl: avatarUrl || undefined,
      coverUrl: coverUrl || undefined,
      socialLinks,
      submittedAt: new Date().toISOString().slice(0, 10),
      status: 'pendiente',
    };
    db.applications.unshift(newApp);
    saveDb(db);
    res.status(201).json({ application: newApp });
  });

  // 6. Private Vendor Dashboard & CRUD (Strictly scoped to own vendor profile)
  app.get(
    '/api/vendor/dashboard',
    requireApprovedVendor,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.authUser?.id);
      const rawVendor = db.vendors.find((v) => v.userId === req.authUser?.id);
      if (!rawVendor || !user) {
        res.status(404).json({ error: 'Perfil de vendedor no encontrado.' });
        return;
      }
      const vendor = sanitizeVendorResponse(rawVendor, db, user)!;
      const privs = vendor.commercialPrivileges!;
      const myProducts = db.products.filter((p) => p.producerId === rawVendor.id);
      const wallet = computeVendorWallet(rawVendor.id, db);

      res.json({
        vendor,
        privileges: privs,
        effectiveCommissionRate: privs.commissionRate,
        products: myProducts,
        wallet,
      });
    }
  );

  app.put(
    '/api/vendor/profile',
    requireApprovedVendor,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const vendor = db.vendors.find((v) => v.userId === req.authUser?.id);
      if (!vendor) {
        res.status(404).json({ error: 'Perfil de vendedor no encontrado.' });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      if (typeof body.producerName === 'string' && body.producerName.trim()) {
        vendor.producerName = body.producerName.trim().slice(0, 80);
      }
      if (typeof body.specialty === 'string' && body.specialty.trim()) {
        vendor.specialty = body.specialty.trim().slice(0, 120);
      }
      if (typeof body.country === 'string' && body.country.trim()) {
        vendor.country = body.country.trim().slice(0, 60);
      }
      if (typeof body.city === 'string' && body.city.trim()) {
        vendor.city = body.city.trim().slice(0, 60);
      }
      if (typeof body.bio === 'string') {
        vendor.bio = body.bio.trim().slice(0, 1000);
      }
      if (Array.isArray(body.genres)) {
        vendor.genres = body.genres
          .filter((g): g is string => typeof g === 'string')
          .slice(0, 8);
      }
      if (body.socialLinks !== undefined) {
        vendor.socialLinks = sanitizeSocialLinks(body.socialLinks);
      }
      if (typeof body.publicContactEmail === 'string') {
        vendor.publicContactEmail = body.publicContactEmail.trim().slice(0, 120);
      }
      if (typeof body.publicContactPhone === 'string') {
        vendor.publicContactPhone = body.publicContactPhone.trim().slice(0, 40);
      }
      if (typeof body.showPublicContact === 'boolean') {
        vendor.showPublicContact = body.showPublicContact;
      }
      const avatar = sanitizeImageInput(
        typeof body.avatarUrl === 'string' ? body.avatarUrl : undefined
      );
      if (avatar) vendor.avatarUrl = avatar;
      const cover = sanitizeImageInput(
        typeof body.coverUrl === 'string' ? body.coverUrl : undefined
      );
      if (cover) vendor.coverUrl = cover;

      // Sync producerName onto vendor's products
      for (const p of db.products) {
        if (p.producerId === vendor.id) {
          p.producerName = vendor.producerName;
        }
      }

      saveDb(db);
      res.json({ vendor });
    }
  );

  app.post(
    '/api/vendor/products',
    requireApprovedVendor,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      if (isFeatureRestricted(req.authUser, 'vender_productos')) {
        res.status(403).json({ error: getFeatureRestrictionMessage('vender_productos') });
        return;
      }
      const vendor = db.vendors.find((v) => v.userId === req.authUser?.id);
      if (!vendor) {
        res.status(404).json({ error: 'Perfil de vendedor no encontrado.' });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const category = typeof body.category === 'string' ? body.category.trim() : '';
      const genre = typeof body.genre === 'string' ? body.genre.trim() : '';
      const price = Number(body.price);
      const currency: CurrencyCode = parseCurrency(body.currency, 'COP');

      if (!title || !category || !genre || !Number.isFinite(price) || price <= 0) {
        res.status(400).json({
          error: 'Completa título, categoría, género y un precio válido mayor a cero.',
        });
        return;
      }

      const coverUrl =
        sanitizeImageInput(
          typeof body.coverUrl === 'string' ? body.coverUrl : undefined
        ) || '/src/assets/images/cover_beat_urban_1795971679007.jpg';

      const rawAudioInput =
        typeof body.audioDemoUrl === 'string'
          ? body.audioDemoUrl
          : typeof body.audioDemoDataUrl === 'string'
          ? body.audioDemoDataUrl
          : undefined;
      const audioDemoUrl = sanitizeAudioDataUrl(rawAudioInput) || undefined;

      const productId = `prod-${Date.now()}`;
      let hasDigitalFile = false;
      let digitalFileName: string | undefined;

      if (
        body.digitalFile &&
        typeof body.digitalFile === 'object' &&
        typeof (body.digitalFile as Record<string, unknown>).base64 === 'string' &&
        typeof (body.digitalFile as Record<string, unknown>).fileName === 'string'
      ) {
        const df = body.digitalFile as {
          base64: string;
          fileName: string;
          mimeType?: string;
        };
        const rawBase64 = df.base64.includes(',') ? df.base64.split(',')[1] : df.base64;
        const buf = Buffer.from(rawBase64, 'base64');
        if (buf.length > 0 && buf.length <= 12 * 1024 * 1024) {
          const safeName = `${productId}_${path.basename(df.fileName).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          const target = safePathInside(DELIVERABLES_DIR, safeName);
          if (target) {
            fs.writeFileSync(target, buf);
            db.digitalFiles[productId] = {
              productId,
              fileName: path.basename(df.fileName).slice(0, 120),
              mimeType:
                typeof df.mimeType === 'string'
                  ? df.mimeType
                  : 'application/octet-stream',
              storedFileName: safeName,
              uploadedAt: new Date().toISOString(),
            };
            hasDigitalFile = true;
            digitalFileName = db.digitalFiles[productId].fileName;
          }
        }
      }

      const isOwner = Boolean(vendor.isOwnerAccount);
      const approvalStatus =
        isOwner || db.settings.autoApproveVendorProducts ? 'aprobado' : 'pendiente';

      const deliverables = Array.isArray(body.deliverables)
        ? body.deliverables
            .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
            .slice(0, 10)
        : ['Entrega digital según descripción'];

      const newProduct: MusicProduct = {
        id: productId,
        title: title.slice(0, 100),
        producerId: vendor.id,
        producerName: vendor.producerName,
        isOwnerProduct: isOwner,
        category,
        genre,
        price,
        currency,
        bpm: body.bpm ? Number(body.bpm) : undefined,
        keySignature:
          typeof body.keySignature === 'string' && body.keySignature.trim()
            ? body.keySignature.trim().slice(0, 40)
            : undefined,
        coverUrl,
        audioDemoUrl,
        hasDigitalFile,
        digitalFileName,
        durationLabel:
          typeof body.durationLabel === 'string' && body.durationLabel.trim()
            ? body.durationLabel.trim().slice(0, 40)
            : '3:00',
        estimatedDeliveryDays: body.estimatedDeliveryDays
          ? Number(body.estimatedDeliveryDays)
          : undefined,
        serviceConditions:
          typeof body.serviceConditions === 'string'
            ? body.serviceConditions.trim().slice(0, 400)
            : undefined,
        description:
          typeof body.description === 'string' && body.description.trim()
            ? body.description.trim().slice(0, 1000)
            : 'Producto musical publicado en Sound Lab Beats.',
        deliverables,
        lyricExcerpt:
          typeof body.lyricExcerpt === 'string'
            ? body.lyricExcerpt.trim().slice(0, 300)
            : undefined,
        approvalStatus,
        featured: false,
        salesCount: 0,
        createdAt: new Date().toISOString().slice(0, 10),
      };

      db.products.unshift(newProduct);
      saveDb(db);
      res.status(201).json({ product: newProduct });
    }
  );

  app.put(
    '/api/vendor/products/:id',
    requireApprovedVendor,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      if (isFeatureRestricted(req.authUser, 'vender_productos')) {
        res.status(403).json({ error: getFeatureRestrictionMessage('vender_productos') });
        return;
      }
      const vendor = db.vendors.find((v) => v.userId === req.authUser?.id);
      const product = db.products.find((p) => p.id === req.params.id);
      if (!product) {
        res.status(404).json({ error: 'Producto no encontrado.' });
        return;
      }

      const isOwner =
        req.authUser?.role === 'OWNER' || req.authUser?.role === 'admin';
      if (!isOwner && (!vendor || product.producerId !== vendor.id)) {
        res.status(403).json({ error: 'Solo puedes editar tus propios productos.' });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      if (typeof body.title === 'string' && body.title.trim()) {
        product.title = body.title.trim().slice(0, 100);
      }
      if (typeof body.category === 'string' && body.category.trim()) {
        product.category = body.category.trim();
      }
      if (typeof body.genre === 'string' && body.genre.trim()) {
        product.genre = body.genre.trim();
      }
      if (body.price !== undefined && Number(body.price) > 0) {
        product.price = Number(body.price);
      }
      if (VALID_CURRENCIES.includes(body.currency as CurrencyCode)) {
        product.currency = body.currency as CurrencyCode;
      }
      if (body.bpm !== undefined) {
        product.bpm = body.bpm ? Number(body.bpm) : undefined;
      }
      if (typeof body.keySignature === 'string') {
        product.keySignature = body.keySignature.trim() || undefined;
      }
      if (typeof body.description === 'string') {
        product.description = body.description.trim().slice(0, 1000);
      }
      if (body.approvalStatus === 'pausado' || body.approvalStatus === 'aprobado') {
        if (isOwner || product.approvalStatus !== 'pendiente') {
          product.approvalStatus = body.approvalStatus;
        }
      }
      const coverUrl = sanitizeImageInput(
        typeof body.coverUrl === 'string' ? body.coverUrl : undefined
      );
      if (coverUrl) product.coverUrl = coverUrl;
      const rawAudioEditInput =
        typeof body.audioDemoUrl === 'string'
          ? body.audioDemoUrl
          : typeof body.audioDemoDataUrl === 'string'
          ? body.audioDemoDataUrl
          : undefined;
      const audioDemo = sanitizeAudioDataUrl(rawAudioEditInput);
      if (audioDemo) {
        const previousAudio = product.audioDemoUrl;
        product.audioDemoUrl = audioDemo;
        if (previousAudio && previousAudio !== audioDemo) {
          tryDeleteStoredFeedMediaIfUnused(previousAudio, db);
        }
      }
      if (typeof body.durationLabel === 'string' && body.durationLabel.trim()) {
        product.durationLabel = body.durationLabel.trim().slice(0, 40);
      }

      saveDb(db);
      res.json({ product });
    }
  );

  app.delete(
    '/api/vendor/products/:id',
    requireApprovedVendor,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const vendor = db.vendors.find((v) => v.userId === req.authUser?.id);
      const product = db.products.find((p) => p.id === req.params.id);
      if (!product) {
        res.status(404).json({ error: 'Producto no encontrado.' });
        return;
      }

      const isOwner =
        req.authUser?.role === 'OWNER' || req.authUser?.role === 'admin';
      if (!isOwner && (!vendor || product.producerId !== vendor.id)) {
        res.status(403).json({ error: 'Solo puedes eliminar tus propios productos.' });
        return;
      }

      db.products = db.products.filter((p) => p.id !== product.id);
      tryDeleteStoredFeedMediaIfUnused(product.audioDemoUrl, db);
      tryDeleteStoredFeedMediaIfUnused(product.coverUrl, db);
      saveDb(db);
      res.json({ ok: true });
    }
  );

  app.post(
    '/api/vendor/payout-methods',
    requireApprovedVendor,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const vendor = db.vendors.find((v) => v.userId === req.authUser?.id);
      if (!vendor) {
        res.status(404).json({ error: 'Vendedor no encontrado.' });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const allowedTypes = [
        'Nequi',
        'Bancolombia',
        'Daviplata',
        'PayPal',
        'Transferencia Bancaria',
      ];
      const methodType = allowedTypes.includes(String(body.methodType))
        ? (body.methodType as PayoutMethod['methodType'])
        : 'Nequi';
      const accountHolder =
        typeof body.accountHolder === 'string' ? body.accountHolder.trim() : '';
      const rawIdentifier =
        typeof body.accountIdentifier === 'string' ? body.accountIdentifier.trim() : '';
      const country = typeof body.country === 'string' ? body.country.trim() : 'Colombia';
      const currency: CurrencyCode = parseCurrency(body.currency, 'COP');

      if (!accountHolder || rawIdentifier.length < 4) {
        res.status(400).json({
          error: 'Ingresa titular y los datos identificadores de la cuenta (sin tarjetas).',
        });
        return;
      }

      const masked =
        rawIdentifier.length > 4
          ? `${'*'.repeat(Math.min(6, rawIdentifier.length - 4))}${rawIdentifier.slice(-4)}`
          : rawIdentifier;

      const raw =
        typeof body.accountIdentifier === 'string' ? body.accountIdentifier.trim() : '';

      const method: PayoutMethod = {
        id: `pay-${Date.now()}`,
        vendorId: vendor.id,
        methodType,
        accountLabel:
          typeof body.accountLabel === 'string' && body.accountLabel.trim()
            ? body.accountLabel.trim().slice(0, 60)
            : methodType,
        accountHolder: accountHolder.slice(0, 80),
        accountIdentifierMasked: masked,
        accountRawForPayout: methodType === 'PayPal' ? raw : undefined,
        country,
        currency,
        createdAt: new Date().toISOString().slice(0, 10),
      };

      db.payoutMethods.unshift(method);
      saveDb(db);
      const { accountRawForPayout: _hidden, ...safeMethod } = method;
      res.status(201).json({ payoutMethod: safeMethod });
    }
  );

  app.delete(
    '/api/vendor/payout-methods/:id',
    requireApprovedVendor,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const vendor = db.vendors.find((v) => v.userId === req.authUser?.id);
      if (!vendor) {
        res.status(404).json({ error: 'Vendedor no encontrado.' });
        return;
      }
      db.payoutMethods = db.payoutMethods.filter(
        (m) => !(m.id === req.params.id && m.vendorId === vendor.id)
      );
      saveDb(db);
      res.json({ ok: true });
    }
  );

  // Vendor Identity Verification for Real Withdrawals
  app.put(
    '/api/vendor/identity',
    requireApprovedVendor,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const vendor = db.vendors.find((v) => v.userId === req.authUser?.id);
      if (!vendor) {
        res.status(404).json({ error: 'Vendedor no encontrado.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const fullName =
        typeof body.identityFullName === 'string' ? body.identityFullName.trim() : '';
      const rawDoc =
        typeof body.identityDocument === 'string' ? body.identityDocument.trim() : '';

      if (!fullName || rawDoc.length < 4) {
        res.status(400).json({
          error: 'Ingresa tu nombre legal completo y número de documento para verificar retiros.',
        });
        return;
      }
      vendor.identityFullName = fullName.slice(0, 100);
      vendor.identityDocumentMasked =
        rawDoc.length > 4
          ? `${'*'.repeat(Math.min(6, rawDoc.length - 4))}${rawDoc.slice(-4)}`
          : rawDoc;
      vendor.identityVerificationStatus = vendor.isOwnerAccount ? 'verificado' : 'pendiente';
      appendAuditLog(db, {
        actorId: req.authUser?.id || vendor.id,
        actorRole: 'vendedor',
        action: 'solicitud_verificacion_identidad',
        targetType: 'vendor',
        targetId: vendor.id,
        summary: `${vendor.producerName} envió datos de verificación para retiros.`,
      });
      saveDb(db);
      res.json({ vendor });
    }
  );

  // One-Time Seller Plan Checkout (BASIC, PRO, ENTERPRISE)
  app.post(
    '/api/vendor/plans/checkout',
    requireApprovedVendor,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const vendor = db.vendors.find((v) => v.userId === req.authUser?.id);
      const user = db.users.find((u) => u.id === req.authUser?.id);
      if (!vendor || !user) {
        res.status(404).json({ error: 'Vendedor no encontrado.' });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const tier = String(body.tier || '') as SellerPlanTier;
      const currency = parseCurrency(body.currency, 'COP');
      const provider = String(body.provider || '') as PaymentProvider;

      if (tier !== 'BASIC' && tier !== 'PRO' && tier !== 'ENTERPRISE') {
        res.status(400).json({ error: 'El plan FREE es gratuito; selecciona BASIC, PRO o ENTERPRISE.' });
        return;
      }

      const privs = getUserCommercialPrivileges(user, db, vendor);
      if (privs.isOfficialCollaborator) {
        res.status(400).json({
          error:
            'Tu cuenta tiene el estatus oficial de Colaborador de Sound Lab Beats con todos los niveles comerciales desbloqueados sin costo.',
        });
        return;
      }
      if (
        privs.unlockedTiers.includes(tier) ||
        SELLER_TIER_ORDER[privs.effectivePlanTier] >= SELLER_TIER_ORDER[tier]
      ) {
        res.status(400).json({
          error:
            privs.privilegeSource === 'manual_badge'
              ? `El nivel ${tier} ya está desbloqueado en tu cuenta por tu insignia de verificación vigente.`
              : `Ya tienes activo o desbloqueado el plan ${tier}.`,
        });
        return;
      }
      if (provider !== 'wompi' && provider !== 'stripe' && provider !== 'paypal') {
        res.status(400).json({ error: 'Selecciona Wompi, Stripe o PayPal.' });
        return;
      }
      if (!isProviderCurrencySupported(provider, currency)) {
        res.status(400).json({
          error: `${provider.toUpperCase()} no procesa pagos en ${currency}.`,
        });
        return;
      }

      const plan = findPlanConfig(db, tier);
      if (!plan || !plan.active) {
        res.status(404).json({ error: 'Plan de vendedor no disponible.' });
        return;
      }
      const amount = Number(plan.oneTimePriceByCurrency[currency] || 0);
      if (amount <= 0) {
        res.status(400).json({
          error: `El precio del plan ${tier} en ${currency} aún no está configurado.`,
        });
        return;
      }

      const providerStatus = getPaymentProvidersStatus().find((p) => p.provider === provider);
      if (!providerStatus?.configured) {
        res.status(503).json({
          error: `La pasarela ${provider.toUpperCase()} no tiene credenciales configuradas todavía.`,
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const purchaseId = `planbuy-${Date.now()}`;
      const txId = `tx-plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const reference = `SLBPLAN-${tier}-${txId.slice(-6).toUpperCase()}`;

      const purchase: VendorPlanPurchase = {
        id: purchaseId,
        vendorId: vendor.id,
        userId: user.id,
        vendorName: vendor.producerName,
        tier,
        currency,
        amount,
        provider,
        transactionId: txId,
        status: 'pendiente',
        createdAt: nowIso,
      };

      const tx: PaymentTransaction = {
        id: txId,
        kind: 'seller-plan',
        planPurchaseId: purchaseId,
        planTier: tier,
        provider,
        mode: getPaymentMode(),
        providerReference: reference,
        providerEventIds: [],
        buyerId: user.id,
        buyerName: vendor.producerName,
        buyerEmail: user.email,
        vendorId: vendor.id,
        currency,
        amount,
        status: 'creado',
        webhookVerified: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const baseUrl = getAppBaseUrl();
      try {
        let checkoutUrl = '';
        if (provider === 'wompi') {
          checkoutUrl = createWompiCheckoutUrl({
            reference,
            amount,
            currency,
            redirectUrl: `${baseUrl}/?payment_return=wompi&txId=${encodeURIComponent(txId)}`,
            buyerEmail: user.email,
          });
        } else if (provider === 'stripe') {
          const session = await createStripeCheckoutSession({
            reference,
            title: `Plan Vendedor ${tier} (Pago Único) · Sound Lab Beats`,
            description: plan.description,
            amount,
            currency,
            buyerEmail: user.email,
            successUrl: `${baseUrl}/?payment_return=stripe&txId=${encodeURIComponent(
              txId
            )}&session_id={CHECKOUT_SESSION_ID}`,
            cancelUrl: `${baseUrl}/?payment_return=cancelled&txId=${encodeURIComponent(txId)}`,
            metadata: { txId, planPurchaseId: purchaseId, tier, kind: 'seller-plan' },
          });
          tx.providerSessionId = session.sessionId;
          checkoutUrl = session.checkoutUrl;
        } else {
          const pp = await createPayPalOrder({
            reference,
            amount,
            currency,
            description: `Plan ${tier} Pago Único Sound Lab Beats`,
            returnUrl: `${baseUrl}/?payment_return=paypal&txId=${encodeURIComponent(txId)}`,
            cancelUrl: `${baseUrl}/?payment_return=cancelled&txId=${encodeURIComponent(txId)}`,
          });
          tx.providerSessionId = pp.paypalOrderId;
          checkoutUrl = pp.approveUrl;
        }

        tx.status = 'pendiente';
        db.planPurchases.unshift(purchase);
        db.paymentTransactions.unshift(tx);
        saveDb(db);
        res.status(201).json({ purchase, transaction: tx, checkoutUrl });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error iniciando pago de plan.';
        tx.status = 'rechazado';
        tx.failureReason = msg;
        db.paymentTransactions.unshift(tx);
        saveDb(db);
        res.status(502).json({ error: msg });
      }
    }
  );

  app.post(
    '/api/vendor/withdrawals',
    requireApprovedVendor,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      if (isFeatureRestricted(req.authUser, 'retirar_fondos')) {
        res.status(403).json({ error: getFeatureRestrictionMessage('retirar_fondos') });
        return;
      }
      const vendor = db.vendors.find((v) => v.userId === req.authUser?.id);
      if (!vendor) {
        res.status(404).json({ error: 'Vendedor no encontrado.' });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const currency: CurrencyCode = parseCurrency(body.currency, 'COP');
      const amount = Number(body.amount);
      const payoutMethodId =
        typeof body.payoutMethodId === 'string' ? body.payoutMethodId : '';

      const method = db.payoutMethods.find(
        (m) => m.id === payoutMethodId && m.vendorId === vendor.id
      );
      if (!method) {
        res.status(400).json({
          error: 'Selecciona un método de retiro registrado antes de solicitar.',
        });
        return;
      }

      // Prevent duplicate pending withdrawal flood for the same vendor & currency
      const hasOpenWithdrawal = db.withdrawals.some(
        (w) =>
          w.vendorId === vendor.id &&
          w.currency === currency &&
          !w.isDemo &&
          (w.status === 'pendiente' ||
            w.status === 'en-revision' ||
            w.status === 'procesando')
      );
      if (hasOpenWithdrawal) {
        res.status(409).json({
          error: `Ya tienes una solicitud de retiro en curso en ${currency}. Espera a que finalice antes de crear otra.`,
        });
        return;
      }

      const wallet = computeVendorWallet(vendor.id, db);

      if (!vendor.isOwnerAccount && vendor.identityVerificationStatus !== 'verificado') {
        res.status(403).json({
          error:
            'Para solicitar retiros primero debes completar la verificación de identidad en la sección Retiros y esperar aprobación.',
        });
        return;
      }
      if (!Number.isFinite(amount) || amount <= 0 || amount > wallet.realAvailable[currency]) {
        res.status(400).json({
          error: `El monto supera tu saldo real disponible en ${currency}.`,
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const withdrawal: WithdrawalRequest = {
        id: `wdr-${Date.now()}`,
        vendorId: vendor.id,
        vendorName: vendor.producerName,
        amount,
        currency,
        payoutMethodId: method.id,
        payoutMethodLabel: `${method.methodType} (${method.accountIdentifierMasked})`,
        status: 'pendiente',
        isDemo: false,
        requestedAt: nowIso.slice(0, 10),
        updatedAt: nowIso,
      };

      const movement: WalletMovement = {
        id: `mov-wdr-${Date.now()}`,
        vendorId: vendor.id,
        type: 'retiro',
        description: `Solicitud de retiro · ${withdrawal.payoutMethodLabel}`,
        amount: -amount,
        currency,
        date: withdrawal.requestedAt,
      };

      db.withdrawals.unshift(withdrawal);
      db.walletMovements.unshift(movement);
      appendAuditLog(db, {
        actorId: req.authUser?.id || vendor.id,
        actorRole: 'vendedor',
        action: 'solicitud_retiro_real',
        targetType: 'withdrawal',
        targetId: withdrawal.id,
        summary: `${vendor.producerName} solicitó retiro de ${currency} ${amount}.`,
      });
      saveDb(db);

      const vendorUser = db.users.find((u) => u.id === vendor.userId);
      if (vendorUser) {
        await dispatchPlatformEmail({
          db,
          recipient: vendorUser.email,
          eventType: 'retiro_solicitado',
          category: 'vendedores',
          subject: `Solicitud de retiro recibida (${currency} ${amount}) · Sound Lab Beats`,
          title: 'Solicitud de retiro registrada',
          greeting: `Hola ${vendor.producerName},`,
          paragraphs: [
            'Recibimos tu solicitud de retiro de fondos. Nuestro equipo administrativo revisará y validará la operación antes del desembolso.',
          ],
          highlightBox: [
            { label: 'Monto solicitado', value: `${currency} ${amount}` },
            { label: 'Destino', value: withdrawal.payoutMethodLabel },
            { label: 'Estado', value: 'pendiente' },
          ],
          userForPreferences: vendorUser,
        });
      }

      res.status(201).json({ withdrawal });
    }
  );

  // 7. Exclusive Owner / Admin Panel Routes
  app.get(
    '/api/admin/dashboard',
    requireOwnerOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const isOwner = req.authUser?.role === 'OWNER';
      res.json({
        settings: db.settings,
        companyContacts: db.companyContacts,
        ownerProfile: db.ownerProfile,
        sellerPlans: db.sellerPlans,
        paymentProviders: getPaymentProvidersStatus(db),
        paymentMode: getPaymentMode(db),
        paymentTransactions: isOwner ? db.paymentTransactions : [],
        planPurchases: isOwner ? db.planPurchases : [],
        ownerWallet: isOwner ? computeOwnerWalletSummary(db) : undefined,
        smtpStatus: isOwner ? getSmtpStatus(db) : undefined,
        smsStatus: isOwner ? getSmsStatus(db) : undefined,
        emailLogs: isOwner ? db.emailLogs : [],
        auditLogs: isOwner ? db.auditLogs : [],
        categories: db.categories,
        genres: db.genres,
        vendors: db.vendors.map((v) => {
          const linkedUser = db.users.find((u) => u.id === v.userId);
          return sanitizeVendorResponse(v, db, linkedUser) || v;
        }),
        applications: db.applications,
        products: db.products,
        users: db.users.map((u) => {
          resolveTimedSuspensionIfExpired(u, db);
          return sanitizeUserResponse(u, db);
        }),
        orders: db.orders,
        withdrawals: db.withdrawals,
        supportReports: db.supportReports,
        feedReports: db.feedReports || [],
        feedPostsCount: (db.feedPosts || []).length,
        accountRecoveryRequests: db.accountRecoveryRequests || [],
        userReports: (db.userReports || []).filter(
          (r) => r.reportedUserId !== 'usr-owner' && r.reportedRole !== 'OWNER'
        ),
        userSanctions: db.userSanctions || [],
        deletedAccountsArchiveCount: (db.deletedAccountsArchive || []).length,
      });
    }
  );

  // Public Support & Problem Report Route
  app.post('/api/support/reports', (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const reporterName =
      typeof body.reporterName === 'string' && body.reporterName.trim()
        ? body.reporterName.trim().slice(0, 80)
        : req.authUser?.artistAlias || req.authUser?.name || 'Visitante';
    const reporterEmail =
      typeof body.reporterEmail === 'string' && body.reporterEmail.trim()
        ? body.reporterEmail.trim().toLowerCase().slice(0, 120)
        : req.authUser?.email || '';
    const type = body.type === 'soporte' ? 'soporte' : 'problema';
    const category =
      typeof body.category === 'string' && body.category.trim()
        ? body.category.trim().slice(0, 60)
        : 'General';
    const subject =
      typeof body.subject === 'string' ? body.subject.trim().slice(0, 120) : '';
    const message =
      typeof body.message === 'string' ? body.message.trim().slice(0, 1500) : '';
    const section =
      typeof body.section === 'string' ? body.section.trim().slice(0, 60) : undefined;

    if (!reporterEmail || !subject || !message) {
      res.status(400).json({
        error: 'Completa correo, asunto y descripción antes de enviar.',
      });
      return;
    }

    const report: SupportReport = {
      id: `rep-${Date.now()}`,
      userId: req.authUser?.id,
      reporterName,
      reporterEmail,
      type,
      category,
      subject,
      message,
      section,
      createdAt: new Date().toISOString().slice(0, 10),
      status: 'abierto',
    };

    db.supportReports.unshift(report);
    saveDb(db);
    res.status(201).json({ report });
  });

  app.put(
    '/api/admin/support-reports/:id',
    requireOwnerOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const report = db.supportReports.find((r) => r.id === req.params.id);
      if (!report) {
        res.status(404).json({ error: 'Reporte no encontrado.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      if (body.status === 'abierto' || body.status === 'revisado') {
        report.status = body.status;
      }
      saveDb(db);
      res.json({ report });
    }
  );

  app.post(
    '/api/admin/applications/:id/approve',
    requireOwnerOrAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const appItem = db.applications.find((a) => a.id === req.params.id);
      if (!appItem) {
        res.status(404).json({ error: 'Solicitud no encontrada.' });
        return;
      }

      appItem.status = 'aprobada';
      const today = new Date().toISOString().slice(0, 10);

      let user = db.users.find(
        (u) =>
          u.id === appItem.userId ||
          u.email.toLowerCase() === appItem.email.toLowerCase()
      );
      if (user) {
        if (user.role !== 'OWNER' && user.role !== 'admin') {
          user.role = 'vendedor';
        }
      } else {
        user = {
          id: `usr-${Date.now()}`,
          name: appItem.applicantName,
          artistAlias: appItem.artistAlias,
          email: appItem.email,
          role: 'vendedor',
          country: appItem.country,
          city: appItem.city,
          emailVerified: false,
          emailPreferences: { ...DEFAULT_EMAIL_PREFERENCES },
          status: 'activo',
          joinedAt: today,
          passwordHash: null,
        };
        db.users.unshift(user);
      }

      const existingVendor = db.vendors.find((v) => v.userId === user?.id);
      if (existingVendor) {
        existingVendor.status = 'aprobado';
        if (!existingVendor.planTier) existingVendor.planTier = 'FREE';
        if (!existingVendor.paidPlanTier) {
          existingVendor.paidPlanTier = existingVendor.planTier || 'FREE';
        }
        if (!existingVendor.identityVerificationStatus) {
          existingVendor.identityVerificationStatus = 'no_verificado';
        }
      } else {
        db.vendors.push({
          id: `ven-${Date.now()}`,
          userId: user.id,
          producerName: appItem.artistAlias,
          isOwnerAccount: false,
          specialty: appItem.specialty,
          country: appItem.country,
          city: appItem.city,
          bio: appItem.bio,
          avatarUrl: appItem.avatarUrl,
          coverUrl: appItem.coverUrl,
          genres: appItem.genres,
          socialLinks: appItem.socialLinks,
          showPublicContact: false,
          customCommissionRate: null,
          planTier: 'FREE',
          paidPlanTier: 'FREE',
          identityVerificationStatus: 'no_verificado',
          status: 'aprobado',
          joinedAt: today,
        });
      }

      appendAuditLog(db, {
        actorId: req.authUser?.id || 'admin',
        actorRole: req.authUser?.role || 'admin',
        action: 'aprobar_solicitud_vendedor',
        targetType: 'application',
        targetId: appItem.id,
        summary: `Solicitud de vendedor aprobada para ${appItem.artistAlias} (${appItem.email}).`,
      });
      saveDb(db);

      await dispatchPlatformEmail({
        db,
        recipient: appItem.email,
        eventType: 'vendedor_aprobado',
        category: 'vendedores',
        subject: '¡Tu cuenta de vendedor fue aprobada! · Sound Lab Beats',
        title: 'Solicitud de productor aprobada',
        greeting: `Hola ${appItem.artistAlias},`,
        paragraphs: [
          'El propietario de Sound Lab Beats aprobó tu solicitud como productor/vendedor verificado.',
          'Ya puedes ingresar a tu Panel de Vendedores para publicar beats, letras, canciones o servicios, elegir un plan de comisiones (FREE, BASIC, PRO o ENTERPRISE) y gestionar tus ingresos.',
        ],
        ctaLabel: 'Ir al Panel de Vendedores',
        ctaUrl: getAppBaseUrl(),
        userForPreferences: user,
      });

      res.json({ ok: true });
    }
  );

  app.post(
    '/api/admin/applications/:id/reject',
    requireOwnerOrAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const appItem = db.applications.find((a) => a.id === req.params.id);
      if (!appItem) {
        res.status(404).json({ error: 'Solicitud no encontrada.' });
        return;
      }
      appItem.status = 'rechazada';
      appendAuditLog(db, {
        actorId: req.authUser?.id || 'admin',
        actorRole: req.authUser?.role || 'admin',
        action: 'rechazar_solicitud_vendedor',
        targetType: 'application',
        targetId: appItem.id,
        summary: `Solicitud rechazada para ${appItem.artistAlias} (${appItem.email}).`,
      });
      saveDb(db);

      await dispatchPlatformEmail({
        db,
        recipient: appItem.email,
        eventType: 'vendedor_rechazado',
        category: 'vendedores',
        subject: 'Actualización sobre tu solicitud de vendedor · Sound Lab Beats',
        title: 'Estado de solicitud de productor',
        greeting: `Hola ${appItem.artistAlias},`,
        paragraphs: [
          'Tu solicitud de vendedor fue revisada y por el momento no fue aprobada.',
          'Puedes contactarnos desde la sección Contacto o Soporte si deseas ampliar tu portafolio para una nueva revisión.',
        ],
      });

      res.json({ ok: true });
    }
  );

  app.put(
    '/api/admin/vendors/:id',
    requireOwnerOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const vendor = db.vendors.find((v) => v.id === req.params.id);
      if (!vendor) {
        res.status(404).json({ error: 'Vendedor no encontrado.' });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      if (!vendor.isOwnerAccount) {
        if (body.customCommissionRate === null) {
          vendor.customCommissionRate = null;
        } else if (body.customCommissionRate !== undefined) {
          const parsed = Number(body.customCommissionRate);
          if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 50) {
            vendor.customCommissionRate = parsed;
          }
        }
        if (body.status === 'aprobado' || body.status === 'suspendido') {
          vendor.status = body.status;
        }
        if (
          body.identityVerificationStatus === 'no_verificado' ||
          body.identityVerificationStatus === 'pendiente' ||
          body.identityVerificationStatus === 'verificado'
        ) {
          vendor.identityVerificationStatus = body.identityVerificationStatus;
        }
      } else {
        // Owner commission is permanently 0%
        vendor.customCommissionRate = 0;
        vendor.identityVerificationStatus = 'verificado';
      }

      appendAuditLog(db, {
        actorId: req.authUser?.id || 'admin',
        actorRole: req.authUser?.role || 'admin',
        action: 'actualizar_vendedor',
        targetType: 'vendor',
        targetId: vendor.id,
        summary: `Actualización de vendedor ${vendor.producerName} (estado=${vendor.status}, verificación=${vendor.identityVerificationStatus}).`,
      });

      saveDb(db);
      res.json({ vendor });
    }
  );

  app.put(
    '/api/admin/settings',
    requireOwnerOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const body = (req.body || {}) as Record<string, unknown>;

      if (body.globalCommissionRate !== undefined) {
        const rate = Number(body.globalCommissionRate);
        if (Number.isFinite(rate) && rate >= 0 && rate <= 50) {
          db.settings.globalCommissionRate = rate;
        }
      }
      if (typeof body.autoApproveVendorProducts === 'boolean') {
        db.settings.autoApproveVendorProducts = body.autoApproveVendorProducts;
      }
      if (body.referenceExchangeRateCOPPerUSD === null) {
        db.settings.referenceExchangeRateCOPPerUSD = null;
      } else if (body.referenceExchangeRateCOPPerUSD !== undefined) {
        const rate = Number(body.referenceExchangeRateCOPPerUSD);
        if (Number.isFinite(rate) && rate > 0) {
          db.settings.referenceExchangeRateCOPPerUSD = rate;
        }
      }
      if (typeof body.platformContactEmail === 'string') {
        db.settings.platformContactEmail = body.platformContactEmail.trim().slice(0, 120);
      }
      if (typeof body.platformPhone === 'string') {
        db.settings.platformPhone = body.platformPhone.trim().slice(0, 40);
      }
      if (typeof body.platformLocation === 'string') {
        db.settings.platformLocation = body.platformLocation.trim().slice(0, 140);
      }
      db.settings.ownerCommissionRate = 0;

      saveDb(db);
      res.json({ settings: db.settings });
    }
  );

  app.put(
    '/api/admin/owner-profile',
    requireOwnerOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const body = (req.body || {}) as Record<string, unknown>;

      if (typeof body.title === 'string') {
        db.ownerProfile.title = body.title.trim().slice(0, 120);
      }
      if (typeof body.bio === 'string') {
        db.ownerProfile.bio = body.bio.trim().slice(0, 1200);
      }
      if (typeof body.artistPresentation === 'string') {
        db.ownerProfile.artistPresentation = body.artistPresentation
          .trim()
          .slice(0, 1000);
      }
      if (typeof body.founderPresentation === 'string') {
        db.ownerProfile.founderPresentation = body.founderPresentation
          .trim()
          .slice(0, 1000);
      }
      if (typeof body.publicContactEmail === 'string') {
        db.ownerProfile.publicContactEmail = body.publicContactEmail
          .trim()
          .slice(0, 120);
      }
      if (body.socialLinks !== undefined) {
        db.ownerProfile.socialLinks = sanitizeSocialLinks(body.socialLinks);
      }
      if (Array.isArray(body.projectLinks)) {
        db.ownerProfile.projectLinks = body.projectLinks
          .slice(0, 8)
          .map((item, idx) => {
            const obj = item as Record<string, unknown>;
            const url = typeof obj.url === 'string' ? sanitizeHttpUrl(obj.url) : null;
            const title =
              typeof obj.title === 'string' ? obj.title.trim().slice(0, 80) : '';
            const platform =
              typeof obj.platform === 'string'
                ? obj.platform.trim().slice(0, 40)
                : 'Enlace musical';
            return url && title
              ? { id: `proj-${idx}-${Date.now()}`, title, platform, url }
              : null;
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x));
      }
      const avatar = sanitizeImageInput(
        typeof body.avatarUrl === 'string' ? body.avatarUrl : undefined
      );
      if (avatar) db.ownerProfile.avatarUrl = avatar;
      const cover = sanitizeImageInput(
        typeof body.coverUrl === 'string' ? body.coverUrl : undefined
      );
      if (cover) db.ownerProfile.coverUrl = cover;

      // Sync onto owner's vendor profile as well
      const ownerVendor = db.vendors.find((v) => v.isOwnerAccount);
      if (ownerVendor) {
        ownerVendor.bio = db.ownerProfile.bio;
        ownerVendor.avatarUrl = db.ownerProfile.avatarUrl;
        ownerVendor.coverUrl = db.ownerProfile.coverUrl;
        ownerVendor.socialLinks = db.ownerProfile.socialLinks;
        ownerVendor.publicContactEmail = db.ownerProfile.publicContactEmail;
      }

      saveDb(db);
      res.json({ ownerProfile: db.ownerProfile });
    }
  );

  app.put(
    '/api/admin/products/:id',
    requireOwnerOrAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const product = db.products.find((p) => p.id === req.params.id);
      if (!product) {
        res.status(404).json({ error: 'Producto no encontrado.' });
        return;
      }
      const prevStatus = product.approvalStatus;
      const body = (req.body || {}) as Record<string, unknown>;
      if (
        body.approvalStatus === 'aprobado' ||
        body.approvalStatus === 'pendiente' ||
        body.approvalStatus === 'rechazado' ||
        body.approvalStatus === 'pausado'
      ) {
        product.approvalStatus = body.approvalStatus;
      }
      if (typeof body.featured === 'boolean') {
        product.featured = body.featured;
      }
      if (body.price !== undefined && Number(body.price) > 0) {
        product.price = Number(body.price);
      }
      appendAuditLog(db, {
        actorId: req.authUser?.id || 'admin',
        actorRole: req.authUser?.role || 'admin',
        action: 'actualizar_producto_admin',
        targetType: 'product',
        targetId: product.id,
        summary: `Producto "${product.title}" actualizado (estado=${product.approvalStatus}, destacado=${Boolean(
          product.featured
        )}).`,
      });
      saveDb(db);

      if (prevStatus !== product.approvalStatus) {
        const vendor = db.vendors.find((v) => v.id === product.producerId);
        const vendorUser = vendor
          ? db.users.find((u) => u.id === vendor.userId)
          : undefined;
        if (vendorUser) {
          await dispatchPlatformEmail({
            db,
            recipient: vendorUser.email,
            eventType: 'producto_estado_cambiado',
            category: 'vendedores',
            subject: `Actualización de producto "${product.title}" · Sound Lab Beats`,
            title: `Tu producto cambió a estado: ${product.approvalStatus}`,
            greeting: `Hola ${vendor?.producerName || vendorUser.artistAlias},`,
            paragraphs: [
              `El producto "${product.title}" en Sound Lab Beats ahora tiene el estado "${product.approvalStatus}".`,
            ],
            userForPreferences: vendorUser,
          });
        }
      }

      res.json({ product });
    }
  );

  app.delete(
    '/api/admin/products/:id',
    requireOwnerOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const removed = db.products.find((p) => p.id === req.params.id);
      db.products = db.products.filter((p) => p.id !== req.params.id);
      if (removed) {
        tryDeleteStoredFeedMediaIfUnused(removed.audioDemoUrl, db);
        tryDeleteStoredFeedMediaIfUnused(removed.coverUrl, db);
      }
      saveDb(db);
      res.json({ ok: true });
    }
  );

  // Categories & Genres CRUD
  app.post(
    '/api/admin/categories',
    requireOwnerOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const body = (req.body || {}) as Record<string, unknown>;
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const subtitle = typeof body.subtitle === 'string' ? body.subtitle.trim() : '';
      if (!name) {
        res.status(400).json({ error: 'Ingresa el nombre de la categoría.' });
        return;
      }
      const newCat = {
        id: `cat-${Date.now()}`,
        name: name.slice(0, 60),
        subtitle: subtitle.slice(0, 140) || 'Categoría musical en Sound Lab Beats.',
        active: true,
      };
      db.categories.push(newCat);
      saveDb(db);
      res.status(201).json({ category: newCat });
    }
  );

  app.put(
    '/api/admin/categories/:id',
    requireOwnerOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const cat = db.categories.find((c) => c.id === req.params.id);
      if (!cat) {
        res.status(404).json({ error: 'Categoría no encontrada.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      if (typeof body.active === 'boolean') cat.active = body.active;
      if (typeof body.name === 'string' && body.name.trim()) {
        cat.name = body.name.trim().slice(0, 60);
      }
      saveDb(db);
      res.json({ category: cat });
    }
  );

  app.post(
    '/api/admin/genres',
    requireOwnerOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const body = (req.body || {}) as Record<string, unknown>;
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name) {
        res.status(400).json({ error: 'Ingresa el nombre del género musical.' });
        return;
      }
      if (db.genres.some((g) => g.name.toLowerCase() === name.toLowerCase())) {
        res.status(409).json({ error: 'Ese género musical ya existe.' });
        return;
      }
      const newGenre = {
        id: `gen-${Date.now()}`,
        name: name.slice(0, 50),
        active: true,
      };
      db.genres.push(newGenre);
      saveDb(db);
      res.status(201).json({ genre: newGenre });
    }
  );

  app.put(
    '/api/admin/genres/:id',
    requireOwnerOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const genre = db.genres.find((g) => g.id === req.params.id);
      if (!genre) {
        res.status(404).json({ error: 'Género no encontrado.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      if (typeof body.active === 'boolean') genre.active = body.active;
      saveDb(db);
      res.json({ genre });
    }
  );

  app.put(
    '/api/admin/users/:id',
    requireOwnerOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.params.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      if (user.role === 'OWNER') {
        res.status(403).json({ error: 'El rol exclusivo OWNER está protegido.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      if (body.status === 'activo' || body.status === 'suspendido') {
        user.status = body.status;
      }
      if (body.role === 'comprador' || body.role === 'vendedor' || body.role === 'admin') {
        user.role = body.role as UserRole;
      }
      appendAuditLog(db, {
        actorId: req.authUser?.id || 'OWNER',
        actorRole: req.authUser?.role || 'OWNER',
        action: 'actualizar_usuario',
        targetType: 'user',
        targetId: user.id,
        summary: `Usuario ${user.email}: rol=${user.role}, estado=${user.status}.`,
      });
      saveDb(db);
      res.json({ user: sanitizeUserResponse(user) });
    }
  );

  app.put(
    '/api/admin/users/:id/badge',
    requireOwnerOnly,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.params.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const tier = body.manualBadgeTier;
      const validTiers: ManualBadgeTier[] = [
        'owner',
        'ruby',
        'collaborator',
        'enterprise',
        'pro',
        'basic',
        'none',
        null,
      ];
      if (!validTiers.includes(tier as ManualBadgeTier)) {
        res.status(400).json({ error: 'Nivel de insignia manual no válido.' });
        return;
      }
      if (user.role === 'OWNER' && tier !== 'owner' && tier !== null) {
        res.status(403).json({
          error: 'La insignia exclusiva de la cuenta oficial del Owner está protegida.',
        });
        return;
      }
      if (user.role !== 'OWNER' && tier === 'owner') {
        res.status(403).json({
          error: 'La insignia suprema Owner es exclusiva de la cuenta principal del Propietario.',
        });
        return;
      }

      user.manualBadgeTier = tier as ManualBadgeTier;

      // Special rule: assigning 'ruby' badge automatically promotes user to 'admin' role & grants Panel de Administrador access
      if (tier === 'ruby') {
        user.role = 'admin';
      } else if (user.role === 'admin' && tier !== 'ruby') {
        const linkedVendor = db.vendors.find((v) => v.userId === user.id);
        user.role = linkedVendor?.status === 'aprobado' ? 'vendedor' : 'comprador';
      }

      const vendor = db.vendors.find((v) => v.userId === user.id);
      if (vendor) {
        vendor.manualBadgeTier = tier as ManualBadgeTier;
        if (!vendor.paidPlanTier) {
          vendor.paidPlanTier = vendor.isOwnerAccount ? 'ENTERPRISE' : 'FREE';
        }
        const privs = getUserCommercialPrivileges(user, db, vendor);
        vendor.planTier = privs.effectivePlanTier;
      }

      const privs = getUserCommercialPrivileges(user, db, vendor);
      const actionLabel =
        tier === null
          ? `restaurado automático según plan real (${privs.paidPlanTier})`
          : tier === 'none'
          ? `insignia desactivada manualmente (plan real ${privs.paidPlanTier})`
          : tier === 'ruby'
          ? 'RUBÍ (Básico + Pro + Enterprise con 0% comisión + Panel Administrativo sin funciones OWNER)'
          : tier === 'collaborator'
          ? `Colaborador de Sound Lab Beats (Esmeralda · desbloquea ${privs.unlockedTiers.join(', ')})`
          : `${tier} (desbloquea ${privs.unlockedTiers.join(', ')})`;

      appendAuditLog(db, {
        actorId: req.authUser?.id || 'OWNER',
        actorRole: req.authUser?.role || 'OWNER',
        action: 'gestionar_insignia_manual',
        targetType: 'user',
        targetId: user.id,
        summary: `Gestión manual de insignia para ${user.artistAlias || user.name} (${user.email}): ${actionLabel}.`,
      });
      saveDb(db);

      res.json({
        success: true,
        user: sanitizeUserResponse(user, db),
        vendor: sanitizeVendorResponse(vendor, db, user),
        privileges: privs,
      });
    }
  );

  // Admin / Owner Moderation for Alternative Account Recovery Requests
  app.put(
    '/api/admin/recovery-requests/:id',
    requireOwnerOrAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      if (!Array.isArray(db.accountRecoveryRequests)) db.accountRecoveryRequests = [];
      const reqItem = db.accountRecoveryRequests.find((r) => r.id === req.params.id);
      if (!reqItem) {
        res.status(404).json({ error: 'Solicitud de recuperación no encontrada.' });
        return;
      }
      if (reqItem.status !== 'pendiente') {
        res.status(400).json({ error: 'Esta solicitud ya fue resuelta anteriormente.' });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const action = body.action === 'approve' ? 'approve' : body.action === 'reject' ? 'reject' : '';
      const reviewerNotes =
        typeof body.reviewerNotes === 'string' ? body.reviewerNotes.trim().slice(0, 400) : '';
      const explicitUserId =
        typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';

      if (!action) {
        res.status(400).json({ error: 'Acción inválida (approve o reject).' });
        return;
      }

      const nowIso = new Date().toISOString();
      if (action === 'reject') {
        reqItem.status = 'rechazada';
        reqItem.reviewerNotes = reviewerNotes || 'Evidencia de verificación insuficiente.';
        reqItem.reviewedBy = req.authUser?.artistAlias || req.authUser?.id;
        reqItem.reviewedAt = nowIso;
        appendAuditLog(db, {
          actorId: req.authUser?.id || 'admin',
          actorRole: req.authUser?.role || 'admin',
          action: 'rechazar_recuperacion_cuenta',
          targetType: 'account_recovery_request',
          targetId: reqItem.id,
          summary: `Solicitud de recuperación ${reqItem.id} rechazada (${reqItem.accountIdentifier}).`,
        });
        saveDb(db);
        res.json({
          request: reqItem,
          accountRecoveryRequests: db.accountRecoveryRequests,
        });
        return;
      }

      // Approve recovery request -> requires SMTP so real link reaches newContactEmail securely
      const smtp = getSmtpStatus();
      if (!smtp.configured) {
        res.status(503).json({
          error:
            'El servidor SMTP no está configurado todavía. Configura SMTP para enviar el enlace seguro de recuperación al nuevo correo del usuario.',
        });
        return;
      }

      const targetUser = db.users.find(
        (u) => u.id === (explicitUserId || reqItem.userId)
      );
      if (!targetUser) {
        res.status(404).json({
          error:
            'No se identificó automáticamente la cuenta objetivo. Selecciona el usuario correspondiente o rechaza la solicitud.',
        });
        return;
      }
      if (targetUser.role === 'OWNER') {
        res.status(403).json({
          error: 'No se permite recuperar la cuenta principal OWNER mediante este flujo.',
        });
        return;
      }

      // Update verified recovery email, invalidate prior sessions, and dispatch single-use token
      targetUser.tokenVersion = (targetUser.tokenVersion ?? 1) + 1;
      const resetToken = signEmailActionToken(
        targetUser.id,
        reqItem.newContactEmail,
        'reset-password',
        1000 * 60 * 60 // 60 min
      );
      targetUser.recoveryCodeHash = hashPassword(resetToken);
      targetUser.recoveryExpiresAt = Date.now() + 60 * 60 * 1000;

      const emailRes = await dispatchPlatformEmail({
        db,
        recipient: reqItem.newContactEmail,
        eventType: 'recuperacion_alternativa_aprobada',
        category: 'seguridad',
        subject: 'Recuperación de cuenta aprobada · Sound Lab Beats',
        title: 'Tu solicitud de recuperación fue aprobada',
        greeting: `Hola ${targetUser.artistAlias},`,
        paragraphs: [
          'El equipo de Sound Lab Beats verificó tu identidad y aprobó el restablecimiento de tu cuenta.',
          'Ingresa al formulario de recuperación con tu token de un solo uso (válido por 60 minutos) para definir una nueva contraseña segura. Todas las sesiones anteriores fueron cerradas.',
        ],
        highlightBox: [
          { label: 'Token seguro de recuperación', value: resetToken },
          { label: 'Cuenta asociada', value: targetUser.artistAlias },
        ],
      });

      if (!emailRes.ok) {
        res.status(502).json({
          error: `No fue posible enviar el correo de recuperación: ${emailRes.error}`,
        });
        return;
      }

      targetUser.email = reqItem.newContactEmail;
      targetUser.emailVerified = true;
      if (reqItem.newPhoneE164) {
        targetUser.phoneE164 = reqItem.newPhoneE164;
        targetUser.contactPhone = reqItem.newPhoneE164;
        targetUser.phoneVerified = false;
      }

      reqItem.userId = targetUser.id;
      reqItem.status = 'aprobada';
      reqItem.reviewerNotes = reviewerNotes || 'Identidad verificada y token enviado al nuevo correo.';
      reqItem.reviewedBy = req.authUser?.artistAlias || req.authUser?.id;
      reqItem.reviewedAt = nowIso;

      appendAuditLog(db, {
        actorId: req.authUser?.id || 'admin',
        actorRole: req.authUser?.role || 'admin',
        action: 'aprobar_recuperacion_cuenta',
        targetType: 'account_recovery_request',
        targetId: reqItem.id,
        summary: `Recuperación alternativa aprobada para ${targetUser.artistAlias}; nuevo correo ${reqItem.newContactEmail} y sesiones cerradas.`,
      });
      saveDb(db);

      res.json({
        request: reqItem,
        accountRecoveryRequests: db.accountRecoveryRequests,
      });
    }
  );

  // Process Real Vendor Withdrawals (en-revision -> aprobado -> procesando -> completado / rechazado)
  app.post(
    '/api/admin/withdrawals/:id/process',
    requireOwnerOrAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const w = db.withdrawals.find((item) => item.id === req.params.id);
      if (!w) {
        res.status(404).json({ error: 'Solicitud de retiro no encontrada.' });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const targetStatus = String(body.status || '');
      const disbursementRef =
        typeof body.disbursementRef === 'string' ? body.disbursementRef.trim().slice(0, 120) : '';
      const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : '';
      const executePayPalAuto = Boolean(body.executePayPalPayout);

      const allowedStatuses = [
        'en-revision',
        'aprobado',
        'procesando',
        'completado',
        'rechazado',
      ];
      if (!allowedStatuses.includes(targetStatus)) {
        res.status(400).json({ error: 'Estado de retiro inválido.' });
        return;
      }

      if (executePayPalAuto) {
        const method = db.payoutMethods.find((m) => m.id === w.payoutMethodId);
        if (!method || method.methodType !== 'PayPal' || !method.accountRawForPayout) {
          res.status(400).json({
            error: 'Este retiro no tiene un correo PayPal válido para PayPal Payouts.',
          });
          return;
        }
        try {
          const payoutRes = await executePayPalPayout({
            senderBatchId: `SLB-${w.id}`,
            recipientEmail: method.accountRawForPayout,
            amount: w.amount,
            currency: w.currency,
            note: `Pago Sound Lab Beats para ${w.vendorName}`,
          });
          w.status = 'procesando';
          w.payoutBatchId = payoutRes.payoutBatchId;
          w.disbursementRef = payoutRes.payoutBatchId;
          w.notes = notes || `PayPal Payouts iniciado (${payoutRes.batchStatus}).`;
        } catch (err) {
          res.status(502).json({
            error:
              err instanceof Error
                ? err.message
                : 'No fue posible ejecutar PayPal Payouts.',
          });
          return;
        }
      } else {
        if (targetStatus === 'completado' && !disbursementRef && !w.disbursementRef) {
          res.status(400).json({
            error:
              'Para marcar un retiro real como completado debes registrar la referencia real de transferencia o comprobante.',
          });
          return;
        }
        w.status = targetStatus as WithdrawalRequest['status'];
        if (disbursementRef) w.disbursementRef = disbursementRef;
        if (notes) w.notes = notes;
      }

      w.updatedAt = new Date().toISOString();
      appendAuditLog(db, {
        actorId: req.authUser?.id || 'admin',
        actorRole: req.authUser?.role || 'admin',
        action: `retiro_vendedor_${w.status}`,
        targetType: 'withdrawal',
        targetId: w.id,
        summary: `Retiro de ${w.vendorName} (${w.currency} ${w.amount}) actualizado a ${w.status}${
          w.disbursementRef ? ` · Ref: ${w.disbursementRef}` : ''
        }.`,
      });
      saveDb(db);

      const vendor = db.vendors.find((v) => v.id === w.vendorId);
      const vendorUser = vendor ? db.users.find((u) => u.id === vendor.userId) : undefined;
      if (vendorUser) {
        await dispatchPlatformEmail({
          db,
          recipient: vendorUser.email,
          eventType: `retiro_${w.status}`,
          category: 'vendedores',
          subject: `Estado de tu retiro: ${w.status} · Sound Lab Beats`,
          title: `Actualización de retiro (${w.status})`,
          greeting: `Hola ${w.vendorName},`,
          paragraphs: [
            `Tu solicitud de retiro por ${w.currency} ${w.amount} pasó al estado "${w.status}".`,
            ...(w.notes ? [`Nota administrativa: ${w.notes}`] : []),
          ],
          highlightBox: [
            { label: 'Estado actual', value: w.status },
            { label: 'Monto', value: `${w.currency} ${w.amount}` },
            ...(w.disbursementRef
              ? [{ label: 'Referencia de desembolso', value: w.disbursementRef }]
              : []),
          ],
          userForPreferences: vendorUser,
        });
      }

      res.json({ withdrawal: w });
    }
  );

  // Official Company Contacts Editor (OWNER only)
  app.put(
    '/api/admin/company-contacts',
    requireOwnerOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const body = (req.body || {}) as Record<string, unknown>;
      const c = db.companyContacts;

      const str = (key: string, max = 140) =>
        typeof body[key] === 'string' ? (body[key] as string).trim().slice(0, max) : undefined;

      const fields: (keyof typeof c)[] = [
        'commercialName',
        'mainStudioName',
        'customerServiceEmail',
        'technicalSupportEmail',
        'phone',
        'whatsapp',
        'productionLine',
        'mainStudioAddress',
        'city',
        'departmentOrState',
        'country',
        'postalCode',
        'businessHours',
      ];
      for (const f of fields) {
        const val = str(f, 160);
        if (val !== undefined) {
          (c[f] as string) = val;
        }
      }

      if (typeof body.websiteUrl === 'string') {
        const trimmed = body.websiteUrl.trim();
        c.websiteUrl = trimmed ? sanitizeHttpUrl(trimmed) || '' : '';
      }
      if (body.socialLinks !== undefined) {
        c.socialLinks = sanitizeSocialLinks(body.socialLinks);
      }
      if (body.visibility && typeof body.visibility === 'object') {
        const vis = body.visibility as Record<string, unknown>;
        for (const key of Object.keys(c.visibility) as (keyof typeof c.visibility)[]) {
          if (typeof vis[key] === 'boolean') {
            c.visibility[key] = vis[key] as boolean;
          }
        }
      }

      c.updatedAt = new Date().toISOString();

      // Keep legacy settings contact fields synchronized cleanly (never invent defaults)
      db.settings.platformContactEmail = c.customerServiceEmail || c.technicalSupportEmail || '';
      db.settings.platformPhone = c.phone || c.productionLine || c.whatsapp || '';
      db.settings.platformLocation = [c.mainStudioAddress, c.city, c.country]
        .filter(Boolean)
        .join(' · ');

      appendAuditLog(db, {
        actorId: req.authUser?.id || 'OWNER',
        actorRole: req.authUser?.role || 'OWNER',
        action: 'actualizar_contactos_empresa',
        targetType: 'company_contacts',
        targetId: 'official',
        summary: 'Actualización de información de contacto oficial y visibilidad pública.',
      });
      saveDb(db);

      res.json({
        companyContacts: db.companyContacts,
        publicCompanyContacts: getPublicCompanyContacts(db),
      });
    }
  );

  // Seller Plans Configuration (FREE, BASIC, PRO, ENTERPRISE - one-time only, OWNER only)
  app.put(
    '/api/admin/seller-plans',
    requireOwnerOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const body = (req.body || {}) as Record<string, unknown>;
      const incoming = Array.isArray(body.plans) ? body.plans : [];

      for (const item of incoming) {
        if (!item || typeof item !== 'object') continue;
        const p = item as Record<string, unknown>;
        const target = db.sellerPlans.find((sp) => sp.tier === p.tier);
        if (!target) continue;

        if (typeof p.description === 'string' && p.description.trim()) {
          target.description = p.description.trim().slice(0, 240);
        }
        if (typeof p.limitsAndConditions === 'string') {
          target.limitsAndConditions = p.limitsAndConditions.trim().slice(0, 400);
        }
        if (Array.isArray(p.benefits)) {
          target.benefits = p.benefits
            .filter((b): b is string => typeof b === 'string' && b.trim().length > 0)
            .map((b) => b.trim().slice(0, 120))
            .slice(0, 8);
        }
        if (typeof p.active === 'boolean') {
          target.active = p.active;
        }
        // PRO & ENTERPRISE remain 0% Sound Lab Beats commission; FREE and BASIC are configurable
        if (target.tier === 'PRO' || target.tier === 'ENTERPRISE') {
          target.commissionRate = 0;
        } else if (p.commissionRate !== undefined) {
          const rate = Number(p.commissionRate);
          if (Number.isFinite(rate) && rate >= 0 && rate <= 50) {
            target.commissionRate = rate;
          }
        }
        if (
          target.tier !== 'FREE' &&
          p.oneTimePriceByCurrency &&
          typeof p.oneTimePriceByCurrency === 'object'
        ) {
          const prices = p.oneTimePriceByCurrency as Record<string, unknown>;
          for (const cur of VALID_CURRENCIES) {
            if (prices[cur] !== undefined) {
              const num = Number(prices[cur]);
              if (Number.isFinite(num) && num >= 0) {
                target.oneTimePriceByCurrency[cur] = num;
              }
            }
          }
        }
      }

      appendAuditLog(db, {
        actorId: req.authUser?.id || 'OWNER',
        actorRole: req.authUser?.role || 'OWNER',
        action: 'actualizar_planes_vendedores',
        targetType: 'seller_plans',
        targetId: 'all',
        summary: 'Actualización de precios de pago único, beneficios, condiciones y comisiones de planes de vendedores.',
      });
      saveDb(db);
      res.json({ sellerPlans: db.sellerPlans });
    }
  );

  // Payment Refund / Dispute Management (OWNER only)
  app.post(
    '/api/admin/payments/:txId/refund',
    requireOwnerOnly,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const tx = db.paymentTransactions.find((t) => t.id === req.params.txId);
      if (!tx) {
        res.status(404).json({ error: 'Transacción no encontrada.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const reason =
        typeof body.reason === 'string' && body.reason.trim()
          ? body.reason.trim().slice(0, 240)
          : 'Reembolso autorizado por administración.';
      const executeGateway = Boolean(body.executeGatewayRefund);

      try {
        if (executeGateway && tx.provider === 'stripe' && tx.providerCaptureId) {
          await executeStripeRefund(tx.providerCaptureId);
        } else if (executeGateway && tx.provider === 'paypal' && tx.providerCaptureId) {
          await executePayPalRefund(tx.providerCaptureId);
        } else if (executeGateway && tx.provider === 'wompi') {
          res.status(400).json({
            error:
              'Wompi gestiona anulaciones/reembolsos desde el comercio Wompi; registra primero el reembolso en Wompi y luego confirma aquí sin executeGatewayRefund.',
          });
          return;
        }

        const updated = await applyRefundOrDispute({
          transactionId: tx.id,
          targetStatus: body.isDispute ? 'disputado' : 'reembolsado',
          reason,
          actorId: req.authUser?.id || 'admin',
          actorRole: req.authUser?.role || 'admin',
        });
        res.json({ transaction: updated });
      } catch (err) {
        res.status(502).json({
          error:
            err instanceof Error
              ? err.message
              : 'No fue posible procesar el reembolso.',
        });
      }
    }
  );

  // Owner Exclusive Wallet Routes (strictly role === 'OWNER')
  app.post(
    '/api/admin/owner-wallet/payout-methods',
    requireOwnerOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const body = (req.body || {}) as Record<string, unknown>;
      const allowedTypes: OwnerPayoutMethod['methodType'][] = [
        'Bancolombia',
        'Nequi',
        'Daviplata',
        'PayPal',
        'Transferencia Bancaria',
      ];
      const methodType = allowedTypes.includes(
        body.methodType as OwnerPayoutMethod['methodType']
      )
        ? (body.methodType as OwnerPayoutMethod['methodType'])
        : 'Bancolombia';
      const holderName =
        typeof body.holderName === 'string' ? body.holderName.trim().slice(0, 80) : '';
      const bankName =
        typeof body.bankName === 'string' ? body.bankName.trim().slice(0, 80) : methodType;
      const accountType =
        typeof body.accountType === 'string'
          ? body.accountType.trim().slice(0, 40)
          : 'Ahorros';
      const rawAccount =
        typeof body.accountNumber === 'string' ? body.accountNumber.trim() : '';
      const country =
        typeof body.country === 'string' && body.country.trim()
          ? body.country.trim().slice(0, 60)
          : 'Colombia';
      const currency = parseCurrency(body.currency, 'COP');

      if (!holderName || rawAccount.length < 4) {
        res.status(400).json({
          error: 'Ingresa el titular y el identificador/número de cuenta (mínimo 4 caracteres).',
        });
        return;
      }

      const masked =
        rawAccount.length > 4
          ? `${'*'.repeat(Math.min(6, rawAccount.length - 4))}${rawAccount.slice(-4)}`
          : rawAccount;

      const method: OwnerPayoutMethod = {
        id: `ownpay-${Date.now()}`,
        methodType,
        holderName,
        bankName,
        accountType,
        accountNumberMasked: masked,
        country,
        currency,
        notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 120) : undefined,
        updatedAt: new Date().toISOString(),
      };
      db.ownerPayoutMethods.unshift(method);
      appendAuditLog(db, {
        actorId: req.authUser?.id || 'OWNER',
        actorRole: 'OWNER',
        action: 'agregar_metodo_retiro_propietario',
        targetType: 'owner_payout_method',
        targetId: method.id,
        summary: `Método bancario del propietario agregado: ${method.bankName} (${method.accountNumberMasked}).`,
      });
      saveDb(db);
      res.status(201).json({ payoutMethod: method, ownerWallet: computeOwnerWalletSummary(db) });
    }
  );

  app.delete(
    '/api/admin/owner-wallet/payout-methods/:id',
    requireOwnerOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      db.ownerPayoutMethods = db.ownerPayoutMethods.filter(
        (m) => m.id !== req.params.id
      );
      saveDb(db);
      res.json({ ownerWallet: computeOwnerWalletSummary(db) });
    }
  );

  app.post(
    '/api/admin/owner-wallet/withdrawals',
    requireOwnerOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const body = (req.body || {}) as Record<string, unknown>;
      const currency = parseCurrency(body.currency, 'COP');
      const amount = Number(body.amount);
      const payoutMethodId =
        typeof body.payoutMethodId === 'string' ? body.payoutMethodId : '';
      const method = db.ownerPayoutMethods.find((m) => m.id === payoutMethodId);
      if (!method) {
        res.status(400).json({ error: 'Selecciona una cuenta de retiro registrada.' });
        return;
      }

      const summary = computeOwnerWalletSummary(db);
      if (!Number.isFinite(amount) || amount <= 0 || amount > summary.available[currency]) {
        res.status(400).json({
          error: `El monto solicitado supera el saldo disponible del propietario en ${currency}.`,
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const withdrawal: OwnerWithdrawalRequest = {
        id: `ownwdr-${Date.now()}`,
        amount,
        currency,
        payoutMethodId: method.id,
        payoutMethodLabel: `${method.bankName} (${method.accountNumberMasked})`,
        status: 'pendiente',
        notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 200) : undefined,
        requestedAt: nowIso.slice(0, 10),
        updatedAt: nowIso,
      };
      db.ownerWithdrawals.unshift(withdrawal);
      appendAuditLog(db, {
        actorId: req.authUser?.id || 'OWNER',
        actorRole: 'OWNER',
        action: 'solicitud_retiro_propietario',
        targetType: 'owner_withdrawal',
        targetId: withdrawal.id,
        summary: `Propietario registró retiro de ${currency} ${amount} hacia ${withdrawal.payoutMethodLabel}.`,
      });
      saveDb(db);
      res.status(201).json({ withdrawal, ownerWallet: computeOwnerWalletSummary(db) });
    }
  );

  app.put(
    '/api/admin/owner-wallet/withdrawals/:id',
    requireOwnerOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const w = db.ownerWithdrawals.find((item) => item.id === req.params.id);
      if (!w) {
        res.status(404).json({ error: 'Retiro del propietario no encontrado.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const status = String(body.status || '');
      const disbursementRef =
        typeof body.disbursementRef === 'string' ? body.disbursementRef.trim().slice(0, 120) : '';

      if (status === 'completado' && !disbursementRef && !w.disbursementRef) {
        res.status(400).json({
          error: 'Debes ingresar la referencia real del comprobante bancario antes de marcar como completado.',
        });
        return;
      }

      const valid: OwnerWithdrawalRequest['status'][] = [
        'pendiente',
        'en-revision',
        'aprobado',
        'procesando',
        'completado',
        'rechazado',
      ];
      if (!valid.includes(status as OwnerWithdrawalRequest['status'])) {
        res.status(400).json({ error: 'Estado inválido.' });
        return;
      }

      w.status = status as OwnerWithdrawalRequest['status'];
      if (disbursementRef) w.disbursementRef = disbursementRef;
      w.updatedAt = new Date().toISOString();

      if (w.status === 'completado') {
        db.ownerWalletMovements.unshift({
          id: `ownmov-wdr-${Date.now()}`,
          type: 'retiro',
          concept: `Desembolso propietario · ${w.payoutMethodLabel} (Ref: ${w.disbursementRef})`,
          currency: w.currency,
          grossAmount: 0,
          feeOrAdjustment: -w.amount,
          netAmount: -w.amount,
          transactionRef: w.disbursementRef,
          date: w.updatedAt.slice(0, 10),
        });
      }

      appendAuditLog(db, {
        actorId: req.authUser?.id || 'OWNER',
        actorRole: 'OWNER',
        action: `retiro_propietario_${w.status}`,
        targetType: 'owner_withdrawal',
        targetId: w.id,
        summary: `Retiro propietario (${w.currency} ${w.amount}) -> ${w.status}.`,
      });
      saveDb(db);
      res.json({ withdrawal: w, ownerWallet: computeOwnerWalletSummary(db) });
    }
  );

  // Send Commercial / Newsletter Email Campaign (respects user opt-out preferences!)
  app.post(
    '/api/admin/emails/send-campaign',
    requireOwnerOnly,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const body = (req.body || {}) as Record<string, unknown>;
      const subject =
        typeof body.subject === 'string' ? body.subject.trim().slice(0, 140) : '';
      const title =
        typeof body.title === 'string' && body.title.trim()
          ? body.title.trim().slice(0, 140)
          : subject;
      const message =
        typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';
      const preferenceKey =
        body.preferenceType === 'featuredProducts' ||
        body.preferenceType === 'platformUpdates' ||
        body.preferenceType === 'promotions'
          ? body.preferenceType
          : 'marketingNews';

      if (!subject || !message) {
        res.status(400).json({ error: 'Ingresa asunto y contenido del comunicado.' });
        return;
      }

      let sent = 0;
      let failed = 0;
      let notConfigured = 0;
      let skippedOptOut = 0;

      for (const user of db.users) {
        if (user.status !== 'activo') continue;
        const prefs = user.emailPreferences || DEFAULT_EMAIL_PREFERENCES;
        if (!prefs[preferenceKey]) {
          skippedOptOut += 1;
          continue;
        }
        const result = await dispatchPlatformEmail({
          db,
          recipient: user.email,
          eventType: `campana_${preferenceKey}`,
          category: 'novedades',
          subject,
          title,
          greeting: `Hola ${user.artistAlias},`,
          paragraphs: [message],
          ctaLabel: 'Explorar Sound Lab Beats',
          ctaUrl: getAppBaseUrl(),
          userForPreferences: user,
        });
        if (result.ok) sent += 1;
        else if (result.status === 'no_configurado') notConfigured += 1;
        else failed += 1;
      }

      appendAuditLog(db, {
        actorId: req.authUser?.id || 'admin',
        actorRole: req.authUser?.role || 'admin',
        action: 'enviar_campana_correo',
        targetType: 'email_campaign',
        targetId: preferenceKey,
        summary: `Comunicado "${subject}": enviados=${sent}, fallidos=${failed}, sin_smtp=${notConfigured}, opt_out=${skippedOptOut}.`,
      });
      saveDb(db);

      res.json({ sent, failed, notConfigured, skippedOptOut });
    }
  );

  // ==========================================
  // EXCLUSIVE OWNER INTEGRATIONS & SERVICES API
  // ==========================================

  app.get(
    '/api/owner/integrations',
    requireOwnerOnly,
    (_req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const baseUrl = getAppBaseUrl();
      const backups = listDatabaseBackups();
      const audit = runDataProtectionAudit(db);
      res.json({
        integrations: getMaskedIntegrations(db),
        webhooks: {
          wompi: `${baseUrl}/api/webhooks/wompi`,
          stripe: `${baseUrl}/api/webhooks/stripe`,
          paypal: `${baseUrl}/api/webhooks/paypal`,
        },
        logs: db.integrationLogs || [],
        backups,
        protectionStatus: {
          databasePath: 'data/soundlab-store.json',
          backupsCount: backups.length,
          permanentProtectionActive: true,
          lastAutoBackupAt: backups.find((b) => b.isAutomatic)?.createdAt,
          lastVerifiedAudit: audit,
        },
      });
    }
  );

  app.put(
    '/api/owner/integrations/:service',
    requireOwnerOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      if (!db.integrations) {
        db.integrations = {
          email: {
            active: false,
            host: '',
            port: 587,
            secure: false,
            user: '',
            fromEmail: '',
            fromName: 'Sound Lab Beats',
          },
          sms: {
            active: false,
            provider: 'twilio',
            accountSid: '',
            fromNumber: '',
          },
          wompi: {
            active: false,
            mode: 'test',
            publicKey: '',
          },
          stripe: {
            active: false,
            mode: 'test',
            publishableKey: '',
          },
          paypal: {
            active: false,
            mode: 'sandbox',
            clientId: '',
          },
        };
      }

      const service = req.params.service as IntegrationServiceId;
      const body = (req.body || {}) as Record<string, unknown>;
      let credentialsChanged = false;

      if (service === 'email') {
        const cur = db.integrations.email;
        if (typeof body.host === 'string' && body.host.trim() !== (cur.host || '')) {
          cur.host = body.host.trim();
          credentialsChanged = true;
        }
        if (typeof body.port === 'number' && body.port !== cur.port) {
          cur.port = body.port;
          credentialsChanged = true;
        }
        if (typeof body.secure === 'boolean' && body.secure !== cur.secure) {
          cur.secure = body.secure;
          credentialsChanged = true;
        }
        if (typeof body.user === 'string' && body.user.trim() !== (cur.user || '')) {
          cur.user = body.user.trim();
          credentialsChanged = true;
        }
        if (typeof body.pass === 'string' && body.pass.trim()) {
          cur.passEncrypted = encryptSecret(body.pass.trim());
          credentialsChanged = true;
        }
        if (typeof body.fromEmail === 'string' && body.fromEmail.trim() !== (cur.fromEmail || '')) {
          cur.fromEmail = body.fromEmail.trim();
          credentialsChanged = true;
        }
        if (typeof body.fromName === 'string') cur.fromName = body.fromName.trim();
        if (credentialsChanged) {
          cur.lastTestStatus = 'pending';
          cur.lastTestedAt = undefined;
          cur.lastTestMessage = undefined;
          cur.active = false;
        }
        if (typeof body.active === 'boolean') {
          if (body.active) {
            const eff = getEffectiveSmtpConfig(db);
            if (!eff.isConfigured || cur.lastTestStatus !== 'success') {
              cur.active = false;
              saveDb(db);
              res.status(400).json({
                error:
                  'Credenciales guardadas, pero para activar SMTP primero debes probar la conexión y obtener un resultado exitoso.',
                integrations: getMaskedIntegrations(db),
              });
              return;
            }
            cur.active = true;
          } else {
            cur.active = false;
          }
        }
      } else if (service === 'sms') {
        const cur = db.integrations.sms;
        if (typeof body.accountSid === 'string' && body.accountSid.trim() !== (cur.accountSid || '')) {
          cur.accountSid = body.accountSid.trim();
          credentialsChanged = true;
        }
        if (typeof body.authToken === 'string' && body.authToken.trim()) {
          cur.authTokenEncrypted = encryptSecret(body.authToken.trim());
          credentialsChanged = true;
        }
        if (typeof body.fromNumber === 'string' && body.fromNumber.trim() !== (cur.fromNumber || '')) {
          cur.fromNumber = body.fromNumber.trim();
          credentialsChanged = true;
        }
        if (credentialsChanged) {
          cur.lastTestStatus = 'pending';
          cur.lastTestedAt = undefined;
          cur.lastTestMessage = undefined;
          cur.active = false;
        }
        if (typeof body.active === 'boolean') {
          if (body.active) {
            const eff = getEffectiveSmsConfig(db);
            if (!eff.isConfigured || cur.lastTestStatus !== 'success') {
              cur.active = false;
              saveDb(db);
              res.status(400).json({
                error:
                  'Credenciales guardadas, pero para activar Twilio SMS primero debes probar la conexión y obtener un resultado exitoso.',
                integrations: getMaskedIntegrations(db),
              });
              return;
            }
            cur.active = true;
          } else {
            cur.active = false;
          }
        }
      } else if (service === 'wompi') {
        const cur = db.integrations.wompi;
        if ((body.mode === 'live' || body.mode === 'test') && body.mode !== cur.mode) {
          cur.mode = body.mode;
          credentialsChanged = true;
        }
        if (typeof body.publicKey === 'string' && body.publicKey.trim() !== (cur.publicKey || '')) {
          cur.publicKey = body.publicKey.trim();
          credentialsChanged = true;
        }
        if (typeof body.privateKey === 'string' && body.privateKey.trim()) {
          cur.privateKeyEncrypted = encryptSecret(body.privateKey.trim());
          credentialsChanged = true;
        }
        if (typeof body.integritySecret === 'string' && body.integritySecret.trim()) {
          cur.integritySecretEncrypted = encryptSecret(body.integritySecret.trim());
          credentialsChanged = true;
        }
        if (typeof body.eventsSecret === 'string' && body.eventsSecret.trim()) {
          cur.eventsSecretEncrypted = encryptSecret(body.eventsSecret.trim());
          credentialsChanged = true;
        }
        if (credentialsChanged) {
          cur.lastTestStatus = 'pending';
          cur.lastTestedAt = undefined;
          cur.lastTestMessage = undefined;
          cur.active = false;
        }
        if (typeof body.active === 'boolean') {
          if (body.active) {
            const eff = getEffectiveWompiConfig(db);
            if (!eff.isConfigured || cur.lastTestStatus !== 'success') {
              cur.active = false;
              saveDb(db);
              res.status(400).json({
                error:
                  'Credenciales guardadas, pero para activar Wompi primero debes probar la conexión y obtener un resultado exitoso.',
                integrations: getMaskedIntegrations(db),
              });
              return;
            }
            cur.active = true;
          } else {
            cur.active = false;
          }
        }
      } else if (service === 'stripe') {
        const cur = db.integrations.stripe;
        if ((body.mode === 'live' || body.mode === 'test') && body.mode !== cur.mode) {
          cur.mode = body.mode;
          credentialsChanged = true;
        }
        if (typeof body.publishableKey === 'string' && body.publishableKey.trim() !== (cur.publishableKey || '')) {
          cur.publishableKey = body.publishableKey.trim();
          credentialsChanged = true;
        }
        if (typeof body.secretKey === 'string' && body.secretKey.trim()) {
          cur.secretKeyEncrypted = encryptSecret(body.secretKey.trim());
          credentialsChanged = true;
        }
        if (typeof body.webhookSecret === 'string' && body.webhookSecret.trim()) {
          cur.webhookSecretEncrypted = encryptSecret(body.webhookSecret.trim());
          credentialsChanged = true;
        }
        if (credentialsChanged) {
          cur.lastTestStatus = 'pending';
          cur.lastTestedAt = undefined;
          cur.lastTestMessage = undefined;
          cur.active = false;
        }
        if (typeof body.active === 'boolean') {
          if (body.active) {
            const eff = getEffectiveStripeConfig(db);
            if (!eff.isConfigured || cur.lastTestStatus !== 'success') {
              cur.active = false;
              saveDb(db);
              res.status(400).json({
                error:
                  'Credenciales guardadas, pero para activar Stripe primero debes probar la conexión y obtener un resultado exitoso.',
                integrations: getMaskedIntegrations(db),
              });
              return;
            }
            cur.active = true;
          } else {
            cur.active = false;
          }
        }
      } else if (service === 'paypal') {
        const cur = db.integrations.paypal;
        if ((body.mode === 'live' || body.mode === 'sandbox') && body.mode !== cur.mode) {
          cur.mode = body.mode;
          credentialsChanged = true;
        }
        if (typeof body.clientId === 'string' && body.clientId.trim() !== (cur.clientId || '')) {
          cur.clientId = body.clientId.trim();
          credentialsChanged = true;
        }
        if (typeof body.clientSecret === 'string' && body.clientSecret.trim()) {
          cur.clientSecretEncrypted = encryptSecret(body.clientSecret.trim());
          credentialsChanged = true;
        }
        if (typeof body.webhookId === 'string') cur.webhookId = body.webhookId.trim();
        if (credentialsChanged) {
          cur.lastTestStatus = 'pending';
          cur.lastTestedAt = undefined;
          cur.lastTestMessage = undefined;
          cur.active = false;
        }
        if (typeof body.active === 'boolean') {
          if (body.active) {
            const eff = getEffectivePayPalConfig(db);
            if (!eff.isConfigured || cur.lastTestStatus !== 'success') {
              cur.active = false;
              saveDb(db);
              res.status(400).json({
                error:
                  'Credenciales guardadas, pero para activar PayPal primero debes probar la conexión y obtener un resultado exitoso.',
                integrations: getMaskedIntegrations(db),
              });
              return;
            }
            cur.active = true;
          } else {
            cur.active = false;
          }
        }
      } else {
        res.status(400).json({ error: 'Servicio de integración no reconocido.' });
        return;
      }

      db.integrations.updatedAt = new Date().toISOString();
      appendIntegrationLog(db, {
        service,
        action: 'config_update',
        status: 'success',
        message: `Configuración actualizada para ${service}.`,
        actorUserId: req.authUser?.id,
        actorIp: req.ip,
      });

      appendAuditLog(db, {
        actorId: req.authUser?.id || 'OWNER',
        actorRole: 'OWNER',
        action: `configurar_integracion_${service}`,
        targetType: 'integration',
        targetId: service,
        summary: `Actualizada configuración del servicio ${service}.`,
      });

      saveDb(db);
      res.json({
        ok: true,
        integrations: getMaskedIntegrations(db),
        paymentProviders: getPaymentProvidersStatus(db),
      });
    }
  );

  app.post(
    '/api/owner/integrations/:service/toggle',
    requireOwnerOnly,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      if (!db.integrations) {
        res.status(400).json({ error: 'Integraciones no inicializadas.' });
        return;
      }
      const service = req.params.service as IntegrationServiceId;
      const body = (req.body || {}) as Record<string, unknown>;

      if (!['email', 'sms', 'wompi', 'stripe', 'paypal'].includes(service)) {
        res.status(400).json({ error: 'Servicio inválido.' });
        return;
      }

      const rawCfg = db.integrations[service];
      const targetStatus =
        typeof body.active === 'boolean' ? body.active : !rawCfg.active;

      if (targetStatus) {
        // Activation strictly requires valid credentials AND passing real connection test
        let effConfigured = false;
        let testRunner: (() => Promise<{ ok: boolean; message: string; details?: Record<string, unknown> }>) | null = null;

        if (service === 'email') {
          const eff = getEffectiveSmtpConfig(db);
          effConfigured = eff.isConfigured;
          testRunner = () => testEmailConnection(eff);
        } else if (service === 'sms') {
          const eff = getEffectiveSmsConfig(db);
          effConfigured = eff.isConfigured;
          testRunner = () => testSmsConnection(eff);
        } else if (service === 'wompi') {
          const eff = getEffectiveWompiConfig(db);
          effConfigured = eff.isConfigured;
          testRunner = () => testWompiConnection(eff);
        } else if (service === 'stripe') {
          const eff = getEffectiveStripeConfig(db);
          effConfigured = eff.isConfigured;
          testRunner = () => testStripeConnection(eff);
        } else if (service === 'paypal') {
          const eff = getEffectivePayPalConfig(db);
          effConfigured = eff.isConfigured;
          testRunner = () => testPayPalConnection(eff);
        }

        if (!effConfigured) {
          rawCfg.active = false;
          saveDb(db);
          res.status(400).json({
            error: `No es posible activar ${service.toUpperCase()}: faltan credenciales obligatorias configuradas.`,
            integrations: getMaskedIntegrations(db),
          });
          return;
        }

        if (rawCfg.lastTestStatus !== 'success' && testRunner) {
          const check = await testRunner();
          rawCfg.lastTestedAt = new Date().toISOString();
          rawCfg.lastTestStatus = check.ok ? 'success' : 'error';
          rawCfg.lastTestMessage = check.message;
          appendIntegrationLog(db, {
            service,
            action: 'test_connection',
            status: check.ok ? 'success' : 'error',
            message: check.message,
            actorUserId: req.authUser?.id,
            actorIp: req.ip,
            details: check.details,
          });
          if (!check.ok) {
            rawCfg.active = false;
            saveDb(db);
            res.status(400).json({
              error: `No se puede activar ${service.toUpperCase()} porque falló la verificación real: ${check.message}`,
              integrations: getMaskedIntegrations(db),
            });
            return;
          }
        }
      }

      rawCfg.active = targetStatus;
      const newStatus = rawCfg.active;

      db.integrations.updatedAt = new Date().toISOString();
      appendIntegrationLog(db, {
        service,
        action: 'toggle_status',
        status: 'info',
        message: `Servicio ${service} ${newStatus ? 'activado' : 'desactivado'}.`,
        actorUserId: req.authUser?.id,
      });

      appendAuditLog(db, {
        actorId: req.authUser?.id || 'OWNER',
        actorRole: 'OWNER',
        action: `toggle_integracion_${service}`,
        targetType: 'integration',
        targetId: service,
        summary: `Servicio ${service} marcado como ${newStatus ? 'ACTIVO' : 'INACTIVO'}.`,
      });

      saveDb(db);
      res.json({
        ok: true,
        service,
        active: newStatus,
        integrations: getMaskedIntegrations(db),
        paymentProviders: getPaymentProvidersStatus(db),
      });
    }
  );

  app.post(
    '/api/owner/integrations/:service/test',
    requireOwnerOnly,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const service = req.params.service as IntegrationServiceId;
      const body = (req.body || {}) as Record<string, unknown>;

      let testResult: { ok: boolean; message: string; details?: Record<string, unknown> } = {
        ok: false,
        message: 'No implementado',
      };

      try {
        if (service === 'email') {
          const eff = getEffectiveSmtpConfig(db);
          const host = (body.host as string) || eff.host;
          const port = Number(body.port) || eff.port;
          const secure = typeof body.secure === 'boolean' ? body.secure : eff.secure;
          const user = (body.user as string) || eff.user;
          const pass = (body.pass as string) || eff.pass;
          const fromEmail = (body.fromEmail as string) || eff.fromEmail;

          testResult = await testEmailConnection({ host, port, secure, user, pass, fromEmail });
          if (db.integrations?.email) {
            db.integrations.email.lastTestedAt = new Date().toISOString();
            db.integrations.email.lastTestStatus = testResult.ok ? 'success' : 'error';
            db.integrations.email.lastTestMessage = testResult.message;
          }
        } else if (service === 'sms') {
          const eff = getEffectiveSmsConfig(db);
          const accountSid = (body.accountSid as string) || eff.accountSid;
          const authToken = (body.authToken as string) || eff.authToken;
          const fromNumber = (body.fromNumber as string) || eff.fromNumber;

          testResult = await testSmsConnection({ accountSid, authToken, fromNumber });
          if (db.integrations?.sms) {
            db.integrations.sms.lastTestedAt = new Date().toISOString();
            db.integrations.sms.lastTestStatus = testResult.ok ? 'success' : 'error';
            db.integrations.sms.lastTestMessage = testResult.message;
          }
        } else if (service === 'wompi') {
          const eff = getEffectiveWompiConfig(db);
          const mode = (body.mode as 'test' | 'live') || eff.mode;
          const publicKey = (body.publicKey as string) || eff.publicKey;
          const privateKey = (body.privateKey as string) || eff.privateKey;

          testResult = await testWompiConnection({ mode, publicKey, privateKey });
          if (db.integrations?.wompi) {
            db.integrations.wompi.lastTestedAt = new Date().toISOString();
            db.integrations.wompi.lastTestStatus = testResult.ok ? 'success' : 'error';
            db.integrations.wompi.lastTestMessage = testResult.message;
          }
        } else if (service === 'stripe') {
          const eff = getEffectiveStripeConfig(db);
          const secretKey = (body.secretKey as string) || eff.secretKey;

          testResult = await testStripeConnection({ secretKey });
          if (db.integrations?.stripe) {
            db.integrations.stripe.lastTestedAt = new Date().toISOString();
            db.integrations.stripe.lastTestStatus = testResult.ok ? 'success' : 'error';
            db.integrations.stripe.lastTestMessage = testResult.message;
          }
        } else if (service === 'paypal') {
          const eff = getEffectivePayPalConfig(db);
          const mode = (body.mode as 'sandbox' | 'live') || eff.mode;
          const clientId = (body.clientId as string) || eff.clientId;
          const clientSecret = (body.clientSecret as string) || eff.clientSecret;

          testResult = await testPayPalConnection({ mode, clientId, clientSecret });
          if (db.integrations?.paypal) {
            db.integrations.paypal.lastTestedAt = new Date().toISOString();
            db.integrations.paypal.lastTestStatus = testResult.ok ? 'success' : 'error';
            db.integrations.paypal.lastTestMessage = testResult.message;
          }
        } else {
          res.status(400).json({ error: 'Servicio de integración inválido.' });
          return;
        }

        appendIntegrationLog(db, {
          service,
          action: 'test_connection',
          status: testResult.ok ? 'success' : 'error',
          message: testResult.message,
          actorUserId: req.authUser?.id,
          actorIp: req.ip,
          details: testResult.details,
        });

        saveDb(db);
        res.json({
          ok: testResult.ok,
          message: testResult.message,
          details: testResult.details,
          integrations: getMaskedIntegrations(db),
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        res.status(500).json({ ok: false, error: msg });
      }
    }
  );

  app.get(
    '/api/owner/backups',
    requireOwnerOnly,
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({ backups: listDatabaseBackups() });
    }
  );

  app.post(
    '/api/owner/backups/create',
    requireOwnerOnly,
    (_req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const backup = createDatabaseBackup(db, 'manual');
      saveDb(db);
      res.json({ backup, backups: listDatabaseBackups(), audit: runDataProtectionAudit(db) });
    }
  );

  app.get(
    '/api/owner/data-protection/verify',
    requireOwnerOnly,
    (_req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const audit = runDataProtectionAudit(db);
      res.json({ audit, backups: listDatabaseBackups() });
    }
  );

  app.post(
    '/api/owner/backups/verify',
    requireOwnerOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const fileName = typeof body.fileName === 'string' ? body.fileName.trim() : '';
      if (!fileName) {
        res.status(400).json({ error: 'Debes indicar el nombre del archivo de respaldo.' });
        return;
      }
      const verification = verifyBackupFile(fileName);
      const db = getDb();
      appendIntegrationLog(db, {
        service: 'database',
        action: 'backup_verified',
        status: verification.ok ? 'success' : 'error',
        actorUserId: req.authUser?.id,
        message: verification.ok
          ? `Copia ${verification.fileName} verificada correctamente (SHA-256: ${verification.sha256.slice(0, 16)}...).`
          : `Fallo al verificar copia ${fileName}: ${verification.errors.join(' ')}`,
      });
      saveDb(db, { skipAutoBackup: true });
      res.json({ verification });
    }
  );

  app.post(
    '/api/owner/backups/restore',
    requireOwnerOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const fileName = typeof body.fileName === 'string' ? body.fileName.trim() : '';
      const confirmationText =
        typeof body.confirmationText === 'string' ? body.confirmationText.trim() : '';

      if (!fileName) {
        res.status(400).json({ error: 'Debes seleccionar una copia de seguridad válida.' });
        return;
      }
      if (confirmationText !== 'RESTAURAR') {
        res.status(400).json({
          error: 'Confirmación requerida: escribe RESTAURAR para ejecutar una recuperación segura.',
        });
        return;
      }

      try {
        const result = restoreDatabaseBackupSafely(fileName, req.authUser?.id || 'usr-owner');
        res.json({
          ok: true,
          ...result,
          backups: listDatabaseBackups(),
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'No fue posible restaurar la copia.';
        res.status(400).json({ ok: false, error: msg });
      }
    }
  );

  app.get(
    '/api/owner/integration-logs',
    requireOwnerOnly,
    (_req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      res.json({ logs: db.integrationLogs || [] });
    }
  );

  // Admin / Owner Moderation for Feed / Reels Reports
  app.put(
    '/api/admin/feed-reports/:id',
    requireOwnerOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      if (!Array.isArray(db.feedReports)) db.feedReports = [];
      if (!Array.isArray(db.feedPosts)) db.feedPosts = [];
      const report = db.feedReports.find((r) => r.id === req.params.id);
      if (!report) {
        res.status(404).json({ error: 'Reporte de feed no encontrado.' });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const action = String(body.action || '');
      const nowIso = new Date().toISOString();

      if (action === 'dismiss') {
        report.status = 'descartado';
      } else if (action === 'hide_post') {
        const post = db.feedPosts.find((p) => p.id === report.postId);
        if (post) post.isHidden = true;
        report.status = 'revisado';
      } else if (action === 'restore_post') {
        const post = db.feedPosts.find((p) => p.id === report.postId);
        if (post) post.isHidden = false;
        report.status = 'revisado';
      } else if (action === 'delete_post') {
        const idx = db.feedPosts.findIndex((p) => p.id === report.postId);
        if (idx !== -1) {
          const removed = db.feedPosts[idx];
          db.feedPosts.splice(idx, 1);
          tryDeleteStoredFeedMediaIfUnused(removed.mediaUrl, db);
          tryDeleteStoredFeedMediaIfUnused(removed.coverUrl, db);
        }
        report.status = 'revisado';
      } else if (action === 'delete_comment' && report.commentId) {
        const post = db.feedPosts.find((p) => p.id === report.postId);
        if (post && Array.isArray(post.comments)) {
          post.comments = post.comments.filter(
            (c) => c.id !== report.commentId && c.parentCommentId !== report.commentId
          );
        }
        report.status = 'revisado';
      } else {
        res.status(400).json({ error: 'Acción de moderación inválida.' });
        return;
      }

      report.reviewedAt = nowIso;
      report.reviewedBy = req.authUser?.artistAlias || req.authUser?.id;

      appendAuditLog(db, {
        actorId: req.authUser?.id || 'admin',
        actorRole: req.authUser?.role || 'admin',
        action: `moderacion_feed_${action}`,
        targetType: 'feed_report',
        targetId: report.id,
        summary: `Moderación Feed (${action}) sobre reporte ${report.id} (${report.targetType}).`,
      });
      saveDb(db);
      res.json({ report, feedReports: db.feedReports });
    }
  );

  // 8. Inter-User Reporting, Moderation Investigation & Owner Sanctions
  const VALID_USER_REPORT_REASONS: UserReportReason[] = [
    'estafa_o_fraude',
    'incumplimiento_servicio',
    'comportamiento_abusivo',
    'suplantacion_identidad',
    'contenido_prohibido',
    'spam_o_publicidad',
    'otro',
  ];

  const VALID_USER_REPORT_STATUSES: UserReportStatus[] = [
    'pendiente_revision',
    'en_investigacion',
    'resuelto',
    'desestimado',
  ];

  const VALID_USER_RESTRICTIONS: UserFeatureRestriction[] = [
    'publicar_feed',
    'vender_productos',
    'enviar_mensajes',
    'retirar_fondos',
  ];

  app.post('/api/reports/users', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const reporter = req.authUser!;
    const body = (req.body || {}) as Record<string, unknown>;

    const reportedUserId =
      typeof body.reportedUserId === 'string' ? body.reportedUserId.trim() : '';
    const reason = VALID_USER_REPORT_REASONS.includes(body.reason as UserReportReason)
      ? (body.reason as UserReportReason)
      : 'otro';
    const description =
      typeof body.description === 'string' ? body.description.trim().slice(0, 2000) : '';
    const relatedOrderNumber =
      typeof body.relatedOrderNumber === 'string'
        ? body.relatedOrderNumber.trim().slice(0, 60)
        : '';
    const evidenceText =
      typeof body.evidenceText === 'string' ? body.evidenceText.trim().slice(0, 1500) : '';

    if (!reportedUserId) {
      res.status(400).json({ error: 'Usuario reportado no especificado.' });
      return;
    }
    if (reportedUserId === reporter.id) {
      res.status(400).json({ error: 'No puedes reportar tu propia cuenta.' });
      return;
    }
    if (description.length < 15) {
      res.status(400).json({
        error: 'Describe los hechos con al menos 15 caracteres para poder investigar el reporte.',
      });
      return;
    }

    const reportedUser = db.users.find((u) => u.id === reportedUserId);
    if (!reportedUser) {
      res.status(404).json({ error: 'El usuario reportado no existe.' });
      return;
    }
    const reportedVendor = db.vendors.find((v) => v.userId === reportedUser.id);
    if (
      reportedUser.role === 'OWNER' ||
      reportedUser.id === 'usr-owner' ||
      reportedVendor?.isOwnerAccount
    ) {
      res.status(403).json({
        error: 'La cuenta del propietario (OWNER) está protegida y no puede ser reportada.',
      });
      return;
    }

    const rawAttachments = Array.isArray(body.evidenceAttachments)
      ? body.evidenceAttachments.slice(0, 3)
      : [];
    const evidenceAttachments: UserReport['evidenceAttachments'] = [];
    for (let i = 0; i < rawAttachments.length; i += 1) {
      const item = rawAttachments[i];
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const dataUrl = sanitizeImageInput(
        typeof obj.dataUrl === 'string' ? obj.dataUrl : undefined
      );
      if (
        !dataUrl ||
        (!dataUrl.startsWith('data:image/') && !dataUrl.startsWith('/api/feed/media/'))
      ) {
        res.status(400).json({
          error: 'Las evidencias adjuntas deben ser imágenes PNG, JPG o WEBP válidas.',
        });
        return;
      }
      evidenceAttachments.push({
        id: `ev-${Date.now()}-${i}`,
        fileName:
          typeof obj.fileName === 'string' && obj.fileName.trim()
            ? obj.fileName.trim().slice(0, 80)
            : `evidencia-${i + 1}.png`,
        mimeType:
          typeof obj.mimeType === 'string' && obj.mimeType.startsWith('image/')
            ? obj.mimeType
            : 'image/png',
        dataUrl,
      });
    }

    if (!Array.isArray(db.userReports)) db.userReports = [];
    // Anti-spam throttle: prevent exact duplicate report within 2 minutes
    const twoMinAgo = Date.now() - 2 * 60 * 1000;
    const recentDuplicate = db.userReports.find(
      (r) =>
        r.reporterUserId === reporter.id &&
        r.reportedUserId === reportedUser.id &&
        r.status === 'pendiente_revision' &&
        Date.parse(r.createdAt) > twoMinAgo
    );
    if (recentDuplicate) {
      res.status(429).json({
        error: 'Ya enviaste un reporte reciente sobre esta cuenta. Espera unos minutos antes de enviar otro.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const report: UserReport = {
      id: `urep-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      reporterUserId: reporter.id,
      reporterName: reporter.name,
      reporterAlias: reporter.artistAlias || reporter.name,
      reporterEmail: reporter.email,
      reportedUserId: reportedUser.id,
      reportedName: reportedUser.name,
      reportedAlias: reportedUser.artistAlias || reportedUser.name,
      reportedEmail: reportedUser.email,
      reportedRole: reportedUser.role,
      reason,
      description,
      relatedOrderNumber: relatedOrderNumber || undefined,
      evidenceText: evidenceText || undefined,
      evidenceAttachments,
      status: 'pendiente_revision',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    // IMPORTANT SAFETY RULE: Reports NEVER auto-suspend or auto-delete accounts.
    // All reports go strictly to human OWNER/Admin investigation queue.
    db.userReports.unshift(report);

    pushSystemNotification(db, {
      targetUserId: reporter.id,
      type: 'report_received',
      actorAlias: 'Moderación · Sound Lab Beats',
      title: 'Reporte recibido en revisión',
      message: `Recibimos tu reporte #${report.id.slice(-6)} sobre ${report.reportedAlias}. Tu identidad se mantiene confidencial mientras revisamos el caso.`,
      reportId: report.id,
      targetSection: 'mi-cuenta',
    });

    const ownerUser = db.users.find((u) => u.role === 'OWNER');
    if (ownerUser && ownerUser.id !== reporter.id) {
      pushSystemNotification(db, {
        targetUserId: ownerUser.id,
        type: 'new_user_report',
        actorUserId: reporter.id,
        actorAlias: `${reporter.artistAlias || reporter.name} reportó a ${report.reportedAlias}`,
        title: 'Nuevo reporte de usuario pendiente',
        message: `Motivo: ${reason}. Revisa el caso en Panel de Propietario → Reportes de usuarios.`,
        reportId: report.id,
        targetSection: 'admin',
      });
    }

    appendAuditLog(db, {
      actorId: reporter.id,
      actorRole: reporter.role,
      action: 'crear_reporte_usuario',
      targetType: 'user_report',
      targetId: report.id,
      summary: `${reporter.artistAlias || reporter.email} reportó a ${reportedUser.artistAlias || reportedUser.email} (${reason}). Pendiente de revisión humana.`,
    });
    saveDb(db);

    if (ownerUser && getSmtpStatus(db).configured) {
      void dispatchPlatformEmail({
        db,
        recipient: ownerUser.email,
        eventType: 'nuevo_reporte_usuario',
        category: 'seguridad',
        subject: `Nuevo reporte de usuario (${report.reportedAlias}) · Sound Lab Beats`,
        title: 'Nuevo reporte de usuario para revisión',
        greeting: `Hola ${ownerUser.artistAlias},`,
        paragraphs: [
          `El usuario ${report.reporterAlias} (${report.reporterEmail}) envió un reporte sobre ${report.reportedAlias} (${report.reportedEmail}).`,
          `Motivo: ${reason}. Descripción: "${description.slice(0, 240)}"`,
          'Ingresa a Administración → Reportes de usuarios para investigar y decidir cualquier medida.',
        ],
      }).catch(() => {});
    }

    res.status(201).json({
      ok: true,
      report: {
        id: report.id,
        reportedUserId: report.reportedUserId,
        reportedAlias: report.reportedAlias,
        reason: report.reason,
        status: report.status,
        createdAt: report.createdAt,
      },
    });
  });

  app.get('/api/reports/users/mine', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const uid = req.authUser!.id;
    const reports = (db.userReports || [])
      .filter((r) => r.reporterUserId === uid)
      .map((r) => ({
        id: r.id,
        reportedUserId: r.reportedUserId,
        reportedAlias: r.reportedAlias,
        reason: r.reason,
        description: r.description,
        status: r.status,
        resolutionSummary: r.resolutionSummary,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      }));
    res.json({ reports });
  });

  app.put(
    '/api/admin/user-reports/:id',
    requireOwnerOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      if (!Array.isArray(db.userReports)) db.userReports = [];
      const report = db.userReports.find((r) => r.id === req.params.id);
      if (!report) {
        res.status(404).json({ error: 'Reporte de usuario no encontrado.' });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const prevStatus = report.status;
      if (
        typeof body.status === 'string' &&
        VALID_USER_REPORT_STATUSES.includes(body.status as UserReportStatus)
      ) {
        report.status = body.status as UserReportStatus;
      }
      if (typeof body.adminNotes === 'string') {
        report.adminNotes = body.adminNotes.trim().slice(0, 1500);
      }
      if (typeof body.resolutionSummary === 'string') {
        report.resolutionSummary = body.resolutionSummary.trim().slice(0, 800);
      }
      report.reviewedBy = req.authUser?.artistAlias || req.authUser?.id;
      report.reviewedAt = new Date().toISOString();
      report.updatedAt = report.reviewedAt;

      if (prevStatus !== report.status) {
        const statusHuman =
          report.status === 'en_investigacion'
            ? 'En investigación'
            : report.status === 'resuelto'
            ? 'Resuelto'
            : report.status === 'desestimado'
            ? 'Desestimado'
            : 'Pendiente de revisión';

        pushSystemNotification(db, {
          targetUserId: report.reporterUserId,
          type: 'report_update',
          actorAlias: 'Moderación · Sound Lab Beats',
          title: `Actualización de tu reporte (${statusHuman})`,
          message: `Tu reporte sobre ${report.reportedAlias} pasó a estado "${statusHuman}".${
            report.resolutionSummary ? ` Nota: ${report.resolutionSummary}` : ''
          }`,
          reportId: report.id,
          targetSection: 'mi-cuenta',
        });
      }

      appendAuditLog(db, {
        actorId: req.authUser?.id || 'OWNER',
        actorRole: req.authUser?.role || 'OWNER',
        action: 'actualizar_reporte_usuario',
        targetType: 'user_report',
        targetId: report.id,
        summary: `Reporte ${report.id} sobre ${report.reportedAlias}: estado=${report.status}.`,
      });
      saveDb(db);
      res.json({ report, userReports: db.userReports });
    }
  );

  app.put(
    '/api/admin/users/:id/verifications',
    requireOwnerOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.params.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      if (typeof body.emailVerified === 'boolean') {
        user.emailVerified = body.emailVerified;
      }
      if (typeof body.phoneVerified === 'boolean') {
        user.phoneVerified = body.phoneVerified;
      }
      if (
        body.identityVerificationStatus === 'no_verificado' ||
        body.identityVerificationStatus === 'pendiente' ||
        body.identityVerificationStatus === 'verificado'
      ) {
        user.identityVerificationStatus = body.identityVerificationStatus;
        const linkedVendor = db.vendors.find((v) => v.userId === user.id);
        if (linkedVendor) {
          linkedVendor.identityVerificationStatus = body.identityVerificationStatus;
        }
      }
      if (body.accountProfileType === 'comprador' || body.accountProfileType === 'artista') {
        user.accountProfileType = body.accountProfileType;
      }

      appendAuditLog(db, {
        actorId: req.authUser?.id || 'OWNER',
        actorRole: req.authUser?.role || 'OWNER',
        action: 'gestionar_verificacion_usuario',
        targetType: 'user',
        targetId: user.id,
        summary: `Verificaciones actualizadas para ${user.artistAlias || user.email}: email=${Boolean(
          user.emailVerified
        )}, phone=${Boolean(user.phoneVerified)}, identidad=${user.identityVerificationStatus}.`,
      });
      saveDb(db);
      res.json({ user: sanitizeUserResponse(user, db) });
    }
  );

  app.post(
    '/api/admin/users/:id/sanction',
    requireOwnerOnly,
    async (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const targetUser = db.users.find((u) => u.id === req.params.id);
      if (!targetUser) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      if (targetUser.role === 'OWNER') {
        res.status(403).json({
          error: 'La cuenta exclusiva del propietario (OWNER) está protegida contra sanciones.',
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const type = body.type as UserSanctionType;
      const allowedTypes: UserSanctionType[] = [
        'advertencia',
        'suspension_temporal',
        'restringir_funciones',
        'reactivar',
        'bloqueo_permanente',
      ];
      if (!allowedTypes.includes(type)) {
        res.status(400).json({ error: 'Tipo de medida administrativa inválido.' });
        return;
      }

      const reason =
        typeof body.reason === 'string' ? body.reason.trim().slice(0, 600) : '';
      const details =
        typeof body.details === 'string' ? body.details.trim().slice(0, 1000) : '';
      const relatedReportId =
        typeof body.relatedReportId === 'string' ? body.relatedReportId.trim() : undefined;

      if (reason.length < 5) {
        res.status(400).json({
          error: 'Debes indicar un motivo administrativo claro (mínimo 5 caracteres).',
        });
        return;
      }

      if (!Array.isArray(db.userSanctions)) db.userSanctions = [];
      const linkedVendor = db.vendors.find((v) => v.userId === targetUser.id);
      const nowIso = new Date().toISOString();
      let durationDays: number | undefined;
      let suspendedUntil: string | null = null;
      let appliedRestrictions: UserFeatureRestriction[] | undefined;

      if (type === 'advertencia') {
        targetUser.warningsCount = Number(targetUser.warningsCount || 0) + 1;
        targetUser.lastWarningMessage = reason;
        pushSystemNotification(db, {
          targetUserId: targetUser.id,
          type: 'account_warning',
          actorAlias: 'Administración · Sound Lab Beats',
          title: 'Advertencia formal en tu cuenta',
          message: `Motivo: ${reason}.${details ? ` ${details}` : ''}`,
          targetSection: 'mi-cuenta',
        });
      } else if (type === 'suspension_temporal') {
        durationDays = Math.max(1, Math.min(365, Math.round(Number(body.durationDays) || 7)));
        suspendedUntil = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString();
        targetUser.status = 'suspendido';
        targetUser.suspendedUntil = suspendedUntil;
        targetUser.suspensionReason = reason;
        targetUser.tokenVersion = (targetUser.tokenVersion ?? 1) + 1;
        targetUser.sessions = [];
        if (linkedVendor) {
          linkedVendor.status = 'suspendido';
        }
      } else if (type === 'restringir_funciones') {
        const incoming = Array.isArray(body.restrictedFeatures)
          ? body.restrictedFeatures.filter((f): f is UserFeatureRestriction =>
              VALID_USER_RESTRICTIONS.includes(f as UserFeatureRestriction)
            )
          : [];
        targetUser.restrictedFeatures = incoming;
        appliedRestrictions = incoming;
        pushSystemNotification(db, {
          targetUserId: targetUser.id,
          type: 'account_restriction',
          actorAlias: 'Administración · Sound Lab Beats',
          title:
            incoming.length > 0
              ? 'Actualización de restricciones en tu cuenta'
              : 'Restricciones de funciones levantadas',
          message:
            incoming.length > 0
              ? `Se restringieron funciones (${incoming.join(', ')}). Motivo: ${reason}.`
              : `Se levantaron las restricciones de funciones de tu cuenta. Nota: ${reason}.`,
          targetSection: 'mi-cuenta',
        });
      } else if (type === 'reactivar') {
        targetUser.status = 'activo';
        targetUser.suspendedUntil = null;
        targetUser.suspensionReason = null;
        targetUser.restrictedFeatures = [];
        if (linkedVendor && linkedVendor.status === 'suspendido') {
          linkedVendor.status = 'aprobado';
        }
        pushSystemNotification(db, {
          targetUserId: targetUser.id,
          type: 'account_reactivated',
          actorAlias: 'Administración · Sound Lab Beats',
          title: 'Cuenta reactivada',
          message: `Tu cuenta fue reactivada por el propietario. Nota: ${reason}.`,
          targetSection: 'mi-cuenta',
        });
      } else if (type === 'bloqueo_permanente') {
        targetUser.status = 'bloqueado';
        targetUser.suspendedUntil = null;
        targetUser.suspensionReason = reason;
        targetUser.tokenVersion = (targetUser.tokenVersion ?? 1) + 1;
        targetUser.sessions = [];
        if (linkedVendor) {
          linkedVendor.status = 'suspendido';
        }
      }

      const sanction: UserSanctionAction = {
        id: `sanc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        targetUserId: targetUser.id,
        targetAlias: targetUser.artistAlias || targetUser.name,
        targetEmail: targetUser.email,
        type,
        reason,
        details: details || undefined,
        durationDays,
        suspendedUntil,
        restrictedFeatures: appliedRestrictions,
        relatedReportId,
        actorUserId: req.authUser?.id || 'OWNER',
        actorAlias: req.authUser?.artistAlias || 'OWNER',
        createdAt: nowIso,
      };
      db.userSanctions.unshift(sanction);

      if (relatedReportId && Array.isArray(db.userReports)) {
        const rep = db.userReports.find((r) => r.id === relatedReportId);
        if (rep && rep.status === 'pendiente_revision') {
          rep.status = 'en_investigacion';
          rep.updatedAt = nowIso;
        }
      }

      appendAuditLog(db, {
        actorId: req.authUser?.id || 'OWNER',
        actorRole: req.authUser?.role || 'OWNER',
        action: `sancion_usuario_${type}`,
        targetType: 'user',
        targetId: targetUser.id,
        summary: `Medida "${type}" aplicada a ${targetUser.artistAlias || targetUser.email}. Motivo: ${reason}${
          durationDays ? ` (${durationDays} días)` : ''
        }.`,
      });
      saveDb(db);

      // Dispatch email notification without revealing any reporter identity
      if (getSmtpStatus(db).configured) {
        const subjectMap: Record<UserSanctionType, string> = {
          advertencia: 'Aviso administrativo sobre tu cuenta · Sound Lab Beats',
          suspension_temporal: 'Suspensión temporal de tu cuenta · Sound Lab Beats',
          restringir_funciones: 'Restricción de funciones en tu cuenta · Sound Lab Beats',
          reactivar: 'Cuenta reactivada · Sound Lab Beats',
          bloqueo_permanente: 'Bloqueo definitivo de cuenta · Sound Lab Beats',
          eliminacion_definitiva: 'Cuenta eliminada · Sound Lab Beats',
        };
        void dispatchPlatformEmail({
          db,
          recipient: targetUser.email,
          eventType: `moderacion_${type}`,
          category: 'seguridad',
          subject: subjectMap[type],
          title: subjectMap[type].replace(' · Sound Lab Beats', ''),
          greeting: `Hola ${targetUser.artistAlias || targetUser.name},`,
          paragraphs: [
            `Se registró la siguiente decisión administrativa en tu cuenta: ${reason}.`,
            details || 'Si consideras que se trata de un error, puedes comunicarte con soporte oficial.',
          ],
          userForPreferences: targetUser,
        }).catch(() => {});
      }

      res.json({
        ok: true,
        sanction,
        user: sanitizeUserResponse(targetUser, db),
        vendor: sanitizeVendorResponse(linkedVendor, db, targetUser),
      });
    }
  );

  app.delete(
    '/api/admin/users/:id',
    requireOwnerOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const targetUser = db.users.find((u) => u.id === req.params.id);
      if (!targetUser) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      if (targetUser.role === 'OWNER') {
        res.status(403).json({
          error: 'La cuenta exclusiva del propietario (OWNER) no puede ser eliminada.',
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const confirmationText =
        typeof body.confirmationText === 'string' ? body.confirmationText.trim() : '';
      const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 600) : '';

      if (confirmationText !== 'ELIMINAR') {
        res.status(400).json({
          error: 'Debes confirmar explícitamente escribiendo ELIMINAR para eliminar la cuenta definitivamente.',
        });
        return;
      }
      if (reason.length < 5) {
        res.status(400).json({
          error: 'Debes proporcionar un motivo administrativo válido para la eliminación definitiva.',
        });
        return;
      }

      // Safety guard: never allow deleting last non-owner if somehow zero users would remain
      if (db.users.length <= 1) {
        res.status(409).json({
          error: 'Operación bloqueada por protección mínima de integridad de usuarios.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const emailHash = crypto
        .createHash('sha256')
        .update(targetUser.email.toLowerCase())
        .digest('hex')
        .slice(0, 24);
      const relatedReportsCount = (db.userReports || []).filter(
        (r) => r.reportedUserId === targetUser.id
      ).length;

      if (!Array.isArray(db.deletedAccountsArchive)) db.deletedAccountsArchive = [];
      db.deletedAccountsArchive.unshift({
        id: targetUser.id,
        emailHash,
        artistAlias: targetUser.artistAlias || targetUser.name,
        role: targetUser.role,
        joinedAt: targetUser.joinedAt,
        deletedAt: nowIso,
        reason,
        deletedBy: req.authUser?.id || 'OWNER',
        relatedReportsCount,
      });

      if (!Array.isArray(db.userSanctions)) db.userSanctions = [];
      db.userSanctions.unshift({
        id: `sanc-del-${Date.now()}`,
        targetUserId: targetUser.id,
        targetAlias: targetUser.artistAlias || targetUser.name,
        targetEmail: targetUser.email,
        type: 'eliminacion_definitiva',
        reason,
        actorUserId: req.authUser?.id || 'OWNER',
        actorAlias: req.authUser?.artistAlias || 'OWNER',
        createdAt: nowIso,
      });

      // Remove user & linked vendor storefront/follows while preserving auditLogs, userReports & userSanctions for legal traceability
      const linkedVendor = db.vendors.find((v) => v.userId === targetUser.id);
      db.users = db.users.filter((u) => u.id !== targetUser.id);
      if (linkedVendor && !linkedVendor.isOwnerAccount) {
        db.vendors = db.vendors.filter((v) => v.id !== linkedVendor.id);
        db.products = db.products.filter((p) => p.producerId !== linkedVendor.id);
      }
      db.follows = (db.follows || []).filter(
        (f) =>
          f.followerUserId !== targetUser.id &&
          f.targetUserId !== targetUser.id &&
          (!linkedVendor || f.targetVendorId !== linkedVendor.id)
      );
      db.notifications = (db.notifications || []).filter(
        (n) => n.userId !== targetUser.id
      );

      appendAuditLog(db, {
        actorId: req.authUser?.id || 'OWNER',
        actorRole: req.authUser?.role || 'OWNER',
        action: 'eliminacion_definitiva_usuario',
        targetType: 'user',
        targetId: targetUser.id,
        summary: `Cuenta eliminada definitivamente por OWNER (${targetUser.artistAlias || targetUser.name} · ${targetUser.email}). Motivo: ${reason}. Registro de auditoría preservado.`,
      });
      saveDb(db, { authorizedAccountDeletionUserId: targetUser.id });
      res.json({ ok: true, deletedUserId: targetUser.id });
    }
  );

  // Explicit 404 for any unmatched /api/* route before SPA HTML fallback
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API no encontrado.' });
  });

  const PORT = 3000;
  const httpServer = http.createServer(app);
  httpServer.requestTimeout = 30 * 60 * 1000; // Allow extended uploads and media streaming across mobile/desktop connections
  httpServer.on('clientError', (_err, socket) => {
    if (socket.writable && !socket.destroyed) {
      socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    }
  });
  httpServer.on('error', (err) => {
    console.error('HTTP Server error:', err);
  });

  // Vite Middleware (dev) or static dist/ (production)
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const wsStabilizerPlugin: VitePlugin = {
      name: 'soundlab-ws-stabilizer',
      apply: 'serve',
      transform(code, id) {
        const normalizedId = id.replace(/\\/g, '/');
        if (!normalizedId.endsWith('vite/dist/client/client.mjs')) {
          return null;
        }
        let patched = code;
        if (hmrDisabled) {
          patched = patched
            .replace(
              'console.debug("[vite] connecting...");',
              '/* [soundlab] HMR disabled in environment */'
            )
            .replace(
              'transport.connect(createHMRHandler(handleMessage));',
              'Promise.resolve(); /* [soundlab] HMR WebSocket bypassed cleanly */'
            );
          return patched;
        }

        // Catch WebSocket connection rejections cleanly, prevent duplicate connections, and limit retries
        patched = patched
          .replace(
            'console.error(`[vite] failed to connect to websocket (${e}). `);',
            'console.debug(`[vite] WebSocket no disponible temporalmente (${e?.message || e}).`);'
          )
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            `(() => {
  if (globalThis.__soundlabHmrBootstrapped) return;
  globalThis.__soundlabHmrBootstrapped = true;
  const maxRetries = 3;
  let attempts = 0;
  let connecting = false;
  const connectWithRetry = () => {
    if (connecting) return;
    connecting = true;
    Promise.resolve()
      .then(() => transport.connect(createHMRHandler(handleMessage)))
      .then(() => {
        attempts = 0;
        connecting = false;
      })
      .catch((err) => {
        attempts += 1;
        connecting = false;
        if (attempts <= maxRetries) {
          const delayMs = 1500 * Math.pow(2, attempts - 1);
          console.debug(\`[vite] Reintentando WebSocket (\${attempts}/\${maxRetries}) en \${delayMs}ms:\`, err?.message || err);
          setTimeout(connectWithRetry, delayMs);
        } else {
          console.debug("[vite] WebSocket HMR detenido tras máximo de reintentos; la app sigue operando sin HMR.");
        }
      });
  };
  connectWithRetry();
})();`
          )
          .replace(
            'await waitForSuccessfulPing(url.href);\n\t\t\t\t\tlocation.reload();',
            `let pingRetries = 0;
          while (pingRetries < 3) {
            pingRetries += 1;
            try {
              const ok = await fetch(url.href, { headers: { Accept: "text/x-vite-ping" } }).then((r) => r.ok).catch(() => false);
              if (ok) {
                location.reload();
                break;
              }
            } catch {}
            await new Promise((r) => setTimeout(r, 2000 * pingRetries));
          }`
          );
        return patched;
      },
    };

    const vite = await createViteServer({
      plugins: [wsStabilizerPlugin],
      server: {
        middlewareMode: true,
        ws: hmrDisabled ? false : { server: httpServer },
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Sound Lab Beats server running on http://0.0.0.0:${PORT}`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('[Sound Lab Beats] Unhandled Rejection:', reason);
});

startServer().catch((err) => {
  console.error('Failed to start Sound Lab Beats server:', err);
  process.exit(1);
});
