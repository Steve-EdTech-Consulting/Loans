import { CheckCircle2, Lock, Moon, Sun } from 'lucide-react';

interface AuthGateProps {
  onSignIn: () => Promise<void>;
  signingIn: boolean;
  error: string | null;
  isDark: boolean;
  onToggleTheme: () => void;
}

const SAMPLE_ROWS = [
  {
    name: 'Maya Patel',
    note: 'Apartment deposit',
    total: '£2,400.00',
    remaining: '£800.00',
    progress: 67,
  },
  {
    name: 'Jordan Lee',
    note: 'Car repair',
    total: '£1,200.00',
    remaining: '£450.00',
    progress: 63,
  },
  {
    name: 'Elena Brooks',
    note: 'Camera gear',
    total: '£950.00',
    remaining: '£0.00',
    progress: 100,
  },
];

export function AuthGate({ onSignIn, signingIn, error, isDark, onToggleTheme }: AuthGateProps) {
  return (
    <div className="min-h-[100dvh] bg-[#fefdf6] dark:bg-slate-950 flex flex-col">
      <header className="w-full border-b border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 pt-safe">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4">
          <span className="text-lg font-semibold tracking-tight text-gray-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            Loans
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => void onSignIn()}
              disabled={signingIn}
              className="min-h-[40px] px-4 py-2 text-sm font-medium text-yellow-950 bg-yellow-300 hover:bg-yellow-400 border border-yellow-400/70 dark:text-yellow-950 dark:bg-yellow-300 dark:hover:bg-yellow-200 dark:border-yellow-300/60 rounded-lg disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {signingIn ? 'Signing in...' : 'Sign in'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center pb-safe">
        <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 py-10 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-5 space-y-6">
            <div className="space-y-4">
              <h1
                className="text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-gray-900 dark:text-slate-50 leading-[1.12]"
                style={{ textWrap: 'balance' }}
              >
                Track every loan you make in one clear ledger.
              </h1>
              <p className="text-base text-gray-600 dark:text-slate-400 leading-relaxed max-w-md">
                Keep a simple record of money you have lent to others, log repayments as they come
                in, and always know the exact balance remaining.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => void onSignIn()}
                disabled={signingIn}
                className="min-h-[48px] inline-flex items-center justify-center gap-2.5 px-5 py-2.5 text-sm font-medium text-yellow-950 bg-yellow-300 hover:bg-yellow-400 border border-yellow-400/70 dark:text-yellow-950 dark:bg-yellow-300 dark:hover:bg-yellow-200 dark:border-yellow-300/60 rounded-lg disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                {signingIn ? 'Signing in...' : 'Continue with Google'}
              </button>
            </div>

            {error && (
              <p className="text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3.5 py-2.5">
                {error}
              </p>
            )}

            <div className="pt-6 border-t border-gray-200 dark:border-slate-800 grid grid-cols-1 gap-2.5 text-sm text-gray-600 dark:text-slate-400">
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-gray-400 dark:text-slate-500 shrink-0" />
                <span>Private to your account with automatic cloud sync</span>
              </div>
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-gray-400 dark:text-slate-500 shrink-0" />
                <span>Optional flat interest, running account balances, and CSV export</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="grid grid-cols-3 divide-x divide-gray-200 dark:divide-slate-800 border-b border-gray-200 dark:border-slate-800">
                <div className="p-4 sm:p-5">
                  <p className="text-xs text-gray-500 dark:text-slate-400">Outstanding</p>
                  <p className="mt-1.5 text-base sm:text-xl font-semibold font-mono tabular-nums text-gray-900 dark:text-slate-100">
                    £1,250.00
                  </p>
                </div>
                <div className="p-4 sm:p-5">
                  <p className="text-xs text-gray-500 dark:text-slate-400">Total lent</p>
                  <p className="mt-1.5 text-base sm:text-xl font-semibold font-mono tabular-nums text-gray-900 dark:text-slate-100">
                    £4,550.00
                  </p>
                </div>
                <div className="p-4 sm:p-5">
                  <p className="text-xs text-gray-500 dark:text-slate-400">Total repaid</p>
                  <p className="mt-1.5 text-base sm:text-xl font-semibold font-mono tabular-nums text-yellow-800 dark:text-yellow-300">
                    £3,300.00
                  </p>
                </div>
              </div>

              <div className="divide-y divide-gray-200 dark:divide-slate-800">
                <div className="px-4 sm:px-5 py-3 flex items-center justify-between text-xs text-gray-500 dark:text-slate-400 bg-gray-50/70 dark:bg-slate-800/50">
                  <span>Example ledger</span>
                  <span>Remaining balance</span>
                </div>
                {SAMPLE_ROWS.map((row) => (
                  <div
                    key={row.name}
                    className="px-4 sm:px-5 py-4 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-gray-900 dark:text-slate-100 truncate">
                        {row.name}
                      </p>
                      <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400 truncate">
                        {row.note}
                      </p>
                    </div>
                    <div className="flex items-center gap-5 shrink-0">
                      <div className="hidden sm:block w-24">
                        <div className="h-1.5 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              row.progress === 100
                                ? 'bg-emerald-600 dark:bg-emerald-500'
                                : 'bg-yellow-400 dark:bg-yellow-300'
                            }`}
                            style={{ width: `${row.progress}%` }}
                          />
                        </div>
                        <p className="mt-1 text-right text-[11px] font-mono tabular-nums text-gray-500 dark:text-slate-400">
                          {row.progress}% repaid
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-medium font-mono tabular-nums text-gray-900 dark:text-slate-100">
                          {row.remaining}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-gray-500 dark:text-slate-400">
                          of {row.total}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
