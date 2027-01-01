/**
 * Security TDD contract for ClearLedger Firestore rules.
 * Run with @firebase/rules-unit-testing against the Firestore emulator.
 */

export const DIRTY_DOZEN_CASES = [
  {
    name: '1. Owner spoofing on loan create',
    path: '/loans/loan_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'ownerId must equal request.auth.uid',
  },
  {
    name: '2. Unverified email write',
    path: '/loans/loan_2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'request.auth.token.email_verified must be true',
  },
  {
    name: '3. Shadow field injection',
    path: '/loans/loan_3',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'hasOnly(loanKeys()) blocks unknown fields like isAdmin',
  },
  {
    name: '4. Pre-paid loan creation',
    path: '/loans/loan_4',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'New loans must start with amountRepaid == 0, repaymentCount == 0, status == active',
  },
  {
    name: '5. Client timestamp forgery',
    path: '/loans/loan_5',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'createdAt and updatedAt must equal request.time',
  },
  {
    name: '6. Path ID poisoning',
    path: '/loans/bad$id',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId enforces ^[a-zA-Z0-9_\\-]+$ and <= 128 chars',
  },
  {
    name: '7. Value poisoning on update',
    path: '/loans/loan_7',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidLoan wraps update and enforces string size and numeric bounds',
  },
  {
    name: '8. Immutable field mutation',
    path: '/loans/loan_8',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'ownerId, createdAt, direction, and currency are immutable after creation',
  },
  {
    name: '9. Orphaned repayment create',
    path: '/repayments/rep_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'exists(parentLoanPath(incoming().loanId)) blocks orphaned repayments',
  },
  {
    name: '10. Cross-user repayment injection',
    path: '/repayments/rep_2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'Parent loan ownerId must match request.auth.uid',
  },
  {
    name: '11. Desynced repayment create',
    path: '/repayments/rep_3',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'getAfter enforces atomic repaymentCount + 1 and updatedAt == request.time on parent loan',
  },
  {
    name: '12. Blanket list query scraping',
    path: '/loans',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    reason: 'allow list explicitly requires resource.data.ownerId == request.auth.uid',
  },
] as const;
