import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import Stripe from 'stripe';
import type {
  DatabaseBackupInfo,
  IntegrationLogEntry,
  IntegrationServiceId,
  IntegrationSettings,
  MaskedIntegrationSettings,
  PayPalIntegrationConfig,
  SmsIntegrationConfig,
  SmtpIntegrationConfig,
  StripeIntegrationConfig,
  WompiIntegrationConfig,
} from '../src/types.ts';
import type { ServerDatabase } from './store.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
const SECRETS_FILE = path.resolve(DATA_DIR, 'secrets.key');

function ensureDirectories() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
}

// AES-256-GCM Master Key
let masterKeyBuffer: Buffer | null = null;

function getMasterKey(): Buffer {
  if (masterKeyBuffer) return masterKeyBuffer;
  ensureDirectories();

  try {
    if (fs.existsSync(SECRETS_FILE)) {
      const rawHex = fs.readFileSync(SECRETS_FILE, 'utf8').trim();
      if (/^[0-9a-fA-F]{64}$/.test(rawHex)) {
        masterKeyBuffer = Buffer.from(rawHex, 'hex');
        return masterKeyBuffer;
      }
    }
  } catch (err) {
    console.warn('[Integrations] No se pudo leer secrets.key, regenerando...', err);
  }

  // Generate a fresh 256-bit key
  const fresh = crypto.randomBytes(32);
  try {
    fs.writeFileSync(SECRETS_FILE, fresh.toString('hex'), { mode: 0o600 });
  } catch (e) {
    console.warn('[Integrations] Guardando secrets.key:', e);
  }
  masterKeyBuffer = fresh;
  return masterKeyBuffer;
}

export function encryptSecret(plainText: string): string {
  const text = String(plainText || '').trim();
  if (!text) return '';
  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(cipherString: string | undefined): string | null {
  if (!cipherString) return null;
  const raw = String(cipherString).trim();
  if (!raw) return null;

  if (!raw.startsWith('enc:v1:')) {
    // Legacy / plain secret fallback
    return raw;
  }

  const parts = raw.split(':');
  if (parts.length !== 5) return null;
  const [, , ivHex, tagHex, dataHex] = parts;

  try {
    const key = getMasterKey();
    const iv = Buffer.from(ivHex, 'hex');
    const tag = Buffer.from(tagHex, 'hex');
    const data = Buffer.from(dataHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString('utf8');
  } catch (err) {
    console.error('[Integrations] Fallo al desencriptar credencial:', err);
    return null;
  }
}

export function createDefaultIntegrations(): IntegrationSettings {
  return {
    email: {
      active: false,
      host: '',
      port: 587,
      secure: false,
      user: '',
      passEncrypted: '',
      fromEmail: '',
      fromName: 'Sound Lab Beats',
    },
    sms: {
      active: false,
      provider: 'twilio',
      accountSid: '',
      authTokenEncrypted: '',
      fromNumber: '',
    },
    wompi: {
      active: false,
      mode: 'test',
      publicKey: '',
      privateKeyEncrypted: '',
      integritySecretEncrypted: '',
      eventsSecretEncrypted: '',
    },
    stripe: {
      active: false,
      mode: 'test',
      publishableKey: '',
      secretKeyEncrypted: '',
      webhookSecretEncrypted: '',
    },
    paypal: {
      active: false,
      mode: 'sandbox',
      clientId: '',
      clientSecretEncrypted: '',
      webhookId: '',
    },
    updatedAt: new Date().toISOString(),
  };
}

// Effective configurations with .env fallbacks
export function getEffectiveSmtpConfig(db: ServerDatabase): {
  active: boolean;
  isConfigured: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromEmail: string;
  fromName: string;
  source: 'database' | 'environment' | 'unconfigured';
} {
  const dbCfg = db.integrations?.email;
  const dbPass = decryptSecret(dbCfg?.passEncrypted) || '';
  const dbConfigured = Boolean(
    dbCfg?.host && dbCfg?.user && dbPass && dbCfg?.fromEmail
  );

  if (dbCfg && dbConfigured) {
    return {
      active: Boolean(dbCfg.active && dbCfg.lastTestStatus === 'success'),
      isConfigured: true,
      host: dbCfg.host.trim(),
      port: Number(dbCfg.port) || 587,
      secure: Boolean(dbCfg.secure || dbCfg.port === 465),
      user: dbCfg.user.trim(),
      pass: dbPass,
      fromEmail: dbCfg.fromEmail.trim(),
      fromName: dbCfg.fromName?.trim() || 'Sound Lab Beats',
      source: 'database',
    };
  }

  // Fallback to environment variables
  const envHost = (process.env.SMTP_HOST || '').trim();
  const envPort = Number(process.env.SMTP_PORT || '587') || 587;
  const envSecure = process.env.SMTP_SECURE === 'true' || envPort === 465;
  const envUser = (process.env.SMTP_USER || '').trim();
  const envPass = (process.env.SMTP_PASS || '').trim();
  const envFrom = (process.env.SMTP_FROM || envUser || '').trim();
  const envConfigured = Boolean(envHost && envUser && envPass && envFrom);

  if (envConfigured) {
    return {
      active: Boolean(dbCfg?.active && dbCfg?.lastTestStatus === 'success'),
      isConfigured: true,
      host: envHost,
      port: envPort,
      secure: envSecure,
      user: envUser,
      pass: envPass,
      fromEmail: envFrom,
      fromName: 'Sound Lab Beats',
      source: 'environment',
    };
  }

  return {
    active: false,
    isConfigured: false,
    host: dbCfg?.host || '',
    port: dbCfg?.port || 587,
    secure: Boolean(dbCfg?.secure),
    user: dbCfg?.user || '',
    pass: '',
    fromEmail: dbCfg?.fromEmail || '',
    fromName: dbCfg?.fromName || 'Sound Lab Beats',
    source: 'unconfigured',
  };
}

export function getEffectiveSmsConfig(db: ServerDatabase): {
  active: boolean;
  isConfigured: boolean;
  provider: 'twilio';
  accountSid: string;
  authToken: string;
  fromNumber: string;
  source: 'database' | 'environment' | 'unconfigured';
} {
  const dbCfg = db.integrations?.sms;
  const dbToken = decryptSecret(dbCfg?.authTokenEncrypted) || '';
  const dbConfigured = Boolean(dbCfg?.accountSid && dbToken && dbCfg?.fromNumber);

  if (dbCfg && dbConfigured) {
    return {
      active: Boolean(dbCfg.active && dbCfg.lastTestStatus === 'success'),
      isConfigured: true,
      provider: 'twilio',
      accountSid: dbCfg.accountSid.trim(),
      authToken: dbToken,
      fromNumber: dbCfg.fromNumber.trim(),
      source: 'database',
    };
  }

  const envSid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const envToken = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const envFrom = (process.env.TWILIO_FROM_NUMBER || '').trim();
  const envConfigured = Boolean(envSid && envToken && envFrom);

  if (envConfigured) {
    return {
      active: Boolean(dbCfg?.active && dbCfg?.lastTestStatus === 'success'),
      isConfigured: true,
      provider: 'twilio',
      accountSid: envSid,
      authToken: envToken,
      fromNumber: envFrom,
      source: 'environment',
    };
  }

  return {
    active: false,
    isConfigured: false,
    provider: 'twilio',
    accountSid: dbCfg?.accountSid || '',
    authToken: '',
    fromNumber: dbCfg?.fromNumber || '',
    source: 'unconfigured',
  };
}

export function getEffectiveWompiConfig(db: ServerDatabase): {
  active: boolean;
  isConfigured: boolean;
  mode: 'test' | 'live';
  publicKey: string;
  privateKey: string;
  integritySecret: string;
  eventsSecret: string;
  source: 'database' | 'environment' | 'unconfigured';
} {
  const dbCfg = db.integrations?.wompi;
  const dbPriv = decryptSecret(dbCfg?.privateKeyEncrypted) || '';
  const dbInteg = decryptSecret(dbCfg?.integritySecretEncrypted) || '';
  const dbEvents = decryptSecret(dbCfg?.eventsSecretEncrypted) || '';

  const dbConfigured = Boolean(dbCfg?.publicKey && dbInteg);

  if (dbCfg && dbConfigured) {
    return {
      active: Boolean(dbCfg.active && dbCfg.lastTestStatus === 'success'),
      isConfigured: true,
      mode: dbCfg.mode || (process.env.PAYMENT_MODE === 'live' ? 'live' : 'test'),
      publicKey: dbCfg.publicKey.trim(),
      privateKey: dbPriv.trim(),
      integritySecret: dbInteg.trim(),
      eventsSecret: dbEvents.trim(),
      source: 'database',
    };
  }

  const envPub = (process.env.WOMPI_PUBLIC_KEY || '').trim();
  const envPriv = (process.env.WOMPI_PRIVATE_KEY || '').trim();
  const envInteg = (process.env.WOMPI_INTEGRITY_SECRET || '').trim();
  const envEvents = (process.env.WOMPI_EVENTS_SECRET || '').trim();
  const envConfigured = Boolean(envPub && envInteg);

  if (envConfigured) {
    return {
      active: Boolean(dbCfg?.active && dbCfg?.lastTestStatus === 'success'),
      isConfigured: true,
      mode: process.env.PAYMENT_MODE === 'live' ? 'live' : 'test',
      publicKey: envPub,
      privateKey: envPriv,
      integritySecret: envInteg,
      eventsSecret: envEvents,
      source: 'environment',
    };
  }

  return {
    active: false,
    isConfigured: false,
    mode: dbCfg?.mode || 'test',
    publicKey: dbCfg?.publicKey || '',
    privateKey: '',
    integritySecret: '',
    eventsSecret: '',
    source: 'unconfigured',
  };
}

export function getEffectiveStripeConfig(db: ServerDatabase): {
  active: boolean;
  isConfigured: boolean;
  mode: 'test' | 'live';
  publishableKey: string;
  secretKey: string;
  webhookSecret: string;
  source: 'database' | 'environment' | 'unconfigured';
} {
  const dbCfg = db.integrations?.stripe;
  const dbSecret = decryptSecret(dbCfg?.secretKeyEncrypted) || '';
  const dbWebhook = decryptSecret(dbCfg?.webhookSecretEncrypted) || '';
  const dbConfigured = Boolean(dbSecret);

  if (dbCfg && dbConfigured) {
    return {
      active: Boolean(dbCfg.active && dbCfg.lastTestStatus === 'success'),
      isConfigured: true,
      mode: dbCfg.mode || (process.env.PAYMENT_MODE === 'live' ? 'live' : 'test'),
      publishableKey: (dbCfg.publishableKey || '').trim(),
      secretKey: dbSecret.trim(),
      webhookSecret: dbWebhook.trim(),
      source: 'database',
    };
  }

  const envSecret = (process.env.STRIPE_SECRET_KEY || '').trim();
  const envPub = (process.env.STRIPE_PUBLISHABLE_KEY || '').trim();
  const envWebhook = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  const envConfigured = Boolean(envSecret);

  if (envConfigured) {
    return {
      active: Boolean(dbCfg?.active && dbCfg?.lastTestStatus === 'success'),
      isConfigured: true,
      mode: process.env.PAYMENT_MODE === 'live' ? 'live' : 'test',
      publishableKey: envPub,
      secretKey: envSecret,
      webhookSecret: envWebhook,
      source: 'environment',
    };
  }

  return {
    active: false,
    isConfigured: false,
    mode: dbCfg?.mode || 'test',
    publishableKey: dbCfg?.publishableKey || '',
    secretKey: '',
    webhookSecret: '',
    source: 'unconfigured',
  };
}

export function getEffectivePayPalConfig(db: ServerDatabase): {
  active: boolean;
  isConfigured: boolean;
  mode: 'sandbox' | 'live';
  clientId: string;
  clientSecret: string;
  webhookId: string;
  source: 'database' | 'environment' | 'unconfigured';
} {
  const dbCfg = db.integrations?.paypal;
  const dbSecret = decryptSecret(dbCfg?.clientSecretEncrypted) || '';
  const dbConfigured = Boolean(dbCfg?.clientId && dbSecret);

  if (dbCfg && dbConfigured) {
    return {
      active: Boolean(dbCfg.active && dbCfg.lastTestStatus === 'success'),
      isConfigured: true,
      mode: dbCfg.mode || (process.env.PAYMENT_MODE === 'live' ? 'live' : 'sandbox'),
      clientId: dbCfg.clientId.trim(),
      clientSecret: dbSecret.trim(),
      webhookId: (dbCfg.webhookId || '').trim(),
      source: 'database',
    };
  }

  const envId = (process.env.PAYPAL_CLIENT_ID || '').trim();
  const envSecret = (process.env.PAYPAL_CLIENT_SECRET || '').trim();
  const envWebhook = (process.env.PAYPAL_WEBHOOK_ID || '').trim();
  const envConfigured = Boolean(envId && envSecret);

  if (envConfigured) {
    return {
      active: Boolean(dbCfg?.active && dbCfg?.lastTestStatus === 'success'),
      isConfigured: true,
      mode: process.env.PAYMENT_MODE === 'live' ? 'live' : 'sandbox',
      clientId: envId,
      clientSecret: envSecret,
      webhookId: envWebhook,
      source: 'environment',
    };
  }

  return {
    active: false,
    isConfigured: false,
    mode: dbCfg?.mode || 'sandbox',
    clientId: dbCfg?.clientId || '',
    clientSecret: '',
    webhookId: dbCfg?.webhookId || '',
    source: 'unconfigured',
  };
}

// Masked projection for frontend (never leaks credentials)
export function getMaskedIntegrations(db: ServerDatabase): MaskedIntegrationSettings {
  const emailEff = getEffectiveSmtpConfig(db);
  const smsEff = getEffectiveSmsConfig(db);
  const wompiEff = getEffectiveWompiConfig(db);
  const stripeEff = getEffectiveStripeConfig(db);
  const paypalEff = getEffectivePayPalConfig(db);

  const emailRaw = db.integrations?.email;
  const smsRaw = db.integrations?.sms;
  const wompiRaw = db.integrations?.wompi;
  const stripeRaw = db.integrations?.stripe;
  const paypalRaw = db.integrations?.paypal;

  return {
    email: {
      active: emailEff.active,
      host: emailEff.host,
      port: emailEff.port,
      secure: emailEff.secure,
      user: emailEff.user,
      hasPassword: Boolean(emailEff.pass),
      fromEmail: emailEff.fromEmail,
      fromName: emailEff.fromName,
      lastTestedAt: emailRaw?.lastTestedAt,
      lastTestStatus: emailRaw?.lastTestStatus,
      lastTestMessage: emailRaw?.lastTestMessage,
      isConfigured: emailEff.isConfigured,
      source: emailEff.source,
    },
    sms: {
      active: smsEff.active,
      provider: 'twilio',
      accountSid: smsEff.accountSid,
      hasAuthToken: Boolean(smsEff.authToken),
      fromNumber: smsEff.fromNumber,
      lastTestedAt: smsRaw?.lastTestedAt,
      lastTestStatus: smsRaw?.lastTestStatus,
      lastTestMessage: smsRaw?.lastTestMessage,
      isConfigured: smsEff.isConfigured,
      source: smsEff.source,
    },
    wompi: {
      active: wompiEff.active,
      mode: wompiEff.mode,
      publicKey: wompiEff.publicKey,
      hasPrivateKey: Boolean(wompiEff.privateKey),
      hasIntegritySecret: Boolean(wompiEff.integritySecret),
      hasEventsSecret: Boolean(wompiEff.eventsSecret),
      lastTestedAt: wompiRaw?.lastTestedAt,
      lastTestStatus: wompiRaw?.lastTestStatus,
      lastTestMessage: wompiRaw?.lastTestMessage,
      isConfigured: wompiEff.isConfigured,
      source: wompiEff.source,
    },
    stripe: {
      active: stripeEff.active,
      mode: stripeEff.mode,
      publishableKey: stripeEff.publishableKey,
      hasSecretKey: Boolean(stripeEff.secretKey),
      hasWebhookSecret: Boolean(stripeEff.webhookSecret),
      lastTestedAt: stripeRaw?.lastTestedAt,
      lastTestStatus: stripeRaw?.lastTestStatus,
      lastTestMessage: stripeRaw?.lastTestMessage,
      isConfigured: stripeEff.isConfigured,
      source: stripeEff.source,
    },
    paypal: {
      active: paypalEff.active,
      mode: paypalEff.mode,
      clientId: paypalEff.clientId,
      hasClientSecret: Boolean(paypalEff.clientSecret),
      webhookId: paypalEff.webhookId,
      lastTestedAt: paypalRaw?.lastTestedAt,
      lastTestStatus: paypalRaw?.lastTestStatus,
      lastTestMessage: paypalRaw?.lastTestMessage,
      isConfigured: paypalEff.isConfigured,
      source: paypalEff.source,
    },
    updatedAt: db.integrations?.updatedAt || new Date().toISOString(),
  };
}

// REAL CONNECTION TESTERS
export async function testEmailConnection(config: {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromEmail?: string;
}): Promise<{ ok: boolean; message: string; details?: Record<string, unknown> }> {
  const { host, port, secure, user, pass } = config;
  if (!host || !user || !pass) {
    return {
      ok: false,
      message: 'Faltan parámetros obligatorios: Servidor Host, Usuario y Contraseña.',
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: secure || port === 465,
      auth: { user, pass },
      connectionTimeout: 10000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
      tls: {
        rejectUnauthorized: false,
      },
    });

    await transporter.verify();
    return {
      ok: true,
      message: `Conexión SMTP exitosa con el servidor ${host}:${port} para la cuenta ${user}.`,
      details: { host, port, secure, user },
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      message: `Error al conectar con servidor SMTP (${host}:${port}): ${msg}`,
    };
  }
}

export async function testSmsConnection(config: {
  accountSid: string;
  authToken: string;
  fromNumber?: string;
}): Promise<{ ok: boolean; message: string; details?: Record<string, unknown> }> {
  const { accountSid, authToken, fromNumber } = config;
  if (!accountSid || !authToken) {
    return {
      ok: false,
      message: 'Faltan el Account SID o el Auth Token de Twilio.',
    };
  }

  try {
    const authHeader = `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`;
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}.json`, {
      method: 'GET',
      headers: {
        Authorization: authHeader,
      },
    });

    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;

    if (!res.ok) {
      const errMsg = (body?.message as string) || `HTTP ${res.status}`;
      return {
        ok: false,
        message: `Fallo de autenticación en Twilio: ${errMsg}`,
      };
    }

    const friendlyName = (body?.friendly_name as string) || accountSid;
    const status = (body?.status as string) || 'active';

    return {
      ok: true,
      message: `Conexión exitosa con Twilio. Cuenta: "${friendlyName}" (Estado: ${status}).`,
      details: {
        accountSid,
        friendlyName,
        status,
        fromNumber: fromNumber || 'No especificado',
      },
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      message: `No se pudo conectar a la API de Twilio: ${msg}`,
    };
  }
}

export async function testWompiConnection(config: {
  mode: 'test' | 'live';
  publicKey: string;
  privateKey?: string;
}): Promise<{ ok: boolean; message: string; details?: Record<string, unknown> }> {
  const { mode, publicKey } = config;
  if (!publicKey) {
    return {
      ok: false,
      message: 'Ingresa la llave pública de Wompi (pub_test_... o pub_prod_...).',
    };
  }

  const baseUrl =
    mode === 'live' ? 'https://production.wompi.co/v1' : 'https://sandbox.wompi.co/v1';

  try {
    const res = await fetch(`${baseUrl}/merchants/${publicKey}`);
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;

    if (!res.ok) {
      const errorMsg =
        (data?.error as { reason?: string })?.reason ||
        (data?.message as string) ||
        `Código de estado HTTP ${res.status}`;
      return {
        ok: false,
        message: `Error al validar Llave Pública Wompi en modo ${mode.toUpperCase()}: ${errorMsg}`,
      };
    }

    const merchantData = data?.data as Record<string, unknown> | undefined;
    const merchantName = (merchantData?.name as string) || 'Comercio Wompi';
    const legalName = (merchantData?.legal_name as string) || merchantName;
    const acceptedCurrencies = (merchantData?.accepted_currencies as string[]) || ['COP'];

    return {
      ok: true,
      message: `Conexión exitosa con Wompi (${mode.toUpperCase()}). Comercio: "${legalName}". Monedas: ${acceptedCurrencies.join(', ')}.`,
      details: {
        mode,
        merchantName,
        legalName,
        acceptedCurrencies,
      },
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      message: `No se pudo conectar a Wompi: ${msg}`,
    };
  }
}

export async function testStripeConnection(config: {
  secretKey: string;
}): Promise<{ ok: boolean; message: string; details?: Record<string, unknown> }> {
  const { secretKey } = config;
  if (!secretKey) {
    return {
      ok: false,
      message: 'Ingresa la clave secreta de Stripe (sk_test_... o sk_live_...).',
    };
  }

  try {
    const stripe = new Stripe(secretKey, {
      apiVersion: '2025-02-24.acacia' as any,
      timeout: 10000,
    });

    const balance = await stripe.balance.retrieve();
    const isLive = secretKey.startsWith('sk_live_');
    const availableCurrencies = balance.available.map((b) => b.currency.toUpperCase());

    return {
      ok: true,
      message: `Conexión exitosa con Stripe (${isLive ? 'PRODUCCIÓN' : 'TEST/SANDBOX'}). Monedas de balance: ${availableCurrencies.join(', ') || 'COP, USD'}.`,
      details: {
        livemode: balance.livemode,
        currencies: availableCurrencies,
      },
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      message: `Error al verificar Stripe con la clave secreta provista: ${msg}`,
    };
  }
}

export async function testPayPalConnection(config: {
  mode: 'sandbox' | 'live';
  clientId: string;
  clientSecret: string;
}): Promise<{ ok: boolean; message: string; details?: Record<string, unknown> }> {
  const { mode, clientId, clientSecret } = config;
  if (!clientId || !clientSecret) {
    return {
      ok: false,
      message: 'Faltan el Client ID o el Client Secret de PayPal.',
    };
  }

  const endpoint =
    mode === 'live'
      ? 'https://api-m.paypal.com/v1/oauth2/token'
      : 'https://api-m.sandbox.paypal.com/v1/oauth2/token';

  try {
    const authHeader = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });

    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;

    if (!res.ok) {
      const errDesc =
        (body?.error_description as string) || (body?.error as string) || `HTTP ${res.status}`;
      return {
        ok: false,
        message: `Fallo de autenticación PayPal (${mode.toUpperCase()}): ${errDesc}`,
      };
    }

    const appName = (body?.app_id as string) || 'PayPal Application';
    const scope = (body?.scope as string) || '';

    return {
      ok: true,
      message: `Conexión exitosa con PayPal en modo ${mode.toUpperCase()}. App ID: ${appName}.`,
      details: {
        mode,
        appId: appName,
        scopes: scope.split(' ').slice(0, 5),
      },
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      message: `No se pudo conectar a los servidores de PayPal: ${msg}`,
    };
  }
}

// BACKUP & AUDIT HELPERS
export function appendIntegrationLog(
  db: ServerDatabase,
  entry: Omit<IntegrationLogEntry, 'id' | 'createdAt'>
): IntegrationLogEntry {
  if (!db.integrationLogs) {
    db.integrationLogs = [];
  }

  const item: IntegrationLogEntry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    ...entry,
  };

  db.integrationLogs.unshift(item);
  if (db.integrationLogs.length > 500) {
    db.integrationLogs.length = 500;
  }
  return item;
}

export function listDatabaseBackups(): DatabaseBackupInfo[] {
  ensureDirectories();
  try {
    const files = fs.readdirSync(BACKUPS_DIR);
    const result: DatabaseBackupInfo[] = [];

    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      const fullPath = path.join(BACKUPS_DIR, file);
      try {
        const stat = fs.statSync(fullPath);
        const content = fs.readFileSync(fullPath, 'utf8');
        const parsed = JSON.parse(content);
        const sha256 = crypto.createHash('sha256').update(content, 'utf8').digest('hex');
        const hasOwner =
          Array.isArray(parsed?.users) &&
          parsed.users.some((u: { role?: string; id?: string }) => u?.role === 'OWNER' || u?.id === 'usr-owner');

        result.push({
          fileName: file,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString(),
          userCount: Array.isArray(parsed?.users) ? parsed.users.length : 0,
          vendorCount: Array.isArray(parsed?.vendors) ? parsed.vendors.length : 0,
          productCount: Array.isArray(parsed?.products) ? parsed.products.length : 0,
          orderCount: Array.isArray(parsed?.orders) ? parsed.orders.length : 0,
          feedPostCount: Array.isArray(parsed?.feedPosts) ? parsed.feedPosts.length : 0,
          isAutomatic:
            file.includes('auto') ||
            file.includes('corrupt') ||
            file.includes('startup') ||
            file.includes('pre-restore'),
          sha256,
          verified: hasOwner && Array.isArray(parsed?.vendors) && Boolean(parsed?.settings),
        });
      } catch {
        // Skip unparseable backups
      }
    }

    result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return result;
  } catch (err) {
    console.warn('[Integrations] Error listando copias de seguridad:', err);
    return [];
  }
}

export function createDatabaseBackup(
  db: ServerDatabase,
  reason = 'manual'
): DatabaseBackupInfo {
  ensureDirectories();
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeReason = reason.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'manual';
  const filename = `soundlab-store-${safeReason}-${timestamp}.json`;
  const fullPath = path.join(BACKUPS_DIR, filename);
  const tmpPath = `${fullPath}.tmp`;

  const serialized = JSON.stringify(db, null, 2);
  fs.writeFileSync(tmpPath, serialized, 'utf8');
  // Verify written backup parses cleanly before committing
  const verifyRaw = fs.readFileSync(tmpPath, 'utf8');
  const verifiedParsed = JSON.parse(verifyRaw) as Partial<ServerDatabase>;
  if (!Array.isArray(verifiedParsed.users) || verifiedParsed.users.length === 0) {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw new Error('La copia de seguridad no superó la verificación de integridad de usuarios.');
  }
  fs.renameSync(tmpPath, fullPath);

  const stat = fs.statSync(fullPath);
  const sha256 = crypto.createHash('sha256').update(verifyRaw, 'utf8').digest('hex');

  appendIntegrationLog(db, {
    service: 'database',
    action: 'backup_created',
    status: 'success',
    message: `Copia de seguridad verificada (${safeReason}) creada con éxito (${filename}).`,
    details: {
      filename,
      sizeBytes: stat.size,
      sha256,
      users: db.users.length,
      vendors: db.vendors.length,
      feedPosts: (db.feedPosts || []).length,
    },
  });

  return {
    fileName: filename,
    sizeBytes: stat.size,
    createdAt: stat.mtime.toISOString(),
    userCount: db.users.length,
    vendorCount: db.vendors.length,
    productCount: db.products.length,
    orderCount: db.orders.length,
    feedPostCount: (db.feedPosts || []).length,
    isAutomatic:
      safeReason.startsWith('auto') ||
      safeReason.startsWith('startup') ||
      safeReason.startsWith('pre-'),
    sha256,
    verified: true,
  };
}
