import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import type { LedgerActivityItem, LoanRecord, TransactionType } from '../types';
import {
  deleteAccountWithActivity,
  deleteActivityItem,
  setAccountClosed,
} from '../lib/ledgerService';
import {
  compareActivityAsc,
  formatCurrency,
  formatDisplayDate,
  getActivityMethodLabel,
  getActivityTypeLabel,
  getRemainingBalance,
  getRepaymentProgress,
  getTodayIsoDate,
} from '../lib/validation';

interface LoanDrawerProps {
  loan: LoanRecord | null;
  activity: LedgerActivityItem[];
  onClose: () => void;
  onBackToOverview: () => void;
  onAddTransaction: (loan: LoanRecord, type: TransactionType) => void;
  onEditLoan: (loan: LoanRecord) => void;
  onEditItem: (loan: LoanRecord, item: LedgerActivityItem) => void;
  onToast: (message: string) => void;
}

export function LoanDrawer({
  loan,
  activity,
  onClose,
  onBackToOverview,
  onAddTransaction,
  onEditLoan,
  onEditItem,
  onToast,
}: LoanDrawerProps) {
  const [confirmDeleteLoan, setConfirmDeleteLoan] = useState(false);
  const [confirmCloseLoan, setConfirmCloseLoan] = useState(false);
  const [closeDateInput, setCloseDateInput] = useState(getTodayIsoDate());
  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setConfirmDeleteLoan(false);
    setConfirmCloseLoan(false);
    setCloseDateInput(loan?.closeDate || getTodayIsoDate());
    setConfirmDeleteItemId(null);
    setError(null);
  }, [loan?.id, loan?.status, loan?.closeDate]);

  if (!loan) return null;

  const remaining = getRemainingBalance(loan);
  const progress = getRepaymentProgress(loan);
  const isPaid = loan.status === 'paid';
  const isClosed = loan.status === 'closed';
  const accountActivity = activity
    .filter((item) => item.loanId === loan.id)
    .sort(compareActivityAsc);

  async function handleDeleteLoan(e: FormEvent) {
    e.preventDefault();
    if (!loan) return;
    setBusy(true);
    setError(null);
    try {
      await deleteAccountWithActivity(loan.id);
      onToast(`Deleted account for ${loan.counterparty}.`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete account.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteItem(item: LedgerActivityItem) {
    setBusy(true);
    setError(null);
    try {
      await deleteActivityItem(item);
      setConfirmDeleteItemId(null);
      onToast(
        item.type === 'loan'
          ? `Removed loan entry of ${formatCurrency(item.amount)}.`
          : `Removed repayment of ${formatCurrency(item.amount)}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove entry.');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleClosed(closed: boolean) {
    if (!loan) return;
    setBusy(true);
    setError(null);
    try {
      const targetCloseDate = closed ? closeDateInput.trim() : '';
      await setAccountClosed(loan, closed, targetCloseDate);
      setConfirmCloseLoan(false);
      onToast(
        closed
          ? `Closed account for ${loan.counterparty}${targetCloseDate ? ` (${formatDisplayDate(targetCloseDate)})` : ''}. No further loans or repayments can be added.`
          : `Reopened account for ${loan.counterparty}.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : closed
            ? 'Could not close account.'
            : 'Could not reopen account.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 bg-white dark:bg-slate-900 flex flex-col animate-modal-enter"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-loan-title"
    >
      <header className="pt-safe border-b border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
        <div className="max-w-4xl w-full mx-auto px-5 sm:px-8 pt-2 pb-4 sm:py-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onBackToOverview}
              className="min-h-[44px] -ml-2 px-2 inline-flex items-center gap-1.5 text-sm font-medium text-yellow-800 dark:text-yellow-300 hover:text-yellow-900 dark:hover:text-yellow-200 rounded-lg hover:bg-yellow-100/70 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Overview</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center text-gray-500 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              aria-label="Close details"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-slate-400">
              <span>Borrower account</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  isClosed
                    ? 'inline-flex items-center gap-1 text-gray-600 dark:text-slate-300 font-medium'
                    : isPaid
                      ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                      : 'text-gray-600 dark:text-slate-300'
                }
              >
                {isClosed && <Lock className="w-3 h-3 shrink-0" />}
                {isClosed ? 'Closed' : isPaid ? 'Paid off' : 'Active'}
              </span>
            </div>
            <h2
              id="drawer-loan-title"
              className="mt-1 text-xl font-semibold text-gray-900 dark:text-slate-100 truncate"
            >
              {loan.counterparty}
            </h2>
            {loan.title && (
              <p className="mt-0.5 text-sm text-gray-600 dark:text-slate-400 truncate">
                {loan.title}
              </p>
            )}
          </div>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-4xl w-full mx-auto px-5 sm:px-8 py-6 space-y-6">
          <section className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-gray-500 dark:text-slate-400">Current balance</p>
                <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-gray-900 dark:text-slate-100">
                  {formatCurrency(remaining)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-gray-500 dark:text-slate-400">Total repaid</p>
                <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-yellow-800 dark:text-yellow-300">
                  {formatCurrency(loan.amountRepaid)}
                </p>
              </div>
            </div>

            <div>
              <div className="h-2 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-opacity ${
                    isClosed
                      ? 'bg-gray-400 dark:bg-slate-500'
                      : isPaid
                        ? 'bg-emerald-600 dark:bg-emerald-500'
                        : 'bg-yellow-400 dark:bg-yellow-300'
                  }`}
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-gray-500 dark:text-slate-400">
                <span className="font-mono tabular-nums">{progress}% repaid</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(loan.totalRepayable)} total lent
                </span>
              </div>
            </div>

            {isClosed ? (
              <div className="p-4 bg-gray-50 dark:bg-slate-800/70 border border-gray-200 dark:border-slate-700 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-gray-500 dark:text-slate-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-gray-600 dark:text-slate-300 leading-relaxed">
                    This account is closed. No new loans or repayments can be added.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleToggleClosed(false)}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-gray-900 dark:text-slate-100 bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-600 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  Reopen account
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => onAddTransaction(loan, 'loan')}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-900 dark:text-slate-100 bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  Lend more
                </button>
                <button
                  type="button"
                  onClick={() => onAddTransaction(loan, 'repayment')}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium text-yellow-950 bg-yellow-300 hover:bg-yellow-400 border border-yellow-400/70 dark:text-yellow-950 dark:bg-yellow-300 dark:hover:bg-yellow-200 dark:border-yellow-300/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ArrowDownLeft className="w-4 h-4 shrink-0" />
                  Repayment
                </button>
              </div>
            )}
          </section>

          <section className="pt-5 border-t border-gray-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-medium text-gray-500 dark:text-slate-400">
                Account details
              </h3>
              <button
                type="button"
                onClick={() => onEditLoan(loan)}
                className="inline-flex items-center gap-1 text-xs font-medium text-yellow-800 dark:text-yellow-300 hover:text-yellow-900 dark:hover:text-yellow-200 cursor-pointer"
              >
                <Pencil className="w-3 h-3 shrink-0" />
                Edit
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-y-3 gap-x-4 text-sm">
              <div>
                <dt className="text-xs text-gray-500 dark:text-slate-400">Principal lent</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-gray-900 dark:text-slate-100">
                  {formatCurrency(loan.principal)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-gray-500 dark:text-slate-400">Total repayable</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-gray-900 dark:text-slate-100">
                  {formatCurrency(loan.totalRepayable)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-gray-500 dark:text-slate-400">Opened</dt>
                <dd className="mt-0.5 text-gray-900 dark:text-slate-100">
                  {formatDisplayDate(loan.startDate)}
                </dd>
              </div>
              {isClosed || loan.closeDate ? (
                <div>
                  <dt className="text-xs text-gray-500 dark:text-slate-400">Closed</dt>
                  <dd className="mt-0.5 flex items-center gap-2 text-gray-900 dark:text-slate-100">
                    <span>{loan.closeDate ? formatDisplayDate(loan.closeDate) : 'Not set'}</span>
                    <button
                      type="button"
                      onClick={() => onEditLoan(loan)}
                      className="text-xs font-medium text-yellow-800 dark:text-yellow-300 hover:text-yellow-900 dark:hover:text-yellow-200 cursor-pointer"
                    >
                      {loan.closeDate ? 'Edit' : 'Set date'}
                    </button>
                  </dd>
                </div>
              ) : (
                <div>
                  <dt className="text-xs text-gray-500 dark:text-slate-400">Transactions</dt>
                  <dd className="mt-0.5 font-mono tabular-nums text-gray-900 dark:text-slate-100">
                    {accountActivity.length}
                  </dd>
                </div>
              )}
              {(isClosed || loan.closeDate) && (
                <div>
                  <dt className="text-xs text-gray-500 dark:text-slate-400">Transactions</dt>
                  <dd className="mt-0.5 font-mono tabular-nums text-gray-900 dark:text-slate-100">
                    {accountActivity.length}
                  </dd>
                </div>
              )}
            </dl>
            {loan.notes && (
              <div className="mt-4 pt-3 border-t border-gray-100 dark:border-slate-800">
                <p className="text-xs text-gray-500 dark:text-slate-400 mb-1">Notes</p>
                <p className="text-sm text-gray-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                  {loan.notes}
                </p>
              </div>
            )}
          </section>

          <section className="pt-5 border-t border-gray-200 dark:border-slate-800">
            <h3 className="text-xs font-medium text-gray-500 dark:text-slate-400 mb-3">
              Transactions ({accountActivity.length})
            </h3>

            {accountActivity.length === 0 ? (
              <p className="py-6 text-sm text-gray-500 dark:text-slate-400 text-center border border-dashed border-gray-200 dark:border-slate-700 rounded-lg">
                No transactions logged yet. Use Lend more or Repayment above to add entries.
              </p>
            ) : (
              <ul className="divide-y divide-gray-200 dark:divide-slate-800 border-t border-b border-gray-200 dark:border-slate-800">
                {accountActivity.map((item) => {
                  const isLoan = item.type === 'loan';
                  return (
                    <li key={item.id} className="py-3 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {isLoan ? (
                            <ArrowUpRight className="w-3.5 h-3.5 text-gray-500 dark:text-slate-400 shrink-0" />
                          ) : (
                            <ArrowDownLeft className="w-3.5 h-3.5 text-yellow-700 dark:text-yellow-300 shrink-0" />
                          )}
                          <p
                            className={`text-sm font-medium font-mono tabular-nums ${
                              isLoan
                                ? 'text-gray-900 dark:text-slate-100'
                                : 'text-yellow-800 dark:text-yellow-300'
                            }`}
                          >
                            {isLoan ? '+' : '-'}
                            {formatCurrency(item.amount)}
                          </p>
                        </div>
                        <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">
                          {getActivityTypeLabel(item)}
                          <span aria-hidden="true"> · </span>
                          {formatDisplayDate(item.date)}
                          {item.source !== 'opening_loan' && (
                            <>
                              <span aria-hidden="true"> · </span>
                              {getActivityMethodLabel(item)}
                            </>
                          )}
                        </p>
                        {item.note && (
                          <p className="mt-1 text-xs text-gray-600 dark:text-slate-400 break-words">
                            {item.note}
                          </p>
                        )}
                      </div>

                      {isClosed || item.source === 'opening_loan' ? null : confirmDeleteItemId === item.id ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteItem(item)}
                            className="min-h-[36px] px-3 py-1 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                          >
                            Remove
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteItemId(null)}
                            className="min-h-[36px] px-2.5 py-1 text-xs text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-0.5 -mr-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onEditItem(loan, item)}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-gray-400 dark:text-slate-500 hover:text-yellow-800 dark:hover:text-yellow-300 rounded-lg transition-colors cursor-pointer"
                            aria-label={`Edit ${isLoan ? 'loan' : 'repayment'} from ${formatDisplayDate(item.date)}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteItemId(item.id)}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-gray-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded-lg transition-colors cursor-pointer"
                            aria-label={`Remove ${isLoan ? 'loan' : 'repayment'} from ${formatDisplayDate(item.date)}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {error && (
            <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2.5">
              {error}
            </p>
          )}
        </div>
      </div>

      <footer className="pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-gray-200 dark:border-slate-800 bg-gray-50/70 dark:bg-slate-800/50 shrink-0">
        <div className="max-w-4xl w-full mx-auto px-5 sm:px-8 pt-3.5">
          {confirmDeleteLoan ? (
            <form
              onSubmit={(e) => void handleDeleteLoan(e)}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <p className="text-xs text-gray-700 dark:text-slate-300">
                Delete {loan.counterparty}&apos;s account and all {accountActivity.length} transaction
                {accountActivity.length === 1 ? '' : 's'}?
              </p>
              <div className="flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteLoan(false)}
                  className="min-h-[40px] px-3.5 py-1.5 text-xs font-medium text-gray-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[40px] px-3.5 py-1.5 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {busy ? 'Deleting...' : 'Delete account'}
                </button>
              </div>
            </form>
          ) : confirmCloseLoan ? (
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-2 flex-1 min-w-0">
                <p className="text-xs text-gray-700 dark:text-slate-300">
                  Close {loan.counterparty}&apos;s account? No more loans or repayments can be added
                  until you reopen it.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="drawer-close-date"
                    className="text-xs font-medium text-gray-700 dark:text-slate-300 whitespace-nowrap"
                  >
                    Close date
                  </label>
                  <input
                    id="drawer-close-date"
                    type="date"
                    min={loan.startDate}
                    value={closeDateInput}
                    onChange={(e) => setCloseDateInput(e.target.value)}
                    className="min-h-[40px] px-2.5 py-1.5 text-base sm:text-xs bg-white dark:bg-slate-950 text-gray-900 dark:text-slate-100 border border-gray-300 dark:border-slate-700 rounded-lg focus:border-yellow-500 dark:focus:border-yellow-300 focus:ring-1 focus:ring-yellow-400 dark:focus:ring-yellow-300"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmCloseLoan(false)}
                  className="min-h-[40px] px-3.5 py-1.5 text-xs font-medium text-gray-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleToggleClosed(true)}
                  className="min-h-[40px] px-3.5 py-1.5 text-xs font-medium text-white bg-gray-900 dark:bg-slate-100 dark:text-slate-900 rounded-lg hover:bg-gray-800 dark:hover:bg-white disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {busy ? 'Closing...' : 'Close account'}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              {isClosed ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleToggleClosed(false)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-medium text-gray-700 dark:text-slate-200 hover:text-gray-900 dark:hover:text-white cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  Reopen account
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteLoan(false);
                    setCloseDateInput(loan.closeDate || getTodayIsoDate());
                    setConfirmCloseLoan(true);
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-medium text-gray-700 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white cursor-pointer whitespace-nowrap"
                >
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  Close account
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setConfirmCloseLoan(false);
                  setConfirmDeleteLoan(true);
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 hover:text-red-800 dark:hover:text-red-300 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                Delete account
              </button>
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}
