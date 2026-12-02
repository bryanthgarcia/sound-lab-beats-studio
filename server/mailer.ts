import nodemailer from 'nodemailer';
import type { EmailLogEntry } from '../src/types.ts';
import { getDb, saveDb } from './store.ts';
import type { ServerDatabase, StoredUser } from './store.ts';
import { signEmailActionToken } from './security.ts';
import { getEffectiveSmtpConfig } from './integrations.ts';

export interface SmtpStatus {
  configured: boolean;
  host: string;
  port: number;
  secure: boolean;
  from: string;
  userConfigured: boolean;
}

export function getAppBaseUrl(): string {
  const raw = (process.env.APP_URL || '').trim();
  if (raw && /^https?:\/\//i.test(raw)) {
    return raw.replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

export function getSmtpStatus(db?: ServerDatabase): SmtpStatus {
  const currentDb = db || getDb();
  const eff = getEffectiveSmtpConfig(currentDb);
  return {
    configured: eff.isConfigured && eff.active,
    host: eff.host,
    port: eff.port,
    secure: eff.secure,
    from: eff.fromEmail || eff.user,
    userConfigured: Boolean(eff.user && eff.pass),
  };
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderBrandedHtml(params: {
  title: string;
  greeting: string;
  paragraphs: string[];
  highlightBox?: { label: string; value: string }[];
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
  unsubscribeUrl?: string;
}): string {
  const highlightRows = (params.highlightBox || [])
    .map(
      (row) => `
        <tr>
          <td style="padding:8px 12px;border-bottom:1px solid #242436;color:#94A3B8;font-size:13px;">${escapeHtml(
            row.label
          )}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #242436;color:#F8FAFC;font-size:13px;font-weight:600;text-align:right;font-family:monospace;">${escapeHtml(
            row.value
          )}</td>
        </tr>
      `
    )
    .join('');

  const bodyParagraphs = params.paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 14px;color:#CBD5E1;font-size:14px;line-height:1.6;">${escapeHtml(
          p
        )}</p>`
    )
    .join('');

  const ctaBlock =
    params.ctaLabel && params.ctaUrl
      ? `<div style="margin:24px 0;">
           <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;background:#7C3AED;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;padding:12px 24px;border-radius:8px;">
             ${escapeHtml(params.ctaLabel)}
           </a>
         </div>`
      : '';

  const unsubscribeBlock = params.unsubscribeUrl
    ? `<p style="margin:12px 0 0;font-size:11px;color:#64748B;">
         ¿No deseas recibir novedades comerciales? <a href="${escapeHtml(
           params.unsubscribeUrl
         )}" style="color:#A78BFA;">Anular suscripción a novedades</a>.
       </p>`
    : '';

  return `<!doctype html>
<html lang="es">
  <body style="margin:0;padding:24px;background:#09090D;font-family:Arial,Helvetica,sans-serif;color:#F8FAFC;">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#111118;border:1px solid #232333;border-radius:14px;overflow:hidden;">
      <tr>
        <td style="padding:24px 28px;background:linear-gradient(135deg,#17122B,#0F172A);border-bottom:1px solid #232333;">
          <p style="margin:0;font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#60A5FA;font-weight:700;">Sound Lab Beats</p>
          <h1 style="margin:8px 0 0;font-size:20px;color:#FFFFFF;">${escapeHtml(params.title)}</h1>
        </td>
      </tr>
      <tr>
        <td style="padding:28px;">
          <p style="margin:0 0 16px;font-size:15px;font-weight:600;color:#FFFFFF;">${escapeHtml(
            params.greeting
          )}</p>
          ${bodyParagraphs}
          ${
            highlightRows
              ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0;background:#09090D;border:1px solid #232333;border-radius:10px;">${highlightRows}</table>`
              : ''
          }
          ${ctaBlock}
          ${
            params.footerNote
              ? `<p style="margin:16px 0 0;font-size:12px;color:#94A3B8;line-height:1.5;">${escapeHtml(
                  params.footerNote
                )}</p>`
              : ''
          }
        </td>
      </tr>
      <tr>
        <td style="padding:18px 28px;background:#0B0B10;border-top:1px solid #232333;font-size:11px;color:#64748B;">
          <p style="margin:0;">Sound Lab Beats · Tu idea. Tu sonido. Tu canción.</p>
          ${unsubscribeBlock}
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export interface SendEmailResult {
  ok: boolean;
  status: EmailLogEntry['status'];
  messageId?: string;
  error?: string;
}

export async function dispatchPlatformEmail(params: {
  db?: ServerDatabase;
  recipient: string;
  eventType: string;
  category: EmailLogEntry['category'];
  subject: string;
  title: string;
  greeting: string;
  paragraphs: string[];
  highlightBox?: { label: string; value: string }[];
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
  userForPreferences?: StoredUser | null;
}): Promise<SendEmailResult> {
  const db = params.db || getDb();
  const recipient = (params.recipient || '').trim().toLowerCase();
  if (!recipient || !recipient.includes('@')) {
    return { ok: false, status: 'fallido', error: 'Correo de destinatario inválido.' };
  }

  // Respect marketing opt-out strictly for 'novedades'
  if (params.category === 'novedades' && params.userForPreferences) {
    const prefs = params.userForPreferences.emailPreferences;
    if (
      prefs &&
      !prefs.marketingNews &&
      !prefs.featuredProducts &&
      !prefs.platformUpdates &&
      !prefs.promotions
    ) {
      return {
        ok: false,
        status: 'fallido',
        error: 'Usuario dado de baja de correos de novedades y promociones.',
      };
    }
  }

  let unsubscribeUrl: string | undefined;
  if (params.category === 'novedades' && params.userForPreferences) {
    const unsubToken = signEmailActionToken(
      params.userForPreferences.id,
      recipient,
      'unsubscribe-news',
      1000 * 60 * 60 * 24 * 30
    );
    unsubscribeUrl = `${getAppBaseUrl()}/api/email/unsubscribe?token=${encodeURIComponent(
      unsubToken
    )}`;
  }

  const eff = getEffectiveSmtpConfig(db);
  const nowIso = new Date().toISOString();

  if (!eff.isConfigured || !eff.active) {
    const errMsg = !eff.isConfigured
      ? 'Servicio de correo SMTP no configurado en el panel del propietario ni en variables de entorno.'
      : 'Servicio de correo SMTP desactivado en el panel de configuración.';
    const entry: EmailLogEntry = {
      id: `eml-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      recipient,
      eventType: params.eventType,
      category: params.category,
      subject: params.subject,
      status: 'no_configurado',
      errorMessage: errMsg,
      createdAt: nowIso,
    };
    db.emailLogs.unshift(entry);
    if (db.emailLogs.length > 300) db.emailLogs.length = 300;
    saveDb(db);
    return { ok: false, status: 'no_configurado', error: errMsg };
  }

  const html = renderBrandedHtml({
    title: params.title,
    greeting: params.greeting,
    paragraphs: params.paragraphs,
    highlightBox: params.highlightBox,
    ctaLabel: params.ctaLabel,
    ctaUrl: params.ctaUrl,
    footerNote: params.footerNote,
    unsubscribeUrl,
  });

  const textLines = [
    params.title,
    '',
    params.greeting,
    '',
    ...params.paragraphs,
    ...(params.highlightBox || []).map((h) => `${h.label}: ${h.value}`),
    ...(params.ctaUrl ? ['', `${params.ctaLabel || 'Ver enlace'}: ${params.ctaUrl}`] : []),
    ...(unsubscribeUrl ? ['', `Anular suscripción a novedades: ${unsubscribeUrl}`] : []),
  ].join('\n');

  try {
    const transporter = nodemailer.createTransport({
      host: eff.host,
      port: eff.port,
      secure: eff.secure,
      auth: {
        user: eff.user,
        pass: eff.pass,
      },
      tls: {
        rejectUnauthorized: false,
      },
    });

    const info = await transporter.sendMail({
      from: `"${eff.fromName || 'Sound Lab Beats'}" <${eff.fromEmail || eff.user}>`,
      to: recipient,
      subject: params.subject,
      text: textLines,
      html,
    });

    const entry: EmailLogEntry = {
      id: `eml-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      recipient,
      eventType: params.eventType,
      category: params.category,
      subject: params.subject,
      status: 'enviado',
      messageId: info.messageId,
      createdAt: nowIso,
    };
    db.emailLogs.unshift(entry);
    if (db.emailLogs.length > 300) db.emailLogs.length = 300;
    saveDb(db);
    return { ok: true, status: 'enviado', messageId: info.messageId };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Error enviando correo SMTP.';
    const entry: EmailLogEntry = {
      id: `eml-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      recipient,
      eventType: params.eventType,
      category: params.category,
      subject: params.subject,
      status: 'fallido',
      errorMessage: errMsg.slice(0, 300),
      createdAt: nowIso,
    };
    db.emailLogs.unshift(entry);
    if (db.emailLogs.length > 300) db.emailLogs.length = 300;
    saveDb(db);
    return { ok: false, status: 'fallido', error: errMsg };
  }
}
