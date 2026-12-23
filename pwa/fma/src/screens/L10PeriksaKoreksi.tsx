import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, CheckCircle2, Lock, XCircle } from 'lucide-react';
import { ROLE_LABELS } from '../data/dummy';
import {
  STATUS_LABELS,
  hitungCekKoreksi,
  isIssueLocked,
  isSupervisorFuelRole,
} from '../domain/approval';
import { formatDesimalId, formatRibuan } from '../domain/kalkulasi';
import type { FuelWarehouse, HeavyUnit, OutboxIssue, UserProfile } from '../types/fma';

interface L10PeriksaKoreksiProps {
  issue: OutboxIssue;
  user: UserProfile;
  units: HeavyUnit[];
  warehouses: FuelWarehouse[];
  onBack: () => void;
  onApproveDirect: (issueId: string) => void;
  onSaveCorrection: (
    issueId: string,
    params: {
      warehouseId: string;
      liter: number;
      hm: number;
      notes: string;
      reason: string;
      approveAfter: boolean;
    }
  ) => void;
  onReject: (issueId: string, reason: string) => void;
}

export function L10PeriksaKoreksi({
  issue,
  user,
  units,
  warehouses,
  onBack,
  onApproveDirect,
  onSaveCorrection,
  onReject,
}: L10PeriksaKoreksiProps) {
  const [warehouseId, setWarehouseId] = useState(issue.warehouseId);
  const [literStr, setLiterStr] = useState(String(issue.liter));
  const [hmStr, setHmStr] = useState(String(issue.hm));
  const [notes, setNotes] = useState(issue.notes);
  const [correctionReason, setCorrectionReason] = useState('');

  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [formError, setFormError] = useState('');

  const locked = isIssueLocked(issue);
  const canEdit = isSupervisorFuelRole(user.role) && !locked;

  const unit = useMemo<HeavyUnit>(
    () =>
      units.find((u) => u.id === issue.unitId) ?? {
        id: issue.unitId,
        code: issue.unitCode,
        kind: issue.unitKind,
        group: 'SUPPORT',
        lastHm: issue.hmPrev,
        lastFilledAt: issue.hmPrevAt,
        isFirstAfterMaster: false,
        tankCapacity: 400,
        minLph: 5,
        maxLph: 30,
        quickLiters: [100, 150, 200],
      },
    [units, issue]
  );

  const selectedWarehouse = useMemo(
    () => warehouses.find((w) => w.id === warehouseId) ?? warehouses[0],
    [warehouses, warehouseId]
  );

  const literNum = Number(literStr.replace(/\D/g, '')) || 0;
  const hmNum = hmStr.trim() === '' ? -1 : Number(hmStr.replace(/\D/g, ''));

  const liveCek = useMemo(() => {
    if (hmNum < 0) return null;
    return hitungCekKoreksi(issue, unit, literNum, hmNum, selectedWarehouse);
  }, [issue, unit, literNum, hmNum, selectedWarehouse]);

  const hasValueChanges =
    warehouseId !== issue.warehouseId ||
    literNum !== issue.liter ||
    hmNum !== issue.hm ||
    notes.trim() !== issue.notes.trim();

  const isValuesValid = literNum > 0 && hmNum >= 0;
  const isReasonValid = correctionReason.trim().length >= 3;
  const canSubmitCorrection = canEdit && hasValueChanges && isValuesValid && isReasonValid;

  const origLiter = issue.originalLiter ?? issue.liter;
  const origHm = issue.originalHm ?? issue.hm;
  const origWh = issue.originalWarehouseCode ?? issue.warehouseCode;

  const handleSave = (approveAfter: boolean) => {
    if (!canEdit) return;
    if (!isValuesValid) {
      setFormError('Liter dan HM bulat wajib diisi valid.');
      return;
    }
    if (!isReasonValid) {
      setFormError('Alasan koreksi wajib diisi minimal 3 karakter.');
      return;
    }
    setFormError('');
    onSaveCorrection(issue.id, {
      warehouseId: selectedWarehouse.id,
      liter: literNum,
      hm: hmNum,
      notes: notes.trim(),
      reason: correctionReason.trim(),
      approveAfter,
    });
  };

  const handleConfirmReject = () => {
    if (!canEdit) return;
    if (rejectReason.trim().length < 3) {
      setFormError('Alasan penolakan wajib diisi minimal 3 karakter.');
      return;
    }
    setFormError('');
    onReject(issue.id, rejectReason.trim());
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
            <div style={{ fontSize: 17, fontWeight: 800 }}>Periksa & Koreksi (L10)</div>
            <div className="font-num" style={{ fontSize: 13, color: 'var(--fma-steel-muted)', fontWeight: 700 }}>
              {issue.code ?? issue.id.slice(0, 8).toUpperCase()}
            </div>
          </div>
        </div>
        <span className={`status-badge status-${issue.status}`}>{STATUS_LABELS[issue.status]}</span>
      </div>

      {locked && (
        <div
          className="card"
          style={{ background: '#ECFDF5', borderColor: '#10B981', display: 'flex', alignItems: 'center', gap: 8 }}
        >
          <Lock size={18} color="#065F46" />
          <div style={{ fontSize: 13, fontWeight: 700, color: '#065F46' }}>
            Transaksi sudah masuk Accurate dan terkunci dari koreksi maupun penolakan.
          </div>
        </div>
      )}

      {/* Info Pengisi & Nilai Asli */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="font-plate" style={{ fontSize: 20, background: 'var(--fma-yellow)', color: '#FFFFFF', padding: '2px 10px', borderRadius: 8 }}>
            {issue.unitCode}
          </span>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--fma-steel-muted)' }}>
            {issue.unitKind} · Kapasitas {formatRibuan(unit.tankCapacity)} L
          </span>
        </div>
        <div style={{ fontSize: 13, color: 'var(--fma-steel-muted)' }}>
          Pengisi: <strong>{issue.createdByName}</strong> ({ROLE_LABELS[issue.createdByRole]}) ·{' '}
          {new Date(issue.filledAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
        </div>
        <div style={{ fontSize: 12, background: '#F8FAFC', borderRadius: 8, padding: '6px 10px', fontWeight: 600 }}>
          Nilai asli tercatat: <strong>{formatRibuan(origLiter)} L</strong> · <strong>HM {formatRibuan(origHm)}</strong> ·{' '}
          <strong>{origWh}</strong>
        </div>
      </section>

      {/* Form Koreksi */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontSize: 13, fontWeight: 800 }}>Koreksi Data Pengisian</div>

        <div>
          <label htmlFor="l10-wh" style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
            Sumber BBM
          </label>
          <select
            id="l10-wh"
            disabled={!canEdit}
            value={warehouseId}
            onChange={(e) => setWarehouseId(e.target.value)}
            style={{
              width: '100%',
              minHeight: 46,
              borderRadius: 10,
              border: '1px solid var(--fma-border)',
              padding: '0 10px',
              fontSize: 15,
              fontWeight: 600,
              background: '#FFFFFF',
            }}
          >
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.code} — {w.name} (Stok {formatRibuan(w.stock)} L)
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div>
            <label htmlFor="l10-liter" style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
              Solar (Liter)
            </label>
            <input
              id="l10-liter"
              type="text"
              inputMode="numeric"
              disabled={!canEdit}
              value={literStr}
              onChange={(e) => setLiterStr(e.target.value.replace(/\D/g, '').slice(0, 4))}
              className="font-num"
              style={{
                width: '100%',
                minHeight: 48,
                borderRadius: 10,
                border: '2px solid var(--fma-border)',
                padding: '0 10px',
                fontSize: 24,
                fontWeight: 800,
              }}
            />
          </div>
          <div>
            <label htmlFor="l10-hm" style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
              HM (Bulat tanpa koma)
            </label>
            <input
              id="l10-hm"
              type="text"
              inputMode="numeric"
              disabled={!canEdit}
              value={hmStr}
              onChange={(e) => setHmStr(e.target.value.replace(/\D/g, '').slice(0, 7))}
              className="font-num"
              style={{
                width: '100%',
                minHeight: 48,
                borderRadius: 10,
                border: '2px solid var(--fma-border)',
                padding: '0 10px',
                fontSize: 24,
                fontWeight: 800,
              }}
            />
          </div>
        </div>

        <div>
          <label htmlFor="l10-notes" style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
            Catatan Lapangan
          </label>
          <input
            id="l10-notes"
            type="text"
            disabled={!canEdit}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Catatan opsional"
            style={{
              width: '100%',
              minHeight: 44,
              borderRadius: 10,
              border: '1px solid var(--fma-border)',
              padding: '0 10px',
              fontSize: 14,
            }}
          />
        </div>
      </section>

      {/* Hasil Hitung Ulang Real-Time */}
      {liveCek && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 800 }}>Hasil Hitung Ulang Real-Time</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            <div>
              <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>HM Sebelum</div>
              <div className="font-num" style={{ fontSize: 18, fontWeight: 700 }}>
                {formatRibuan(liveCek.hmPrev)}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>HM Naik</div>
              <div className="font-num" style={{ fontSize: 18, fontWeight: 700 }}>
                {liveCek.hmNaik >= 0 ? `+${formatRibuan(liveCek.hmNaik)}` : formatRibuan(liveCek.hmNaik)} jam
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>L/jam</div>
              <div className="font-num" style={{ fontSize: 18, fontWeight: 700 }}>
                {liveCek.lPerJam !== null ? formatDesimalId(liveCek.lPerJam) : '—'}
              </div>
            </div>
          </div>

          {liveCek.warnings.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {liveCek.warnings.map((w) => (
                <div
                  key={w.code}
                  className={`status-badge ${w.severity === 'danger' ? 'status-ditolak' : 'status-peringatan'}`}
                  style={{ borderRadius: 10, padding: '8px 10px', alignItems: 'flex-start', fontSize: 12 }}
                >
                  <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <strong>{w.title}:</strong> {w.message}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="status-badge status-disetujui" style={{ borderRadius: 10, padding: '8px 10px', fontSize: 13 }}>
              <CheckCircle2 size={15} />
              Semua angka sekarang dalam batas wajar.
            </div>
          )}
        </section>
      )}

      {/* Alasan Koreksi Wajib & Tombol Koreksi */}
      {canEdit && hasValueChanges && (
        <section className="card" style={{ borderColor: 'var(--fma-steel)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 800 }}>Ringkasan Perubahan & Alasan Wajib</div>
          <div style={{ fontSize: 12, color: '#92400E', background: '#FEF3C7', padding: '8px 10px', borderRadius: 8, fontWeight: 700 }}>
            {literNum !== issue.liter && `Solar: ${formatRibuan(issue.liter)} L → ${formatRibuan(literNum)} L · `}
            {hmNum !== issue.hm && `HM: ${formatRibuan(issue.hm)} → ${formatRibuan(hmNum)} · `}
            {warehouseId !== issue.warehouseId && `Sumber: ${issue.warehouseCode} → ${selectedWarehouse.code}`}
            {notes.trim() !== issue.notes.trim() && ` · Catatan diperbarui`}
          </div>

          <label htmlFor="l10-reason" style={{ fontSize: 12, fontWeight: 700 }}>
            Alasan koreksi (wajib diisi, minimal 3 karakter)
          </label>
          <textarea
            id="l10-reason"
            rows={2}
            value={correctionReason}
            onChange={(e) => {
              setCorrectionReason(e.target.value);
              setFormError('');
            }}
            placeholder="Contoh: Koreksi salah baca angka HM di lapangan"
            style={{
              width: '100%',
              borderRadius: 10,
              border: '2px solid var(--fma-border)',
              padding: 10,
              fontSize: 14,
            }}
          />

          <button
            type="button"
            disabled={!canSubmitCorrection}
            onClick={() => handleSave(true)}
            className="btn btn-primary"
          >
            <CheckCircle2 size={18} />
            Simpan Koreksi & Setujui
          </button>
          <button
            type="button"
            disabled={!canSubmitCorrection}
            onClick={() => handleSave(false)}
            className="btn btn-outline"
          >
            Simpan Koreksi Saja
          </button>
        </section>
      )}

      {formError && (
        <div className="status-badge status-ditolak" style={{ borderRadius: 10, padding: '10px 12px', fontSize: 13 }}>
          {formError}
        </div>
      )}

      {/* Setujui Langsung / Tolak */}
      {canEdit && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {!hasValueChanges && issue.status === 'menunggu' && (
            <button
              type="button"
              onClick={() => onApproveDirect(issue.id)}
              className="btn btn-success"
            >
              <CheckCircle2 size={18} />
              Setujui Pengisian Ini
            </button>
          )}

          {!showRejectBox ? (
            <button
              type="button"
              onClick={() => setShowRejectBox(true)}
              className="btn btn-danger"
            >
              <XCircle size={18} />
              Tolak Pengisian
            </button>
          ) : (
            <div className="card" style={{ borderColor: '#DC2626', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label htmlFor="l10-reject" style={{ fontSize: 13, fontWeight: 800, color: '#991B1B' }}>
                Alasan Penolakan (Wajib, minimal 3 karakter)
              </label>
              <textarea
                id="l10-reject"
                rows={2}
                value={rejectReason}
                onChange={(e) => {
                  setRejectReason(e.target.value);
                  setFormError('');
                }}
                placeholder="Contoh: Salah unit / duplikat input"
                style={{
                  width: '100%',
                  borderRadius: 10,
                  border: '1px solid var(--fma-border)',
                  padding: 10,
                  fontSize: 14,
                }}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowRejectBox(false)}>
                  Batal
                </button>
                <button
                  type="button"
                  disabled={rejectReason.trim().length < 3}
                  className="btn btn-danger btn-sm"
                  onClick={handleConfirmReject}
                >
                  Konfirmasi Tolak
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
