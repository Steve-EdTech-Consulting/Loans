import type { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  FileSpreadsheet,
  LogOut,
  Monitor,
  Moon,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  downloadSampleImportCsv,
  exportActivityCsv,
  parseActivityCsv,
  type CsvImportParseResult,
} from '../lib/csv';
import { importTransactionsFromCsv } from '../lib/ledgerService';
import type { ThemePreference } from '../lib/useTheme';
import {
  formatCurrency,
  formatDisplayDate,
  getRemainingBalance,
  PAYMENT_METHODS,
  SCHEMA_LIMITS,
} from '../lib/validation';
import type { LedgerActivityItem, LoanRecord, PaymentMethod } from '../types';

interface SettingsViewProps {
  accounts: LoanRecord[];
  activityItems: LedgerActivityItem[];
  user: User;
  preference: ThemePreference;
  onSetTheme: (theme: ThemePreference) => void;
  onSignOut: () => Promise<void>;
  onToast: (message: string) => void;
  onImported: (message: string, loanId: string) => void;
}

const THEME_OPTIONS: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'Auto', icon: Monitor },
];

const PREVIEW_LIMIT = 50;

export function SettingsView({
  accounts,
  activityItems,
  user,
  preference,
  onSetTheme,
  onSignOut,
  onToast,
  onImported,
}: SettingsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const openAccounts = useMemo(
    () => accounts.filter((a) => a.status !== 'closed'),
    [accounts],
  );
  const hasAccounts = openAccounts.length > 0;

  const [targetMode, setTargetMode] = useState<'existing' | 'new'>(
    hasAccounts ? 'existing' : 'new',
  );
  const [selectedLoanId, setSelectedLoanId] = useState<string>(openAccounts[0]?.id ?? '');
  const [newCounterparty, setNewCounterparty] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer');

  const [fileName, setFileName] = useState<string | null>(null);
  const [rawCsvText, setRawCsvText] = useState<string | null>(null);
  const [hasHeader, setHasHeader] = useState(true);

  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasAccounts) {
      setTargetMode('new');
      setSelectedLoanId('');
    } else if (!selectedLoanId || !openAccounts.some((a) => a.id === selectedLoanId)) {
      setSelectedLoanId(openAccounts[0].id);
    }
  }, [openAccounts, hasAccounts, selectedLoanId]);

  const parsed: CsvImportParseResult | null = useMemo(() => {
    if (rawCsvText === null) return null;
    return parseActivityCsv(rawCsvText, { hasHeader });
  }, [rawCsvText, hasHeader]);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    try {
      const text = await file.text();
      const autoCheck = parseActivityCsv(text);
      setFileName(file.name);
      setRawCsvText(text);
      setHasHeader(autoCheck.detectedHeader);
    } catch {
      setError('Could not read the selected file. Please try another CSV file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function handleClearFile() {
    setFileName(null);
    setRawCsvText(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleImport(e: FormEvent) {
    e.preventDefault();
    if (!parsed || parsed.rows.length === 0) return;

    setError(null);
    setImporting(true);

    try {
      const result = await importTransactionsFromCsv({
        target:
          targetMode === 'existing'
            ? { mode: 'existing', loanId: selectedLoanId }
            : { mode: 'new', counterparty: newCounterparty, title: newTitle },
        method,
        rows: parsed.rows,
      });

      const parts: string[] = [];
      if (result.loanCount > 0) {
        parts.push(`${result.loanCount} loan${result.loanCount === 1 ? '' : 's'}`);
      }
      if (result.repaymentCount > 0) {
        parts.push(
          `${result.repaymentCount} repayment${result.repaymentCount === 1 ? '' : 's'}`,
        );
      }

      setFileName(null);
      setRawCsvText(null);
      setNewCounterparty('');
      setNewTitle('');
      onImported(`Imported ${parts.join(' and ')}.`, result.loanId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to import CSV rows.');
    } finally {
      setImporting(false);
    }
  }

  const inputClass =
    'w-full min-h-[44px] px-3 py-2 text-base sm:text-sm bg-white dark:bg-slate-950 text-gray-900 dark:text-slate-100 placeholder:text-gray-400 dark:placeholder:text-slate-500 border border-gray-300 dark:border-slate-700 rounded-lg focus:border-yellow-500 dark:focus:border-yellow-300 focus:ring-1 focus:ring-yellow-400 dark:focus:ring-yellow-300';

  const canImport =
    Boolean(parsed && parsed.rows.length > 0) &&
    !importing &&
    (targetMode === 'existing' ? Boolean(selectedLoanId) : newCounterparty.trim().length > 0);

  const previewRows = parsed ? parsed.rows.slice(0, PREVIEW_LIMIT) : [];

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Import CSV */}
      <section className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-gray-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-gray-900 dark:text-slate-100">
              Import CSV
            </h2>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">
              Column A: Date · Column B: Description · Column C: Amount. Negative amounts are
              imported as repayments.
            </p>
          </div>
          <button
            type="button"
            onClick={downloadSampleImportCsv}
            className="self-start sm:self-auto min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            Sample CSV
          </button>
        </div>

        <form onSubmit={(e) => void handleImport(e)} className="p-5 sm:p-6 space-y-5">
          {/* Destination account */}
          <div className="space-y-3">
            {hasAccounts && (
              <div className="grid grid-cols-2 gap-1 p-1 bg-gray-100 dark:bg-slate-800 rounded-lg max-w-xs">
                <button
                  type="button"
                  onClick={() => setTargetMode('existing')}
                  className={`min-h-[38px] px-3 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    targetMode === 'existing'
                      ? 'bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 shadow-xs'
                      : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100'
                  }`}
                >
                  Existing person
                </button>
                <button
                  type="button"
                  onClick={() => setTargetMode('new')}
                  className={`min-h-[38px] px-3 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    targetMode === 'new'
                      ? 'bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 shadow-xs'
                      : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100'
                  }`}
                >
                  New person
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {targetMode === 'existing' ? (
                <div>
                  <label
                    htmlFor="import-account"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
                  >
                    Borrower account
                  </label>
                  <select
                    id="import-account"
                    value={selectedLoanId}
                    onChange={(e) => setSelectedLoanId(e.target.value)}
                    className={inputClass}
                  >
                    {openAccounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.counterparty} ({formatCurrency(getRemainingBalance(account))}{' '}
                        balance)
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <>
                  <div>
                    <label
                      htmlFor="import-borrower"
                      className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
                    >
                      Borrower name
                    </label>
                    <input
                      id="import-borrower"
                      type="text"
                      maxLength={SCHEMA_LIMITS.COUNTERPARTY_MAX}
                      value={newCounterparty}
                      onChange={(e) => setNewCounterparty(e.target.value)}
                      placeholder="e.g. Maya Patel"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="import-title"
                      className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
                    >
                      Label{' '}
                      <span className="text-gray-400 dark:text-slate-500 font-normal">
                        (optional)
                      </span>
                    </label>
                    <input
                      id="import-title"
                      type="text"
                      maxLength={SCHEMA_LIMITS.TITLE_MAX}
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="e.g. Personal account"
                      className={inputClass}
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="import-method"
                  className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
                >
                  Payment method
                </label>
                <select
                  id="import-method"
                  value={method}
                  onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                  className={inputClass}
                >
                  {PAYMENT_METHODS.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* File picker */}
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              id="csv-file-input"
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />

            {fileName ? (
              <div className="px-4 py-3 bg-gray-50 dark:bg-slate-800/70 border border-gray-200 dark:border-slate-700 rounded-lg flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileSpreadsheet className="w-4 h-4 text-yellow-700 dark:text-yellow-300 shrink-0" />
                  <span className="text-sm font-medium text-gray-900 dark:text-slate-100 truncate">
                    {fileName}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[36px] px-2.5 text-xs font-medium text-yellow-800 dark:text-yellow-300 hover:text-yellow-900 dark:hover:text-yellow-200 cursor-pointer whitespace-nowrap"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={handleClearFile}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center text-gray-400 dark:text-slate-500 hover:text-gray-700 dark:hover:text-slate-200 rounded-md cursor-pointer"
                    aria-label="Remove file"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full min-h-[112px] px-4 py-6 border border-dashed border-gray-300 dark:border-slate-700 hover:border-yellow-400 dark:hover:border-yellow-300 rounded-xl bg-gray-50/60 dark:bg-slate-950/40 flex flex-col items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Upload className="w-5 h-5 text-gray-500 dark:text-slate-400" />
                <span className="text-sm font-medium text-gray-900 dark:text-slate-100">
                  Choose a CSV file
                </span>
                <span className="text-xs text-gray-500 dark:text-slate-400">
                  Supports DD/MM/YYYY or YYYY-MM-DD dates and £ amounts
                </span>
              </button>
            )}

            {rawCsvText !== null && (
              <label className="inline-flex items-center gap-2 text-xs text-gray-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={hasHeader}
                  onChange={(e) => setHasHeader(e.target.checked)}
                  className="w-4 h-4 rounded border-gray-300 dark:border-slate-600 accent-yellow-400"
                />
                <span>First row is a header</span>
              </label>
            )}
          </div>

          {/* Preview & validation */}
          {parsed && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 border border-gray-200 dark:border-slate-800 rounded-lg overflow-hidden bg-gray-50/50 dark:bg-slate-950/40">
                <div className="p-3 border-b border-r sm:border-b-0 border-gray-200 dark:border-slate-800">
                  <p className="text-[11px] text-gray-500 dark:text-slate-400">Ready to import</p>
                  <p className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-gray-900 dark:text-slate-100">
                    {parsed.rows.length} row{parsed.rows.length === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="p-3 border-b sm:border-b-0 sm:border-r border-gray-200 dark:border-slate-800">
                  <p className="text-[11px] text-gray-500 dark:text-slate-400">
                    Loans ({parsed.loanCount})
                  </p>
                  <p className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-gray-900 dark:text-slate-100">
                    {formatCurrency(parsed.totalLent)}
                  </p>
                </div>
                <div className="p-3 border-r border-gray-200 dark:border-slate-800">
                  <p className="text-[11px] text-gray-500 dark:text-slate-400">
                    Repayments ({parsed.repaymentCount})
                  </p>
                  <p className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-yellow-800 dark:text-yellow-300">
                    {formatCurrency(parsed.totalRepaid)}
                  </p>
                </div>
                <div className="p-3">
                  <p className="text-[11px] text-gray-500 dark:text-slate-400">Skipped</p>
                  <p
                    className={`mt-0.5 text-sm font-semibold font-mono tabular-nums ${
                      parsed.errors.length > 0
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-gray-900 dark:text-slate-100'
                    }`}
                  >
                    {parsed.errors.length}
                  </p>
                </div>
              </div>

              {parsed.errors.length > 0 && (
                <div className="p-3.5 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/70 rounded-lg space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {parsed.errors.length} row{parsed.errors.length === 1 ? '' : 's'} will be
                      skipped
                    </span>
                  </div>
                  <ul className="space-y-1 max-h-32 overflow-y-auto text-xs text-amber-900/90 dark:text-amber-200/90">
                    {parsed.errors.slice(0, 15).map((err) => (
                      <li key={`${err.rowNumber}-${err.raw}`}>
                        Row {err.rowNumber}: {err.reason}
                      </li>
                    ))}
                    {parsed.errors.length > 15 && (
                      <li className="text-amber-700 dark:text-amber-400">
                        + {parsed.errors.length - 15} more skipped rows
                      </li>
                    )}
                  </ul>
                </div>
              )}

              {previewRows.length > 0 && (
                <div className="border border-gray-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <div className="max-h-72 overflow-y-auto">
                    {/* Mobile stacked preview */}
                    <ul className="sm:hidden divide-y divide-gray-200 dark:divide-slate-800">
                      {previewRows.map((row) => {
                        const isLoan = row.type === 'loan';
                        return (
                          <li
                            key={`${row.rowNumber}-${row.date}`}
                            className="px-3.5 py-2.5 flex items-start justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-xs text-gray-500 dark:text-slate-400 flex items-center gap-1">
                                {isLoan ? (
                                  <ArrowUpRight className="w-3 h-3 text-gray-500 dark:text-slate-400 shrink-0" />
                                ) : (
                                  <ArrowDownLeft className="w-3 h-3 text-yellow-700 dark:text-yellow-300 shrink-0" />
                                )}
                                <span>{isLoan ? 'Loan' : 'Repayment'}</span>
                                <span aria-hidden="true">·</span>
                                <span>{formatDisplayDate(row.date)}</span>
                              </p>
                              <p className="mt-0.5 text-sm text-gray-900 dark:text-slate-100 truncate">
                                {row.description || '—'}
                              </p>
                            </div>
                            <span
                              className={`text-sm font-mono tabular-nums font-medium shrink-0 ${
                                isLoan
                                  ? 'text-gray-900 dark:text-slate-100'
                                  : 'text-yellow-800 dark:text-yellow-300'
                              }`}
                            >
                              {isLoan ? '+' : '-'}
                              {formatCurrency(row.amount)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>

                    {/* Desktop preview table */}
                    <table className="hidden sm:table w-full text-left border-collapse">
                      <thead className="sticky top-0 bg-gray-50 dark:bg-slate-800 border-b border-gray-200 dark:border-slate-700 text-xs font-medium text-gray-500 dark:text-slate-400">
                        <tr>
                          <th className="py-2 pl-4 pr-3 whitespace-nowrap">Date</th>
                          <th className="py-2 px-3 whitespace-nowrap">Type</th>
                          <th className="py-2 px-3">Description</th>
                          <th className="py-2 pl-3 pr-4 text-right whitespace-nowrap">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200 dark:divide-slate-800 text-xs">
                        {previewRows.map((row) => {
                          const isLoan = row.type === 'loan';
                          return (
                            <tr key={`${row.rowNumber}-${row.date}`}>
                              <td className="py-2.5 pl-4 pr-3 text-gray-600 dark:text-slate-300 whitespace-nowrap">
                                {formatDisplayDate(row.date)}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center gap-1 ${
                                    isLoan
                                      ? 'text-gray-600 dark:text-slate-300'
                                      : 'text-yellow-800 dark:text-yellow-300'
                                  }`}
                                >
                                  {isLoan ? (
                                    <ArrowUpRight className="w-3 h-3 shrink-0" />
                                  ) : (
                                    <ArrowDownLeft className="w-3 h-3 shrink-0" />
                                  )}
                                  {isLoan ? 'Loan' : 'Repayment'}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-gray-700 dark:text-slate-300 truncate max-w-[260px]">
                                {row.description || '—'}
                              </td>
                              <td
                                className={`py-2.5 pl-3 pr-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                                  isLoan
                                    ? 'text-gray-900 dark:text-slate-100'
                                    : 'text-yellow-800 dark:text-yellow-300'
                                }`}
                              >
                                {isLoan ? '+' : '-'}
                                {formatCurrency(row.amount)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {parsed.rows.length > PREVIEW_LIMIT && (
                    <div className="px-4 py-2 border-t border-gray-200 dark:border-slate-800 bg-gray-50/70 dark:bg-slate-800/50 text-xs text-gray-500 dark:text-slate-400">
                      Showing first {PREVIEW_LIMIT} of {parsed.rows.length} rows. All{' '}
                      {parsed.rows.length} valid rows will be imported.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {error && (
            <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2.5">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="submit"
              disabled={!canImport}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2 text-sm font-medium text-yellow-950 bg-yellow-300 hover:bg-yellow-400 border border-yellow-400/70 dark:text-yellow-950 dark:bg-yellow-300 dark:hover:bg-yellow-200 dark:border-yellow-300/60 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {importing
                ? 'Importing...'
                : parsed && parsed.rows.length > 0
                  ? `Import ${parsed.rows.length} transaction${parsed.rows.length === 1 ? '' : 's'}`
                  : 'Import transactions'}
            </button>
          </div>
        </form>
      </section>

      {/* Export CSV */}
      <section className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-gray-900 dark:text-slate-100">Export CSV</h2>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">
            Download all transaction activity across every account, including closed accounts, in
            ascending date order ({activityItems.length}{' '}
            {activityItems.length === 1 ? 'entry' : 'entries'}).
          </p>
        </div>
        <button
          type="button"
          disabled={activityItems.length === 0}
          onClick={() => {
            exportActivityCsv(activityItems);
            onToast(
              `Exported ${activityItems.length} transaction${activityItems.length === 1 ? '' : 's'} to CSV.`,
            );
          }}
          className="min-h-[44px] sm:min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-gray-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4 shrink-0" />
          Export CSV
        </button>
      </section>

      {/* Appearance */}
      <section className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-gray-900 dark:text-slate-100">Appearance</h2>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">
            Follow your device theme or choose light or dark mode.
          </p>
        </div>
        <div
          className="grid grid-cols-3 gap-1 p-1 bg-gray-100 dark:bg-slate-800 rounded-lg sm:w-64 shrink-0"
          role="group"
          aria-label="Appearance"
        >
          {THEME_OPTIONS.map((option) => {
            const Icon = option.icon;
            const active = preference === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => onSetTheme(option.value)}
                className={`min-h-[38px] flex items-center justify-center gap-1.5 px-2.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 shadow-xs'
                    : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100'
                }`}
                aria-pressed={active}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{option.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Account */}
      <section className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full bg-gray-100 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 flex items-center justify-center text-sm font-semibold text-gray-700 dark:text-slate-200 shrink-0 overflow-hidden">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName ?? 'Account'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              (user.displayName ?? user.email ?? 'U').slice(0, 1).toUpperCase()
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-gray-900 dark:text-slate-100 truncate">
              {user.displayName ?? 'Account'}
            </p>
            <p className="text-xs text-gray-500 dark:text-slate-400 truncate">{user.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="min-h-[44px] sm:min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-gray-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          Sign out
        </button>
      </section>
    </div>
  );
}
