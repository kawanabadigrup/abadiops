# FMA PWA Overview

The **Fuel Management App (FMA)** under `pwa/fma/` is an offline-first PWA built with **React 19**, **TypeScript**, **Vite**, **`vite-plugin-pwa` (Workbox)**, and **Dexie (IndexedDB)** for recording heavy-equipment diesel refueling in mining sites without signal.

## 5 Roles & Access Control

| Role | Field Refueling (`L2–L3`) | History & Monitor (`L5`, `L7`) | Supervisor Home & Approval (`L8–L10`) |
|---|---|---|---|
| `fuelman` | Yes (status: `menunggu`) | Yes | No |
| `pengawas_produksi` | Yes (status: `menunggu`) | Yes | No |
| `pengawas_hrga` | Yes (status: `menunggu`) | Yes | No |
| `pengawas_fuel` | Yes (auto `disetujui`) | Yes | Yes |
| `admin` | **No** (office-only) | Yes | Yes |

## Core Field Flow (`L1` -> `L2` -> `L3`)

1. **`L1Masuk.tsx`:** Username login; password prompt appears for `pengawas_fuel` and `admin`. Multi-user sessions are persisted locally so shared devices can queue offline records under the original filler's identity.
2. **`L2IsiBbm.tsx` (3-Slide Single-Card Wizard):**
   - **Slide 1 — Fuel Source:** Tap `FT-01`, `FT-02`, or `TU-01` (auto-advances to Slide 2).
   - **Slide 2 — Unit Selection:** Filter by `EXCA`, `DOZER`, `DT`, or `SUPPORT` and tap a unit plate (auto-advances to Slide 3, with `Back` button).
   - **Slide 3 — Liters & HM:** Tap a quick-liter button (auto-focuses HM input) or type custom integer liters (max 4 digits), enter trailing HM digits, and review live HM feedback.
3. **`L3Konfirmasi.tsx`:** Displays summary, HM delta, `L/jam`, and anomaly warnings, followed by a 1.5s `Tersimpan` confirmation overlay and UUID storage in Dexie `fma_offline_db`.

## Design Tokens (Light Mode Only)

FMA enforces `color-scheme: light only` in `pwa/fma/index.html` and `pwa/fma/src/styles/fma.css` for readability under direct sunlight:
- Primary Yellow: `#F2B400` | Steel: `#1E2A30` | Concrete Background: `#EDEFEA` | Card: `#FFFFFF`
- Typography: `Barlow` (body), `Barlow Condensed` (numbers), `Russo One` (logo & unit plates)
- Minimum touch target: `44px x 44px`
