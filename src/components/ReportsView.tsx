import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  ExternalLink,
  FileDown,
  Lock,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  buildAccountReport,
  computeChartNiceMax,
  formatCompactGbp,
  type MonthlyReportBucket,
} from '../lib/report';
import { exportAccountReportPdf } from '../lib/reportPdf';
import {
  formatCurrency,
  formatDisplayDate,
  getActivityMethodLabel,
  getActivityTypeLabel,
} from '../lib/validation';
import type { LedgerActivityItem, LoanRecord } from '../types';

interface ReportsViewProps {
  loans: LoanRecord[];
  activityItems: LedgerActivityItem[];
  loading: boolean;
  onSelectLoanById: (loanId: string) => void;
  onEditLoan: (loan: LoanRecord) => void;
  onToast: (message: string) => void;
}

function MonthlyFlowChart({ months, maxMonthlyValue }: { months: MonthlyReportBucket[]; maxMonthlyValue: number }) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const niceMax = useMemo(() => computeChartNiceMax(maxMonthlyValue), [maxMonthlyValue]);
  const activeBucket = useMemo(
    () => months.find((m) => m.key === hoveredKey) ?? null,
    [months, hoveredKey],
  );

  // Give bars comfortable room when an account spans many months.
  const needsScroll = months.length > 12;
  const minTrackWidth = needsScroll ? `${months.length * 46}px` : '100%';
  const labelStride = needsScroll ? 1 : months.length > 9 ? 2 : 1;

  return (
    <div className="space-y-3">
      {/* Legend + active tooltip summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-[3px] bg-slate-500 dark:bg-slate-400 shrink-0" />
            Paid out (Loans)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-[3px] bg-yellow-400 dark:bg-yellow-300 shrink-0" />
            Paid in (Repayments)
          </span>
        </div>

        <div className="min-h-[20px] text-xs font-mono tabular-nums text-gray-600 dark:text-slate-300">
          {activeBucket ? (
            <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <strong className="font-sans font-semibold text-gray-900 dark:text-slate-100">
                {activeBucket.label}
              </strong>
              <span>Out: {formatCurrency(activeBucket.paidOut)}</span>
              <span className="text-yellow-800 dark:text-yellow-300">
                In: {formatCurrency(activeBucket.paidIn)}
              </span>
              <span className="text-gray-500 dark:text-slate-400">
                Bal: {formatCurrency(activeBucket.endingBalance)}
              </span>
            </span>
          ) : (
            <span className="font-sans text-gray-400 dark:text-slate-500">
              Hover or tap a month to inspect figures
            </span>
          )}
        </div>
      </div>

      {/* Chart grid with sticky Y-axis and horizontally scrollable bars for long ranges */}
      <div className="flex items-stretch gap-2 pt-2">
        {/* Y-axis ticks */}
        <div className="flex flex-col justify-between items-end pr-1.5 pb-7 h-64 text-[11px] font-mono tabular-nums text-gray-400 dark:text-slate-500 shrink-0 select-none">
          {[4, 3, 2, 1, 0].map((step) => (
            <span key={step} className="leading-none">
              {formatCompactGbp((niceMax * step) / 4)}
            </span>
          ))}
        </div>

        {/* Plot area */}
        <div className="flex-1 min-w-0 overflow-x-auto pb-1">
          <div className="relative h-64" style={{ minWidth: minTrackWidth }}>
            {/* Horizontal grid lines */}
            <div className="absolute inset-x-0 top-0 bottom-7 flex flex-col justify-between pointer-events-none">
              {[4, 3, 2, 1, 0].map((step) => (
                <div
                  key={step}
                  className={
                    step === 0
                      ? 'border-b border-gray-300 dark:border-slate-700'
                      : 'border-b border-dashed border-gray-200 dark:border-slate-800'
                  }
                />
              ))}
            </div>

            {/* Bars */}
            <div className="relative h-full flex items-end justify-around">
              {months.map((month, idx) => {
                const outPct = niceMax > 0 ? Math.min(100, (month.paidOut / niceMax) * 100) : 0;
                const inPct = niceMax > 0 ? Math.min(100, (month.paidIn / niceMax) * 100) : 0;
                const isSelected = hoveredKey === month.key;
                const isFirst = idx === 0;
                const isLast = idx === months.length - 1;
                const showLabel =
                  labelStride === 1 || isFirst || isLast || idx % labelStride === 0;

                return (
                  <button
                    key={month.key}
                    type="button"
                    onMouseEnter={() => setHoveredKey(month.key)}
                    onMouseLeave={() => setHoveredKey((prev) => (prev === month.key ? null : prev))}
                    onFocus={() => setHoveredKey(month.key)}
                    onClick={() =>
                      setHoveredKey((prev) => (prev === month.key ? null : month.key))
                    }
                    aria-label={`${month.label}: Paid out ${formatCurrency(month.paidOut)}, Paid in ${formatCurrency(month.paidIn)}, Ending balance ${formatCurrency(month.endingBalance)}`}
                    className={`flex-1 h-full flex flex-col justify-end items-center px-0.5 sm:px-1 rounded-md transition-colors cursor-pointer ${
                      isSelected ? 'bg-yellow-50/80 dark:bg-yellow-400/10' : 'hover:bg-gray-50/80 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="w-full h-[calc(100%-1.75rem)] flex items-end justify-center gap-[3px] sm:gap-1">
                      <div
                        className="w-2.5 sm:w-3.5 max-w-[44%] rounded-t-[3px] bg-slate-500 dark:bg-slate-400 transition-all duration-200"
                        style={{
                          height: outPct > 0 ? `${Math.max(outPct, 2)}%` : '0%',
                        }}
                      />
                      <div
                        className="w-2.5 sm:w-3.5 max-w-[44%] rounded-t-[3px] bg-yellow-400 dark:bg-yellow-300 transition-all duration-200"
                        style={{
                          height: inPct > 0 ? `${Math.max(inPct, 2)}%` : '0%',
                        }}
                      />
                    </div>
                    <div className="h-7 flex items-center justify-center w-full">
                      <span
                        className={`text-[10px] sm:text-[11px] whitespace-nowrap ${
                          isSelected
                            ? 'font-semibold text-gray-900 dark:text-slate-100'
                            : 'text-gray-500 dark:text-slate-400'
                        }`}
                      >
                        {showLabel ? month.shortLabel : ''}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {maxMonthlyValue === 0 && (
        <p className="text-center text-xs text-gray-500 dark:text-slate-400">
          No payments recorded on this account yet.
        </p>
      )}
    </div>
  );
}

export function ReportsView({
  loans,
  activityItems,
  loading,
  onSelectLoanById,
  onEditLoan,
  onToast,
}: ReportsViewProps) {
  const [selectedId, setSelectedId] = useState<string>('');
  const [hideEmptyMonths, setHideEmptyMonths] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Keep a valid account selected whenever the account list changes.
  useEffect(() => {
    if (loans.length === 0) {
      if (selectedId) setSelectedId('');
      return;
    }
    if (!selectedId || !loans.some((loan) => loan.id === selectedId)) {
      setSelectedId(loans[0].id);
    }
  }, [loans, selectedId]);

  const selectedLoan = useMemo(
    () => loans.find((loan) => loan.id === selectedId) ?? null,
    [loans, selectedId],
  );

  const report = useMemo(() => {
    if (!selectedLoan) return null;
    return buildAccountReport(selectedLoan, activityItems);
  }, [selectedLoan, activityItems]);

  const visibleMonths = useMemo(() => {
    if (!report) return [];
    if (!hideEmptyMonths) return report.months;
    return report.months.filter((m) => m.paidOut > 0 || m.paidIn > 0);
  }, [report, hideEmptyMonths]);

  function handleExportPdf() {
    if (!report) return;
    setExporting(true);
    try {
      const filename = exportAccountReportPdf(report);
      onToast(`Saved ${filename}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to export PDF report.');
    } finally {
      setExporting(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl p-5 animate-pulse">
          <div className="h-5 w-48 bg-gray-100 dark:bg-slate-800 rounded" />
          <div className="mt-3 h-10 w-full max-w-sm bg-gray-100 dark:bg-slate-800 rounded" />
        </div>
        <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl p-5 h-64 animate-pulse" />
      </div>
    );
  }

  if (loans.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl px-6 py-14 text-center">
        <h3 className="text-base font-medium text-gray-900 dark:text-slate-100">
          No accounts to report on yet
        </h3>
        <p className="mt-1.5 text-sm text-gray-500 dark:text-slate-400 max-w-sm mx-auto">
          Add a borrower account and record loans or repayments to generate monthly reports and PDF exports.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Account selector & export action bar */}
      <section className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="flex-1 min-w-0 max-w-md space-y-1.5">
            <label
              htmlFor="report-account-select"
              className="block text-xs font-medium text-gray-700 dark:text-slate-300"
            >
              Account
            </label>
            <select
              id="report-account-select"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 text-base sm:text-sm bg-white dark:bg-slate-950 text-gray-900 dark:text-slate-100 border border-gray-200 dark:border-slate-700 rounded-lg focus:border-yellow-500 dark:focus:border-yellow-300 focus:ring-1 focus:ring-yellow-400 dark:focus:ring-yellow-300"
            >
              {loans.map((loan) => {
                const statusTag =
                  loan.status === 'closed'
                    ? 'Closed'
                    : loan.status === 'paid'
                      ? 'Paid off'
                      : 'Active';
                return (
                  <option key={loan.id} value={loan.id}>
                    {loan.counterparty} ({statusTag})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {selectedLoan && (
              <button
                type="button"
                onClick={() => onSelectLoanById(selectedLoan.id)}
                className="min-h-[44px] sm:min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-gray-700 dark:text-slate-200 bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <ExternalLink className="w-4 h-4 shrink-0" />
                <span>View account</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={!report || exporting}
              className="min-h-[44px] sm:min-h-[40px] flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-yellow-950 bg-yellow-300 hover:bg-yellow-400 border border-yellow-400/70 dark:text-yellow-950 dark:bg-yellow-300 dark:hover:bg-yellow-200 dark:border-yellow-300/60 rounded-lg transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <FileDown className="w-4 h-4 shrink-0" />
              <span>{exporting ? 'Exporting...' : 'Export PDF'}</span>
            </button>
          </div>
        </div>
      </section>

      {report && (
        <>
          {/* Overview summary at the top */}
          <section className="space-y-3">
            <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 border-b border-gray-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base sm:text-lg font-semibold text-gray-900 dark:text-slate-100 truncate">
                      {report.loan.counterparty}
                    </h2>
                    <span
                      className={
                        report.isClosed
                          ? 'inline-flex items-center gap-1 text-xs font-medium text-gray-500 dark:text-slate-400'
                          : report.loan.status === 'paid'
                            ? 'text-xs font-medium text-emerald-700 dark:text-emerald-400'
                            : 'text-xs font-medium text-yellow-800 dark:text-yellow-300'
                      }
                    >
                      {report.isClosed && <Lock className="w-3 h-3 shrink-0" />}
                      {report.isClosed
                        ? 'Closed'
                        : report.loan.status === 'paid'
                          ? 'Paid off'
                          : 'Active'}
                    </span>
                  </div>
                  {report.loan.title && (
                    <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400 truncate">
                      {report.loan.title}
                    </p>
                  )}
                </div>

                <div className="inline-flex items-center gap-2 text-xs text-gray-500 dark:text-slate-400 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {formatDisplayDate(report.startDate)} – {formatDisplayDate(report.endDate)} ({report.endDateLabel})
                    </span>
                  </span>
                  {report.isClosed && (
                    <button
                      type="button"
                      onClick={() => onEditLoan(report.loan)}
                      className="font-medium text-yellow-800 dark:text-yellow-300 hover:text-yellow-900 dark:hover:text-yellow-200 cursor-pointer"
                    >
                      {report.loan.closeDate ? 'Edit date' : 'Set date'}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4">
                <div className="p-4 sm:p-5 border-b border-r lg:border-b-0 border-gray-200 dark:border-slate-800">
                  <p className="text-xs text-gray-500 dark:text-slate-400">Balance remaining</p>
                  <p className="mt-1.5 text-xl sm:text-2xl font-semibold font-mono tabular-nums tracking-tight text-gray-900 dark:text-slate-100">
                    {formatCurrency(report.remainingBalance)}
                  </p>
                  <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">
                    {report.isClosed
                      ? 'Account closed'
                      : report.loan.status === 'paid'
                        ? 'Settled'
                        : 'Outstanding'}
                  </p>
                </div>

                <div className="p-4 sm:p-5 border-b lg:border-b-0 lg:border-r border-gray-200 dark:border-slate-800">
                  <p className="text-xs text-gray-500 dark:text-slate-400">Total paid out</p>
                  <p className="mt-1.5 text-xl sm:text-2xl font-semibold font-mono tabular-nums tracking-tight text-gray-900 dark:text-slate-100">
                    {formatCurrency(report.totalPaidOut)}
                  </p>
                  <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">
                    {report.loanTxCount} loan entr{report.loanTxCount === 1 ? 'y' : 'ies'}
                  </p>
                </div>

                <div className="p-4 sm:p-5 border-r border-gray-200 dark:border-slate-800">
                  <p className="text-xs text-gray-500 dark:text-slate-400">Total paid in</p>
                  <p className="mt-1.5 text-xl sm:text-2xl font-semibold font-mono tabular-nums tracking-tight text-yellow-800 dark:text-yellow-300">
                    {formatCurrency(report.totalPaidIn)}
                  </p>
                  <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">
                    {report.repaymentTxCount} repayment{report.repaymentTxCount === 1 ? '' : 's'}
                  </p>
                </div>

                <div className="p-4 sm:p-5">
                  <p className="text-xs text-gray-500 dark:text-slate-400">Repaid progress</p>
                  <p className="mt-1.5 text-xl sm:text-2xl font-semibold font-mono tabular-nums tracking-tight text-gray-900 dark:text-slate-100">
                    {report.progress}%
                  </p>
                  <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">
                    Avg {formatCurrency(report.avgMonthlyPaidIn)}/mo in
                  </p>
                </div>
              </div>

              <div className="px-4 sm:px-5 pb-4">
                <div className="h-2 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      report.isClosed
                        ? 'bg-gray-400 dark:bg-slate-500'
                        : report.loan.status === 'paid'
                          ? 'bg-emerald-600 dark:bg-emerald-500'
                          : 'bg-yellow-400 dark:bg-yellow-300'
                    }`}
                    style={{ width: `${report.progress}%` }}
                  />
                </div>
              </div>
            </div>

            {report.rangeWasCapped && (
              <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 rounded-lg px-3.5 py-2">
                Date range exceeds 20 years, so the monthly graph displays the most recent 240 months.
              </p>
            )}
          </section>

          {/* Monthly bar graph */}
          <section className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm sm:text-base font-semibold text-gray-900 dark:text-slate-100">
                Monthly payments in &amp; out
              </h3>
              <p className="text-xs text-gray-500 dark:text-slate-400">
                {report.months.length} month{report.months.length === 1 ? '' : 's'} from{' '}
                {report.months[0]?.label} to {report.months[report.months.length - 1]?.label}
              </p>
            </div>

            <MonthlyFlowChart months={report.months} maxMonthlyValue={report.maxMonthlyValue} />
          </section>

          {/* Monthly breakdown table */}
          <section className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-gray-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm sm:text-base font-semibold text-gray-900 dark:text-slate-100">
                Monthly breakdown
              </h3>
              <label className="inline-flex items-center gap-2 text-xs text-gray-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={hideEmptyMonths}
                  onChange={(e) => setHideEmptyMonths(e.target.checked)}
                  className="w-4 h-4 rounded border-gray-300 dark:border-slate-600 accent-yellow-400 cursor-pointer"
                />
                <span>Hide months with no activity</span>
              </label>
            </div>

            {visibleMonths.length === 0 ? (
              <p className="px-5 py-8 text-sm text-center text-gray-500 dark:text-slate-400">
                No months with activity in this range.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-slate-800 bg-gray-50/70 dark:bg-slate-800/50 text-xs font-medium text-gray-500 dark:text-slate-400">
                      <th className="py-2.5 pl-4 sm:pl-5 pr-3 whitespace-nowrap">Month</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Paid out</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Paid in</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap hidden sm:table-cell">
                        Net change
                      </th>
                      <th className="py-2.5 pl-3 pr-4 sm:pr-5 text-right whitespace-nowrap">
                        Balance
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 dark:divide-slate-800 text-sm">
                    {visibleMonths.map((month) => (
                      <tr
                        key={month.key}
                        className="hover:bg-gray-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-2.5 pl-4 sm:pl-5 pr-3 text-xs sm:text-sm text-gray-900 dark:text-slate-100 whitespace-nowrap">
                          {month.label}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums text-xs sm:text-sm whitespace-nowrap ${
                            month.paidOut > 0
                              ? 'text-gray-900 dark:text-slate-100'
                              : 'text-gray-400 dark:text-slate-500'
                          }`}
                        >
                          {month.paidOut > 0 ? formatCurrency(month.paidOut) : '—'}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums text-xs sm:text-sm whitespace-nowrap ${
                            month.paidIn > 0
                              ? 'text-yellow-800 dark:text-yellow-300'
                              : 'text-gray-400 dark:text-slate-500'
                          }`}
                        >
                          {month.paidIn > 0 ? formatCurrency(month.paidIn) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs sm:text-sm text-gray-600 dark:text-slate-300 whitespace-nowrap hidden sm:table-cell">
                          {month.balanceDelta === 0
                            ? '—'
                            : `${month.balanceDelta > 0 ? '+' : ''}${formatCurrency(month.balanceDelta)}`}
                        </td>
                        <td className="py-2.5 pl-3 pr-4 sm:pr-5 text-right font-mono tabular-nums font-medium text-xs sm:text-sm text-gray-900 dark:text-slate-100 whitespace-nowrap">
                          {formatCurrency(month.endingBalance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-gray-200 dark:border-slate-700 bg-yellow-50/70 dark:bg-yellow-400/10 text-xs sm:text-sm font-semibold">
                      <td className="py-3 pl-4 sm:pl-5 pr-3 text-gray-900 dark:text-slate-100 whitespace-nowrap">
                        Total
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-gray-900 dark:text-slate-100 whitespace-nowrap">
                        {formatCurrency(report.totalPaidOut)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-yellow-800 dark:text-yellow-300 whitespace-nowrap">
                        {formatCurrency(report.totalPaidIn)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-gray-900 dark:text-slate-100 whitespace-nowrap hidden sm:table-cell">
                        {report.netBalance > 0 ? '+' : ''}
                        {formatCurrency(report.netBalance)}
                      </td>
                      <td className="py-3 pl-3 pr-4 sm:pr-5 text-right font-mono tabular-nums text-gray-900 dark:text-slate-100 whitespace-nowrap">
                        {formatCurrency(report.remainingBalance)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>

          {/* Transaction list */}
          <section className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-gray-200 dark:border-slate-800">
              <h3 className="text-sm sm:text-base font-semibold text-gray-900 dark:text-slate-100">
                Transactions ({report.items.length})
              </h3>
            </div>

            {report.items.length === 0 ? (
              <p className="px-5 py-8 text-sm text-center text-gray-500 dark:text-slate-400">
                No transactions recorded on this account yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-slate-800 bg-gray-50/70 dark:bg-slate-800/50 text-xs font-medium text-gray-500 dark:text-slate-400">
                      <th className="py-2.5 pl-4 sm:pl-5 pr-3 whitespace-nowrap">Date</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Type</th>
                      <th className="py-2.5 px-3 whitespace-nowrap hidden sm:table-cell">
                        Method
                      </th>
                      <th className="py-2.5 px-3 whitespace-nowrap hidden md:table-cell">Note</th>
                      <th className="py-2.5 pl-3 pr-4 sm:pr-5 text-right whitespace-nowrap">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 dark:divide-slate-800 text-sm">
                    {report.items.map((item) => {
                      const isLoan = item.type === 'loan';
                      return (
                        <tr key={item.id}>
                          <td className="py-2.5 pl-4 sm:pl-5 pr-3 text-xs text-gray-600 dark:text-slate-300 whitespace-nowrap">
                            {formatDisplayDate(item.date)}
                          </td>
                          <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 ${
                                isLoan
                                  ? 'text-gray-600 dark:text-slate-300'
                                  : 'text-yellow-800 dark:text-yellow-300'
                              }`}
                            >
                              {isLoan ? (
                                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                              )}
                              {getActivityTypeLabel(item)}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-xs text-gray-600 dark:text-slate-300 whitespace-nowrap hidden sm:table-cell">
                            {getActivityMethodLabel(item)}
                          </td>
                          <td className="py-2.5 px-3 text-xs text-gray-500 dark:text-slate-400 hidden md:table-cell truncate max-w-[260px]">
                            {item.note || '—'}
                          </td>
                          <td
                            className={`py-2.5 pl-3 pr-4 sm:pr-5 text-right font-mono tabular-nums font-medium text-xs sm:text-sm whitespace-nowrap ${
                              isLoan
                                ? 'text-gray-900 dark:text-slate-100'
                                : 'text-yellow-800 dark:text-yellow-300'
                            }`}
                          >
                            {isLoan ? '+' : '-'}
                            {formatCurrency(item.amount)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
