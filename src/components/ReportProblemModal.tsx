import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Send, X } from 'lucide-react';
import type { ActiveSection, LanguageCode, UserAccount } from '../types';
import { apiFetch } from '../utils/api';
import { getTranslations } from '../utils/i18n';

interface ReportProblemModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: LanguageCode;
  currentUser: UserAccount | null;
  activeSection: ActiveSection;
}

export const ReportProblemModal: React.FC<ReportProblemModalProps> = ({
  isOpen,
  onClose,
  language,
  currentUser,
  activeSection,
}) => {
  const [type, setType] = useState<'problema' | 'soporte'>('problema');
  const [category, setCategory] = useState('Reproducción / Audio');
  const [subject, setSubject] = useState('');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  if (!isOpen) return null;

  const t = getTranslations(language);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/support/reports', {
        method: 'POST',
        body: JSON.stringify({
          type,
          category,
          subject,
          reporterEmail: email || currentUser?.email || '',
          reporterName: currentUser?.artistAlias || currentUser?.name || 'Visitante',
          message,
          section: activeSection,
        }),
      });
      setSubmitted(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No fue posible enviar el reporte.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetAndClose = () => {
    setSubmitted(false);
    setSubject('');
    setMessage('');
    setErrorMsg(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
    >
      <div className="relative w-full max-w-lg rounded-2xl border border-white/10 bg-[#111118] p-6 sm:p-7 shadow-2xl">
        <button
          type="button"
          onClick={handleResetAndClose}
          aria-label={t.reportModal.close}
          className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/5 hover:text-white cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2.5 mb-2">
          <AlertTriangle className="h-5 w-5 text-amber-400" aria-hidden="true" />
          <h2
            id="report-modal-title"
            className="font-display text-xl font-semibold text-white"
          >
            {t.reportModal.title}
          </h2>
        </div>
        <p className="text-xs text-[#94A3B8] mb-5">{t.reportModal.subtitle}</p>

        {submitted ? (
          <div className="py-8 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 border border-emerald-500/30">
              <CheckCircle2 className="h-6 w-6 text-emerald-400" />
            </div>
            <h3 className="font-display text-lg font-semibold text-white">
              {t.reportModal.successTitle}
            </h3>
            <p className="text-xs text-[#94A3B8] max-w-sm mx-auto">
              {t.reportModal.successDesc}
            </p>
            <button
              type="button"
              onClick={handleResetAndClose}
              className="inline-flex h-10 items-center rounded-lg bg-[#7C3AED] px-5 text-xs font-medium text-white hover:bg-[#6D28D9] cursor-pointer"
            >
              {t.reportModal.close}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMsg && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  {t.reportModal.typeLabel}
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as 'problema' | 'soporte')}
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white focus:border-[#7C3AED] focus:outline-none"
                >
                  <option value="problema">{t.reportModal.typeProblem}</option>
                  <option value="soporte">{t.reportModal.typeSupport}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  {t.reportModal.categoryLabel}
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white focus:border-[#7C3AED] focus:outline-none"
                >
                  <option value="Reproducción / Audio">Reproducción / Audio</option>
                  <option value="Carrito / Pagos y Pedidos">Carrito / Pagos y Pedidos</option>
                  <option value="Perfil / Cuenta">Perfil / Cuenta</option>
                  <option value="Panel de Vendedor">Panel de Vendedor</option>
                  <option value="Otro">Otro</option>
                </select>
              </div>
            </div>

            {!currentUser && (
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  {t.reportModal.emailLabel}
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tucorreo@ejemplo.com"
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white focus:border-[#7C3AED] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                {t.reportModal.subjectLabel}
              </label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={t.reportModal.subjectPlaceholder}
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                {t.reportModal.messageLabel}
              </label>
              <textarea
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={t.reportModal.messagePlaceholder}
                className="w-full rounded-lg border border-white/10 bg-[#09090D] p-3 text-xs text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleResetAndClose}
                className="h-10 rounded-lg border border-white/10 bg-[#171722] px-4 text-xs font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
              >
                {t.reportModal.close}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#7C3AED] px-5 text-xs font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {submitting ? t.reportModal.submitting : t.reportModal.submit}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
