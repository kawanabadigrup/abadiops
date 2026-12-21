import { useMemo, useState } from 'react';
import { CheckCheck, Download, RefreshCw, XCircle } from 'lucide-react';
import { buildCsv, downloadCsv } from '../domain/csv';
import { formatDesimalId, formatRibuan } from '../domain/kalkulasi';
import type { IssueStatus, OutboxIssue } from '../types/fma';

interface K3TransaksiProps {
  issues: OutboxIssue[];
  onOpenDetail: (issueId: string) => void;
  onOpenReview: (issueId: string) => void;
  onBulkApprove: (issueIds: string[]) => void;
  onRejectIssue: (issueId: string, reason: string) => void;
  onRetryAccurate: (issueId: string) => void;
}

const STATUS_OPTIONS: Array<{ value: 'semua' | IssueStatus; label: string }> = [
  { value: 'semua', label: 'Semua Status' },
  { value: 'belum_terkirim', label: 'Belum Terkirim' },
  { value: 'menunggu', label: 'Menunggu' },
  { value: 'disetujui', label: 'Disetujui' },
  { value: 'masuk_accurate', label: 'Masuk Accurate' },
  { value: 'gagal', label: 'Gagal Accurate' },
  { value: 'ditolak', label: 'Ditolak' },
  { value: 'dibatalkan', label: 'Dibatalkan' },
];

function statusBadgeClass(status: IssueStatus): string {
  if (status === 'masuk_accurate' || status === 'disetujui') return 'desktop-pill-ok';
  if (status === 'menunggu') return 'desktop-pill-wait';
  if (status === 'gagal' || status === 'ditolak') return 'desktop-pill-err';
  return 'desktop-pill-muted';
}

function statusLabel(status: IssueStatus): string {
  switch (status) {
    case 'belum_terkirim': return 'Di HP';
    case 'menunggu': return 'Menunggu';
    case 'disetujui': return 'Disetujui';
    case 'masuk_accurate': return 'Accurate';
    case 'gagal': return 'Gagal';
    case 'ditolak': return 'Ditolak';
    case 'dibatalkan': return 'Batal';
  }
}

export function K3Transaksi({
  issues,
  onOpenDetail,
  onOpenReview,
  onBulkApprove,
  onRejectIssue,
  onRetryAccurate,
}: K3TransaksiProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'semua' | IssueStatus>('semua');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return issues.filter((item) => {
      if (statusFilter !== 'semua' && item.status !== statusFilter) return false;
      const day = item.filledAt.slice(0, 10);
      if (dateFrom && day < dateFrom) return false;
      if (dateTo && day > dateTo) return false;
      if (
        q &&
        !`${item.code || ''} ${item.unitCode} ${item.warehouseCode} ${item.createdByName}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [issues, search, statusFilter, dateFrom, dateTo]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedRows = filtered.filter((i) => selectedSet.has(i.id));
  const bulkApproveIds = selectedRows
    .filter((i) => i.status === 'menunggu' && i.warnings.length === 0)
    .map((i) => i.id);
  const bulkRejectIds = selectedRows.filter((i) => i.status === 'menunggu').map((i) => i.id);
  const bulkRetryIds = selectedRows.filter((i) => i.status === 'gagal').map((i) => i.id);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filtered.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filtered.map((i) => i.id));
    }
  };

  const handleConfirmReject = () => {
    const clean = rejectReason.trim();
    if (!clean) return;
    bulkRejectIds.forEach((id) => onRejectIssue(id, clean));
    setRejectReason('');
    setRejectModalOpen(false);
    setSelectedIds([]);
  };

  const handleExportCsv = () => {
    const csv = buildCsv(
      ['Kode', 'Tanggal', 'Unit', 'Gudang', 'Liter', 'HM', 'HM Naik', 'L/jam', 'Status', 'No IA Accurate', 'Pengisi', 'Peringatan', 'Catatan'],
      filtered.map((i) => [
        i.code || i.id.slice(0, 8),
        i.filledAt,
        i.unitCode,
        i.warehouseCode,
        i.liter,
        i.hm,
        i.hmNaik,
        i.lPerJam !== null ? formatDesimalId(i.lPerJam) : '',
        statusLabel(i.status),
        i.accurateRefNo || '',
        i.createdByName,
        i.warnings.map((w) => w.title).join('; '),
        i.notes || '',
      ])
    );
    downloadCsv(`fma-transaksi-${new Date().toISOString().slice(0, 10)}.csv`, csv);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="desktop-header">
        <div>
          <h1 className="desktop-title">Transaksi Pengisian BBM (K3)</h1>
          <p className="desktop-subtitle">Filter, periksa, setujui massal (tanpa peringatan), tolak, atau kirim ulang ke Accurate.</p>
        </div>
        <button type="button" className="btn btn-sm btn-primary" onClick={handleExportCsv}>
          <Download size={15} /> Ekspor CSV ({filtered.length})
        </button>
      </div>

      {/* Filter Bar */}
      <div className="card" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <label className="desktop-field-label">Pencarian</label>
          <input
            type="text"
            className="desktop-input"
            placeholder="Kode / unit / gudang / pengisi"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ minWidth: 230 }}
          />
        </div>
        <div>
          <label className="desktop-field-label">Status</label>
          <select
            className="desktop-input"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'semua' | IssueStatus)}
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="desktop-field-label">Dari Tanggal</label>
          <input type="date" className="desktop-input" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </div>
        <div>
          <label className="desktop-field-label">Sampai</label>
          <input type="date" className="desktop-input" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </div>
      </div>

      {/* Bulk action bar */}
      {selectedIds.length > 0 && (
        <div
          className="card"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
            background: '#FEF9E7',
            borderColor: 'var(--fma-yellow)',
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 800 }}>{selectedIds.length} baris dipilih</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm btn-success"
              disabled={bulkApproveIds.length === 0}
              onClick={() => {
                onBulkApprove(bulkApproveIds);
                setSelectedIds([]);
              }}
              title="Hanya menyetujui baris Menunggu tanpa peringatan"
            >
              <CheckCheck size={15} /> Setujui Massal ({bulkApproveIds.length})
            </button>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              disabled={bulkRejectIds.length === 0}
              onClick={() => setRejectModalOpen(true)}
            >
              <XCircle size={15} /> Tolak ({bulkRejectIds.length})
            </button>
            <button
              type="button"
              className="btn btn-sm btn-warning"
              disabled={bulkRetryIds.length === 0}
              onClick={() => {
                bulkRetryIds.forEach((id) => onRetryAccurate(id));
                setSelectedIds([]);
              }}
            >
              <RefreshCw size={15} /> Kirim Ulang ({bulkRetryIds.length})
            </button>
          </div>
        </div>
      )}

      {/* Tabel */}
      <div className="desktop-table-wrap">
        <table className="desktop-table">
          <thead>
            <tr>
              <th style={{ width: 38 }}>
                <input
                  type="checkbox"
                  checked={filtered.length > 0 && selectedIds.length === filtered.length}
                  onChange={toggleSelectAll}
                />
              </th>
              <th>Kode</th>
              <th>Waktu</th>
              <th>Unit</th>
              <th>Sumber</th>
              <th>Liter</th>
              <th>HM</th>
              <th>L/jam</th>
              <th>Status</th>
              <th>Peringatan</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={11} style={{ textAlign: 'center', padding: 26, color: 'var(--fma-steel-muted)' }}>
                  Belum ada transaksi yang sesuai filter.
                </td>
              </tr>
            ) : (
              filtered.map((item) => (
                <tr key={item.id}>
                  <td>
                    <input
                      type="checkbox"
                      checked={selectedSet.has(item.id)}
                      onChange={() => toggleSelect(item.id)}
                    />
                  </td>
                  <td className="font-num" style={{ fontWeight: 800 }}>
                    {item.code || item.id.slice(0, 8)}
                    {item.accurateRefNo && (
                      <div style={{ fontSize: 10, color: '#065F46' }}>{item.accurateRefNo}</div>
                    )}
                  </td>
                  <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                    {new Date(item.filledAt).toLocaleString('id-ID', {
                      day: '2-digit',
                      month: '2-digit',
                      year: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                  <td style={{ fontWeight: 800 }}>{item.unitCode}</td>
                  <td>{item.warehouseCode}</td>
                  <td className="font-num" style={{ fontWeight: 800 }}>{formatRibuan(item.liter)} L</td>
                  <td className="font-num">{formatRibuan(item.hm)}</td>
                  <td className="font-num">{item.lPerJam !== null ? formatDesimalId(item.lPerJam) : '-'}</td>
                  <td>
                    <span className={`desktop-status-pill ${statusBadgeClass(item.status)}`}>
                      {statusLabel(item.status)}
                    </span>
                  </td>
                  <td style={{ fontSize: 12 }}>
                    {item.warnings.length > 0 ? (
                      <span className="desktop-status-pill desktop-pill-warn">
                        {item.warnings.length} peringatan
                      </span>
                    ) : (
                      <span style={{ color: 'var(--fma-steel-muted)' }}>-</span>
                    )}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-sm btn-outline" onClick={() => onOpenDetail(item.id)}>
                        Detail
                      </button>
                      {item.status === 'menunggu' && (
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => onOpenReview(item.id)}>
                          Periksa
                        </button>
                      )}
                      {item.status === 'gagal' && (
                        <button type="button" className="btn btn-sm btn-warning" onClick={() => onRetryAccurate(item.id)}>
                          Kirim Ulang
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Alasan Tolak Massal */}
      {rejectModalOpen && (
        <div className="desktop-modal-backdrop" onClick={() => setRejectModalOpen(false)}>
          <div className="desktop-modal desktop-modal-wide" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px' }}>Tolak {bulkRejectIds.length} Transaksi</h3>
            <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--fma-steel-muted)' }}>
              Alasan penolakan wajib diisi untuk audit trail.
            </p>
            <textarea
              className="desktop-input"
              style={{ width: '100%', minHeight: 84, padding: 10 }}
              placeholder="Contoh: Data HM salah input / duplikat..."
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
              <button type="button" className="btn btn-sm btn-outline" onClick={() => setRejectModalOpen(false)}>
                Batal
              </button>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                disabled={!rejectReason.trim()}
                onClick={handleConfirmReject}
              >
                Konfirmasi Tolak
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
