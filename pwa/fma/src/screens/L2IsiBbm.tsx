import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Clock,
  Fuel,
  LogOut,
  RefreshCw,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ROLE_LABELS } from '../data/dummy';
import { formatRibuan, gabungHmPrefix, hitungCekHm, pecahTampilanHm } from '../domain/kalkulasi';
import type { FuelIssueDraft, FuelWarehouse, HeavyUnit, RefillPrefill, UnitGroup, UserProfile } from '../types/fma';

interface L2IsiBbmProps {
  user: UserProfile;
  warehouses: FuelWarehouse[];
  units: HeavyUnit[];
  selectedWarehouseId: string;
  onSelectWarehouse: (id: string) => void;
  initialDraft: FuelIssueDraft | null;
  prefill?: RefillPrefill | null;
  isOnline: boolean;
  onToggleOnline: () => void;
  pendingCount: number;
  onSyncNow: () => void;
  onLogout: () => void;
  onProceedConfirm: (draft: FuelIssueDraft) => void;
}

const GROUPS: UnitGroup[] = ['EXCA', 'DOZER', 'DT', 'SUPPORT'];

const GROUP_META: Record<
  UnitGroup,
  { label: string; accent: string; softBg: string; border: string; text: string }
> = {
  EXCA: { label: 'EXCA', accent: '#D97706', softBg: '#FEF3C7', border: '#F59E0B', text: '#92400E' },
  DOZER: { label: 'DOZER', accent: '#059669', softBg: '#D1FAE5', border: '#10B981', text: '#065F46' },
  DT: { label: 'DT', accent: '#2563EB', softBg: '#DBEAFE', border: '#3B82F6', text: '#1E40AF' },
  SUPPORT: { label: 'SUPPORT', accent: '#7C3AED', softBg: '#EDE9FE', border: '#8B5CF6', text: '#5B21B6' },
};

function toLocalDateTimeInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function L2IsiBbm({
  user,
  warehouses,
  units,
  selectedWarehouseId,
  onSelectWarehouse,
  initialDraft,
  prefill,
  isOnline,
  onToggleOnline,
  pendingCount,
  onSyncNow,
  onLogout,
  onProceedConfirm,
}: L2IsiBbmProps) {
  const [step, setStep] = useState<1 | 2 | 3>(initialDraft ? 3 : 1);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(initialDraft?.unit.id || null);
  const [literStr, setLiterStr] = useState<string>(initialDraft ? String(initialDraft.liter) : '');
  const [hmTrailing, setHmTrailing] = useState<string>(() => {
    if (!initialDraft) return '';
    return String(initialDraft.hm);
  });
  const [showTimeNote, setShowTimeNote] = useState(false);
  const [filledAtLocal, setFilledAtLocal] = useState<string>(() =>
    toLocalDateTimeInput(initialDraft?.filledAt || new Date().toISOString())
  );
  const [notes, setNotes] = useState<string>(initialDraft?.notes || '');

  const literInputRef = useRef<HTMLInputElement>(null);
  const hmInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (step !== 3 || !selectedUnitId) return;
    if (
      document.activeElement !== literInputRef.current &&
      document.activeElement !== hmInputRef.current
    ) {
      literInputRef.current?.focus();
    }
  }, [step, selectedUnitId]);

  useEffect(() => {
    if (!prefill) return;
    onSelectWarehouse(prefill.warehouseId);
    setSelectedUnitId(prefill.unitId);
    setLiterStr('');
    setHmTrailing('');
    setFilledAtLocal(toLocalDateTimeInput(new Date().toISOString()));
    setNotes('');
    setShowTimeNote(false);
    setStep(3);
  }, [prefill?.nonce]);

  const selectedWarehouse = useMemo(
    () => warehouses.find((w) => w.id === selectedWarehouseId) || warehouses[0],
    [warehouses, selectedWarehouseId]
  );

  const selectedUnit = useMemo(
    () => units.find((u) => u.id === selectedUnitId) || null,
    [units, selectedUnitId]
  );

  const groupedUnits = useMemo(
    () =>
      GROUPS.map((group) => ({
        group,
        meta: GROUP_META[group],
        items: units.filter((u) => u.group === group),
      })).filter((g) => g.items.length > 0),
    [units]
  );

  const literNum = Number(literStr.replace(/\D/g, '')) || 0;
  const hmParts = selectedUnit ? pecahTampilanHm(selectedUnit.lastHm, hmTrailing) : null;
  const fullHm = selectedUnit ? gabungHmPrefix(selectedUnit.lastHm, hmTrailing) : null;
  const filledAtIso = useMemo(() => {
    const parsed = new Date(filledAtLocal);
    return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
  }, [filledAtLocal]);

  const liveCheck = useMemo(() => {
    if (!selectedUnit || fullHm === null) return null;
    return hitungCekHm({
      unit: selectedUnit,
      liter: literNum,
      hm: fullHm,
      filledAtIso,
      sourceName: selectedWarehouse.code,
      sourceStock: selectedWarehouse.stock,
    });
  }, [selectedUnit, fullHm, literNum, filledAtIso, selectedWarehouse]);

  const handleChooseWarehouse = (whId: string) => {
    onSelectWarehouse(whId);
    setStep(2);
  };

  const handleChooseUnit = (u: HeavyUnit) => {
    flushSync(() => {
      setSelectedUnitId(u.id);
      setLiterStr('');
      setHmTrailing('');
      setFilledAtLocal(toLocalDateTimeInput(new Date().toISOString()));
      setNotes('');
      setShowTimeNote(false);
      setStep(3);
    });
    literInputRef.current?.focus();
  };

  const handleQuickLiter = (val: number) => {
    setLiterStr(String(val));
    hmInputRef.current?.focus();
  };

  const canProceed = Boolean(selectedUnit && literNum > 0 && literNum <= 9999 && fullHm !== null);

  const handleNext = () => {
    if (!selectedUnit || !canProceed || fullHm === null) return;
    onProceedConfirm({
      unit: selectedUnit,
      warehouse: selectedWarehouse,
      liter: literNum,
      hm: fullHm,
      filledAt: filledAtIso,
      notes: notes.trim(),
    });
  };

  const handleSlide3Submit = (e: FormEvent) => {
    e.preventDefault();
    if (document.activeElement === literInputRef.current) {
      hmInputRef.current?.focus();
      return;
    }
    if (canProceed) {
      handleNext();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 12px 16px', flex: 1 }}>
      {/* Header L2 */}
      <header
        className="card-dark"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '10px 12px' }}
      >
        <div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>{user.name}</div>
          <div style={{ fontSize: 12, color: '#CBD5E1' }}>{ROLE_LABELS[user.role]}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            onClick={onToggleOnline}
            className="touch-target"
            title="Simulasi status jaringan"
            style={{
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.2)',
              background: isOnline ? '#065F46' : '#991B1B',
              color: '#FFFFFF',
              padding: '0 10px',
              fontSize: 12,
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              cursor: 'pointer',
            }}
          >
            {isOnline ? <Wifi size={15} /> : <WifiOff size={15} />}
            {isOnline ? 'Online' : 'Offline'}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="touch-target"
            style={{
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.25)',
              background: 'transparent',
              color: '#FFFFFF',
              padding: '0 10px',
              fontSize: 13,
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              cursor: 'pointer',
            }}
          >
            <LogOut size={15} />
            Keluar
          </button>
        </div>
      </header>

      {/* Spanduk status kirim */}
      <div
        style={{
          borderRadius: 12,
          padding: '8px 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          background: !isOnline ? '#FEE2E2' : pendingCount > 0 ? '#FEF3C7' : '#D1FAE5',
          color: !isOnline ? '#991B1B' : pendingCount > 0 ? '#92400E' : '#065F46',
          fontSize: 13,
          fontWeight: 700,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {!isOnline ? <WifiOff size={16} /> : <CheckCircle2 size={16} />}
          {!isOnline
            ? `Mode offline · ${pendingCount} data menunggu sinyal`
            : pendingCount > 0
              ? `Online · ${pendingCount} data siap dikirim`
              : 'Online · Semua data terkirim'}
        </div>
        {isOnline && pendingCount > 0 && (
          <button
            type="button"
            onClick={onSyncNow}
            className="touch-target"
            style={{
              border: 'none',
              borderRadius: 8,
              background: '#92400E',
              color: '#FFFFFF',
              padding: '4px 10px',
              fontSize: 12,
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={13} />
            Kirim
          </button>
        )}
      </div>

      {/* 1 Container / Card Utama dengan 3 Slide */}
      <section
        className="card"
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          padding: 14,
          border: '2px solid var(--fma-border)',
        }}
      >
        {/* Indikator Langkah 1-2-3 */}
        <div className="step-bar">
          <div className={`step-pill ${step === 1 ? 'active' : 'done'}`}>1. Sumber BBM</div>
          <div className={`step-pill ${step === 2 ? 'active' : step > 2 ? 'done' : ''}`}>2. Pilih Unit</div>
          <div className={`step-pill ${step === 3 ? 'active' : ''}`}>3. Liter &amp; HM</div>
        </div>

        {/* SLIDE 1: PILIH SUMBER BBM (Langsung pindah ke Slide 2 saat diklik) */}
        {step === 1 && (
          <div key="slide-1" className="slide-pane" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 16, fontWeight: 800 }}>Pilih Sumber BBM</div>
            <div style={{ fontSize: 13, color: 'var(--fma-steel-muted)' }}>
              Ketuk sumber pengisian untuk lanjut memilih unit.
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 4 }}>
              {warehouses.map((wh) => {
                const isLast = wh.id === selectedWarehouse.id;
                const pct = Math.min(100, Math.round((wh.stock / wh.capacity) * 100));
                const lowStock = pct < 30;
                return (
                  <button
                    key={wh.id}
                    type="button"
                    onClick={() => handleChooseWarehouse(wh.id)}
                    className="touch-target"
                    style={{
                      width: '100%',
                      padding: '14px 14px',
                      borderRadius: 12,
                      border: isLast ? '2px solid var(--fma-steel)' : '1px solid var(--fma-border)',
                      background: isLast ? 'var(--fma-yellow-soft)' : '#FFFFFF',
                      cursor: 'pointer',
                      textAlign: 'left',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span
                          className="font-plate"
                          style={{
                            fontSize: 16,
                            background: isLast ? 'var(--fma-yellow)' : '#E2E8F0',
                            color: isLast ? '#FFFFFF' : 'var(--fma-steel)',
                            padding: '4px 10px',
                            borderRadius: 8,
                          }}
                        >
                          {wh.code}
                        </span>
                        <div>
                          <div style={{ fontSize: 15, fontWeight: 700 }}>{wh.name}</div>
                          {isLast && (
                            <div style={{ fontSize: 11, fontWeight: 700, color: '#1E40AF' }}>
                              Sumber terakhir dipakai
                            </div>
                          )}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <div style={{ textAlign: 'right' }}>
                          <div
                            className="font-num"
                            style={{ fontSize: 22, fontWeight: 800, color: lowStock ? '#B91C1C' : 'var(--fma-steel)' }}
                          >
                            {formatRibuan(wh.stock)} L
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>
                            {pct}% dari {formatRibuan(wh.capacity)} L
                          </div>
                        </div>
                        <ChevronRight size={20} color="var(--fma-steel-muted)" />
                      </div>
                    </div>

                    <div style={{ height: 6, background: '#E2E8F0', borderRadius: 999, overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          background: lowStock ? '#EA580C' : '#10B981',
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* SLIDE 2: PILIH UNIT (Ada tombol Back ke Slide 1, klik unit langsung pindah ke Slide 3) */}
        {step === 2 && (
          <div key="slide-2" className="slide-pane" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="touch-target"
                style={{
                  border: '1px solid var(--fma-border)',
                  background: '#F8FAFC',
                  borderRadius: 10,
                  padding: '0 12px',
                  fontSize: 13,
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  cursor: 'pointer',
                }}
              >
                <ArrowLeft size={16} />
                Kembali
              </button>

              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'var(--fma-yellow-soft)',
                  border: '1px solid var(--fma-yellow)',
                  borderRadius: 10,
                  padding: '6px 10px',
                  fontSize: 12,
                  fontWeight: 800,
                }}
              >
                <Fuel size={14} />
                <span className="font-plate">{selectedWarehouse.code}</span>
                <span>· {formatRibuan(selectedWarehouse.stock)} L</span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {groupedUnits.map(({ group, meta, items }) => (
                <div
                  key={group}
                  style={{
                    borderRadius: 10,
                    background: '#FFFFFF',
                    border: `1px solid ${meta.border}`,
                    borderLeft: `4px solid ${meta.accent}`,
                    padding: '10px 10px 10px 12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      style={{
                        background: meta.softBg,
                        color: meta.text,
                        border: `1px solid ${meta.border}`,
                        borderRadius: 6,
                        padding: '2px 8px',
                        fontSize: 11,
                        fontWeight: 800,
                        letterSpacing: '0.03em',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {meta.label} · {items.length}
                    </span>
                    <div
                      style={{
                        flex: 1,
                        height: 2,
                        background: meta.accent,
                        borderRadius: 999,
                        opacity: 0.65,
                      }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                    {items.map((u) => {
                      const active = u.id === selectedUnitId;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => handleChooseUnit(u)}
                          className="touch-target"
                          style={{
                            minHeight: 66,
                            borderRadius: 12,
                            padding: '8px 6px',
                            border: active ? '2px solid var(--fma-steel)' : '1px solid var(--fma-border)',
                            background: active ? 'var(--fma-yellow)' : '#F8FAFC',
                            color: active ? '#FFFFFF' : 'var(--fma-steel)',
                            cursor: 'pointer',
                            textAlign: 'center',
                          }}
                        >
                          <div className="font-plate" style={{ fontSize: 17 }}>{u.code}</div>
                          <div className="font-num" style={{ fontSize: 13, fontWeight: 700, color: active ? '#CBD5E1' : 'var(--fma-steel-muted)' }}>
                            HM {formatRibuan(u.lastHm)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SLIDE 3: ISI LITER & HM (Ada tombol Back ke Slide 2) */}
        {step === 3 && selectedUnit && (
          <form
            key="slide-3"
            onSubmit={handleSlide3Submit}
            className="slide-pane"
            style={{ display: 'flex', flexDirection: 'column', gap: 14, flex: 1 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="touch-target"
                style={{
                  border: '1px solid var(--fma-border)',
                  background: '#F8FAFC',
                  borderRadius: 10,
                  padding: '0 12px',
                  fontSize: 13,
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  cursor: 'pointer',
                }}
              >
                <ArrowLeft size={16} />
                Kembali
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--fma-steel-muted)' }}>
                  {selectedWarehouse.code}
                </span>
                <span className="font-plate" style={{ fontSize: 18, background: 'var(--fma-yellow)', color: '#FFFFFF', padding: '3px 10px', borderRadius: 8 }}>
                  {selectedUnit.code}
                </span>
              </div>
            </div>

            <div style={{ fontSize: 12, color: 'var(--fma-steel-muted)', fontWeight: 600 }}>
              {selectedUnit.kind} · Kapasitas tangki {formatRibuan(selectedUnit.tankCapacity)} L
            </div>

            {/* Liter cepat + input */}
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fma-steel-muted)', marginBottom: 6 }}>
                LITER SOLAR
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 8 }}>
                {selectedUnit.quickLiters.map((ql) => {
                  const active = literNum === ql;
                  return (
                    <button
                      key={ql}
                      type="button"
                      onClick={() => handleQuickLiter(ql)}
                      className="btn"
                      style={{
                        background: active ? 'var(--fma-yellow)' : '#F1F5F9',
                        border: active ? '2px solid var(--fma-steel)' : '1px solid var(--fma-border)',
                        color: active ? '#FFFFFF' : 'var(--fma-steel)',
                      }}
                    >
                      <span className="font-num" style={{ fontSize: 22 }}>{formatRibuan(ql)}</span> L
                    </button>
                  );
                })}
              </div>
              <input
                ref={literInputRef}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                enterKeyHint="next"
                autoFocus
                maxLength={4}
                value={literStr}
                onChange={(e) => setLiterStr(e.target.value.replace(/\D/g, '').slice(0, 4))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    hmInputRef.current?.focus();
                  }
                }}
                placeholder="Atau ketik liter (maks 4 digit)"
                className="font-num"
                style={{
                  width: '100%',
                  minHeight: 50,
                  borderRadius: 10,
                  border: '2px solid var(--fma-border)',
                  padding: '0 12px',
                  fontSize: 24,
                  fontWeight: 700,
                }}
              />
            </div>

            {/* HM tanpa koma dengan prefix abu-abu */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--fma-steel-muted)' }}>
                  HOUR METER (HM TANPA KOMA)
                </span>
                <span style={{ fontSize: 12, color: 'var(--fma-steel-muted)', fontWeight: 600 }}>
                  Terakhir: {formatRibuan(selectedUnit.lastHm)}
                </span>
              </div>

              <div
                onClick={() => hmInputRef.current?.focus()}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  minHeight: 54,
                  borderRadius: 10,
                  border: '2px solid var(--fma-steel)',
                  padding: '0 12px',
                  background: '#FFFFFF',
                  cursor: 'text',
                }}
              >
                {hmParts?.prefix && (
                  <span className="font-num" style={{ fontSize: 28, fontWeight: 700, color: '#94A3B8', userSelect: 'none' }}>
                    {hmParts.prefix}
                  </span>
                )}
                <input
                  ref={hmInputRef}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  enterKeyHint="go"
                  value={hmTrailing}
                  onChange={(e) => setHmTrailing(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (canProceed) handleNext();
                    }
                  }}
                  placeholder="Ketik angka belakang HM"
                  className="font-num"
                  style={{
                    border: 'none',
                    outline: 'none',
                    fontSize: 28,
                    fontWeight: 800,
                    color: 'var(--fma-steel)',
                    width: '100%',
                    background: 'transparent',
                  }}
                />
                {fullHm !== null && (
                  <span className="font-num" style={{ fontSize: 16, fontWeight: 700, color: 'var(--fma-steel-muted)', whiteSpace: 'nowrap' }}>
                    = {formatRibuan(fullHm)}
                  </span>
                )}
              </div>

              {liveCheck ? (
                <div
                  style={{
                    marginTop: 8,
                    padding: '8px 10px',
                    borderRadius: 10,
                    fontSize: 13,
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    background:
                      liveCheck.hintColor === 'green'
                        ? '#D1FAE5'
                        : liveCheck.hintColor === 'red'
                          ? '#FEE2E2'
                          : '#FFEDD5',
                    color:
                      liveCheck.hintColor === 'green'
                        ? '#065F46'
                        : liveCheck.hintColor === 'red'
                          ? '#991B1B'
                          : '#9A3412',
                  }}
                >
                  {liveCheck.hintColor !== 'green' && <AlertTriangle size={16} />}
                  <span>{liveCheck.hintText}</span>
                </div>
              ) : (
                <div style={{ marginTop: 6, fontSize: 12, color: 'var(--fma-steel-muted)' }}>
                  HM terakhir <strong>{formatRibuan(selectedUnit.lastHm)}</strong> (diisi{' '}
                  {new Date(selectedUnit.lastFilledAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })})
                </div>
              )}
            </div>

            {/* Tautan ubah waktu / catatan */}
            <div>
              <button
                type="button"
                onClick={() => setShowTimeNote((v) => !v)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--fma-out)',
                  fontSize: 13,
                  fontWeight: 700,
                  padding: 0,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Clock size={14} />
                {showTimeNote ? 'Tutup waktu & catatan' : 'Ubah waktu / catatan'}
              </button>

              {showTimeNote && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                  <input
                    type="datetime-local"
                    value={filledAtLocal}
                    onChange={(e) => setFilledAtLocal(e.target.value)}
                    style={{ minHeight: 44, borderRadius: 8, border: '1px solid var(--fma-border)', padding: '0 10px' }}
                  />
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Catatan tambahan (opsional)"
                    style={{ minHeight: 44, borderRadius: 8, border: '1px solid var(--fma-border)', padding: '0 10px' }}
                  />
                </div>
              )}
            </div>

            <button
              type="button"
              className="btn btn-primary"
              disabled={!canProceed}
              onClick={handleNext}
              style={{ width: '100%', fontSize: 17, marginTop: 'auto' }}
            >
              Lanjut Konfirmasi
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
