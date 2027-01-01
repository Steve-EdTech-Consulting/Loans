import type { LedgerActivityItem, LoanRecord, TransactionType } from '../types';
import {
  compareActivityAsc,
  getActivityTypeLabel,
  getMethodLabel,
  getRemainingBalance,
  roundMoney,
  sanitizeText,
  SCHEMA_LIMITS,
} from './validation';

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function triggerCsvDownload(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportLoansCsv(loans: LoanRecord[]): void {
  const header = [
    'Borrower',
    'Account Label',
    'Currency',
    'Total Principal Lent',
    'Total Repayable',
    'Total Repaid',
    'Current Balance',
    'Status',
    'Start Date',
    'Transactions',
    'Notes',
  ];
  const rows = loans.map((loan) => [
    loan.counterparty,
    loan.title,
    'GBP',
    loan.principal.toFixed(2),
    loan.totalRepayable.toFixed(2),
    loan.amountRepaid.toFixed(2),
    getRemainingBalance(loan).toFixed(2),
    loan.status === 'closed' ? 'Closed' : loan.status === 'paid' ? 'Paid off' : 'Active',
    loan.startDate,
    loan.repaymentCount,
    loan.notes,
  ]);
  const content = [header, ...rows]
    .map((row) => row.map(escapeCsvCell).join(','))
    .join('\r\n');
  triggerCsvDownload(`loans-accounts-${new Date().toISOString().slice(0, 10)}.csv`, content);
}

export function exportActivityCsv(items: LedgerActivityItem[]): void {
  const header = ['Date', 'Borrower', 'Type', 'Currency', 'Amount', 'Method', 'Note'];
  const rows = [...items].sort(compareActivityAsc).map((item) => [
    item.date,
    item.counterparty,
    getActivityTypeLabel(item),
    'GBP',
    item.amount.toFixed(2),
    item.source === 'opening_loan' ? '' : getMethodLabel(item.method),
    item.note,
  ]);
  const content = [header, ...rows]
    .map((row) => row.map(escapeCsvCell).join(','))
    .join('\r\n');
  triggerCsvDownload(`loans-activity-${new Date().toISOString().slice(0, 10)}.csv`, content);
}

export function downloadSampleImportCsv(): void {
  const sample = [
    ['Date', 'Description', 'Amount'],
    ['01/02/2027', 'Initial loan', '500.00'],
    ['15/02/2027', 'First repayment', '-100.00'],
    ['01/03/2027', 'Extra lent for tyres', '150.00'],
    ['15/03/2027', 'Bank transfer repayment', '-200.00'],
  ];
  const content = sample.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  triggerCsvDownload('loans-import-sample.csv', content);
}

export interface ParsedCsvRow {
  rowNumber: number;
  date: string;
  description: string;
  type: TransactionType;
  amount: number;
  signedAmount: number;
}

export interface CsvRowError {
  rowNumber: number;
  raw: string;
  reason: string;
}

export interface CsvImportParseResult {
  rows: ParsedCsvRow[];
  errors: CsvRowError[];
  detectedHeader: boolean;
  totalLent: number;
  totalRepaid: number;
  loanCount: number;
  repaymentCount: number;
}

/**
 * RFC-4180 aware CSV parser supporting quoted fields, escaped quotes, CRLF/LF/CR, and UTF-8 BOM.
 */
export function parseCsvRows(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell);
      currentCell = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }

  return rows;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function formatIso(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Parses ISO (YYYY-MM-DD, YYYY/MM/DD) and UK (DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, DD/MM/YY) dates.
 */
export function parseImportDate(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;

  // YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD
  const isoMatch = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(value);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return isValidCalendarDate(year, month, day) ? formatIso(year, month, day) : null;
  }

  // DD/MM/YYYY / DD-MM-YYYY / DD.MM.YYYY / DD/MM/YY
  const ukMatch = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(value);
  if (ukMatch) {
    const day = Number(ukMatch[1]);
    const month = Number(ukMatch[2]);
    const rawYear = Number(ukMatch[3]);
    const year = ukMatch[3].length === 2 ? 2000 + rawYear : rawYear;
    return isValidCalendarDate(year, month, day) ? formatIso(year, month, day) : null;
  }

  return null;
}

/**
 * Parses currency strings like "£1,250.00", "-£50", "£-50.00", "(25.50)", or "25.50-".
 */
export function parseImportAmount(raw: string): number | null {
  let value = raw.trim();
  if (!value) return null;

  let isNegative = false;

  if (value.startsWith('(') && value.endsWith(')')) {
    isNegative = true;
    value = value.slice(1, -1).trim();
  }

  // Strip currency symbols, letters like GBP, and whitespace
  value = value.replace(/[£$€,\s]/g, '').replace(/GBP/gi, '');

  if (value.endsWith('-')) {
    isNegative = true;
    value = value.slice(0, -1);
  }
  if (value.startsWith('-')) {
    isNegative = !isNegative;
    value = value.slice(1);
  } else if (value.startsWith('+')) {
    value = value.slice(1);
  }

  if (!/^\d+(\.\d+)?$/.test(value)) return null;

  const num = Number(value);
  if (!Number.isFinite(num)) return null;

  const signed = isNegative ? -num : num;
  return roundMoney(signed);
}

/**
 * Parses a 3-column CSV where:
 *   Column A = Date
 *   Column B = Description
 *   Column C = Amount (negative amounts are repayments)
 */
export function parseActivityCsv(
  text: string,
  options?: { hasHeader?: boolean },
): CsvImportParseResult {
  const rawRows = parseCsvRows(text);
  const nonEmptyEntries = rawRows
    .map((cells, idx) => ({ cells, rowNumber: idx + 1 }))
    .filter(({ cells }) => cells.some((cell) => cell.trim() !== ''));

  let detectedHeader = false;
  if (nonEmptyEntries.length > 0) {
    const first = nonEmptyEntries[0].cells;
    const firstDate = parseImportDate(first[0] ?? '');
    const firstAmount = parseImportAmount(first[2] ?? '');
    if (firstDate === null && firstAmount === null) {
      detectedHeader = true;
    }
  }

  const skipHeader = options?.hasHeader ?? detectedHeader;
  const dataEntries = skipHeader ? nonEmptyEntries.slice(1) : nonEmptyEntries;

  const rows: ParsedCsvRow[] = [];
  const errors: CsvRowError[] = [];

  for (const { cells, rowNumber } of dataEntries) {
    const rawDate = (cells[0] ?? '').trim();
    const rawDescription = (cells[1] ?? '').trim();
    const rawAmount = (cells[2] ?? '').trim();
    const rawSummary = cells.slice(0, 3).join(', ');

    if (cells.length < 3) {
      errors.push({
        rowNumber,
        raw: rawSummary,
        reason: 'Expected 3 columns (Date, Description, Amount).',
      });
      continue;
    }

    const parsedDate = parseImportDate(rawDate);
    if (!parsedDate) {
      errors.push({
        rowNumber,
        raw: rawSummary,
        reason: `Invalid date "${rawDate || 'empty'}". Use DD/MM/YYYY or YYYY-MM-DD.`,
      });
      continue;
    }

    const parsedAmount = parseImportAmount(rawAmount);
    if (parsedAmount === null) {
      errors.push({
        rowNumber,
        raw: rawSummary,
        reason: `Invalid amount "${rawAmount || 'empty'}".`,
      });
      continue;
    }

    if (parsedAmount === 0) {
      errors.push({
        rowNumber,
        raw: rawSummary,
        reason: 'Amount cannot be £0.00.',
      });
      continue;
    }

    const absAmount = Math.abs(parsedAmount);
    if (absAmount > SCHEMA_LIMITS.REPAYMENT_AMOUNT_MAX) {
      errors.push({
        rowNumber,
        raw: rawSummary,
        reason: 'Amount exceeds the supported maximum.',
      });
      continue;
    }

    const type: TransactionType = parsedAmount < 0 ? 'repayment' : 'loan';
    const description = sanitizeText(rawDescription, SCHEMA_LIMITS.REPAYMENT_NOTE_MAX);

    rows.push({
      rowNumber,
      date: parsedDate,
      description,
      type,
      amount: absAmount,
      signedAmount: parsedAmount,
    });
  }

  rows.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.rowNumber - b.rowNumber;
  });

  let totalLent = 0;
  let totalRepaid = 0;
  let loanCount = 0;
  let repaymentCount = 0;

  for (const row of rows) {
    if (row.type === 'loan') {
      loanCount += 1;
      totalLent = roundMoney(totalLent + row.amount);
    } else {
      repaymentCount += 1;
      totalRepaid = roundMoney(totalRepaid + row.amount);
    }
  }

  return {
    rows,
    errors,
    detectedHeader,
    totalLent,
    totalRepaid,
    loanCount,
    repaymentCount,
  };
}
