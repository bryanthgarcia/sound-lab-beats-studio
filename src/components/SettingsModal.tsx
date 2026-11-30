import React, { useState } from 'react';
import { CheckCircle2, Globe, Settings, X } from 'lucide-react';
import type { CurrencyCode, LanguageCode } from '../types';
import { SUPPORTED_CURRENCIES } from '../utils/formatters';
import { getTranslations } from '../utils/i18n';
import { CountrySelectOptions } from './CountrySelectOptions';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: LanguageCode;
  currency: CurrencyCode;
  country: string;
  onSavePreferences: (prefs: {
    language: LanguageCode;
    currency: CurrencyCode;
    country: string;
  }) => Promise<void> | void;
}

const LANGUAGES: { code: LanguageCode; label: string }[] = [
  { code: 'es', label: 'Español' },
  { code: 'en', label: 'English' },
  { code: 'pt', label: 'Português' },
];

const CURRENCY_LABELS: Record<CurrencyCode, string> = {
  COP: 'COP · Peso Colombiano',
  MXN: 'MXN · Peso Mexicano',
  USD: 'USD · Dólar Estadounidense',
  EUR: 'EUR · Euro (España)',
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  language,
  currency,
  country,
  onSavePreferences,
}) => {
  const [draftLang, setDraftLang] = useState<LanguageCode>(language);
  const [draftCurrency, setDraftCurrency] = useState<CurrencyCode>(currency);
  const [draftCountry, setDraftCountry] = useState(country);
  const [saved, setSaved] = useState(false);

  if (!isOpen) return null;

  const t = getTranslations(draftLang);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSavePreferences({
      language: draftLang,
      currency: draftCurrency,
      country: draftCountry,
    });
    setSaved(true);
    setTimeout(() => {
      setSaved(false);
      onClose();
    }, 650);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-white/10 bg-[#111118] p-6 sm:p-7 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label={t.settingsModal.close}
          className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/5 hover:text-white cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2.5 mb-2">
          <Settings className="h-5 w-5 text-[#60A5FA]" aria-hidden="true" />
          <h2
            id="settings-modal-title"
            className="font-display text-xl font-semibold text-white"
          >
            {t.settingsModal.title}
          </h2>
        </div>
        <p className="text-xs text-[#94A3B8] mb-6">{t.settingsModal.subtitle}</p>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Language */}
          <div>
            <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              {t.settingsModal.languageLabel}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {LANGUAGES.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => setDraftLang(l.code)}
                  className={`h-10 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    draftLang === l.code
                      ? 'border-[#7C3AED] bg-[#7C3AED]/20 text-white'
                      : 'border-white/10 bg-[#09090D] text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>

          {/* Currency */}
          <div>
            <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              {t.settingsModal.currencyLabel}
            </label>
            <select
              value={draftCurrency}
              onChange={(e) => setDraftCurrency(e.target.value as CurrencyCode)}
              className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
            >
              {SUPPORTED_CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {CURRENCY_LABELS[code]}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] text-[#94A3B8] leading-relaxed">
              {t.settingsModal.currencyHint}
            </p>
          </div>

          {/* Country grouped by regions */}
          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#CBD5E1] mb-1.5">
              <Globe className="h-3.5 w-3.5 text-[#60A5FA]" aria-hidden="true" />
              <span>{t.settingsModal.countryLabel}</span>
            </label>
            <select
              value={draftCountry}
              onChange={(e) => setDraftCountry(e.target.value)}
              className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
            >
              <CountrySelectOptions showDefaultCurrency />
            </select>
          </div>

          {saved && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4" />
              <span>{t.settingsModal.saved}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg border border-white/10 bg-[#171722] px-4 text-xs font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
            >
              {t.settingsModal.close}
            </button>
            <button
              type="submit"
              className="h-10 rounded-lg bg-[#7C3AED] px-5 text-xs font-medium text-white hover:bg-[#6D28D9] cursor-pointer"
            >
              {t.settingsModal.save}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
