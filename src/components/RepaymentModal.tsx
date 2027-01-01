import { X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import type { LoanRecord, PaymentMethod, TransactionType } from '../types';
import { recordAccountTransaction } from '../lib/ledgerService';
import {
  computeTotalRepayable,
  formatCurrency,
  getRemainingBalance,
  getTodayIsoDate,
  PAYMENT_METHODS,
  roundMoney,
  SCHEMA_LIMITS,
} from '../lib/validation';

interface RepaymentModalProps {
  loan: LoanRecord | null;
  initialType?: TransactionType;
  onClose: () => void;
  onSaved?: (message: string) => void;
}

export function RepaymentModal({
  loan,
  initialType = 'repayment',
  onClose,
  onSaved,
}: RepaymentModalProps) {
  const [txType, setTxType] = useState<TransactionType>(initialType);
  const [amount, setAmount] = useState('');
  const [interestRate, setInterestRate] = useState('0');
  const [date, setDate] = useState(getTodayIsoDate());
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loan) return;
    setError(null);
    setTxType(initialType);
    setAmount('');
    setInterestRate('0');
    setDate(getTodayIsoDate());
    setMethod('bank_transfer');
    setNote('');
  }, [loan, initialType]);

  if (!loan) return null;

  const currentBalance = getRemainingBalance(loan);
  const parsedAmount = Number(amount);
  const parsedRate = Number(interestRate || 0);
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0;
  const validRate =
    Number.isFinite(parsedRate) && parsedRate >= 0 && parsedRate <= SCHEMA_LIMITS.INTEREST_RATE_MAX;
  const totalAdded =
    validAmount && validRate ? computeTotalRepayable(parsedAmount, parsedRate) : 0;

  const projectedBalance = validAmount
    ? txType === 'loan'
      ? roundMoney(currentBalance + totalAdded)
      : Math.max(0, roundMoney(currentBalance - parsedAmount))
    : null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!loan) return;
    setError(null);
    setSubmitting(true);

    try {
      await recordAccountTransaction({
        loanId: loan.id,
        type: txType,
        amount: parsedAmount,
        interestRate: txType === 'loan' ? parsedRate : 0,
        date,
        method,
        note,
      });
      onSaved?.(
        txType === 'loan'
          ? `Added ${formatCurrency(totalAdded)} to ${loan.counterparty}.`
          : `Logged ${formatCurrency(parsedAmount)} repayment from ${loan.counterparty}.`,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save entry.');
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass =
    'w-full min-h-[44px] px-3 py-2 text-base sm:text-sm bg-white dark:bg-slate-950 text-gray-900 dark:text-slate-100 placeholder:text-gray-400 dark:placeholder:text-slate-500 border border-gray-300 dark:border-slate-700 rounded-lg focus:border-teal-700 dark:focus:border-teal-500 focus:ring-1 focus:ring-teal-700 dark:focus:ring-teal-500';

  return (
    <div
      className="fixed inset-0 z-50 bg-gray-900/45 dark:bg-black/65 sm:backdrop-blur-[1px] flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="repayment-modal-title"
    >
      <div
        className="w-full sm:max-w-md max-h-[92dvh] flex flex-col bg-white dark:bg-slate-900 border-t sm:border border-gray-200 dark:border-slate-800 rounded-t-2xl sm:rounded-xl overflow-hidden animate-modal-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-gray-300 dark:bg-slate-700" aria-hidden="true" />
        </div>

        <div className="px-5 sm:px-6 py-3.5 sm:py-4 border-b border-gray-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="min-w-0">
            <h2
              id="repayment-modal-title"
              className="text-base font-semibold text-gray-900 dark:text-slate-100 truncate"
            >
              {loan.counterparty}
            </h2>
            <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5 truncate">
              {txType === 'loan' ? 'Add a new loan to this account' : 'Log a repayment received'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center text-gray-500 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4"
        >
          <div className="grid grid-cols-2 gap-1 p-1 bg-gray-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setTxType('loan');
                setAmount('');
              }}
              className={`min-h-[40px] px-3 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                txType === 'loan'
                  ? 'bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 shadow-xs'
                  : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100'
              }`}
            >
              Lend more
            </button>
            <button
              type="button"
              onClick={() => {
                setTxType('repayment');
                setAmount('');
              }}
              className={`min-h-[40px] px-3 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                txType === 'repayment'
                  ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                  : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100'
              }`}
            >
              Repayment
            </button>
          </div>

          <div className="px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800/70 border border-gray-200 dark:border-slate-700 rounded-lg flex items-center justify-between text-xs">
            <span className="text-gray-600 dark:text-slate-300">Current balance</span>
            <span className="font-mono tabular-nums font-semibold text-gray-900 dark:text-slate-100">
              {formatCurrency(currentBalance)}
            </span>
          </div>

          <div className={txType === 'loan' ? 'grid grid-cols-2 gap-3' : ''}>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="tx-amount"
                  className="text-xs font-medium text-gray-700 dark:text-slate-300"
                >
                  {txType === 'loan' ? 'Amount (£)' : 'Amount (£)'}
                </label>
                {txType === 'repayment' && currentBalance > 0 && (
                  <button
                    type="button"
                    onClick={() => setAmount(currentBalance.toFixed(2))}
                    className="min-h-[28px] px-2 -mr-2 text-xs font-medium text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 cursor-pointer whitespace-nowrap"
                  >
                    Pay full balance
                  </button>
                )}
              </div>
              <input
                id="tx-amount"
                type="number"
                inputMode="decimal"
                required
                min="0.01"
                max={SCHEMA_LIMITS.REPAYMENT_AMOUNT_MAX}
                step="0.01"
                autoFocus
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>

            {txType === 'loan' && (
              <div>
                <label
                  htmlFor="tx-interest"
                  className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
                >
                  Flat interest %
                </label>
                <input
                  id="tx-interest"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max={SCHEMA_LIMITS.INTEREST_RATE_MAX}
                  step="0.1"
                  value={interestRate}
                  onChange={(e) => setInterestRate(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="tx-date"
                className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
              >
                Date
              </label>
              <input
                id="tx-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor="tx-method"
                className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
              >
                Method
              </label>
              <select
                id="tx-method"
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

          <div>
            <label
              htmlFor="tx-note"
              className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
            >
              Note <span className="text-gray-400 dark:text-slate-500 font-normal">(optional)</span>
            </label>
            <input
              id="tx-note"
              type="text"
              maxLength={SCHEMA_LIMITS.REPAYMENT_NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                txType === 'loan' ? 'e.g. Car tyres, extra cash' : 'e.g. Monthly installment'
              }
              className={inputClass}
            />
          </div>

          {projectedBalance !== null && (
            <div className="px-3.5 py-2.5 bg-teal-50/70 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-900 rounded-lg flex items-center justify-between text-xs">
              <span className="text-teal-900 dark:text-teal-200">New balance after entry</span>
              <span className="font-mono tabular-nums font-semibold text-teal-900 dark:text-teal-200">
                {formatCurrency(projectedBalance)}
              </span>
            </div>
          )}

          {error && (
            <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2.5">
              {error}
            </p>
          )}

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-gray-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-5 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {submitting
                ? 'Saving...'
                : txType === 'loan'
                  ? 'Add to loan'
                  : 'Record repayment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
