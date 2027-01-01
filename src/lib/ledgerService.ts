import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  AccountTransactionInput,
  EditTransactionInput,
  LedgerActivityItem,
  LoanEditInput,
  LoanInput,
  LoanRecord,
  PaymentMethod,
  RepaymentRecord,
  TransactionRecord,
} from '../types';
import type { ParsedCsvRow } from './csv';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { computeTotalRepayable, roundMoney, sanitizeText, SCHEMA_LIMITS } from './validation';

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Please sign in to save changes.');
  }
  return uid;
}

function validateAccountMeta(fields: {
  counterparty: string;
  title: string;
  startDate: string;
  dueDate: string;
  closeDate?: string;
  notes: string;
}) {
  const counterparty = sanitizeText(fields.counterparty, SCHEMA_LIMITS.COUNTERPARTY_MAX);
  const title = sanitizeText(fields.title, SCHEMA_LIMITS.TITLE_MAX);
  const notes = sanitizeText(fields.notes, SCHEMA_LIMITS.NOTES_MAX);
  const startDate = fields.startDate.trim();
  const dueDate = fields.dueDate.trim();
  const closeDate = (fields.closeDate ?? '').trim();

  if (counterparty.length < SCHEMA_LIMITS.COUNTERPARTY_MIN) {
    throw new Error("Please enter the borrower's name.");
  }
  if (!SCHEMA_LIMITS.DATE_PATTERN.test(startDate)) {
    throw new Error('Please choose a valid start date.');
  }
  if (closeDate && !SCHEMA_LIMITS.DATE_PATTERN.test(closeDate)) {
    throw new Error('Please choose a valid close date.');
  }
  if (closeDate && closeDate < startDate) {
    throw new Error('Close date cannot be earlier than the opened date.');
  }

  const safeDueDate = SCHEMA_LIMITS.OPTIONAL_DATE_PATTERN.test(dueDate) && (!dueDate || dueDate >= startDate)
    ? dueDate
    : '';

  return { counterparty, title, startDate, dueDate: safeDueDate, closeDate, notes };
}

/**
 * Creates a new borrower account along with its opening loan transaction atomically.
 */
export async function createBorrowerAccount(input: LoanInput): Promise<string> {
  const uid = requireUid();
  const meta = validateAccountMeta(input);
  const principal = roundMoney(input.principal);
  const interestRate = roundMoney(input.interestRate);

  if (!Number.isFinite(principal) || principal <= 0 || principal > SCHEMA_LIMITS.PRINCIPAL_MAX) {
    throw new Error('Loan amount must be between £0.01 and £100,000,000.');
  }
  if (
    !Number.isFinite(interestRate) ||
    interestRate < 0 ||
    interestRate > SCHEMA_LIMITS.INTEREST_RATE_MAX
  ) {
    throw new Error('Interest rate must be between 0% and 100%.');
  }

  const totalRepayable = computeTotalRepayable(principal, interestRate);
  if (totalRepayable < principal || totalRepayable > SCHEMA_LIMITS.TOTAL_REPAYABLE_MAX) {
    throw new Error('Calculated total exceeds the supported maximum.');
  }

  const loanRef = doc(collection(db, 'loans'));
  const txRef = doc(collection(db, 'transactions'));
  const path = `loans/${loanRef.id}`;

  const noteParts: string[] = [];
  if (meta.title) noteParts.push(meta.title);
  if (interestRate > 0) {
    noteParts.push(`£${principal.toFixed(2)} + ${interestRate}% flat interest`);
  }
  const openingNote = sanitizeText(
    noteParts.length > 0 ? noteParts.join(' · ') : 'Opening loan',
    SCHEMA_LIMITS.REPAYMENT_NOTE_MAX,
  );

  try {
    const batch = writeBatch(db);
    batch.set(loanRef, {
      ownerId: uid,
      direction: 'lent',
      counterparty: meta.counterparty,
      title: meta.title,
      principal,
      interestRate,
      totalRepayable,
      amountRepaid: 0,
      repaymentCount: 1,
      currency: 'GBP',
      startDate: meta.startDate,
      dueDate: meta.dueDate,
      notes: meta.notes,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(txRef, {
      ownerId: uid,
      loanId: loanRef.id,
      type: 'loan',
      counterparty: meta.counterparty,
      currency: 'GBP',
      amount: totalRepayable,
      date: meta.startDate,
      method: input.method,
      note: openingNote,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return loanRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBorrowerAccount(loan: LoanRecord, input: LoanEditInput): Promise<void> {
  requireUid();
  const meta = validateAccountMeta(input);
  const loanRef = doc(db, 'loans', loan.id);
  const path = `loans/${loan.id}`;

  try {
    await updateDoc(loanRef, {
      counterparty: meta.counterparty,
      title: meta.title,
      startDate: meta.startDate,
      dueDate: meta.dueDate,
      closeDate: meta.closeDate,
      notes: meta.notes,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setAccountClosed(
  loan: LoanRecord,
  closed: boolean,
  closeDate?: string,
): Promise<void> {
  requireUid();
  const loanRef = doc(db, 'loans', loan.id);
  const path = `loans/${loan.id}`;
  const nextStatus = closed
    ? 'closed'
    : loan.amountRepaid >= loan.totalRepayable
      ? 'paid'
      : 'active';

  const normalizedCloseDate = closed ? (closeDate ?? '').trim() : '';
  if (normalizedCloseDate) {
    if (!SCHEMA_LIMITS.DATE_PATTERN.test(normalizedCloseDate)) {
      throw new Error('Please choose a valid close date.');
    }
    if (normalizedCloseDate < loan.startDate) {
      throw new Error('Close date cannot be earlier than the opened date.');
    }
  }

  try {
    await updateDoc(loanRef, {
      status: nextStatus,
      closeDate: normalizedCloseDate,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Adds either a new loan increase ('loan') or a repayment ('repayment') to an existing account.
 */
export async function recordAccountTransaction(input: AccountTransactionInput): Promise<string> {
  const uid = requireUid();
  const rawAmount = roundMoney(input.amount);
  const interestRate = roundMoney(input.interestRate ?? 0);
  const date = input.date.trim();
  const userNote = sanitizeText(input.note, SCHEMA_LIMITS.REPAYMENT_NOTE_MAX);

  if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > SCHEMA_LIMITS.REPAYMENT_AMOUNT_MAX) {
    throw new Error('Amount must be greater than £0.00.');
  }
  if (!SCHEMA_LIMITS.DATE_PATTERN.test(date)) {
    throw new Error('Please choose a valid date.');
  }
  if (
    input.type === 'loan' &&
    (!Number.isFinite(interestRate) || interestRate < 0 || interestRate > SCHEMA_LIMITS.INTEREST_RATE_MAX)
  ) {
    throw new Error('Interest rate must be between 0% and 100%.');
  }

  const loanRef = doc(db, 'loans', input.loanId);
  const txRef = doc(collection(db, 'transactions'));
  const path = `transactions/${txRef.id}`;

  try {
    await runTransaction(db, async (tx) => {
      const loanSnap = await tx.get(loanRef);
      if (!loanSnap.exists()) {
        throw new Error('This account could not be found.');
      }
      const account = loanSnap.data() as Omit<LoanRecord, 'id'>;
      if (account.ownerId !== uid) {
        throw new Error('You do not have permission to update this account.');
      }
      if (account.status === 'closed') {
        throw new Error('This account is closed. Reopen it to add loans or repayments.');
      }

      if (input.type === 'loan') {
        const totalAdded = computeTotalRepayable(rawAmount, interestRate);
        const nextPrincipal = roundMoney(account.principal + rawAmount);
        const nextTotalRepayable = roundMoney(account.totalRepayable + totalAdded);
        const nextCount = account.repaymentCount + 1;
        const nextStatus = account.amountRepaid >= nextTotalRepayable ? 'paid' : 'active';

        if (nextPrincipal > SCHEMA_LIMITS.PRINCIPAL_MAX || nextTotalRepayable > SCHEMA_LIMITS.TOTAL_REPAYABLE_MAX) {
          throw new Error('Account total exceeds the supported maximum.');
        }

        const noteText =
          interestRate > 0
            ? sanitizeText(
                `${userNote ? `${userNote} · ` : ''}£${rawAmount.toFixed(2)} + ${interestRate}% flat interest`,
                SCHEMA_LIMITS.REPAYMENT_NOTE_MAX,
              )
            : userNote;

        tx.update(loanRef, {
          principal: nextPrincipal,
          totalRepayable: nextTotalRepayable,
          repaymentCount: nextCount,
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
        tx.set(txRef, {
          ownerId: uid,
          loanId: input.loanId,
          type: 'loan',
          counterparty: account.counterparty,
          currency: account.currency,
          amount: totalAdded,
          date,
          method: input.method,
          note: noteText,
          createdAt: serverTimestamp(),
        });
      } else {
        const nextRepaid = roundMoney(account.amountRepaid + rawAmount);
        const nextCount = account.repaymentCount + 1;
        const nextStatus = nextRepaid >= account.totalRepayable ? 'paid' : 'active';

        tx.update(loanRef, {
          amountRepaid: nextRepaid,
          repaymentCount: nextCount,
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
        tx.set(txRef, {
          ownerId: uid,
          loanId: input.loanId,
          type: 'repayment',
          counterparty: account.counterparty,
          currency: account.currency,
          amount: rawAmount,
          date,
          method: input.method,
          note: userNote,
          createdAt: serverTimestamp(),
        });
      }
    });
    return txRef.id;
  } catch (error) {
    if (error instanceof Error) {
      if (
        error.message === 'This account could not be found.' ||
        error.message === 'You do not have permission to update this account.' ||
        error.message === 'This account is closed. Reopen it to add loans or repayments.' ||
        error.message === 'Account total exceeds the supported maximum.'
      ) {
        throw error;
      }
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateActivityItem(
  item: LedgerActivityItem,
  input: EditTransactionInput,
): Promise<void> {
  if (item.source === 'opening_loan') {
    throw new Error('Opening balance fallback cannot be edited directly. Edit the account instead.');
  }
  const amount = roundMoney(input.amount);
  const date = input.date.trim();
  const note = sanitizeText(input.note, SCHEMA_LIMITS.REPAYMENT_NOTE_MAX);

  if (!Number.isFinite(amount) || amount <= 0 || amount > SCHEMA_LIMITS.REPAYMENT_AMOUNT_MAX) {
    throw new Error('Amount must be greater than £0.00.');
  }
  if (!SCHEMA_LIMITS.DATE_PATTERN.test(date)) {
    throw new Error('Please choose a valid date.');
  }

  if (item.source === 'legacy_repayment' && item.rawLegacyRepayment) {
    return updateLegacyRepayment(item.rawLegacyRepayment, {
      amount,
      date,
      method: input.method,
      note,
    });
  }
  if (!item.rawTransaction) {
    throw new Error('Transaction record is unavailable.');
  }
  return updateTransaction(item.rawTransaction, {
    type: input.type,
    amount,
    date,
    method: input.method,
    note,
  });
}

async function updateTransaction(
  record: TransactionRecord,
  input: EditTransactionInput,
): Promise<void> {
  const uid = requireUid();
  const loanRef = doc(db, 'loans', record.loanId);
  const txRef = doc(db, 'transactions', record.id);
  const path = `transactions/${record.id}`;

  try {
    await runTransaction(db, async (tx) => {
      const loanSnap = await tx.get(loanRef);
      if (!loanSnap.exists()) {
        throw new Error('Parent account not found.');
      }
      const account = loanSnap.data() as Omit<LoanRecord, 'id'>;
      if (account.ownerId !== uid) {
        throw new Error('You do not have permission to update this account.');
      }
      if (account.status === 'closed') {
        throw new Error('This account is closed. Reopen it to edit entries.');
      }

      let nextPrincipal = account.principal;
      let nextTotalRepayable = account.totalRepayable;
      let nextRepaid = account.amountRepaid;

      // Remove original transaction impact
      if (record.type === 'loan') {
        nextPrincipal = roundMoney(nextPrincipal - record.amount);
        nextTotalRepayable = roundMoney(nextTotalRepayable - record.amount);
      } else {
        nextRepaid = Math.max(0, roundMoney(nextRepaid - record.amount));
      }

      // Apply edited transaction impact
      if (input.type === 'loan') {
        nextPrincipal = roundMoney(nextPrincipal + input.amount);
        nextTotalRepayable = roundMoney(nextTotalRepayable + input.amount);
      } else {
        nextRepaid = roundMoney(nextRepaid + input.amount);
      }

      if (nextTotalRepayable <= 0) {
        throw new Error(
          'Total loaned on the account must remain above £0.00. Keep a loan entry or delete the account.',
        );
      }
      nextPrincipal = Math.max(0.01, Math.min(nextTotalRepayable, nextPrincipal));

      if (
        nextPrincipal > SCHEMA_LIMITS.PRINCIPAL_MAX ||
        nextTotalRepayable > SCHEMA_LIMITS.TOTAL_REPAYABLE_MAX ||
        nextRepaid > SCHEMA_LIMITS.TOTAL_REPAYABLE_MAX
      ) {
        throw new Error('Updated total exceeds the supported maximum.');
      }

      const nextStatus = nextRepaid >= nextTotalRepayable ? 'paid' : 'active';

      tx.update(loanRef, {
        principal: nextPrincipal,
        totalRepayable: nextTotalRepayable,
        amountRepaid: nextRepaid,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      tx.update(txRef, {
        type: input.type,
        amount: input.amount,
        date: input.date,
        method: input.method,
        note: input.note,
      });
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'Parent account not found.' ||
        error.message === 'You do not have permission to update this account.' ||
        error.message === 'This account is closed. Reopen it to edit entries.' ||
        error.message.includes('Total loaned on the account must remain above') ||
        error.message === 'Updated total exceeds the supported maximum.')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

async function updateLegacyRepayment(
  repayment: RepaymentRecord,
  input: Omit<EditTransactionInput, 'type'>,
): Promise<void> {
  const uid = requireUid();
  const loanRef = doc(db, 'loans', repayment.loanId);
  const repaymentRef = doc(db, 'repayments', repayment.id);
  const path = `repayments/${repayment.id}`;

  try {
    await runTransaction(db, async (tx) => {
      const loanSnap = await tx.get(loanRef);
      if (!loanSnap.exists()) {
        throw new Error('Parent account not found.');
      }
      const account = loanSnap.data() as Omit<LoanRecord, 'id'>;
      if (account.ownerId !== uid) {
        throw new Error('You do not have permission to update this account.');
      }
      if (account.status === 'closed') {
        throw new Error('This account is closed. Reopen it to edit entries.');
      }

      const nextRepaid = Math.max(
        0,
        roundMoney(account.amountRepaid - repayment.amount + input.amount),
      );
      if (nextRepaid > SCHEMA_LIMITS.TOTAL_REPAYABLE_MAX) {
        throw new Error('Updated total exceeds the supported maximum.');
      }
      const nextStatus = nextRepaid >= account.totalRepayable ? 'paid' : 'active';

      tx.update(loanRef, {
        amountRepaid: nextRepaid,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      tx.update(repaymentRef, {
        amount: input.amount,
        paymentDate: input.date,
        method: input.method,
        note: input.note,
      });
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'Parent account not found.' ||
        error.message === 'You do not have permission to update this account.' ||
        error.message === 'This account is closed. Reopen it to edit entries.' ||
        error.message === 'Updated total exceeds the supported maximum.')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteActivityItem(item: LedgerActivityItem): Promise<void> {
  if (item.source === 'legacy_repayment' && item.rawLegacyRepayment) {
    return deleteLegacyRepayment(item.rawLegacyRepayment);
  }
  if (!item.rawTransaction) {
    throw new Error('Transaction record is unavailable.');
  }
  return deleteTransaction(item.rawTransaction);
}

async function deleteTransaction(record: TransactionRecord): Promise<void> {
  const uid = requireUid();
  const loanRef = doc(db, 'loans', record.loanId);
  const txRef = doc(db, 'transactions', record.id);
  const path = `transactions/${record.id}`;

  try {
    await runTransaction(db, async (tx) => {
      const loanSnap = await tx.get(loanRef);
      if (!loanSnap.exists()) {
        throw new Error('Parent account not found.');
      }
      const account = loanSnap.data() as Omit<LoanRecord, 'id'>;
      if (account.ownerId !== uid) {
        throw new Error('You do not have permission to update this account.');
      }
      if (account.status === 'closed') {
        throw new Error('This account is closed. Reopen it to remove entries.');
      }

      if (record.type === 'loan') {
        const nextTotalRepayable = roundMoney(account.totalRepayable - record.amount);
        if (nextTotalRepayable <= 0) {
          throw new Error('Cannot remove the only loan entry. Delete the account instead.');
        }
        const nextPrincipal = Math.max(
          0.01,
          Math.min(nextTotalRepayable, roundMoney(account.principal - record.amount)),
        );
        const nextCount = Math.max(0, account.repaymentCount - 1);
        const nextStatus = account.amountRepaid >= nextTotalRepayable ? 'paid' : 'active';

        tx.update(loanRef, {
          principal: nextPrincipal,
          totalRepayable: nextTotalRepayable,
          repaymentCount: nextCount,
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      } else {
        const nextRepaid = Math.max(0, roundMoney(account.amountRepaid - record.amount));
        const nextCount = Math.max(0, account.repaymentCount - 1);
        const nextStatus = nextRepaid >= account.totalRepayable ? 'paid' : 'active';

        tx.update(loanRef, {
          amountRepaid: nextRepaid,
          repaymentCount: nextCount,
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }

      tx.delete(txRef);
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Cannot remove the only loan entry') ||
        error.message.includes('This account is closed'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function deleteLegacyRepayment(repayment: RepaymentRecord): Promise<void> {
  const uid = requireUid();
  const loanRef = doc(db, 'loans', repayment.loanId);
  const repaymentRef = doc(db, 'repayments', repayment.id);
  const path = `repayments/${repayment.id}`;

  try {
    await runTransaction(db, async (tx) => {
      const loanSnap = await tx.get(loanRef);
      if (!loanSnap.exists()) {
        throw new Error('Parent account not found.');
      }
      const account = loanSnap.data() as Omit<LoanRecord, 'id'>;
      if (account.ownerId !== uid) {
        throw new Error('You do not have permission to update this account.');
      }
      if (account.status === 'closed') {
        throw new Error('This account is closed. Reopen it to remove entries.');
      }

      const nextRepaid = Math.max(0, roundMoney(account.amountRepaid - repayment.amount));
      const nextCount = Math.max(0, account.repaymentCount - 1);
      const nextStatus = nextRepaid >= account.totalRepayable ? 'paid' : 'active';

      tx.update(loanRef, {
        amountRepaid: nextRepaid,
        repaymentCount: nextCount,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      tx.delete(repaymentRef);
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('This account is closed')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteAccountWithActivity(loanId: string): Promise<void> {
  const uid = requireUid();
  const loanRef = doc(db, 'loans', loanId);
  const path = `loans/${loanId}`;

  try {
    const [txSnap, repSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'transactions'),
          where('ownerId', '==', uid),
          where('loanId', '==', loanId),
          limit(220),
        ),
      ),
      getDocs(
        query(
          collection(db, 'repayments'),
          where('ownerId', '==', uid),
          where('loanId', '==', loanId),
          limit(220),
        ),
      ),
    ]);

    const batch = writeBatch(db);
    txSnap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
    repSnap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
    batch.delete(loanRef);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface CsvImportTargetExisting {
  mode: 'existing';
  loanId: string;
}

export interface CsvImportTargetNew {
  mode: 'new';
  counterparty: string;
  title: string;
}

export interface CsvImportResult {
  loanId: string;
  importedCount: number;
  loanCount: number;
  repaymentCount: number;
}

const MAX_IMPORT_ROWS_PER_TX = 400;

/**
 * Imports parsed CSV rows into an existing or newly created borrower account.
 * Positive amounts add to the loan balance; negative amounts (stored with type 'repayment') reduce it.
 */
export async function importTransactionsFromCsv(input: {
  target: CsvImportTargetExisting | CsvImportTargetNew;
  method: PaymentMethod;
  rows: ParsedCsvRow[];
}): Promise<CsvImportResult> {
  const uid = requireUid();
  if (input.rows.length === 0) {
    throw new Error('There are no valid rows to import.');
  }

  // Sort oldest to newest so opening loan and chronological order match the ledger.
  const ordered = [...input.rows].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.rowNumber - b.rowNumber;
  });

  let loanId = '';
  let remainingRows: ParsedCsvRow[] = ordered;

  if (input.target.mode === 'new') {
    const counterparty = sanitizeText(input.target.counterparty, SCHEMA_LIMITS.COUNTERPARTY_MAX);
    const title = sanitizeText(input.target.title, SCHEMA_LIMITS.TITLE_MAX);
    if (counterparty.length < SCHEMA_LIMITS.COUNTERPARTY_MIN) {
      throw new Error("Please enter the borrower's name.");
    }

    // Firestore requires a new account to start with principal > 0, amountRepaid == 0, status == 'active'.
    const openingIndex = ordered.findIndex((row) => row.type === 'loan');
    if (openingIndex === -1) {
      throw new Error(
        'A new account needs at least one positive loan amount. Choose an existing borrower to import repayments only.',
      );
    }

    const openingRow = ordered[openingIndex];
    const startDate = ordered[0].date;
    remainingRows = ordered.filter((_, idx) => idx !== openingIndex);

    const loanRef = doc(collection(db, 'loans'));
    const txRef = doc(collection(db, 'transactions'));
    loanId = loanRef.id;

    try {
      const batch = writeBatch(db);
      batch.set(loanRef, {
        ownerId: uid,
        direction: 'lent',
        counterparty,
        title,
        principal: openingRow.amount,
        interestRate: 0,
        totalRepayable: openingRow.amount,
        amountRepaid: 0,
        repaymentCount: 1,
        currency: 'GBP',
        startDate,
        dueDate: '',
        notes: '',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(txRef, {
        ownerId: uid,
        loanId: loanRef.id,
        type: 'loan',
        counterparty,
        currency: 'GBP',
        amount: openingRow.amount,
        date: openingRow.date,
        method: input.method,
        note: openingRow.description || 'Initial loan',
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `loans/${loanRef.id}`);
    }
  } else {
    loanId = input.target.loanId;
    if (!loanId) {
      throw new Error('Please choose a borrower account.');
    }
  }

  const loanRef = doc(db, 'loans', loanId);

  for (let offset = 0; offset < remainingRows.length; offset += MAX_IMPORT_ROWS_PER_TX) {
    const chunk = remainingRows.slice(offset, offset + MAX_IMPORT_ROWS_PER_TX);

    try {
      await runTransaction(db, async (tx) => {
        const loanSnap = await tx.get(loanRef);
        if (!loanSnap.exists()) {
          throw new Error('The selected account could not be found.');
        }
        const account = loanSnap.data() as Omit<LoanRecord, 'id'>;
        if (account.ownerId !== uid) {
          throw new Error('You do not have permission to update this account.');
        }
        if (account.status === 'closed') {
          throw new Error('This account is closed. Reopen it or choose an open account.');
        }

        let addedLoanTotal = 0;
        let addedRepaymentTotal = 0;
        for (const row of chunk) {
          if (row.type === 'loan') {
            addedLoanTotal = roundMoney(addedLoanTotal + row.amount);
          } else {
            addedRepaymentTotal = roundMoney(addedRepaymentTotal + row.amount);
          }
        }

        const nextPrincipal = roundMoney(account.principal + addedLoanTotal);
        const nextTotalRepayable = roundMoney(account.totalRepayable + addedLoanTotal);
        const nextRepaid = roundMoney(account.amountRepaid + addedRepaymentTotal);
        const nextCount = account.repaymentCount + chunk.length;
        const nextStatus = nextRepaid >= nextTotalRepayable ? 'paid' : 'active';

        if (
          nextPrincipal > SCHEMA_LIMITS.PRINCIPAL_MAX ||
          nextTotalRepayable > SCHEMA_LIMITS.TOTAL_REPAYABLE_MAX ||
          nextRepaid > SCHEMA_LIMITS.TOTAL_REPAYABLE_MAX
        ) {
          throw new Error('Imported total exceeds the supported maximum.');
        }
        if (nextCount > SCHEMA_LIMITS.REPAYMENT_COUNT_MAX) {
          throw new Error('Account has reached the maximum number of transactions.');
        }

        tx.update(loanRef, {
          principal: nextPrincipal,
          totalRepayable: nextTotalRepayable,
          amountRepaid: nextRepaid,
          repaymentCount: nextCount,
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });

        for (const row of chunk) {
          const txRef = doc(collection(db, 'transactions'));
          tx.set(txRef, {
            ownerId: uid,
            loanId,
            type: row.type,
            counterparty: account.counterparty,
            currency: account.currency,
            amount: row.amount,
            date: row.date,
            method: input.method,
            note: row.description,
            createdAt: serverTimestamp(),
          });
        }
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message === 'The selected account could not be found.' ||
          error.message === 'You do not have permission to update this account.' ||
          error.message === 'This account is closed. Reopen it or choose an open account.' ||
          error.message === 'Imported total exceeds the supported maximum.' ||
          error.message === 'Account has reached the maximum number of transactions.')
      ) {
        throw error;
      }
      handleFirestoreError(error, OperationType.WRITE, `loans/${loanId}`);
    }
  }

  let loanCount = 0;
  let repaymentCount = 0;
  for (const row of ordered) {
    if (row.type === 'loan') loanCount += 1;
    else repaymentCount += 1;
  }

  return {
    loanId,
    importedCount: ordered.length,
    loanCount,
    repaymentCount,
  };
}
