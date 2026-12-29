// Perhitungan & penyisipan Working Hours (start_time - end_time per WO) per periode payroll
// pada kartu mekanik di halaman Monitoring Mekanik (kmbprojek, kmb, kmbbupr).
// Modul terpisah agar tidak perlu menyunting gas-kamar.js (gitignored).
//
// KONTEKS PROSES BISNIS (HANDOVER):
// - Durasi kerja dihitung dari end_time - start_time tiap WO; fallback ke actual_hours
//   hanya bila salah satu timestamp kosong/tidak valid.
// - WO berstatus cancelled, rejected, dan pending_mechanic_work dikecualikan agar tidak
//   menggelembungkan total jam kerja mekanik.
// - Periode payroll dihitung eksplisit dalam WIB (UTC+7) mengikuti PAYROLL_CUTOFF_TANGGAL
//   tiap rumah (kmbprojek = 26, kmb/kmbbupr = 16). WO approved mengacu superintendent_approved_at;
//   WO pending approval mengacu end_time/submitted_at/start_time.

const BLN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];
const WIB_OFFSET_MS = 7 * 3600 * 1000;

function keWaktuMs(nilai) {
  if (nilai === null || nilai === undefined || nilai === '') return NaN;
  if (nilai instanceof Date) return nilai.getTime();
  const s = String(nilai).trim();
  if (!s) return NaN;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? NaN : d.getTime();
}

export function hitungJamKerjaWo(wo) {
  if (!wo || typeof wo !== 'object') return 0;
  const startMs = keWaktuMs(wo.start_time);
  const endMs = keWaktuMs(wo.end_time);
  if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
    return (endMs - startMs) / 3600000;
  }
  const actual = Number.parseFloat(wo.actual_hours);
  if (Number.isFinite(actual) && actual > 0) return actual;
  return 0;
}

function buatPeriodeBerakhir(tahun, bulan, cutoffTanggal) {
  const cutoff = Number.isFinite(cutoffTanggal) && cutoffTanggal >= 2 && cutoffTanggal <= 28
    ? Math.floor(cutoffTanggal)
    : 26;
  // Normalisasi bulan 1-12 menggunakan Date.UTC agar lintas tahun aman
  const akhirUtc = new Date(Date.UTC(tahun, bulan - 1, cutoff - 1, 23, 59, 59, 999));
  const mulaiUtc = new Date(Date.UTC(tahun, bulan - 2, cutoff, 0, 0, 0, 0));

  const mulaiMs = mulaiUtc.getTime() - WIB_OFFSET_MS;
  const akhirMs = akhirUtc.getTime() - WIB_OFFSET_MS;

  const sameYear = mulaiUtc.getUTCFullYear() === akhirUtc.getUTCFullYear();
  const label = `${mulaiUtc.getUTCDate()} ${BLN_PENDEK[mulaiUtc.getUTCMonth()]}`
    + `${sameYear ? '' : ` ${mulaiUtc.getUTCFullYear()}`}`
    + ` – ${akhirUtc.getUTCDate()} ${BLN_PENDEK[akhirUtc.getUTCMonth()]} ${akhirUtc.getUTCFullYear()}`;
  const kunci = `${akhirUtc.getUTCFullYear()}-${String(akhirUtc.getUTCMonth() + 1).padStart(2, '0')}`;

  return { kunci, label, mulaiMs, akhirMs };
}

export function daftarPeriodePayroll(cutoffTanggal = 26, jumlah = 6, acuanMs = Date.now()) {
  const cutoff = Number.isFinite(cutoffTanggal) && cutoffTanggal >= 2 && cutoffTanggal <= 28
    ? Math.floor(cutoffTanggal)
    : 26;
  const total = Math.max(1, Math.floor(jumlah) || 6);
  const wib = new Date(acuanMs + WIB_OFFSET_MS);
  const tahun = wib.getUTCFullYear();
  const bulan0 = wib.getUTCMonth(); // 0-11
  const tanggal = wib.getUTCDate();
  const bulanPenutup = tanggal >= cutoff ? bulan0 + 2 : bulan0 + 1;

  const out = [];
  for (let i = 0; i < total; i += 1) {
    out.push(buatPeriodeBerakhir(tahun, bulanPenutup - i, cutoff));
  }
  return out;
}

export function hitungJamMonitoringDariGas(G, opsi = {}) {
  if (!G || typeof G.readAllWorkOrdersBothSheets !== 'function' || typeof G.queryRows !== 'function') {
    return null;
  }

  const cutoff = Number(G.PAYROLL_CUTOFF_TANGGAL) || 26;
  const jumlah = opsi.jumlah || 6;
  const periods = daftarPeriodePayroll(cutoff, jumlah, opsi.acuanMs);
  const byPeriod = {};
  for (const p of periods) byPeriod[p.kunci] = {};

  let allWOs = G.readAllWorkOrdersBothSheets() || [];
  if (typeof G.saringMulaiBerlaku === 'function') {
    allWOs = G.saringMulaiBerlaku(allWOs) || [];
  }

  const allTeams = G.queryRows('WorkOrderTeam', () => true) || [];
  const teamByWo = {};
  for (let i = 0; i < allTeams.length; i += 1) {
    const row = allTeams[i];
    if (!row || !row.wo_id || !row.mechanic_id) continue;
    if (!teamByWo[row.wo_id]) teamByWo[row.wo_id] = [];
    if (!teamByWo[row.wo_id].includes(row.mechanic_id)) {
      teamByWo[row.wo_id].push(row.mechanic_id);
    }
  }

  for (let w = 0; w < allWOs.length; w += 1) {
    const wo = allWOs[w];
    if (!wo || !wo.id) continue;
    const status = String(wo.status || '');
    if (status === 'cancelled' || status === 'rejected' || status === 'pending_mechanic_work') continue;

    const jam = hitungJamKerjaWo(wo);
    if (jam <= 0) continue;

    const acuanStr = status === 'approved'
      ? (wo.superintendent_approved_at || wo.end_time || wo.submitted_at || wo.start_time)
      : (wo.end_time || wo.submitted_at || wo.start_time);
    const acuanT = keWaktuMs(acuanStr);
    if (!Number.isFinite(acuanT)) continue;

    let periode = null;
    for (let pi = 0; pi < periods.length; pi += 1) {
      if (acuanT >= periods[pi].mulaiMs && acuanT <= periods[pi].akhirMs) {
        periode = periods[pi];
        break;
      }
    }
    if (!periode) continue;

    const team = teamByWo[wo.id] || [];
    const bucket = byPeriod[periode.kunci];
    for (let t = 0; t < team.length; t += 1) {
      const mid = team[t];
      if (!bucket[mid]) bucket[mid] = { hours: 0, count: 0 };
      bucket[mid].hours += jam;
      bucket[mid].count += 1;
    }
  }

  for (const kunci of Object.keys(byPeriod)) {
    const bucket = byPeriod[kunci];
    for (const mid of Object.keys(bucket)) {
      bucket[mid].hours = Math.round(bucket[mid].hours * 100) / 100;
    }
  }

  return {
    cutoff,
    periods: periods.map((p) => ({ kunci: p.kunci, label: p.label })),
    byPeriod,
  };
}

export function sisipkanJamMonitoringHtml(html, data) {
  if (!data || !html || html.indexOf('id="mechanicGrid"') === -1) return html;
  const idxBody = html.lastIndexOf('</body>');
  if (idxBody === -1) return html;

  const jsonSafe = JSON.stringify(data).replace(/</g, '\\u003c');
  const sisipan = `<style>
.mon-period-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 14px;padding:10px 12px;background:#fff;border:1px solid #e5e7eb;border-radius:10px;font-size:13px;color:#374151}
.mon-period-bar label{font-weight:700;white-space:nowrap}
.mon-period-bar select{padding:6px 10px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;color:#111827;font-size:13px;font-weight:600;cursor:pointer}
.mon-card-counts .cnt.c-hours{background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe}
</style>
<script>
(function(){
  var DATA = ${jsonSafe};
  window.__MON_HOURS__ = DATA;
  if (!DATA || !DATA.periods || !DATA.periods.length) return;

  function fmtJam(n) {
    var v = Number(n) || 0;
    if (v <= 0) return '0 jam';
    var str = (Math.round(v * 10) / 10).toString().replace('.', ',');
    return str + ' jam';
  }

  function ambilMechId(card) {
    var el = card.querySelector('.mechanic-card-id');
    if (!el) return '';
    var node = el.firstChild;
    var raw = node ? (node.nodeValue || '') : (el.textContent || '');
    return raw.replace(/\\u00b7/g, '').trim();
  }

  function terapkanPeriode(kunci) {
    var map = (DATA.byPeriod && DATA.byPeriod[kunci]) || {};
    var cards = document.querySelectorAll('#mechanicGrid .mon-card');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var counts = card.querySelector('.mon-card-counts');
      if (!counts) continue;
      var mid = ambilMechId(card);
      var stat = map[mid] || { hours: 0, count: 0 };
      var badge = counts.querySelector('.cnt.c-hours');
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'cnt c-hours';
        counts.appendChild(badge);
      }
      badge.title = 'Total Working Hours (Start - Finish per WO) pada periode payroll ini';
      badge.textContent = '\\u23f1\\ufe0f ' + fmtJam(stat.hours) + ' (' + stat.count + ' WO)';
    }
  }

  function pasangPemilih() {
    var grid = document.getElementById('mechanicGrid');
    if (!grid || document.getElementById('monPeriodBar')) return;
    var bar = document.createElement('div');
    bar.id = 'monPeriodBar';
    bar.className = 'mon-period-bar';
    var lbl = document.createElement('label');
    lbl.htmlFor = 'monPeriodSelect';
    lbl.textContent = '\\ud83d\\udcc5 Periode Payroll:';
    var sel = document.createElement('select');
    sel.id = 'monPeriodSelect';
    for (var i = 0; i < DATA.periods.length; i++) {
      var p = DATA.periods[i];
      var opt = document.createElement('option');
      opt.value = p.kunci;
      opt.textContent = p.label + (i === 0 ? ' (berjalan)' : '');
      sel.appendChild(opt);
    }
    sel.addEventListener('change', function(){ terapkanPeriode(sel.value); });
    bar.appendChild(lbl);
    bar.appendChild(sel);
    grid.parentNode.insertBefore(bar, grid);
    terapkanPeriode(sel.value);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', pasangPemilih);
  } else {
    pasangPemilih();
  }
})();
</script>
`;
  return html.slice(0, idxBody) + sisipan + html.slice(idxBody);
}
