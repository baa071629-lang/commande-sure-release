import type { MinorUnits } from './money'
import { REFUND_TRANSACTION_TYPES } from './types'
import type { Transaction, TransactionType } from './types'

/**
 * A voided transaction is kept in the array forever (auditable history) but never counts
 * financially. Exported so every file that reads `order.transactions` directly (dashboard series,
 * cash-flow ranges, etc.) filters with this exact same rule instead of re-deriving its own —
 * see FINANCIAL_RULES.md "Historique append-only" and AUDIT.md for the inconsistency this fixed.
 */
export function isActiveTransaction(transaction: Transaction): boolean {
  // `voidedAt: 0` is a legitimate void timestamp (e.g. a restored file whose clock started at 0):
  // a truthiness check would wrongly treat it as still active. `undefined` (pre-v6 backups that
  // never had the field) is also treated as active, since nothing was ever voided in that case.
  return transaction.voidedAt == null
}

/**
 * Net cash actually in the seller's hand for this order: every payment/advance
 * adds, every refund subtracts. This is the one true "amount collected" —
 * nothing else in the app should track collected money separately. Voided
 * transactions (see `voidTransaction` in `db/ordersRepo.ts`) never contribute.
 */
export function netCollected(transactions: Transaction[]): MinorUnits {
  return transactions.filter(isActiveTransaction).reduce((total, transaction) => {
    const sign = REFUND_TRANSACTION_TYPES.includes(transaction.type) ? -1 : 1
    return total + sign * transaction.amount
  }, 0)
}

export function totalRefunded(transactions: Transaction[]): MinorUnits {
  return transactions
    .filter(isActiveTransaction)
    .filter((transaction) => REFUND_TRANSACTION_TYPES.includes(transaction.type))
    .reduce((total, transaction) => total + transaction.amount, 0)
}

export function totalPaid(transactions: Transaction[]): MinorUnits {
  return transactions
    .filter(isActiveTransaction)
    .filter((transaction) => !REFUND_TRANSACTION_TYPES.includes(transaction.type))
    .reduce((total, transaction) => total + transaction.amount, 0)
}

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  advance: 'Avance',
  payment: 'Paiement complémentaire',
  full_payment: 'Paiement intégral',
  partial_refund: 'Remboursement partiel',
  full_refund: 'Remboursement total',
}

export type TransactionValidationResult = { valid: true } | { valid: false; error: string }

/**
 * Validated once here, at the domain layer, rather than only in the form — any future call
 * site (import, future API, etc.) gets the same guarantees instead of relying on UI discipline.
 *
 * `outstandingBeforeThisTransaction` is the order's current unpaid balance (`outstandingAmount(order)`,
 * computed from `existingTransactions` — BEFORE this candidate is added), needed to enforce that a
 * `full_payment` genuinely clears the balance, not just the amount's own sign. It is required, not
 * optional, so no call site can silently skip this check by forgetting to pass it.
 */
export function validateTransaction(
  existingTransactions: Transaction[],
  candidate: Pick<Transaction, 'type' | 'amount'>,
  outstandingBeforeThisTransaction: MinorUnits,
): TransactionValidationResult {
  if (!Number.isFinite(candidate.amount) || candidate.amount <= 0) {
    return { valid: false, error: 'Le montant doit être supérieur à zéro.' }
  }
  const refundable = netCollected(existingTransactions)
  if (candidate.type === 'full_refund') {
    // A "full" refund is, by definition, exactly what's left to give back — not less (that would
    // silently leave money unaccounted as "fully refunded"), not more (already impossible, since
    // it's never allowed to exceed what was collected either).
    if (candidate.amount !== refundable) {
      return {
        valid: false,
        error: `Un remboursement total doit correspondre exactement au montant restant à rembourser (${refundable}).`,
      }
    }
  } else if (REFUND_TRANSACTION_TYPES.includes(candidate.type)) {
    if (candidate.amount > refundable) {
      return { valid: false, error: "Impossible de rembourser plus que ce qui a été encaissé jusqu'ici." }
    }
  } else if (candidate.type === 'full_payment') {
    // A "full" payment is, by definition, one that actually clears the remaining balance — an
    // amount smaller than what's still owed is not a complete payment, whatever its label claims.
    if (candidate.amount < outstandingBeforeThisTransaction) {
      return {
        valid: false,
        error: `Un paiement intégral doit couvrir au moins le solde restant dû (${outstandingBeforeThisTransaction}).`,
      }
    }
  }
  return { valid: true }
}

/**
 * The history is append-only: a mistaken entry is corrected by voiding it (see `voidTransaction`
 * in `db/ordersRepo.ts`), never by deleting it. Voiding a PAYMENT is rejected if doing so would
 * make the order's net collected amount go negative relative to refunds already recorded against
 * it — the same "never impossible" guarantee `validateTransaction` gives when a refund is first
 * created, now also enforced when a transaction is later voided.
 */
export function validateVoid(existingTransactions: Transaction[], transactionId: string): TransactionValidationResult {
  const target = existingTransactions.find((t) => t.id === transactionId)
  if (!target) {
    return { valid: false, error: 'Cette opération est introuvable.' }
  }
  if (target.voidedAt != null) {
    return { valid: false, error: 'Cette opération a déjà été annulée.' }
  }
  const withoutTarget = existingTransactions.filter((t) => t.id !== transactionId)
  if (netCollected(withoutTarget) < 0) {
    return {
      valid: false,
      error: "Impossible d'annuler ce paiement : un remboursement déjà enregistré dépendait de lui.",
    }
  }
  return { valid: true }
}
