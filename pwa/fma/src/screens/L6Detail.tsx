import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardEdit,
  FileCheck2,
  Lock,
  RefreshCw,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { ROLE_LABELS } from '../data/dummy';
import {
  STATUS_LABELS,
  canCancelIssue,
  canReviewIssue,
  isIssueLocked,
  isSupervisorFuelRole,
} from '../domain/approval';
import { formatDesimalId, formatRibuan } from '../domain/kalkulasi';
import type { IssueEventAction, OutboxIssue, UserProfile } from '../types/fma';

interface L6DetailProps {
  issue: OutboxIssue;
  user: UserProfile;
  isOnline: boolean;
  onBack: () => void;
  onSyncNow: () => void;
  onOpenReview: (issueId: string) => void;
  onCancelIssue: (issueId: string, reason: string) => void;
  onRetryAccurate: (issueId: string) => void;
  onRefill: (issue: OutboxIssue) => void;
}

const EVENT_LABELS: Record<IssueEventAction, string> = {
  dibuat: 'Dicatat di HP',
  dikirim: 'Terkirim ke server',
  dikoreksi: 'Dikoreksi pengawas',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
  dibatalkan: 'Dibatalkan',
  masuk_accurate: 'Masuk Accurate Online',
  gagal_accurate: 'Gagal kirim Accurate',
  kirim_ulang: 'Kirim ulang Accurate',
};

export function L6Detail({
  issue,
  user,
  isOnline,
  onBack,
  onSyncNow,
  onOpenReview,
  onCancelIssue,
  onRetryAccurate,
  onRefill,
}: L6DetailProps) {
  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');

  const locked = isIssueLocked(issue);
  const allowReview = canReviewIssue(issue, user.role);
  const allowCancel = canCancelIssue(issue, user);
  const allowRetryAccurate =
    isSupervisorFuelRole(user.role) && (issue.status === 'gagal' || issue.status === 'disetujui');
  const hasCorrection = issue.originalLiter !== undefined || issue.originalHm !== undefined;

  const handleConfirmCancel = () => {
    const trimmed = cancelReason.trim();
    if (trimmed.length < 3) {
      setCancelError('Alasan pembatalan wajib diisi minimal 3 karakter.');
      return;
    }
    setCancelError('');
    onCancelIssue(issue.id, trimmed);
    setShowCancelForm(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '12px 12px 28px', flex: 1 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            onClick={onBack}
            className="btn btn-outline touch-target"
            style={{ minHeight: 44, minWidth: 44, padding: '0 10px' }}
            aria-label="Kembali"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <div style={{ fontSize: 17, fontWeight: 800 }}>Detail Pengisian (L6)</div>
            <div className="font-num" style={{ fontSize: 13, color: 'var(--fma-steel-muted)', fontWeight: 700 }}>
              {issue.code ?? issue.id.slice(0, 8).toUpperCase()}
            </div>
          </div>
        </div>
        <span className={`status-badge status-${issue.status}`}>{STATUS_LABELS[issue.status]}</span>
      </div>

      {/* Penguncian Accurate (FR-25) */}
      {locked && (
        <div
          className="card"
          style={{
            background: '#ECFDF5',
            borderColor: '#10B981',
            display: 'flex',
            alignItems: 'flex-start',
            gap: 10,
          }}
        >
          <Lock size={18} color="#065F46" style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ fontSize: 13, color: '#065F46', fontWeight: 700 }}>
            Data sudah masuk Accurate Online dan terkunci permanen dari aksi koreksi, tolak, atau pembatalan.
          </div>
        </div>
      )}

      {/* Ringkasan Transaksi */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span
            className="font-plate"
            style={{ fontSize: 22, background: 'var(--fma-yellow)', color: '#FFFFFF', padding: '3px 12px', borderRadius: 10 }}
          >
            {issue.unitCode}
          </span>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--fma-steel-muted)' }}>
            {issue.unitKind} · Sumber {issue.warehouseCode}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div style={{ background: '#F8FAFC', borderRadius: 10, padding: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--fma-steel-muted)' }}>SOLAR</div>
            <div className="font-num" style={{ fontSize: 28, fontWeight: 800 }}>
              {formatRibuan(issue.liter)} L
            </div>
          </div>
          <div style={{ background: '#F8FAFC', borderRadius: 10, padding: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--fma-steel-muted)' }}>HOUR METER</div>
            <div className="font-num" style={{ fontSize: 28, fontWeight: 800 }}>
              {formatRibuan(issue.hm)}
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          <div>
            <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>HM Sebelum</div>
            <div className="font-num" style={{ fontSize: 18, fontWeight: 700 }}>
              {formatRibuan(issue.hmPrev)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>HM Naik</div>
            <div className="font-num" style={{ fontSize: 18, fontWeight: 700 }}>
              {issue.hmNaik >= 0 ? `+${formatRibuan(issue.hmNaik)}` : formatRibuan(issue.hmNaik)} jam
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>L/jam</div>
            <div className="font-num" style={{ fontSize: 18, fontWeight: 700 }}>
              {issue.lPerJam !== null ? formatDesimalId(issue.lPerJam) : '—'}
            </div>
          </div>
        </div>

        <div style={{ fontSize: 13, color: 'var(--fma-steel-muted)', borderTop: '1px solid var(--fma-border)', paddingTop: 8 }}>
          <div>
            Waktu isi:{' '}
            <strong>
              {new Date(issue.filledAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
            </strong>
          </div>
          <div>
            Pengisi: <strong>{issue.createdByName}</strong> ({ROLE_LABELS[issue.createdByRole]})
          </div>
          {issue.notes && <div>Catatan: {issue.notes}</div>}
          {issue.reviewedByName && (
            <div>
              Diperiksa oleh: <strong>{issue.reviewedByName}</strong>
            </div>
          )}
        </div>
      </section>

      {/* Peringatan Anomali */}
      {issue.warnings.length > 0 && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 800 }}>Peringatan Anomali</div>
          {issue.warnings.map((w) => (
            <div
              key={w.code}
              className={`status-badge ${w.severity === 'danger' ? 'status-ditolak' : 'status-peringatan'}`}
              style={{ borderRadius: 10, padding: '8px 10px', alignItems: 'flex-start', fontSize: 13 }}
            >
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <div style={{ fontWeight: 800 }}>{w.title}</div>
                <div style={{ fontWeight: 600 }}>{w.message}</div>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Jejak Koreksi */}
      {hasCorrection && (
        <section className="card" style={{ borderColor: '#F59E0B', background: '#FFFBEB', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#92400E', display: 'flex', alignItems: 'center', gap: 6 }}>
            <ClipboardEdit size={15} />
            Jejak Koreksi Pengawas
          </div>
          <div style={{ fontSize: 13, color: '#78350F' }}>
            Nilai asli:{' '}
            <strong>
              {formatRibuan(issue.originalLiter ?? issue.liter)} L · HM {formatRibuan(issue.originalHm ?? issue.hm)} ·{' '}
              {issue.originalWarehouseCode ?? issue.warehouseCode}
            </strong>
          </div>
          <div style={{ fontSize: 13, color: '#78350F' }}>
            Dikoreksi menjadi:{' '}
            <strong>
              {formatRibuan(issue.liter)} L · HM {formatRibuan(issue.hm)} · {issue.warehouseCode}
            </strong>
          </div>
          {issue.correctionReason && (
            <div style={{ fontSize: 13, color: '#92400E' }}>
              Alasan: <strong>{issue.correctionReason}</strong>
            </div>
          )}
          {issue.correctedByName && (
            <div style={{ fontSize: 12, color: '#92400E' }}>
              Oleh {issue.correctedByName}
              {issue.correctedAt
                ? ` · ${new Date(issue.correctedAt).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}`
                : ''}
            </div>
          )}
        </section>
      )}

      {/* Alasan Penolakan / Pembatalan */}
      {(issue.rejectReason || issue.cancelReason) && (
        <section className="card" style={{ borderColor: '#EF4444', background: '#FEF2F2', fontSize: 13 }}>
          <div style={{ fontWeight: 800, color: '#991B1B', marginBottom: 4 }}>
            {issue.status === 'ditolak' ? 'Alasan Penolakan' : 'Alasan Pembatalan'}
          </div>
          <div style={{ color: '#7F1D1D', fontWeight: 600 }}>{issue.rejectReason || issue.cancelReason}</div>
        </section>
      )}

      {/* Bukti IA Accurate */}
      {issue.status === 'masuk_accurate' && (
        <section className="card" style={{ borderColor: '#10B981', background: '#ECFDF5', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#065F46', display: 'flex', alignItems: 'center', gap: 6 }}>
            <FileCheck2 size={16} />
            Bukti Item Adjustment (Accurate Online)
          </div>
          <div className="font-num" style={{ fontSize: 18, fontWeight: 800, color: '#065F46' }}>
            {issue.accurateRefNo ?? 'IA.TERCATAT'}
          </div>
          {issue.accurateNotes && (
            <div style={{ fontSize: 12, color: '#047857' }}>Keterangan IA: {issue.accurateNotes}</div>
          )}
          {issue.accurateSyncedAt && (
            <div style={{ fontSize: 12, color: '#047857' }}>
              Sinkron: {new Date(issue.accurateSyncedAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
            </div>
          )}
        </section>
      )}

      {/* Gagal Kirim Accurate */}
      {(issue.status === 'gagal' || (issue.status === 'disetujui' && allowRetryAccurate)) && (
        <section
          className="card"
          style={{
            borderColor: issue.status === 'gagal' ? '#EF4444' : 'var(--fma-border)',
            background: issue.status === 'gagal' ? '#FEF2F2' : '#FFFFFF',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {issue.status === 'gagal' && (
            <>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#991B1B' }}>Gagal Sinkron ke Accurate</div>
              <div style={{ fontSize: 13, color: '#7F1D1D' }}>{issue.syncError || 'Terjadi kesalahan sinkronisasi.'}</div>
            </>
          )}
          {allowRetryAccurate && (
            <button
              type="button"
              disabled={!isOnline}
              onClick={() => onRetryAccurate(issue.id)}
              className="btn btn-dark"
            >
              <RefreshCw size={16} />
              {issue.status === 'gagal'
                ? 'Simulasi Kirim Ulang ke Accurate'
                : 'Simulasi Sinkron ke Accurate'}
            </button>
          )}
        </section>
      )}

      {/* Jejak Aktivitas */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 800 }}>Jejak Aktivitas</div>
        {issue.events && issue.events.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {issue.events.map((ev) => (
              <div
                key={ev.id}
                style={{
                  borderLeft: '3px solid var(--fma-yellow)',
                  paddingLeft: 10,
                  fontSize: 12,
                }}
              >
                <div style={{ fontWeight: 800, color: 'var(--fma-steel)' }}>
                  {EVENT_LABELS[ev.action]} · {ev.actorName}
                </div>
                <div style={{ color: 'var(--fma-steel-muted)' }}>
                  {new Date(ev.at).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}
                  {ev.reason ? ` · ${ev.reason}` : ''}
                </div>
                {ev.before && ev.after && (
                  <div style={{ color: '#92400E', fontWeight: 600 }}>
                    {formatRibuan(ev.before.liter ?? 0)} L / HM {formatRibuan(ev.before.hm ?? 0)} →{' '}
                    {formatRibuan(ev.after.liter ?? 0)} L / HM {formatRibuan(ev.after.hm ?? 0)}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 12, color: 'var(--fma-steel-muted)' }}>
            Dicatat oleh {issue.createdByName} pada{' '}
            {new Date(issue.createdAt).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}.
          </div>
        )}
      </section>

      {/* Form Konfirmasi Pembatalan */}
      {showCancelForm && allowCancel && (
        <section className="card" style={{ borderColor: '#DC2626', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#991B1B' }}>Alasan Pembatalan (Wajib)</div>
          <textarea
            rows={2}
            value={cancelReason}
            onChange={(e) => {
              setCancelReason(e.target.value);
              setCancelError('');
            }}
            placeholder="Contoh: Salah input unit atau pengisian dibatalkan di lapangan"
            style={{
              width: '100%',
              borderRadius: 10,
              border: '1px solid var(--fma-border)',
              padding: 10,
              fontSize: 14,
            }}
          />
          {cancelError && <div style={{ fontSize: 12, color: '#DC2626', fontWeight: 700 }}>{cancelError}</div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowCancelForm(false)}>
              Tutup
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={handleConfirmCancel}>
              Konfirmasi Batalkan
            </button>
          </div>
        </section>
      )}

      {/* Tombol Aksi Bawah */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
        {issue.status === 'belum_terkirim' && isOnline && (
          <button type="button" className="btn btn-primary" onClick={onSyncNow}>
            <CheckCircle2 size={18} />
            Kirim Sekarang ke Server
          </button>
        )}

        {allowReview && (
          <button type="button" className="btn btn-primary" onClick={() => onOpenReview(issue.id)}>
            <ClipboardEdit size={18} />
            Periksa & Koreksi (L10)
          </button>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: user.role !== 'admin' && allowCancel ? '1fr 1fr' : '1fr',
            gap: 8,
          }}
        >
          {user.role !== 'admin' && (
            <button type="button" className="btn btn-outline" onClick={() => onRefill(issue)}>
              <RotateCcw size={17} />
              Isi ulang
            </button>
          )}
          {allowCancel && !showCancelForm && (
            <button type="button" className="btn btn-danger" onClick={() => setShowCancelForm(true)}>
              <XCircle size={17} />
              Batalkan
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
