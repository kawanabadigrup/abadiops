import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ClipboardPaste, Plus, RefreshCw, XCircle } from 'lucide-react';
import {
  apiAccurateRefs,
  apiAdminCreateUnit,
  apiAdminListUnits,
  apiAdminListUnitsRaw,
  apiAdminUpdateUnit,
  type ApiAccurateRef,
  type ApiAdminUnitRaw,
} from '../api/fmaApi';
import { parseExcelUnitsPaste, type ParsedUnitRow } from '../domain/csv';
import { formatRibuan } from '../domain/kalkulasi';
import type { HeavyUnit, UnitGroup } from '../types/fma';

interface K5MasterUnitProps {
  apiLive: boolean;
  onUnitsChanged: (next: HeavyUnit[]) => void;
  onNotify: (message: string) => void;
}

const GROUPS: UnitGroup[] = ['EXCA', 'DOZER', 'DT', 'SUPPORT'];

export function K5MasterUnit({ apiLive, onUnitsChanged, onNotify }: K5MasterUnitProps) {
  const [rows, setRows] = useState<ApiAdminUnitRaw[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  // Tambah / Edit
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [kind, setKind] = useState('');
  const [group, setGroup] = useState<UnitGroup>('EXCA');
  const [dept, setDept] = useState('');
  const [tankCap, setTankCap] = useState('300');
  const [minLph, setMinLph] = useState('10');
  const [maxLph, setMaxLph] = useState('25');
  const [initialHm, setInitialHm] = useState('0');

  // Paste Excel
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pastePreview, setPastePreview] = useState<{
    validRows: ParsedUnitRow[];
    errors: Array<{ line: number; message: string }>;
  } | null>(null);

  // Cek departemen Accurate
  const [accDepts, setAccDepts] = useState<ApiAccurateRef[] | null>(null);

  const loadUnits = async () => {
    if (!apiLive) return;
    setLoading(true);
    try {
      const raw = await apiAdminListUnitsRaw();
      setRows(raw);
      const mapped = await apiAdminListUnits();
      onUnitsChanged(mapped.filter((_, idx) => raw[idx]?.is_active !== false));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat master unit.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadUnits();
  }, [apiLive]);

  const accDeptNames = useMemo(() => {
    if (!accDepts) return null;
    return new Set(accDepts.map((d) => String(d.ref_name || '').trim().toLowerCase()));
  }, [accDepts]);

  const resetForm = () => {
    setEditingId(null);
    setCode('');
    setKind('');
    setGroup('EXCA');
    setDept('');
    setTankCap('300');
    setMinLph('10');
    setMaxLph('25');
    setInitialHm('0');
  };

  const startEdit = (row: ApiAdminUnitRaw) => {
    setEditingId(row.id);
    setCode(row.code);
    setKind(row.kind || '');
    setGroup(
      row.display_group === 'EXCA' || row.display_group === 'DOZER' || row.display_group === 'DT'
        ? row.display_group
        : 'SUPPORT'
    );
    setDept(row.accurate_dept || row.code);
    setTankCap(String(row.tank_capacity ?? 0));
    setMinLph(String(row.min_lph ?? 0));
    setMaxLph(String(row.max_lph ?? 0));
    setInitialHm(String(row.initial_hm ?? 0));
  };

  const handleSaveUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !kind.trim()) return;
    setBusy(true);
    try {
      const payload = {
        code: code.trim().toUpperCase(),
        kind: kind.trim(),
        display_group: group,
        accurate_dept: (dept || code).trim(),
        tank_capacity: Number(tankCap) || 0,
        min_lph: Number(minLph) || 0,
        max_lph: Number(maxLph) || 0,
        initial_hm: Math.floor(Number(initialHm) || 0),
      };
      if (editingId) {
        await apiAdminUpdateUnit(editingId, payload);
        onNotify(`Unit ${payload.code} diperbarui.`);
      } else {
        await apiAdminCreateUnit(payload);
        onNotify(`Unit ${payload.code} ditambahkan.`);
      }
      resetForm();
      await loadUnits();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan unit.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (row: ApiAdminUnitRaw) => {
    setBusy(true);
    try {
      await apiAdminUpdateUnit(row.id, { is_active: !(row.is_active !== false) });
      onNotify(`Status unit ${row.code} diubah.`);
      await loadUnits();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah status unit.');
    } finally {
      setBusy(false);
    }
  };

  const handleCheckAccurateDepts = async () => {
    setBusy(true);
    try {
      const res = await apiAccurateRefs(false);
      setAccDepts(res.departments || []);
      onNotify(`Ditemukan ${(res.departments || []).length} departemen di cache Accurate.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membaca referensi Accurate.');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePaste = async () => {
    if (!pastePreview || pastePreview.validRows.length === 0) return;
    setBusy(true);
    let okCount = 0;
    let failCount = 0;
    for (const row of pastePreview.validRows) {
      try {
        await apiAdminCreateUnit(row);
        okCount += 1;
      } catch {
        failCount += 1;
      }
    }
    setBusy(false);
    onNotify(`Import Excel selesai: ${okCount} berhasil${failCount > 0 ? `, ${failCount} gagal` : ''}.`);
    setPasteOpen(false);
    setPasteText('');
    setPastePreview(null);
    await loadUnits();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="desktop-header">
        <div>
          <h1 className="desktop-title">Master Unit (K5)</h1>
          <p className="desktop-subtitle">Kelola unit alat berat, tempel massal dari Excel, dan cek kecocokan departemen Accurate.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm btn-outline" onClick={handleCheckAccurateDepts} disabled={busy || !apiLive}>
            <CheckCircle2 size={15} /> Cek Dept Accurate
          </button>
          <button type="button" className="btn btn-sm btn-outline" onClick={() => setPasteOpen(true)} disabled={!apiLive}>
            <ClipboardPaste size={15} /> Tempel dari Excel
          </button>
          <button type="button" className="btn btn-sm btn-outline" onClick={loadUnits} disabled={loading || !apiLive}>
            <RefreshCw size={15} /> Muat Ulang
          </button>
        </div>
      </div>

      {/* Form Tambah / Edit */}
      <form className="card" onSubmit={handleSaveUnit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 15, fontWeight: 800 }}>
            {editingId ? `Edit Unit ${code}` : 'Tambah Unit Baru'}
          </div>
          {editingId && (
            <button type="button" className="btn btn-sm btn-outline" onClick={resetForm}>
              Batal Edit
            </button>
          )}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
          <div>
            <label className="desktop-field-label">Kode Unit</label>
            <input className="desktop-input" style={{ width: '100%' }} placeholder="EX01" value={code} onChange={(e) => setCode(e.target.value)} required />
          </div>
          <div>
            <label className="desktop-field-label">Jenis / Model</label>
            <input className="desktop-input" style={{ width: '100%' }} placeholder="PC200-8" value={kind} onChange={(e) => setKind(e.target.value)} required />
          </div>
          <div>
            <label className="desktop-field-label">Kelompok</label>
            <select className="desktop-input" style={{ width: '100%' }} value={group} onChange={(e) => setGroup(e.target.value as UnitGroup)}>
              {GROUPS.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="desktop-field-label">Dept. Accurate</label>
            <input className="desktop-input" style={{ width: '100%' }} placeholder="EX01" value={dept} onChange={(e) => setDept(e.target.value)} />
          </div>
          <div>
            <label className="desktop-field-label">Tangki (L)</label>
            <input type="number" className="desktop-input" style={{ width: '100%' }} value={tankCap} onChange={(e) => setTankCap(e.target.value)} />
          </div>
          <div>
            <label className="desktop-field-label">Min L/jam</label>
            <input type="number" className="desktop-input" style={{ width: '100%' }} value={minLph} onChange={(e) => setMinLph(e.target.value)} />
          </div>
          <div>
            <label className="desktop-field-label">Max L/jam</label>
            <input type="number" className="desktop-input" style={{ width: '100%' }} value={maxLph} onChange={(e) => setMaxLph(e.target.value)} />
          </div>
          <div>
            <label className="desktop-field-label">HM Awal</label>
            <input type="number" className="desktop-input" style={{ width: '100%' }} value={initialHm} onChange={(e) => setInitialHm(e.target.value)} />
          </div>
        </div>
        <div>
          <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !apiLive}>
            <Plus size={15} /> {editingId ? 'Simpan Perubahan Unit' : 'Tambah Unit'}
          </button>
        </div>
      </form>

      {/* Tabel Unit */}
      <div className="desktop-table-wrap">
        <table className="desktop-table">
          <thead>
            <tr>
              <th>Kode</th>
              <th>Jenis</th>
              <th>Kelompok</th>
              <th>Dept. Accurate</th>
              <th>Tangki</th>
              <th>Batas L/jam</th>
              <th>HM Awal</th>
              <th>Status</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', padding: 24, color: 'var(--fma-steel-muted)' }}>
                  Belum ada data unit. Tambah manual atau tempel dari Excel.
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const deptName = (row.accurate_dept || row.code).trim();
                const deptMatched = accDeptNames ? accDeptNames.has(deptName.toLowerCase()) : null;
                return (
                  <tr key={row.id}>
                    <td style={{ fontWeight: 800 }}>{row.code}</td>
                    <td>{row.kind}</td>
                    <td><span className="desktop-status-pill desktop-pill-muted">{row.display_group}</span></td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span>{deptName}</span>
                        {deptMatched === true && <CheckCircle2 size={14} color="#059669" />}
                        {deptMatched === false && <XCircle size={14} color="#DC2626" />}
                      </div>
                    </td>
                    <td className="font-num">{formatRibuan(Number(row.tank_capacity ?? 0))} L</td>
                    <td className="font-num">{row.min_lph ?? 0}–{row.max_lph ?? 0}</td>
                    <td className="font-num">{formatRibuan(Number(row.initial_hm ?? 0))}</td>
                    <td>
                      <span className={`desktop-status-pill ${row.is_active !== false ? 'desktop-pill-ok' : 'desktop-pill-muted'}`}>
                        {row.is_active !== false ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" className="btn btn-sm btn-outline" onClick={() => startEdit(row)}>
                          Edit
                        </button>
                        <button type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => handleToggleActive(row)}>
                          {row.is_active !== false ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Paste Excel */}
      {pasteOpen && (
        <div className="desktop-modal-backdrop" onClick={() => setPasteOpen(false)}>
          <div className="desktop-modal desktop-modal-wide" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 6px' }}>Tempel Data Unit dari Excel</h3>
            <p style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--fma-steel-muted)' }}>
              Urutan kolom (TSV / CSV): <code>code, kind, display_group, accurate_dept, tank_capacity, min_lph, max_lph, initial_hm</code>.
              Baris header otomatis dilewati.
            </p>
            <textarea
              className="desktop-input"
              style={{ width: '100%', minHeight: 140, padding: 10, fontFamily: 'monospace', fontSize: 12 }}
              placeholder={'EX01\tPC200-8\tEXCA\tEX01\t400\t12\t22\t12500\nDZ01\tD85ESS\tDOZER\tDZ01\t380\t15\t28\t5000'}
              value={pasteText}
              onChange={(e) => {
                setPasteText(e.target.value);
                setPastePreview(e.target.value.trim() ? parseExcelUnitsPaste(e.target.value) : null);
              }}
            />

            {pastePreview && (
              <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 800 }}>
                  Pratinjau: {pastePreview.validRows.length} valid, {pastePreview.errors.length} error
                </div>
                {pastePreview.errors.length > 0 && (
                  <div style={{ fontSize: 12, color: '#991B1B', background: '#FEE2E2', padding: 10, borderRadius: 10 }}>
                    {pastePreview.errors.map((err) => (
                      <div key={err.line}>Baris {err.line}: {err.message}</div>
                    ))}
                  </div>
                )}
                {pastePreview.validRows.length > 0 && (
                  <div className="desktop-table-wrap" style={{ maxHeight: 200 }}>
                    <table className="desktop-table">
                      <thead>
                        <tr>
                          <th>Kode</th>
                          <th>Jenis</th>
                          <th>Grup</th>
                          <th>Dept</th>
                          <th>Tangki</th>
                          <th>L/jam</th>
                          <th>HM Awal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pastePreview.validRows.map((r, i) => (
                          <tr key={`${r.code}-${i}`}>
                            <td style={{ fontWeight: 800 }}>{r.code}</td>
                            <td>{r.kind}</td>
                            <td>{r.display_group}</td>
                            <td>{r.accurate_dept}</td>
                            <td className="font-num">{r.tank_capacity}</td>
                            <td className="font-num">{r.min_lph}–{r.max_lph}</td>
                            <td className="font-num">{r.initial_hm}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
              <button type="button" className="btn btn-sm btn-outline" onClick={() => setPasteOpen(false)}>
                Tutup
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={busy || !pastePreview || pastePreview.validRows.length === 0}
                onClick={handleSavePaste}
              >
                Simpan {pastePreview?.validRows.length ?? 0} Unit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
