/**
 * Aturan bisnis kalkulasi lapangan LMA (dipakai bersama layar Mobile L2/L3/L10 & Desktop):
 * - HM memakai input digit belakang agar cepat diketik fuelman di lapangan
 *   (contoh: HM terakhir 12.358 + ketik "65" -> 12.365; ketik lebih panjang -> dibaca penuh).
 * - L/jam dan 8 peringatan anomali (HM mundur, lonjakan HM melebihi jam berlalu + toleransi,
 *   liter > kapasitas tangki, konsumsi di luar batas wajar unit, dll.) dihitung dari sini
 *   dan divalidasi ulang di sisi server (db/fma/003_trigger_dan_kalkulasi.sql).
 */
import type { FuelWarning, HeavyUnit } from '../types/fma';
import { DEFAULT_HM_TOLERANCE } from '../data/dummy';

/** Format angka bulat Indonesia dengan titik ribuan (contoh: 12358 -> "12.358"). */
export function formatRibuan(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? '-' : '';
  const digits = Math.abs(rounded).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return sign + digits;
}

/** Format angka desimal (maks 1 angka belakang koma) dengan koma Indonesia untuk L/jam. */
export function formatDesimalId(value: number): string {
  return value.toFixed(1).replace('.', ',');
}

/**
 * Menggabungkan HM terakhir dengan input angka belakang tanpa koma.
 * - Jika input kosong -> null.
 * - Jika panjang digit input > panjang digit lastHm -> dibaca sebagai HM penuh (mis. 9999 + "10002" -> 10002).
 * - Jika lebih pendek/sama -> mengganti digit belakang lastHm (mis. 12358 + "65" -> 12365).
 */
export function gabungHmPrefix(lastHm: number, trailingDigitsRaw: string): number | null {
  const digits = trailingDigitsRaw.replace(/\D/g, '');
  if (!digits) return null;
  const baseStr = String(Math.max(0, Math.round(lastHm)));
  if (digits.length > baseStr.length) {
    return Number(digits);
  }
  const prefix = baseStr.slice(0, baseStr.length - digits.length);
  return Number(prefix + digits);
}

/** Menghitung panjang prefix abu-abu dan sisa digit belakang untuk tampilan input HM. */
export function pecahTampilanHm(lastHm: number, trailingDigitsRaw: string): {
  prefix: string;
  trailing: string;
  fullHm: number | null;
} {
  const digits = trailingDigitsRaw.replace(/\D/g, '');
  const baseStr = String(Math.max(0, Math.round(lastHm)));
  if (!digits) {
    return { prefix: baseStr, trailing: '', fullHm: null };
  }
  if (digits.length > baseStr.length) {
    return { prefix: '', trailing: digits, fullHm: Number(digits) };
  }
  return {
    prefix: baseStr.slice(0, baseStr.length - digits.length),
    trailing: digits,
    fullHm: Number(baseStr.slice(0, baseStr.length - digits.length) + digits),
  };
}

export interface CekHmInput {
  unit: HeavyUnit;
  liter: number;
  hm: number;
  filledAtIso: string;
  sourceName: string;
  sourceStock: number;
  nowMs?: number;
  hmTolerance?: number;
}

export interface CekHmResult {
  hmPrev: number;
  hmNaik: number;
  jamBerlalu: number;
  lPerJam: number | null;
  warnings: FuelWarning[];
  hintColor: 'green' | 'red' | 'orange';
  hintText: string;
}

export function formatDurasiJamMenit(jamFloat: number): string {
  const totalMenit = Math.max(0, Math.round(jamFloat * 60));
  const jam = Math.floor(totalMenit / 60);
  const menit = totalMenit % 60;
  if (jam === 0) return `${menit} menit`;
  if (menit === 0) return `${jam} jam`;
  return `${jam} jam ${menit} menit`;
}

export function hitungCekHm(input: CekHmInput): CekHmResult {
  const {
    unit,
    liter,
    hm,
    filledAtIso,
    sourceName,
    sourceStock,
    nowMs = Date.now(),
    hmTolerance = DEFAULT_HM_TOLERANCE,
  } = input;

  const hmPrev = Math.round(unit.lastHm);
  const hmInt = Math.round(hm);
  const hmNaik = hmInt - hmPrev;

  const filledMs = new Date(filledAtIso).getTime();
  const prevMs = new Date(unit.lastFilledAt).getTime();
  const jamBerlalu = Math.max(0, (filledMs - prevMs) / 3600000);
  const lPerJam = hmNaik > 0 ? liter / hmNaik : null;

  const warnings: FuelWarning[] = [];

  // 1. HM mundur
  if (hmNaik < 0) {
    warnings.push({
      code: 'hm_mundur',
      severity: 'danger',
      title: 'HM mundur',
      message: `HM lebih kecil dari isi terakhir (${formatRibuan(hmPrev)}). Cek angka di unit.`,
    });
  }

  // 2. HM tidak naik
  if (hmNaik === 0) {
    warnings.push({
      code: 'hm_tidak_naik',
      severity: 'warning',
      title: 'HM tidak naik',
      message: `HM sama dengan isi terakhir (${formatRibuan(hmPrev)}). Cek angka di unit.`,
    });
  }

  // 3. HM naik lebih cepat dari waktu
  if (hmNaik > 0 && hmNaik > jamBerlalu * hmTolerance + 0.5) {
    warnings.push({
      code: 'hm_terlalu_cepat',
      severity: 'warning',
      title: 'HM naik lebih cepat dari waktu',
      message: `Sejak isi terakhir baru ${formatDurasiJamMenit(jamBerlalu)}, tapi HM naik ${formatRibuan(hmNaik)} jam. Cek lagi angka HM di unit.`,
    });
  }

  // 4. HM naik terlalu jauh (> 200 jam pada isian pertama setelah HM awal di master)
  if (unit.isFirstAfterMaster && hmNaik > 200) {
    warnings.push({
      code: 'hm_terlalu_jauh',
      severity: 'warning',
      title: 'HM naik terlalu jauh',
      message: `HM naik ${formatRibuan(hmNaik)} jam dari angka terakhir. Cek lagi angka HM di unit.`,
    });
  }

  // 5. Pemakaian di luar batas L/jam
  if (lPerJam !== null && (lPerJam < unit.minLph || lPerJam > unit.maxLph)) {
    warnings.push({
      code: 'lph_diluar_batas',
      severity: 'warning',
      title: 'Pemakaian di luar batas',
      message: `${formatDesimalId(lPerJam)} L per jam, batas wajar ${unit.kind.toLowerCase()} ${unit.minLph}–${unit.maxLph} L per jam.`,
    });
  }

  // 6. Melebihi kapasitas tangki
  if (liter > unit.tankCapacity) {
    warnings.push({
      code: 'melebihi_tangki',
      severity: 'warning',
      title: 'Melebihi kapasitas tangki',
      message: `${formatRibuan(liter)} L, kapasitas tangki ${unit.kind.toLowerCase()} ${formatRibuan(unit.tankCapacity)} L.`,
    });
  }

  // 7. Melebihi stok sumber
  if (liter > sourceStock) {
    warnings.push({
      code: 'melebihi_stok',
      severity: 'warning',
      title: 'Melebihi stok',
      message: `Stok ${sourceName} tinggal ${formatRibuan(sourceStock)} L.`,
    });
  }

  // 8. Waktu isi di masa depan (> 10 menit setelah jam server)
  if (filledMs - nowMs > 10 * 60 * 1000) {
    warnings.push({
      code: 'waktu_masa_depan',
      severity: 'warning',
      title: 'Waktu isi di masa depan',
      message: 'Cek tanggal dan jam pengisian.',
    });
  }

  let hintColor: CekHmResult['hintColor'] = 'green';
  let hintText = `Naik ${formatRibuan(hmNaik)} jam — wajar`;
  if (hmNaik < 0) {
    hintColor = 'red';
    hintText = `Lebih kecil dari HM terakhir (${formatRibuan(hmPrev)})`;
  } else if (warnings.length > 0) {
    hintColor = 'orange';
    hintText = warnings[0].message;
  }

  return {
    hmPrev,
    hmNaik,
    jamBerlalu,
    lPerJam,
    warnings,
    hintColor,
    hintText,
  };
}
