import { ArrowDownLeft, ArrowUpRight, Lock, Pencil, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { LedgerActivityItem, LoanRecord, TransactionType } from '../types';
import { deleteActivityItem } from '../lib/ledgerService';
import {
  compareActivityAsc,
  formatCurrency,
  formatDisplayDate,
  getActivityMethodLabel,
  getActivityTypeLabel,
} from '../lib/validation';

interface LoansTableProps {
  loans: LoanRecord[];
  loading: boolean;
  emptyTitle: string;
  emptyDescription: string;
  onSelectLoan: (loan: LoanRecord) => void;
  onAddTransaction: (loan: LoanRecord, type: TransactionType) => void;
  onNewLoan: () => void;
}

export function LoansTable({
  loans,
  loading,
  emptyTitle,
  emptyDescription,
  onSelectLoan,
  onAddTransaction,
  onNewLoan,
}: LoansTableProps) {
  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl divide-y divide-gray-200 dark:divide-slate-800">
        {[1, 2, 3].map((row) => (
          <div key={row} className="px-5 py-4 flex items-center justify-between gap-4 animate-pulse">
            <div className="space-y-2 flex-1">
              <div className="h-4 w-40 bg-gray-100 dark:bg-slate-800 rounded" />
              <div className="h-3 w-56 bg-gray-100 dark:bg-slate-800 rounded" />
            </div>
            <div className="h-4 w-24 bg-gray-100 dark:bg-slate-800 rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (loans.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl px-6 py-14 text-center">
        <h3 className="text-base font-medium text-gray-900 dark:text-slate-100">{emptyTitle}</h3>
        <p className="mt-1.5 text-sm text-gray-500 dark:text-slate-400 max-w-sm mx-auto">
          {emptyDescription}
        </p>
        <button
          type="button"
          onClick={onNewLoan}
          className="mt-5 min-h-[44px] px-5 py-2 text-sm font-medium text-yellow-950 bg-yellow-300 hover:bg-yellow-400 border border-yellow-400/70 dark:text-yellow-950 dark:bg-yellow-300 dark:hover:bg-yellow-200 dark:border-yellow-300/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
        >
          Add first borrower
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl overflow-hidden">
      {/* Mobile stacked touch rows */}
      <ul className="md:hidden divide-y divide-gray-200 dark:divide-slate-800">
        {loans.map((loan) => {
          const remaining = Math.max(
            0,
            Math.round((loan.totalRepayable - loan.amountRepaid) * 100) / 100,
          );
          const progress =
            loan.totalRepayable <= 0
              ? 100
              : Math.min(100, Math.round((loan.amountRepaid / loan.totalRepayable) * 100));
          const isPaid = loan.status === 'paid';
          const isClosed = loan.status === 'closed';

          return (
            <li
              key={loan.id}
              onClick={() => onSelectLoan(loan)}
              className="p-4 active:bg-gray-50 dark:active:bg-slate-800/70 transition-colors cursor-pointer space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-medium text-gray-900 dark:text-slate-100 truncate">
                    {loan.counterparty}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400 truncate">
                    {loan.title || `Opened ${formatDisplayDate(loan.startDate)}`}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[15px] font-semibold font-mono tabular-nums text-gray-900 dark:text-slate-100">
                    {formatCurrency(remaining)}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-gray-500 dark:text-slate-400">
                    of {formatCurrency(loan.totalRepayable)}
                  </p>
                </div>
              </div>

              <div className="h-1.5 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    isClosed
                      ? 'bg-gray-400 dark:bg-slate-500'
                      : isPaid
                        ? 'bg-emerald-600 dark:bg-emerald-500'
                        : 'bg-yellow-400 dark:bg-yellow-300'
                  }`}
                  style={{ width: `${progress}%` }}
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <span
                  className={
                    isClosed
                      ? 'inline-flex items-center gap-1 text-gray-500 dark:text-slate-400 text-xs font-medium'
                      : isPaid
                        ? 'text-emerald-700 dark:text-emerald-400 text-xs font-medium'
                        : 'text-gray-500 dark:text-slate-400 text-xs'
                  }
                >
                  {isClosed && <Lock className="w-3 h-3 shrink-0" />}
                  {isClosed ? 'Closed' : isPaid ? 'Paid off' : `${progress}% repaid`}
                </span>
                <div
                  className="flex items-center gap-2 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  {isClosed ? (
                    <span className="text-xs text-gray-400 dark:text-slate-500 px-2 py-2">
                      View only
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onAddTransaction(loan, 'loan')}
                        className="min-h-[40px] px-3 py-2 text-xs font-medium text-gray-700 dark:text-slate-200 bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        + Lend
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddTransaction(loan, 'repayment')}
                        className="min-h-[40px] px-3 py-2 text-xs font-medium text-yellow-950 dark:text-yellow-200 bg-yellow-100 dark:bg-yellow-400/15 hover:bg-yellow-200 dark:hover:bg-yellow-400/25 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Repay
                      </button>
                    </>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {/* Desktop high-density table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-gray-200 dark:border-slate-800 bg-gray-50/70 dark:bg-slate-800/50 text-xs font-medium text-gray-500 dark:text-slate-400">
              <th className="py-3 pl-5 pr-4 whitespace-nowrap">Borrower</th>
              <th className="py-3 px-4 whitespace-nowrap">Status</th>
              <th className="py-3 px-4 whitespace-nowrap">Progress</th>
              <th className="py-3 px-4 text-right whitespace-nowrap">Total lent</th>
              <th className="py-3 px-4 text-right whitespace-nowrap">Balance</th>
              <th className="py-3 pl-4 pr-5 text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-slate-800 text-sm">
            {loans.map((loan) => {
              const remaining = Math.max(
                0,
                Math.round((loan.totalRepayable - loan.amountRepaid) * 100) / 100,
              );
              const progress =
                loan.totalRepayable <= 0
                  ? 100
                  : Math.min(100, Math.round((loan.amountRepaid / loan.totalRepayable) * 100));
              const isPaid = loan.status === 'paid';
              const isClosed = loan.status === 'closed';

              return (
                <tr
                  key={loan.id}
                  onClick={() => onSelectLoan(loan)}
                  className="hover:bg-gray-50/80 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                >
                  <td className="py-3.5 pl-5 pr-4">
                    <div className="font-medium text-gray-900 dark:text-slate-100 truncate max-w-[240px]">
                      {loan.counterparty}
                    </div>
                    <div className="mt-0.5 text-xs text-gray-500 dark:text-slate-400 truncate max-w-[240px]">
                      {loan.title || `Opened ${formatDisplayDate(loan.startDate)}`}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <span
                      className={
                        isClosed
                          ? 'inline-flex items-center gap-1 text-gray-500 dark:text-slate-400 text-xs font-medium'
                          : isPaid
                            ? 'text-emerald-700 dark:text-emerald-400 text-xs font-medium'
                            : 'text-gray-600 dark:text-slate-300 text-xs'
                      }
                    >
                      {isClosed && <Lock className="w-3 h-3 shrink-0" />}
                      {isClosed ? 'Closed' : isPaid ? 'Paid off' : 'Active'}
                    </span>
                  </td>

                  <td className="py-3.5 px-4">
                    <div className="w-28">
                      <div className="h-1.5 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            isClosed
                              ? 'bg-gray-400 dark:bg-slate-500'
                              : isPaid
                                ? 'bg-emerald-600 dark:bg-emerald-500'
                                : 'bg-yellow-400 dark:bg-yellow-300'
                          }`}
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                      <p className="mt-1 text-[11px] font-mono tabular-nums text-gray-500 dark:text-slate-400">
                        {progress}%
                      </p>
                    </div>
                  </td>

                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-gray-600 dark:text-slate-400 whitespace-nowrap">
                    {formatCurrency(loan.totalRepayable)}
                  </td>

                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-gray-900 dark:text-slate-100 whitespace-nowrap">
                    {formatCurrency(remaining)}
                  </td>

                  <td
                    className="py-3.5 pl-4 pr-5 text-right whitespace-nowrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {isClosed ? (
                      <span className="text-xs text-gray-400 dark:text-slate-500">Closed</span>
                    ) : (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onAddTransaction(loan, 'loan')}
                          className="px-2.5 py-1.5 text-xs font-medium text-gray-700 dark:text-slate-200 bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                        >
                          + Lend
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddTransaction(loan, 'repayment')}
                          className="px-2.5 py-1.5 text-xs font-medium text-yellow-950 dark:text-yellow-200 bg-yellow-100 dark:bg-yellow-400/15 hover:bg-yellow-200 dark:hover:bg-yellow-400/25 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Repay
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface HistoryViewProps {
  items: LedgerActivityItem[];
  closedLoanIds: Set<string>;
  loading: boolean;
  onSelectLoanById: (loanId: string) => void;
  onEditItem: (item: LedgerActivityItem) => void;
  onToast: (message: string) => void;
}

export function HistoryView({
  items,
  closedLoanIds,
  loading,
  onSelectLoanById,
  onEditItem,
  onToast,
}: HistoryViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | TransactionType>('all');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...items]
      .sort(compareActivityAsc)
      .filter((item) => {
        if (filter !== 'all' && item.type !== filter) return false;
        if (!q) return true;
        return (
          item.counterparty.toLowerCase().includes(q) ||
          item.note.toLowerCase().includes(q) ||
          getActivityTypeLabel(item).toLowerCase().includes(q) ||
          getActivityMethodLabel(item).toLowerCase().includes(q)
        );
      });
  }, [items, search, filter]);

  async function handleRemove(item: LedgerActivityItem) {
    setBusyId(item.id);
    try {
      await deleteActivityItem(item);
      setConfirmId(null);
      onToast(
        item.type === 'loan'
          ? `Removed loan entry of ${formatCurrency(item.amount)}.`
          : `Removed repayment of ${formatCurrency(item.amount)}.`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to remove entry.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-gray-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search borrower, note, or method..."
            className="w-full min-h-[44px] sm:min-h-[40px] pl-9 pr-3 py-2 text-base sm:text-sm bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 placeholder:text-gray-400 dark:placeholder:text-slate-500 border border-gray-200 dark:border-slate-800 rounded-lg focus:border-yellow-500 dark:focus:border-yellow-300 focus:ring-1 focus:ring-yellow-400 dark:focus:ring-yellow-300"
          />
        </div>

        <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 bg-gray-100 dark:bg-slate-800 rounded-lg">
          {(
            [
              { value: 'all', label: 'All' },
              { value: 'loan', label: 'Loans' },
              { value: 'repayment', label: 'Repayments' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setFilter(tab.value)}
              className={`min-h-[38px] sm:min-h-[32px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                filter === tab.value
                  ? 'bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 shadow-xs'
                  : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl divide-y divide-gray-200 dark:divide-slate-800">
          {[1, 2, 3].map((row) => (
            <div key={row} className="px-5 py-4 flex items-center justify-between animate-pulse">
              <div className="h-4 w-48 bg-gray-100 dark:bg-slate-800 rounded" />
              <div className="h-4 w-24 bg-gray-100 dark:bg-slate-800 rounded" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl px-6 py-14 text-center">
          <h3 className="text-base font-medium text-gray-900 dark:text-slate-100">
            No transactions found
          </h3>
          <p className="mt-1.5 text-sm text-gray-500 dark:text-slate-400">
            {items.length === 0
              ? 'Loans added and repayments received will appear here in chronological order.'
              : 'Try adjusting your search or filter.'}
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {/* Mobile stacked rows */}
          <ul className="md:hidden divide-y divide-gray-200 dark:divide-slate-800">
            {filtered.map((item) => {
              const isLoan = item.type === 'loan';
              return (
                <li
                  key={item.id}
                  onClick={() => onSelectLoanById(item.loanId)}
                  className="p-4 active:bg-gray-50 dark:active:bg-slate-800/70 transition-colors cursor-pointer flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-[15px] font-medium text-gray-900 dark:text-slate-100 truncate">
                      {item.counterparty}
                    </p>
                    <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400 flex items-center gap-1">
                      {isLoan ? (
                        <ArrowUpRight className="w-3.5 h-3.5 text-gray-500 dark:text-slate-400 shrink-0" />
                      ) : (
                        <ArrowDownLeft className="w-3.5 h-3.5 text-yellow-700 dark:text-yellow-300 shrink-0" />
                      )}
                      <span>{getActivityTypeLabel(item)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDisplayDate(item.date)}</span>
                    </p>
                    {item.note && (
                      <p className="mt-1 text-xs text-gray-600 dark:text-slate-400 truncate">
                        {item.note}
                      </p>
                    )}
                  </div>

                  <div
                    className="flex flex-col items-end gap-1.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span
                      className={`text-[15px] font-mono tabular-nums font-semibold ${
                        isLoan
                          ? 'text-gray-900 dark:text-slate-100'
                          : 'text-yellow-800 dark:text-yellow-300'
                      }`}
                    >
                      {isLoan ? '+' : '-'}
                      {formatCurrency(item.amount)}
                    </span>
                    {item.source === 'opening_loan' || closedLoanIds.has(item.loanId) ? null : confirmId === item.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void handleRemove(item)}
                          className="min-h-[34px] px-2.5 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmId(null)}
                          className="min-h-[34px] px-2 text-xs text-gray-600 dark:text-slate-300 cursor-pointer whitespace-nowrap"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-0.5 -mr-2">
                        <button
                          type="button"
                          onClick={() => onEditItem(item)}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center text-gray-400 dark:text-slate-500 hover:text-yellow-800 dark:hover:text-yellow-300 rounded-md cursor-pointer"
                          aria-label={`Edit entry from ${formatDisplayDate(item.date)}`}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmId(item.id)}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center text-gray-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded-md cursor-pointer"
                          aria-label={`Remove entry from ${formatDisplayDate(item.date)}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-200 dark:border-slate-800 bg-gray-50/70 dark:bg-slate-800/50 text-xs font-medium text-gray-500 dark:text-slate-400">
                  <th className="py-3 pl-5 pr-4 whitespace-nowrap">Date</th>
                  <th className="py-3 px-4 whitespace-nowrap">Borrower</th>
                  <th className="py-3 px-4 whitespace-nowrap">Type</th>
                  <th className="py-3 px-4 whitespace-nowrap">Method</th>
                  <th className="py-3 px-4 whitespace-nowrap hidden lg:table-cell">Note</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Amount</th>
                  <th className="py-3 pl-4 pr-5 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-slate-800 text-sm">
                {filtered.map((item) => {
                  const isLoan = item.type === 'loan';
                  return (
                    <tr
                      key={item.id}
                      onClick={() => onSelectLoanById(item.loanId)}
                      className="hover:bg-gray-50/80 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 pl-5 pr-4 text-xs text-gray-600 dark:text-slate-300 whitespace-nowrap">
                        {formatDisplayDate(item.date)}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-gray-900 dark:text-slate-100 truncate max-w-[200px]">
                        {item.counterparty}
                      </td>
                      <td className="py-3.5 px-4 text-xs whitespace-nowrap">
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
                      <td className="py-3.5 px-4 text-xs text-gray-600 dark:text-slate-300 whitespace-nowrap">
                        {getActivityMethodLabel(item)}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-gray-500 dark:text-slate-400 hidden lg:table-cell truncate max-w-[220px]">
                        {item.note || '—'}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          isLoan
                            ? 'text-gray-900 dark:text-slate-100'
                            : 'text-yellow-800 dark:text-yellow-300'
                        }`}
                      >
                        {isLoan ? '+' : '-'}
                        {formatCurrency(item.amount)}
                      </td>
                      <td
                        className="py-3.5 pl-4 pr-5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {item.source === 'opening_loan' || closedLoanIds.has(item.loanId) ? (
                          <span className="text-xs text-gray-300 dark:text-slate-600">—</span>
                        ) : confirmId === item.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() => void handleRemove(item)}
                              className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 rounded hover:bg-red-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                            >
                              Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmId(null)}
                              className="px-2 py-1 text-xs text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => onEditItem(item)}
                              className="p-1.5 text-gray-400 dark:text-slate-500 hover:text-yellow-800 dark:hover:text-yellow-300 rounded transition-colors cursor-pointer"
                              aria-label={`Edit entry from ${formatDisplayDate(item.date)}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmId(item.id)}
                              className="p-1.5 text-gray-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded transition-colors cursor-pointer"
                              aria-label={`Remove entry from ${formatDisplayDate(item.date)}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
