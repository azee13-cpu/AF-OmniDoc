import base64, sys, pathlib, re
SRC=pathlib.Path(sys.argv[1]); L=pathlib.Path(sys.argv[2]); OUT=pathlib.Path(sys.argv[3])
html=(SRC/'AF-OmniDoc-base.html').read_text()
b64=lambda p,extra=b'': base64.b64encode(p.read_bytes()+extra).decode()
old_csp=re.search(r'<meta http-equiv="Content-Security-Policy" content="[^"]*">',html).group(0)
csp="default-src 'none'; script-src 'unsafe-inline' blob: 'wasm-unsafe-eval'; worker-src blob:; style-src 'unsafe-inline'; img-src blob: data:; font-src data:; connect-src blob: data:; form-action 'none'; base-uri 'none'"
html=html.replace(old_csp,f'<meta http-equiv="Content-Security-Policy" content="{csp}">')
html=html.replace('</style>\n</head>',(SRC/'v4.css').read_text()+'\n</style>\n</head>',1)
html=html.replace('<button data-t="files">Files</button>','<button data-t="files">Files</button>\n  <button data-t="pages">Pages</button>\n  <button data-t="edit">Edit &amp; sign</button>\n  <button data-t="ocr">OCR &amp; Word</button>',1)
html=html.replace('<small>v3</small>','<small>v4.5</small>',1) if '<small>v3</small>' in html else html
i=html.index('\n</main>'); html=html[:i]+'\n'+(SRC/'sections_v4.html').read_text()+html[i:]
def uri(n): return 'data:image/png;base64,'+base64.b64encode((SRC/'assets'/n).read_bytes()).decode()
html=html.replace('{{MARKD}}','data:image/svg+xml;base64,'+base64.b64encode((SRC/'assets'/'mark-dark.svg').read_bytes()).decode()).replace('{{MARK}}',uri('mark.png')).replace('{{MARKBIG}}',uri('mark-big.png')).replace('{{VER}}','4.6.2')
pj=L/'pdfjs-dist-3.11.174/package/build'; ts=L/'tesseract.js-5.1.1/package/dist'
core=L/'tesseract.js-core-5.1.1/package/tesseract-core-simd-lstm.wasm.js'
eng=L/'tesseract.js-data-eng-1.0.0/package/4.0.0_best_int/eng.traineddata.gz'
def patched_worker(p):
    w=p.read_bytes(); old=b'return"string"==typeof t?t:t.data})).join("+")'
    assert w.count(old)==1, 'tesseract worker patch target missing'
    return w.replace(old,b'return"string"==typeof t?t:t.code})).join("+")')
data=''.join(f'<script type="text/plain" id="{i}">{d}</script>\n' for i,d in [
 ('b64-pdfjs-worker',b64(pj/'pdf.worker.min.js')),('b64-tess-core',b64(core,b';\n')),
 ('b64-tess-worker',base64.b64encode(patched_worker(ts/'worker.min.js')).decode()),('b64-tess-eng',b64(eng))])
fk=L/'fontkit-1.1.1/package/dist/fontkit.umd.min.js'
libs=f"<script>{(pj/'pdf.min.js').read_text()}\n</script>\n<script>{(ts/'tesseract.min.js').read_text()}\n</script>\n<script>{fk.read_text()}\n</script>\n"
mods='<script>\n"use strict";\n'+'\n'.join((SRC/f).read_text() for f in ['pdftools_common.js','pdftext.js','pages.js','fonts.js','edit.js','edit3.js','history.js','ocr.js','convert.js'])+'\n</script>\n'
i=html.rindex('</body>'); html=html[:i]+data+libs+mods+html[i:]
OUT.write_text(html); print(OUT, len(html)//1024,'KB')
