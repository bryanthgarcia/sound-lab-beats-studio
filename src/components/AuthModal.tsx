import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  KeyRound,
  Mail,
  Phone,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import type {
  GenreItem,
  TwoFactorMethod,
  UserAccount,
  VendorApplication,
  VendorProfile,
} from '../types';
import { ApiError, apiFetch, setAuthToken } from '../utils/api';
import { PHONE_COUNTRY_CODES } from './AccountSecurityPanel';
import { CountrySelectOptions } from './CountrySelectOptions';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  genres: GenreItem[];
  onAuthSuccess: (payload: {
    user: UserAccount;
    vendor: VendorProfile | null;
    pendingApplication: VendorApplication | null;
  }) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  genres,
  onAuthSuccess,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'recovery'>('login');

  // Login & 2FA state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [twoFactorChallengeToken, setTwoFactorChallengeToken] = useState<string | null>(null);
  const [twoFactorMethod, setTwoFactorMethod] = useState<TwoFactorMethod>('totp');
  const [twoFactorMaskedTarget, setTwoFactorMaskedTarget] = useState<string | null>(null);
  const [twoFactorResendCooldown, setTwoFactorResendCooldown] = useState(0);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [ownerSetupMode, setOwnerSetupMode] = useState(false);
  const [ownerSetupPassword, setOwnerSetupPassword] = useState('');
  const [ownerSetupConfirm, setOwnerSetupConfirm] = useState('');

  // Registration state
  const [name, setName] = useState('');
  const [artistAlias, setArtistAlias] = useState('');
  const [country, setCountry] = useState('Colombia');
  const [city, setCity] = useState('Medellín');
  const [regPhoneCountryCode, setRegPhoneCountryCode] = useState('+57');
  const [regPhoneNumber, setRegPhoneNumber] = useState('');
  const [requestSeller, setRequestSeller] = useState(false);
  const [specialty, setSpecialty] = useState('');
  const [selectedGenres, setSelectedGenres] = useState<string[]>(['Reggaetón']);
  const [bio, setBio] = useState('');
  const [accountProfileType, setAccountProfileType] = useState<'comprador' | 'artista'>('comprador');

  // Recovery capabilities & state
  const [capabilities, setCapabilities] = useState<{
    emailConfigured: boolean;
    smsConfigured: boolean;
  }>({ emailConfigured: true, smsConfigured: false });
  const [recoveryChannel, setRecoveryChannel] = useState<'email' | 'sms' | 'alternative'>('email');
  const [recoveryStep, setRecoveryStep] = useState<'identify' | 'verify-code' | 'new-password' | 'admin-token'>('identify');
  const [recIdentifier, setRecIdentifier] = useState('');
  const [recPhoneCountryCode, setRecPhoneCountryCode] = useState('+57');
  const [recOtpCode, setRecOtpCode] = useState('');
  const [recCooldown, setRecCooldown] = useState(0);
  const [resetSessionToken, setResetSessionToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [adminRecoveryToken, setAdminRecoveryToken] = useState('');

  // Alternative Identity Verification Request state
  const [altIdentifier, setAltIdentifier] = useState('');
  const [altNewEmail, setAltNewEmail] = useState('');
  const [altNewPhoneCode, setAltNewPhoneCode] = useState('+57');
  const [altNewPhone, setAltNewPhone] = useState('');
  const [altJoinedDate, setAltJoinedDate] = useState('');
  const [altLocationInfo, setAltLocationInfo] = useState('');
  const [altEvidence, setAltEvidence] = useState('');
  const [altNotes, setAltNotes] = useState('');
  const [altSubmittedId, setAltSubmittedId] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    apiFetch<{ emailConfigured: boolean; smsConfigured: boolean }>(
      '/api/auth/security-capabilities'
    )
      .then((res) => setCapabilities(res))
      .catch(() => {});
  }, [isOpen]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setRecCooldown((v) => (v > 0 ? v - 1 : 0));
      setTwoFactorResendCooldown((v) => (v > 0 ? v - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  if (!isOpen) return null;

  const resetSpecialSteps = () => {
    setTwoFactorChallengeToken(null);
    setTwoFactorCode('');
    setTwoFactorMaskedTarget(null);
    setTwoFactorResendCooldown(0);
    setOwnerSetupMode(false);
    setOwnerSetupPassword('');
    setOwnerSetupConfirm('');
  };

  const resetRecoveryState = () => {
    setRecoveryStep('identify');
    setRecOtpCode('');
    setResetSessionToken('');
    setNewPassword('');
    setConfirmNewPassword('');
    setAltSubmittedId(null);
  };

  const toggleGenre = (genreName: string) => {
    setSelectedGenres((prev) =>
      prev.includes(genreName)
        ? prev.filter((g) => g !== genreName)
        : prev.length < 6
        ? [...prev, genreName]
        : prev
    );
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const data = await apiFetch<{
        token?: string;
        user?: UserAccount;
        vendor?: VendorProfile | null;
        pendingApplication?: VendorApplication | null;
        requiresTwoFactor?: boolean;
        method?: TwoFactorMethod;
        maskedTarget?: string;
        resendAfterSec?: number;
        challengeToken?: string;
        message?: string;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });

      if (data.requiresTwoFactor && data.challengeToken) {
        setTwoFactorChallengeToken(data.challengeToken);
        setTwoFactorMethod(data.method || 'totp');
        setTwoFactorMaskedTarget(data.maskedTarget || null);
        setTwoFactorResendCooldown(data.resendAfterSec || 0);
        setInfoMsg(
          data.message ||
            'Ingresa el código de verificación de 6 dígitos o uno de tus códigos de recuperación.'
        );
        return;
      }

      if (data.token && data.user) {
        setAuthToken(data.token);
        onAuthSuccess({
          user: data.user,
          vendor: data.vendor || null,
          pendingApplication: data.pendingApplication || null,
        });
        resetSpecialSteps();
        onClose();
      }
    } catch (err) {
      if (err instanceof ApiError && err.payload?.requiresOwnerSetup) {
        setOwnerSetupMode(true);
        setInfoMsg(
          'Primer acceso detectado: define una contraseña segura de al menos 10 caracteres para activar esta cuenta.'
        );
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Error al iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendTwoFactor = async () => {
    if (!twoFactorChallengeToken) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      const data = await apiFetch<{
        ok: boolean;
        resendAfterSec?: number;
        message?: string;
      }>('/api/auth/login-2fa/resend', {
        method: 'POST',
        body: JSON.stringify({ challengeToken: twoFactorChallengeToken }),
      });
      setTwoFactorResendCooldown(data.resendAfterSec || 60);
      setInfoMsg(data.message || 'Nuevo código de verificación enviado.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No fue posible reenviar el código.');
    } finally {
      setLoading(false);
    }
  };

  const handleTwoFactorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!twoFactorChallengeToken) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      const data = await apiFetch<{
        token: string;
        user: UserAccount;
        vendor: VendorProfile | null;
        pendingApplication: VendorApplication | null;
      }>('/api/auth/login-2fa', {
        method: 'POST',
        body: JSON.stringify({
          challengeToken: twoFactorChallengeToken,
          code: twoFactorCode,
        }),
      });
      setAuthToken(data.token);
      onAuthSuccess({
        user: data.user,
        vendor: data.vendor,
        pendingApplication: data.pendingApplication,
      });
      resetSpecialSteps();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Código 2FA inválido.');
    } finally {
      setLoading(false);
    }
  };

  const handleOwnerInitialSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (ownerSetupPassword !== ownerSetupConfirm) {
      setErrorMsg('Las contraseñas no coinciden.');
      return;
    }
    if (ownerSetupPassword.length < 10) {
      setErrorMsg('Define una contraseña de al menos 10 caracteres.');
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<{
        token: string;
        user: UserAccount;
        vendor: VendorProfile | null;
        pendingApplication: VendorApplication | null;
      }>('/api/auth/owner-claim', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password: ownerSetupPassword,
        }),
      });
      setAuthToken(data.token);
      onAuthSuccess({
        user: data.user,
        vendor: data.vendor,
        pendingApplication: data.pendingApplication,
      });
      resetSpecialSteps();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No fue posible activar la cuenta.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const data = await apiFetch<{
        token: string;
        user: UserAccount;
        vendor: VendorProfile | null;
        pendingApplication: VendorApplication | null;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name,
          artistAlias: artistAlias || name,
          email,
          password,
          country,
          city,
          phoneCountryCode: regPhoneNumber.trim() ? regPhoneCountryCode : '',
          phoneNumber: regPhoneNumber.trim(),
          requestSeller,
          specialty,
          genres: selectedGenres,
          bio,
          accountProfileType,
        }),
      });
      setAuthToken(data.token);
      onAuthSuccess({
        user: data.user,
        vendor: data.vendor,
        pendingApplication: data.pendingApplication,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al crear la cuenta.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendRecoveryOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const data = await apiFetch<{
        ok: boolean;
        resendAfterSec?: number;
        message: string;
      }>('/api/auth/recovery/send-code', {
        method: 'POST',
        body: JSON.stringify({
          method: recoveryChannel === 'sms' ? 'sms' : 'email',
          identifier: recIdentifier.trim(),
          phoneCountryCode: recPhoneCountryCode,
        }),
      });
      setRecCooldown(data.resendAfterSec || 60);
      setInfoMsg(data.message);
      setRecoveryStep('verify-code');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No fue posible enviar el código de recuperación.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyRecoveryOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const data = await apiFetch<{ ok: boolean; resetSessionToken: string }>(
        '/api/auth/recovery/verify-code',
        {
          method: 'POST',
          body: JSON.stringify({
            method: recoveryChannel === 'sms' ? 'sms' : 'email',
            identifier: recIdentifier.trim(),
            phoneCountryCode: recPhoneCountryCode,
            code: recOtpCode.trim(),
          }),
        }
      );
      setResetSessionToken(data.resetSessionToken);
      setInfoMsg('Código verificado. Define ahora tu nueva contraseña segura.');
      setRecoveryStep('new-password');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Código inválido o expirado.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmNewRecoveryPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (newPassword !== confirmNewPassword) {
      setErrorMsg('Las contraseñas no coinciden.');
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<{ ok: boolean; message: string }>(
        '/api/auth/recovery/reset-password',
        {
          method: 'POST',
          body: JSON.stringify({
            resetSessionToken,
            newPassword,
            confirmPassword: confirmNewPassword,
            revokeAllSessions: revokeOtherSessions,
          }),
        }
      );
      resetRecoveryState();
      setMode('login');
      setInfoMsg(data.message);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No fue posible actualizar la contraseña.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitAlternativeRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const data = await apiFetch<{ ok: boolean; requestId: string; message: string }>(
        '/api/auth/recovery/alternative-request',
        {
          method: 'POST',
          body: JSON.stringify({
            accountIdentifier: altIdentifier,
            newContactEmail: altNewEmail,
            newPhoneCountryCode: altNewPhoneCode,
            newPhoneNumber: altNewPhone,
            approxJoinedDate: altJoinedDate,
            locationInfo: altLocationInfo,
            verificationEvidence: altEvidence,
            additionalNotes: altNotes,
          }),
        }
      );
      setAltSubmittedId(data.requestId);
      setInfoMsg(data.message);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No fue posible registrar la solicitud de recuperación.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmAdminApprovedToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (newPassword !== confirmNewPassword) {
      setErrorMsg('Las contraseñas no coinciden.');
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<{ ok: boolean; message: string }>(
        '/api/auth/reset-password',
        {
          method: 'POST',
          body: JSON.stringify({
            token: adminRecoveryToken.trim(),
            newPassword,
          }),
        }
      );
      setAdminRecoveryToken('');
      resetRecoveryState();
      setMode('login');
      setInfoMsg(data.message);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Token de recuperación inválido o expirado.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="relative w-full max-w-lg rounded-2xl border border-white/10 bg-[#111118] p-6 sm:p-8 shadow-2xl max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={() => {
            resetSpecialSteps();
            onClose();
          }}
          aria-label="Cerrar ventana de acceso"
          className="absolute right-4 top-4 inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/5 hover:text-white cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="space-y-1.5 mb-6">
          <h2 id="auth-modal-title" className="font-display text-2xl font-semibold text-white">
            {mode === 'login'
              ? 'Inicia sesión en Sound Lab Beats'
              : mode === 'register'
              ? 'Crear cuenta en Sound Lab Beats'
              : 'Recuperar acceso a tu cuenta'}
          </h2>
          <p className="text-sm text-[#94A3B8]">
            {mode === 'recovery'
              ? 'Verifica tu identidad mediante correo, teléfono SMS o solicitud revisada por el equipo.'
              : 'Compra productos musicales o solicita autorización como vendedor verificado.'}
          </p>
        </div>

        {/* Mode Switch */}
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#09090D] p-1 border border-white/[0.08] mb-6">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg(null);
              setInfoMsg(null);
              resetSpecialSteps();
            }}
            className={`h-9 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-[#1A1A26] text-white'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMsg(null);
              setInfoMsg(null);
              resetSpecialSteps();
            }}
            className={`h-9 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-[#1A1A26] text-white'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            Registrarse
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('recovery');
              setErrorMsg(null);
              setInfoMsg(null);
              resetSpecialSteps();
            }}
            className={`h-9 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              mode === 'recovery'
                ? 'bg-[#1A1A26] text-white'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            Recuperar
          </button>
        </div>

        {errorMsg && (
          <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}
        {infoMsg && (
          <div className="mb-4 rounded-lg border border-[#60A5FA]/30 bg-[#121C2E] px-3.5 py-2.5 text-xs text-[#BFDBFE]">
            {infoMsg}
          </div>
        )}

        {/* 2FA Login Step (TOTP / Email / SMS + Single-use recovery code) */}
        {mode === 'login' && twoFactorChallengeToken && (
          <form onSubmit={handleTwoFactorSubmit} className="space-y-4">
            <div className="flex items-center justify-between gap-2 text-xs text-[#60A5FA] font-medium">
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>
                  Verificación en dos pasos (
                  {twoFactorMethod === 'sms'
                    ? 'SMS'
                    : twoFactorMethod === 'email'
                    ? 'Correo'
                    : 'App Autenticadora'}
                  )
                </span>
              </span>
              {twoFactorMaskedTarget && (
                <span className="font-mono text-[11px] text-[#CBD5E1]">
                  {twoFactorMaskedTarget}
                </span>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Código de 6 dígitos o código de recuperación (XXXX-XXXX)
              </label>
              <input
                type="text"
                required
                autoFocus
                value={twoFactorCode}
                onChange={(e) => setTwoFactorCode(e.target.value)}
                placeholder="123456"
                className="h-11 w-full rounded-lg border border-white/10 bg-[#09090D] px-3.5 font-mono text-sm tracking-widest text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
              />
            </div>

            {(twoFactorMethod === 'email' || twoFactorMethod === 'sms') && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={loading || twoFactorResendCooldown > 0}
                  onClick={handleResendTwoFactor}
                  className="text-xs font-medium text-[#A78BFA] hover:underline disabled:opacity-50 cursor-pointer"
                >
                  {twoFactorResendCooldown > 0
                    ? `Reenviar código en ${twoFactorResendCooldown}s`
                    : 'Reenviar código de verificación'}
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetSpecialSteps}
                className="h-11 rounded-lg border border-white/10 px-4 text-xs font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
              >
                Volver
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex-1 h-11 rounded-lg bg-[#7C3AED] text-sm font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {loading ? 'Verificando código...' : 'Confirmar y entrar'}
              </button>
            </div>
          </form>
        )}

        {mode === 'login' && ownerSetupMode && !twoFactorChallengeToken && (
          <form onSubmit={handleOwnerInitialSetupSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Contraseña inicial segura (mín. 10 caracteres)
              </label>
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={10}
                value={ownerSetupPassword}
                onChange={(e) => setOwnerSetupPassword(e.target.value)}
                placeholder="••••••••••••"
                className="h-11 w-full rounded-lg border border-white/10 bg-[#09090D] px-3.5 text-sm text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Confirmar contraseña
              </label>
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={10}
                value={ownerSetupConfirm}
                onChange={(e) => setOwnerSetupConfirm(e.target.value)}
                placeholder="••••••••••••"
                className="h-11 w-full rounded-lg border border-white/10 bg-[#09090D] px-3.5 text-sm text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetSpecialSteps}
                className="h-11 rounded-lg border border-white/10 px-4 text-xs font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex-1 h-11 rounded-lg bg-[#7C3AED] text-sm font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {loading ? 'Activando...' : 'Configurar y acceder'}
              </button>
            </div>
          </form>
        )}

        {mode === 'login' && !twoFactorChallengeToken && !ownerSetupMode && (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Correo electrónico
              </label>
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tucorreo@ejemplo.com"
                className="h-11 w-full rounded-lg border border-white/10 bg-[#09090D] px-3.5 text-sm text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-[#CBD5E1]">
                  Contraseña
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setMode('recovery');
                    setRecIdentifier(email);
                    setErrorMsg(null);
                    setInfoMsg(null);
                    resetRecoveryState();
                  }}
                  className="text-xs font-medium text-[#A78BFA] hover:text-[#C4B5FD] hover:underline cursor-pointer"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </div>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="h-11 w-full rounded-lg border border-white/10 bg-[#09090D] px-3.5 text-sm text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-lg bg-[#7C3AED] text-sm font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {loading ? 'Verificando...' : 'Entrar a mi cuenta'}
            </button>
          </form>
        )}

        {mode === 'register' && (
          <form onSubmit={handleRegisterSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                  Nombre completo
                </label>
                <input
                  type="text"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Daniel Ospina"
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                  Nombre artístico / productor
                </label>
                <input
                  type="text"
                  autoComplete="nickname"
                  value={artistAlias}
                  onChange={(e) => setArtistAlias(e.target.value)}
                  placeholder="Ospina Sound"
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                  Correo electrónico
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="daniel@estudio.co"
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                  Contraseña (mín. 8 + letra y número)
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Ej: Estudio2026"
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Teléfono móvil de recuperación (opcional)
              </label>
              <div className="grid grid-cols-12 gap-2">
                <select
                  value={regPhoneCountryCode}
                  onChange={(e) => setRegPhoneCountryCode(e.target.value)}
                  aria-label="Indicativo de país"
                  className="col-span-5 h-10 rounded-lg border border-white/10 bg-[#09090D] px-2.5 text-xs text-white focus:border-[#7C3AED] focus:outline-none"
                >
                  {PHONE_COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  type="tel"
                  value={regPhoneNumber}
                  onChange={(e) => setRegPhoneNumber(e.target.value)}
                  placeholder="300 000 0000"
                  className="col-span-7 h-10 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-sm text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                  País
                </label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                >
                  <CountrySelectOptions showDefaultCurrency />
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                  Ciudad
                </label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Medellín"
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Tipo de perfil público inicial
              </label>
              <select
                value={accountProfileType}
                onChange={(e) =>
                  setAccountProfileType(e.target.value as 'comprador' | 'artista')
                }
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white focus:border-[#7C3AED] focus:outline-none"
              >
                <option value="comprador">Cuenta de comprador / oyente</option>
                <option value="artista">Cuenta de artista / creador musical</option>
              </select>
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border border-white/[0.08] bg-[#151520] p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={requestSeller}
                onChange={(e) => setRequestSeller(e.target.checked)}
                className="mt-0.5 accent-[#7C3AED]"
              />
              <span className="text-xs text-[#E2E8F0] leading-relaxed">
                Solicitar autorización para vender mis productos y servicios musicales (requiere aprobación del propietario).
              </span>
            </label>

            {requestSeller && (
              <div className="space-y-3 rounded-xl border border-[#7C3AED]/30 bg-[#141221] p-4">
                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                    Especialidad musical
                  </label>
                  <input
                    type="text"
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    placeholder="Beats urbanos, Letras, Mezcla y Master"
                    className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white focus:border-[#7C3AED] focus:outline-none"
                  />
                </div>

                <div>
                  <span className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                    Géneros que trabajas (máx. 6)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {genres.slice(0, 12).map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => toggleGenre(g.name)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium border transition-colors cursor-pointer ${
                          selectedGenres.includes(g.name)
                            ? 'border-[#7C3AED] bg-[#7C3AED]/25 text-white'
                            : 'border-white/10 bg-[#09090D] text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        {g.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                    Biografía corta
                  </label>
                  <textarea
                    rows={2}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Describe tu experiencia y estilo musical..."
                    className="w-full rounded-lg border border-white/10 bg-[#09090D] p-2.5 text-xs text-white focus:border-[#7C3AED] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-lg bg-[#7C3AED] text-sm font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {loading ? 'Registrando...' : 'Crear cuenta'}
            </button>
          </form>
        )}

        {/* REAL 3-PATH ACCOUNT RECOVERY FLOW */}
        {mode === 'recovery' && (
          <div className="space-y-4">
            {/* Channel Selector */}
            <div className="grid grid-cols-3 gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setRecoveryChannel('email');
                  setErrorMsg(null);
                  setInfoMsg(null);
                  resetRecoveryState();
                }}
                className={`flex flex-col items-center gap-1 rounded-xl border p-2.5 text-center cursor-pointer transition-colors ${
                  recoveryChannel === 'email'
                    ? 'border-[#7C3AED] bg-[#7C3AED]/20 text-white'
                    : 'border-white/10 bg-[#0D0D14] text-[#94A3B8] hover:text-white'
                }`}
              >
                <Mail className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
                <span className="font-medium leading-tight">Correo</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setRecoveryChannel('sms');
                  setErrorMsg(null);
                  setInfoMsg(null);
                  resetRecoveryState();
                }}
                className={`flex flex-col items-center gap-1 rounded-xl border p-2.5 text-center cursor-pointer transition-colors ${
                  recoveryChannel === 'sms'
                    ? 'border-[#7C3AED] bg-[#7C3AED]/20 text-white'
                    : 'border-white/10 bg-[#0D0D14] text-[#94A3B8] hover:text-white'
                }`}
              >
                <Phone className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
                <span className="font-medium leading-tight">Teléfono / SMS</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setRecoveryChannel('alternative');
                  setErrorMsg(null);
                  setInfoMsg(null);
                  resetRecoveryState();
                }}
                className={`flex flex-col items-center gap-1 rounded-xl border p-2.5 text-center cursor-pointer transition-colors ${
                  recoveryChannel === 'alternative'
                    ? 'border-[#7C3AED] bg-[#7C3AED]/20 text-white'
                    : 'border-white/10 bg-[#0D0D14] text-[#94A3B8] hover:text-white'
                }`}
              >
                <HelpCircle className="h-4 w-4 text-amber-300" aria-hidden="true" />
                <span className="font-medium leading-tight">Sin acceso</span>
              </button>
            </div>

            {/* Channel Notice when SMTP or SMS is not configured on server */}
            {recoveryChannel === 'email' && !capabilities.emailConfigured && (
              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  El correo SMTP del servidor aún no está configurado. Si tienes teléfono registrado o perdiste acceso, usa la pestaña Teléfono / SMS o Sin acceso.
                </span>
              </div>
            )}

            {recoveryChannel === 'sms' && !capabilities.smsConfigured && (
              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  El servicio SMS (Twilio) aún no está configurado en el servidor. Utiliza recuperación por correo o la verificación alternativa.
                </span>
              </div>
            )}

            {/* Path 1 & 2: Email OTP or SMS OTP */}
            {(recoveryChannel === 'email' || recoveryChannel === 'sms') && (
              <>
                {recoveryStep === 'identify' && (
                  <form onSubmit={handleSendRecoveryOtp} className="space-y-4">
                    {recoveryChannel === 'email' ? (
                      <div>
                        <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                          Correo electrónico registrado
                        </label>
                        <input
                          type="email"
                          required
                          value={recIdentifier}
                          onChange={(e) => setRecIdentifier(e.target.value)}
                          placeholder="tucorreo@ejemplo.com"
                          className="h-11 w-full rounded-lg border border-white/10 bg-[#09090D] px-3.5 text-sm text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                          Teléfono móvil registrado
                        </label>
                        <div className="grid grid-cols-12 gap-2">
                          <select
                            value={recPhoneCountryCode}
                            onChange={(e) => setRecPhoneCountryCode(e.target.value)}
                            className="col-span-5 h-11 rounded-lg border border-white/10 bg-[#09090D] px-2 text-xs text-white"
                          >
                            {PHONE_COUNTRY_CODES.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                          <input
                            type="tel"
                            required
                            value={recIdentifier}
                            onChange={(e) => setRecIdentifier(e.target.value)}
                            placeholder="300 000 0000"
                            className="col-span-7 h-11 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-sm text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                          />
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#7C3AED] text-sm font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      <KeyRound className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {loading
                          ? 'Enviando código...'
                          : recoveryChannel === 'sms'
                          ? 'Enviar código de 6 dígitos por SMS'
                          : 'Enviar código de 6 dígitos al correo'}
                      </span>
                    </button>
                  </form>
                )}

                {recoveryStep === 'verify-code' && (
                  <form onSubmit={handleVerifyRecoveryOtp} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                        Código de verificación de 6 dígitos
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        autoFocus
                        value={recOtpCode}
                        onChange={(e) => setRecOtpCode(e.target.value)}
                        placeholder="000000"
                        className="h-11 w-full rounded-lg border border-white/10 bg-[#09090D] px-3.5 font-mono text-base tracking-[0.35em] text-white text-center placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => setRecoveryStep('identify')}
                        className="text-[#94A3B8] hover:text-white cursor-pointer"
                      >
                        Cambiar {recoveryChannel === 'sms' ? 'teléfono' : 'correo'}
                      </button>
                      <button
                        type="button"
                        disabled={loading || recCooldown > 0}
                        onClick={handleSendRecoveryOtp}
                        className="font-medium text-[#A78BFA] hover:underline disabled:opacity-50 cursor-pointer"
                      >
                        {recCooldown > 0 ? `Reenviar en ${recCooldown}s` : 'Reenviar código'}
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full h-11 rounded-lg bg-[#7C3AED] text-sm font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 cursor-pointer"
                    >
                      {loading ? 'Validando código...' : 'Validar código de recuperación'}
                    </button>
                  </form>
                )}

                {recoveryStep === 'new-password' && (
                  <form onSubmit={handleConfirmNewRecoveryPassword} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                        Nueva contraseña segura (mín. 8 caracteres, letra y número)
                      </label>
                      <input
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="••••••••••"
                        className="h-11 w-full rounded-lg border border-white/10 bg-[#09090D] px-3.5 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                        Confirmar nueva contraseña
                      </label>
                      <input
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        placeholder="••••••••••"
                        className="h-11 w-full rounded-lg border border-white/10 bg-[#09090D] px-3.5 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={revokeOtherSessions}
                        onChange={(e) => setRevokeOtherSessions(e.target.checked)}
                        className="accent-[#7C3AED]"
                      />
                      <span>Cerrar todas las sesiones anteriores por seguridad</span>
                    </label>
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full h-11 rounded-lg bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 cursor-pointer"
                    >
                      {loading ? 'Guardando...' : 'Restablecer contraseña'}
                    </button>
                  </form>
                )}
              </>
            )}

            {/* Path 3: No access to Email OR Phone -> Alternative Verification Request OR Approved Admin Token */}
            {recoveryChannel === 'alternative' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs border-b border-white/[0.08] pb-2">
                  <span className="text-[#CBD5E1] font-medium">
                    {recoveryStep === 'admin-token'
                      ? 'Canjear token aprobado por soporte'
                      : 'Verificación de identidad sin correo ni teléfono'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setRecoveryStep(recoveryStep === 'admin-token' ? 'identify' : 'admin-token')
                    }
                    className="text-[#A78BFA] hover:underline cursor-pointer"
                  >
                    {recoveryStep === 'admin-token'
                      ? 'Enviar nueva solicitud'
                      : 'Ya recibí mi token aprobado'}
                  </button>
                </div>

                {recoveryStep === 'admin-token' ? (
                  <form onSubmit={handleConfirmAdminApprovedToken} className="space-y-3">
                    <input
                      type="text"
                      required
                      value={adminRecoveryToken}
                      onChange={(e) => setAdminRecoveryToken(e.target.value)}
                      placeholder="Pega el token enviado a tu nuevo correo"
                      className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white"
                    />
                    <input
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Nueva contraseña (mín. 8 + letra y número)"
                      className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white"
                    />
                    <input
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Confirmar nueva contraseña"
                      className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white"
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full h-10 rounded-lg bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
                    >
                      {loading ? 'Activando acceso...' : 'Guardar nueva contraseña'}
                    </button>
                  </form>
                ) : altSubmittedId ? (
                  <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-center space-y-2">
                    <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto" />
                    <p className="text-sm font-semibold text-white">
                      Solicitud registrada (#{altSubmittedId})
                    </p>
                    <p className="text-xs text-[#CBD5E1]">
                      El equipo de Sound Lab Beats verificará tus datos no públicos y enviará el acceso seguro a <strong className="text-white">{altNewEmail}</strong> si es aprobada.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitAlternativeRecovery} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-[#CBD5E1] mb-1">
                          Correo anterior o @alias de la cuenta
                        </label>
                        <input
                          type="text"
                          required
                          value={altIdentifier}
                          onChange={(e) => setAltIdentifier(e.target.value)}
                          placeholder="Ej: @ospinabeats o correo@..."
                          className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#CBD5E1] mb-1">
                          Nuevo correo de contacto seguro
                        </label>
                        <input
                          type="email"
                          required
                          value={altNewEmail}
                          onChange={(e) => setAltNewEmail(e.target.value)}
                          placeholder="tunuevocorreo@ejemplo.com"
                          className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-[#CBD5E1] mb-1">
                          Fecha aproximada de registro
                        </label>
                        <input
                          type="text"
                          required
                          value={altJoinedDate}
                          onChange={(e) => setAltJoinedDate(e.target.value)}
                          placeholder="Ej: Marzo 2025"
                          className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#CBD5E1] mb-1">
                          País y ciudad de creación
                        </label>
                        <input
                          type="text"
                          required
                          value={altLocationInfo}
                          onChange={(e) => setAltLocationInfo(e.target.value)}
                          placeholder="Ej: Medellín, Colombia"
                          className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[#CBD5E1] mb-1">
                        Nuevo teléfono (opcional)
                      </label>
                      <div className="grid grid-cols-12 gap-2">
                        <select
                          value={altNewPhoneCode}
                          onChange={(e) => setAltNewPhoneCode(e.target.value)}
                          className="col-span-5 h-9 rounded-lg border border-white/10 bg-[#09090D] px-2 text-xs text-white"
                        >
                          {PHONE_COUNTRY_CODES.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="tel"
                          value={altNewPhone}
                          onChange={(e) => setAltNewPhone(e.target.value)}
                          placeholder="300 000 0000"
                          className="col-span-7 h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[#CBD5E1] mb-1">
                        Evidencia verificable no pública (número de orden, producto comprado, último retiro o método vinculado)
                      </label>
                      <textarea
                        rows={3}
                        required
                        minLength={15}
                        value={altEvidence}
                        onChange={(e) => setAltEvidence(e.target.value)}
                        placeholder="Indica detalles privados que prueben tu titularidad (ej: #SLB-..., últimos 4 dígitos Nequi/PayPal, correo de compra)..."
                        className="w-full rounded-lg border border-white/10 bg-[#09090D] p-2.5 text-xs text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[#CBD5E1] mb-1">
                        Notas adicionales (opcional)
                      </label>
                      <input
                        type="text"
                        value={altNotes}
                        onChange={(e) => setAltNotes(e.target.value)}
                        placeholder="Información extra de contexto"
                        className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#7C3AED] text-xs font-semibold text-white hover:bg-[#6D28D9] disabled:opacity-60 cursor-pointer"
                    >
                      <Smartphone className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {loading ? 'Enviando solicitud...' : 'Enviar solicitud de verificación segura'}
                      </span>
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
