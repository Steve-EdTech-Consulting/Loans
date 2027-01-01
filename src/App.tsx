import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  BarChart3,
  History,
  LayoutDashboard,
  LogOut,
  Monitor,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AuthGate } from './components/AuthGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HistoryView, LoansTable } from './components/LedgerViews';
import { LoanDrawer } from './components/LoanDrawer';
import { LoanModal } from './components/LoanModal';
import { RepaymentModal } from './components/RepaymentModal';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './lib/firebase';
import { useTheme, type ThemePreference } from './lib/useTheme';
import {
  compareActivityAsc,
  formatCurrency,
  getRemainingBalance,
  roundMoney,
} from './lib/validation';
import type {
  LedgerActivityItem,
  LoanRecord,
  RepaymentRecord,
  TransactionRecord,
  TransactionType,
  ViewRoute,
} from './types';

function MetricAmount({
  amount,
  tone = 'default',
}: {
  amount: number;
  tone?: 'default' | 'positive';
}) {
  const colorClass =
    tone === 'positive'
      ? 'text-yellow-800 dark:text-yellow-300'
      : 'text-gray-900 dark:text-slate-100';

  return (
    <p className={`text-xl sm:text-2xl font-semibold font-mono tabular-nums tracking-tight ${colorClass}`}>
      {formatCurrency(amount, 'GBP')}
    </p>
  );
}

const NAV_ITEMS: Array<{ id: ViewRoute; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'history', label: 'Activity', icon: History },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const THEME_OPTIONS: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'Auto', icon: Monitor },
];

function LedgerApp() {
  const { preference, isDark, setTheme, toggleTheme } = useTheme();

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [legacyRepayments, setLegacyRepayments] = useState<RepaymentRecord[]>([]);
  const [loansLoading, setLoansLoading] = useState(true);
  const [transactionsLoading, setTransactionsLoading] = useState(true);
  const [legacyLoading, setLegacyLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  const [view, setView] = useState<ViewRoute>('overview');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paid' | 'closed'>('all');

  const [loanModalOpen, setLoanModalOpen] = useState(false);
  const [editingLoan, setEditingLoan] = useState<LoanRecord | null>(null);
  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(null);
  const [txTarget, setTxTarget] = useState<{
    loan: LoanRecord;
    type: TransactionType;
    editingItem?: LedgerActivityItem | null;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setLoans([]);
        setTransactions([]);
        setLegacyRepayments([]);
        setLoansLoading(false);
        setTransactionsLoading(false);
        setLegacyLoading(false);
      }
    });
    return unsubscribe;
  }, []);

  const uid = user?.uid ?? null;

  useEffect(() => {
    if (!authReady || !uid) return;
    setLoansLoading(true);
    setDataError(null);

    const loansPath = 'loans';
    const loansQuery = query(
      collection(db, loansPath),
      where('ownerId', '==', uid),
      limit(100),
    );

    const unsubscribe = onSnapshot(
      loansQuery,
      (snapshot) => {
        const rows: LoanRecord[] = snapshot.docs
          .map((docSnap) => {
            const data = docSnap.data() as Omit<LoanRecord, 'id'>;
            return { id: docSnap.id, ...data };
          })
          .filter((row) => row.direction === 'lent');
        const statusOrder = { active: 0, paid: 1, closed: 2 } as const;
        rows.sort((a, b) => {
          if (a.status !== b.status) return statusOrder[a.status] - statusOrder[b.status];
          return a.counterparty.localeCompare(b.counterparty);
        });
        setLoans(rows);
        setLoansLoading(false);
      },
      (error) => {
        setLoansLoading(false);
        setDataError('Unable to load accounts right now. Please refresh or try again shortly.');
        handleFirestoreError(error, OperationType.LIST, loansPath);
      },
    );

    return unsubscribe;
  }, [authReady, uid]);

  useEffect(() => {
    if (!authReady || !uid) return;
    setTransactionsLoading(true);

    const txPath = 'transactions';
    const txQuery = query(collection(db, txPath), where('ownerId', '==', uid), limit(1000));

    const unsubscribe = onSnapshot(
      txQuery,
      (snapshot) => {
        const rows: TransactionRecord[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data() as Omit<TransactionRecord, 'id'>;
          return { id: docSnap.id, ...data };
        });
        setTransactions(rows);
        setTransactionsLoading(false);
      },
      (error) => {
        setTransactionsLoading(false);
        handleFirestoreError(error, OperationType.LIST, txPath);
      },
    );

    return unsubscribe;
  }, [authReady, uid]);

  useEffect(() => {
    if (!authReady || !uid) return;
    setLegacyLoading(true);

    const repaymentsPath = 'repayments';
    const repaymentsQuery = query(
      collection(db, repaymentsPath),
      where('ownerId', '==', uid),
      limit(200),
    );

    const unsubscribe = onSnapshot(
      repaymentsQuery,
      (snapshot) => {
        const rows: RepaymentRecord[] = snapshot.docs
          .map((docSnap) => {
            const data = docSnap.data() as Omit<RepaymentRecord, 'id'>;
            return { id: docSnap.id, ...data };
          })
          .filter((row) => row.direction === 'lent');
        setLegacyRepayments(rows);
        setLegacyLoading(false);
      },
      (error) => {
        setLegacyLoading(false);
        handleFirestoreError(error, OperationType.LIST, repaymentsPath);
      },
    );

    return unsubscribe;
  }, [authReady, uid]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const activityItems = useMemo<LedgerActivityItem[]>(() => {
    const loanTxSumByLoanId = new Map<string, number>();
    const fromTx: LedgerActivityItem[] = transactions.map((tx) => {
      if (tx.type === 'loan') {
        loanTxSumByLoanId.set(
          tx.loanId,
          roundMoney((loanTxSumByLoanId.get(tx.loanId) ?? 0) + tx.amount),
        );
      }
      return {
        id: `tx_${tx.id}`,
        loanId: tx.loanId,
        type: tx.type,
        counterparty: tx.counterparty,
        currency: tx.currency,
        amount: tx.amount,
        date: tx.date,
        method: tx.method,
        note: tx.note,
        source: 'transaction',
        createdMillis: tx.createdAt?.toMillis() ?? 0,
        rawTransaction: tx,
      };
    });

    const fromOpening: LedgerActivityItem[] = [];
    const loansWithOpeningFallback = new Set<string>();

    for (const loan of loans) {
      const txLoanSum = loanTxSumByLoanId.get(loan.id) ?? 0;
      const missingOpeningAmount = roundMoney(loan.totalRepayable - txLoanSum);
      if (missingOpeningAmount > 0.005) {
        loansWithOpeningFallback.add(loan.id);
        const noteParts: string[] = [];
        if (loan.title) noteParts.push(loan.title);
        if (txLoanSum === 0 && loan.interestRate > 0) {
          noteParts.push(`£${loan.principal.toFixed(2)} + ${loan.interestRate}% flat interest`);
        }
        fromOpening.push({
          id: `opening_${loan.id}`,
          loanId: loan.id,
          type: 'loan',
          counterparty: loan.counterparty,
          currency: loan.currency,
          amount: missingOpeningAmount,
          date: loan.startDate,
          method: 'other',
          note: noteParts.join(' · '),
          source: 'opening_loan',
          isInitialLoan: true,
          createdMillis: loan.createdAt?.toMillis() ?? 0,
        });
      }
    }

    const earliestLoanTxByLoanId = new Map<string, LedgerActivityItem>();
    for (const item of fromTx) {
      if (item.type !== 'loan' || loansWithOpeningFallback.has(item.loanId)) continue;
      const existing = earliestLoanTxByLoanId.get(item.loanId);
      if (
        !existing ||
        item.date < existing.date ||
        (item.date === existing.date && item.createdMillis < existing.createdMillis) ||
        (item.date === existing.date &&
          item.createdMillis === existing.createdMillis &&
          item.id < existing.id)
      ) {
        earliestLoanTxByLoanId.set(item.loanId, item);
      }
    }
    earliestLoanTxByLoanId.forEach((item) => {
      item.isInitialLoan = true;
    });

    const fromLegacy: LedgerActivityItem[] = legacyRepayments.map((rep) => ({
      id: `rep_${rep.id}`,
      loanId: rep.loanId,
      type: 'repayment',
      counterparty: rep.counterparty,
      currency: rep.currency,
      amount: rep.amount,
      date: rep.paymentDate,
      method: rep.method,
      note: rep.note || rep.loanTitle,
      source: 'legacy_repayment',
      createdMillis: rep.createdAt?.toMillis() ?? 0,
      rawLegacyRepayment: rep,
    }));

    return [...fromTx, ...fromOpening, ...fromLegacy].sort(compareActivityAsc);
  }, [loans, transactions, legacyRepayments]);

  async function handleSignIn() {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Sign-in could not be completed.');
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    await signOut(auth);
    setSelectedLoanId(null);
    setEditingLoan(null);
    setLoanModalOpen(false);
    setTxTarget(null);
  }

  const selectedLoan = useMemo(
    () => loans.find((loan) => loan.id === selectedLoanId) ?? null,
    [loans, selectedLoanId],
  );

  const closedLoanIds = useMemo(
    () => new Set(loans.filter((l) => l.status === 'closed').map((l) => l.id)),
    [loans],
  );

  const metrics = useMemo(() => {
    const activeLoans = loans.filter((l) => l.status === 'active');
    const paidLoans = loans.filter((l) => l.status === 'paid');
    const closedLoans = loans.filter((l) => l.status === 'closed');
    const openLoans = loans.filter((l) => l.status !== 'closed');

    const outstanding = roundMoney(
      activeLoans.reduce((sum, loan) => sum + getRemainingBalance(loan), 0),
    );
    const totalLent = roundMoney(openLoans.reduce((sum, loan) => sum + loan.totalRepayable, 0));
    const totalRepaid = roundMoney(openLoans.reduce((sum, loan) => sum + loan.amountRepaid, 0));
    const allTimeLent = roundMoney(loans.reduce((sum, loan) => sum + loan.totalRepayable, 0));
    const openRepaymentCount = activityItems.filter(
      (item) => item.type === 'repayment' && !closedLoanIds.has(item.loanId),
    ).length;

    return {
      activeCount: activeLoans.length,
      paidCount: paidLoans.length,
      closedCount: closedLoans.length,
      openCount: openLoans.length,
      openRepaymentCount,
      outstanding,
      totalLent,
      totalRepaid,
      allTimeLent,
    };
  }, [loans, activityItems, closedLoanIds]);

  const visibleLoans = useMemo(() => {
    const q = search.trim().toLowerCase();
    return loans.filter((loan) => {
      if (statusFilter !== 'all' && loan.status !== statusFilter) return false;
      if (!q) return true;
      return (
        loan.counterparty.toLowerCase().includes(q) ||
        loan.title.toLowerCase().includes(q) ||
        loan.notes.toLowerCase().includes(q)
      );
    });
  }, [loans, statusFilter, search]);

  if (!authReady) {
    return (
      <div className="min-h-[100dvh] bg-[#fefdf6] dark:bg-slate-950 flex items-center justify-center">
        <p className="text-sm text-gray-500 dark:text-slate-400">Loading Loans...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        onSignIn={handleSignIn}
        signingIn={signingIn}
        error={authError}
        isDark={isDark}
        onToggleTheme={toggleTheme}
      />
    );
  }

  const pageTitle =
    view === 'overview'
      ? 'Overview'
      : view === 'history'
        ? 'Activity'
        : view === 'reports'
          ? 'Reports'
          : 'Settings';
  const activityLoading = loansLoading || transactionsLoading || legacyLoading;

  return (
    <div className="min-h-[100dvh] bg-[#fefdf6] dark:bg-slate-950 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 bg-white dark:bg-slate-900 border-r border-gray-200 dark:border-slate-800 lg:sticky lg:top-0 lg:h-screen">
        <div className="h-16 px-6 flex items-center border-b border-gray-200 dark:border-slate-800">
          <span className="text-lg font-semibold tracking-tight text-gray-900 dark:text-slate-100 whitespace-nowrap">
            Loans
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-yellow-100 dark:bg-yellow-400/15 text-yellow-900 dark:text-yellow-200'
                    : 'text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800/70 hover:text-gray-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-gray-200 dark:border-slate-800 space-y-3">
          <div
            className="grid grid-cols-3 gap-0.5 p-0.5 bg-gray-100 dark:bg-slate-800 rounded-lg"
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
                  onClick={() => setTheme(option.value)}
                  className={`flex items-center justify-center gap-1 py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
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

          <div className="flex items-center gap-2.5 min-w-0 pt-1">
            <div className="w-8 h-8 rounded-full bg-gray-100 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 flex items-center justify-center text-xs font-semibold text-gray-700 dark:text-slate-200 shrink-0 overflow-hidden">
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
              <p className="text-xs font-medium text-gray-900 dark:text-slate-100 truncate">
                {user.displayName ?? 'Account'}
              </p>
              <p className="text-[11px] text-gray-500 dark:text-slate-400 truncate">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-slate-100 hover:bg-gray-50 dark:hover:bg-slate-800/70 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-gray-200 dark:border-slate-800 pt-safe">
          <div className="h-[52px] lg:h-16 px-4 sm:px-8 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <span className="lg:hidden text-base font-semibold tracking-tight text-gray-900 dark:text-slate-100 whitespace-nowrap">
                Loans
              </span>
              <h1 className="hidden lg:block text-lg font-semibold text-gray-900 dark:text-slate-100 whitespace-nowrap truncate">
                {pageTitle}
              </h1>
            </div>

            <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => void handleSignOut()}
                aria-label="Sign out"
                className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditingLoan(null);
                  setLoanModalOpen(true);
                }}
                className="hidden lg:inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-yellow-950 bg-yellow-300 hover:bg-yellow-400 border border-yellow-400/70 dark:text-yellow-950 dark:bg-yellow-300 dark:hover:bg-yellow-200 dark:border-yellow-300/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" />
                New entry
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 pt-5 lg:py-8 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-8 max-w-6xl w-full mx-auto space-y-5 sm:space-y-6">
          <div className="lg:hidden">
            <h1 className="text-xl font-semibold text-gray-900 dark:text-slate-100">{pageTitle}</h1>
          </div>

          {dataError && (
            <div className="px-4 py-3 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
              {dataError}
            </div>
          )}

          {view === 'overview' && (
            <div className="space-y-3">
              <section className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl grid grid-cols-2 lg:grid-cols-4 overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-r lg:border-b-0 border-gray-200 dark:border-slate-800">
                  <p className="text-xs text-gray-500 dark:text-slate-400">Outstanding</p>
                  <div className="mt-1.5 sm:mt-2">
                    <MetricAmount amount={metrics.outstanding} />
                  </div>
                  <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">Remaining due</p>
                </div>
                <div className="p-4 sm:p-5 border-b lg:border-b-0 lg:border-r border-gray-200 dark:border-slate-800">
                  <p className="text-xs text-gray-500 dark:text-slate-400">Total lent</p>
                  <div className="mt-1.5 sm:mt-2">
                    <MetricAmount amount={metrics.totalLent} />
                  </div>
                  <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">
                    {metrics.openCount} open account{metrics.openCount === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="p-4 sm:p-5 border-r border-gray-200 dark:border-slate-800">
                  <p className="text-xs text-gray-500 dark:text-slate-400">Total repaid</p>
                  <div className="mt-1.5 sm:mt-2">
                    <MetricAmount amount={metrics.totalRepaid} tone="positive" />
                  </div>
                  <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">
                    {metrics.openRepaymentCount} repayment
                    {metrics.openRepaymentCount === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="p-4 sm:p-5">
                  <p className="text-xs text-gray-500 dark:text-slate-400">Active accounts</p>
                  <div className="mt-1.5 sm:mt-2">
                    <p className="text-xl sm:text-2xl font-semibold font-mono tabular-nums tracking-tight text-gray-900 dark:text-slate-100">
                      {metrics.activeCount}
                    </p>
                  </div>
                  <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">
                    {metrics.paidCount} settled
                  </p>
                </div>
              </section>

              <section className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl px-4 sm:px-5 py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-gray-600 dark:text-slate-300">
                    Total loaned (incl. closed)
                  </p>
                  <p className="text-[11px] text-gray-500 dark:text-slate-400">
                    {loans.length} account{loans.length === 1 ? '' : 's'} total
                    {metrics.closedCount > 0 ? ` · ${metrics.closedCount} closed` : ''}
                  </p>
                </div>
                <p className="text-sm sm:text-base font-semibold font-mono tabular-nums text-gray-900 dark:text-slate-100 whitespace-nowrap shrink-0">
                  {formatCurrency(metrics.allTimeLent, 'GBP')}
                </p>
              </section>
            </div>
          )}

          {view === 'history' ? (
            <HistoryView
              items={activityItems}
              closedLoanIds={closedLoanIds}
              loading={activityLoading}
              onSelectLoanById={(loanId) => setSelectedLoanId(loanId)}
              onEditItem={(item) => {
                const parentLoan = loans.find((l) => l.id === item.loanId);
                if (!parentLoan) {
                  setToast('Parent account could not be found.');
                  return;
                }
                if (parentLoan.status === 'closed') {
                  setToast('This account is closed. Reopen it to edit entries.');
                  return;
                }
                setTxTarget({ loan: parentLoan, type: item.type, editingItem: item });
              }}
              onToast={(msg) => setToast(msg)}
            />
          ) : view === 'reports' ? (
            <ReportsView
              loans={loans}
              activityItems={activityItems}
              loading={activityLoading}
              onSelectLoanById={(loanId) => setSelectedLoanId(loanId)}
              onEditLoan={(loan) => {
                setEditingLoan(loan);
                setLoanModalOpen(true);
              }}
              onToast={(msg) => setToast(msg)}
            />
          ) : view === 'settings' ? (
            <SettingsView
              accounts={loans}
              activityItems={activityItems}
              user={user}
              preference={preference}
              onSetTheme={setTheme}
              onSignOut={handleSignOut}
              onToast={(msg) => setToast(msg)}
              onImported={(msg, loanId) => {
                setToast(msg);
                setSelectedLoanId(loanId);
                setView('history');
              }}
            />
          ) : (
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-gray-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search borrower or note..."
                    className="w-full min-h-[44px] sm:min-h-[40px] pl-9 pr-3 py-2 text-base sm:text-sm bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 placeholder:text-gray-400 dark:placeholder:text-slate-500 border border-gray-200 dark:border-slate-800 rounded-lg focus:border-yellow-500 dark:focus:border-yellow-300 focus:ring-1 focus:ring-yellow-400 dark:focus:ring-yellow-300"
                  />
                </div>

                <div className="grid grid-cols-4 sm:inline-flex items-center gap-1 p-1 bg-gray-100 dark:bg-slate-800 rounded-lg">
                  {(
                    [
                      { value: 'all', label: 'All' },
                      { value: 'active', label: 'Active' },
                      { value: 'paid', label: 'Paid off' },
                      { value: 'closed', label: 'Closed' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.value}
                      type="button"
                      onClick={() => setStatusFilter(tab.value)}
                      className={`min-h-[38px] sm:min-h-[32px] px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        statusFilter === tab.value
                          ? 'bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 shadow-xs'
                          : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <LoansTable
                loans={visibleLoans}
                loading={loansLoading}
                emptyTitle={loans.length === 0 ? 'No borrower accounts yet' : 'No matching accounts'}
                emptyDescription={
                  loans.length === 0
                    ? 'Add a person to track every loan you make to them and every repayment they send back.'
                    : 'Try clearing your search or switching the status filter.'
                }
                onSelectLoan={(loan) => setSelectedLoanId(loan.id)}
                onAddTransaction={(loan, type) => {
                  if (loan.status === 'closed') {
                    setToast('This account is closed. Reopen it to add entries.');
                    return;
                  }
                  setTxTarget({ loan, type });
                }}
                onNewLoan={() => {
                  setEditingLoan(null);
                  setLoanModalOpen(true);
                }}
              />
            </section>
          )}
        </main>
      </div>

      {/* Fixed iPhone Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-gray-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-5 h-[60px] items-center px-0.5">
          <button
            type="button"
            onClick={() => setView('overview')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-lg transition-colors cursor-pointer ${
              view === 'overview'
                ? 'text-yellow-800 dark:text-yellow-300'
                : 'text-gray-500 dark:text-slate-400'
            }`}
          >
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-[10px] font-medium">Overview</span>
          </button>

          <button
            type="button"
            onClick={() => setView('history')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-lg transition-colors cursor-pointer ${
              view === 'history'
                ? 'text-yellow-800 dark:text-yellow-300'
                : 'text-gray-500 dark:text-slate-400'
            }`}
          >
            <History className="w-5 h-5" />
            <span className="text-[10px] font-medium">Activity</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingLoan(null);
              setLoanModalOpen(true);
            }}
            className="min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-lg text-yellow-800 dark:text-yellow-300 cursor-pointer"
          >
            <Plus className="w-5 h-5" />
            <span className="text-[10px] font-semibold">New</span>
          </button>

          <button
            type="button"
            onClick={() => setView('reports')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-lg transition-colors cursor-pointer ${
              view === 'reports'
                ? 'text-yellow-800 dark:text-yellow-300'
                : 'text-gray-500 dark:text-slate-400'
            }`}
          >
            <BarChart3 className="w-5 h-5" />
            <span className="text-[10px] font-medium">Reports</span>
          </button>

          <button
            type="button"
            onClick={() => setView('settings')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-lg transition-colors cursor-pointer ${
              view === 'settings'
                ? 'text-yellow-800 dark:text-yellow-300'
                : 'text-gray-500 dark:text-slate-400'
            }`}
          >
            <Settings className="w-5 h-5" />
            <span className="text-[10px] font-medium">Settings</span>
          </button>
        </div>
      </nav>

      <LoanModal
        open={loanModalOpen}
        onClose={() => {
          setLoanModalOpen(false);
          setEditingLoan(null);
        }}
        accounts={loans}
        editingLoan={editingLoan}
        onSaved={(msg) => setToast(msg)}
      />

      <RepaymentModal
        loan={txTarget?.loan ?? null}
        initialType={txTarget?.type ?? 'repayment'}
        editingItem={txTarget?.editingItem ?? null}
        onClose={() => setTxTarget(null)}
        onSaved={(msg) => setToast(msg)}
      />

      <LoanDrawer
        loan={selectedLoan}
        activity={activityItems}
        onClose={() => setSelectedLoanId(null)}
        onBackToOverview={() => {
          setSelectedLoanId(null);
          setView('overview');
        }}
        onAddTransaction={(loan, type) => setTxTarget({ loan, type })}
        onEditLoan={(loan) => {
          setEditingLoan(loan);
          setLoanModalOpen(true);
        }}
        onEditItem={(loan, item) => {
          if (loan.status === 'closed') {
            setToast('This account is closed. Reopen it to edit entries.');
            return;
          }
          setTxTarget({ loan, type: item.type, editingItem: item });
        }}
        onToast={(msg) => setToast(msg)}
      />

      {toast && (
        <div
          role="status"
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-5 left-4 right-4 sm:left-auto sm:right-5 z-50 px-4 py-2.5 text-sm font-medium text-center sm:text-left text-white dark:text-slate-900 bg-gray-900 dark:bg-slate-100 rounded-lg shadow-sm animate-modal-enter"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LedgerApp />
    </ErrorBoundary>
  );
}
