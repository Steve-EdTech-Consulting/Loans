import type { CurrencyCode, LedgerActivityItem, LoanRecord, PaymentMethod } from '../types';

/**
 * Constraints mirrored verbatim from firebase-blueprint.json and firestore.rules.
 */
export const SCHEMA_LIMITS = {
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  COUNTERPARTY_MIN: 1,
  COUNTERPARTY_MAX: 80,
  TITLE_MAX: 100,
  NOTES_MAX: 500,
  REPAYMENT_NOTE_MAX: 300,
  PRINCIPAL_MAX: 100_000_000,
  TOTAL_REPAYABLE_MAX: 200_000_000,
  INTEREST_RATE_MAX: 100,
  REPAYMENT_AMOUNT_MAX: 100_000_000,
  REPAYMENT_COUNT_MAX: 10_000,
  DATE_PATTERN: /^\d{4}-\d{2}-\d{2}$/,
  OPTIONAL_DATE_PATTERN: /^$|^\d{4}-\d{2}-\d{2}$/,
} as const;

export const CURRENCIES: readonly { code: CurrencyCode; label: string; symbol: string }[] = [
  { code: 'USD', label: 'USD — US Dollar', symbol: '$' },
  { code: 'EUR', label: 'EUR — Euro', symbol: '€' },
  { code: 'GBP', label: 'GBP — British Pound', symbol: '£' },
  { code: 'CAD', label: 'CAD — Canadian Dollar', symbol: 'CA$' },
  { code: 'AUD', label: 'AUD — Australian Dollar', symbol: 'A$' },
];

export const PAYMENT_METHODS: readonly { value: PaymentMethod; label: string }[] = [
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'cash', label: 'Cash' },
  { value: 'check', label: 'Check' },
  { value: 'card', label: 'Card' },
  { value: 'other', label: 'Other' },
];

export function getMethodLabel(method: PaymentMethod): string {
  return PAYMENT_METHODS.find((item) => item.value === method)?.label ?? 'Other';
}

export function getActivityTypeLabel(
  item: Pick<LedgerActivityItem, 'type' | 'isInitialLoan'>,
): string {
  if (item.type === 'loan') {
    return item.isInitialLoan ? 'Initial loan' : 'Loan added';
  }
  return 'Repayment';
}

export function getActivityMethodLabel(
  item: Pick<LedgerActivityItem, 'source' | 'method'>,
): string {
  if (item.source === 'opening_loan') return '—';
  return getMethodLabel(item.method);
}

export function compareActivityAsc(
  a: Pick<LedgerActivityItem, 'date' | 'isInitialLoan' | 'createdMillis' | 'id'>,
  b: Pick<LedgerActivityItem, 'date' | 'isInitialLoan' | 'createdMillis' | 'id'>,
): number {
  if (a.date !== b.date) return a.date.localeCompare(b.date);
  if (Boolean(a.isInitialLoan) !== Boolean(b.isInitialLoan)) {
    return a.isInitialLoan ? -1 : 1;
  }
  if (a.createdMillis !== b.createdMillis) return a.createdMillis - b.createdMillis;
  return a.id.localeCompare(b.id);
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function computeTotalRepayable(principal: number, interestRate: number): number {
  const safePrincipal = Math.max(0, roundMoney(principal));
  const safeRate = Math.max(0, Math.min(SCHEMA_LIMITS.INTEREST_RATE_MAX, interestRate));
  return roundMoney(safePrincipal * (1 + safeRate / 100));
}

export function getRemainingBalance(loan: Pick<LoanRecord, 'totalRepayable' | 'amountRepaid'>): number {
  return Math.max(0, roundMoney(loan.totalRepayable - loan.amountRepaid));
}

export function getRepaymentProgress(loan: Pick<LoanRecord, 'totalRepayable' | 'amountRepaid'>): number {
  if (loan.totalRepayable <= 0) return 100;
  return Math.min(100, Math.round((loan.amountRepaid / loan.totalRepayable) * 100));
}

export function formatCurrency(amount: number, _currency: CurrencyCode = 'GBP'): string {
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDisplayDate(isoDate: string): string {
  if (!isoDate || !SCHEMA_LIMITS.DATE_PATTERN.test(isoDate)) return '—';
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export function sanitizeText(raw: string, maxLength: number): string {
  return raw.trim().slice(0, maxLength);
}
