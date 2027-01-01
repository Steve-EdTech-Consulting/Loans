import type { Timestamp } from 'firebase/firestore';

export type LoanDirection = 'lent' | 'borrowed';
export type LoanStatus = 'active' | 'paid' | 'closed';
export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD';
export type PaymentMethod = 'bank_transfer' | 'cash' | 'check' | 'card' | 'other';
export type TransactionType = 'loan' | 'repayment';

export type ViewRoute = 'overview' | 'history' | 'reports' | 'settings';

export interface LoanRecord {
  id: string;
  ownerId: string;
  direction: LoanDirection;
  counterparty: string;
  title: string;
  principal: number;
  interestRate: number;
  totalRepayable: number;
  amountRepaid: number;
  repaymentCount: number;
  currency: CurrencyCode;
  startDate: string;
  dueDate: string;
  closeDate?: string;
  notes: string;
  status: LoanStatus;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface TransactionRecord {
  id: string;
  ownerId: string;
  loanId: string;
  type: TransactionType;
  counterparty: string;
  currency: CurrencyCode;
  amount: number;
  date: string;
  method: PaymentMethod;
  note: string;
  createdAt: Timestamp | null;
}

export interface RepaymentRecord {
  id: string;
  ownerId: string;
  loanId: string;
  direction: LoanDirection;
  counterparty: string;
  loanTitle: string;
  currency: CurrencyCode;
  amount: number;
  paymentDate: string;
  method: PaymentMethod;
  note: string;
  createdAt: Timestamp | null;
}

/** Unified view item for account drawer and activity feed (new transactions + legacy repayments + opening loan fallback). */
export interface LedgerActivityItem {
  id: string;
  loanId: string;
  type: TransactionType;
  counterparty: string;
  currency: CurrencyCode;
  amount: number;
  date: string;
  method: PaymentMethod;
  note: string;
  source: 'transaction' | 'legacy_repayment' | 'opening_loan';
  isInitialLoan?: boolean;
  createdMillis: number;
  rawTransaction?: TransactionRecord;
  rawLegacyRepayment?: RepaymentRecord;
}

export interface LoanInput {
  counterparty: string;
  title: string;
  principal: number;
  interestRate: number;
  startDate: string;
  dueDate: string;
  method: PaymentMethod;
  notes: string;
}

export interface LoanEditInput {
  counterparty: string;
  title: string;
  startDate: string;
  dueDate: string;
  closeDate?: string;
  notes: string;
}

export interface AccountTransactionInput {
  loanId: string;
  type: TransactionType;
  amount: number;
  interestRate?: number;
  date: string;
  method: PaymentMethod;
  note: string;
  dueDate?: string;
}

export interface EditTransactionInput {
  type: TransactionType;
  amount: number;
  date: string;
  method: PaymentMethod;
  note: string;
}
