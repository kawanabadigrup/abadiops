import { useMemo, useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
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

  const [downloading, setDownloading] = useState(false);

  const loadImageAsDataUrl = async (src: string): Promise<{ dataUrl: string; width: number; height: number } | null> => {
    try {
      let dataUrl = src;
      if (!src.startsWith('data:')) {
        const res = await fetch(src);
        if (!res.ok) return null;
        const blob = await res.blob();
        dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Gagal membaca gambar'));
          reader.readAsDataURL(blob);
        });
      }
      const dims = await new Promise<{ width: number; height: number }>((resolve) => {
        const img = new Image();
        img.onload = () => resolve({ width: img.naturalWidth || 1, height: img.naturalHeight || 1 });
        img.onerror = () => resolve({ width: 1, height: 1 });
        img.src = dataUrl;
      });
      return { dataUrl, ...dims };
    } catch {
      return null;
    }
  };

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = 210;
      const m = 14;
      const contentW = pageW - m * 2; // 182mm

      // Kop: Logo SKA + Nama PT & Alamat
      const logoImg = await loadImageAsDataUrl('/logo-ska.jpg');
      if (logoImg) {
        const logoW = 36;
        const logoH = (logoImg.height / logoImg.width) * logoW;
        doc.addImage(logoImg.dataUrl, 'JPEG', m, 13, logoW, logoH);
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(17);
      doc.setTextColor(0, 0, 0);
      doc.text('PT. SAN KAWAN ABADI', m + 54, 19);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      const addrLines = [
        'Jl Bougenville Blok UI/01 - Griya Loka Sektor 1.2, Desa/Kelurahan',
        'Serpong, Kec. Serpong, Kota Tangerang Selatan, Provinsi Banten,',
        'Kode Pos: 15318',
        'Kota Tangerang Selatan Banten 15318',
        'Indonesia',
      ];
      doc.text(addrLines, m + 54, 24.5, { lineHeightFactor: 1.38 });

      // Baris info 2 kolom (Kepada & Penerimaan Barang)
      let y = 46;
      const colW = 76;
      const rightX = pageW - m - colW;

      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.5);
      doc.line(m, y, m + colW, y);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text('Kepada', m, y + 4.5);
      doc.setFillColor(223, 227, 232);
      doc.rect(m, y + 6.5, colW, 20, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(doc.splitTextToSize(po.vendor_name || po.vendor_no || '-', colW - 6), m + 3, y + 12);
      doc.text(siteLabel, m + 3, y + 18.5);

      doc.line(rightX, y, rightX + colW, y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(16);
      doc.text('Penerimaan Barang', rightX, y + 6.8);
      doc.line(rightX, y + 8.5, rightX + colW, y + 8.5);
      doc.setFillColor(223, 227, 232);
      doc.rect(rightX, y + 9.5, colW, 19, 'F');
      doc.setFontSize(8.5);
      const metaRows: Array<[string, string]> = [
        ['No. Form #', po.last_ri_no || '-'],
        ['No. Faktur #', po.po_number],
        ['Tanggal', tglDokumen],
      ];
      metaRows.forEach(([k, v], i) => {
        const my = y + 14.5 + i * 5.2;
        doc.text(k, rightX + 3, my);
        doc.text(':', rightX + 23, my);
        doc.text(v, rightX + 26, my);
      });

      // Tabel Barang
      y = 80;
      const cKode = m;
      const cNama = m + 42;
      const cKts = m + contentW - 28;
      const cSat = m + contentW - 24;

      doc.setFillColor(13, 53, 89); // #0D3559
      doc.rect(m, y, contentW, 8.5, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.text('Kode Barang', cKode + 2.5, y + 5.6);
      doc.text('Nama Barang', cNama, y + 5.6);
      doc.text('Kts.', cKts, y + 5.6, { align: 'right' });
      doc.text('Satuan', cSat, y + 5.6);

      y += 8.5;
      doc.setTextColor(0, 0, 0);
      doc.setFontSize(8.8);
      tableItems.forEach((it) => {
        y += 6.2;
        doc.text(String(it.item_no), cKode + 2.5, y);
        doc.text(doc.splitTextToSize(String(it.item_name), 78), cNama, y);
        doc.text(formatRibuan(it.quantity), cKts, y, { align: 'right' });
        doc.text(String(it.unit_name), cSat, y);
      });
      y += 4;
      doc.setLineWidth(0.5);
      doc.line(m, y, m + contentW, y);

      // Keterangan & Tanda Tangan
      y += 5;
      const ketW = 68;
      const sig1X = m + 82;
      const sig2X = m + 135;
      const sigW = 47;

      doc.line(m, y, m + ketW, y);
      doc.setFontSize(8.8);
      doc.text('Keterangan', m, y + 4.3);
      doc.line(m, y + 6, m + ketW, y + 6);
      const wrappedDesc = descriptionLines.flatMap((l) => doc.splitTextToSize(l, ketW));
      if (wrappedDesc.length > 0) {
        doc.text(wrappedDesc, m, y + 10.8, { lineHeightFactor: 1.38 });
      }
      const lineY = y + 36;
      doc.setLineDashPattern([1.5, 1.5], 0);
      doc.line(m, lineY, m + ketW, lineY);
      doc.setLineDashPattern([], 0);

      // Diterima Oleh,
      doc.text('Diterima Oleh,', sig1X + sigW / 2, y + 4.3, { align: 'center' });
      if (proof?.receiver_signature) {
        const sigImg = await loadImageAsDataUrl(proof.receiver_signature);
        if (sigImg) {
          const maxW = sigW - 6;
          const maxH = 22;
          const ratio = Math.min(maxW / sigImg.width, maxH / sigImg.height);
          const sw = sigImg.width * ratio;
          const sh = sigImg.height * ratio;
          const sy = proof?.received_by_name ? lineY - sh - 6 : lineY - sh - 2;
          doc.addImage(sigImg.dataUrl, 'PNG', sig1X + (sigW - sw) / 2, sy, sw, sh);
        }
      }
      if (proof?.received_by_name) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.3);
        doc.text(proof.received_by_name, sig1X + sigW / 2, lineY - 2, { align: 'center' });
        doc.setFont('helvetica', 'normal');
      }
      doc.setLineWidth(0.5);
      doc.line(sig1X, lineY, sig1X + sigW, lineY);
      doc.setFontSize(8.6);
      doc.text(`Tgl. ${tglTtd}`, sig1X, lineY + 4.4);

      // Disetujui Oleh,
      doc.text('Disetujui Oleh,', sig2X + sigW / 2, y + 4.3, { align: 'center' });
      doc.line(sig2X, lineY, sig2X + sigW, lineY);
      doc.text('Tgl.', sig2X, lineY + 4.4);

      // Footer Halaman 1
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.5);
      doc.text(`Halaman 1 dari ${totalPages}`, pageW - m, 285, { align: 'right' });

      // Halaman 2: Lampiran Foto Surat Jalan
      if (hasPhoto && proof?.delivery_note_photo) {
        doc.addPage('a4', 'portrait');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text(`Lampiran Foto Surat Jalan - ${po.last_ri_no || po.po_number}`, m, 18);
        doc.setLineWidth(0.5);
        doc.line(m, 20.5, pageW - m, 20.5);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.text(
          `No. PO: ${po.po_number}   |   No. Surat Jalan: ${proof.delivery_note_no || '-'}   |   Tanggal: ${tglDokumen}`,
          m,
          26.5
        );
        const photoImg = await loadImageAsDataUrl(proof.delivery_note_photo);
        if (photoImg) {
          const maxW = contentW;
          const maxH = 232;
          const ratio = Math.min(maxW / photoImg.width, maxH / photoImg.height);
          const pw = photoImg.width * ratio;
          const ph = photoImg.height * ratio;
          const fmt = photoImg.dataUrl.includes('image/png') ? 'PNG' : 'JPEG';
          doc.addImage(photoImg.dataUrl, fmt, m + (contentW - pw) / 2, 32, pw, ph);
        }
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(8.5);
        doc.text(`Halaman 2 dari ${totalPages}`, pageW - m, 285, { align: 'right' });
      }

      const safeId = String(po.last_ri_no || po.po_number || 'RI')
        .replace(/[^A-Za-z0-9._-]+/g, '-')
        .replace(/-+/g, '-');
      doc.save(`Penerimaan-Barang-${safeId}.pdf`);
    } finally {
      setDownloading(false);
    }
  };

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
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={downloading}
              onClick={handleDownloadPdf}
            >
              <Download size={15} /> {downloading ? 'Menyiapkan PDF...' : 'Unduh PDF'}
            </button>
            <button type="button" className="btn btn-sm btn-outline" onClick={handlePrint}>
              <Printer size={15} /> Cetak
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
