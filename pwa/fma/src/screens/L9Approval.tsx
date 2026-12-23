import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardEdit, Lock } from 'lucide-react';
import { canBulkApprove } from '../domain/approval';
import { formatDesimalId, formatRibuan } from '../domain/kalkulasi';
import type { OutboxIssue } from '../types/fma';

interface L9ApprovalProps {
  issues: OutboxIssue[];
  onSingleApprove: (issueId: string) => void;
  onBulkApprove: (issueIds: string[]) => void;
  onOpenReview: (issueId: string) => void;
}

type ApprovalFilter = 'semua' | 'bersih' | 'peringatan';

export function L9Approval({
  issues,
  onSingleApprove,
  onBulkApprove,
  onOpenReview,
}: L9ApprovalProps) {
  const [filter, setFilter] = useState<ApprovalFilter>('semua');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<string>('');

  const waitingIssues = useMemo(
    () =>
      issues
        .filter((i) => i.status === 'menunggu')
        .sort((a, b) => Date.parse(b.filledAt) - Date.parse(a.filledAt)),
    [issues]
  );

  const cleanIssues = useMemo(() => waitingIssues.filter(canBulkApprove), [waitingIssues]);
  const warningIssues = useMemo(
    () => waitingIssues.filter((i) => !canBulkApprove(i)),
    [waitingIssues]
  );

  // Bersihkan pilihan yang sudah tidak memenuhi syarat canBulkApprove
  useEffect(() => {
    const allowedSet = new Set(cleanIssues.map((i) => i.id));
    setSelectedIds((prev) => prev.filter((id) => allowedSet.has(id)));
  }, [cleanIssues]);

  const visibleIssues = useMemo(() => {
    if (filter === 'bersih') return cleanIssues;
    if (filter === 'peringatan') return warningIssues;
    return waitingIssues;
  }, [filter, waitingIssues, cleanIssues, warningIssues]);

  const allCleanSelected =
    cleanIssues.length > 0 && cleanIssues.every((item) => selectedIds.includes(item.id));

  const toggleItem = (issue: OutboxIssue) => {
    if (!canBulkApprove(itemGuard(issue))) return;
    setSelectedIds((prev) =>
      prev.includes(issue.id) ? prev.filter((id) => id !== issue.id) : [...prev, issue.id]
    );
  };

  function itemGuard(issue: OutboxIssue): OutboxIssue {
    return issue;
  }

  const handleToggleSelectAllClean = () => {
    if (allCleanSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(cleanIssues.map((i) => i.id));
    }
  };

  const handleBulkAction = () => {
    if (selectedIds.length === 0) return;
    const count = selectedIds.length;
    onBulkApprove(selectedIds);
    setSelectedIds([]);
    setFeedback(`${count} pengisian tanpa peringatan berhasil disetujui.`);
  };

  const handleSingleAction = (issue: OutboxIssue) => {
    onSingleApprove(issue.id);
    setFeedback(`${issue.unitCode} (${formatRibuan(issue.liter)} L) disetujui.`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '14px 12px 24px', flex: 1 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 18, fontWeight: 800 }}>Daftar Menunggu (L9)</div>
        <span className="status-badge status-menunggu">{waitingIssues.length} menunggu</span>
      </div>

      {feedback && (
        <div
          className="status-badge status-disetujui"
          style={{ borderRadius: 10, padding: '10px 12px', justifyContent: 'space-between', width: '100%' }}
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback('')}
            style={{ border: 'none', background: 'transparent', color: '#065F46', fontWeight: 800, cursor: 'pointer' }}
          >
            Tutup
          </button>
        </div>
      )}

      {/* Filter cepat */}
      <div className="filter-strip">
        <button
          type="button"
          className={`filter-pill ${filter === 'semua' ? 'active' : ''}`}
          onClick={() => setFilter('semua')}
        >
          Semua ({waitingIssues.length})
        </button>
        <button
          type="button"
          className={`filter-pill ${filter === 'bersih' ? 'active' : ''}`}
          onClick={() => setFilter('bersih')}
        >
          Tanpa peringatan ({cleanIssues.length})
        </button>
        <button
          type="button"
          className={`filter-pill ${filter === 'peringatan' ? 'active' : ''}`}
          onClick={() => setFilter('peringatan')}
        >
          Ada peringatan ({warningIssues.length})
        </button>
      </div>

      {/* Panel Setujui Massal */}
      {waitingIssues.length > 0 && (
        <section
          className="card"
          style={{ background: '#F8FAFC', display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <div style={{ fontSize: 12, color: 'var(--fma-steel-muted)', fontWeight: 700 }}>
            Setujui massal hanya berlaku untuk isian tanpa peringatan anomali. Isian berperingatan wajib diperiksa satu per satu.
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button
              type="button"
              disabled={cleanIssues.length === 0}
              onClick={handleToggleSelectAllClean}
              className="btn btn-outline btn-sm"
            >
              {allCleanSelected ? 'Batal pilih' : `Pilih bersih (${cleanIssues.length})`}
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={handleBulkAction}
              className="btn btn-success btn-sm"
            >
              <CheckCircle2 size={16} />
              Setujui ({selectedIds.length})
            </button>
          </div>
        </section>
      )}

      {/* Daftar Kartu */}
      {visibleIssues.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 28, color: 'var(--fma-steel-muted)' }}>
          {waitingIssues.length === 0
            ? 'Semua pengisian sudah diperiksa. Antrean approval kosong.'
            : 'Tidak ada antrean pada filter ini.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {visibleIssues.map((item) => {
            const bulkAllowed = canBulkApprove(item);
            const checked = bulkAllowed && selectedIds.includes(item.id);
            const timeStr = new Date(item.filledAt).toLocaleString('id-ID', {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <div
                key={item.id}
                className="card"
                style={{
                  borderColor: item.warnings.length > 0 ? '#FB923C' : checked ? 'var(--fma-steel)' : 'var(--fma-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {bulkAllowed ? (
                      <label className="checkbox-hit" style={{ background: checked ? 'var(--fma-yellow-soft)' : '#F8FAFC' }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleItem(item)}
                          aria-label={`Pilih ${item.unitCode} untuk setujui massal`}
                          style={{ width: 20, height: 20, accentColor: '#1E2A30', cursor: 'pointer' }}
                        />
                      </label>
                    ) : (
                      <div
                        className="checkbox-hit"
                        title="Isian berperingatan tidak dapat dicentang massal"
                        style={{ background: '#FFEDD5', color: '#9A3412', cursor: 'not-allowed' }}
                      >
                        <Lock size={16} />
                      </div>
                    )}

                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="font-plate" style={{ fontSize: 16, background: 'var(--fma-yellow)', color: '#FFFFFF', padding: '2px 8px', borderRadius: 6 }}>
                          {item.unitCode}
                        </span>
                        <span className="font-num" style={{ fontSize: 20, fontWeight: 800 }}>
                          {formatRibuan(item.liter)} L
                        </span>
                        <span className="font-num" style={{ fontSize: 14, fontWeight: 700, color: 'var(--fma-steel-muted)' }}>
                          HM {formatRibuan(item.hm)}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--fma-steel-muted)', marginTop: 2 }}>
                        {timeStr} · <strong>{item.createdByName}</strong> · {item.warehouseCode} ·{' '}
                        {item.lPerJam !== null ? `${formatDesimalId(item.lPerJam)} L/jam` : 'HM tidak naik'}
                      </div>
                    </div>
                  </div>
                </div>

                {item.warnings.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {item.warnings.map((w) => (
                      <div
                        key={w.code}
                        className={`status-badge ${w.severity === 'danger' ? 'status-ditolak' : 'status-peringatan'}`}
                        style={{ borderRadius: 8, padding: '6px 10px', alignItems: 'flex-start', fontSize: 12 }}
                      >
                        <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                        <div>
                          <strong>{w.title}:</strong> {w.message}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="status-badge status-disetujui" style={{ width: 'fit-content', fontSize: 12 }}>
                    <CheckCircle2 size={13} />
                    Tanpa peringatan (boleh setujui massal)
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${bulkAllowed ? 'btn-outline' : 'btn-warning'}`}
                    onClick={() => onOpenReview(item.id)}
                    style={{ flex: bulkAllowed ? undefined : 1 }}
                  >
                    <ClipboardEdit size={15} />
                    {bulkAllowed ? 'Periksa' : 'Periksa & Koreksi'}
                  </button>
                  {bulkAllowed && (
                    <button
                      type="button"
                      className="btn btn-success btn-sm"
                      onClick={() => handleSingleAction(item)}
                    >
                      <CheckCircle2 size={15} />
                      Setujui
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
