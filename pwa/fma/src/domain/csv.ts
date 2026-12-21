import type { UnitGroup } from '../types/fma';

const VALID_GROUPS: UnitGroup[] = ['EXCA', 'DOZER', 'DT', 'SUPPORT'];

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
}

export function downloadCsv(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface ParsedUnitRow {
  code: string;
  kind: string;
  display_group: UnitGroup;
  accurate_dept: string;
  tank_capacity: number;
  min_lph: number;
  max_lph: number;
  initial_hm: number;
}

export interface ParseUnitsResult {
  validRows: ParsedUnitRow[];
  errors: Array<{ line: number; message: string }>;
}

function parseNumberCell(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!cleaned) return fallback;
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

function splitRow(line: string): string[] {
  if (line.includes('\t')) {
    return line.split('\t').map((cell) => cell.trim());
  }
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseExcelUnitsPaste(rawText: string): ParseUnitsResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const validRows: ParsedUnitRow[] = [];
  const errors: Array<{ line: number; message: string }> = [];

  lines.forEach((line, idx) => {
    const cols = splitRow(line);
    const first = (cols[0] || '').toLowerCase();
    const third = (cols[2] || '').toLowerCase();
    if (idx === 0 && (first === 'code' || first === 'kode' || first === 'kode unit' || third === 'display_group' || third === 'kelompok')) {
      return;
    }

    const code = (cols[0] || '').trim().toUpperCase();
    const kind = (cols[1] || '').trim();
    const groupRaw = (cols[2] || '').trim().toUpperCase();
    const lineNo = idx + 1;

    if (!code) {
      errors.push({ line: lineNo, message: 'Kode unit kosong.' });
      return;
    }
    if (!kind) {
      errors.push({ line: lineNo, message: `Unit ${code}: jenis (kind) kosong.` });
      return;
    }
    if (!VALID_GROUPS.includes(groupRaw as UnitGroup)) {
      errors.push({
        line: lineNo,
        message: `Unit ${code}: kelompok "${groupRaw || '-'}" tidak valid (gunakan EXCA, DOZER, DT, atau SUPPORT).`,
      });
      return;
    }

    validRows.push({
      code,
      kind,
      display_group: groupRaw as UnitGroup,
      accurate_dept: (cols[3] || code).trim(),
      tank_capacity: parseNumberCell(cols[4], 0),
      min_lph: parseNumberCell(cols[5], 0),
      max_lph: parseNumberCell(cols[6], 0),
      initial_hm: Math.floor(parseNumberCell(cols[7], 0)),
    });
  });

  return { validRows, errors };
}
