import type { CurrencyCode } from '../types';
import { getSuggestedCurrencyForCountry } from '../data/regions';

export const SUPPORTED_CURRENCIES: CurrencyCode[] = ['COP', 'MXN', 'USD', 'EUR'];

export function formatCOP(amount: number): string {
  const formatted = new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
  return `$${formatted} COP`;
}

export function formatMXN(amount: number): string {
  const hasCents = Math.abs(amount % 1) > 0.001;
  const formatted = new Intl.NumberFormat('es-MX', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amount);
  return `$${formatted} MXN`;
}

export function formatUSD(amount: number): string {
  const hasCents = Math.abs(amount % 1) > 0.001;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amount);
  return `$${formatted} USD`;
}

export function formatEUR(amount: number): string {
  const hasCents = Math.abs(amount % 1) > 0.001;
  const formatted = new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amount);
  return `€${formatted} EUR`;
}

export function formatMoney(amount: number, currency: CurrencyCode): string {
  if (currency === 'USD') return formatUSD(amount);
  if (currency === 'MXN') return formatMXN(amount);
  if (currency === 'EUR') return formatEUR(amount);
  return formatCOP(amount);
}

export function formatCurrencyTotalsList(
  totals: Partial<Record<CurrencyCode, number>> | undefined
): string {
  if (!totals) return formatCOP(0);
  const parts = SUPPORTED_CURRENCIES.filter((c) => Number(totals[c] || 0) > 0).map((c) =>
    formatMoney(Number(totals[c] || 0), c)
  );
  return parts.length > 0 ? parts.join(' · ') : formatCOP(0);
}

// Indicative display conversion for multi-currency exploration only (settlement stays in native currency)
const INDICATIVE_USD_BASE: Record<CurrencyCode, number> = {
  USD: 1,
  COP: 4000,
  MXN: 18,
  EUR: 0.92,
};

export function convertIndicativeAmount(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode
): number {
  if (from === to) return amount;
  const inUsd = amount / INDICATIVE_USD_BASE[from];
  const converted = inUsd * INDICATIVE_USD_BASE[to];
  if (to === 'COP') return Math.round(converted / 100) * 100;
  return Number(converted.toFixed(2));
}

export function getCurrencyForCountry(country: string): CurrencyCode {
  return getSuggestedCurrencyForCountry(country);
}

export function formatTimeSeconds(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
