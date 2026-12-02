import React, { useState, useEffect, useRef } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle,
  Copy,
  CreditCard,
  Database,
  FileText,
  Lock,
  Mail,
  Power,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Smartphone,
} from 'lucide-react';
import type {
  BackupVerificationResult,
  DataProtectionAuditReport,
  DatabaseBackupInfo,
  IntegrationLogEntry,
  IntegrationServiceId,
  MaskedIntegrationSettings,
  OwnerIntegrationsPayload,
} from '../types.ts';
import { apiFetch, ApiError } from '../utils/api';

interface OwnerIntegrationsPanelProps {
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
  onRefreshAll?: () => Promise<void>;
}

type SubSection = 'pagos' | 'email' | 'sms' | 'webhooks' | 'backups' | 'logs';

export const OwnerIntegrationsPanel: React.FC<OwnerIntegrationsPanelProps> = ({
  onNotify,
  onError,
  onRefreshAll,
}) => {
  const [subSection, setSubSection] = useState<SubSection>('pagos');
  const [loading, setLoading] = useState(false);
  const [integrations, setIntegrations] = useState<MaskedIntegrationSettings | null>(null);
  const [webhooks, setWebhooks] = useState<{ wompi: string; stripe: string; paypal: string }>({
    wompi: '',
    stripe: '',
    paypal: '',
  });
  const [backups, setBackups] = useState<DatabaseBackupInfo[]>([]);
  const [logs, setLogs] = useState<IntegrationLogEntry[]>([]);
  const [protectionStatus, setProtectionStatus] = useState<{
    databasePath: string;
    backupsCount: number;
    permanentProtectionActive: boolean;
    lastAutoBackupAt?: string;
    lastVerifiedAudit?: DataProtectionAuditReport;
  }>({
    databasePath: 'data/soundlab-store.json',
    backupsCount: 0,
    permanentProtectionActive: true,
  });
  const [auditReport, setAuditReport] = useState<DataProtectionAuditReport | null>(null);
  const [runningAudit, setRunningAudit] = useState(false);
  const [verifyingBackupName, setVerifyingBackupName] = useState<string | null>(null);
  const [verifiedSnapshotDetail, setVerifiedSnapshotDetail] =
    useState<BackupVerificationResult | null>(null);
  const [restoreTargetFile, setRestoreTargetFile] = useState<string | null>(null);
  const [restoreConfirmationText, setRestoreConfirmationText] = useState('');
  const [restoringBackup, setRestoringBackup] = useState(false);

  // Edit states for each form
  const [wompiForm, setWompiForm] = useState({
    active: false,
    mode: 'test' as 'test' | 'live',
    publicKey: '',
    privateKey: '',
    integritySecret: '',
    eventsSecret: '',
  });

  const [stripeForm, setStripeForm] = useState({
    active: false,
    mode: 'test' as 'test' | 'live',
    publishableKey: '',
    secretKey: '',
    webhookSecret: '',
  });

  const [paypalForm, setPaypalForm] = useState({
    active: false,
    mode: 'sandbox' as 'sandbox' | 'live',
    clientId: '',
    clientSecret: '',
    webhookId: '',
  });

  const [emailForm, setEmailForm] = useState({
    active: false,
    host: '',
    port: 587,
    secure: false,
    user: '',
    pass: '',
    fromEmail: '',
    fromName: 'Sound Lab Beats',
  });

  const [smsForm, setSmsForm] = useState({
    active: false,
    accountSid: '',
    authToken: '',
    fromNumber: '',
  });

  // Action states
  const [testingService, setTestingService] = useState<IntegrationServiceId | null>(null);
  const [savingService, setSavingService] = useState<IntegrationServiceId | null>(null);
  const [togglingService, setTogglingService] = useState<IntegrationServiceId | null>(null);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [testResultModal, setTestResultModal] = useState<{
    service: string;
    ok: boolean;
    message: string;
    details?: Record<string, unknown>;
  } | null>(null);

  const mountedRef = useRef(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<OwnerIntegrationsPayload>('/api/owner/integrations');
      if (!mountedRef.current) return;
      setIntegrations(data.integrations);
      setWebhooks(data.webhooks);
      setBackups(data.backups || []);
      setLogs(data.logs || []);
      if (data.protectionStatus) {
        setProtectionStatus(data.protectionStatus);
        if (data.protectionStatus.lastVerifiedAudit) {
          setAuditReport(data.protectionStatus.lastVerifiedAudit);
        }
      }

      // Populate forms with existing masked configs
      const int = data.integrations;
      if (int) {
        setWompiForm({
          active: int.wompi.active,
          mode: int.wompi.mode,
          publicKey: int.wompi.publicKey || '',
          privateKey: '',
          integritySecret: '',
          eventsSecret: '',
        });

        setStripeForm({
          active: int.stripe.active,
          mode: int.stripe.mode,
          publishableKey: int.stripe.publishableKey || '',
          secretKey: '',
          webhookSecret: '',
        });

        setPaypalForm({
          active: int.paypal.active,
          mode: int.paypal.mode,
          clientId: int.paypal.clientId || '',
          clientSecret: '',
          webhookId: int.paypal.webhookId || '',
        });

        setEmailForm({
          active: int.email.active,
          host: int.email.host || '',
          port: int.email.port || 587,
          secure: int.email.secure,
          user: int.email.user || '',
          pass: '',
          fromEmail: int.email.fromEmail || '',
          fromName: int.email.fromName || 'Sound Lab Beats',
        });

        setSmsForm({
          active: int.sms.active,
          accountSid: int.sms.accountSid || '',
          authToken: '',
          fromNumber: int.sms.fromNumber || '',
        });
      }
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      const msg =
        err instanceof ApiError
          ? `Error cargando integraciones (${err.status}): ${err.message}`
          : err instanceof Error
          ? err.message
          : String(err);
      onError(msg);
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    void loadData();
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleCopy = (text: string, keyName: string) => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedKey(keyName);
    setTimeout(() => {
      if (mountedRef.current) setCopiedKey(null);
    }, 2500);
    onNotify('Copiado al portapapeles');
  };

  const handleToggle = async (service: IntegrationServiceId) => {
    setTogglingService(service);
    try {
      const data = await apiFetch<{
        ok: boolean;
        active: boolean;
        integrations: MaskedIntegrationSettings;
      }>(`/api/owner/integrations/${service}/toggle`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (!mountedRef.current) return;
      setIntegrations(data.integrations);
      await loadData();
      onNotify(`Servicio ${service.toUpperCase()} ${data.active ? 'activado' : 'desactivado'}.`);
      if (onRefreshAll) await onRefreshAll();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      onError(msg);
    } finally {
      if (mountedRef.current) setTogglingService(null);
    }
  };

  const handleSave = async (service: IntegrationServiceId) => {
    setSavingService(service);
    let payload: Record<string, unknown> = {};

    if (service === 'wompi') {
      payload = { ...wompiForm };
      if (!wompiForm.privateKey.trim()) delete payload.privateKey;
      if (!wompiForm.integritySecret.trim()) delete payload.integritySecret;
      if (!wompiForm.eventsSecret.trim()) delete payload.eventsSecret;
    } else if (service === 'stripe') {
      payload = { ...stripeForm };
      if (!stripeForm.secretKey.trim()) delete payload.secretKey;
      if (!stripeForm.webhookSecret.trim()) delete payload.webhookSecret;
    } else if (service === 'paypal') {
      payload = { ...paypalForm };
      if (!paypalForm.clientSecret.trim()) delete payload.clientSecret;
    } else if (service === 'email') {
      payload = { ...emailForm };
      if (!emailForm.pass.trim()) delete payload.pass;
    } else if (service === 'sms') {
      payload = { ...smsForm };
      if (!smsForm.authToken.trim()) delete payload.authToken;
    }

    try {
      const data = await apiFetch<{
        ok: boolean;
        integrations: MaskedIntegrationSettings;
      }>(`/api/owner/integrations/${service}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      if (!mountedRef.current) return;
      setIntegrations(data.integrations);
      onNotify(`Credenciales de ${service.toUpperCase()} guardadas y encriptadas con éxito.`);
      await loadData();
      if (onRefreshAll) await onRefreshAll();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      onError(msg);
    } finally {
      if (mountedRef.current) setSavingService(null);
    }
  };

  const handleTest = async (service: IntegrationServiceId) => {
    setTestingService(service);
    let testPayload: Record<string, unknown> = {};

    if (service === 'wompi') {
      testPayload = {
        mode: wompiForm.mode,
        publicKey: wompiForm.publicKey,
        privateKey: wompiForm.privateKey,
      };
    } else if (service === 'stripe') {
      testPayload = {
        secretKey: stripeForm.secretKey,
      };
    } else if (service === 'paypal') {
      testPayload = {
        mode: paypalForm.mode,
        clientId: paypalForm.clientId,
        clientSecret: paypalForm.clientSecret,
      };
    } else if (service === 'email') {
      testPayload = {
        host: emailForm.host,
        port: Number(emailForm.port),
        secure: emailForm.secure,
        user: emailForm.user,
        pass: emailForm.pass,
        fromEmail: emailForm.fromEmail,
      };
    } else if (service === 'sms') {
      testPayload = {
        accountSid: smsForm.accountSid,
        authToken: smsForm.authToken,
        fromNumber: smsForm.fromNumber,
      };
    }

    try {
      const data = await apiFetch<{
        ok: boolean;
        message?: string;
        details?: Record<string, unknown>;
        integrations?: MaskedIntegrationSettings;
      }>(`/api/owner/integrations/${service}/test`, {
        method: 'POST',
        body: JSON.stringify(testPayload),
      });
      if (!mountedRef.current) return;
      if (data.integrations) {
        setIntegrations(data.integrations);
      }
      setTestResultModal({
        service: service.toUpperCase(),
        ok: Boolean(data.ok),
        message: data.message || (data.ok ? 'Prueba exitosa' : 'Prueba fallida'),
        details: data.details,
      });
      if (data.ok) {
        onNotify(`Prueba de ${service.toUpperCase()} exitosa.`);
      } else {
        onError(`Fallo en prueba de ${service.toUpperCase()}: ${data.message}`);
      }
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      const msg = err instanceof Error ? err.message : String(err);
      onError(msg);
      setTestResultModal({
        service: service.toUpperCase(),
        ok: false,
        message: msg,
      });
    } finally {
      if (mountedRef.current) setTestingService(null);
    }
  };

  const handleCreateManualBackup = async () => {
    setCreatingBackup(true);
    try {
      const data = await apiFetch<{
        backups?: DatabaseBackupInfo[];
        audit?: DataProtectionAuditReport;
      }>('/api/owner/backups/create', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (!mountedRef.current) return;
      setBackups(data.backups || []);
      if (data.audit) setAuditReport(data.audit);
      onNotify('Copia de seguridad verificada generada con éxito en data/backups/');
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      onError(msg);
    } finally {
      if (mountedRef.current) setCreatingBackup(false);
    }
  };

  const handleRunProtectionAudit = async () => {
    setRunningAudit(true);
    try {
      const data = await apiFetch<{
        audit: DataProtectionAuditReport;
        backups: DatabaseBackupInfo[];
      }>('/api/owner/data-protection/verify');
      if (!mountedRef.current) return;
      setAuditReport(data.audit);
      setBackups(data.backups || []);
      if (data.audit.ok) {
        onNotify('Verificación de integridad permanente completada: 100% protegido.');
      } else {
        onError('Verificación completada con observaciones de integridad.');
      }
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      if (mountedRef.current) setRunningAudit(false);
    }
  };

  const handleVerifyBackupSnapshot = async (fileName: string) => {
    setVerifyingBackupName(fileName);
    try {
      const data = await apiFetch<{ verification: BackupVerificationResult }>(
        '/api/owner/backups/verify',
        {
          method: 'POST',
          body: JSON.stringify({ fileName }),
        }
      );
      if (!mountedRef.current) return;
      setVerifiedSnapshotDetail(data.verification);
      if (data.verification.ok) {
        onNotify(`Copia "${fileName}" verificada y recuperable.`);
      } else {
        onError(`Copia "${fileName}" con errores: ${data.verification.errors.join(' ')}`);
      }
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      if (mountedRef.current) setVerifyingBackupName(null);
    }
  };

  const handleConfirmRestoreBackup = async () => {
    if (!restoreTargetFile) return;
    if (restoreConfirmationText.trim() !== 'RESTAURAR') {
      onError('Escribe exactamente RESTAURAR para confirmar la recuperación segura.');
      return;
    }
    setRestoringBackup(true);
    try {
      const data = await apiFetch<{
        ok: boolean;
        safetySnapshot: DatabaseBackupInfo;
        audit: DataProtectionAuditReport;
        backups: DatabaseBackupInfo[];
      }>('/api/owner/backups/restore', {
        method: 'POST',
        body: JSON.stringify({
          fileName: restoreTargetFile,
          confirmationText: restoreConfirmationText.trim(),
        }),
      });
      if (!mountedRef.current) return;
      setBackups(data.backups || []);
      if (data.audit) setAuditReport(data.audit);
      onNotify(
        `Copia "${restoreTargetFile}" restaurada con éxito. Respaldo preventivo creado: ${data.safetySnapshot.fileName}.`
      );
      setRestoreTargetFile(null);
      setRestoreConfirmationText('');
      await loadData();
      if (onRefreshAll) await onRefreshAll();
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      if (mountedRef.current) setRestoringBackup(false);
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="space-y-6">
      {/* Header with Protection Badge */}
      <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Sliders className="h-5 w-5 text-[#7C3AED]" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-white">
                Configuración de Integraciones y Servicios
              </h2>
            </div>
            <p className="text-xs text-[#94A3B8]">
              Panel exclusivo del propietario: conecta, configura, prueba y activa pasarelas de pago,
              correo SMTP, mensajería SMS y copias de seguridad permanentes.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300">
              <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <span>Protección de datos activa</span>
            </div>
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-[#CBD5E1] hover:text-white transition-colors cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Actualizar</span>
            </button>
          </div>
        </div>

        {/* Sub Navigation */}
        <div className="mt-5 flex flex-wrap items-center gap-1 border-t border-white/[0.06] pt-4">
          {[
            { id: 'pagos', label: 'Pasarelas de Pago', icon: CreditCard },
            { id: 'email', label: 'Correo SMTP & Recuperación', icon: Mail },
            { id: 'sms', label: 'Mensajería SMS (Twilio)', icon: Smartphone },
            { id: 'webhooks', label: 'Webhooks & Enlaces', icon: Activity },
            { id: 'backups', label: `Copias de Seguridad (${backups.length})`, icon: Database },
            { id: 'logs', label: `Historial de Eventos (${logs.length})`, icon: FileText },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = subSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubSection(tab.id as SubSection)}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#7C3AED] text-white shadow-sm'
                    : 'text-[#94A3B8] hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* SECTION 1: PASARELAS DE PAGO */}
      {subSection === 'pagos' && (
        <div className="space-y-6">
          {/* Status summary banner */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Wompi Card */}
            <div className={`rounded-xl border p-4 space-y-3 transition-colors ${
              integrations?.wompi.active
                ? 'border-emerald-500/30 bg-emerald-500/5'
                : 'border-white/[0.08] bg-[#111118]'
            }`}>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm text-white">Wompi Colombia</span>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${
                  integrations?.wompi.active
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-zinc-800 text-zinc-400'
                }`}>
                  {integrations?.wompi.active ? 'ACTIVO' : 'INACTIVO'}
                </span>
              </div>
              <p className="text-xs text-[#94A3B8]">
                Procesa pagos locales en COP (PSE, Tarjetas, Nequi, Bancolombia).
              </p>
              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/[0.06]">
                <span className="text-[#64748B]">Entorno: {integrations?.wompi.mode.toUpperCase()}</span>
                <span className={integrations?.wompi.isConfigured ? 'text-emerald-400' : 'text-amber-400'}>
                  {integrations?.wompi.isConfigured ? 'Credenciales listas' : 'Faltan llaves'}
                </span>
              </div>
            </div>

            {/* Stripe Card */}
            <div className={`rounded-xl border p-4 space-y-3 transition-colors ${
              integrations?.stripe.active
                ? 'border-emerald-500/30 bg-emerald-500/5'
                : 'border-white/[0.08] bg-[#111118]'
            }`}>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm text-white">Stripe</span>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${
                  integrations?.stripe.active
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-zinc-800 text-zinc-400'
                }`}>
                  {integrations?.stripe.active ? 'ACTIVO' : 'INACTIVO'}
                </span>
              </div>
              <p className="text-xs text-[#94A3B8]">
                Tarjetas internacionales y nacionales en COP, USD, EUR y MXN.
              </p>
              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/[0.06]">
                <span className="text-[#64748B]">Entorno: {integrations?.stripe.mode.toUpperCase()}</span>
                <span className={integrations?.stripe.isConfigured ? 'text-emerald-400' : 'text-amber-400'}>
                  {integrations?.stripe.isConfigured ? 'Credenciales listas' : 'Faltan llaves'}
                </span>
              </div>
            </div>

            {/* PayPal Card */}
            <div className={`rounded-xl border p-4 space-y-3 transition-colors ${
              integrations?.paypal.active
                ? 'border-emerald-500/30 bg-emerald-500/5'
                : 'border-white/[0.08] bg-[#111118]'
            }`}>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm text-white">PayPal</span>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${
                  integrations?.paypal.active
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-zinc-800 text-zinc-400'
                }`}>
                  {integrations?.paypal.active ? 'ACTIVO' : 'INACTIVO'}
                </span>
              </div>
              <p className="text-xs text-[#94A3B8]">
                Checkout internacional en USD, EUR y MXN, y retiros Payouts.
              </p>
              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/[0.06]">
                <span className="text-[#64748B]">Entorno: {integrations?.paypal.mode.toUpperCase()}</span>
                <span className={integrations?.paypal.isConfigured ? 'text-emerald-400' : 'text-amber-400'}>
                  {integrations?.paypal.isConfigured ? 'Credenciales listas' : 'Faltan llaves'}
                </span>
              </div>
            </div>
          </div>

          {/* Form 1: WOMPI COLOMBIA */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSave('wompi');
            }}
            autoComplete="off"
            className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-white">Wompi Colombia (Bancolombia)</h3>
                  {integrations?.wompi.hasPrivateKey && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-mono">
                      <Lock className="h-3 w-3" /> Llave privada encriptada
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#94A3B8]">
                  Pasarela preferida para Colombia (COP). Admite PSE, Nequi, Botón Bancolombia y Tarjetas.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleToggle('wompi')}
                  disabled={togglingService === 'wompi'}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    wompiForm.active
                      ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                      : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                  }`}
                >
                  <Power className="h-3.5 w-3.5" />
                  <span>{wompiForm.active ? 'Desactivar método' : 'Activar método'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#CBD5E1]">Entorno de operación</label>
                <select
                  value={wompiForm.mode}
                  onChange={(e) => setWompiForm({ ...wompiForm, mode: e.target.value as 'test' | 'live' })}
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                >
                  <option value="test">Sandbox / Pruebas (pub_test_... / prv_test_...)</option>
                  <option value="live">Producción / Real (pub_prod_... / prv_prod_...)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#CBD5E1]">Llave Pública (Public Key)</label>
                <input
                  type="text"
                  name="wompi_public_key"
                  autoComplete="off"
                  value={wompiForm.publicKey}
                  onChange={(e) => setWompiForm({ ...wompiForm, publicKey: e.target.value })}
                  placeholder="pub_test_... o pub_prod_..."
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white placeholder-[#64748B]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#CBD5E1]">Llave Privada (Private Key)</label>
                  {integrations?.wompi.hasPrivateKey && (
                    <span className="text-[10px] text-emerald-400">•••••••• Guardada en servidor</span>
                  )}
                </div>
                <input
                  type="password"
                  name="wompi_private_key"
                  autoComplete="new-password"
                  value={wompiForm.privateKey}
                  onChange={(e) => setWompiForm({ ...wompiForm, privateKey: e.target.value })}
                  placeholder={integrations?.wompi.hasPrivateKey ? 'Introduce nueva clave para cambiarla' : 'prv_test_... o prv_prod_...'}
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white placeholder-[#64748B]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#CBD5E1]">Secreto de Integridad</label>
                  {integrations?.wompi.hasIntegritySecret && (
                    <span className="text-[10px] text-emerald-400">•••••••• Guardado</span>
                  )}
                </div>
                <input
                  type="password"
                  name="wompi_integrity_secret"
                  autoComplete="new-password"
                  value={wompiForm.integritySecret}
                  onChange={(e) => setWompiForm({ ...wompiForm, integritySecret: e.target.value })}
                  placeholder={integrations?.wompi.hasIntegritySecret ? 'Introduce nuevo secreto para actualizar' : 'test_integrity_... o prod_integrity_...'}
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white placeholder-[#64748B]"
                />
              </div>

              <div className="space-y-1 md:col-span-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#CBD5E1]">Secreto de Eventos Webhook</label>
                  {integrations?.wompi.hasEventsSecret && (
                    <span className="text-[10px] text-emerald-400">•••••••• Guardado</span>
                  )}
                </div>
                <input
                  type="password"
                  name="wompi_events_secret"
                  autoComplete="new-password"
                  value={wompiForm.eventsSecret}
                  onChange={(e) => setWompiForm({ ...wompiForm, eventsSecret: e.target.value })}
                  placeholder={integrations?.wompi.hasEventsSecret ? 'Introduce nuevo secreto para actualizar' : 'test_events_... o prod_events_...'}
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white placeholder-[#64748B]"
                />
              </div>
            </div>

            {/* Actions & Last Test */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
              <div className="text-xs text-[#94A3B8]">
                {integrations?.wompi.lastTestedAt ? (
                  <span>
                    Última comprobación:{' '}
                    <span className={integrations.wompi.lastTestStatus === 'success' ? 'text-emerald-400' : 'text-rose-400'}>
                      {new Date(integrations.wompi.lastTestedAt).toLocaleString()} ({integrations.wompi.lastTestStatus})
                    </span>
                  </span>
                ) : (
                  <span>Sin comprobación reciente (se requiere prueba exitosa para activar)</span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleTest('wompi')}
                  disabled={testingService === 'wompi'}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-[#09090D] px-3.5 text-xs font-semibold text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <Activity className={`h-3.5 w-3.5 ${testingService === 'wompi' ? 'animate-spin' : ''}`} />
                  <span>Probar conexión con Wompi</span>
                </button>

                <button
                  type="submit"
                  disabled={savingService === 'wompi'}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#7C3AED] px-4 text-xs font-semibold text-white hover:bg-[#6D28D9] transition-colors cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Guardar credenciales</span>
                </button>
              </div>
            </div>
          </form>

          {/* Form 2: STRIPE */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSave('stripe');
            }}
            autoComplete="off"
            className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-white">Stripe</h3>
                  {integrations?.stripe.hasSecretKey && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-mono">
                      <Lock className="h-3 w-3" /> Clave secreta encriptada
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#94A3B8]">
                  Procesamiento global con tarjetas de crédito/débito en COP, MXN, USD y EUR.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleToggle('stripe')}
                  disabled={togglingService === 'stripe'}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    stripeForm.active
                      ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                      : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                  }`}
                >
                  <Power className="h-3.5 w-3.5" />
                  <span>{stripeForm.active ? 'Desactivar método' : 'Activar método'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#CBD5E1]">Entorno de operación</label>
                <select
                  value={stripeForm.mode}
                  onChange={(e) => setStripeForm({ ...stripeForm, mode: e.target.value as 'test' | 'live' })}
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                >
                  <option value="test">Test / Sandbox (pk_test_... / sk_test_...)</option>
                  <option value="live">Live / Producción (pk_live_... / sk_live_...)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#CBD5E1]">Publishable Key</label>
                <input
                  type="text"
                  name="stripe_publishable_key"
                  autoComplete="off"
                  value={stripeForm.publishableKey}
                  onChange={(e) => setStripeForm({ ...stripeForm, publishableKey: e.target.value })}
                  placeholder="pk_test_... o pk_live_..."
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white placeholder-[#64748B]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#CBD5E1]">Secret Key</label>
                  {integrations?.stripe.hasSecretKey && (
                    <span className="text-[10px] text-emerald-400">•••••••• Guardada en servidor</span>
                  )}
                </div>
                <input
                  type="password"
                  name="stripe_secret_key"
                  autoComplete="new-password"
                  value={stripeForm.secretKey}
                  onChange={(e) => setStripeForm({ ...stripeForm, secretKey: e.target.value })}
                  placeholder={integrations?.stripe.hasSecretKey ? 'Introduce nueva clave para cambiarla' : 'sk_test_... o sk_live_...'}
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white placeholder-[#64748B]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#CBD5E1]">Webhook Secret (whsec_...)</label>
                  {integrations?.stripe.hasWebhookSecret && (
                    <span className="text-[10px] text-emerald-400">•••••••• Guardado</span>
                  )}
                </div>
                <input
                  type="password"
                  name="stripe_webhook_secret"
                  autoComplete="new-password"
                  value={stripeForm.webhookSecret}
                  onChange={(e) => setStripeForm({ ...stripeForm, webhookSecret: e.target.value })}
                  placeholder={integrations?.stripe.hasWebhookSecret ? 'Introduce nuevo secreto para actualizar' : 'whsec_...'}
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white placeholder-[#64748B]"
                />
              </div>
            </div>

            {/* Actions & Last Test */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
              <div className="text-xs text-[#94A3B8]">
                {integrations?.stripe.lastTestedAt ? (
                  <span>
                    Última comprobación:{' '}
                    <span className={integrations.stripe.lastTestStatus === 'success' ? 'text-emerald-400' : 'text-rose-400'}>
                      {new Date(integrations.stripe.lastTestedAt).toLocaleString()} ({integrations.stripe.lastTestStatus})
                    </span>
                  </span>
                ) : (
                  <span>Sin comprobación reciente (se requiere prueba exitosa para activar)</span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleTest('stripe')}
                  disabled={testingService === 'stripe'}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-[#09090D] px-3.5 text-xs font-semibold text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <Activity className={`h-3.5 w-3.5 ${testingService === 'stripe' ? 'animate-spin' : ''}`} />
                  <span>Probar conexión con Stripe</span>
                </button>

                <button
                  type="submit"
                  disabled={savingService === 'stripe'}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#7C3AED] px-4 text-xs font-semibold text-white hover:bg-[#6D28D9] transition-colors cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Guardar credenciales</span>
                </button>
              </div>
            </div>
          </form>

          {/* Form 3: PAYPAL */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSave('paypal');
            }}
            autoComplete="off"
            className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-white">PayPal</h3>
                  {integrations?.paypal.hasClientSecret && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-mono">
                      <Lock className="h-3 w-3" /> Client Secret encriptado
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#94A3B8]">
                  Pagos internacionales y recepción de desembolsos / retiros automáticos vía PayPal Payouts.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleToggle('paypal')}
                  disabled={togglingService === 'paypal'}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    paypalForm.active
                      ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                      : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                  }`}
                >
                  <Power className="h-3.5 w-3.5" />
                  <span>{paypalForm.active ? 'Desactivar método' : 'Activar método'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#CBD5E1]">Entorno de operación</label>
                <select
                  value={paypalForm.mode}
                  onChange={(e) => setPaypalForm({ ...paypalForm, mode: e.target.value as 'sandbox' | 'live' })}
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                >
                  <option value="sandbox">Sandbox / Pruebas (api-m.sandbox.paypal.com)</option>
                  <option value="live">Live / Producción (api-m.paypal.com)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#CBD5E1]">Client ID</label>
                <input
                  type="text"
                  name="paypal_client_id"
                  autoComplete="off"
                  value={paypalForm.clientId}
                  onChange={(e) => setPaypalForm({ ...paypalForm, clientId: e.target.value })}
                  placeholder="Client ID generado en PayPal Developer Portal"
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white placeholder-[#64748B]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#CBD5E1]">Client Secret</label>
                  {integrations?.paypal.hasClientSecret && (
                    <span className="text-[10px] text-emerald-400">•••••••• Guardado en servidor</span>
                  )}
                </div>
                <input
                  type="password"
                  name="paypal_client_secret"
                  autoComplete="new-password"
                  value={paypalForm.clientSecret}
                  onChange={(e) => setPaypalForm({ ...paypalForm, clientSecret: e.target.value })}
                  placeholder={integrations?.paypal.hasClientSecret ? 'Introduce nuevo secreto para cambiarlo' : 'Client Secret de PayPal'}
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white placeholder-[#64748B]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#CBD5E1]">Webhook ID (Opcional)</label>
                <input
                  type="text"
                  name="paypal_webhook_id"
                  autoComplete="off"
                  value={paypalForm.webhookId}
                  onChange={(e) => setPaypalForm({ ...paypalForm, webhookId: e.target.value })}
                  placeholder="ID del webhook creado en PayPal"
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white placeholder-[#64748B]"
                />
              </div>
            </div>

            {/* Actions & Last Test */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
              <div className="text-xs text-[#94A3B8]">
                {integrations?.paypal.lastTestedAt ? (
                  <span>
                    Última comprobación:{' '}
                    <span className={integrations.paypal.lastTestStatus === 'success' ? 'text-emerald-400' : 'text-rose-400'}>
                      {new Date(integrations.paypal.lastTestedAt).toLocaleString()} ({integrations.paypal.lastTestStatus})
                    </span>
                  </span>
                ) : (
                  <span>Sin comprobación reciente (se requiere prueba exitosa para activar)</span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleTest('paypal')}
                  disabled={testingService === 'paypal'}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-[#09090D] px-3.5 text-xs font-semibold text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <Activity className={`h-3.5 w-3.5 ${testingService === 'paypal' ? 'animate-spin' : ''}`} />
                  <span>Probar conexión con PayPal</span>
                </button>

                <button
                  type="submit"
                  disabled={savingService === 'paypal'}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#7C3AED] px-4 text-xs font-semibold text-white hover:bg-[#6D28D9] transition-colors cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Guardar credenciales</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* SECTION 2: EMAIL SMTP & RECUPERACIÓN */}
      {subSection === 'email' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSave('email');
            }}
            autoComplete="off"
            className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Mail className="h-5 w-5 text-[#7C3AED]" />
                  <h3 className="text-base font-semibold text-white">Servidor de Correo Electrónico (SMTP)</h3>
                  {integrations?.email.hasPassword && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-mono">
                      <Lock className="h-3 w-3" /> Contraseña protegida
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#94A3B8]">
                  Motor real para el envío de correos de recuperación de contraseña ("¿Olvidaste tu contraseña?"),
                  verificación de cuentas, segundo factor de autenticación y confirmaciones de pedidos.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleToggle('email')}
                  disabled={togglingService === 'email'}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    emailForm.active
                      ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                      : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                  }`}
                >
                  <Power className="h-3.5 w-3.5" />
                  <span>{emailForm.active ? 'Desactivar servicio' : 'Activar servicio'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#CBD5E1]">Servidor SMTP (Host)</label>
                <input
                  type="text"
                  name="smtp_host"
                  autoComplete="off"
                  value={emailForm.host}
                  onChange={(e) => setEmailForm({ ...emailForm, host: e.target.value })}
                  placeholder="smtp.gmail.com / smtp.mailgun.org"
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white placeholder-[#64748B]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#CBD5E1]">Puerto</label>
                <input
                  type="number"
                  name="smtp_port"
                  autoComplete="off"
                  value={emailForm.port}
                  onChange={(e) => setEmailForm({ ...emailForm, port: Number(e.target.value) || 587 })}
                  placeholder="587 ó 465"
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#CBD5E1]">Seguridad TLS / SSL</label>
                <select
                  value={emailForm.secure ? 'true' : 'false'}
                  onChange={(e) => setEmailForm({ ...emailForm, secure: e.target.value === 'true' })}
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                >
                  <option value="false">STARTTLS (Puerto 587 - Recomendado)</option>
                  <option value="true">SSL Directo (Puerto 465)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#CBD5E1]">Usuario SMTP / Correo de envío</label>
                <input
                  type="text"
                  name="smtp_user"
                  autoComplete="username"
                  value={emailForm.user}
                  onChange={(e) => setEmailForm({ ...emailForm, user: e.target.value })}
                  placeholder="usuario@dominio.com"
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white placeholder-[#64748B]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#CBD5E1]">Contraseña de aplicación</label>
                  {integrations?.email.hasPassword && (
                    <span className="text-[10px] text-emerald-400">•••••••• Guardada</span>
                  )}
                </div>
                <input
                  type="password"
                  name="smtp_password"
                  autoComplete="new-password"
                  value={emailForm.pass}
                  onChange={(e) => setEmailForm({ ...emailForm, pass: e.target.value })}
                  placeholder={integrations?.email.hasPassword ? 'Introduce nueva contraseña para actualizar' : 'Contraseña o App Password'}
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white placeholder-[#64748B]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#CBD5E1]">Correo Remitente (From)</label>
                <input
                  type="email"
                  name="smtp_from_email"
                  autoComplete="email"
                  value={emailForm.fromEmail}
                  onChange={(e) => setEmailForm({ ...emailForm, fromEmail: e.target.value })}
                  placeholder="no-reply@soundlabbeats.com"
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white placeholder-[#64748B]"
                />
              </div>

              <div className="space-y-1 md:col-span-3">
                <label className="text-xs font-medium text-[#CBD5E1]">Nombre del Remitente</label>
                <input
                  type="text"
                  name="smtp_from_name"
                  autoComplete="off"
                  value={emailForm.fromName}
                  onChange={(e) => setEmailForm({ ...emailForm, fromName: e.target.value })}
                  placeholder="Sound Lab Beats"
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white placeholder-[#64748B]"
                />
              </div>
            </div>

            {/* Actions & Last Test */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
              <div className="text-xs text-[#94A3B8]">
                {integrations?.email.lastTestedAt ? (
                  <span>
                    Última comprobación:{' '}
                    <span className={integrations.email.lastTestStatus === 'success' ? 'text-emerald-400' : 'text-rose-400'}>
                      {new Date(integrations.email.lastTestedAt).toLocaleString()} ({integrations.email.lastTestStatus})
                    </span>
                  </span>
                ) : (
                  <span>Sin comprobación reciente (se requiere prueba exitosa para activar)</span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleTest('email')}
                  disabled={testingService === 'email'}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-[#09090D] px-3.5 text-xs font-semibold text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <Activity className={`h-3.5 w-3.5 ${testingService === 'email' ? 'animate-spin' : ''}`} />
                  <span>Probar conexión SMTP</span>
                </button>

                <button
                  type="submit"
                  disabled={savingService === 'email'}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#7C3AED] px-4 text-xs font-semibold text-white hover:bg-[#6D28D9] transition-colors cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Guardar configuración</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* SECTION 3: SMS TWILIO */}
      {subSection === 'sms' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSave('sms');
            }}
            autoComplete="off"
            className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Smartphone className="h-5 w-5 text-[#7C3AED]" />
                  <h3 className="text-base font-semibold text-white">Mensajería SMS (Twilio)</h3>
                  {integrations?.sms.hasAuthToken && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-mono">
                      <Lock className="h-3 w-3" /> Auth Token encriptado
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#94A3B8]">
                  Permite enviar códigos de verificación telefónica por SMS para recuperación de contraseñas y 2FA móvil.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleToggle('sms')}
                  disabled={togglingService === 'sms'}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    smsForm.active
                      ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                      : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                  }`}
                >
                  <Power className="h-3.5 w-3.5" />
                  <span>{smsForm.active ? 'Desactivar SMS' : 'Activar SMS'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#CBD5E1]">Account SID (Twilio)</label>
                <input
                  type="text"
                  name="twilio_account_sid"
                  autoComplete="username"
                  value={smsForm.accountSid}
                  onChange={(e) => setSmsForm({ ...smsForm, accountSid: e.target.value })}
                  placeholder="ACXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white placeholder-[#64748B]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#CBD5E1]">Auth Token</label>
                  {integrations?.sms.hasAuthToken && (
                    <span className="text-[10px] text-emerald-400">•••••••• Guardado</span>
                  )}
                </div>
                <input
                  type="password"
                  name="twilio_auth_token"
                  autoComplete="new-password"
                  value={smsForm.authToken}
                  onChange={(e) => setSmsForm({ ...smsForm, authToken: e.target.value })}
                  placeholder={integrations?.sms.hasAuthToken ? 'Introduce nuevo token para actualizar' : 'Auth Token de Twilio'}
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white placeholder-[#64748B]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#CBD5E1]">Número Remitente (From Number E.164)</label>
                <input
                  type="tel"
                  name="twilio_from_number"
                  autoComplete="tel"
                  value={smsForm.fromNumber}
                  onChange={(e) => setSmsForm({ ...smsForm, fromNumber: e.target.value })}
                  placeholder="+1234567890 o +57..."
                  className="w-full h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white placeholder-[#64748B]"
                />
              </div>
            </div>

            {/* Actions & Last Test */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
              <div className="text-xs text-[#94A3B8]">
                {integrations?.sms.lastTestedAt ? (
                  <span>
                    Última comprobación:{' '}
                    <span className={integrations.sms.lastTestStatus === 'success' ? 'text-emerald-400' : 'text-rose-400'}>
                      {new Date(integrations.sms.lastTestedAt).toLocaleString()} ({integrations.sms.lastTestStatus})
                    </span>
                  </span>
                ) : (
                  <span>Sin comprobación reciente (se requiere prueba exitosa para activar)</span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleTest('sms')}
                  disabled={testingService === 'sms'}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-[#09090D] px-3.5 text-xs font-semibold text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <Activity className={`h-3.5 w-3.5 ${testingService === 'sms' ? 'animate-spin' : ''}`} />
                  <span>Probar conexión con Twilio</span>
                </button>

                <button
                  type="submit"
                  disabled={savingService === 'sms'}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#7C3AED] px-4 text-xs font-semibold text-white hover:bg-[#6D28D9] transition-colors cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Guardar credenciales</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* SECTION 4: WEBHOOKS */}
      {subSection === 'webhooks' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-4">
            <div className="space-y-1 border-b border-white/[0.06] pb-3">
              <h3 className="text-sm font-semibold text-white">URLs de Webhook para Pasarelas de Pago</h3>
              <p className="text-xs text-[#94A3B8]">
                Copia y pega estas direcciones en los paneles de desarrollador de cada plataforma para recibir
                notificaciones automáticas de compras, pagos aprobados, rechazos y confirmaciones.
              </p>
            </div>

            <div className="space-y-3">
              {/* Wompi */}
              <div className="rounded-lg border border-white/[0.06] bg-[#09090D] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">Wompi Colombia Webhook</span>
                  <button
                    type="button"
                    onClick={() => handleCopy(webhooks.wompi, 'wompi')}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7C3AED] hover:text-[#9333EA] transition-colors cursor-pointer"
                  >
                    {copiedKey === 'wompi' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedKey === 'wompi' ? 'Copiado' : 'Copiar URL'}</span>
                  </button>
                </div>
                <p className="font-mono text-xs text-[#60A5FA] break-all select-all">{webhooks.wompi}</p>
                <p className="text-[11px] text-[#94A3B8]">
                  Eventos recibidos: <code className="text-white">transaction.updated</code> (firma validada con Secreto de Eventos).
                </p>
              </div>

              {/* Stripe */}
              <div className="rounded-lg border border-white/[0.06] bg-[#09090D] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">Stripe Webhook</span>
                  <button
                    type="button"
                    onClick={() => handleCopy(webhooks.stripe, 'stripe')}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7C3AED] hover:text-[#9333EA] transition-colors cursor-pointer"
                  >
                    {copiedKey === 'stripe' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedKey === 'stripe' ? 'Copiado' : 'Copiar URL'}</span>
                  </button>
                </div>
                <p className="font-mono text-xs text-[#60A5FA] break-all select-all">{webhooks.stripe}</p>
                <p className="text-[11px] text-[#94A3B8]">
                  Eventos recibidos: <code className="text-white">checkout.session.completed</code>, <code className="text-white">payment_intent.succeeded</code>.
                </p>
              </div>

              {/* PayPal */}
              <div className="rounded-lg border border-white/[0.06] bg-[#09090D] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">PayPal Webhook</span>
                  <button
                    type="button"
                    onClick={() => handleCopy(webhooks.paypal, 'paypal')}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7C3AED] hover:text-[#9333EA] transition-colors cursor-pointer"
                  >
                    {copiedKey === 'paypal' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedKey === 'paypal' ? 'Copiado' : 'Copiar URL'}</span>
                  </button>
                </div>
                <p className="font-mono text-xs text-[#60A5FA] break-all select-all">{webhooks.paypal}</p>
                <p className="text-[11px] text-[#94A3B8]">
                  Eventos recibidos: <code className="text-white">PAYMENT.CAPTURE.COMPLETED</code>, <code className="text-white">CHECKOUT.ORDER.APPROVED</code>.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 5: COPIAS DE SEGURIDAD (BACKUPS) & PROTECCIÓN PERMANENTE */}
      {subSection === 'backups' && (
        <div className="space-y-5">
          {/* Permanent Protection Card */}
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <ShieldCheck className="h-6 w-6 text-emerald-400 shrink-0" />
                <div>
                  <h3 className="text-sm font-semibold text-emerald-200">
                    Regla Permanente de Protección de Datos y Cuentas Existentes
                  </h3>
                  <p className="text-xs text-emerald-300/80 mt-0.5">
                    Bloqueo estricto contra eliminación o reemplazo de cuentas reales, cero cuentas ficticias/bots, preservación de archivos multimedia en{' '}
                    <code className="font-mono text-white">data/feed-media/</code> y respaldos verificados con SHA-256 en{' '}
                    <code className="font-mono text-white">data/backups/</code>.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleRunProtectionAudit}
                disabled={runningAudit}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-3.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30 transition-colors cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${runningAudit ? 'animate-spin' : ''}`} />
                <span>{runningAudit ? 'Verificando...' : 'Verificar integridad ahora'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-emerald-500/20 text-xs">
              <div>
                <span className="text-emerald-300/70 block">Base de datos</span>
                <span className="font-mono text-emerald-100 font-semibold">{protectionStatus.databasePath}</span>
              </div>
              <div>
                <span className="text-emerald-300/70 block">Copias verificadas</span>
                <span className="font-mono text-emerald-100 font-semibold">{backups.length} snapshots</span>
              </div>
              <div>
                <span className="text-emerald-300/70 block">Cuentas protegidas</span>
                <span className="font-mono text-emerald-100 font-semibold">
                  {auditReport ? `${auditReport.stats.totalUsers} cuentas reales` : '100% estricta'}
                </span>
              </div>
              <div>
                <span className="text-emerald-300/70 block">Bots / Ficticias</span>
                <span className="font-mono text-emerald-100 font-semibold">
                  {auditReport ? `${auditReport.stats.syntheticAccountsDetected} detectadas` : '0 (Prohibido)'}
                </span>
              </div>
            </div>

            {auditReport && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-emerald-500/20">
                {auditReport.checks.map((chk) => (
                  <div
                    key={chk.id}
                    className={`flex items-start gap-2 rounded-lg border p-2.5 text-xs ${
                      chk.ok
                        ? 'border-emerald-500/25 bg-[#0B1614]/80 text-emerald-100'
                        : 'border-amber-500/35 bg-amber-500/10 text-amber-100'
                    }`}
                  >
                    {chk.ok ? (
                      <CheckCircle className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold">{chk.label}</p>
                      <p className="text-[11px] opacity-80 mt-0.5">{chk.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {verifiedSnapshotDetail && (
            <div
              className={`rounded-xl border p-4 text-xs space-y-1.5 ${
                verifiedSnapshotDetail.ok
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100'
                  : 'border-rose-500/35 bg-rose-500/10 text-rose-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">
                  Verificación de copia: {verifiedSnapshotDetail.fileName}
                </span>
                <button
                  type="button"
                  onClick={() => setVerifiedSnapshotDetail(null)}
                  className="text-[11px] underline opacity-80 hover:opacity-100 cursor-pointer"
                >
                  Ocultar
                </button>
              </div>
              <p className="font-mono text-[11px] break-all">
                SHA-256: {verifiedSnapshotDetail.sha256}
              </p>
              <p className="text-[11px]">
                OWNER intacto: {verifiedSnapshotDetail.ownerIntact ? 'Sí' : 'No'} · Usuarios:{' '}
                {verifiedSnapshotDetail.userCount} · Vendedores: {verifiedSnapshotDetail.vendorCount} · Productos:{' '}
                {verifiedSnapshotDetail.productCount} · Feed/Reels: {verifiedSnapshotDetail.feedPostCount} · Archivos faltantes:{' '}
                {verifiedSnapshotDetail.missingMediaCount}
              </p>
              {verifiedSnapshotDetail.errors.length > 0 && (
                <p className="text-rose-300 font-semibold">
                  Errores: {verifiedSnapshotDetail.errors.join(' ')}
                </p>
              )}
            </div>
          )}

          {/* Backup Management */}
          <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-white">Historial de Copias de Seguridad (Snapshots)</h3>
                <p className="text-xs text-[#94A3B8]">
                  Respaldos verificables preservados en disco con suma SHA-256, recuento real y recuperación segura.
                </p>
              </div>

              <button
                type="button"
                onClick={handleCreateManualBackup}
                disabled={creatingBackup}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#7C3AED] px-4 text-xs font-semibold text-white hover:bg-[#6D28D9] transition-colors cursor-pointer"
              >
                <Database className={`h-3.5 w-3.5 ${creatingBackup ? 'animate-spin' : ''}`} />
                <span>Generar copia manual ahora</span>
              </button>
            </div>

            {backups.length === 0 ? (
              <p className="text-xs text-[#94A3B8] py-4 text-center">
                Aún no hay copias de seguridad registradas en data/backups/.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/[0.06] text-[#94A3B8]">
                    <tr>
                      <th className="py-2.5 px-3">Archivo Snapshot</th>
                      <th className="py-2.5 px-3">Tipo</th>
                      <th className="py-2.5 px-3">Integridad</th>
                      <th className="py-2.5 px-3">Tamaño</th>
                      <th className="py-2.5 px-3">Usuarios</th>
                      <th className="py-2.5 px-3">Vendedores</th>
                      <th className="py-2.5 px-3">Fecha y Hora</th>
                      <th className="py-2.5 px-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {backups.map((b) => (
                      <tr key={b.fileName} className="hover:bg-white/[0.02]">
                        <td className="py-2.5 px-3 font-mono text-white text-[11px]">
                          <div>{b.fileName}</div>
                          {b.sha256 && (
                            <div className="text-[10px] text-[#64748B]">
                              SHA-256: {b.sha256.slice(0, 14)}…
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                            b.isAutomatic
                              ? 'bg-blue-500/20 text-blue-300'
                              : 'bg-[#7C3AED]/20 text-[#DDD6FE]'
                          }`}>
                            {b.isAutomatic ? 'Automática' : 'Manual'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                            b.verified !== false
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}>
                            {b.verified !== false ? 'Verificada' : 'Revisar'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[#CBD5E1]">{formatBytes(b.sizeBytes)}</td>
                        <td className="py-2.5 px-3 font-mono text-emerald-400">{b.userCount}</td>
                        <td className="py-2.5 px-3 font-mono text-emerald-400">{b.vendorCount}</td>
                        <td className="py-2.5 px-3 text-[#94A3B8]">{new Date(b.createdAt).toLocaleString()}</td>
                        <td className="py-2.5 px-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void handleVerifyBackupSnapshot(b.fileName)}
                            disabled={verifyingBackupName === b.fileName}
                            className="inline-flex h-7 items-center rounded-md border border-white/15 bg-[#09090D] px-2.5 text-[11px] font-medium text-[#CBD5E1] hover:border-[#60A5FA] hover:text-white cursor-pointer"
                          >
                            {verifyingBackupName === b.fileName ? 'Validando...' : 'Verificar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRestoreTargetFile(b.fileName);
                              setRestoreConfirmationText('');
                            }}
                            className="inline-flex h-7 items-center rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                          >
                            Restaurar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {restoreTargetFile && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
              <div className="w-full max-w-md rounded-2xl border border-amber-500/30 bg-[#111118] p-6 space-y-4 shadow-2xl">
                <h4 className="font-display text-base font-semibold text-white">
                  Recuperación Segura de Base de Datos
                </h4>
                <p className="text-xs text-[#CBD5E1] leading-relaxed">
                  Vas a restaurar <span className="font-mono text-amber-300">{restoreTargetFile}</span>.
                  Antes de restaurar, el sistema verificará su suma SHA-256, creará automáticamente una copia de seguridad preventiva del estado actual y preservará todos los archivos multimedia existentes.
                </p>
                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                    Escribe <span className="font-mono text-white">RESTAURAR</span> para confirmar
                  </label>
                  <input
                    type="text"
                    value={restoreConfirmationText}
                    onChange={(e) => setRestoreConfirmationText(e.target.value)}
                    placeholder="RESTAURAR"
                    className="h-9 w-full rounded-lg border border-white/15 bg-[#09090D] px-3 font-mono text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRestoreTargetFile(null);
                      setRestoreConfirmationText('');
                    }}
                    className="h-9 rounded-lg border border-white/10 px-4 text-xs font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={restoringBackup || restoreConfirmationText.trim() !== 'RESTAURAR'}
                    onClick={() => void handleConfirmRestoreBackup()}
                    className="h-9 rounded-lg bg-amber-600 px-4 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50 cursor-pointer"
                  >
                    {restoringBackup ? 'Restaurando...' : 'Confirmar restauración'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 6: EVENT LOGS */}
      {subSection === 'logs' && (
        <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
            <div className="space-y-0.5">
              <h3 className="text-sm font-semibold text-white">Registro de Eventos de Integración</h3>
              <p className="text-xs text-[#94A3B8]">
                Auditoría en tiempo real de comprobaciones de conexión, actualizaciones de configuración y webhooks.
              </p>
            </div>
          </div>

          {logs.length === 0 ? (
            <p className="text-xs text-[#94A3B8] py-4 text-center">
              No hay eventos de integración registrados todavía.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/[0.06] text-[#94A3B8]">
                  <tr>
                    <th className="py-2.5 px-3">Fecha</th>
                    <th className="py-2.5 px-3">Servicio</th>
                    <th className="py-2.5 px-3">Acción</th>
                    <th className="py-2.5 px-3">Estado</th>
                    <th className="py-2.5 px-3">Mensaje</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {logs.slice(0, 50).map((log) => (
                    <tr key={log.id} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 px-3 text-[#94A3B8] text-[11px] whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-white uppercase text-[11px]">
                        {log.service}
                      </td>
                      <td className="py-2.5 px-3 text-[#CBD5E1] font-mono text-[11px]">
                        {log.action}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                          log.status === 'success'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : log.status === 'error'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-blue-500/20 text-blue-300'
                        }`}>
                          {log.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[#CBD5E1] text-[11px]">
                        {log.message}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TEST RESULT MODAL */}
      {testResultModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111118] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              {testResultModal.ok ? (
                <div className="rounded-full bg-emerald-500/20 p-2 text-emerald-400">
                  <CheckCircle className="h-6 w-6" />
                </div>
              ) : (
                <div className="rounded-full bg-rose-500/20 p-2 text-rose-400">
                  <AlertCircle className="h-6 w-6" />
                </div>
              )}
              <div>
                <h4 className="font-semibold text-white text-base">
                  Resultado de prueba · {testResultModal.service}
                </h4>
                <p className="text-xs text-[#94A3B8]">
                  {testResultModal.ok ? 'Conexión verificada exitosamente' : 'Fallo de verificación'}
                </p>
              </div>
            </div>

            <div className={`rounded-xl border p-3.5 text-xs ${
              testResultModal.ok
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
            }`}>
              <p className="leading-relaxed font-mono">{testResultModal.message}</p>
            </div>

            {testResultModal.details && Object.keys(testResultModal.details).length > 0 && (
              <div className="rounded-lg border border-white/[0.06] bg-[#09090D] p-3 space-y-1 font-mono text-[11px] text-[#CBD5E1]">
                <p className="text-[10px] text-[#64748B] font-sans">Detalles de la conexión:</p>
                {Object.entries(testResultModal.details).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-2">
                    <span className="text-[#94A3B8]">{k}:</span>
                    <span className="text-white truncate">{String(Array.isArray(v) ? v.join(', ') : v)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setTestResultModal(null)}
                className="h-9 rounded-lg bg-[#7C3AED] px-5 text-xs font-semibold text-white hover:bg-[#6D28D9] transition-colors cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
