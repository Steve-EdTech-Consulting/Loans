import { X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import type { LoanRecord, PaymentMethod, TransactionType } from '../types';
import {
  createBorrowerAccount,
  recordAccountTransaction,
  updateBorrowerAccount,
} from '../lib/ledgerService';
import {
  computeTotalRepayable,
  formatCurrency,
  getRemainingBalance,
  getTodayIsoDate,
  PAYMENT_METHODS,
  roundMoney,
  SCHEMA_LIMITS,
} from '../lib/validation';

interface LoanModalProps {
  open: boolean;
  onClose: () => void;
  accounts: LoanRecord[];
  editingLoan?: LoanRecord | null;
  onSaved?: (message: string, loanId?: string) => void;
}

export function LoanModal({
  open,
  onClose,
  accounts,
  editingLoan = null,
  onSaved,
}: LoanModalProps) {
  const isEditing = Boolean(editingLoan);
  const openAccounts = accounts.filter((a) => a.status !== 'closed');
  const hasAccounts = openAccounts.length > 0;

  const [targetMode, setTargetMode] = useState<'new' | 'existing'>('new');
  const [selectedLoanId, setSelectedLoanId] = useState<string>('');
  const [txType, setTxType] = useState<TransactionType>('loan');

  // Shared / New account fields
  const [counterparty, setCounterparty] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [interestRate, setInterestRate] = useState('0');
  const [date, setDate] = useState(getTodayIsoDate());
  const [closeDate, setCloseDate] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingLoan) {
      setCounterparty(editingLoan.counterparty);
      setTitle(editingLoan.title);
      setDate(editingLoan.startDate);
      setCloseDate(editingLoan.closeDate ?? '');
      setNotes(editingLoan.notes);
    } else {
      setTargetMode('new');
      setSelectedLoanId(openAccounts[0]?.id ?? '');
      setTxType('loan');
      setCounterparty('');
      setTitle('');
      setAmount('');
      setInterestRate('0');
      setDate(getTodayIsoDate());
      setCloseDate('');
      setMethod('bank_transfer');
      setNotes('');
    }
  }, [open, editingLoan, accounts]);

  if (!open) return null;

  const selectedAccount = openAccounts.find((a) => a.id === selectedLoanId) ?? null;
  const currentBalance = selectedAccount ? getRemainingBalance(selectedAccount) : 0;

  const parsedAmount = Number(amount);
  const parsedRate = Number(interestRate || 0);
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0;
  const validRate =
    Number.isFinite(parsedRate) && parsedRate >= 0 && parsedRate <= SCHEMA_LIMITS.INTEREST_RATE_MAX;
  const totalWithInterest =
    validAmount && validRate ? computeTotalRepayable(parsedAmount, parsedRate) : 0;

  const projectedBalance =
    targetMode === 'existing' && selectedAccount && validAmount
      ? txType === 'loan'
        ? roundMoney(currentBalance + totalWithInterest)
        : Math.max(0, roundMoney(currentBalance - parsedAmount))
      : null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (editingLoan) {
        await updateBorrowerAccount(editingLoan, {
          counterparty,
          title,
          startDate: date,
          dueDate: editingLoan.dueDate ?? '',
          closeDate,
          notes,
        });
        onSaved?.('Account updated.', editingLoan.id);
      } else if (targetMode === 'existing' && selectedAccount) {
        await recordAccountTransaction({
          loanId: selectedAccount.id,
          type: txType,
          amount: parsedAmount,
          interestRate: txType === 'loan' ? parsedRate : 0,
          date,
          method,
          note: notes,
        });
        onSaved?.(
          txType === 'loan'
            ? `Added ${formatCurrency(totalWithInterest)} to ${selectedAccount.counterparty}.`
            : `Logged ${formatCurrency(parsedAmount)} repayment from ${selectedAccount.counterparty}.`,
          selectedAccount.id,
        );
      } else {
        const newId = await createBorrowerAccount({
          counterparty,
          title,
          principal: parsedAmount,
          interestRate: parsedRate,
          startDate: date,
          dueDate: '',
          method,
          notes,
        });
        onSaved?.(`Created account for ${counterparty.trim()}.`, newId);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save entry.');
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass =
    'w-full min-h-[44px] px-3 py-2 text-base sm:text-sm bg-white dark:bg-slate-950 text-gray-900 dark:text-slate-100 placeholder:text-gray-400 dark:placeholder:text-slate-500 border border-gray-300 dark:border-slate-700 rounded-lg focus:border-yellow-500 dark:focus:border-yellow-300 focus:ring-1 focus:ring-yellow-400 dark:focus:ring-yellow-300';

  const modalTitle = isEditing
    ? 'Edit account'
    : targetMode === 'existing'
      ? txType === 'loan'
        ? 'Add to loan'
        : 'Log repayment'
      : 'New borrower';

  return (
    <div
      className="fixed inset-0 z-50 bg-gray-900/45 dark:bg-black/65 sm:backdrop-blur-[1px] flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="loan-modal-title"
    >
      <div
        className="w-full sm:max-w-lg max-h-[92dvh] flex flex-col bg-white dark:bg-slate-900 border-t sm:border border-gray-200 dark:border-slate-800 rounded-t-2xl sm:rounded-xl overflow-hidden animate-modal-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-gray-300 dark:bg-slate-700" aria-hidden="true" />
        </div>

        <div className="px-5 sm:px-6 py-3.5 sm:py-4 border-b border-gray-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <h2 id="loan-modal-title" className="text-base font-semibold text-gray-900 dark:text-slate-100">
            {modalTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center text-gray-500 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4"
        >
          {!isEditing && hasAccounts && (
            <div className="grid grid-cols-2 gap-1 p-1 bg-gray-100 dark:bg-slate-800 rounded-lg">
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
              <button
                type="button"
                onClick={() => {
                  setTargetMode('existing');
                  if (!selectedLoanId && openAccounts[0]) setSelectedLoanId(openAccounts[0].id);
                }}
                className={`min-h-[38px] px-3 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  targetMode === 'existing'
                    ? 'bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 shadow-xs'
                    : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100'
                }`}
              >
                Existing person
              </button>
            </div>
          )}

          {!isEditing && targetMode === 'existing' && (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="select-borrower"
                  className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
                >
                  Select person
                </label>
                <select
                  id="select-borrower"
                  value={selectedLoanId}
                  onChange={(e) => {
                    setSelectedLoanId(e.target.value);
                    setAmount('');
                  }}
                  className={inputClass}
                >
                  {openAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.counterparty} ({formatCurrency(getRemainingBalance(account))} balance)
                    </option>
                  ))}
                </select>
              </div>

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
                      ? 'bg-white dark:bg-slate-900 text-yellow-800 dark:text-yellow-300 shadow-xs'
                      : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100'
                  }`}
                >
                  Repayment
                </button>
              </div>

              {selectedAccount && (
                <div className="px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800/70 border border-gray-200 dark:border-slate-700 rounded-lg flex items-center justify-between text-xs">
                  <span className="text-gray-600 dark:text-slate-300">Current balance</span>
                  <span className="font-mono tabular-nums font-semibold text-gray-900 dark:text-slate-100">
                    {formatCurrency(currentBalance)}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className={txType === 'repayment' ? 'sm:col-span-2' : ''}>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="existing-amount"
                      className="text-xs font-medium text-gray-700 dark:text-slate-300"
                    >
                      {txType === 'loan' ? 'Amount to add (£)' : 'Repayment amount (£)'}
                    </label>
                    {txType === 'repayment' && currentBalance > 0 && (
                      <button
                        type="button"
                        onClick={() => setAmount(currentBalance.toFixed(2))}
                        className="text-xs font-medium text-yellow-800 dark:text-yellow-300 hover:text-yellow-900 dark:hover:text-yellow-200 cursor-pointer"
                      >
                        Pay full balance
                      </button>
                    )}
                  </div>
                  <input
                    id="existing-amount"
                    type="number"
                    inputMode="decimal"
                    required
                    min="0.01"
                    max={SCHEMA_LIMITS.REPAYMENT_AMOUNT_MAX}
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>

                {txType === 'loan' && (
                  <div>
                    <label
                      htmlFor="existing-interest"
                      className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
                    >
                      Flat interest %
                    </label>
                    <input
                      id="existing-interest"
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

                <div>
                  <label
                    htmlFor="existing-date"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
                  >
                    Date
                  </label>
                  <input
                    id="existing-date"
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label
                    htmlFor="existing-method"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
                  >
                    Method
                  </label>
                  <select
                    id="existing-method"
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

                <div className="sm:col-span-2">
                  <label
                    htmlFor="existing-note"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
                  >
                    Note <span className="text-gray-400 dark:text-slate-500 font-normal">(optional)</span>
                  </label>
                  <input
                    id="existing-note"
                    type="text"
                    maxLength={SCHEMA_LIMITS.REPAYMENT_NOTE_MAX}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={
                      txType === 'loan' ? 'e.g. Extra for MOT repairs' : 'e.g. Bank transfer'
                    }
                    className={inputClass}
                  />
                </div>
              </div>

              {projectedBalance !== null && (
                <div className="px-3.5 py-2.5 bg-yellow-50 dark:bg-yellow-400/10 border border-yellow-200 dark:border-yellow-400/30 rounded-lg flex items-center justify-between text-xs">
                  <span className="text-yellow-900 dark:text-yellow-200">New account balance</span>
                  <span className="font-mono tabular-nums font-semibold text-yellow-900 dark:text-yellow-200">
                    {formatCurrency(projectedBalance)}
                  </span>
                </div>
              )}
            </div>
          )}

          {(isEditing || targetMode === 'new') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label
                  htmlFor="counterparty"
                  className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
                >
                  Borrower name
                </label>
                <input
                  id="counterparty"
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.COUNTERPARTY_MAX}
                  value={counterparty}
                  onChange={(e) => setCounterparty(e.target.value)}
                  placeholder="e.g. Maya Patel"
                  className={inputClass}
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="loan-title"
                  className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
                >
                  Label or purpose{' '}
                  <span className="text-gray-400 dark:text-slate-500 font-normal">(optional)</span>
                </label>
                <input
                  id="loan-title"
                  type="text"
                  maxLength={SCHEMA_LIMITS.TITLE_MAX}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Personal account, car repair"
                  className={inputClass}
                />
              </div>

              {!isEditing && (
                <>
                  <div>
                    <label
                      htmlFor="principal"
                      className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
                    >
                      Opening loan (£)
                    </label>
                    <input
                      id="principal"
                      type="number"
                      inputMode="decimal"
                      required
                      min="0.01"
                      max={SCHEMA_LIMITS.PRINCIPAL_MAX}
                      step="0.01"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="0.00"
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="interest"
                      className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
                    >
                      Flat interest %
                    </label>
                    <input
                      id="interest"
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

                  {validAmount && validRate && parsedRate > 0 && (
                    <div className="sm:col-span-2 px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800/70 border border-gray-200 dark:border-slate-700 rounded-lg flex items-center justify-between text-xs">
                      <span className="text-gray-600 dark:text-slate-300">
                        Opening balance with {parsedRate}% flat interest
                      </span>
                      <span className="font-mono tabular-nums font-medium text-gray-900 dark:text-slate-100">
                        {formatCurrency(totalWithInterest)}
                      </span>
                    </div>
                  )}

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="opening-method"
                      className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
                    >
                      Method
                    </label>
                    <select
                      id="opening-method"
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
                </>
              )}

              <div className={isEditing ? '' : 'sm:col-span-2'}>
                <label
                  htmlFor="start-date"
                  className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
                >
                  {isEditing ? 'Opened date' : 'Date'}
                </label>
                <input
                  id="start-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={inputClass}
                />
              </div>

              {isEditing && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="close-date"
                      className="text-xs font-medium text-gray-700 dark:text-slate-300"
                    >
                      Close date{' '}
                      <span className="text-gray-400 dark:text-slate-500 font-normal">(optional)</span>
                    </label>
                    {closeDate && (
                      <button
                        type="button"
                        onClick={() => setCloseDate('')}
                        className="text-xs font-medium text-yellow-800 dark:text-yellow-300 hover:text-yellow-900 dark:hover:text-yellow-200 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <input
                    id="close-date"
                    type="date"
                    min={date || undefined}
                    value={closeDate}
                    onChange={(e) => setCloseDate(e.target.value)}
                    className={inputClass}
                  />
                  <p className="mt-1 text-[11px] text-gray-500 dark:text-slate-400">
                    Used as the end date in Reports when the account is closed.
                  </p>
                </div>
              )}

              <div className="sm:col-span-2">
                <label
                  htmlFor="loan-notes"
                  className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1.5"
                >
                  Notes{' '}
                  <span className="text-gray-400 dark:text-slate-500 font-normal">(optional)</span>
                </label>
                <textarea
                  id="loan-notes"
                  rows={2}
                  maxLength={SCHEMA_LIMITS.NOTES_MAX}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Account terms or reminders"
                  className="w-full px-3 py-2.5 text-base sm:text-sm bg-white dark:bg-slate-950 text-gray-900 dark:text-slate-100 placeholder:text-gray-400 dark:placeholder:text-slate-500 border border-gray-300 dark:border-slate-700 rounded-lg resize-none focus:border-yellow-500 dark:focus:border-yellow-300 focus:ring-1 focus:ring-yellow-400 dark:focus:ring-yellow-300"
                />
              </div>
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
              className="min-h-[44px] px-5 py-2 text-sm font-medium text-yellow-950 bg-yellow-300 hover:bg-yellow-400 border border-yellow-400/70 dark:text-yellow-950 dark:bg-yellow-300 dark:hover:bg-yellow-200 dark:border-yellow-300/60 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {submitting
                ? 'Saving...'
                : isEditing
                  ? 'Save changes'
                  : targetMode === 'existing'
                    ? txType === 'loan'
                      ? 'Add to loan'
                      : 'Record repayment'
                    : 'Create account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
