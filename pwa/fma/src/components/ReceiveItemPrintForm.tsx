import { useMemo } from 'react';
import { Printer, X } from 'lucide-react';
import type { ApiPurchaseOrder } from '../api/fmaApi';
import { formatRibuan } from '../domain/kalkulasi';

interface ReceiveItemPrintFormProps {
  po: ApiPurchaseOrder;
  onClose: () => void;
}

const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];

function formatTanggalIndo(isoOrDate?: string | null): string {
  if (!isoOrDate) return '-';
  const d = new Date(isoOrDate.length === 10 ? `${isoOrDate}T05:00:00Z` : isoOrDate);
  if (Number.isNaN(d.getTime())) return String(isoOrDate);
  const wib = new Date(d.getTime() + 7 * 3600 * 1000);
  const dd = String(wib.getUTCDate()).padStart(2, '0');
  const mon = BULAN_PENDEK[wib.getUTCMonth()];
  const yyyy = wib.getUTCFullYear();
  return `${dd} ${mon} ${yyyy}`;
}

function formatTanggalSlash(isoOrDate?: string | null): string {
  if (!isoOrDate) return '';
  const d = new Date(isoOrDate.length === 10 ? `${isoOrDate}T05:00:00Z` : isoOrDate);
  if (Number.isNaN(d.getTime())) return '';
  const wib = new Date(d.getTime() + 7 * 3600 * 1000);
  const dd = String(wib.getUTCDate()).padStart(2, '0');
  const mm = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = wib.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function esc(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function ReceiveItemPrintForm({ po, onClose }: ReceiveItemPrintFormProps) {
  const proof = po.raw_payload?.receive_proof;
  const qty = Number(po.qty_received || po.qty_ordered || 0);
  const siteLabel = proof?.warehouse_name ? `Site ${proof.warehouse_name}` : 'Site BUPR';
  const tglDokumen = formatTanggalIndo(proof?.received_at || po.last_received_at || po.trans_date);
  const tglTtd = formatTanggalSlash(proof?.received_at || po.last_received_at || po.trans_date);
  const hasPhoto = Boolean(proof?.delivery_note_photo);
  const totalPages = hasPhoto ? 2 : 1;

  const tableItems = useMemo(() => {
    const rawItems = Array.isArray(po.raw_payload?.items) ? po.raw_payload.items : [];
    const targetNo = String(po.item_no || '100001').toUpperCase();
    if (rawItems.length === 0) {
      return [
        {
          item_no: po.item_no || '100001',
          item_name: 'Fuel (site)',
          quantity: qty,
          unit_name: 'PCS',
        },
      ];
    }
    return rawItems.map((it) => ({
      item_no: it.item_no || '-',
      item_name: it.item_name || it.item_no || '-',
      quantity: String(it.item_no || '').toUpperCase() === targetNo ? qty : Number(it.quantity || 0),
      unit_name: it.unit_name || 'PCS',
    }));
  }, [po.raw_payload?.items, po.item_no, qty]);

  const descriptionLines = useMemo(() => {
    const lines: string[] = [];
    if (po.description) lines.push(po.description);
    if (proof?.delivery_note_no) lines.push(`No. Surat Jalan: ${proof.delivery_note_no}`);
    if (proof?.notes) lines.push(proof.notes);
    return lines;
  }, [po.description, proof?.delivery_note_no, proof?.notes]);

  const handlePrint = () => {
    const logoUrl = `${window.location.origin}/logo-ska.jpg`;
    const descHtml = descriptionLines.map((l) => `<div>${esc(l)}</div>`).join('');
    const itemsRowsHtml = tableItems
      .map(
        (it, idx) => `
        <tr${idx === tableItems.length - 1 ? ' class="last"' : ''}>
          <td>${esc(it.item_no)}</td>
          <td>${esc(it.item_name)}</td>
          <td class="num">${esc(formatRibuan(it.quantity))}</td>
          <td>${esc(it.unit_name)}</td>
        </tr>`
      )
      .join('');
    const sigHtml = proof?.receiver_signature
      ? `<img src="${proof.receiver_signature}" alt="TTD" style="max-height:76px;max-width:100%;object-fit:contain;display:block;margin:0 auto 2px;" />`
      : '';
    const photoPageHtml = hasPhoto
      ? `
        <div class="page page-break">
          <div style="font-size:13px;font-weight:700;border-bottom:1.5px solid #000;padding-bottom:6px;margin-bottom:14px;">
            Lampiran Foto Surat Jalan — ${esc(po.last_ri_no || po.po_number)}
          </div>
          <div style="font-size:11px;margin-bottom:10px;color:#333;">
            No. PO: <strong>${esc(po.po_number)}</strong> &nbsp;|&nbsp;
            No. Surat Jalan: <strong>${esc(proof?.delivery_note_no || '-')}</strong> &nbsp;|&nbsp;
            Tanggal: <strong>${esc(tglDokumen)}</strong>
          </div>
          <div style="border:1px solid #cbd5e1;padding:8px;text-align:center;">
            <img src="${proof?.delivery_note_photo || ''}" alt="Foto Surat Jalan" style="max-width:100%;max-height:230mm;object-fit:contain;" />
          </div>
          <div class="footer">Halaman 2 dari ${totalPages}</div>
        </div>
      `
      : '';

    const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Penerimaan Barang - ${esc(po.last_ri_no || po.po_number)}</title>
  <style>
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: Arial, Helvetica, sans-serif;
      color: #000;
      background: #fff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .page {
      width: 100%;
      min-height: 296mm;
      position: relative;
      padding: 14mm 14mm 20mm;
    }
    .page-break { page-break-before: always; }
    .kop {
      display: flex;
      align-items: flex-start;
      gap: 24px;
      margin-bottom: 22px;
    }
    .kop img { width: 145px; height: auto; display: block; }
    .kop-title { font-size: 20px; font-weight: 700; margin: 0 0 4px; letter-spacing: 0.01em; }
    .kop-addr { font-size: 11px; line-height: 1.4; }
    .meta-row {
      display: grid;
      grid-template-columns: 42% 1fr 42%;
      gap: 0;
      margin-bottom: 14px;
      align-items: start;
    }
    .top-rule { border-top: 1.5px solid #000; }
    .kepada-label { font-size: 11px; font-weight: 700; padding: 4px 0 3px; }
    .gray-box {
      background: #DFE3E8;
      padding: 8px 10px;
      font-size: 11px;
      line-height: 1.55;
      min-height: 68px;
    }
    .doc-title {
      font-size: 22px;
      font-weight: 400;
      padding: 2px 0 3px;
      border-bottom: 1.5px solid #000;
    }
    .doc-meta td {
      font-size: 11px;
      padding: 2px 4px 2px 0;
      vertical-align: top;
    }
    table.items {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
    }
    table.items thead th {
      background: #0D3559;
      color: #fff;
      font-size: 11px;
      font-weight: 400;
      padding: 9px 10px;
      text-align: left;
    }
    table.items thead th.num { text-align: right; }
    table.items tbody td {
      font-size: 11px;
      padding: 8px 10px 4px;
      vertical-align: top;
    }
    table.items tbody td.num { text-align: right; }
    table.items tbody tr.last td {
      border-bottom: 1.5px solid #000;
      padding-bottom: 12px;
    }
    .bottom-row {
      display: grid;
      grid-template-columns: 38% 1fr 27% 4% 27%;
      margin-top: 10px;
      align-items: start;
    }
    .ket-head {
      font-size: 11px;
      padding: 3px 0;
      border-top: 1.5px solid #000;
      border-bottom: 1.5px solid #000;
      margin-bottom: 6px;
    }
    .ket-body {
      font-size: 11px;
      line-height: 1.45;
      min-height: 78px;
    }
    .dashed-line {
      border-top: 1px dashed #333;
      margin-top: 12px;
    }
    .sig-col { text-align: center; }
    .sig-label { font-size: 11px; margin-bottom: 6px; }
    .sig-space {
      height: 82px;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      align-items: center;
    }
    .sig-name { font-size: 10.5px; font-weight: 700; margin-bottom: 2px; }
    .sig-line {
      border-top: 1.5px solid #000;
      text-align: left;
      font-size: 11px;
      padding-top: 3px;
    }
    .footer {
      position: absolute;
      right: 14mm;
      bottom: 12mm;
      font-size: 11px;
      font-style: italic;
    }
  </style>
</head>
<body>
  <div class="page">
    <div class="kop">
      <img src="${logoUrl}" alt="PT San Kawan Abadi" />
      <div>
        <div class="kop-title">PT. SAN KAWAN ABADI</div>
        <div class="kop-addr">
          Jl Bougenville Blok UI/01 - Griya Loka Sektor 1.2, Desa/Kelurahan<br/>
          Serpong, Kec. Serpong, Kota Tangerang Selatan, Provinsi Banten,<br/>
          Kode Pos: 15318<br/>
          Kota Tangerang Selatan Banten 15318<br/>
          Indonesia
        </div>
      </div>
    </div>

    <div class="meta-row">
      <div class="top-rule">
        <div class="kepada-label">Kepada</div>
        <div class="gray-box">
          <div>${esc(po.vendor_name || po.vendor_no || '-')}</div>
          <div>${esc(siteLabel)}</div>
        </div>
      </div>
      <div></div>
      <div class="top-rule">
        <div class="doc-title">Penerimaan Barang</div>
        <div class="gray-box">
          <table class="doc-meta" style="width:100%;border-collapse:collapse;">
            <tr><td style="width:78px;">No. Form #</td><td style="width:10px;">:</td><td>${esc(po.last_ri_no || '-')}</td></tr>
            <tr><td>No. Faktur #</td><td>:</td><td>${esc(po.po_number)}</td></tr>
            <tr><td>Tanggal</td><td>:</td><td>${esc(tglDokumen)}</td></tr>
          </table>
        </div>
      </div>
    </div>

    <table class="items">
      <thead>
        <tr>
          <th style="width:24%;">Kode Barang</th>
          <th style="width:46%;">Nama Barang</th>
          <th class="num" style="width:16%;">Kts.</th>
          <th style="width:14%;">Satuan</th>
        </tr>
      </thead>
      <tbody>
        ${itemsRowsHtml}
      </tbody>
    </table>

    <div class="bottom-row">
      <div>
        <div class="ket-head">Keterangan</div>
        <div class="ket-body">${descHtml || '&nbsp;'}</div>
        <div class="dashed-line"></div>
      </div>
      <div></div>
      <div class="sig-col">
        <div class="sig-label">Diterima Oleh,</div>
        <div class="sig-space">
          ${sigHtml}
          ${proof?.received_by_name ? `<div class="sig-name">${esc(proof.received_by_name)}</div>` : ''}
        </div>
        <div class="sig-line">Tgl. ${esc(tglTtd)}</div>
      </div>
      <div></div>
      <div class="sig-col">
        <div class="sig-label">Disetujui Oleh,</div>
        <div class="sig-space"></div>
        <div class="sig-line">Tgl.</div>
      </div>
    </div>

    <div class="footer">Halaman 1 dari ${totalPages}</div>
  </div>
  ${photoPageHtml}
  <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 250); };</script>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=900,height=900');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
    } else {
      window.print();
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(11, 31, 58, 0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 12,
        zIndex: 70,
      }}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: 820,
          maxHeight: '94vh',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          padding: 14,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 15, fontWeight: 900 }}>Form Penerimaan Barang — PT. SAN KAWAN ABADI</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm btn-primary" onClick={handlePrint}>
              <Printer size={15} /> Cetak / Simpan PDF
            </button>
            <button type="button" className="btn btn-sm btn-outline" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Preview Kertas A4 1:1 */}
        <div
          style={{
            background: '#FFFFFF',
            color: '#000000',
            border: '1px solid #CBD5E1',
            borderRadius: 6,
            padding: '24px 26px',
            fontFamily: 'Arial, Helvetica, sans-serif',
            boxShadow: '0 4px 16px rgba(15, 23, 42, 0.08)',
          }}
        >
          {/* Kop */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 22, marginBottom: 20, flexWrap: 'wrap' }}>
            <img src="/logo-ska.jpg" alt="PT San Kawan Abadi" style={{ width: 132, height: 'auto', display: 'block' }} />
            <div style={{ flex: 1, minWidth: 220 }}>
              <div style={{ fontSize: 19, fontWeight: 700, marginBottom: 4 }}>PT. SAN KAWAN ABADI</div>
              <div style={{ fontSize: 11, lineHeight: 1.4 }}>
                Jl Bougenville Blok UI/01 - Griya Loka Sektor 1.2, Desa/Kelurahan
                <br />
                Serpong, Kec. Serpong, Kota Tangerang Selatan, Provinsi Banten,
                <br />
                Kode Pos: 15318
                <br />
                Kota Tangerang Selatan Banten 15318
                <br />
                Indonesia
              </div>
            </div>
          </div>

          {/* Info 2 Kolom */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 24, marginBottom: 14 }}>
            <div style={{ borderTop: '1.5px solid #000' }}>
              <div style={{ fontSize: 11, fontWeight: 700, padding: '4px 0 3px' }}>Kepada</div>
              <div style={{ background: '#DFE3E8', padding: '8px 10px', fontSize: 11, lineHeight: 1.55, minHeight: 68 }}>
                <div>{po.vendor_name || po.vendor_no || '-'}</div>
                <div>{siteLabel}</div>
              </div>
            </div>
            <div style={{ borderTop: '1.5px solid #000' }}>
              <div style={{ fontSize: 20, fontWeight: 400, padding: '2px 0 3px', borderBottom: '1.5px solid #000' }}>
                Penerimaan Barang
              </div>
              <div style={{ background: '#DFE3E8', padding: '8px 10px', fontSize: 11, lineHeight: 1.55, minHeight: 68 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <tbody>
                    <tr>
                      <td style={{ width: 78 }}>No. Form #</td>
                      <td style={{ width: 10 }}>:</td>
                      <td>{po.last_ri_no || '-'}</td>
                    </tr>
                    <tr>
                      <td>No. Faktur #</td>
                      <td>:</td>
                      <td>{po.po_number}</td>
                    </tr>
                    <tr>
                      <td>Tanggal</td>
                      <td>:</td>
                      <td>{tglDokumen}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Tabel Barang */}
          <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 16 }}>
            <thead>
              <tr style={{ background: '#0D3559', color: '#FFFFFF' }}>
                <th style={{ fontSize: 11, fontWeight: 400, padding: '8px 10px', textAlign: 'left', width: '24%' }}>Kode Barang</th>
                <th style={{ fontSize: 11, fontWeight: 400, padding: '8px 10px', textAlign: 'left', width: '46%' }}>Nama Barang</th>
                <th style={{ fontSize: 11, fontWeight: 400, padding: '8px 10px', textAlign: 'right', width: '16%' }}>Kts.</th>
                <th style={{ fontSize: 11, fontWeight: 400, padding: '8px 10px', textAlign: 'left', width: '14%' }}>Satuan</th>
              </tr>
            </thead>
            <tbody>
              {tableItems.map((it, idx) => {
                const isLast = idx === tableItems.length - 1;
                const cellStyle: React.CSSProperties = {
                  fontSize: 11,
                  padding: isLast ? '6px 10px 12px' : '7px 10px 3px',
                  borderBottom: isLast ? '1.5px solid #000' : 'none',
                };
                return (
                  <tr key={`${it.item_no}-${idx}`}>
                    <td style={cellStyle}>{it.item_no}</td>
                    <td style={cellStyle}>{it.item_name}</td>
                    <td style={{ ...cellStyle, textAlign: 'right' }}>{formatRibuan(it.quantity)}</td>
                    <td style={cellStyle}>{it.unit_name}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Keterangan & Tanda Tangan */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 18, alignItems: 'start' }}>
            <div>
              <div style={{ fontSize: 11, padding: '3px 0', borderTop: '1.5px solid #000', borderBottom: '1.5px solid #000', marginBottom: 6 }}>
                Keterangan
              </div>
              <div style={{ fontSize: 11, lineHeight: 1.45, minHeight: 72 }}>
                {descriptionLines.map((l, idx) => (
                  <div key={idx}>{l}</div>
                ))}
              </div>
              <div style={{ borderTop: '1px dashed #333', marginTop: 10 }} />
            </div>

            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 11, marginBottom: 4 }}>Diterima Oleh,</div>
              <div style={{ height: 80, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center' }}>
                {proof?.receiver_signature && (
                  <img
                    src={proof.receiver_signature}
                    alt="Tanda Tangan Penerima"
                    style={{ maxHeight: 68, maxWidth: '100%', objectFit: 'contain' }}
                  />
                )}
                {proof?.received_by_name && (
                  <div style={{ fontSize: 10.5, fontWeight: 700, marginBottom: 2 }}>{proof.received_by_name}</div>
                )}
              </div>
              <div style={{ borderTop: '1.5px solid #000', textAlign: 'left', fontSize: 11, paddingTop: 3 }}>
                Tgl. {tglTtd}
              </div>
            </div>

            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 11, marginBottom: 4 }}>Disetujui Oleh,</div>
              <div style={{ height: 80 }} />
              <div style={{ borderTop: '1.5px solid #000', textAlign: 'left', fontSize: 11, paddingTop: 3 }}>
                Tgl.
              </div>
            </div>
          </div>

          <div style={{ textAlign: 'right', fontSize: 11, fontStyle: 'italic', marginTop: 22 }}>
            Halaman 1 dari {totalPages}
          </div>
        </div>

        {/* Preview Lampiran Foto Surat Jalan */}
        {proof?.delivery_note_photo && (
          <div style={{ border: '1px solid #CBD5E1', borderRadius: 6, padding: 12, background: '#F8FAFC' }}>
            <div style={{ fontSize: 12, fontWeight: 800, marginBottom: 8 }}>
              Lampiran Foto Surat Jalan (Halaman 2 saat cetak)
            </div>
            <img
              src={proof.delivery_note_photo}
              alt="Bukti Surat Jalan"
              style={{ width: '100%', maxHeight: 340, objectFit: 'contain', borderRadius: 6, background: '#FFF' }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
