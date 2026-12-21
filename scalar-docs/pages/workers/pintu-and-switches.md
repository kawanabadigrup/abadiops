# Pintu Gateway & Switch

`abadiops-pintu` (`workers/pintu/`) is the shared Cloudflare Worker serving the neutral gateway at `abadiops.com`.

## Token-to-House Resolution

1. Users enter their token once at the neutral gateway.
2. `abadiops-pintu` checks all configured houses from `workers/pintu/wrangler.toml` (`RUMAH` array).
3. If the token matches a single house, the user chooses **Aplikasi** (`<house>.abadiops.com#token=...`) or **Web** (legacy GAS URL or Worker `/web`).
4. If a token matches more than one house, it is rejected rather than guessed.

## Switch Control (`SaklarDO`)

Each house has a switch stored in the `SaklarDO` Durable Object (`workers/pintu/`):

- **`gas` (default):** Requests forward to the house's GAS `/exec` web app.
- **`supabase`:** The house Worker executes the bundled GAS logic (`gas-kamar.js`) directly inside Cloudflare Workers (`workers/bersama/gas-host.js` + `gas-layanan.js`) backed by its Supabase mirror schema (`cermin_baca` / `cermin_tulis`).

House configuration (payroll cut-off, `rpc_baca_per_aksi`, `sheet_per_aksi`, `sheet_jarang_wo`, and scheduled triggers) is stored centrally in `config/rumah.json`.
