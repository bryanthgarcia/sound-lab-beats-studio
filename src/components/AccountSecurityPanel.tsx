import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Monitor,
  Phone,
  QrCode,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type {
  AuthorizedSession,
  TwoFactorMethod,
  UserAccount,
  VendorProfile,
} from '../types';
import { apiFetch, setAuthToken } from '../utils/api';
import { resolveClientCommercialPrivileges } from '../utils/privileges';
import { ArtistBadge } from './ArtistBadge';

export const PHONE_COUNTRY_CODES = [
  { code: '+57', label: '+57 Colombia' },
  { code: '+52', label: '+52 México' },
  { code: '+1', label: '+1 EE.UU. / Canadá' },
  { code: '+34', label: '+34 España' },
  { code: '+54', label: '+54 Argentina' },
  { code: '+56', label: '+56 Chile' },
  { code: '+51', label: '+51 Perú' },
  { code: '+58', label: '+58 Venezuela' },
  { code: '+593', label: '+593 Ecuador' },
  { code: '+507', label: '+507 Panamá' },
  { code: '+55', label: '+55 Brasil' },
  { code: '+44', label: '+44 Reino Unido' },
];

interface AccountSecurityPanelProps {
  currentUser: UserAccount;
  vendorProfile: VendorProfile | null;
  onUserUpdated: (user: UserAccount) => void;
}

export const AccountSecurityPanel: React.FC<AccountSecurityPanelProps> = ({
  currentUser,
  vendorProfile,
  onUserUpdated,
}) => {
  const [capabilities, setCapabilities] = useState<{
    emailConfigured: boolean;
    smsConfigured: boolean;
    smsProvider: string;
  }>({
    emailConfigured: false,
    smsConfigured: false,
    smsProvider: 'twilio',
  });
  const [recoveryCodesRemaining, setRecoveryCodesRemaining] = useState<number>(0);
  const [sessions, setSessions] = useState<AuthorizedSession[]>([]);
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);

  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Email verification & change
  const [emailVerifyCode, setEmailVerifyCode] = useState('');
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [showChangeEmail, setShowChangeEmail] = useState(false);
  const [newEmailInput, setNewEmailInput] = useState('');
  const [changeEmailPassword, setChangeEmailPassword] = useState('');
  const [emailChangeStep, setEmailChangeStep] = useState<'request' | 'confirm'>('request');
  const [emailChangeCode, setEmailChangeCode] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);

  // Phone verification & change
  const [phoneCountryCode, setPhoneCountryCode] = useState(
    currentUser.phoneCountryCode || '+57'
  );
  const [phoneNumber, setPhoneNumber] = useState(currentUser.phoneNumber || '');
  const [phoneVerifyCode, setPhoneVerifyCode] = useState('');
  const [phoneVerifySent, setPhoneVerifySent] = useState(false);
  const [phoneCooldown, setPhoneCooldown] = useState(0);
  const [phoneChangePassword, setPhoneChangePassword] = useState('');
  const [showChangePhone, setShowChangePhone] = useState(false);
  const [phoneChangeStep, setPhoneChangeStep] = useState<'request' | 'confirm'>('request');
  const [phoneChangeCode, setPhoneChangeCode] = useState('');
  const [phoneBusy, setPhoneBusy] = useState(false);

  // Password & Sessions
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [sessionPassword, setSessionPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);

  // Two-Factor Auth (2FA)
  const [setupMethod, setSetupMethod] = useState<TwoFactorMethod>('totp');
  const [totpQrDataUrl, setTotpQrDataUrl] = useState<string | null>(null);
  const [totpSecret, setTotpSecret] = useState<string | null>(null);
  const [setupCodeSent, setSetupCodeSent] = useState(false);
  const [setupCooldown, setSetupCooldown] = useState(0);
  const [twoFaConfirmCode, setTwoFaConfirmCode] = useState('');
  const [newlyGeneratedCodes, setNewlyGeneratedCodes] = useState<string[] | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [regenPassword, setRegenPassword] = useState('');
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [disableCodeSent, setDisableCodeSent] = useState(false);
  const [twoFaBusy, setTwoFaBusy] = useState(false);

  const loadOverview = async () => {
    try {
      const res = await apiFetch<{
        user: UserAccount;
        capabilities: { emailConfigured: boolean; smsConfigured: boolean; smsProvider: string };
        recoveryCodesRemaining: number;
        sessions?: AuthorizedSession[];
      }>('/api/account/security/overview');
      setCapabilities(res.capabilities);
      setRecoveryCodesRemaining(res.recoveryCodesRemaining || 0);
      setSessions(res.sessions || []);
      onUserUpdated(res.user);
    } catch {
      // Ignore transient error
    }
  };

  useEffect(() => {
    loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser.id]);

  useEffect(() => {
    if (currentUser.phoneCountryCode) setPhoneCountryCode(currentUser.phoneCountryCode);
    if (currentUser.phoneNumber) setPhoneNumber(currentUser.phoneNumber);
  }, [currentUser.phoneCountryCode, currentUser.phoneNumber]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setEmailCooldown((v) => (v > 0 ? v - 1 : 0));
      setPhoneCooldown((v) => (v > 0 ? v - 1 : 0));
      setSetupCooldown((v) => (v > 0 ? v - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const flash = (ok: boolean, text: string) => {
    setNotice({ ok, text });
  };

  const privileges =
    currentUser.commercialPrivileges ||
    resolveClientCommercialPrivileges({
      role: currentUser.role,
      isOwnerAccount: currentUser.role === 'OWNER',
      paidPlanTier: vendorProfile?.paidPlanTier ?? currentUser.paidPlanTier,
      planTier: vendorProfile?.planTier ?? currentUser.planTier,
      manualBadgeTier: currentUser.manualBadgeTier ?? vendorProfile?.manualBadgeTier,
    });

  // 1. Email Handlers
  const handleSendEmailVerifyCode = async () => {
    setEmailBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; message?: string; resendAfterSec?: number }>(
        '/api/auth/send-verification',
        { method: 'POST' }
      );
      setEmailCooldown(res.resendAfterSec || 60);
      flash(true, res.message || 'Enviamos un código de 6 dígitos y enlace de verificación a tu correo.');
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'No fue posible enviar el correo.');
    } finally {
      setEmailBusy(false);
    }
  };

  const handleConfirmEmailCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; user: UserAccount }>(
        '/api/auth/verify-email-code',
        {
          method: 'POST',
          body: JSON.stringify({ code: emailVerifyCode }),
        }
      );
      onUserUpdated(res.user);
      setEmailVerifyCode('');
      flash(true, 'Tu correo electrónico fue verificado correctamente.');
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Código de correo inválido.');
    } finally {
      setEmailBusy(false);
    }
  };

  const handleRequestEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; message: string; resendAfterSec?: number }>(
        '/api/account/security/contact/request-change',
        {
          method: 'POST',
          body: JSON.stringify({
            type: 'email',
            newEmail: newEmailInput,
            currentPassword: changeEmailPassword,
          }),
        }
      );
      setEmailChangeStep('confirm');
      setEmailCooldown(res.resendAfterSec || 60);
      flash(true, res.message);
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'No fue posible iniciar el cambio de correo.');
    } finally {
      setEmailBusy(false);
    }
  };

  const handleConfirmEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; user: UserAccount; message: string }>(
        '/api/account/security/contact/confirm-change',
        {
          method: 'POST',
          body: JSON.stringify({ type: 'email', code: emailChangeCode }),
        }
      );
      onUserUpdated(res.user);
      setShowChangeEmail(false);
      setEmailChangeStep('request');
      setNewEmailInput('');
      setChangeEmailPassword('');
      setEmailChangeCode('');
      flash(true, res.message);
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'No se pudo confirmar el nuevo correo.');
    } finally {
      setEmailBusy(false);
    }
  };

  // 2. Phone Handlers
  const handleSendPhoneVerifyCode = async () => {
    setPhoneBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; message: string; resendAfterSec?: number }>(
        '/api/account/security/phone/send-code',
        {
          method: 'POST',
          body: JSON.stringify({ phoneCountryCode, phoneNumber }),
        }
      );
      setPhoneVerifySent(true);
      setPhoneCooldown(res.resendAfterSec || 60);
      flash(true, res.message);
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'No fue posible enviar el SMS.');
    } finally {
      setPhoneBusy(false);
    }
  };

  const handleConfirmPhoneVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; user: UserAccount; message: string }>(
        '/api/account/security/phone/verify',
        {
          method: 'POST',
          body: JSON.stringify({ code: phoneVerifyCode }),
        }
      );
      onUserUpdated(res.user);
      setPhoneVerifySent(false);
      setPhoneVerifyCode('');
      flash(true, res.message);
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Código SMS inválido.');
    } finally {
      setPhoneBusy(false);
    }
  };

  const handleRequestPhoneChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; message: string; resendAfterSec?: number }>(
        '/api/account/security/contact/request-change',
        {
          method: 'POST',
          body: JSON.stringify({
            type: 'sms',
            phoneCountryCode,
            phoneNumber,
            currentPassword: phoneChangePassword,
          }),
        }
      );
      setPhoneChangeStep('confirm');
      setPhoneCooldown(res.resendAfterSec || 60);
      flash(true, res.message);
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'No fue posible iniciar el cambio de teléfono.');
    } finally {
      setPhoneBusy(false);
    }
  };

  const handleConfirmPhoneChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; user: UserAccount; message: string }>(
        '/api/account/security/contact/confirm-change',
        {
          method: 'POST',
          body: JSON.stringify({ type: 'sms', code: phoneChangeCode }),
        }
      );
      onUserUpdated(res.user);
      setShowChangePhone(false);
      setPhoneChangeStep('request');
      setPhoneChangePassword('');
      setPhoneChangeCode('');
      flash(true, res.message);
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Código SMS inválido.');
    } finally {
      setPhoneBusy(false);
    }
  };

  // 3. Password & Sessions
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (newPassword !== confirmPassword) {
      flash(false, 'La nueva contraseña y su confirmación no coinciden.');
      return;
    }
    setPasswordBusy(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        token: string;
        user: UserAccount;
        message: string;
      }>('/api/account/security/password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword,
          revokeAllSessions: revokeOtherSessions,
        }),
      });
      setAuthToken(res.token);
      onUserUpdated(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      flash(true, res.message);
      void loadOverview();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Error cambiando la contraseña.');
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleRevokeAllSessions = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        token: string;
        user: UserAccount;
        sessions?: AuthorizedSession[];
        message: string;
      }>('/api/account/security/sessions/revoke', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: sessionPassword }),
      });
      setAuthToken(res.token);
      onUserUpdated(res.user);
      if (res.sessions) {
        setSessions(res.sessions);
      } else {
        void loadOverview();
      }
      setSessionPassword('');
      flash(true, res.message);
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'No se pudieron cerrar las sesiones.');
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleRevokeSingleSession = async (sessionId: string) => {
    setRevokingSessionId(sessionId);
    setNotice(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        sessions?: AuthorizedSession[];
        message: string;
      }>(`/api/account/security/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
      });
      if (res.sessions) {
        setSessions(res.sessions);
      } else {
        setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      }
      flash(true, res.message);
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'No se pudo cerrar esa sesión.');
    } finally {
      setRevokingSessionId(null);
    }
  };

  // 4. 2FA Setup, Recovery Codes & Disable
  const handleGenerateTotp = async () => {
    setTwoFaBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ secret: string; otpauthUrl: string; qrDataUrl: string }>(
        '/api/account/security/2fa/totp/setup',
        { method: 'POST' }
      );
      setTotpQrDataUrl(res.qrDataUrl);
      setTotpSecret(res.secret);
      setTwoFaConfirmCode('');
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'No fue posible generar el QR.');
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleSend2faSetupCode = async (method: 'email' | 'sms', purpose: 'enable' | 'disable') => {
    setTwoFaBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; message: string; resendAfterSec?: number }>(
        '/api/account/security/2fa/send-setup-code',
        {
          method: 'POST',
          body: JSON.stringify({ method, purpose }),
        }
      );
      if (purpose === 'disable') {
        setDisableCodeSent(true);
      } else {
        setSetupCodeSent(true);
      }
      setSetupCooldown(res.resendAfterSec || 60);
      flash(true, res.message);
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'No fue posible enviar el código 2FA.');
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleEnable2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setTwoFaBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        user: UserAccount;
        recoveryCodes: string[];
      }>('/api/account/security/2fa/enable', {
        method: 'POST',
        body: JSON.stringify({ method: setupMethod, code: twoFaConfirmCode }),
      });
      onUserUpdated(res.user);
      setNewlyGeneratedCodes(res.recoveryCodes);
      setRecoveryCodesRemaining(res.recoveryCodes.length);
      setTotpQrDataUrl(null);
      setTotpSecret(null);
      setSetupCodeSent(false);
      setTwoFaConfirmCode('');
      flash(true, 'Verificación en dos pasos activada. Guarda tus 8 códigos de respaldo.');
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Código inválido para activar 2FA.');
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleRegenerateCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    setTwoFaBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; recoveryCodes: string[] }>(
        '/api/account/security/2fa/recovery-codes/regenerate',
        {
          method: 'POST',
          body: JSON.stringify({ currentPassword: regenPassword }),
        }
      );
      setNewlyGeneratedCodes(res.recoveryCodes);
      setRecoveryCodesRemaining(res.recoveryCodes.length);
      setRegenPassword('');
      flash(true, 'Se generaron 8 nuevos códigos de respaldo. Los anteriores quedaron anulados.');
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'No se pudieron regenerar los códigos.');
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleDisable2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setTwoFaBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; user: UserAccount }>(
        '/api/account/security/2fa/disable',
        {
          method: 'POST',
          body: JSON.stringify({
            currentPassword: disablePassword,
            code: disableCode,
          }),
        }
      );
      onUserUpdated(res.user);
      setRecoveryCodesRemaining(0);
      setNewlyGeneratedCodes(null);
      setDisablePassword('');
      setDisableCode('');
      setDisableCodeSent(false);
      flash(true, 'Verificación en dos pasos desactivada.');
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'No se pudo desactivar el 2FA.');
    } finally {
      setTwoFaBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.06] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#7C3AED]/40 bg-[#7C3AED]/15 text-[#A78BFA]">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                Seguridad de cuenta y privilegios
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Verifica tu correo, vincula tu teléfono SMS, protege tus sesiones y activa 2FA opcional.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            {currentUser.twoFactorEnabled ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 font-medium text-emerald-300">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>2FA Activo ({currentUser.twoFactorMethod?.toUpperCase() || 'TOTP'})</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 font-medium text-amber-200">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                <span>2FA Opcional Inactivo</span>
              </span>
            )}
          </div>
        </div>

        {notice && (
          <div
            className={`rounded-lg border px-4 py-2.5 text-xs ${
              notice.ok
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Commercial Privileges & Collaborator Status */}
        <div className="rounded-xl border border-white/[0.08] bg-[#151522] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
              <span className="text-xs font-semibold text-white">
                Insignia de verificación y beneficios comerciales
              </span>
            </div>
            <ArtistBadge
              user={currentUser}
              vendor={vendorProfile}
              role={currentUser.role}
              planTier={vendorProfile?.planTier || currentUser.planTier}
              manualBadgeTier={currentUser.manualBadgeTier ?? vendorProfile?.manualBadgeTier}
              isOwnerAccount={currentUser.role === 'OWNER'}
              size="md"
              showLabel={true}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-lg border border-white/[0.06] bg-[#0D0D14] p-3">
              <span className="block text-[11px] text-[#94A3B8]">Nivel comercial activo</span>
              <span className="font-mono text-sm font-semibold text-white">
                {privileges.effectivePlanTier}
              </span>
              <span className="block text-[11px] text-[#60A5FA]">
                {privileges.isRubyBadge
                  ? 'Insignia RUBÍ · Básico + Pro + Enterprise (0% comisión)'
                  : privileges.isOfficialCollaborator
                  ? 'Colaborador de Sound Lab Beats (0% comisión)'
                  : privileges.privilegeSource === 'manual_badge'
                  ? 'Desbloqueado por insignia del Owner'
                  : privileges.privilegeSource === 'owner'
                  ? 'Exención Propietario (0% comisión)'
                  : `Comisión vigente: ${privileges.commissionRate}%`}
              </span>
            </div>

            <div className="rounded-lg border border-white/[0.06] bg-[#0D0D14] p-3">
              <span className="block text-[11px] text-[#94A3B8]">Plan pagado conservado</span>
              <span className="font-mono text-sm font-semibold text-white">
                {privileges.paidPlanTier}
              </span>
              <span className="block text-[11px] text-[#94A3B8]">
                Tu historial de compra real permanece protegido
              </span>
            </div>

            <div className="rounded-lg border border-white/[0.06] bg-[#0D0D14] p-3">
              <span className="block text-[11px] text-[#94A3B8]">Niveles desbloqueados</span>
              <span className="font-mono text-xs font-semibold text-emerald-300">
                {privileges.unlockedTiers.join(' · ')}
              </span>
              <span className="block text-[11px] text-[#94A3B8]">
                {privileges.isRubyBadge
                  ? 'Categoría especial RUBÍ activa sin cobro adicional'
                  : privileges.isOfficialCollaborator
                  ? 'Estatus oficial de Colaborador activo'
                  : 'Acceso comercial habilitado'}
              </span>
            </div>
          </div>
        </div>

        {/* Email & Phone Row */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Email Block */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0D0D14] p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Mail className="h-4 w-4 text-[#60A5FA] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-white">Correo electrónico</h3>
                  <p className="text-xs text-[#CBD5E1] truncate">{currentUser.email}</p>
                </div>
              </div>
              {currentUser.emailVerified ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-300 shrink-0">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Verificado
                </span>
              ) : (
                <span className="text-[11px] font-medium text-amber-300 shrink-0">
                  Sin verificar
                </span>
              )}
            </div>

            {!currentUser.emailVerified && (
              <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={emailBusy || emailCooldown > 0}
                    onClick={handleSendEmailVerifyCode}
                    className="h-8 rounded-lg bg-[#7C3AED] px-3 text-xs font-medium text-white hover:bg-[#6D28D9] disabled:opacity-50 cursor-pointer"
                  >
                    {emailCooldown > 0
                      ? `Reenviar en ${emailCooldown}s`
                      : 'Enviar código de 6 dígitos'}
                  </button>
                  {!capabilities.emailConfigured && (
                    <span className="text-[11px] text-amber-300">
                      Requiere SMTP configurado en el servidor
                    </span>
                  )}
                </div>
                <form onSubmit={handleConfirmEmailCode} className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={emailVerifyCode}
                    onChange={(e) => setEmailVerifyCode(e.target.value)}
                    placeholder="Código de 6 dígitos"
                    className="h-9 flex-1 rounded-lg border border-white/10 bg-[#141422] px-3 font-mono text-xs text-white focus:border-[#7C3AED] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={emailBusy}
                    className="h-9 rounded-lg border border-white/15 px-3 text-xs font-medium text-white hover:border-[#7C3AED] cursor-pointer"
                  >
                    Verificar
                  </button>
                </form>
              </div>
            )}

            <div className="pt-2 border-t border-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  setShowChangeEmail((v) => !v);
                  setEmailChangeStep('request');
                }}
                className="text-xs font-medium text-[#A78BFA] hover:underline cursor-pointer"
              >
                {showChangeEmail ? 'Cancelar cambio de correo' : 'Cambiar correo electrónico'}
              </button>

              {showChangeEmail && (
                <div className="mt-3 space-y-2.5">
                  {emailChangeStep === 'request' ? (
                    <form onSubmit={handleRequestEmailChange} className="space-y-2.5">
                      <input
                        type="email"
                        autoComplete="email"
                        required
                        value={newEmailInput}
                        onChange={(e) => setNewEmailInput(e.target.value)}
                        placeholder="Nuevo correo electrónico"
                        className="h-9 w-full rounded-lg border border-white/10 bg-[#141422] px-3 text-xs text-white"
                      />
                      <input
                        type="password"
                        autoComplete="current-password"
                        required
                        value={changeEmailPassword}
                        onChange={(e) => setChangeEmailPassword(e.target.value)}
                        placeholder="Contraseña actual para autorizar"
                        className="h-9 w-full rounded-lg border border-white/10 bg-[#141422] px-3 text-xs text-white"
                      />
                      <button
                        type="submit"
                        disabled={emailBusy}
                        className="h-9 w-full rounded-lg bg-[#7C3AED] text-xs font-medium text-white hover:bg-[#6D28D9] disabled:opacity-50 cursor-pointer"
                      >
                        {emailBusy ? 'Enviando código...' : 'Enviar código al nuevo correo'}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleConfirmEmailChange} className="space-y-2.5">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={emailChangeCode}
                        onChange={(e) => setEmailChangeCode(e.target.value)}
                        placeholder="Código de 6 dígitos recibido en el nuevo correo"
                        className="h-9 w-full rounded-lg border border-white/10 bg-[#141422] px-3 font-mono text-xs text-white"
                      />
                      <button
                        type="submit"
                        disabled={emailBusy}
                        className="h-9 w-full rounded-lg bg-emerald-600 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                      >
                        Confirmar cambio de correo
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Phone / SMS Block */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0D0D14] p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Phone className="h-4 w-4 text-[#A78BFA] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-white">Teléfono móvil (SMS)</h3>
                  <p className="text-xs font-mono text-[#CBD5E1] truncate">
                    {currentUser.phoneE164 || currentUser.contactPhone || 'Sin teléfono verificado'}
                  </p>
                </div>
              </div>
              {currentUser.phoneVerified ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-300 shrink-0">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Verificado
                </span>
              ) : (
                <span className="text-[11px] font-medium text-amber-300 shrink-0">
                  Sin verificar
                </span>
              )}
            </div>

            {!capabilities.smsConfigured && (
              <p className="text-[11px] text-amber-300/90 flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  El envío real de SMS requiere configurar credenciales de Twilio en el servidor.
                </span>
              </p>
            )}

            {!currentUser.phoneVerified ? (
              <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                <div className="grid grid-cols-12 gap-2">
                  <select
                    value={phoneCountryCode}
                    onChange={(e) => setPhoneCountryCode(e.target.value)}
                    aria-label="Indicativo de país"
                    className="col-span-5 h-9 rounded-lg border border-white/10 bg-[#141422] px-2 text-xs text-white"
                  >
                    {PHONE_COUNTRY_CODES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="tel"
                    autoComplete="tel-national"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="300 000 0000"
                    className="col-span-7 h-9 rounded-lg border border-white/10 bg-[#141422] px-3 font-mono text-xs text-white"
                  />
                </div>
                <button
                  type="button"
                  disabled={phoneBusy || phoneCooldown > 0 || !phoneNumber.trim()}
                  onClick={handleSendPhoneVerifyCode}
                  className="h-8 rounded-lg bg-[#7C3AED] px-3 text-xs font-medium text-white hover:bg-[#6D28D9] disabled:opacity-50 cursor-pointer"
                >
                  {phoneCooldown > 0
                    ? `Reenviar SMS en ${phoneCooldown}s`
                    : 'Enviar código SMS de verificación'}
                </button>
                {phoneVerifySent && (
                  <form onSubmit={handleConfirmPhoneVerify} className="flex items-center gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={phoneVerifyCode}
                      onChange={(e) => setPhoneVerifyCode(e.target.value)}
                      placeholder="Código SMS (6 dígitos)"
                      className="h-9 flex-1 rounded-lg border border-white/10 bg-[#141422] px-3 font-mono text-xs text-white"
                    />
                    <button
                      type="submit"
                      disabled={phoneBusy}
                      className="h-9 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
                    >
                      Verificar SMS
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <div className="pt-2 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => {
                    setShowChangePhone((v) => !v);
                    setPhoneChangeStep('request');
                  }}
                  className="text-xs font-medium text-[#A78BFA] hover:underline cursor-pointer"
                >
                  {showChangePhone ? 'Cancelar cambio de teléfono' : 'Cambiar número telefónico'}
                </button>

                {showChangePhone && (
                  <div className="mt-3 space-y-2.5">
                    {phoneChangeStep === 'request' ? (
                      <form onSubmit={handleRequestPhoneChange} className="space-y-2.5">
                        <div className="grid grid-cols-12 gap-2">
                          <select
                            value={phoneCountryCode}
                            onChange={(e) => setPhoneCountryCode(e.target.value)}
                            className="col-span-5 h-9 rounded-lg border border-white/10 bg-[#141422] px-2 text-xs text-white"
                          >
                            {PHONE_COUNTRY_CODES.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                          <input
                            type="tel"
                            autoComplete="tel-national"
                            required
                            value={phoneNumber}
                            onChange={(e) => setPhoneNumber(e.target.value)}
                            placeholder="Nuevo número"
                            className="col-span-7 h-9 rounded-lg border border-white/10 bg-[#141422] px-3 font-mono text-xs text-white"
                          />
                        </div>
                        <input
                          type="password"
                          autoComplete="current-password"
                          required
                          value={phoneChangePassword}
                          onChange={(e) => setPhoneChangePassword(e.target.value)}
                          placeholder="Contraseña actual para autorizar"
                          className="h-9 w-full rounded-lg border border-white/10 bg-[#141422] px-3 text-xs text-white"
                        />
                        <button
                          type="submit"
                          disabled={phoneBusy}
                          className="h-9 w-full rounded-lg bg-[#7C3AED] text-xs font-medium text-white hover:bg-[#6D28D9] cursor-pointer"
                        >
                          Enviar código SMS al nuevo número
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={handleConfirmPhoneChange} className="space-y-2.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          required
                          value={phoneChangeCode}
                          onChange={(e) => setPhoneChangeCode(e.target.value)}
                          placeholder="Código SMS de 6 dígitos"
                          className="h-9 w-full rounded-lg border border-white/10 bg-[#141422] px-3 font-mono text-xs text-white"
                        />
                        <button
                          type="submit"
                          disabled={phoneBusy}
                          className="h-9 w-full rounded-lg bg-emerald-600 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
                        >
                          Confirmar nuevo teléfono
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Password & Session Control */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form
            onSubmit={handleChangePassword}
            className="rounded-xl border border-white/[0.08] bg-[#0D0D14] p-4 space-y-3"
          >
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-white">Cambiar contraseña</h3>
            </div>
            <input
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Contraseña actual"
              className="h-9 w-full rounded-lg border border-white/10 bg-[#141422] px-3 text-xs text-white"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={currentUser.role === 'OWNER' ? 10 : 8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Nueva contraseña (mín. 8 + letra y número)"
                className="h-9 w-full rounded-lg border border-white/10 bg-[#141422] px-3 text-xs text-white"
              />
              <input
                type="password"
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirmar nueva contraseña"
                className="h-9 w-full rounded-lg border border-white/10 bg-[#141422] px-3 text-xs text-white"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
              <input
                type="checkbox"
                checked={revokeOtherSessions}
                onChange={(e) => setRevokeOtherSessions(e.target.checked)}
                className="accent-[#7C3AED]"
              />
              <span>Cerrar todas las demás sesiones activas al guardar</span>
            </label>
            <button
              type="submit"
              disabled={passwordBusy}
              className="h-9 rounded-lg bg-[#7C3AED] px-4 text-xs font-medium text-white hover:bg-[#6D28D9] disabled:opacity-50 cursor-pointer"
            >
              {passwordBusy ? 'Actualizando...' : 'Actualizar contraseña'}
            </button>
          </form>

          <form
            onSubmit={handleRevokeAllSessions}
            className="rounded-xl border border-white/[0.08] bg-[#0D0D14] p-4 flex flex-col justify-between space-y-3"
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <LogOut className="h-4 w-4 text-rose-300" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-white">
                  Cerrar todas mis sesiones activas
                </h3>
              </div>
              <p className="text-xs text-[#94A3B8] leading-relaxed">
                Invalida de inmediato cualquier sesión iniciada en otros navegadores o teléfonos, manteniendo únicamente esta ventana actual.
              </p>
            </div>
            <div className="space-y-2.5">
              <input
                type="password"
                autoComplete="current-password"
                required
                value={sessionPassword}
                onChange={(e) => setSessionPassword(e.target.value)}
                placeholder="Confirma tu contraseña actual"
                className="h-9 w-full rounded-lg border border-white/10 bg-[#141422] px-3 text-xs text-white"
              />
              <button
                type="submit"
                disabled={passwordBusy}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-4 text-xs font-medium text-rose-200 hover:bg-rose-500/25 cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cerrar todas las sesiones anteriores</span>
              </button>
            </div>
          </form>
        </div>

        {/* Authorized Devices & Active Sessions */}
        <div className="rounded-xl border border-white/[0.08] bg-[#0D0D14] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Monitor className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Dispositivos y sesiones autorizadas ({sessions.length})
                </h3>
                <p className="text-[11px] text-[#94A3B8]">
                  Supervisa los navegadores o equipos con sesión iniciada y cierra el acceso de cualquier dispositivo individual.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-white/10 px-2.5 text-[11px] text-[#CBD5E1] hover:border-[#7C3AED] hover:text-white cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>Actualizar</span>
            </button>
          </div>

          {sessions.length === 0 ? (
            <p className="text-xs text-[#94A3B8]">
              Tu sesión actual es la única registrada hasta el momento.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {sessions.map((ses) => (
                <div
                  key={ses.id}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-medium text-white">
                        {ses.deviceName}
                      </span>
                      {ses.current ? (
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                          Sesión actual
                        </span>
                      ) : (
                        <span className="text-[10px] text-[#94A3B8]">
                          Otro dispositivo
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#94A3B8] font-mono truncate">
                      IP: {ses.ip} · Última actividad:{' '}
                      {ses.lastActiveAt.replace('T', ' ').slice(0, 16)} UTC
                    </p>
                  </div>

                  {!ses.current && (
                    <button
                      type="button"
                      disabled={revokingSessionId === ses.id}
                      onClick={() => void handleRevokeSingleSession(ses.id)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 text-[11px] font-medium text-rose-200 hover:bg-rose-500/20 disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      <LogOut className="h-3 w-3" aria-hidden="true" />
                      <span>
                        {revokingSessionId === ses.id ? 'Cerrando...' : 'Cerrar sesión'}
                      </span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Two-Factor Authentication (Optional for ALL users) */}
        <div className="rounded-xl border border-[#7C3AED]/30 bg-[#141222] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Smartphone className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  Verificación en dos pasos (2FA opcional)
                </h3>
                <p className="text-xs text-[#94A3B8]">
                  Disponible para compradores, vendedores, administradores y propietario mediante App autenticadora (QR), Correo o SMS.
                </p>
              </div>
            </div>
            {currentUser.twoFactorEnabled && (
              <span className="font-mono text-xs text-[#CBD5E1]">
                Códigos de respaldo restantes: {recoveryCodesRemaining}
              </span>
            )}
          </div>

          {newlyGeneratedCodes && (
            <div className="rounded-xl border border-emerald-500/40 bg-[#0A1815] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-emerald-300">
                  Guarda tus 8 códigos de recuperación de un solo uso (se muestran una sola vez):
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(newlyGeneratedCodes.join('\n')).catch(() => {});
                    setCopiedCodes(true);
                    setTimeout(() => setCopiedCodes(false), 2500);
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-500/40 px-2.5 text-[11px] text-emerald-200 hover:bg-emerald-500/20 cursor-pointer"
                >
                  {copiedCodes ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedCodes ? 'Copiados' : 'Copiar códigos'}</span>
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {newlyGeneratedCodes.map((code) => (
                  <div
                    key={code}
                    className="rounded-md border border-emerald-500/25 bg-[#09090D] px-2.5 py-1.5 text-center font-mono text-xs text-white"
                  >
                    {code}
                  </div>
                ))}
              </div>
            </div>
          )}

          {!currentUser.twoFactorEnabled ? (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2 rounded-lg border border-white/10 bg-[#09090D] p-1">
                {[
                  { id: 'totp', label: 'App autenticadora (QR)' },
                  { id: 'email', label: 'Correo electrónico' },
                  { id: 'sms', label: 'Teléfono SMS' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setSetupMethod(opt.id as TwoFactorMethod);
                      setSetupCodeSent(false);
                      setTwoFaConfirmCode('');
                    }}
                    className={`h-9 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                      setupMethod === opt.id
                        ? 'bg-[#7C3AED] text-white'
                        : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {setupMethod === 'totp' && (
                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={twoFaBusy}
                    onClick={handleGenerateTotp}
                    className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#7C3AED]/50 bg-[#1B1630] px-4 text-xs font-medium text-white hover:bg-[#7C3AED]/30 cursor-pointer"
                  >
                    <QrCode className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
                    <span>{totpQrDataUrl ? 'Regenerar código QR' : 'Generar código QR para mi app'}</span>
                  </button>

                  {totpQrDataUrl && (
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 rounded-xl border border-white/10 bg-[#0D0D14] p-4">
                      <img
                        src={totpQrDataUrl}
                        alt="Código QR para Google Authenticator o Authy"
                        className="h-40 w-40 rounded-lg bg-white p-1.5 shrink-0"
                      />
                      <div className="space-y-2 text-xs text-[#CBD5E1] min-w-0">
                        <p className="font-medium text-white">
                          1. Escanea este QR en Google Authenticator, Authy o Microsoft Authenticator.
                        </p>
                        {totpSecret && (
                          <p className="text-[11px] text-[#94A3B8] break-all">
                            Clave manual: <span className="font-mono text-white">{totpSecret}</span>
                          </p>
                        )}
                        <p className="text-[11px] text-[#94A3B8]">
                          2. Ingresa abajo el código de 6 dígitos que muestra la aplicación para confirmar.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {setupMethod === 'email' && (
                <div className="space-y-2 text-xs text-[#CBD5E1]">
                  <p>
                    Recibirás un código de 6 dígitos en <strong className="text-white">{currentUser.email}</strong> cada vez que inicies sesión.
                  </p>
                  <button
                    type="button"
                    disabled={twoFaBusy || setupCooldown > 0 || !currentUser.emailVerified}
                    onClick={() => handleSend2faSetupCode('email', 'enable')}
                    className="h-9 rounded-lg border border-[#7C3AED]/50 bg-[#1B1630] px-4 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
                  >
                    {setupCooldown > 0
                      ? `Reenviar en ${setupCooldown}s`
                      : 'Enviar código de prueba al correo'}
                  </button>
                  {!currentUser.emailVerified && (
                    <p className="text-[11px] text-amber-300">
                      Verifica primero tu correo electrónico en el bloque superior.
                    </p>
                  )}
                </div>
              )}

              {setupMethod === 'sms' && (
                <div className="space-y-2 text-xs text-[#CBD5E1]">
                  <p>
                    Recibirás un SMS en tu teléfono verificado ({currentUser.phoneE164 || 'sin verificar'}).
                  </p>
                  <button
                    type="button"
                    disabled={twoFaBusy || setupCooldown > 0 || !currentUser.phoneVerified}
                    onClick={() => handleSend2faSetupCode('sms', 'enable')}
                    className="h-9 rounded-lg border border-[#7C3AED]/50 bg-[#1B1630] px-4 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
                  >
                    {setupCooldown > 0
                      ? `Reenviar SMS en ${setupCooldown}s`
                      : 'Enviar código SMS de activación'}
                  </button>
                  {!currentUser.phoneVerified && (
                    <p className="text-[11px] text-amber-300">
                      Primero agrega y verifica tu número telefónico vía SMS arriba.
                    </p>
                  )}
                </div>
              )}

              {(totpQrDataUrl || setupCodeSent) && (
                <form onSubmit={handleEnable2fa} className="flex flex-wrap items-center gap-2.5 pt-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={twoFaConfirmCode}
                    onChange={(e) => setTwoFaConfirmCode(e.target.value)}
                    placeholder="Código de 6 dígitos"
                    className="h-10 w-48 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-sm tracking-widest text-white"
                  />
                  <button
                    type="submit"
                    disabled={twoFaBusy}
                    className="h-10 rounded-lg bg-emerald-600 px-5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                  >
                    {twoFaBusy ? 'Activando...' : 'Confirmar y activar 2FA'}
                  </button>
                </form>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-white/[0.08]">
              <form onSubmit={handleRegenerateCodes} className="space-y-2.5 rounded-lg border border-white/10 bg-[#0D0D14] p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <RefreshCw className="h-3.5 w-3.5 text-[#60A5FA]" aria-hidden="true" />
                  <span>Regenerar códigos de recuperación</span>
                </div>
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={regenPassword}
                  onChange={(e) => setRegenPassword(e.target.value)}
                  placeholder="Contraseña actual"
                  className="h-9 w-full rounded-lg border border-white/10 bg-[#141422] px-3 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={twoFaBusy}
                  className="h-9 rounded-lg border border-white/15 px-3 text-xs font-medium text-white hover:border-[#7C3AED] cursor-pointer"
                >
                  Generar 8 códigos nuevos
                </button>
              </form>

              <form onSubmit={handleDisable2fa} className="space-y-2.5 rounded-lg border border-rose-500/25 bg-[#150E14] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-rose-200">Desactivar 2FA</span>
                  {(currentUser.twoFactorMethod === 'email' ||
                    currentUser.twoFactorMethod === 'sms') && (
                    <button
                      type="button"
                      disabled={twoFaBusy || setupCooldown > 0}
                      onClick={() =>
                        handleSend2faSetupCode(
                          currentUser.twoFactorMethod as 'email' | 'sms',
                          'disable'
                        )
                      }
                      className="text-[11px] text-[#A78BFA] hover:underline cursor-pointer"
                    >
                      {disableCodeSent
                        ? 'Código enviado'
                        : `Enviar código por ${currentUser.twoFactorMethod}`}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    value={disablePassword}
                    onChange={(e) => setDisablePassword(e.target.value)}
                    placeholder="Contraseña actual"
                    className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                  />
                  <input
                    type="text"
                    required
                    value={disableCode}
                    onChange={(e) => setDisableCode(e.target.value)}
                    placeholder="Código 2FA o respaldo"
                    className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={twoFaBusy}
                  className="h-9 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 text-xs font-medium text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                >
                  Desactivar verificación en dos pasos
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
