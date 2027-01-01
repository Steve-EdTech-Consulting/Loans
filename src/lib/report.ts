import type { Timestamp } from 'firebase/firestore';
import type { LedgerActivityItem, LoanRecord } from '../types';
import {
  compareActivityAsc,
  getRepaymentProgress,
  getTodayIsoDate,
  roundMoney,
  SCHEMA_LIMITS,
} from './validation';

export interface MonthlyReportBucket {
  key: string; // YYYY-MM
  label: string; // e.g. Jan 2026
  shortLabel: string; // e.g. Jan or Jan 26
  year: number;
  month: number; // 1..12
  paidOut: number; // Loans lent out
  paidIn: number; // Repayments received
  balanceDelta: number; // paidOut - paidIn
  endingBalance: number; // Cumulative running balance
  loanCount: number;
  repaymentCount: number;
}

export interface AccountReportData {
  loan: LoanRecord;
  items: LedgerActivityItem[];
  startDate: string;
  endDate: string;
  endDateLabel: string;
  isClosed: boolean;
  generatedDate: string;
  months: MonthlyReportBucket[];
  totalPaidOut: number;
  totalPaidIn: number;
  remainingBalance: number;
  netBalance: number;
  progress: number;
  loanTxCount: number;
  repaymentTxCount: number;
  maxMonthlyValue: number;
  avgMonthlyPaidOut: number;
  avgMonthlyPaidIn: number;
  rangeWasCapped: boolean;
}

const MAX_REPORT_MONTHS = 240;

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function toLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function timestampToIsoDate(ts: Timestamp | null | undefined): string | null {
  if (!ts) return null;
  try {
    const date = typeof ts.toDate === 'function' ? ts.toDate() : null;
    if (!date || Number.isNaN(date.getTime())) return null;
    return toLocalIsoDate(date);
  } catch {
    return null;
  }
}

function isValidIsoDate(value: string | null | undefined): value is string {
  return Boolean(value && SCHEMA_LIMITS.DATE_PATTERN.test(value));
}

function parseYearMonth(isoDate: string): { year: number; month: number } {
  const [y, m] = isoDate.split('-').map(Number);
  return { year: y, month: m };
}

function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function buildAccountReport(
  loan: LoanRecord,
  allActivityItems: LedgerActivityItem[],
): AccountReportData {
  const today = getTodayIsoDate();
  const items = allActivityItems
    .filter((item) => item.loanId === loan.id)
    .sort(compareActivityAsc);

  const validItemDates = items.map((item) => item.date).filter(isValidIsoDate).sort();
  const earliestItemDate = validItemDates[0] ?? null;
  const latestItemDate = validItemDates[validItemDates.length - 1] ?? null;

  let startDate = isValidIsoDate(loan.startDate) ? loan.startDate : (earliestItemDate ?? today);
  if (earliestItemDate && earliestItemDate < startDate) {
    startDate = earliestItemDate;
  }

  const isClosed = loan.status === 'closed';
  let endDate: string;
  let endDateLabel: string;

  if (isClosed) {
    if (isValidIsoDate(loan.closeDate)) {
      endDate = loan.closeDate;
    } else {
      const updatedDate = timestampToIsoDate(loan.updatedAt);
      if (updatedDate && latestItemDate) {
        endDate = updatedDate >= latestItemDate ? updatedDate : latestItemDate;
      } else {
        endDate = updatedDate ?? latestItemDate ?? startDate;
      }
    }
    if (endDate < startDate) endDate = startDate;
    endDateLabel = 'Closed';
  } else {
    endDate = latestItemDate && latestItemDate > today ? latestItemDate : today;
    if (endDate < startDate) endDate = startDate;
    endDateLabel = 'Today';
  }

  let startYM = parseYearMonth(startDate);
  const endYM = parseYearMonth(endDate);
  const totalMonthSpan = (endYM.year - startYM.year) * 12 + (endYM.month - startYM.month) + 1;
  const rangeWasCapped = totalMonthSpan > MAX_REPORT_MONTHS;

  if (rangeWasCapped) {
    const adjustedIndex = endYM.year * 12 + (endYM.month - 1) - (MAX_REPORT_MONTHS - 1);
    startYM = {
      year: Math.floor(adjustedIndex / 12),
      month: (adjustedIndex % 12) + 1,
    };
  }

  const spansMultipleYears = startYM.year !== endYM.year;
  const monthBuckets = new Map<string, MonthlyReportBucket>();
  const orderedMonths: MonthlyReportBucket[] = [];

  let cursorYear = startYM.year;
  let cursorMonth = startYM.month;
  while (cursorYear < endYM.year || (cursorYear === endYM.year && cursorMonth <= endYM.month)) {
    const key = monthKey(cursorYear, cursorMonth);
    const shortName = SHORT_MONTHS[cursorMonth - 1];
    const twoDigitYear = String(cursorYear).slice(-2);
    const bucket: MonthlyReportBucket = {
      key,
      label: `${shortName} ${cursorYear}`,
      shortLabel: spansMultipleYears ? `${shortName} ${twoDigitYear}` : shortName,
      year: cursorYear,
      month: cursorMonth,
      paidOut: 0,
      paidIn: 0,
      balanceDelta: 0,
      endingBalance: 0,
      loanCount: 0,
      repaymentCount: 0,
    };
    monthBuckets.set(key, bucket);
    orderedMonths.push(bucket);

    cursorMonth += 1;
    if (cursorMonth > 12) {
      cursorMonth = 1;
      cursorYear += 1;
    }
  }

  let totalPaidOut = 0;
  let totalPaidIn = 0;
  let loanTxCount = 0;
  let repaymentTxCount = 0;
  let carryBeforeRangeOut = 0;
  let carryBeforeRangeIn = 0;

  const firstKey = orderedMonths[0]?.key ?? '';

  for (const item of items) {
    const isLoan = item.type === 'loan';
    if (isLoan) {
      totalPaidOut = roundMoney(totalPaidOut + item.amount);
      loanTxCount += 1;
    } else {
      totalPaidIn = roundMoney(totalPaidIn + item.amount);
      repaymentTxCount += 1;
    }

    if (!isValidIsoDate(item.date)) continue;
    const key = item.date.slice(0, 7);
    const bucket = monthBuckets.get(key);
    if (bucket) {
      if (isLoan) {
        bucket.paidOut = roundMoney(bucket.paidOut + item.amount);
        bucket.loanCount += 1;
      } else {
        bucket.paidIn = roundMoney(bucket.paidIn + item.amount);
        bucket.repaymentCount += 1;
      }
    } else if (firstKey && key < firstKey) {
      if (isLoan) carryBeforeRangeOut = roundMoney(carryBeforeRangeOut + item.amount);
      else carryBeforeRangeIn = roundMoney(carryBeforeRangeIn + item.amount);
    }
  }

  let runningBalance = roundMoney(carryBeforeRangeOut - carryBeforeRangeIn);
  let maxMonthlyValue = 0;
  for (const bucket of orderedMonths) {
    bucket.balanceDelta = roundMoney(bucket.paidOut - bucket.paidIn);
    runningBalance = roundMoney(runningBalance + bucket.balanceDelta);
    bucket.endingBalance = runningBalance;
    if (bucket.paidOut > maxMonthlyValue) maxMonthlyValue = bucket.paidOut;
    if (bucket.paidIn > maxMonthlyValue) maxMonthlyValue = bucket.paidIn;
  }

  const netBalance = roundMoney(totalPaidOut - totalPaidIn);
  const remainingBalance = Math.max(0, netBalance);
  const progress = getRepaymentProgress({
    totalRepayable: totalPaidOut,
    amountRepaid: totalPaidIn,
  });
  const monthCount = orderedMonths.length;

  return {
    loan,
    items,
    startDate,
    endDate,
    endDateLabel,
    isClosed,
    generatedDate: today,
    months: orderedMonths,
    totalPaidOut,
    totalPaidIn,
    remainingBalance,
    netBalance,
    progress,
    loanTxCount,
    repaymentTxCount,
    maxMonthlyValue,
    avgMonthlyPaidOut: monthCount > 0 ? roundMoney(totalPaidOut / monthCount) : 0,
    avgMonthlyPaidIn: monthCount > 0 ? roundMoney(totalPaidIn / monthCount) : 0,
    rangeWasCapped,
  };
}

export function buildReportPdfFilename(loan: Pick<LoanRecord, 'counterparty'>, dateIso: string): string {
  const slug = loan.counterparty
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `loans-report-${slug || 'account'}-${dateIso}.pdf`;
}

export function formatCompactGbp(value: number): string {
  if (value === 0) return '£0';
  if (value >= 1_000_000) {
    return `£${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1)}m`;
  }
  if (value >= 1_000) {
    return `£${(value / 1_000).toFixed(value % 1_000 === 0 ? 0 : 1)}k`;
  }
  return `£${Number.isInteger(value) ? value : value.toFixed(0)}`;
}

/**
 * Computes a clean Y-axis upper bound divided into 4 equal grid intervals.
 */
export function computeChartNiceMax(maxValue: number): number {
  if (maxValue <= 0) return 100;
  const rawStep = maxValue / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  let niceNormalized: number;
  if (normalized <= 1) niceNormalized = 1;
  else if (normalized <= 2) niceNormalized = 2;
  else if (normalized <= 2.5) niceNormalized = 2.5;
  else if (normalized <= 5) niceNormalized = 5;
  else niceNormalized = 10;
  return niceNormalized * magnitude * 4;
}
