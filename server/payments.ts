import crypto from 'node:crypto';
import Stripe from 'stripe';
import type {
  AuditLogEntry,
  CurrencyCode,
  OrderRecord,
  OwnerWalletMovement,
  PaymentProvider,
  PaymentProviderInfo,
  PaymentTransaction,
  SellerPlanTier,
  VendorProfile,
} from '../src/types.ts';
import { getAppBaseUrl, dispatchPlatformEmail } from './mailer.ts';
import { resolveCommercialPrivileges } from './privileges.ts';
import { timingSafeStringMatch } from './security.ts';
import { getDb, saveDb } from './store.ts';
import type { ServerDatabase, StoredUser } from './store.ts';
import {
  getEffectiveWompiConfig,
  getEffectiveStripeConfig,
  getEffectivePayPalConfig,
} from './integrations.ts';

export function getPaymentMode(db = getDb()): 'test' | 'live' {
  const wompi = getEffectiveWompiConfig(db);
  const stripe = getEffectiveStripeConfig(db);
  const paypal = getEffectivePayPalConfig(db);
  if (
    (wompi.active && wompi.mode === 'live') ||
    (stripe.active && stripe.mode === 'live') ||
    (paypal.active && paypal.mode === 'live') ||
    process.env.PAYMENT_MODE === 'live'
  ) {
    return 'live';
  }
  return 'test';
}

export const PROVIDER_CURRENCIES: Record<
  PaymentProvider,
  CurrencyCode[]
> = {
  wompi: ['COP'],
  stripe: ['COP', 'MXN', 'USD', 'EUR'],
  paypal: ['MXN', 'USD', 'EUR'],
};

export function isProviderCurrencySupported(
  provider: PaymentProvider,
  currency: CurrencyCode
): boolean {
  return PROVIDER_CURRENCIES[provider].includes(currency);
}

export function getEffectiveVendorCommissionRate(
  vendor: VendorProfile | undefined,
  db: ServerDatabase,
  user?: StoredUser
): number {
  if (!vendor || vendor.isOwnerAccount) return 0;
  const linkedUser = user || db.users.find((u) => u.id === vendor.userId);
  const manualBadgeTier =
    linkedUser?.manualBadgeTier !== undefined
      ? linkedUser.manualBadgeTier
      : vendor.manualBadgeTier;
  const privs = resolveCommercialPrivileges({
    role: linkedUser?.role,
    isOwnerAccount: vendor.isOwnerAccount,
    paidPlanTier: vendor.paidPlanTier ?? vendor.planTier,
    manualBadgeTier,
    customCommissionRate: vendor.customCommissionRate,
    sellerPlans: db.sellerPlans,
    globalCommissionRate: db.settings.globalCommissionRate,
  });
  return privs.commissionRate;
}

export function appendAuditLog(
  db: ServerDatabase,
  entry: Omit<AuditLogEntry, 'id' | 'timestamp'>
) {
  db.auditLogs.unshift({
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (db.auditLogs.length > 500) {
    db.auditLogs.length = 500;
  }
}

export function getPaymentProvidersStatus(db = getDb()): PaymentProviderInfo[] {
  const wompiEff = getEffectiveWompiConfig(db);
  const stripeEff = getEffectiveStripeConfig(db);
  const paypalEff = getEffectivePayPalConfig(db);

  return [
    {
      provider: 'wompi',
      name: 'Wompi Colombia',
      configured: wompiEff.isConfigured,
      active: wompiEff.active,
      webhookConfigured: Boolean(wompiEff.eventsSecret && wompiEff.privateKey),
      mode: wompiEff.mode,
      supportedCurrencies: PROVIDER_CURRENCIES.wompi,
      payoutApiReady: false,
      colombiaNotes:
        'Procesa pagos locales en COP (PSE, tarjetas, Nequi, Bancolombia). La dispersión automática a vendedores requiere habilitar Wompi Dispersión en tu comercio.',
    },
    {
      provider: 'stripe',
      name: 'Stripe',
      configured: stripeEff.isConfigured,
      active: stripeEff.active,
      webhookConfigured: Boolean(stripeEff.webhookSecret),
      mode: stripeEff.mode,
      supportedCurrencies: PROVIDER_CURRENCIES.stripe,
      payoutApiReady: false,
      colombiaNotes:
        'Procesa tarjetas en COP, MXN, USD y EUR mediante Checkout Sessions. Los splits automáticos requieren Stripe Connect aprobado para tu entidad comercial.',
    },
    {
      provider: 'paypal',
      name: 'PayPal',
      configured: paypalEff.isConfigured,
      active: paypalEff.active,
      webhookConfigured: Boolean(paypalEff.webhookId),
      mode: paypalEff.mode === 'live' ? 'live' : 'test',
      supportedCurrencies: PROVIDER_CURRENCIES.paypal,
      payoutApiReady: Boolean(paypalEff.isConfigured),
      colombiaNotes:
        'PayPal Checkout v2 soporta USD, EUR y MXN (PayPal no admite COP). Los retiros por PayPal Payouts requieren aprobación de Payouts en tu cuenta PayPal Business.',
    },
  ];
}

// ---------- WOMPI HELPERS ----------

function getWompiApiBase(db = getDb()): string {
  const wompi = getEffectiveWompiConfig(db);
  return wompi.mode === 'live'
    ? 'https://production.wompi.co/v1'
    : 'https://sandbox.wompi.co/v1';
}

export function createWompiCheckoutUrl(
  params: {
    reference: string;
    amount: number;
    currency: CurrencyCode;
    redirectUrl: string;
    buyerEmail: string;
  },
  db = getDb()
): string {
  const wompi = getEffectiveWompiConfig(db);
  if (!wompi.isConfigured) {
    throw new Error(
      'Wompi no está configurado (faltan Llave Pública o Secreto de Integridad).'
    );
  }
  if (!wompi.active) {
    throw new Error('El método de pago Wompi Colombia está desactivado temporalmente.');
  }
  const amountInCents = Math.round(params.amount * 100);
  const signaturePayload = `${params.reference}${amountInCents}${params.currency}${wompi.integritySecret}`;
  const signature = crypto.createHash('sha256').update(signaturePayload).digest('hex');

  const url = new URL('https://checkout.wompi.co/p/');
  url.searchParams.set('public-key', wompi.publicKey);
  url.searchParams.set('currency', params.currency);
  url.searchParams.set('amount-in-cents', String(amountInCents));
  url.searchParams.set('reference', params.reference);
  url.searchParams.set('signature:integrity', signature);
  url.searchParams.set('redirect-url', params.redirectUrl);
  if (params.buyerEmail) {
    url.searchParams.set('customer-data:email', params.buyerEmail);
  }
  return url.toString();
}

export async function fetchWompiTransaction(
  wompiTxId: string,
  db = getDb()
): Promise<{
  id: string;
  reference: string;
  status: string;
  amount_in_cents: number;
  currency: string;
} | null> {
  const wompi = getEffectiveWompiConfig(db);
  const key = wompi.privateKey || wompi.publicKey;
  if (!key) return null;

  const res = await fetch(`${getWompiApiBase(db)}/transactions/${encodeURIComponent(wompiTxId)}`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    data?: {
      id: string;
      reference: string;
      status: string;
      amount_in_cents: number;
      currency: string;
    };
  };
  return json.data || null;
}

function getNestedValue(obj: Record<string, unknown>, dotPath: string): unknown {
  return dotPath.split('.').reduce<unknown>((acc, key) => {
    if (acc && typeof acc === 'object' && key in (acc as Record<string, unknown>)) {
      return (acc as Record<string, unknown>)[key];
    }
    return undefined;
  }, obj);
}

export function verifyWompiWebhookSignature(
  body: Record<string, unknown>,
  headerChecksum?: string,
  db = getDb()
): boolean {
  const wompi = getEffectiveWompiConfig(db);
  const eventsSecret = wompi.eventsSecret;
  if (!eventsSecret) return false;

  const signatureObj = body.signature as
    | { properties?: unknown; checksum?: unknown }
    | undefined;
  const dataObj = body.data as Record<string, unknown> | undefined;
  const timestamp = body.timestamp;

  if (
    !signatureObj ||
    !Array.isArray(signatureObj.properties) ||
    !dataObj ||
    (typeof timestamp !== 'number' && typeof timestamp !== 'string')
  ) {
    return false;
  }

  let concatenated = '';
  for (const prop of signatureObj.properties) {
    if (typeof prop !== 'string') return false;
    const val = getNestedValue(dataObj, prop);
    concatenated += val === undefined || val === null ? '' : String(val);
  }
  concatenated += String(timestamp);
  concatenated += eventsSecret;

  const expectedChecksum = crypto
    .createHash('sha256')
    .update(concatenated)
    .digest('hex')
    .toLowerCase();

  const providedChecksum = String(
    headerChecksum || signatureObj.checksum || ''
  )
    .trim()
    .toLowerCase();

  if (!providedChecksum) return false;
  return timingSafeStringMatch(expectedChecksum, providedChecksum);
}

// ---------- STRIPE HELPERS ----------

function getStripeClient(db = getDb()): Stripe {
  const stripe = getEffectiveStripeConfig(db);
  if (!stripe.isConfigured) {
    throw new Error('Stripe no está configurado (falta clave secreta).');
  }
  if (!stripe.active) {
    throw new Error('El método de pago Stripe está desactivado temporalmente.');
  }
  return new Stripe(stripe.secretKey);
}

export async function createStripeCheckoutSession(params: {
  reference: string;
  title: string;
  description: string;
  amount: number;
  currency: CurrencyCode;
  buyerEmail: string;
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>;
}): Promise<{ sessionId: string; checkoutUrl: string }> {
  const stripe = getStripeClient();
  // COP, MXN, USD, EUR are two-decimal currencies in Stripe's currency rules
  const unitAmount = Math.round(params.amount * 100);
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    customer_email: params.buyerEmail || undefined,
    client_reference_id: params.reference,
    line_items: [
      {
        price_data: {
          currency: params.currency.toLowerCase(),
          unit_amount: unitAmount,
          product_data: {
            name: params.title.slice(0, 120),
            description: params.description.slice(0, 200),
          },
        },
        quantity: 1,
      },
    ],
    metadata: {
      ...params.metadata,
      reference: params.reference,
    },
    success_url: params.successUrl,
    cancel_url: params.cancelUrl,
  });

  if (!session.url) {
    throw new Error('Stripe no devolvió una URL de Checkout.');
  }

  return { sessionId: session.id, checkoutUrl: session.url };
}

export async function retrieveStripeSession(sessionId: string) {
  const stripe = getStripeClient();
  return stripe.checkout.sessions.retrieve(sessionId);
}

export function verifyStripeWebhookEvent(
  rawBody: Buffer,
  signatureHeader: string,
  db = getDb()
): Stripe.Event {
  const stripe = getStripeClient(db);
  const stripeConfig = getEffectiveStripeConfig(db);
  if (!stripeConfig.webhookSecret) {
    throw new Error('STRIPE_WEBHOOK_SECRET no está configurado.');
  }
  return stripe.webhooks.constructEvent(rawBody, signatureHeader, stripeConfig.webhookSecret);
}

export async function executeStripeRefund(paymentIntentId: string, amount?: number) {
  const stripe = getStripeClient();
  return stripe.refunds.create({
    payment_intent: paymentIntentId,
    ...(amount ? { amount: Math.round(amount * 100) } : {}),
  });
}

// ---------- PAYPAL HELPERS ----------

function getPayPalApiBase(db = getDb()): string {
  const paypal = getEffectivePayPalConfig(db);
  return paypal.mode === 'live'
    ? 'https://api-m.paypal.com'
    : 'https://api-m.sandbox.paypal.com';
}

async function getPayPalAccessToken(db = getDb()): Promise<string> {
  const paypal = getEffectivePayPalConfig(db);
  if (!paypal.isConfigured) {
    throw new Error(
      'PayPal no está configurado (faltan PAYPAL_CLIENT_ID o PAYPAL_CLIENT_SECRET).'
    );
  }
  if (!paypal.active) {
    throw new Error('El método de pago PayPal está desactivado temporalmente.');
  }
  const auth = Buffer.from(`${paypal.clientId}:${paypal.clientSecret}`).toString('base64');
  const res = await fetch(`${getPayPalApiBase(db)}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  const json = (await res.json()) as { access_token?: string; error_description?: string };
  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error_description || 'No fue posible autenticar con PayPal OAuth.'
    );
  }
  return json.access_token;
}

export async function createPayPalOrder(params: {
  reference: string;
  amount: number;
  currency: CurrencyCode;
  description: string;
  returnUrl: string;
  cancelUrl: string;
}): Promise<{ paypalOrderId: string; approveUrl: string }> {
  if (!isProviderCurrencySupported('paypal', params.currency)) {
    throw new Error(
      `PayPal no soporta la moneda ${params.currency}. Selecciona USD, EUR o MXN.`
    );
  }
  const token = await getPayPalAccessToken();
  const valueStr =
    params.currency === 'MXN' || params.currency === 'USD' || params.currency === 'EUR'
      ? params.amount.toFixed(2)
      : String(Math.round(params.amount));

  const res = await fetch(`${getPayPalApiBase()}/v2/checkout/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'PayPal-Request-Id': params.reference,
    },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [
        {
          reference_id: params.reference,
          custom_id: params.reference,
          description: params.description.slice(0, 120),
          amount: {
            currency_code: params.currency,
            value: valueStr,
          },
        },
      ],
      application_context: {
        brand_name: 'Sound Lab Beats',
        user_action: 'PAY_NOW',
        return_url: params.returnUrl,
        cancel_url: params.cancelUrl,
      },
    }),
  });

  const json = (await res.json()) as {
    id?: string;
    links?: { rel: string; href: string }[];
    message?: string;
  };
  if (!res.ok || !json.id) {
    throw new Error(json.message || 'Error creando orden en PayPal.');
  }
  const approveLink = json.links?.find((l) => l.rel === 'approve')?.href;
  if (!approveLink) {
    throw new Error('PayPal no devolvió enlace de aprobación.');
  }
  return { paypalOrderId: json.id, approveUrl: approveLink };
}

export async function capturePayPalOrder(paypalOrderId: string): Promise<{
  status: string;
  captureId?: string;
  referenceId?: string;
  amountValue?: number;
  currencyCode?: string;
}> {
  const token = await getPayPalAccessToken();
  const res = await fetch(
    `${getPayPalApiBase()}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    }
  );
  const json = (await res.json()) as {
    status?: string;
    purchase_units?: {
      reference_id?: string;
      payments?: {
        captures?: {
          id?: string;
          status?: string;
          amount?: { currency_code?: string; value?: string };
        }[];
      };
    }[];
    message?: string;
  };

  if (!res.ok) {
    throw new Error(json.message || 'Error capturando orden en PayPal.');
  }
  const unit = json.purchase_units?.[0];
  const capture = unit?.payments?.captures?.[0];
  return {
    status: capture?.status || json.status || 'UNKNOWN',
    captureId: capture?.id,
    referenceId: unit?.reference_id,
    amountValue: capture?.amount?.value ? Number(capture.amount.value) : undefined,
    currencyCode: capture?.amount?.currency_code,
  };
}

export async function verifyPayPalWebhookSignature(
  headers: Record<string, string | string[] | undefined>,
  webhookEvent: unknown,
  db = getDb()
): Promise<boolean> {
  const paypal = getEffectivePayPalConfig(db);
  const webhookId = paypal.webhookId;
  if (!webhookId) return false;
  try {
    const token = await getPayPalAccessToken(db);
    const res = await fetch(
      `${getPayPalApiBase(db)}/v1/notifications/verify-webhook-signature`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          auth_algo: headers['paypal-auth-algo'],
          cert_url: headers['paypal-cert-url'],
          transmission_id: headers['paypal-transmission-id'],
          transmission_sig: headers['paypal-transmission-sig'],
          transmission_time: headers['paypal-transmission-time'],
          webhook_id: webhookId,
          webhook_event: webhookEvent,
        }),
      }
    );
    if (!res.ok) return false;
    const json = (await res.json()) as { verification_status?: string };
    return json.verification_status === 'SUCCESS';
  } catch {
    return false;
  }
}

export async function executePayPalRefund(captureId: string) {
  const token = await getPayPalAccessToken();
  const res = await fetch(
    `${getPayPalApiBase()}/v2/payments/captures/${encodeURIComponent(captureId)}/refund`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    }
  );
  const json = (await res.json()) as { id?: string; status?: string; message?: string };
  if (!res.ok) {
    throw new Error(json.message || 'PayPal rechazó el reembolso.');
  }
  return json;
}

export async function executePayPalPayout(params: {
  senderBatchId: string;
  recipientEmail: string;
  amount: number;
  currency: CurrencyCode;
  note: string;
}): Promise<{ payoutBatchId: string; batchStatus: string }> {
  if (!isProviderCurrencySupported('paypal', params.currency)) {
    throw new Error(`PayPal Payouts no soporta ${params.currency}.`);
  }
  const token = await getPayPalAccessToken();
  const res = await fetch(`${getPayPalApiBase()}/v1/payments/payouts`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sender_batch_header: {
        sender_batch_id: params.senderBatchId,
        email_subject: 'Has recibido un desembolso de Sound Lab Beats',
      },
      items: [
        {
          recipient_type: 'EMAIL',
          amount: {
            value: params.amount.toFixed(2),
            currency: params.currency,
          },
          note: params.note.slice(0, 120),
          sender_item_id: params.senderBatchId,
          receiver: params.recipientEmail,
        },
      ],
    }),
  });
  const json = (await res.json()) as {
    batch_header?: { payout_batch_id?: string; batch_status?: string };
    message?: string;
  };
  if (!res.ok || !json.batch_header?.payout_batch_id) {
    throw new Error(json.message || 'No fue posible ejecutar el envío por PayPal Payouts.');
  }
  return {
    payoutBatchId: json.batch_header.payout_batch_id,
    batchStatus: json.batch_header.batch_status || 'PENDING',
  };
}

// ---------- IDEMPOTENT FULFILLMENT & LEDGER ACCOUNTING ----------

export async function confirmPaymentTransaction(params: {
  transactionId: string;
  eventId?: string;
  webhookVerified: boolean;
  providerSessionId?: string;
  providerCaptureId?: string;
}): Promise<{ tx: PaymentTransaction; alreadyProcessed: boolean }> {
  const db = getDb();
  const tx = db.paymentTransactions.find((t) => t.id === params.transactionId);
  if (!tx) {
    throw new Error('Transacción de pago no encontrada.');
  }

  if (
    tx.status === 'aprobado' ||
    (params.eventId && tx.providerEventIds.includes(params.eventId))
  ) {
    return { tx, alreadyProcessed: true };
  }

  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);

  if (params.eventId) {
    tx.providerEventIds.push(params.eventId);
  }
  if (params.providerSessionId) {
    tx.providerSessionId = params.providerSessionId;
  }
  if (params.providerCaptureId) {
    tx.providerCaptureId = params.providerCaptureId;
  }
  tx.webhookVerified = tx.webhookVerified || params.webhookVerified;
  tx.status = 'aprobado';
  tx.updatedAt = nowIso;

  if (tx.kind === 'order' && tx.orderId) {
    const order = db.orders.find((o) => o.id === tx.orderId);
    if (order && order.status !== 'completada') {
      order.status = 'completada';
      order.paymentStatus = 'aprobado';

      for (const item of order.items) {
        const product = db.products.find((p) => p.id === item.productId);
        if (product) {
          product.salesCount += item.quantity;
        }

        // Vendor wallet movement (net earnings)
        db.walletMovements.unshift({
          id: `mov-real-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          vendorId: item.producerId,
          type: 'venta',
          description: `Venta real (${tx.provider.toUpperCase()}) · ${item.productTitle}${
            item.isOwnerProduct ? ' (0% comisión propietario)' : ''
          }`,
          amount: item.grossAmount,
          currency: item.currency,
          date: today,
          orderNumber: order.orderNumber,
        });

        if (item.platformFeeAmount > 0) {
          db.walletMovements.unshift({
            id: `mov-realfee-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            vendorId: item.producerId,
            type: 'comision',
            description: `Comisión Sound Lab Beats (${item.commissionRateApplied}%) · ${order.orderNumber}`,
            amount: -item.platformFeeAmount,
            currency: item.currency,
            date: today,
            orderNumber: order.orderNumber,
          });
        }

        // Owner Wallet accounting (platform fee OR 100% own-product sale)
        if (item.isOwnerProduct) {
          const ownMovement: OwnerWalletMovement = {
            id: `ownmov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            type: 'venta_propia',
            concept: `Venta propia (${tx.provider.toUpperCase()}) · ${item.productTitle}`,
            currency: item.currency,
            grossAmount: item.grossAmount,
            feeOrAdjustment: 0,
            netAmount: item.grossAmount,
            transactionRef: tx.providerReference,
            orderNumber: order.orderNumber,
            vendorName: item.producerName,
            productTitle: item.productTitle,
            date: today,
          };
          db.ownerWalletMovements.unshift(ownMovement);
        } else if (item.platformFeeAmount > 0) {
          const feeMovement: OwnerWalletMovement = {
            id: `ownmov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            type: 'comision_venta',
            concept: `Comisión ${item.commissionRateApplied}% · ${item.productTitle}`,
            currency: item.currency,
            grossAmount: item.platformFeeAmount,
            feeOrAdjustment: 0,
            netAmount: item.platformFeeAmount,
            transactionRef: tx.providerReference,
            orderNumber: order.orderNumber,
            vendorName: item.producerName,
            productTitle: item.productTitle,
            date: today,
          };
          db.ownerWalletMovements.unshift(feeMovement);
        }
      }

      appendAuditLog(db, {
        actorId: tx.provider,
        actorRole: 'pasarela',
        action: 'pago_aprobado',
        targetType: 'order',
        targetId: order.id,
        summary: `Pago aprobado (${tx.provider.toUpperCase()} · ${tx.currency} ${tx.amount}) para orden ${order.orderNumber}.`,
      });

      saveDb(db);

      // Dispatch purchase receipt email to buyer + sale alert to vendors (non-blocking errors logged in emailLogs)
      const buyerUser = db.users.find(
        (u) => u.id === order.buyerId || u.email.toLowerCase() === order.buyerEmail.toLowerCase()
      );
      await dispatchPlatformEmail({
        db,
        recipient: order.buyerEmail,
        eventType: 'compra_aprobada',
        category: 'compras',
        subject: `Confirmación y recibo de compra #${order.orderNumber} · Sound Lab Beats`,
        title: `¡Pago aprobado! Orden #${order.orderNumber}`,
        greeting: `Hola ${order.buyerName},`,
        paragraphs: [
          `Tu pago fue confirmado a través de ${tx.provider.toUpperCase()} y tu pedido ya está disponible en tu cuenta de Sound Lab Beats.`,
          'Si adquiriste productos con archivo digital adjunto, ya puedes descargarlos desde "Mi cuenta → Mis pedidos y descargas digitales".',
        ],
        highlightBox: [
          { label: 'Número de orden', value: `#${order.orderNumber}` },
          { label: 'Pasarela', value: tx.provider.toUpperCase() },
          { label: 'Referencia', value: tx.providerReference },
          { label: 'Total pagado', value: `${tx.currency} ${tx.amount}` },
        ],
        ctaLabel: 'Ir a mis descargas',
        ctaUrl: `${getAppBaseUrl()}`,
        userForPreferences: buyerUser || null,
      });

      // Notify each vendor involved
      const notifiedVendorIds = new Set<string>();
      for (const item of order.items) {
        if (notifiedVendorIds.has(item.producerId)) continue;
        notifiedVendorIds.add(item.producerId);
        const vendor = db.vendors.find((v) => v.id === item.producerId);
        const vendorUser = vendor
          ? db.users.find((u) => u.id === vendor.userId)
          : undefined;
        if (vendorUser) {
          await dispatchPlatformEmail({
            db,
            recipient: vendorUser.email,
            eventType: 'nueva_venta_vendedor',
            category: 'vendedores',
            subject: `Nueva venta registrada (#${order.orderNumber}) · Sound Lab Beats`,
            title: '¡Has realizado una nueva venta!',
            greeting: `Hola ${vendor?.producerName || vendorUser.artistAlias},`,
            paragraphs: [
              `Se aprobó una compra que incluye tu producto "${item.productTitle}" en la orden #${order.orderNumber}.`,
              'Tus ingresos netos ya se encuentran reflejados en tu billetera del Panel de Vendedores.',
            ],
            highlightBox: [
              { label: 'Producto', value: item.productTitle },
              { label: 'Ingreso bruto', value: `${item.currency} ${item.grossAmount}` },
              {
                label: 'Comisión aplicada',
                value: `${item.commissionRateApplied}% (${item.currency} ${item.platformFeeAmount})`,
              },
              { label: 'Neto acreditado', value: `${item.currency} ${item.sellerNetAmount}` },
            ],
            userForPreferences: vendorUser,
          });
        }
      }
      return { tx, alreadyProcessed: false };
    }
  }

  if (tx.kind === 'seller-plan' && tx.planPurchaseId) {
    const purchase = db.planPurchases.find((p) => p.id === tx.planPurchaseId);
    if (purchase && purchase.status !== 'activado') {
      purchase.status = 'activado';
      purchase.activatedAt = nowIso;

      const vendor = db.vendors.find((v) => v.id === purchase.vendorId);
      if (vendor) {
        const linkedUser = db.users.find((u) => u.id === vendor.userId);
        vendor.paidPlanTier = purchase.tier;
        vendor.planActivatedAt = nowIso;
        // Clear any legacy custom rate so plan commission (e.g. 0% on PRO/ENTERPRISE) applies immediately
        if (!vendor.isOwnerAccount) {
          vendor.customCommissionRate = null;
        }
        const privs = resolveCommercialPrivileges({
          role: linkedUser?.role,
          isOwnerAccount: vendor.isOwnerAccount,
          paidPlanTier: vendor.paidPlanTier,
          manualBadgeTier:
            linkedUser?.manualBadgeTier !== undefined
              ? linkedUser.manualBadgeTier
              : vendor.manualBadgeTier,
          customCommissionRate: vendor.customCommissionRate,
          sellerPlans: db.sellerPlans,
          globalCommissionRate: db.settings.globalCommissionRate,
        });
        vendor.planTier = privs.effectivePlanTier;
      }

      db.ownerWalletMovements.unshift({
        id: `ownmov-plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'ingreso_plan',
        concept: `Pago único Plan ${purchase.tier} · ${purchase.vendorName}`,
        currency: tx.currency,
        grossAmount: tx.amount,
        feeOrAdjustment: 0,
        netAmount: tx.amount,
        transactionRef: tx.providerReference,
        vendorName: purchase.vendorName,
        date: today,
      });

      appendAuditLog(db, {
        actorId: tx.provider,
        actorRole: 'pasarela',
        action: 'plan_vendedor_activado',
        targetType: 'vendor',
        targetId: purchase.vendorId,
        summary: `Plan ${purchase.tier} activado por pago único (${tx.currency} ${tx.amount}) para ${purchase.vendorName}.`,
      });

      saveDb(db);

      const vendorUser = db.users.find((u) => u.id === purchase.userId);
      if (vendorUser) {
        await dispatchPlatformEmail({
          db,
          recipient: vendorUser.email,
          eventType: 'plan_vendedor_activado',
          category: 'vendedores',
          subject: `Plan ${purchase.tier} activado en Sound Lab Beats`,
          title: `¡Tu plan ${purchase.tier} ya está activo!`,
          greeting: `Hola ${purchase.vendorName},`,
          paragraphs: [
            `Confirmamos tu pago único por el plan ${purchase.tier}. No existen cobros mensuales ni anuales recurrentes.`,
            purchase.tier === 'PRO' || purchase.tier === 'ENTERPRISE'
              ? 'A partir de ahora disfrutas de 0% de comisión de Sound Lab Beats en todas tus ventas.'
              : 'Tu nueva tarifa de comisión reducida ya está activa en tu Panel de Vendedores.',
          ],
          highlightBox: [
            { label: 'Plan activado', value: purchase.tier },
            { label: 'Tipo de cobro', value: 'Pago único' },
            { label: 'Monto pagado', value: `${tx.currency} ${tx.amount}` },
            { label: 'Referencia', value: tx.providerReference },
          ],
          userForPreferences: vendorUser,
        });
      }
      return { tx, alreadyProcessed: false };
    }
  }

  saveDb(db);
  return { tx, alreadyProcessed: false };
}

export async function updateFailedOrCancelledTransaction(params: {
  transactionId: string;
  status: 'rechazado' | 'cancelado';
  reason: string;
  eventId?: string;
  webhookVerified?: boolean;
}) {
  const db = getDb();
  const tx = db.paymentTransactions.find((t) => t.id === params.transactionId);
  if (!tx) return;
  if (tx.status === 'aprobado' || tx.status === 'reembolsado') return;
  if (params.eventId && tx.providerEventIds.includes(params.eventId)) return;

  if (params.eventId) tx.providerEventIds.push(params.eventId);
  tx.status = params.status;
  tx.failureReason = params.reason;
  if (params.webhookVerified) tx.webhookVerified = true;
  tx.updatedAt = new Date().toISOString();

  if (tx.kind === 'order' && tx.orderId) {
    const order = db.orders.find((o) => o.id === tx.orderId);
    if (order && order.status === 'pendiente-pago') {
      order.status = 'rechazada';
      order.paymentStatus = params.status;
    }
  } else if (tx.kind === 'seller-plan' && tx.planPurchaseId) {
    const p = db.planPurchases.find((item) => item.id === tx.planPurchaseId);
    if (p && p.status === 'pendiente') {
      p.status = 'rechazado';
    }
  }

  appendAuditLog(db, {
    actorId: tx.provider,
    actorRole: 'pasarela',
    action: `pago_${params.status}`,
    targetType: tx.kind,
    targetId: tx.orderId || tx.planPurchaseId || tx.id,
    summary: `Transacción ${tx.providerReference} marcada como ${params.status}: ${params.reason}`,
  });
  saveDb(db);

  await dispatchPlatformEmail({
    db,
    recipient: tx.buyerEmail,
    eventType: 'pago_rechazado',
    category: 'compras',
    subject: `Actualización sobre tu pago (${tx.providerReference}) · Sound Lab Beats`,
    title: 'Tu pago no pudo completarse',
    greeting: `Hola ${tx.buyerName},`,
    paragraphs: [
      `La operación ${tx.providerReference} con ${tx.provider.toUpperCase()} finalizó con estado "${params.status}".`,
      `Motivo reportado: ${params.reason}`,
      'No se aplicaron cambios ni entregas digitales. Puedes intentar nuevamente cuando lo desees.',
    ],
  });
}

export async function applyRefundOrDispute(params: {
  transactionId: string;
  targetStatus: 'reembolsado' | 'disputado';
  reason: string;
  actorId: string;
  actorRole: string;
  eventId?: string;
}) {
  const db = getDb();
  const tx = db.paymentTransactions.find((t) => t.id === params.transactionId);
  if (!tx) throw new Error('Transacción no encontrada.');
  if (params.eventId && tx.providerEventIds.includes(params.eventId)) return tx;
  if (tx.status === params.targetStatus) return tx;

  if (params.eventId) tx.providerEventIds.push(params.eventId);
  const wasApproved = tx.status === 'aprobado';
  tx.status = params.targetStatus;
  tx.failureReason = params.reason;
  tx.updatedAt = new Date().toISOString();

  const today = tx.updatedAt.slice(0, 10);

  if (tx.kind === 'order' && tx.orderId) {
    const order = db.orders.find((o) => o.id === tx.orderId);
    if (order) {
      order.status = params.targetStatus === 'reembolsado' ? 'reembolsada' : 'disputada';
      order.paymentStatus = params.targetStatus;

      if (wasApproved) {
        for (const item of order.items) {
          db.walletMovements.unshift({
            id: `mov-rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            vendorId: item.producerId,
            type: 'reembolso',
            description: `Ajuste por ${params.targetStatus} · ${order.orderNumber}`,
            amount: -item.sellerNetAmount,
            currency: item.currency,
            date: today,
            orderNumber: order.orderNumber,
          });

          const ownerLoss = item.isOwnerProduct ? item.grossAmount : item.platformFeeAmount;
          if (ownerLoss > 0) {
            db.ownerWalletMovements.unshift({
              id: `own-rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              type:
                params.targetStatus === 'reembolsado' ? 'reembolso_ajuste' : 'contracargo',
              concept: `${
                params.targetStatus === 'reembolsado' ? 'Reembolso' : 'Contracargo'
              } · ${order.orderNumber}`,
              currency: item.currency,
              grossAmount: 0,
              feeOrAdjustment: -ownerLoss,
              netAmount: -ownerLoss,
              transactionRef: tx.providerReference,
              orderNumber: order.orderNumber,
              vendorName: item.producerName,
              productTitle: item.productTitle,
              date: today,
            });
          }
        }
      }
    }
  } else if (tx.kind === 'seller-plan' && tx.planPurchaseId) {
    const purchase = db.planPurchases.find((p) => p.id === tx.planPurchaseId);
    if (purchase) {
      purchase.status = 'reembolsado';
      const vendor = db.vendors.find((v) => v.id === purchase.vendorId);
      if (vendor && !vendor.isOwnerAccount) {
        const linkedUser = db.users.find((u) => u.id === vendor.userId);
        vendor.paidPlanTier = 'FREE';
        const privs = resolveCommercialPrivileges({
          role: linkedUser?.role,
          isOwnerAccount: vendor.isOwnerAccount,
          paidPlanTier: 'FREE',
          manualBadgeTier:
            linkedUser?.manualBadgeTier !== undefined
              ? linkedUser.manualBadgeTier
              : vendor.manualBadgeTier,
          customCommissionRate: vendor.customCommissionRate,
          sellerPlans: db.sellerPlans,
          globalCommissionRate: db.settings.globalCommissionRate,
        });
        vendor.planTier = privs.effectivePlanTier;
      }
      if (wasApproved) {
        db.ownerWalletMovements.unshift({
          id: `own-planrev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type:
            params.targetStatus === 'reembolsado' ? 'reembolso_ajuste' : 'contracargo',
          concept: `Ajuste plan ${purchase.tier} (${params.targetStatus}) · ${purchase.vendorName}`,
          currency: tx.currency,
          grossAmount: 0,
          feeOrAdjustment: -tx.amount,
          netAmount: -tx.amount,
          transactionRef: tx.providerReference,
          vendorName: purchase.vendorName,
          date: today,
        });
      }
    }
  }

  appendAuditLog(db, {
    actorId: params.actorId,
    actorRole: params.actorRole,
    action: `pago_${params.targetStatus}`,
    targetType: 'payment_transaction',
    targetId: tx.id,
    summary: `Transacción ${tx.providerReference} marcada como ${params.targetStatus}: ${params.reason}`,
  });
  saveDb(db);

  await dispatchPlatformEmail({
    db,
    recipient: tx.buyerEmail,
    eventType: `pago_${params.targetStatus}`,
    category: 'compras',
    subject: `Notificación de ${params.targetStatus} (${tx.providerReference}) · Sound Lab Beats`,
    title:
      params.targetStatus === 'reembolsado'
        ? 'Reembolso procesado'
        : 'Disputa / contracargo registrado',
    greeting: `Hola ${tx.buyerName},`,
    paragraphs: [
      `La transacción ${tx.providerReference} (${tx.currency} ${tx.amount}) ha pasado a estado "${params.targetStatus}".`,
      `Detalle: ${params.reason}`,
    ],
  });

  return tx;
}

export function computeOwnerWalletSummary(db: ServerDatabase) {
  const currencies: CurrencyCode[] = ['COP', 'MXN', 'USD', 'EUR'];
  const commissionIncome = { COP: 0, MXN: 0, USD: 0, EUR: 0 };
  const planIncome = { COP: 0, MXN: 0, USD: 0, EUR: 0 };
  const ownSalesIncome = { COP: 0, MXN: 0, USD: 0, EUR: 0 };
  const adjustments = { COP: 0, MXN: 0, USD: 0, EUR: 0 };
  const withdrawn = { COP: 0, MXN: 0, USD: 0, EUR: 0 };
  const pendingWithdrawals = { COP: 0, MXN: 0, USD: 0, EUR: 0 };

  for (const m of db.ownerWalletMovements) {
    const c = currencies.includes(m.currency) ? m.currency : 'COP';
    if (m.type === 'comision_venta') commissionIncome[c] += m.netAmount;
    else if (m.type === 'ingreso_plan') planIncome[c] += m.netAmount;
    else if (m.type === 'venta_propia') ownSalesIncome[c] += m.netAmount;
    else if (
      m.type === 'reembolso_ajuste' ||
      m.type === 'contracargo' ||
      m.type === 'comision_pasarela'
    ) {
      adjustments[c] += m.netAmount; // negative
    }
  }

  for (const w of db.ownerWithdrawals) {
    const c = currencies.includes(w.currency) ? w.currency : 'COP';
    if (w.status === 'completado') {
      withdrawn[c] += w.amount;
    } else if (w.status !== 'rechazado') {
      pendingWithdrawals[c] += w.amount;
    }
  }

  // Pending real orders not yet approved
  const pendingSettlement = { COP: 0, MXN: 0, USD: 0, EUR: 0 };
  for (const order of db.orders) {
    if (order.status === 'pendiente-pago') {
      for (const item of order.items) {
        const c = currencies.includes(item.currency) ? item.currency : 'COP';
        if (item.isOwnerProduct) pendingSettlement[c] += item.grossAmount;
        else pendingSettlement[c] += item.platformFeeAmount;
      }
    }
  }

  // Held funds: active owner withdrawal requests + disputed real order portions
  const held = { COP: 0, MXN: 0, USD: 0, EUR: 0 };
  for (const c of currencies) {
    held[c] = Number(pendingWithdrawals[c].toFixed(2));
  }
  for (const order of db.orders) {
    if (order.status === 'disputada') {
      for (const item of order.items) {
        const c = currencies.includes(item.currency) ? item.currency : 'COP';
        const portion = item.isOwnerProduct ? item.grossAmount : item.platformFeeAmount;
        held[c] = Number((held[c] + portion).toFixed(2));
      }
    }
  }

  const totalGrossIncome = { COP: 0, MXN: 0, USD: 0, EUR: 0 };
  const available = { COP: 0, MXN: 0, USD: 0, EUR: 0 };
  for (const c of currencies) {
    totalGrossIncome[c] = Number(
      (commissionIncome[c] + planIncome[c] + ownSalesIncome[c]).toFixed(2)
    );
    available[c] = Number(
      Math.max(
        0,
        totalGrossIncome[c] + adjustments[c] - withdrawn[c] - pendingWithdrawals[c]
      ).toFixed(2)
    );
  }

  return {
    commissionIncome,
    planIncome,
    ownSalesIncome,
    totalGrossIncome,
    adjustments,
    pendingSettlement,
    pendingWithdrawals,
    held,
    withdrawn,
    available,
    movements: db.ownerWalletMovements,
    payoutMethods: db.ownerPayoutMethods,
    withdrawals: db.ownerWithdrawals,
  };
}

export function getPublicCompanyContacts(db: ServerDatabase) {
  const c = db.companyContacts;
  const v = c.visibility;
  return {
    commercialName: v.commercialName ? c.commercialName : '',
    mainStudioName: v.mainStudioName ? c.mainStudioName : '',
    customerServiceEmail: v.customerServiceEmail ? c.customerServiceEmail : '',
    technicalSupportEmail: v.technicalSupportEmail ? c.technicalSupportEmail : '',
    phone: v.phone ? c.phone : '',
    whatsapp: v.whatsapp ? c.whatsapp : '',
    productionLine: v.productionLine ? c.productionLine : '',
    mainStudioAddress: v.address ? c.mainStudioAddress : '',
    city: v.cityState ? c.city : '',
    departmentOrState: v.cityState ? c.departmentOrState : '',
    country: v.countryPostal ? c.country : '',
    postalCode: v.countryPostal ? c.postalCode : '',
    businessHours: v.businessHours ? c.businessHours : '',
    socialLinks: v.socialLinks ? c.socialLinks : [],
    websiteUrl: v.websiteUrl ? c.websiteUrl : '',
  };
}

export function findPlanConfig(db: ServerDatabase, tier: SellerPlanTier) {
  return db.sellerPlans.find((p) => p.tier === tier);
}
