# Work Orders & Scoring

All state transitions and financial calculations in MAR Core are concentrated in `src/domain/`.

## Single Write Gateway (`runCommand.ts`)

Every mutation enters through `src/domain/runCommand.ts`:

- **Idempotent by `op_id`:** Replaying an offline queued request with the same `op_id` returns the stored result without creating duplicate work orders or points.
- **Single database transaction:** Validation, row updates, point awarding, and audit logging commit atomically.

## Pure Scoring Engine (`scoring.ts`)

`src/domain/scoring.ts` computes mechanic points and IDR values without database side effects, matching legacy GAS `ScoringService`:

- Base points come from the job catalog (or manual job request).
- Effective multipliers resolve via `src/domain/nilaiEfektif.ts` (unit factor, work condition, time/on-time factor, MTBF/redo factor, and safety incident penalty).
- On **L2 (Superintendent) approval** (`src/domain/approval.ts`), points and IDR rates are frozen into snapshots (`scoring_snapshots` and `mechanic_points`) so subsequent catalog or rate edits do not alter historical payouts.

## Payroll Cut-Offs (`periode.ts`)

`src/domain/periode.ts` determines payroll periods per house:

- `CUTOFF_BAWAAN` is read from `config/rumah.json` (`payroll.cutoff`) using the `RUMAH` environment variable (`kmbtra`, `kmbbupr`, `kmbprojek`, `sum`, or `latihan_*` variants).
- When `RUMAH` is unset, `CUTOFF_BAWAAN` defaults to `16` to preserve existing test behavior.
- House cut-offs: `sum` = `1` (calendar month), `kmbtra` = `16`, `kmbbupr` = `16`, `kmbprojek` = `26`.
