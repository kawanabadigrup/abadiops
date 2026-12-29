import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, CheckCircle2, Circle, Eye, PackageCheck, RefreshCw, Search, X } from 'lucide-react';
import {
  apiListPurchaseOrders,
  apiReceivePurchaseOrder,
  apiSyncPurchaseOrders,
  type ApiPurchaseOrder,
} from '../api/fmaApi';
import { SignaturePad, compressImageFile } from '../components/SignaturePad';
import { formatRibuan } from '../domain/kalkulasi';
import type { FuelWarehouse } from '../types/fma';

interface K4bReceivePoProps {
  apiLive: boolean;
  warehouses: FuelWarehouse[];
  onRefreshLive?: () => Promise<unknown> | void;
  onNotify: (message: string) => void;
  compact?: boolean;
}

type StatusFilter = 'open' | 'processed' | 'all';

const STATUS_META: Record<ApiPurchaseOrder['status'], { label: string; cls: string }> = {
  WAITING: { label: 'Menunggu', cls: 'desktop-pill-warn' },
  PARTIAL: { label: 'Sebagian', cls: 'desktop-pill-info' },
  PROCESSED: { label: 'Selesai', cls: 'desktop-pill-ok' },
  CANCELLED: { label: 'Batal', cls: 'desktop-pill-err' },
};

function todayIso(): string {
  const wib = new Date(Date.now() + 7 * 3600 * 1000);
  return wib.toISOString().slice(0, 10);
}

export function K4bReceivePo({
  apiLive,
  warehouses,
  onRefreshLive,
  onNotify,
  compact = false,
}: K4bReceivePoProps) {
  const [rows, setRows] = useState<ApiPurchaseOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [filter, setFilter] = useState<StatusFilter>('open');
  const [query, setQuery] = useState('');

  const [receiveTarget, setReceiveTarget] = useState<ApiPurchaseOrder | null>(null);
  const [receiveQty, setReceiveQty] = useState('');
  const [receiveWarehouseId, setReceiveWarehouseId] = useState('');
  const [receiveDate, setReceiveDate] = useState(todayIso);
  const [deliveryNoteNo, setDeliveryNoteNo] = useState('');
  const [deliveryNotePhoto, setDeliveryNotePhoto] = useState('');
  const [receiverSignature, setReceiverSignature] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [receiveNotes, setReceiveNotes] = useState('');
  const [receiving, setReceiving] = useState(false);
  const [proofTarget, setProofTarget] = useState<ApiPurchaseOrder | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const loadData = async () => {
    if (!apiLive) return;
    setLoading(true);
    try {
      const res = await apiListPurchaseOrders();
      setRows(res.purchase_orders || []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat daftar PO Solar.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [apiLive]);

  useEffect(() => {
    if (!receiveWarehouseId && warehouses.length > 0) {
      setReceiveWarehouseId(warehouses[0].id);
    }
  }, [warehouses, receiveWarehouseId]);

  const handleSync = async () => {
    setSyncing(true);
    setSyncNotice(null);
    try {
      const res = await apiSyncPurchaseOrders();
      setRows(res.purchase_orders || []);
      const msg = `Sinkron PO selesai: ${res.summary.solarFound} PO solar ditemukan dari ${res.summary.checked} PO Accurate terbaru.`;
      setSyncNotice({ kind: 'info', text: msg });
      onNotify(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menarik daftar PO dari Accurate.';
      setSyncNotice({ kind: 'error', text: msg });
      onNotify(msg);
    } finally {
      setSyncing(false);
    }
  };

  const handleOpenReceive = (po: ApiPurchaseOrder) => {
    const remaining = Math.max(0, Number(po.qty_ordered || 0) - Number(po.qty_received || 0));
    setReceiveTarget(po);
    setReceiveQty(String(remaining > 0 ? remaining : Number(po.qty_ordered || 0)));
    setReceiveWarehouseId(warehouses[0]?.id || '');
    setReceiveDate(todayIso());
    setDeliveryNoteNo('');
    setDeliveryNotePhoto('');
    setReceiverSignature('');
    setReceiveNotes('');
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoBusy(true);
    try {
      const compressed = await compressImageFile(file);
      setDeliveryNotePhoto(compressed);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memproses foto surat jalan.');
    } finally {
      setPhotoBusy(false);
      e.target.value = '';
    }
  };

  const hasSjNo = deliveryNoteNo.trim().length > 0;
  const hasSjPhoto = deliveryNotePhoto.startsWith('data:image/');
  const hasSignature = receiverSignature.startsWith('data:image/');
  const canConfirmReceive =
    Boolean(receiveTarget) &&
    Number(receiveQty) > 0 &&
    Boolean(receiveDate) &&
    hasSjNo &&
    hasSjPhoto &&
    hasSignature &&
    !photoBusy &&
    !receiving;

  const handleConfirmReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiveTarget || !canConfirmReceive) return;
    const qty = Number(receiveQty);
    const selectedWh = warehouses.find((w) => w.id === receiveWarehouseId);
    setReceiving(true);
    try {
      const res = await apiReceivePurchaseOrder(receiveTarget.id, {
        po_number: receiveTarget.po_number,
        quantity: qty,
        warehouse_id: selectedWh?.id,
        warehouse_name: selectedWh?.code || 'BUPR',
        trans_date: receiveDate,
        delivery_note_no: deliveryNoteNo.trim(),
        delivery_note_photo: deliveryNotePhoto,
        receiver_signature: receiverSignature,
        notes: receiveNotes.trim(),
      });
      onNotify(`Berhasil Receive! RI ${res.receive_item.ri_no} (${formatRibuan(qty)} L) masuk Accurate & stok tangki.`);
      setReceiveTarget(null);
      await loadData();
      if (onRefreshLive) await onRefreshLive();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengirim Receive Item ke Accurate.');
    } finally {
      setReceiving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((po) => {
      if (filter === 'open' && (po.status === 'PROCESSED' || po.status === 'CANCELLED')) return false;
      if (filter === 'processed' && po.status !== 'PROCESSED') return false;
      if (!q) return true;
      return (
        po.po_number.toLowerCase().includes(q) ||
        po.vendor_name.toLowerCase().includes(q) ||
        po.description.toLowerCase().includes(q)
      );
    });
  }, [rows, filter, query]);

  const openCount = rows.filter((p) => p.status === 'WAITING' || p.status === 'PARTIAL').length;
  const processedCount = rows.filter((p) => p.status === 'PROCESSED').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 12 : 18, padding: compact ? '12px' : 0 }}>
      <div className={compact ? '' : 'desktop-header'} style={compact ? { display: 'flex', flexDirection: 'column', gap: 10 } : undefined}>
        <div>
          <h1 className="desktop-title" style={compact ? { fontSize: 18 } : undefined}>PO & Receive Solar</h1>
          <p className="desktop-subtitle" style={compact ? { fontSize: 12 } : undefined}>
            Daftar Purchase Order khusus solar. Klik Receive saat truk solar sampai di site.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm btn-outline"
            disabled={syncing || loading || !apiLive}
            onClick={handleSync}
          >
            <RefreshCw size={15} /> {syncing ? 'Menarik PO...' : 'Segarkan PO'}
          </button>
        </div>
      </div>

      {/* Banner Status / Error Sinkron */}
      {syncNotice && (
        <div
          className="card"
          style={{
            padding: '10px 14px',
            fontSize: 13,
            fontWeight: 700,
            background: syncNotice.kind === 'error' ? '#FEF2F2' : '#EFF6FF',
            color: syncNotice.kind === 'error' ? '#991B1B' : '#1E3A8A',
            borderColor: syncNotice.kind === 'error' ? '#FECACA' : '#BFDBFE',
          }}
        >
          {syncNotice.text}
        </div>
      )}

      {/* Filter & Pencarian */}
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: 12 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${filter === 'open' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setFilter('open')}
          >
            Siap Terima ({openCount})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${filter === 'processed' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setFilter('processed')}
          >
            Selesai ({processedCount})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${filter === 'all' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setFilter('all')}
          >
            Semua ({rows.length})
          </button>
        </div>

        <div style={{ position: 'relative', minWidth: 210, flex: compact ? 1 : undefined }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--fma-steel-muted)' }} />
          <input
            className="desktop-input"
            style={{ width: '100%', paddingLeft: 30 }}
            placeholder="Cari no. PO / supplier..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Daftar PO Solar */}
      <div className="card" style={{ padding: compact ? 10 : 16 }}>
        {loading ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--fma-steel-muted)' }}>Memuat daftar PO Solar...</div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: 28, textAlign: 'center', color: 'var(--fma-steel-muted)' }}>
            Belum ada PO Solar pada filter ini. Klik <strong>Segarkan PO</strong> untuk menarik dari Accurate Online.
          </div>
        ) : compact ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {filtered.map((po) => {
              const ordered = Number(po.qty_ordered || 0);
              const received = Number(po.qty_received || 0);
              const remaining = Math.max(0, ordered - received);
              const meta = STATUS_META[po.status] || STATUS_META.WAITING;
              const canReceive = po.status === 'WAITING' || po.status === 'PARTIAL';
              return (
                <div key={po.id} style={{ border: '1px solid var(--fma-border)', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontWeight: 900, fontSize: 13 }}>{po.po_number}</span>
                    <span className={`desktop-status-pill ${meta.cls}`}>{meta.label}</span>
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 700 }}>{po.vendor_name || po.vendor_no || '-'}</div>
                  <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>
                    {String(po.trans_date).slice(0, 10)} · {po.description || 'Solar'}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                    <div style={{ fontSize: 12 }}>
                      <strong>{formatRibuan(remaining)} L</strong>{' '}
                      <span style={{ color: 'var(--fma-steel-muted)' }}>/ {formatRibuan(ordered)} L</span>
                    </div>
                    {canReceive ? (
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => handleOpenReceive(po)}>
                        <PackageCheck size={14} /> Receive
                      </button>
                    ) : po.raw_payload?.receive_proof ? (
                      <button type="button" className="btn btn-sm btn-outline" onClick={() => setProofTarget(po)}>
                        <Eye size={14} /> Bukti
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="desktop-table-wrap">
            <table className="desktop-table">
              <thead>
                <tr>
                  <th>Nomor PO</th>
                  <th>Tanggal</th>
                  <th>Supplier</th>
                  <th>Keterangan</th>
                  <th>Qty PO / Sisa</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((po) => {
                  const ordered = Number(po.qty_ordered || 0);
                  const received = Number(po.qty_received || 0);
                  const remaining = Math.max(0, ordered - received);
                  const meta = STATUS_META[po.status] || STATUS_META.WAITING;
                  const canReceive = po.status === 'WAITING' || po.status === 'PARTIAL';
                  return (
                    <tr key={po.id}>
                      <td style={{ fontWeight: 800, whiteSpace: 'nowrap' }}>
                        <div>{po.po_number}</div>
                        {po.last_ri_no && (
                          <div style={{ fontSize: 11, fontWeight: 600, color: '#047857' }}>RI: {po.last_ri_no}</div>
                        )}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>{String(po.trans_date).slice(0, 10)}</td>
                      <td>{po.vendor_name || po.vendor_no || '-'}</td>
                      <td>{po.description || '-'}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <strong>{formatRibuan(ordered)} L</strong>
                        <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>
                          Sisa: {formatRibuan(remaining)} L
                        </div>
                      </td>
                      <td>
                        <span className={`desktop-status-pill ${meta.cls}`}>{meta.label}</span>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {canReceive ? (
                          <button type="button" className="btn btn-sm btn-primary" onClick={() => handleOpenReceive(po)}>
                            <PackageCheck size={14} /> Receive
                          </button>
                        ) : po.raw_payload?.receive_proof ? (
                          <button type="button" className="btn btn-sm btn-outline" onClick={() => setProofTarget(po)}>
                            <Eye size={14} /> Bukti
                          </button>
                        ) : (
                          <span style={{ fontSize: 12, color: 'var(--fma-steel-muted)' }}>Selesai</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Receive Solar */}
      {receiveTarget && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(11, 31, 58, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 14,
            zIndex: 60,
          }}
        >
          <form
            className="card"
            onSubmit={handleConfirmReceive}
            style={{
              width: '100%',
              maxWidth: 460,
              maxHeight: '92vh',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: 16, fontWeight: 900 }}>Konfirmasi Receive Solar</div>
              <button type="button" className="btn btn-sm btn-outline" onClick={() => setReceiveTarget(null)}>
                <X size={15} />
              </button>
            </div>
            <div style={{ background: '#F4F7FA', border: '1px solid #D8E2EE', borderRadius: 10, padding: 10, fontSize: 12 }}>
              <div><strong>No. PO (Match):</strong> {receiveTarget.po_number}</div>
              <div><strong>Supplier:</strong> {receiveTarget.vendor_name || receiveTarget.vendor_no || '-'}</div>
              <div>
                <strong>Sisa PO:</strong>{' '}
                {formatRibuan(Math.max(0, Number(receiveTarget.qty_ordered || 0) - Number(receiveTarget.qty_received || 0)))} L
              </div>
            </div>
            <div>
              <label className="desktop-field-label">Gudang / Tangki Tujuan</label>
              <select
                className="desktop-input"
                style={{ width: '100%' }}
                value={receiveWarehouseId}
                onChange={(e) => setReceiveWarehouseId(e.target.value)}
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label className="desktop-field-label">Liter Aktual Masuk</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  className="desktop-input"
                  style={{ width: '100%' }}
                  value={receiveQty}
                  onChange={(e) => setReceiveQty(e.target.value)}
                />
              </div>
              <div>
                <label className="desktop-field-label">Tanggal Terima</label>
                <input
                  type="date"
                  required
                  className="desktop-input"
                  style={{ width: '100%' }}
                  value={receiveDate}
                  onChange={(e) => setReceiveDate(e.target.value)}
                />
              </div>
            </div>

            {/* 1. No. Surat Jalan (Wajib) */}
            <div>
              <label className="desktop-field-label">No. Surat Jalan *</label>
              <input
                className="desktop-input"
                style={{ width: '100%' }}
                required
                placeholder="Mis. SJ-2026-00123"
                value={deliveryNoteNo}
                onChange={(e) => setDeliveryNoteNo(e.target.value)}
              />
            </div>

            {/* 2. Foto Surat Jalan (Wajib — buka kamera langsung di HP) */}
            <div>
              <label className="desktop-field-label">Foto Surat Jalan *</label>
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                style={{ display: 'none' }}
                onChange={handlePhotoChange}
              />
              {deliveryNotePhoto ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <img
                    src={deliveryNotePhoto}
                    alt="Foto Surat Jalan"
                    style={{
                      width: '100%',
                      maxHeight: 190,
                      objectFit: 'cover',
                      borderRadius: 10,
                      border: '1px solid #CBD5E1',
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-outline"
                    onClick={() => cameraInputRef.current?.click()}
                  >
                    <Camera size={14} /> Ambil Ulang Foto Surat Jalan
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={photoBusy}
                  style={{
                    width: '100%',
                    padding: '16px 12px',
                    borderRadius: 10,
                    border: '1.5px dashed #0F294A',
                    background: '#F4F7FA',
                    color: '#0F294A',
                    fontWeight: 800,
                    fontSize: 13,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    cursor: 'pointer',
                  }}
                >
                  <Camera size={18} /> {photoBusy ? 'Memproses foto...' : 'Ambil Foto Surat Jalan'}
                </button>
              )}
            </div>

            {/* 3. Tanda Tangan Penerima (Wajib) */}
            <div>
              <label className="desktop-field-label">Tanda Tangan Penerima *</label>
              <SignaturePad value={receiverSignature} onChange={setReceiverSignature} height={130} />
            </div>

            {/* Catatan Tambahan */}
            <div>
              <label className="desktop-field-label">Catatan / No. Truk (Opsional)</label>
              <input
                className="desktop-input"
                style={{ width: '100%' }}
                placeholder="Mis. Truk B 1234 XX / segel utuh"
                value={receiveNotes}
                onChange={(e) => setReceiveNotes(e.target.value)}
              />
            </div>

            {/* Checklist Syarat Kunci Tombol */}
            <div
              style={{
                background: canConfirmReceive ? '#ECFDF5' : '#F8FAFC',
                border: `1px solid ${canConfirmReceive ? '#A7F3D0' : '#E2E8F0'}`,
                borderRadius: 10,
                padding: '8px 10px',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                fontSize: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: hasSjNo ? '#047857' : '#64748B', fontWeight: 700 }}>
                {hasSjNo ? <CheckCircle2 size={14} /> : <Circle size={14} />} No. Surat Jalan diisi
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: hasSjPhoto ? '#047857' : '#64748B', fontWeight: 700 }}>
                {hasSjPhoto ? <CheckCircle2 size={14} /> : <Circle size={14} />} Foto Surat Jalan dilampirkan
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: hasSignature ? '#047857' : '#64748B', fontWeight: 700 }}>
                {hasSignature ? <CheckCircle2 size={14} /> : <Circle size={14} />} Tanda Tangan Penerima terisi
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button type="button" className="btn btn-sm btn-outline" onClick={() => setReceiveTarget(null)}>
                Batal
              </button>
              <button
                type="submit"
                className="btn btn-sm btn-primary"
                disabled={!canConfirmReceive}
                style={!canConfirmReceive ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
              >
                <PackageCheck size={15} /> {receiving ? 'Mengirim ke Accurate...' : 'Konfirmasi Receive'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Lihat Bukti Terima (SJ + TTD) */}
      {proofTarget && proofTarget.raw_payload?.receive_proof && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(11, 31, 58, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 14,
            zIndex: 60,
          }}
        >
          <div
            className="card"
            style={{ width: '100%', maxWidth: 460, maxHeight: '90vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: 16, fontWeight: 900 }}>Bukti Terima Solar</div>
              <button type="button" className="btn btn-sm btn-outline" onClick={() => setProofTarget(null)}>
                <X size={15} />
              </button>
            </div>
            <div style={{ fontSize: 12, background: '#F4F7FA', border: '1px solid #D8E2EE', borderRadius: 10, padding: 10 }}>
              <div><strong>No. PO:</strong> {proofTarget.po_number}</div>
              <div><strong>No. RI:</strong> {proofTarget.last_ri_no || '-'}</div>
              <div><strong>No. Surat Jalan:</strong> {proofTarget.raw_payload.receive_proof.delivery_note_no || '-'}</div>
              {proofTarget.raw_payload.receive_proof.notes && (
                <div><strong>Catatan:</strong> {proofTarget.raw_payload.receive_proof.notes}</div>
              )}
            </div>
            {proofTarget.raw_payload.receive_proof.delivery_note_photo && (
              <div>
                <div className="desktop-field-label">Foto Surat Jalan</div>
                <img
                  src={proofTarget.raw_payload.receive_proof.delivery_note_photo}
                  alt="Bukti Surat Jalan"
                  style={{ width: '100%', borderRadius: 10, border: '1px solid #CBD5E1' }}
                />
              </div>
            )}
            {proofTarget.raw_payload.receive_proof.receiver_signature && (
              <div>
                <div className="desktop-field-label">Tanda Tangan Penerima</div>
                <img
                  src={proofTarget.raw_payload.receive_proof.receiver_signature}
                  alt="Tanda Tangan Penerima"
                  style={{ width: '100%', maxHeight: 140, objectFit: 'contain', background: '#FFFFFF', borderRadius: 10, border: '1px solid #CBD5E1' }}
                />
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  );
}
