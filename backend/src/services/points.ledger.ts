import type { PointLog, Prisma } from '@prisma/client'
import { prisma } from '../config/prisma'
import { awardBadges } from './gamification.service'

// The Points ledger: the only module that writes PointLog.
//
// It owns the ADR-006 invariant: every positive entry increments the cached
// User.lifetimePoints in the same transaction (negative entries never do).
// After the transaction commits, it evaluates badges for every user who
// received a positive or EARNED entry, so no caller can forget to.
//
// Usage: open a transaction with withLedger and record entries through the
// ledger it hands you, alongside your own writes on `tx`:
//
//   await withLedger(async (tx, ledger) => {
//     await tx.choreAssignment.update(...)
//     await ledger.record({ userId, amount, type: 'EARNED', reason })
//   })

export type PointEntryType = 'EARNED' | 'REVERSED' | 'ADJUSTMENT' | 'PENALTY'

export interface PointEntry {
  userId: number
  amount: number
  type: PointEntryType
  reason: string
}

export interface Ledger {
  record(entry: PointEntry): Promise<PointLog>
}

export async function withLedger<T>(
  fn: (tx: Prisma.TransactionClient, ledger: Ledger) => Promise<T>
): Promise<T> {
  const credited = new Set<number>()

  const result = await prisma.$transaction(async (tx) => {
    const ledger: Ledger = {
      async record(entry) {
        const log = await tx.pointLog.create({ data: entry })
        if (entry.amount > 0) {
          await tx.user.update({
            where: { id: entry.userId },
            data: { lifetimePoints: { increment: entry.amount } },
          })
        }
        // EARNED marks a chore completion, which can earn completion-count
        // badges even when the chore is worth 0 points.
        if (entry.amount > 0 || entry.type === 'EARNED') credited.add(entry.userId)
        return log
      },
    }
    return fn(tx, ledger)
  })

  // Fire-and-forget, after commit: badge evaluation reads the committed
  // lifetimePoints and may send ntfy pushes, which must not delay the
  // response. awardBadges catches and logs its own errors.
  for (const userId of credited) {
    void awardBadges(userId)
  }

  return result
}
