// Halaman web GAS asli yang disajikan Worker (MAR Web): pengganti pustaka google.script di peramban, dan
// penyisipannya ke HTML hasil doGet. Di GAS, halaman berjalan di iframe Google yang sudah membawa google.script;
// di sini halaman disajikan langsung, jadi google.script disisipkan sebelum skrip halaman mana pun.
//
// KONTEKS HANDOVER:
// - Propagasi token menjaga agar klik menu /web?page=... tidak melempar pengguna kembali ke layar login.
// - CSS_RESPONSIF_WEB menyatukan perbaikan responsif kartu approval/approved di HP untuk semua rumah MAR.
// - Menu navigasi "Teknis" (?page=teknis), "Koreksi HM" (?page=hm), dan "Koreksi KM" (?page=km) sengaja
//   disembunyikan lewat CSS (bukan dihapus route backend-nya) agar mudah diaktifkan kembali bila dibutuhkan.

// google.script.run.withSuccessHandler(f).withFailureHandler(g).withUserObject(o).namaFungsi(...args)
// dikirim ke POST <urlRun> sebagai {fn, args}; jawabannya {ok, hasil} atau {ok: false, error}.
export function skripGoogleScript(urlRun, labelSite = '', opsi = {}) {
  const activeSite = (opsi && opsi.activeSite) || '';
  return `<script>
(function () {
  var URL_RUN = ${JSON.stringify(urlRun)};
  window.ABADI_ACTIVE_SITE = window.ABADI_ACTIVE_SITE || ${JSON.stringify(activeSite)};
  window.ABADI_WO_SITES = window.ABADI_WO_SITES || {};
  function pelari(sukses, gagal, objek) {
    return new Proxy({}, { get: function (_, nama) {
      if (typeof nama !== 'string') return undefined;
      if (nama === 'withSuccessHandler') return function (f) { return pelari(f, gagal, objek); };
      if (nama === 'withFailureHandler') return function (g) { return pelari(sukses, g, objek); };
      if (nama === 'withUserObject') return function (o) { return pelari(sukses, gagal, o); };
      return function () {
        var args = Array.prototype.slice.call(arguments);
        var woSites = window.ABADI_WO_SITES || {};
        var woId = (args[0] && typeof args[0] === 'object' && args[0].wo_id) ? args[0].wo_id
          : (typeof args[0] === 'string' && woSites[args[0]] ? args[0] : '');
        var targetSite = (woId && woSites[woId]) || window.ABADI_ACTIVE_SITE || '';
        var payload = targetSite ? { fn: nama, args: args, site: targetSite } : { fn: nama, args: args };
        fetch(URL_RUN, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) })
          .then(function (r) { return r.json(); })
          .then(function (j) {
            if (j && j.ok) { if (sukses) sukses(j.hasil, objek); }
            else { var e = new Error((j && j.error) || 'Gagal memanggil server'); e.name = 'ScriptError'; if (gagal) gagal(e, objek); }
          })
          .catch(function (err) { if (gagal) gagal(err, objek); });
      };
    } });
  }
  window.google = window.google || {};
  google.script = google.script || {};
  google.script.run = pelari(null, null, undefined);
  google.script.host = { origin: location.origin, close: function () {}, setHeight: function () {}, setWidth: function () {}, editor: { focus: function () {} } };
  google.script.url = { getLocation: function (cb) {
    var p = {}, ps = {};
    new URLSearchParams(location.search).forEach(function (v, k) { if (!(k in p)) p[k] = v; (ps[k] = ps[k] || []).push(v); });
    cb({ hash: location.hash.replace(/^#/, ''), parameter: p, parameters: ps });
  } };
  google.script.history = { push: function () {}, replace: function () {}, setChangeHandler: function () {} };

  // ── Penanda Nama Site di Nav Brand ──
  var SITE_LABEL = ${JSON.stringify(labelSite || '')};
  if (SITE_LABEL) {
    function pasangLabelSite() {
      var nb = document.querySelector('.nav-brand');
      if (nb && !nb.querySelector('.site-label-badge') && nb.textContent.indexOf(SITE_LABEL) === -1) {
        var sp = document.createElement('span');
        sp.className = 'site-label-badge';
        sp.style.cssText = 'margin-left: 8px; padding: 2px 8px; font-size: 0.75em; font-weight: 700; border-radius: 6px; background: rgba(0,0,0,0.07); border: 1px solid rgba(0,0,0,0.08); vertical-align: middle; display: inline-block; letter-spacing: 0.4px; color: inherit;';
        sp.textContent = SITE_LABEL;
        nb.appendChild(sp);
      }
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', pasangLabelSite);
    } else {
      pasangLabelSite();
    }
  }

  // ── Penjaga Tautan Menu MAR Web ──
  // Di GAS asli, template menu memakai a[href*="/macros/s/"] untuk menempelkan token ke URL tujuan.
  // Di Worker, alamatnya adalah /web, sehingga selector /macros/s/ tidak menangkap tautan menu.
  // Skrip ini memastikan setiap navigasi /web atau ?page= tetap membawa token aktif.
  function ambilTokenAktif() {
    try {
      var sp = new URLSearchParams(location.search);
      var t = sp.get('token');
      if (t) return t;
      var pasangan = (document.cookie || '').split(';');
      for (var i = 0; i < pasangan.length; i++) {
        var p = pasangan[i].trim();
        if (p.indexOf('abadiops_token=') === 0) return decodeURIComponent(p.substring(15));
      }
      if (typeof PAGE_TOKEN !== 'undefined' && PAGE_TOKEN) return PAGE_TOKEN;
    } catch (_) {}
    return '';
  }
  function tambahkanParamTautan(h, tok) {
    var out = h;
    if (tok && !/token(=|%3d)/i.test(out)) {
      out += (out.indexOf('?') !== -1 ? '&' : '?') + 'token=' + encodeURIComponent(tok);
    }
    var activeSite = window.ABADI_ACTIVE_SITE || '';
    if (activeSite && !/[?&]site=/i.test(out) && !/page=approvals/i.test(out)) {
      out += (out.indexOf('?') !== -1 ? '&' : '?') + 'site=' + encodeURIComponent(activeSite);
    }
    return out;
  }
  function pasangTokenTautan() {
    var tok = ambilTokenAktif();
    var links = document.querySelectorAll('a[href*="/web"], a[href^="?"], a[href*="?page="]');
    for (var i = 0; i < links.length; i++) {
      var h = links[i].getAttribute('href') || '';
      if (!h || h === '#' || h.indexOf('javascript:') === 0) continue;
      links[i].setAttribute('href', tambahkanParamTautan(h, tok));
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', pasangTokenTautan);
  } else {
    pasangTokenTautan();
  }
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!a) return;
    var h = a.getAttribute('href') || '';
    if (!h || h === '#' || h.indexOf('javascript:') === 0) return;
    if (h.indexOf('?page=') !== -1 || h.indexOf('/web') !== -1 || h.charAt(0) === '?') {
      a.setAttribute('href', tambahkanParamTautan(h, ambilTokenAktif()));
    }
  }, true);
})();
</script>`;
}

function escAttr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }

const CSS_RESPONSIF_WEB = `<style id="abadi-approval-responsive">
.navbar a[href*="?page=teknis"],.navbar a[href*="&page=teknis"],.navbar a[href*="?page=hm"],.navbar a[href*="&page=hm"],.navbar a[href*="?page=km"],.navbar a[href*="&page=km"],.nav-menu a[href*="?page=teknis"],.nav-menu a[href*="&page=teknis"],.nav-menu a[href*="?page=hm"],.nav-menu a[href*="&page=hm"],.nav-menu a[href*="?page=km"],.nav-menu a[href*="&page=km"],a.nav-link[href*="?page=teknis"],a.nav-link[href*="&page=teknis"],a.nav-link[href*="?page=hm"],a.nav-link[href*="&page=hm"],a.nav-link[href*="?page=km"],a.nav-link[href*="&page=km"]{display:none!important}
.wo-grid{grid-template-columns:repeat(auto-fill,minmax(min(420px,100%),1fr))}
.wo-card{min-width:0;width:100%;overflow-wrap:anywhere}
.wo-card.approved-wo{border-left:4px solid #10b981!important}
.wo-card.incident-wo{border-left:4px solid #ef4444!important}
.wo-card.active-wo{border-left:4px solid #9ca3af!important}
.wo-header{flex-wrap:wrap;gap:0.5rem}
.wo-number{min-width:0;overflow-wrap:anywhere}
.wo-header-right{flex-shrink:0}
.wo-detail-row .detail-value{min-width:0;overflow-wrap:anywhere;word-break:break-word}
.points-highlight{flex-wrap:wrap;gap:0.5rem}
.team-names-list{overflow-wrap:anywhere}
@media(max-width:768px){
  .nav-menu,.sub-nav{overflow-x:auto;-webkit-overflow-scrolling:touch;flex-wrap:nowrap;padding-bottom:4px;width:100%}
  .nav-link,.sub-nav-tab{white-space:nowrap;flex-shrink:0}
  .wo-grid{grid-template-columns:1fr!important;gap:1rem}
  .wo-card{padding:1rem;max-width:none}
  .wo-number{font-size:1rem}
  .wo-detail-row{font-size:0.84rem}
}
</style>`;

// Sisipkan judul, meta, ikon, dan google.script ke awal <head> (atau awal dokumen bila tanpa <head>), seperti
// halaman luar yang dibuat GAS dari setTitle/addMetaTag/setFaviconUrl.
export function sisipkanKeHtml(html, { judul = '', meta = [], favicon = '', skrip = '', labelSite = '' } = {}) {
  let konten = html;
  if (labelSite) {
    const badge = ` <span class="site-label-badge" style="margin-left: 8px; padding: 2px 8px; font-size: 0.75em; font-weight: 700; border-radius: 6px; background: rgba(0,0,0,0.07); border: 1px solid rgba(0,0,0,0.08); vertical-align: middle; display: inline-block; letter-spacing: 0.4px; color: inherit;">${escAttr(labelSite)}</span>`;
    konten = konten.replace(/(class=["'][^"']*nav-brand[^"']*["'][^>]*>[\s\S]*?)(<\/div>)/gi, (match, p1, p2) => {
      if (p1.includes('site-label-badge') || p1.includes(labelSite)) return match;
      return p1 + badge + p2;
    });
  }
  const kepala = [
    judul ? `<title>${escAttr(judul)}</title>` : '',
    ...meta.map((m) => `<meta name="${escAttr(m.nama)}" content="${escAttr(m.isi)}">`),
    favicon ? `<link rel="icon" href="${escAttr(favicon)}">` : '',
    skrip,
  ].filter(Boolean).join('\n');
  const m = /<head[^>]*>/i.exec(konten);
  if (m) {
    konten = konten.slice(0, m.index + m[0].length) + '\n' + kepala + '\n' + konten.slice(m.index + m[0].length);
  } else {
    const d = /<!doctype[^>]*>/i.exec(konten);
    if (d) konten = konten.slice(0, d.index + d[0].length) + '\n' + kepala + '\n' + konten.slice(d.index + d[0].length);
    else konten = kepala + '\n' + konten;
  }
  if (!konten.includes('id="abadi-approval-responsive"')) {
    const hEnd = /<\/head>/i.exec(konten);
    if (hEnd) {
      konten = konten.slice(0, hEnd.index) + '\n' + CSS_RESPONSIF_WEB + '\n' + konten.slice(hEnd.index);
    } else {
      const bEnd = /<\/body>/i.exec(konten);
      if (bEnd) {
        konten = konten.slice(0, bEnd.index) + '\n' + CSS_RESPONSIF_WEB + '\n' + konten.slice(bEnd.index);
      } else {
        konten = konten + '\n' + CSS_RESPONSIF_WEB;
      }
    }
  }
  return konten;
}
