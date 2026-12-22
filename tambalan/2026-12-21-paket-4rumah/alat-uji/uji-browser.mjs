// Uji tampilan di Edge tanpa jendela (profil terpisah). Halaman web Create WO + form PWA, keempat rumah.
import fs from 'node:fs'; import path from 'node:path'; import { execFile } from 'node:child_process'; import { pathToFileURL } from 'node:url';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', D = path.resolve('.'); fs.mkdirSync('layar', { recursive: true });
const web = `<script>window.__err=[];window.onerror=function(m,s,l){__err.push(m+' @'+l)};window.__kirim=null;(function(){var p=new Proxy(function(){},{get:function(t,k){if(/^with/.test(k))return function(){return p};return function(a){if(k==='handleCreateWO')window.__kirim=a}}});window.google={script:{run:p}}})();</script>`;
const webUji = (r) => `<script>window.addEventListener('load',function(){setTimeout(function(){var H={};try{
 var ev=function(e,n){e.dispatchEvent(new Event(n,{bubbles:true}))};
 if(!document.querySelector('.wo-block'))document.getElementById('addBlock').click();var b=document.querySelector('.wo-block');
 var pu=function(){return b.querySelector('.preview-unit').parentNode};H.awal_unit=getComputedStyle(pu()).display;
 var oc=b.querySelector('.others-check');if(oc){oc.checked=true;ev(oc,'change')}else{var cs=b.querySelector('.component-select');var sel=null;var cat=b.querySelector('.category-select');if(cat){for(var i=0;i<cat.options.length;i++){if(/other/i.test(cat.options[i].value+cat.options[i].textContent)){cat.selectedIndex=i;ev(cat,'change')}}}for(var j=0;j<cs.options.length;j++)if(cs.options[j].getAttribute('data-is-others')==='true')cs.selectedIndex=j;ev(cs,'change')}
 var s=function(q,v){var e=b.querySelector(q);e.value=v;ev(e,'input');ev(e,'change')};s('.others-desc','UJI TAMPILAN');s('.manual-base-points','10');s('.manual-target-hours','2');
 var wc=b.querySelector('.wc-select');for(var k=0;k<wc.options.length;k++)if(wc.options[k].value){wc.selectedIndex=k;break}ev(wc,'change');var sa=b.querySelector('input.show-all-mech');if(sa){if(b.querySelector('.mechanic-select')&&b.querySelector('.mechanic-select').options.length<2){sa.checked=true;ev(sa,'change')}}
 var m=b.querySelector('.mechanic-select');if(!m){var at=b.querySelector('.add-member');if(at)at.click();m=b.querySelector('.mechanic-select')}for(var x=0;x<m.options.length;x++)if(m.options[x].value){m.selectedIndex=x;break}ev(m,'change');
 H.others=b.getAttribute('data-others');H.isian_uf=b.querySelectorAll('.manual-unit-factor').length;H.teks_uf_terlihat=/unit factor/i.test(b.innerText);H.unit_others=getComputedStyle(pu()).display;H.est=b.querySelector('.preview-est').textContent;H.wc=b.querySelector('.preview-wc').textContent;
 ev(document.getElementById('createWOForm'),'submit');var kirim=window.__kirim;H.kirim=kirim&&kirim.blocks[0]?JSON.stringify(kirim.blocks[0]):'TIDAK TERKIRIM: '+(document.querySelector('.notification,.toast,#notification')||{innerText:''}).innerText;
 if(oc){oc.checked=false;ev(oc,'change');H.kembali_unit=getComputedStyle(pu()).display;oc.checked=true;ev(oc,'change')}b.scrollIntoView();
 }catch(e){H.galat=e.message}H.err=__err;var o=document.createElement('div');o.id='HASILUJI';o.style.display='none';o.textContent=JSON.stringify(H);document.body.appendChild(o)},400)})</script>`;
const pwaUji = (r, refs) => `<script>setTimeout(function(){var H={};try{
 S.refs=${JSON.stringify(refs)};S.refsAt=Date.now();S.token='x';S.role='superintendent';S.me={mechanic_id:'X',name:'Uji',role:'superintendent',email:'uji@test.local'};
 window.pullRefs=pullRefs=function(){return Promise.resolve()};window.syncNow=syncNow=function(){};var k=null;window.obPut=obPut=function(o){k=o;return Promise.resolve()};window.renderAll=renderAll=function(){};window.refreshOutbox=refreshOutbox=function(){return Promise.resolve()};var pesan=[];window.toast=toast=function(t){pesan.push(t)};
 openCreateForm();var g=function(i){return document.getElementById(i)};var ev=function(e,n){e.dispatchEvent(new Event(n,{bubbles:true}))};
 if(g('cOthersCheck')){g('cOthersCheck').checked=true;onPwaOthersToggle()}else{var c=g('cCat');for(var i=0;i<c.options.length;i++)if(/other/i.test(c.options[i].value+c.options[i].textContent)){c.selectedIndex=i;onCatChange()}g('cComp').value='COM-OTHERS';onCompChange()}
 g('cOthersDesc').value='UJI TAMPILAN';g('cOthersBp').value='10';g('cOthersTh').value='2';updateCreatePreview();
 if(document.querySelector('.cTeamSel').options.length<2&&document.getElementById('cCrossFunc')){document.getElementById('cCrossFunc').checked=true;onCrossFuncToggle()}var t=document.querySelector('.cTeamSel');for(var x=0;x<t.options.length;x++)if(t.options[x].value){t.selectedIndex=x;break}
 H.wrap=getComputedStyle(g('cOthersWrap')).display;H.isian_uf=document.querySelectorAll('#cOthersUf').length;H.teks_uf_terlihat=/unit factor/i.test(g('cOthersWrap').innerText+g('cPreview').innerText);H.preview=g('cPreviewBody').innerText.replace(/\\n/g,' | ');
 H.kartu_others1=tampilkanUnitFactor({is_others:true,unit_factor:1});H.kartu_others25=tampilkanUnitFactor({is_others:true,unit_factor:2.5});H.kartu_biasa=tampilkanUnitFactor({is_others:false,unit_factor:1});
 queueCreate(true);setTimeout(function(){H.kirim=k?JSON.stringify(k.payload):'TIDAK TERKIRIM '+pesan.join(' / ');H.sisa=g('cOthersBp').value;openCreateForm();if(g('cOthersCheck')){g('cOthersCheck').checked=true;onPwaOthersToggle()}else{g('cOthersWrap').style.display='block'}g('cOthersDesc').value='UJI TAMPILAN';g('cOthersBp').value='10';g('cOthersTh').value='2';updateCreatePreview();document.getElementById('createModal').classList.add('show');g('cOthersWrap').scrollIntoView();H.err=__err;selesai()},300);
 }catch(e){H.galat=e.message+' '+(e.stack||'').split('\\n')[1];H.err=__err;selesai()}
 function selesai(){var o=document.createElement('div');o.id='HASILUJI';o.style.display='none';o.textContent=JSON.stringify(H);document.body.appendChild(o)}},700)</script>`;
const DIR = { kmbtra: 'kmb', sum: 'sum', kmbprojek: 'kmbprojek', kmbbupr: 'kmbbupr' }, kerja = [];
for (const r of Object.keys(DIR)) {
  let h = fs.readFileSync(`render/${r}-create-L2.html`, 'utf8'); h = h.replace(/<head>/i, () => '<head>' + web).replace(/<\/body>/i, () => webUji(r) + '</body>'); fs.writeFileSync(`render/uji-web-${r}.html`, h); kerja.push([`web ${r}`, `${D}/render/uji-web-${r}.html`, `web-${r}`, '1100,1500']);
  const pd = `kerja2/pwa/${DIR[r]}`, out = `render/pwa-${r}`; fs.cpSync(pd, out, { recursive: true }); const refs = JSON.parse(fs.readFileSync(`render/${r}-refs.json`, 'utf8')).result.refs;
  let p = fs.readFileSync(out + '/index.html', 'utf8'); p = p.replace(/<head>/i, () => '<head>' + web).replace(/<\/body>/i, () => pwaUji(r, refs).replace(/<\/(?!script>)/g, '<\\/') + '</body>'); fs.writeFileSync(out + '/uji.html', p); kerja.push([`PWA ${r}`, `${D}/${out}/uji.html`, `pwa-${r}`, '430,1100']);
}
const jalan = (args) => new Promise(s => execFile(EDGE, args, { maxBuffer: 1 << 28, timeout: 40000 }, (e, so) => s(so || '')));
const satu = async ([nama, f, ss, uk], i) => { const u = pathToFileURL(f).href, dasar = ['--headless=new', '--disable-gpu', '--no-first-run', '--allow-file-access-from-files', '--host-resolver-rules=MAP * 127.0.0.1:9', `--window-size=${uk}`, '--virtual-time-budget=6000'];
  const dom = await jalan([...dasar, `--user-data-dir=${D}/profil/${i}`, '--dump-dom', u]); const m = dom.match(/id="HASILUJI"[^>]*>([\s\S]*?)<\/div>/); console.log(`\n${nama}: ${m ? m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').slice(0, 900) : 'TIDAK ADA HASIL (dom ' + dom.length + ')'}`);
  await jalan([...dasar, `--user-data-dir=${D}/profil/${i}`, `--screenshot=${D}/layar/${ss}.png`, u]); };
const saring = process.argv[2]; if (saring) kerja.splice(0, kerja.length, ...kerja.filter(k => new RegExp(saring).test(k[0])));
for (let i = 0; i < kerja.length; i += 4) await Promise.all(kerja.slice(i, i + 4).map((k, j) => satu(k, i + j)));
