import { AlertTriangle, CheckCircle2, Edit3 } from 'lucide-react';
import { buildIssueCode, createIssueEvent, isSupervisorFuelRole } from '../domain/approval';
import { formatDesimalId, formatDurasiJamMenit, formatRibuan, hitungCekHm } from '../domain/kalkulasi';
import type { FuelIssueDraft, OutboxIssue, UserProfile } from '../types/fma';
import { getOrCreateDeviceId } from '../db/fmaDb';

interface L3KonfirmasiProps {
  user: UserProfile;
  draft: FuelIssueDraft;
  isOnline: boolean;
  nextSeqNum?: number;
  onEdit: () => void;
  onSave: (issue: OutboxIssue) => void;
}

export function L3Konfirmasi({
  user,
  draft,
  isOnline,
  nextSeqNum = 100,
  onEdit,
  onSave,
}: L3KonfirmasiProps) {
  const cek = hitungCekHm({
    unit: draft.unit,
    liter: draft.liter,
    hm: draft.hm,
    filledAtIso: draft.filledAt,
    sourceName: draft.warehouse.code,
    sourceStock: draft.warehouse.stock,
  });

  const hasWarnings = cek.warnings.length > 0;

  const handleConfirmSave = () => {
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `fma-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const nowIso = new Date().toISOString();
    const autoApproved = isSupervisorFuelRole(user.role);
    const status = !isOnline ? 'belum_terkirim' : autoApproved ? 'disetujui' : 'menunggu';
    const events = [
      createIssueEvent({
        actor: user,
        action: 'dibuat',
        at: nowIso,
      }),
    ];

    if (isOnline) {
      events.push(
        createIssueEvent({
          actor: user,
          action: 'dikirim',
          at: nowIso,
        })
      );
      if (autoApproved) {
        events.push(
          createIssueEvent({
            actor: user,
            action: 'disetujui',
            at: nowIso,
          })
        );
      }
    }

    const issue: OutboxIssue = {
      id,
      code: buildIssueCode(draft.filledAt, nextSeqNum),
      unitId: draft.unit.id,
      unitCode: draft.unit.code,
      unitKind: draft.unit.kind,
      warehouseId: draft.warehouse.id,
      warehouseCode: draft.warehouse.code,
      liter: draft.liter,
      hm: draft.hm,
      filledAt: draft.filledAt,
      notes: draft.notes,
      createdByUsername: user.username,
      createdByName: user.name,
      createdByRole: user.role,
      createdAt: nowIso,
      deviceId: getOrCreateDeviceId(),
      status,
      hmPrev: cek.hmPrev,
      hmPrevAt: draft.unit.lastFilledAt,
      hmNaik: cek.hmNaik,
      lPerJam: cek.lPerJam,
      warnings: cek.warnings,
      reviewedAt: isOnline && autoApproved ? nowIso : undefined,
      reviewedByName: isOnline && autoApproved ? user.name : undefined,
      events,
    };

    onSave(issue);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '14px 12px 24px', flex: 1 }}>
      <div style={{ fontSize: 18, fontWeight: 800 }}>Konfirmasi Pengisian (L3)</div>

      {/* Ringkasan */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="font-plate" style={{ fontSize: 24, background: 'var(--fma-yellow)', color: '#FFFFFF', padding: '3px 12px', borderRadius: 10 }}>
            {draft.unit.code}
          </span>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--fma-steel-muted)' }}>
            {draft.unit.kind} · {draft.warehouse.code}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, paddingTop: 6 }}>
          <div style={{ background: '#F8FAFC', borderRadius: 10, padding: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--fma-steel-muted)' }}>SOLAR</div>
            <div className="font-num" style={{ fontSize: 30, fontWeight: 800 }}>
              {formatRibuan(draft.liter)} L
            </div>
          </div>
          <div style={{ background: '#F8FAFC', borderRadius: 10, padding: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--fma-steel-muted)' }}>HOUR METER</div>
            <div className="font-num" style={{ fontSize: 30, fontWeight: 800 }}>
              {formatRibuan(draft.hm)}
            </div>
          </div>
        </div>

        <div style={{ fontSize: 13, color: 'var(--fma-steel-muted)' }}>
          Waktu isi:{' '}
          <strong>
            {new Date(draft.filledAt).toLocaleString('id-ID', {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
          </strong>
          {draft.notes ? ` · Catatan: ${draft.notes}` : ''}
        </div>
      </div>

      {/* Kartu Cek HM */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 800 }}>Cek HM & Pemakaian</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          <div>
            <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>HM Sebelum</div>
            <div className="font-num" style={{ fontSize: 19, fontWeight: 700 }}>{formatRibuan(cek.hmPrev)}</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>HM Naik</div>
            <div className="font-num" style={{ fontSize: 19, fontWeight: 700 }}>
              {cek.hmNaik >= 0 ? `+${formatRibuan(cek.hmNaik)}` : formatRibuan(cek.hmNaik)} jam
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>L/jam</div>
            <div className="font-num" style={{ fontSize: 19, fontWeight: 700 }}>
              {cek.lPerJam !== null ? formatDesimalId(cek.lPerJam) : '—'}
            </div>
          </div>
        </div>
        <div style={{ fontSize: 12, color: 'var(--fma-steel-muted)' }}>
          Selang waktu dari isi terakhir: {formatDurasiJamMenit(cek.jamBerlalu)}
        </div>

        {hasWarnings ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
            {cek.warnings.map((w) => (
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
          </div>
        ) : (
          <div className="status-badge status-disetujui" style={{ borderRadius: 10, padding: '8px 10px', fontSize: 13 }}>
            <CheckCircle2 size={16} />
            Semua angka wajar (tidak ada peringatan).
          </div>
        )}
      </div>

      {/* Tombol Aksi */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 10, marginTop: 'auto' }}>
        <button type="button" className="btn btn-outline" onClick={onEdit}>
          <Edit3 size={18} />
          {hasWarnings ? 'Perbaiki HM' : 'Ubah'}
        </button>
        <button
          type="button"
          className={`btn ${hasWarnings ? 'btn-warning' : 'btn-primary'}`}
          onClick={handleConfirmSave}
        >
          {hasWarnings ? 'Tetap simpan' : 'Simpan'}
        </button>
      </div>
    </div>
  );
}
