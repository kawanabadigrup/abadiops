# Bandingkan dua xlsx sel demi sel: nilai, format angka, warna latar, huruf, garis, gabungan, lebar kolom, baris beku. Baris "Dibuat:" dikecualikan.
import sys, zipfile, re, xml.etree.ElementTree as E
N={'m':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
def baca(p):
    z=zipfile.ZipFile(p); assert z.testzip() is None
    s=[''.join(t.text or '' for t in si.iter('{%s}t'%N['m'])) for si in E.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si',N)]
    st=E.fromstring(z.read('xl/styles.xml')); f=lambda k:[E.tostring(x) for x in st.find('m:'+k,N)]
    fo,fi,bo=f('fonts'),f('fills'),f('borders'); nf={x.get('numFmtId'):x.get('formatCode') for x in (st.find('m:numFmts',N) if st.find('m:numFmts',N) is not None else [])}
    xf=[(nf.get(x.get('numFmtId'),x.get('numFmtId')),fo[int(x.get('fontId'))],fi[int(x.get('fillId'))],bo[int(x.get('borderId'))],b''.join(E.tostring(c) for c in x)) for x in st.find('m:cellXfs',N)]
    wb=E.fromstring(z.read('xl/workbook.xml')); out={}
    for i,sh in enumerate(wb.find('m:sheets',N)):
        r=E.fromstring(z.read('xl/worksheets/sheet%d.xml'%(i+1))); c={}
        for x in r.iter('{%s}c'%N['m']):
            v=x.find('m:v',N); t=x.get('t'); w=None if v is None else s[int(v.text)] if t=='s' else v.text
            c[x.get('r')]=(t,w,xf[int(x.get('s') or 0)])
        lain=tuple(E.tostring(y) for y in r if y.tag.split('}')[1] in('cols','mergeCells','sheetViews','sheetFormatPr')); out[sh.get('name')]=(c,lain)
    return out
salah=0
for k in sys.argv[1:]:
    try: a,b=baca('x/%s-lama.xlsx'%k),baca('x/%s-baru.xlsx'%k)
    except FileNotFoundError as e: print(k,'belum ada',e.filename); continue
    beda=[]; n=0
    if list(a)!=list(b): beda.append(('sheet',list(a),list(b)))
    for s in a:
        ca,la=a[s]; cb,lb=b[s]; n+=len(ca)
        for q in set(ca)|set(cb):
            x,y=ca.get(q),cb.get(q)
            if x!=y and not (x and y and str(x[1]).startswith('Dibuat:') and str(y[1]).startswith('Dibuat:') and x[2]==y[2]): beda.append((s,q,x and x[:2],y and y[:2]))
        if la!=lb: beda.append((s,'susunan',))
    salah+=bool(beda); print(f"{k}: {n:,} sel, {'IDENTIK' if not beda else 'BEDA %d: %s'%(len(beda),beda[:3])}")
sys.exit(1 if salah else 0)
