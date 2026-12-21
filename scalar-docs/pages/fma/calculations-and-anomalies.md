# HM Rules & 8 Anomalies

All HM and fuel consumption checks in `pwa/fma/src/domain/kalkulasi.ts` follow strict formatting and anomaly detection rules (verified by `pwa/fma/src/domain/kalkulasi.test.ts`).

## Formatting & Prefix Merging

- **Integer HM only:** Hour Meter values are always whole integers formatted with Indonesian thousand separators (`formatRibuan(12358) -> "12.358"`).
- **Prefix merging (`gabungHmPrefix`):**
  - Short digit input replaces trailing digits of the unit's `lastHm` (e.g. `12358` + `"65"` → `12365`).
  - Input longer than `lastHm` is parsed as a full HM value (e.g. `9999` + `"10002"` → `10002`).

## 8 Anomaly Warnings (`hitungCekHm`)

Warnings never block saving in the field (`L3`), but they block bulk approval in `L9` and require one-by-one review in `L10`:

| Code | Trigger Condition |
|---|---|
| `hm_mundur` | `hm < lastHm` |
| `hm_tidak_naik` | `hm === lastHm` |
| `hm_terlalu_cepat` | `hmNaik > jamBerlalu * tolerance + 0.5` (default tolerance `1.10`) |
| `hm_terlalu_jauh` | First fill after master initial HM and `hmNaik > 200` |
| `lph_diluar_batas` | `lPerJam < minLph` or `lPerJam > maxLph` |
| `melebihi_tangki` | `liter > tankCapacity` |
| `melebihi_stok` | `liter > sourceStock` |
| `waktu_masa_depan` | `filledAt > now + 10 minutes` |

## Planned Backend & Accurate Online Integration

Architecture and roadmap specifications for Phase 1 (`db/fma/`) and Phase 2 (`workers/fma/`) are documented in `docs/fma/RANCANGAN-LENGKAP.md` and `docs/fma/ROADMAP.md`.
