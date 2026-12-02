import crypto from 'node:crypto';
import path from 'node:path';

import fs from 'node:fs';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
let cachedSessionSecret: string | null = null;

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16) {
    return process.env.SESSION_SECRET.trim();
  }
  if (cachedSessionSecret) return cachedSessionSecret;
  const keyPath = path.resolve(process.cwd(), 'data', 'session.key');
  try {
    if (fs.existsSync(keyPath)) {
      const stored = fs.readFileSync(keyPath, 'utf8').trim();
      if (stored.length >= 32) {
        cachedSessionSecret = stored;
        return cachedSessionSecret;
      }
    }
    const fresh = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(keyPath, fresh, { mode: 0o600 });
    cachedSessionSecret = fresh;
    return cachedSessionSecret;
  } catch {
    cachedSessionSecret = EPHEMERAL_FALLBACK_SECRET;
    return cachedSessionSecret;
  }
}

export interface TokenPayload {
  userId: string;
  role: string;
  jti?: string;
  tv?: number;
  sid?: string;
  exp: number;
}

export function getSessionTtlMs(role: string): number {
  return role === 'OWNER' ? 1000 * 60 * 60 * 24 : 1000 * 60 * 60 * 24 * 7;
}

export function shouldRefreshSessionToken(payload: TokenPayload): boolean {
  const ttlMs = getSessionTtlMs(payload.role);
  const remaining = payload.exp - Date.now();
  return remaining > 0 && remaining < Math.floor(ttlMs * 0.5);
}

export function parseDeviceSummary(userAgent: string | undefined): string {
  const ua = (userAgent || '').trim();
  if (!ua) return 'Navegador o dispositivo web';

  let browser = 'Navegador web';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Google Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Mozilla Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/curl\//i.test(ua)) browser = 'Cliente HTTP';

  let os = '';
  if (/iPhone/i.test(ua)) os = 'iPhone (iOS)';
  else if (/iPad/i.test(ua)) os = 'iPad (iPadOS)';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Macintosh|Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return os ? `${browser} en ${os}` : browser;
}

const revokedTokenIds = new Map<string, number>();

export function revokeSessionToken(token: string | undefined) {
  if (!token || !token.includes('.')) return;
  const payload = verifySessionToken(token);
  if (payload?.jti) {
    revokedTokenIds.set(payload.jti, payload.exp);
  }
  // Prune expired revocations lazily
  const now = Date.now();
  for (const [id, exp] of revokedTokenIds.entries()) {
    if (exp < now) revokedTokenIds.delete(id);
  }
}

export function isTokenRevoked(jti: string | undefined): boolean {
  if (!jti) return false;
  const exp = revokedTokenIds.get(jti);
  if (!exp) return false;
  if (exp < Date.now()) {
    revokedTokenIds.delete(jti);
    return false;
  }
  return true;
}

// Brute-force / repeated login attempt protection
interface RateLimitBucket {
  failures: number;
  windowStart: number;
  lockedUntil: number;
}

const authRateBuckets = new Map<string, RateLimitBucket>();
const MAX_AUTH_FAILURES = 5;
const AUTH_WINDOW_MS = 15 * 60 * 1000;
const AUTH_LOCKOUT_MS = 15 * 60 * 1000;

export function checkAuthRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const bucket = authRateBuckets.get(key);
  if (!bucket) return { allowed: true, retryAfterSec: 0 };
  if (bucket.lockedUntil > now) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((bucket.lockedUntil - now) / 1000)),
    };
  }
  if (now - bucket.windowStart > AUTH_WINDOW_MS) {
    authRateBuckets.delete(key);
    return { allowed: true, retryAfterSec: 0 };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordAuthFailure(key: string): { locked: boolean; attemptsRemaining: number } {
  const now = Date.now();
  let bucket = authRateBuckets.get(key);
  if (!bucket || now - bucket.windowStart > AUTH_WINDOW_MS) {
    bucket = { failures: 0, windowStart: now, lockedUntil: 0 };
  }
  bucket.failures += 1;
  if (bucket.failures >= MAX_AUTH_FAILURES) {
    bucket.lockedUntil = now + AUTH_LOCKOUT_MS;
  }
  authRateBuckets.set(key, bucket);
  return {
    locked: bucket.lockedUntil > now,
    attemptsRemaining: Math.max(0, MAX_AUTH_FAILURES - bucket.failures),
  };
}

export function clearAuthFailures(key: string) {
  authRateBuckets.delete(key);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function timingSafeStringMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signSessionToken(
  userId: string,
  role: string,
  tokenVersion = 1,
  sessionId?: string
): string {
  const ttlMs = getSessionTtlMs(role);
  const payload: TokenPayload = {
    userId,
    role,
    jti: crypto.randomBytes(12).toString('hex'),
    tv: tokenVersion,
    ...(sessionId ? { sid: sessionId } : {}),
    exp: Date.now() + ttlMs,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string | undefined): TokenPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encodedPayload, signature] = token.split('.');
  if (!encodedPayload || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');

  if (!timingSafeStringMatch(signature, expectedSig)) return null;

  try {
    const decoded = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as TokenPayload;
    if (!decoded.userId || !decoded.role || !decoded.exp || decoded.exp < Date.now()) {
      return null;
    }
    if (isTokenRevoked(decoded.jti)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

// Short-lived 2FA login challenge token (never accepted as a session token)
export type TwoFactorChallengeMethod = 'totp' | 'email' | 'sms';

export interface TwoFactorChallengePayload {
  userId: string;
  method: TwoFactorChallengeMethod;
  purpose: 'login-2fa' | 'owner-2fa';
  exp: number;
}

export function signTwoFactorChallengeToken(
  userId: string,
  method: TwoFactorChallengeMethod = 'totp'
): string {
  const payload: TwoFactorChallengePayload = {
    userId,
    method,
    purpose: 'login-2fa',
    exp: Date.now() + 1000 * 60 * 10, // 10 minutes
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`2fa:${encodedPayload}`)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyTwoFactorChallengeToken(
  token: string | undefined
): TwoFactorChallengePayload | null {
  if (!token || !token.includes('.')) return null;
  const [encodedPayload, signature] = token.split('.');
  if (!encodedPayload || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`2fa:${encodedPayload}`)
    .digest('base64url');

  if (!timingSafeStringMatch(signature, expectedSig)) return null;

  try {
    const decoded = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as TwoFactorChallengePayload;
    if (
      !decoded.userId ||
      (decoded.purpose !== 'login-2fa' && decoded.purpose !== 'owner-2fa') ||
      !decoded.exp ||
      decoded.exp < Date.now()
    ) {
      return null;
    }
    return {
      userId: decoded.userId,
      method: decoded.method || 'totp',
      purpose: decoded.purpose,
      exp: decoded.exp,
    };
  } catch {
    return null;
  }
}

// Numeric 6-digit OTP generation and HMAC hashing (codes are never stored in plaintext)
export function generateNumericOtpCode(digits = 6): string {
  const max = 10 ** digits;
  const num = crypto.randomInt(0, max);
  return String(num).padStart(digits, '0');
}

export function hashOtpCode(code: string, scope: string): string {
  const normalized = code.replace(/\s+/g, '');
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(`otp:${scope}:${normalized}`)
    .digest('hex');
}

export function verifyOtpCode(
  code: string,
  scope: string,
  storedHash: string | null | undefined
): boolean {
  if (!storedHash || !code) return false;
  const candidate = hashOtpCode(code, scope);
  return timingSafeStringMatch(candidate, storedHash);
}

export function sanitizeRecoveryCodeInput(code: string): string {
  return (code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
}

export function validatePasswordStrength(
  password: string,
  minLength = 8
): { valid: boolean; reason?: string } {
  if (!password || password.length < minLength) {
    return {
      valid: false,
      reason: `La contraseña debe tener al menos ${minLength} caracteres.`,
    };
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return {
      valid: false,
      reason: 'La contraseña debe combinar letras y al menos un número.',
    };
  }
  return { valid: true };
}

export interface RecoverySessionPayload {
  userId: string;
  tokenId: string;
  purpose: 'password-reset-session';
  exp: number;
}

export function signRecoverySessionToken(
  userId: string,
  tokenId: string,
  ttlMs = 1000 * 60 * 15
): string {
  const payload: RecoverySessionPayload = {
    userId,
    tokenId,
    purpose: 'password-reset-session',
    exp: Date.now() + ttlMs,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`reset:${encodedPayload}`)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyRecoverySessionToken(
  token: string | undefined
): RecoverySessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encodedPayload, signature] = token.split('.');
  if (!encodedPayload || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`reset:${encodedPayload}`)
    .digest('base64url');

  if (!timingSafeStringMatch(signature, expectedSig)) return null;

  try {
    const decoded = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as RecoverySessionPayload;
    if (
      !decoded.userId ||
      !decoded.tokenId ||
      decoded.purpose !== 'password-reset-session' ||
      !decoded.exp ||
      decoded.exp < Date.now()
    ) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

// RFC 6238 TOTP Two-Factor Authentication (pure Node crypto, zero external dependencies)
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function encodeBase32(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(base32: string): Buffer {
  const clean = base32.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return encodeBase32(crypto.randomBytes(20));
}

export function buildTotpOtpAuthUrl(email: string, secret: string): string {
  const issuer = encodeURIComponent('Sound Lab Beats');
  const label = encodeURIComponent(`Sound Lab Beats:${email}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

function computeTotpAtCounter(secretBytes: Buffer, counter: number): string {
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', secretBytes).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1000000).padStart(6, '0');
}

export function verifyTotpCode(secret: string | null | undefined, code: string): boolean {
  if (!secret) return false;
  const normalized = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) return false;
  const secretBytes = decodeBase32(secret);
  if (secretBytes.length === 0) return false;

  const currentStep = Math.floor(Date.now() / 1000 / 30);
  // Allow +/- 1 time step (30s) clock drift
  for (let delta = -1; delta <= 1; delta++) {
    const expected = computeTotpAtCounter(secretBytes, currentStep + delta);
    if (timingSafeStringMatch(normalized, expected)) {
      return true;
    }
  }
  return false;
}

export function generateRecoveryCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const partA = crypto.randomBytes(2).toString('hex').toUpperCase();
    const partB = crypto.randomBytes(2).toString('hex').toUpperCase();
    codes.push(`${partA}-${partB}`);
  }
  return codes;
}

export type EmailActionPurpose = 'verify-email' | 'reset-password' | 'unsubscribe-news';

export interface EmailActionTokenPayload {
  userId: string;
  email: string;
  purpose: EmailActionPurpose;
  exp: number;
}

export function signEmailActionToken(
  userId: string,
  email: string,
  purpose: EmailActionPurpose,
  ttlMs = 1000 * 60 * 60 * 24
): string {
  const payload: EmailActionTokenPayload = {
    userId,
    email: email.toLowerCase(),
    purpose,
    exp: Date.now() + ttlMs,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyEmailActionToken(
  token: string | undefined,
  expectedPurpose: EmailActionPurpose
): EmailActionTokenPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encodedPayload, signature] = token.split('.');
  if (!encodedPayload || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');

  if (!timingSafeStringMatch(signature, expectedSig)) return null;

  try {
    const decoded = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as EmailActionTokenPayload;
    if (
      !decoded.userId ||
      !decoded.email ||
      decoded.purpose !== expectedPurpose ||
      !decoded.exp ||
      decoded.exp < Date.now()
    ) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function sanitizeHttpUrl(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizeImageInput(input: string | undefined): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/src/assets/images/')) {
    return trimmed;
  }
  if (/^\/api\/feed\/media\/slb_(cover|image)_[a-zA-Z0-9._-]+\.(png|jpg|jpeg|webp)$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function sanitizeAudioDataUrl(input: string | undefined): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (
    /^\/api\/feed\/media\/slb_audio_[a-zA-Z0-9._-]+\.(mp3|wav|ogg|m4a|aac|webm)$/i.test(
      trimmed
    )
  ) {
    return trimmed;
  }
  if (
    /^data:audio\/(mpeg|mp3|wav|x-wav|ogg|mp4|x-m4a|m4a|webm|aac|flac);base64,[A-Za-z0-9+/=]+$/i.test(
      trimmed
    )
  ) {
    if (trimmed.length <= 16 * 1024 * 1024) {
      return trimmed;
    }
  }
  return null;
}

export function safePathInside(baseDir: string, fileName: string): string | null {
  const cleanName = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!cleanName) return null;
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, cleanName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}
