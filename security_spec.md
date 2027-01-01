# Security Specification — ClearLedger

## 1. Data Invariants
1. Every `Loan` document in `/loans/{loanId}` strictly belongs to `ownerId == request.auth.uid` with `email_verified == true`.
2. On creation, a `Loan` starts with `amountRepaid == 0`, `repaymentCount == 0`, `status == 'active'`, `createdAt == request.time`, and `updatedAt == request.time`.
3. `ownerId`, `createdAt`, `direction`, and `currency` are immutable after creation.
4. Every `Repayment` document in `/repayments/{repaymentId}` must reference an existing parent loan in `/loans/{loanId}` owned by `request.auth.uid`, with matching `direction` and `currency`.
5. Creating a `Repayment` must atomically update the parent loan (`getAfter`) so `repaymentCount` increments by 1 and `updatedAt == request.time`.
6. Deleting a `Repayment` is only permitted if the parent loan is owned by `request.auth.uid` and either the loan is deleted in the same batch (`!existsAfter`) or its `repaymentCount` decrements by 1 (`getAfter`).
7. No user can list, read, create, update, or delete another user's loans or repayments. All `allow list` rules explicitly enforce `resource.data.ownerId == request.auth.uid`.
8. Repayments are immutable records; to fix a mistake, delete the repayment and log a new one.

## 2. The "Dirty Dozen" Attack Payloads
1. **Owner Spoofing on Loan Create**: Creating `/loans/l1` with `ownerId: "victim-uid"`.
2. **Unverified Email Write**: Creating `/loans/l1` with `request.auth.token.email_verified == false`.
3. **Shadow Field Injection**: Creating `/loans/l1` with an extra field `isAdmin: true`.
4. **Pre-paid Loan Creation**: Creating `/loans/l1` with `amountRepaid: 500` or `status: "paid"` or `repaymentCount: 2`.
5. **Client Timestamp Forgery**: Creating `/loans/l1` with `createdAt` set to a past timestamp instead of `request.time`.
6. **Path ID Poisoning**: Creating `/loans/bad$id_over_128_chars...` containing disallowed characters.
7. **Value Poisoning on Update**: Updating `/loans/l1` with `counterparty` as a 500-char string or `principal: -100`.
8. **Immutable Field Mutation**: Updating `/loans/l1` to change `ownerId` or `direction` or `createdAt`.
9. **Orphaned Repayment Create**: Creating `/repayments/r1` referencing a non-existent `loanId: "missing"`.
10. **Cross-User Repayment Injection**: Creating `/repayments/r1` pointing to another user's `loanId`.
11. **Desynced Repayment Create**: Creating `/repayments/r1` standalone without atomically updating parent `/loans/{loanId}` (`repaymentCount + 1`).
12. **Blanket List Query Scraping**: Listing `/loans` or `/repayments` without constraining `ownerId == request.auth.uid`.
