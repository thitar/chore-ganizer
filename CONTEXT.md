# Chore-Ganizer domain glossary

Names for the concepts the code is organised around. Keep entries short; link to the module that owns each concept.

- **Chore Template**: a reusable chore definition (title, points, category). `ChoreTemplate` table.
- **Chore Instance**: one dated chore assigned to one family member, and the unit everything else acts on (complete, cancel, nudge, notify). Two kinds, addressed as `{ id, type }`:
  - **REGULAR**: assigned once by a parent (`ChoreAssignment`).
  - **RECURRING**: generated from a Recurring Chore (`RecurringOccurrence`).
  Owned by `backend/src/services/chore-instance.ts`, the only module that branches on the two tables. Uncomplete and reschedule are REGULAR-only by design; `PARTIALLY_COMPLETE` is inert (ADR-007 in `docs/project_notes/decisions.md`; the module itself is ADR-011).
- **Recurring Chore**: a schedule (daily/weekly/monthly) that generates RECURRING chore instances. `RecurringChore` table, `recurring.service.ts`.
- **Points ledger**: the only writer of point history (`PointLog`). Owns the lifetime-points cache (ADR-006) and post-commit badge evaluation. `backend/src/services/points.ledger.ts`.
- **Balance** vs **lifetime points**: balance is the sum of all point entries (it drops with penalties and deductions); lifetime points only count positive entries and drive levels and points badges.
