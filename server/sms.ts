import { getDb } from './store.ts';
import type { ServerDatabase } from './store.ts';
import { getEffectiveSmsConfig } from './integrations.ts';

export interface SmsStatus {
  configured: boolean;
  provider: 'twilio';
  fromNumberMasked: string;
}

export interface NormalizedPhoneResult {
  ok: boolean;
  e164?: string;
  countryCode?: string;
  nationalNumber?: string;
  error?: string;
}

export function getSmsStatus(db?: ServerDatabase): SmsStatus {
  const eff = getEffectiveSmsConfig(db || getDb());
  const from = eff.fromNumber;
  const masked =
    from.length > 4 ? `${from.slice(0, 3)}***${from.slice(-4)}` : from ? '***' : '';
  return {
    configured: eff.isConfigured && eff.active,
    provider: 'twilio',
    fromNumberMasked: masked,
  };
}

export function normalizePhoneNumber(
  rawCountryCode: string | undefined,
  rawPhone: string | undefined
): NormalizedPhoneResult {
  const cleanPhoneInput = String(rawPhone || '').trim();
  if (!cleanPhoneInput) {
    return { ok: false, error: 'Ingresa un número de teléfono válido.' };
  }

  // If input already starts with '+', parse full international number directly
  if (cleanPhoneInput.startsWith('+')) {
    const compact = `+${cleanPhoneInput.slice(1).replace(/\D/g, '')}`;
    if (!/^\+[1-9]\d{6,14}$/.test(compact)) {
      return {
        ok: false,
        error: 'El número telefónico internacional debe tener entre 7 y 15 dígitos válidos.',
      };
    }
    const dialMatch = compact.match(/^(\+\d{1,3})(\d+)$/);
    return {
      ok: true,
      e164: compact,
      countryCode: rawCountryCode?.trim() || dialMatch?.[1] || '+',
      nationalNumber: dialMatch?.[2] || compact.slice(1),
    };
  }

  const cleanCode = String(rawCountryCode || '+57').trim();
  const codeDigits = cleanCode.replace(/\D/g, '');
  const phoneDigits = cleanPhoneInput.replace(/\D/g, '').replace(/^0+/, '');

  if (!codeDigits || codeDigits.length > 4) {
    return { ok: false, error: 'Selecciona un indicativo telefónico de país válido.' };
  }
  if (phoneDigits.length < 6 || phoneDigits.length > 14) {
    return {
      ok: false,
      error: 'El número de teléfono debe contener entre 6 y 14 dígitos sin espacios.',
    };
  }

  const e164 = `+${codeDigits}${phoneDigits}`;
  if (!/^\+[1-9]\d{6,14}$/.test(e164)) {
    return { ok: false, error: 'Formato de número telefónico inválido.' };
  }

  return {
    ok: true,
    e164,
    countryCode: `+${codeDigits}`,
    nationalNumber: phoneDigits,
  };
}

export function maskPhoneNumber(e164: string | undefined): string {
  if (!e164) return '';
  if (e164.length <= 6) return '***';
  return `${e164.slice(0, 4)}••••${e164.slice(-3)}`;
}

export function maskEmailAddress(email: string | undefined): string {
  if (!email || !email.includes('@')) return '';
  const [local, domain] = email.split('@');
  const head = local.slice(0, Math.min(2, local.length));
  return `${head}***@${domain}`;
}

export async function dispatchPlatformSms(
  params: {
    toE164: string;
    body: string;
  },
  db?: ServerDatabase
): Promise<{
  ok: boolean;
  status: 'enviado' | 'fallido' | 'no_configurado';
  sid?: string;
  error?: string;
}> {
  const eff = getEffectiveSmsConfig(db || getDb());
  if (!eff.isConfigured || !eff.active) {
    return {
      ok: false,
      status: 'no_configurado',
      error: !eff.isConfigured
        ? 'El servicio real de SMS (Twilio) no está configurado en el panel del propietario ni en variables de entorno.'
        : 'El servicio de SMS (Twilio) está desactivado en la configuración.',
    };
  }

  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
    eff.accountSid
  )}/Messages.json`;
  const auth = Buffer.from(`${eff.accountSid}:${eff.authToken}`).toString('base64');
  const form = new URLSearchParams({
    To: params.toE164,
    From: eff.fromNumber,
    Body: params.body,
  });

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });
    const json = (await res.json()) as { sid?: string; message?: string; code?: number };
    if (!res.ok || !json.sid) {
      return {
        ok: false,
        status: 'fallido',
        error: json.message || `Error del proveedor SMS (${res.status}).`,
      };
    }
    return {
      ok: true,
      status: 'enviado',
      sid: json.sid,
    };
  } catch (err) {
    return {
      ok: false,
      status: 'fallido',
      error: err instanceof Error ? err.message : 'Error de red enviando SMS.',
    };
  }
}
