// Perhitungan & penyisipan Working Hours (start_time - end_time per WO) per periode payroll
// pada kartu mekanik di halaman Monitoring Mekanik (kmbprojek, kmb, kmbbupr, sum).
// Modul terpisah agar tidak perlu menyunting gas-kamar.js (gitignored).
//
// KONTEKS PROSES BISNIS (HANDOVER):
// - Durasi kerja dihitung dari end_time - start_time tiap WO; fallback ke actual_hours
//   hanya bila salah satu timestamp kosong/tidak valid.
// - WO berstatus cancelled, rejected, dan pending_mechanic_work dikecualikan agar tidak
//   menggelembungkan total jam kerja mekanik.
// - Periode payroll dihitung eksplisit dalam zona waktu rumah (WIB UTC+7 untuk keluarga KMB,
//   WITA UTC+8 untuk SUM V2) mengikuti payroll.cutoff di config/rumah.json:
//   kmbprojek = 26, kmb/kmbbupr = 16, sum = 1 (kalender tanggal 1 s/d akhir bulan).
// - WO approved mengacu superintendent_approved_at; WO pending approval mengacu
//   end_time/submitted_at/start_time.
// - Data dibaca langsung dari layanan SpreadsheetApp (L) di Worker karena objek G hasil
//   gasKamar(L) hanya mengekspor { doPost, doGet, fungsiWeb, fungsiPemicu }.

const BLN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];
const WIB_OFFSET_MS = 7 * 3600 * 1000;
const RE_EXPLICIT_TZ = /(?:[zZ]|[+-]\d{2}:?\d{2}|\b(?:GMT|UTC)\b.*)$/;
const RE_LOCAL_DT = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/;

export function offsetZonaMs(zonaWaktu = 'Asia/Jakarta') {
  const z = String(zonaWaktu || 'Asia/Jakarta').trim();
  if (z === 'Asia/Makassar') return 8 * 3600 * 1000;
  if (z === 'Asia/Jayapura') return 9 * 3600 * 1000;
  return WIB_OFFSET_MS;
}

function keWaktuMs(nilai, offsetMs = WIB_OFFSET_MS) {
  if (nilai === null || nilai === undefined || nilai === '') return NaN;
  if (nilai instanceof Date) return nilai.getTime();
  if (typeof nilai === 'number') return Number.isFinite(nilai) ? nilai : NaN;
  const s = String(nilai).trim();
  if (!s) return NaN;
  if (RE_EXPLICIT_TZ.test(s)) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? NaN : d.getTime();
  }
  const m = RE_LOCAL_DT.exec(s);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]) - 1;
    const day = Number(m[3]);
    const hh = Number(m[4] || 0);
    const mm = Number(m[5] || 0);
    const ss = Number(m[6] || 0);
    const ms = Number((m[7] || '0').padEnd(3, '0'));
    return Date.UTC(y, mo, day, hh, mm, ss, ms) - offsetMs;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? NaN : d.getTime();
}

function normalisasiCutoff(cutoffTanggal) {
  const n = Number(cutoffTanggal);
  if (!Number.isFinite(n)) return 26;
  const c = Math.floor(n);
  if (c === 1 || (c >= 2 && c <= 28)) return c;
  return 26;
}

export function kunciShiftLokal(waktuMs, offsetMs = WIB_OFFSET_MS) {
  if (!Number.isFinite(waktuMs)) return '';
  const lokal = new Date(waktuMs + offsetMs);
  const jam = lokal.getUTCHours();
  let y = lokal.getUTCFullYear();
  let m = lokal.getUTCMonth();
  let d = lokal.getUTCDate();
  let shift = 'S1';

  if (jam >= 7 && jam < 19) {
    shift = 'S1';
  } else {
    shift = 'S2';
    // Jam 00:00–06:59 masih termasuk shift malam hari sebelumnya
    if (jam < 7) {
      const prev = new Date(Date.UTC(y, m, d - 1));
      y = prev.getUTCFullYear();
      m = prev.getUTCMonth();
      d = prev.getUTCDate();
    }
  }
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}#${shift}`;
}

export function hitungJamKerjaWo(wo, offsetMs = WIB_OFFSET_MS) {
  if (!wo || typeof wo !== 'object') return 0;
  const startMs = keWaktuMs(wo.start_time, offsetMs);
  const endMs = keWaktuMs(wo.end_time, offsetMs);
  if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
    return (endMs - startMs) / 3600000;
  }
  const actual = Number.parseFloat(wo.actual_hours);
  if (Number.isFinite(actual) && actual > 0) return actual;
  return 0;
}

function buatPeriodeBerakhir(tahun, bulan, cutoffTanggal, offsetMs = WIB_OFFSET_MS) {
  const cutoff = normalisasiCutoff(cutoffTanggal);
  let mulaiUtc;
  let akhirUtc;
  let label;

  if (cutoff === 1) {
    // Bulan kalender penuh (1 s/d hari terakhir bulan `bulan`, 1-indexed)
    mulaiUtc = new Date(Date.UTC(tahun, bulan - 1, 1, 0, 0, 0, 0));
    akhirUtc = new Date(Date.UTC(tahun, bulan, 0, 23, 59, 59, 999));
    label = `1 ${BLN_PENDEK[mulaiUtc.getUTCMonth()]} – ${akhirUtc.getUTCDate()} ${BLN_PENDEK[akhirUtc.getUTCMonth()]} ${akhirUtc.getUTCFullYear()}`;
  } else {
    // Normalisasi bulan 1-12 menggunakan Date.UTC agar lintas tahun aman
    akhirUtc = new Date(Date.UTC(tahun, bulan - 1, cutoff - 1, 23, 59, 59, 999));
    mulaiUtc = new Date(Date.UTC(tahun, bulan - 2, cutoff, 0, 0, 0, 0));
    const sameYear = mulaiUtc.getUTCFullYear() === akhirUtc.getUTCFullYear();
    label = `${mulaiUtc.getUTCDate()} ${BLN_PENDEK[mulaiUtc.getUTCMonth()]}`
      + `${sameYear ? '' : ` ${mulaiUtc.getUTCFullYear()}`}`
      + ` – ${akhirUtc.getUTCDate()} ${BLN_PENDEK[akhirUtc.getUTCMonth()]} ${akhirUtc.getUTCFullYear()}`;
  }

  const mulaiMs = mulaiUtc.getTime() - offsetMs;
  const akhirMs = akhirUtc.getTime() - offsetMs;
  const kunci = `${akhirUtc.getUTCFullYear()}-${String(akhirUtc.getUTCMonth() + 1).padStart(2, '0')}`;

  return { kunci, label, mulaiMs, akhirMs };
}

export function daftarPeriodePayroll(cutoffTanggal = 26, jumlah = 6, acuanMs = Date.now(), zonaWaktu = 'Asia/Jakarta') {
  const cutoff = normalisasiCutoff(cutoffTanggal);
  const offsetMs = offsetZonaMs(zonaWaktu);
  const total = Math.max(1, Math.floor(jumlah) || 6);
  const lokal = new Date(acuanMs + offsetMs);
  const tahun = lokal.getUTCFullYear();
  const bulan0 = lokal.getUTCMonth(); // 0-11
  const tanggal = lokal.getUTCDate();
  const bulanPenutup = cutoff === 1
    ? bulan0 + 1
    : (tanggal >= cutoff ? bulan0 + 2 : bulan0 + 1);

  const out = [];
  for (let i = 0; i < total; i += 1) {
    out.push(buatPeriodeBerakhir(tahun, bulanPenutup - i, cutoff, offsetMs));
  }
  return out;
}

function bacaSheetObjek(ss, namaSheet) {
  if (!ss || typeof ss.getSheetByName !== 'function') return [];
  const sh = ss.getSheetByName(namaSheet);
  if (!sh || typeof sh.getDataRange !== 'function') return [];
  const range = sh.getDataRange();
  if (!range || typeof range.getValues !== 'function') return [];
  const vals = range.getValues();
  if (!Array.isArray(vals) || vals.length < 2) return [];

  const headers = vals[0].map((h) => (h === null || h === undefined ? '' : String(h).trim()));
  const rows = [];
  for (let i = 1; i < vals.length; i += 1) {
    const line = vals[i];
    if (!Array.isArray(line)) continue;
    const obj = {};
    for (let j = 0; j < headers.length; j += 1) {
      const k = headers[j];
      if (!k) continue;
      obj[k] = line[j];
    }
    rows.push(obj);
  }
  return rows;
}

function bangunNameToId(mechanics) {
  const nameToId = {};
  if (!Array.isArray(mechanics)) return nameToId;
  for (let i = 0; i < mechanics.length; i += 1) {
    const m = mechanics[i];
    if (!m) continue;
    const id = String(m.mechanic_id || m.id || '').trim();
    const nama = String(m.mechanic_name || m.name || '').toLowerCase().trim();
    if (id && nama && !nameToId[nama]) {
      nameToId[nama] = id;
    }
  }
  return nameToId;
}

function hitungJamDariData({
  allWOs,
  allTeams,
  mechanics = [],
  cutoff = 26,
  zonaWaktu = 'Asia/Jakarta',
  jumlah = 6,
  acuanMs = Date.now(),
  mulaiBerlakuMs = null,
}) {
  const cutoffNorm = normalisasiCutoff(cutoff);
  const offsetMs = offsetZonaMs(zonaWaktu);
  const periods = daftarPeriodePayroll(cutoffNorm, jumlah, acuanMs, zonaWaktu);
  const byPeriod = {};
  for (const p of periods) byPeriod[p.kunci] = {};

  const seenWo = new Set();
  const teamByWo = {};
  for (let i = 0; i < allTeams.length; i += 1) {
    const row = allTeams[i];
    if (!row || !row.wo_id || !row.mechanic_id) continue;
    const woId = String(row.wo_id);
    const mechId = String(row.mechanic_id);
    if (!teamByWo[woId]) teamByWo[woId] = [];
    if (!teamByWo[woId].includes(mechId)) {
      teamByWo[woId].push(mechId);
    }
  }

  const pakaiMulaiBerlaku = Number.isFinite(mulaiBerlakuMs);

  for (let w = 0; w < allWOs.length; w += 1) {
    const wo = allWOs[w];
    if (!wo || !wo.id) continue;
    const woId = String(wo.id);
    if (seenWo.has(woId)) continue;
    seenWo.add(woId);

    if (pakaiMulaiBerlaku) {
      const refT = keWaktuMs(wo.submitted_at || wo.created_at, offsetMs);
      if (Number.isFinite(refT) && refT < mulaiBerlakuMs) continue;
    }

    const status = String(wo.status || '');
    if (status === 'cancelled' || status === 'rejected' || status === 'pending_mechanic_work') continue;

    const jam = hitungJamKerjaWo(wo, offsetMs);
    if (jam <= 0) continue;

    const acuanStr = status === 'approved'
      ? (wo.superintendent_approved_at || wo.end_time || wo.submitted_at || wo.start_time)
      : (wo.end_time || wo.submitted_at || wo.start_time);
    const acuanT = keWaktuMs(acuanStr, offsetMs);
    if (!Number.isFinite(acuanT)) continue;

    let periode = null;
    for (let pi = 0; pi < periods.length; pi += 1) {
      if (acuanT >= periods[pi].mulaiMs && acuanT <= periods[pi].akhirMs) {
        periode = periods[pi];
        break;
      }
    }
    if (!periode) continue;

    const team = teamByWo[woId] || [];
    const shiftT = keWaktuMs(wo.start_time || wo.end_time || wo.submitted_at, offsetMs);
    const shiftKey = kunciShiftLokal(shiftT, offsetMs);
    const bucket = byPeriod[periode.kunci];
    for (let t = 0; t < team.length; t += 1) {
      const mid = team[t];
      if (!bucket[mid]) bucket[mid] = { hours: 0, count: 0, shiftSet: new Set() };
      bucket[mid].hours += jam;
      bucket[mid].count += 1;
      if (shiftKey) bucket[mid].shiftSet.add(shiftKey);
    }
  }

  const summaryByPeriod = {};
  for (const kunci of Object.keys(byPeriod)) {
    const bucket = byPeriod[kunci];
    let totalHours = 0;
    let totalCount = 0;
    let totalShifts = 0;
    for (const mid of Object.keys(bucket)) {
      const raw = bucket[mid];
      const hours = Math.round(raw.hours * 100) / 100;
      const count = raw.count;
      const shifts = raw.shiftSet ? raw.shiftSet.size : 0;
      const avgPerShift = shifts > 0 ? Math.round((hours / shifts) * 100) / 100 : 0;
      bucket[mid] = { hours, count, shifts, avgPerShift };
      totalHours += hours;
      totalCount += count;
      totalShifts += shifts;
    }
    totalHours = Math.round(totalHours * 100) / 100;
    summaryByPeriod[kunci] = {
      totalHours,
      totalCount,
      totalShifts,
      avgPerShift: totalShifts > 0 ? Math.round((totalHours / totalShifts) * 100) / 100 : 0,
    };
  }

  return {
    cutoff: cutoffNorm,
    zonaWaktu,
    periods: periods.map((p) => ({ kunci: p.kunci, label: p.label })),
    byPeriod,
    summaryByPeriod,
    nameToId: bangunNameToId(mechanics),
  };
}

export function hitungJamMonitoringDariLayanan(L, opsi = {}) {
  const ss = L && L.SpreadsheetApp && typeof L.SpreadsheetApp.getActiveSpreadsheet === 'function'
    ? L.SpreadsheetApp.getActiveSpreadsheet()
    : null;
  if (!ss) return null;

  const woUtama = bacaSheetObjek(ss, 'WorkOrders');
  const woArsip = bacaSheetObjek(ss, 'WorkOrders_Archive');
  const allWOs = woUtama.concat(woArsip);
  const allTeams = bacaSheetObjek(ss, 'WorkOrderTeam');
  const mechanics = bacaSheetObjek(ss, 'Config_Mechanics');

  return hitungJamDariData({
    allWOs,
    allTeams,
    mechanics,
    cutoff: opsi.cutoff !== undefined ? opsi.cutoff : 26,
    zonaWaktu: opsi.zonaWaktu || 'Asia/Jakarta',
    jumlah: opsi.jumlah || 6,
    acuanMs: opsi.acuanMs !== undefined ? opsi.acuanMs : Date.now(),
    mulaiBerlakuMs: Number.isFinite(opsi.mulaiBerlakuMs) ? opsi.mulaiBerlakuMs : null,
  });
}

export function hitungJamMonitoringDariGas(G, opsi = {}) {
  if (opsi && opsi.layanan) {
    return hitungJamMonitoringDariLayanan(opsi.layanan, opsi);
  }
  if (G && G.SpreadsheetApp && typeof G.SpreadsheetApp.getActiveSpreadsheet === 'function') {
    return hitungJamMonitoringDariLayanan(G, opsi);
  }
  if (!G || typeof G.readAllWorkOrdersBothSheets !== 'function' || typeof G.queryRows !== 'function') {
    return null;
  }

  let allWOs = G.readAllWorkOrdersBothSheets() || [];
  if (typeof G.saringMulaiBerlaku === 'function') {
    allWOs = G.saringMulaiBerlaku(allWOs) || [];
  }
  const allTeams = G.queryRows('WorkOrderTeam', () => true) || [];
  const cutoff = opsi.cutoff !== undefined ? opsi.cutoff : (Number(G.PAYROLL_CUTOFF_TANGGAL) || 26);

  return hitungJamDariData({
    allWOs,
    allTeams,
    mechanics: [],
    cutoff,
    zonaWaktu: opsi.zonaWaktu || 'Asia/Jakarta',
    jumlah: opsi.jumlah || 6,
    acuanMs: opsi.acuanMs !== undefined ? opsi.acuanMs : Date.now(),
    mulaiBerlakuMs: null,
  });
}

export function sisipkanJamMonitoringHtml(html, data) {
  if (!data || !html || html.indexOf('id="mechanicGrid"') === -1) return html;
  const idxBody = html.lastIndexOf('</body>');
  if (idxBody === -1) return html;

  const jsonSafe = JSON.stringify(data).replace(/</g, '\\u003c');
  const sisipan = `<style>
.mon-period-bar{display:flex;align-items:center;gap:8px 10px;flex-wrap:wrap;margin:0 0 14px;padding:10px 12px;background:#fff;border:1px solid #e5e7eb;border-radius:10px;font-size:13px;color:#374151}
.mon-period-bar label{font-weight:700;white-space:nowrap}
.mon-period-bar select{padding:6px 10px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;color:#111827;font-size:13px;font-weight:600;cursor:pointer}
.mon-period-summary{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-left:auto}
.mon-summary-pill{display:inline-flex;align-items:center;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap}
.mon-summary-pill.is-total{background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe}
.mon-summary-pill.is-avg{background:#ecfdf5;color:#047857;border:1px solid #a7f3d0}
.mon-card-counts .cnt.c-hours{background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe}
.mon-card-counts .cnt.c-hours.is-zero{background:#f8fafc;color:#64748b;border:1px solid #e2e8f0}
.mon-card-counts .cnt.c-avg{background:#ecfdf5;color:#047857;border:1px solid #a7f3d0}
.mon-card-counts .cnt.c-avg.is-zero{background:#f8fafc;color:#64748b;border:1px solid #e2e8f0}
.mon-hours-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;flex-basis:100%;width:100%;margin-top:2px}
.mon-hours-wrap{display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-top:4px}
.mon-hours-mini,.mon-avg-mini{display:inline-flex;align-items:center;padding:2px 7px;border-radius:6px;font-size:11px;font-weight:700}
.mon-hours-mini{background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe}
.mon-avg-mini{background:#ecfdf5;color:#047857;border:1px solid #a7f3d0}
.mon-hours-mini.is-zero,.mon-avg-mini.is-zero{background:#f8fafc;color:#64748b;border:1px solid #e2e8f0}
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

  function ambilMechIdSum(card) {
    var el = card.querySelector('.mechanic-card-name');
    if (!el || !DATA.nameToId) return '';
    var nama = String(el.textContent || '').toLowerCase().trim();
    return DATA.nameToId[nama] || '';
  }

  function hitungSummaryFallback(map) {
    var totalHours = 0;
    var totalCount = 0;
    var totalShifts = 0;
    for (var mid in map) {
      if (!Object.prototype.hasOwnProperty.call(map, mid)) continue;
      var st = map[mid];
      if (!st) continue;
      totalHours += Number(st.hours) || 0;
      totalCount += Number(st.count) || 0;
      totalShifts += Number(st.shifts) || 0;
    }
    totalHours = Math.round(totalHours * 100) / 100;
    return {
      totalHours: totalHours,
      totalCount: totalCount,
      totalShifts: totalShifts,
      avgPerShift: totalShifts > 0 ? Math.round((totalHours / totalShifts) * 100) / 100 : 0,
    };
  }

  function fmtAngka(n) {
    var v = Number(n) || 0;
    if (v <= 0) return '0';
    return (Math.round(v * 10) / 10).toString().replace('.', ',');
  }

  function terapkanPeriode(kunci) {
    var map = (DATA.byPeriod && DATA.byPeriod[kunci]) || {};
    var sum = (DATA.summaryByPeriod && DATA.summaryByPeriod[kunci]) || hitungSummaryFallback(map);

    var pillTotal = document.getElementById('monSummaryTotal');
    if (pillTotal) {
      pillTotal.title = 'Jumlah total jam kerja seluruh mekanik pada periode payroll ini';
      pillTotal.textContent = '\\u23f1\\ufe0f Total: ' + fmtJam(sum.totalHours);
    }
    var pillAvg = document.getElementById('monSummaryAvg');
    if (pillAvg) {
      pillAvg.title = 'Rata-rata jam kerja per shift mekanik pada periode payroll ini (Siang 07:00-18:59, Malam 19:00-06:59)';
      pillAvg.textContent = '\\ud83d\\udcca Rata-rata: ' + fmtAngka(sum.avgPerShift) + ' jam/shift';
    }

    var cards = document.querySelectorAll('#mechanicGrid .mon-card');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var counts = card.querySelector('.mon-card-counts');
      if (!counts) continue;
      var mid = ambilMechId(card);
      var stat = map[mid] || { hours: 0, count: 0, shifts: 0, avgPerShift: 0 };
      var shifts = Number(stat.shifts) || 0;
      var avgShift = stat.avgPerShift !== undefined ? Number(stat.avgPerShift) : (shifts > 0 ? (Number(stat.hours) || 0) / shifts : 0);

      var row = counts.querySelector('.mon-hours-row');
      if (!row) {
        row = document.createElement('div');
        row.className = 'mon-hours-row';
        counts.appendChild(row);
      }

      var badge = row.querySelector('.cnt.c-hours');
      if (!badge) {
        badge = document.createElement('span');
        row.appendChild(badge);
      }
      badge.className = 'cnt c-hours' + (Number(stat.hours) > 0 ? '' : ' is-zero');
      badge.title = 'Total Working Hours (Start - Finish per WO) pada periode payroll ini';
      badge.textContent = '\\u23f1\\ufe0f ' + fmtJam(stat.hours) + ' (' + stat.count + ' WO)';

      var avgBadge = row.querySelector('.cnt.c-avg');
      if (!avgBadge) {
        avgBadge = document.createElement('span');
        row.appendChild(avgBadge);
      }
      avgBadge.className = 'cnt c-avg' + (avgShift > 0 ? '' : ' is-zero');
      avgBadge.title = 'Rata-rata jam kerja per shift (Siang 07:00-18:59, Malam 19:00-06:59)';
      avgBadge.textContent = '\\ud83d\\udcca ' + fmtAngka(avgShift) + ' jam/shift (' + shifts + ' shift)';
    }

    var sumCards = document.querySelectorAll('#mechanicGrid .mechanic-card');
    for (var j = 0; j < sumCards.length; j++) {
      var sCard = sumCards[j];
      var sMid = ambilMechIdSum(sCard);
      var sStat = map[sMid] || { hours: 0, count: 0, shifts: 0, avgPerShift: 0 };
      var sShifts = Number(sStat.shifts) || 0;
      var sAvgShift = sStat.avgPerShift !== undefined ? Number(sStat.avgPerShift) : (sShifts > 0 ? (Number(sStat.hours) || 0) / sShifts : 0);
      var sMini = sCard.querySelector('.mon-mini') || sCard.querySelector('.mechanic-card-info');
      if (!sMini) continue;
      var wrap = sCard.querySelector('.mon-hours-wrap');
      if (!wrap) {
        wrap = document.createElement('div');
        wrap.className = 'mon-hours-wrap';
        sMini.appendChild(wrap);
      }
      var sBadge = wrap.querySelector('.mon-hours-mini');
      if (!sBadge) {
        sBadge = document.createElement('span');
        wrap.appendChild(sBadge);
      }
      sBadge.className = 'mon-hours-mini' + (Number(sStat.hours) > 0 ? '' : ' is-zero');
      sBadge.title = 'Total Working Hours (Start - Finish per WO) pada periode payroll ini';
      sBadge.textContent = '\\u23f1\\ufe0f ' + fmtJam(sStat.hours) + ' (' + sStat.count + ' WO)';

      var sAvgBadge = wrap.querySelector('.mon-avg-mini');
      if (!sAvgBadge) {
        sAvgBadge = document.createElement('span');
        wrap.appendChild(sAvgBadge);
      }
      sAvgBadge.className = 'mon-avg-mini' + (sAvgShift > 0 ? '' : ' is-zero');
      sAvgBadge.title = 'Rata-rata jam kerja per shift (Siang 07:00-18:59, Malam 19:00-06:59)';
      sAvgBadge.textContent = '\\ud83d\\udcca ' + fmtAngka(sAvgShift) + ' jam/shift (' + sShifts + ' shift)';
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
    var summaryWrap = document.createElement('div');
    summaryWrap.className = 'mon-period-summary';
    var pillTotal = document.createElement('span');
    pillTotal.id = 'monSummaryTotal';
    pillTotal.className = 'mon-summary-pill is-total';
    var pillAvg = document.createElement('span');
    pillAvg.id = 'monSummaryAvg';
    pillAvg.className = 'mon-summary-pill is-avg';
    summaryWrap.appendChild(pillTotal);
    summaryWrap.appendChild(pillAvg);

    sel.addEventListener('change', function(){ terapkanPeriode(sel.value); });
    bar.appendChild(lbl);
    bar.appendChild(sel);
    bar.appendChild(summaryWrap);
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
