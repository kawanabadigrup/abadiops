import { useEffect, useState } from 'react';
import { Eye, PlugZap, RefreshCw, Save } from 'lucide-react';
import {
  apiAccurateImportReadOnly,
  apiAccuratePreviewIa,
  apiAccuratePreviewRi,
  apiAccurateRefs,
  apiAccurateTest,
  apiAdminGetSettings,
  apiAdminSyncLogs,
  apiAdminUpdateSettings,
  type ApiSettings,
  type ApiSyncLog,
} from '../api/fmaApi';

interface K8PengaturanAccurateProps {
  apiLive: boolean;
  hasAccurate: boolean;
  onNotify: (message: string) => void;
  onDataImported?: () => Promise<unknown> | void;
}

export function K8PengaturanAccurate({ apiLive, hasAccurate, onNotify, onDataImported }: K8PengaturanAccurateProps) {
  const [settings, setSettings] = useState<ApiSettings>({
    site_code: 'BUPR',
    item_no: 'SOLAR',
    adjustment_account_no: '6-1050',
    branch_name: '',
    project_no: '',
    description_template: 'HM {hm} - {unit} - {code}',
    detail_notes_template: 'HM {hm}',
    ia_number_prefix: 'LMA - FUEL - ',
    hm_tolerance: 1.5,
    sync_enabled: false,
    ri_start_date: '',
  });
  const [logs, setLogs] = useState<ApiSyncLog[]>([]);
  const [previewJson, setPreviewJson] = useState<{ title: string; data: unknown } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadAll = async () => {
    if (!apiLive) return;
    setBusy(true);
    try {
      const [s, l] = await Promise.all([apiAdminGetSettings(), apiAdminSyncLogs()]);
      if (s) setSettings(s);
      setLogs(l);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat pengaturan Accurate.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [apiLive]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const updated = await apiAdminUpdateSettings({
        site_code: settings.site_code,
        item_no: settings.item_no,
        adjustment_account_no: settings.adjustment_account_no,
        branch_name: settings.branch_name || '',
        project_no: settings.project_no || '',
        description_template: settings.description_template,
        detail_notes_template: settings.detail_notes_template,
        ia_number_prefix: settings.ia_number_prefix || '',
        hm_tolerance: Number(settings.hm_tolerance) || 1.5,
        ri_start_date: settings.ri_start_date || undefined,
      });
      if (updated) setSettings(updated);
      onNotify('Pengaturan aplikasi & Accurate disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSync = async () => {
    const next = !settings.sync_enabled;
    const confirmed = window.confirm(
      next
        ? 'Aktifkan sinkronisasi otomatis Accurate Online? Pastikan kredensial & pratinjau IA sudah benar.'
        : 'Matikan sinkronisasi otomatis Accurate Online?'
    );
    if (!confirmed) return;
    setBusy(true);
    try {
      const updated = await apiAdminUpdateSettings({ sync_enabled: next });
      if (updated) setSettings(updated);
      onNotify(`Saklar sinkron Accurate: ${next ? 'AKTIF' : 'NONAKTIF'}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah saklar sinkron.');
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (title: string, fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      const data = await fn();
      setPreviewJson({ title, data });
      onNotify(`${title} selesai.`);
      if (title.includes('Sinkron')) {
        const latestLogs = await apiAdminSyncLogs();
        setLogs(latestLogs);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : `Gagal: ${title}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="desktop-header">
        <div>
          <h1 className="desktop-title">Pengaturan & Accurate Online (K8)</h1>
          <p className="desktop-subtitle">Konfigurasi parameter IA/RI, saklar sinkronisasi, pengujian koneksi, dan log sinkron.</p>
        </div>
        <span className={`desktop-status-pill ${hasAccurate ? 'desktop-pill-ok' : 'desktop-pill-warn'}`} style={{ fontSize: 12, padding: '6px 12px' }}>
          {hasAccurate ? 'Secret Accurate Terpasang' : 'Secret Accurate Belum Diatur'}
        </span>
      </div>

      {/* Form Pengaturan */}
      <form className="card" onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ fontSize: 15, fontWeight: 800 }}>Parameter Sinkronisasi</div>
          <button
            type="button"
            className={`btn btn-sm ${settings.sync_enabled ? 'btn-success' : 'btn-outline'}`}
            disabled={busy || !apiLive}
            onClick={handleToggleSync}
          >
            Saklar Sinkron: {settings.sync_enabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
          <div>
            <label className="desktop-field-label">Kode Site</label>
            <input className="desktop-input" style={{ width: '100%' }} value={settings.site_code} onChange={(e) => setSettings({ ...settings, site_code: e.target.value })} />
          </div>
          <div>
            <label className="desktop-field-label">Kode Barang Solar (item_no)</label>
            <input className="desktop-input" style={{ width: '100%' }} value={settings.item_no} onChange={(e) => setSettings({ ...settings, item_no: e.target.value })} />
          </div>
          <div>
            <label className="desktop-field-label">Akun Penyesuaian</label>
            <input className="desktop-input" style={{ width: '100%' }} value={settings.adjustment_account_no} onChange={(e) => setSettings({ ...settings, adjustment_account_no: e.target.value })} />
          </div>
          <div>
            <label className="desktop-field-label">Cabang Accurate</label>
            <input className="desktop-input" style={{ width: '100%' }} value={settings.branch_name || ''} onChange={(e) => setSettings({ ...settings, branch_name: e.target.value })} />
          </div>
          <div>
            <label className="desktop-field-label">Nomor Project</label>
            <input className="desktop-input" style={{ width: '100%' }} value={settings.project_no || ''} onChange={(e) => setSettings({ ...settings, project_no: e.target.value })} />
          </div>
          <div>
            <label className="desktop-field-label">Toleransi HM (Jam)</label>
            <input type="number" step="0.1" className="desktop-input" style={{ width: '100%' }} value={settings.hm_tolerance ?? 1.5} onChange={(e) => setSettings({ ...settings, hm_tolerance: Number(e.target.value) })} />
          </div>
          <div>
            <label className="desktop-field-label">Mulai Tarik RI</label>
            <input type="date" className="desktop-input" style={{ width: '100%' }} value={String(settings.ri_start_date || '').slice(0, 10)} onChange={(e) => setSettings({ ...settings, ri_start_date: e.target.value })} />
          </div>
          <div>
            <label className="desktop-field-label">Prefix No. IA</label>
            <input
              className="desktop-input"
              style={{ width: '100%' }}
              placeholder="LMA - FUEL - "
              value={settings.ia_number_prefix || ''}
              onChange={(e) => setSettings({ ...settings, ia_number_prefix: e.target.value })}
            />
            <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)', marginTop: 3 }}>
              Selalu diawali &quot;LMA&quot; di depan (mis. LMA - FUEL - IA.2026.12.00001).
            </div>
          </div>
          <div style={{ gridColumn: 'span 2' }}>
            <label className="desktop-field-label">Template Keterangan IA</label>
            <input className="desktop-input" style={{ width: '100%' }} value={settings.description_template} onChange={(e) => setSettings({ ...settings, description_template: e.target.value })} />
          </div>
          <div>
            <label className="desktop-field-label">Template Catatan Detail</label>
            <input className="desktop-input" style={{ width: '100%' }} value={settings.detail_notes_template} onChange={(e) => setSettings({ ...settings, detail_notes_template: e.target.value })} />
          </div>
        </div>
        <div>
          <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !apiLive}>
            <Save size={15} /> Simpan Pengaturan
          </button>
        </div>
      </form>

      {/* Aksi Accurate */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontSize: 15, fontWeight: 800 }}>Pengujian & Pratinjau Accurate Online</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm btn-outline" disabled={busy || !apiLive} onClick={() => runAction('Tes Koneksi Accurate', () => apiAccurateTest())}>
            <PlugZap size={15} /> Tes Koneksi
          </button>
          <button type="button" className="btn btn-sm btn-outline" disabled={busy || !apiLive} onClick={() => runAction('Refresh Referensi Accurate', () => apiAccurateRefs(true))}>
            <RefreshCw size={15} /> Refresh Referensi
          </button>
          <button type="button" className="btn btn-sm btn-outline" disabled={busy || !apiLive} onClick={() => runAction('Pratinjau Payload IA', () => apiAccuratePreviewIa())}>
            <Eye size={15} /> Pratinjau IA
          </button>
          <button type="button" className="btn btn-sm btn-outline" disabled={busy || !apiLive} onClick={() => runAction('Pratinjau Receive Item (RI)', () => apiAccuratePreviewRi())}>
            <Eye size={15} /> Pratinjau RI
          </button>
          <button
            type="button"
            className="btn btn-sm btn-dark"
            disabled={busy || !apiLive}
            onClick={async () => {
              await runAction('Tarik Data Accurate (Read-Only)', () => apiAccurateImportReadOnly());
              if (onDataImported) await onDataImported();
              const latestLogs = await apiAdminSyncLogs().catch(() => []);
              setLogs(latestLogs);
            }}
          >
            <RefreshCw size={15} /> Tarik Data Accurate (Read-Only)
          </button>
        </div>

        {previewJson && (
          <div style={{ background: '#0F172A', color: '#E2E8F0', borderRadius: 12, padding: 14, overflowX: 'auto' }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#93C5FD', marginBottom: 8 }}>{previewJson.title}</div>
            <pre style={{ margin: 0, fontSize: 12, lineHeight: 1.45 }}>
              {JSON.stringify(previewJson.data, null, 2)}
            </pre>
          </div>
        )}
      </div>

      {/* Log Sinkronisasi */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 15, fontWeight: 800 }}>Log Sinkronisasi Terbaru ({logs.length})</div>
          <button type="button" className="btn btn-sm btn-outline" disabled={busy || !apiLive} onClick={loadAll}>
            <RefreshCw size={15} /> Muat Ulang
          </button>
        </div>
        <div className="desktop-table-wrap">
          <table className="desktop-table">
            <thead>
              <tr>
                <th>Waktu</th>
                <th>Job</th>
                <th>Level</th>
                <th>Pesan</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', padding: 20, color: 'var(--fma-steel-muted)' }}>
                    Belum ada catatan log sinkronisasi.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                      {new Date(log.created_at).toLocaleString('id-ID')}
                    </td>
                    <td style={{ fontWeight: 800 }}>{log.job_name}</td>
                    <td>
                      <span
                        className={`desktop-status-pill ${
                          log.level === 'error'
                            ? 'desktop-pill-err'
                            : log.level === 'warn'
                              ? 'desktop-pill-warn'
                              : 'desktop-pill-ok'
                        }`}
                      >
                        {log.level.toUpperCase()}
                      </span>
                    </td>
                    <td>{log.message}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
