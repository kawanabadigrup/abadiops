/**
 * Pengiriman Item Adjustment pengurang (ADJUSTMENT_OUT) ke Accurate Online,
 * termasuk format WIB dd/mm/yyyy, anti-dobel saat timeout, & backoff retry.
 *
 * KONTEKS PROSES BISNIS (HANDOVER):
 * - Semua tanggal wajib dihitung dalam WIB (UTC+7) karena Worker berjalan di UTC.
 * - Nomor dokumen IA Accurate WAJIB diawali "LMA - " (dijaga oleh formatIaNumber())
 *   dengan format default "LMA - FUEL - IA.YYYY.MM.NNNNN" (tanggal WIB + urutan 5 digit)
 *   agar transaksi asal aplikasi LMA mudah dilacak & dibedakan dari input manual Accurate.
 * - Parameter akuntansi default di DB (fma.app_settings) untuk BUPR:
 *   item_no="100001" (Fuel site, satuan PCS di Accurate artinya Liter),
 *   adjustment_account_no="520001" (Fuel), project_no="BUPR".
 * - Rate limit Accurate dijaga jeda serial 140ms di client.js.
 * - Bila timeout, worker mencari dulu apakah IA sudah sempat terbentuk (anti-dobel),
 *   lalu menerapkan backoff retry 5x (5, 15, 60, 180, 360 menit) sebelum butuh retry manual di K3.
 */

const BACKOFF_MINUTES = [5, 15, 60, 180, 360];

export function formatWibDate(isoOrDate) {
  const dt = new Date(isoOrDate);
  const wibMs = dt.getTime() + 7 * 3600 * 1000;
  const wib = new Date(wibMs);
  const dd = String(wib.getUTCDate()).padStart(2, '0');
  const mm = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = wib.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatHmRibuan(hm) {
  const rounded = Math.round(Number(hm) || 0);
  return Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function renderTemplate(template, vars) {
  return String(template || '')
    .replace(/\{hm\}/g, vars.hm)
    .replace(/\{unit\}/g, vars.unit)
    .replace(/\{code\}/g, vars.code)
    .replace(/\{liter\}/g, vars.liter);
}

export function formatWibYearMonth(isoOrDate) {
  const dt = new Date(isoOrDate);
  const wibMs = dt.getTime() + 7 * 3600 * 1000;
  const wib = new Date(wibMs);
  const mm = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = wib.getUTCFullYear();
  return `${yyyy}.${mm}`;
}

export function extractIaSequence(code) {
  const raw = String(code || '').trim();
  const m = raw.match(/(\d+)$/);
  if (m) {
    return String(Number(m[1])).padStart(5, '0');
  }
  return raw;
}

export function formatIaNumber(prefix, code, filledAt) {
  const iaBody = `IA.${formatWibYearMonth(filledAt || Date.now())}.${extractIaSequence(code)}`;
  const raw = String(prefix || '');
  const trimmed = raw.trim();
  if (!trimmed || /^LMA$/i.test(trimmed) || /^LMA\s+-$/i.test(trimmed)) {
    return `LMA - FUEL - ${iaBody}`;
  }
  if (/^LMA\b/i.test(trimmed)) {
    if (/\s-$/.test(trimmed)) {
      return `${trimmed} ${iaBody}`;
    }
    const lead = raw.trimStart();
    if (/[\s.-]$/.test(lead)) {
      return `${lead}${iaBody}`;
    }
    return `${trimmed} - ${iaBody}`;
  }
  const lead = raw.trimStart();
  return `LMA - ${lead}${iaBody}`;
}

export function buildItemAdjustmentPayload(issue, settings) {
  const hmStr = formatHmRibuan(issue.hm);
  const vars = {
    hm: hmStr,
    unit: issue.unit_code || '',
    code: issue.code || '',
    liter: String(issue.liter),
  };

  const form = {
    transDate: formatWibDate(issue.filled_at),
    adjustmentAccountNo: settings.adjustment_account_no || '6-1050',
    description: renderTemplate(settings.description_template || 'HM {hm} - {unit} - {code}', vars),
    'detailItem[0].itemNo': settings.item_no || 'SOLAR',
    'detailItem[0].itemAdjustmentType': 'ADJUSTMENT_OUT',
    'detailItem[0].quantity': String(issue.liter),
    'detailItem[0].warehouseName': issue.accurate_warehouse || '',
    'detailItem[0].departmentName': issue.accurate_dept || issue.unit_code || '',
    'detailItem[0].detailNotes': renderTemplate(settings.detail_notes_template || 'HM {hm}', vars),
  };

  if (issue.code) {
    form.number = formatIaNumber(settings.ia_number_prefix, issue.code, issue.filled_at);
  }
  if (settings.branch_name) {
    form.branchName = settings.branch_name;
  }
  if (settings.project_no) {
    form['detailItem[0].projectNo'] = settings.project_no;
  }

  return form;
}

export function computeNextRetry(retryCount, errorKind, nowMs = Date.now()) {
  if (errorKind === 'auth') {
    return {
      nextRetryAt: new Date(nowMs + 15 * 60 * 1000).toISOString(),
      incrementRetry: false,
    };
  }
  if (errorKind === 'rate_limit') {
    return {
      nextRetryAt: new Date(nowMs + 60 * 1000).toISOString(),
      incrementRetry: false,
    };
  }
  if (retryCount >= BACKOFF_MINUTES.length) {
    // Sudah 5x gagal otomatis -> perlu klik Kirim Ulang manual dari K3
    return { nextRetryAt: null, incrementRetry: true };
  }
  const mins = BACKOFF_MINUTES[retryCount];
  return {
    nextRetryAt: new Date(nowMs + mins * 60 * 1000).toISOString(),
    incrementRetry: true,
  };
}

export async function findExistingIaByCode(accurate, issue, settings = {}) {
  const transDate = formatWibDate(issue.filled_at);
  const expectedNumber = issue.code
    ? formatIaNumber(settings.ia_number_prefix, issue.code, issue.filled_at)
    : null;
  const res = await accurate.callApi('/item-adjustment/list.do', {
    method: 'GET',
    query: {
      fields: 'id,number,description,transDate',
      'filter.transDate.op': 'EQUAL',
      'filter.transDate.val[0]': transDate,
      'sp.pageSize': '100',
    },
  });

  const rows = Array.isArray(res?.d) ? res.d : [];
  return (
    rows.find(
      (r) =>
        (expectedNumber && r.number === expectedNumber) ||
        (r.number && String(r.number).includes(issue.code)) ||
        (r.description && String(r.description).includes(issue.code))
    ) || null
  );
}

export async function processIaQueue({ supa, accurate, settings, limit = 8, nowFn = () => Date.now() }) {
  if (!settings?.sync_enabled) {
    return { claimed: 0, synced: 0, failed: 0, skipped: true };
  }

  const issues = (await supa.rpc('worker_claim_issues', { p_limit: limit })) || [];
  let synced = 0;
  let failed = 0;

  for (const issue of issues) {
    const form = buildItemAdjustmentPayload(issue, settings);
    try {
      const saved = await accurate.callApi('/item-adjustment/save.do', {
        method: 'POST',
        form,
      });
      const iaId = saved?.r?.id ?? saved?.d?.id ?? null;
      const iaNo = saved?.r?.number ?? saved?.d?.number ?? form.number ?? null;

      await supa.rpc('worker_complete_issue', {
        p_issue_id: issue.id,
        p_ok: true,
        p_accurate_ia_no: iaNo ? String(iaNo) : null,
        p_accurate_ia_id: iaId ? String(iaId) : null,
      });
      synced += 1;
    } catch (err) {
      const kind = err?.kind || 'business';

      // Anti-dobel: jika koneksi putus/timeout, cek dulu di Accurate apakah IA sudah masuk
      if (kind === 'network') {
        try {
          const existing = await findExistingIaByCode(accurate, issue, settings);
          if (existing) {
            await supa.rpc('worker_complete_issue', {
              p_issue_id: issue.id,
              p_ok: true,
              p_accurate_ia_no: existing.number ? String(existing.number) : null,
              p_accurate_ia_id: existing.id ? String(existing.id) : null,
            });
            synced += 1;
            continue;
          }
        } catch {
          // Abaikan error lookup; lanjut jadwalkan retry
        }
      }

      const { nextRetryAt, incrementRetry } = computeNextRetry(issue.retry_count || 0, kind, nowFn());
      await supa.rpc('worker_complete_issue', {
        p_issue_id: issue.id,
        p_ok: false,
        p_error: err.message || 'Gagal kirim ke Accurate',
        p_next_retry_at: nextRetryAt,
        p_increment_retry: incrementRetry,
      });
      failed += 1;
    }
  }

  return { claimed: issues.length, synced, failed, skipped: false };
}
