import { describe, expect, it } from 'vitest';
import { buildCsv, parseExcelUnitsPaste } from '../csv';

describe('Utilitas Desktop (CSV & Paste Excel)', () => {
  it('membangun CSV dengan UTF-8 BOM dan escape karakter koma, kutip, dan baris baru', () => {
    const csv = buildCsv(
      ['Kode', 'Catatan'],
      [
        ['EX01', 'Normal'],
        ['DT02', 'Ada, koma dan "kutip"\nbaris dua'],
      ]
    );
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toBe('\uFEFFKode,Catatan\r\nEX01,Normal\r\nDT02,"Ada, koma dan ""kutip""\nbaris dua"');
  });

  it('mem-parsing TSV hasil copy-paste Excel, melewati header, dan melaporkan baris tidak valid', () => {
    const raw = [
      'code\tkind\tdisplay_group\taccurate_dept\ttank_capacity\tmin_lph\tmax_lph\tinitial_hm',
      'ex01\tPC200-8\texca\tEX01\t400\t12\t22\t12345',
      'dz01\tD85ESS\tDOZER\t\t380\t15\t28\t5000',
      'BAD1\tTruck\tSALAH\tBAD1\t200\t5\t10\t100',
      '\tKosong\tDT\t\t200\t5\t10\t100',
    ].join('\n');

    const res = parseExcelUnitsPaste(raw);
    expect(res.validRows).toEqual([
      {
        code: 'EX01',
        kind: 'PC200-8',
        display_group: 'EXCA',
        accurate_dept: 'EX01',
        tank_capacity: 400,
        min_lph: 12,
        max_lph: 22,
        initial_hm: 12345,
      },
      {
        code: 'DZ01',
        kind: 'D85ESS',
        display_group: 'DOZER',
        accurate_dept: 'DZ01',
        tank_capacity: 380,
        min_lph: 15,
        max_lph: 28,
        initial_hm: 5000,
      },
    ]);
    expect(res.errors).toHaveLength(2);
    expect(res.errors[0].line).toBe(4);
    expect(res.errors[1].line).toBe(5);
  });
});
