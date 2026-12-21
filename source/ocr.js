/* ================= OCR & PDF → WORD TAB ================= */
const OC={files:[],results:[]};
let _tess=null;
async function tessWorker(onProg){
  if(_tess)return _tess;
  const url=blobURLFromEmbedded('b64-tess-core+b64-tess-worker','text/javascript');
  const eng=b64ToU8(document.getElementById('b64-tess-eng').textContent.trim());
  _tess=await Tesseract.createWorker([{code:'eng',data:eng}],1,{workerPath:url,workerBlobURL:false,corePath:'embedded.js',cacheMethod:'none',gzip:true,logger:m=>OC.log&&OC.log(m)});
  return _tess;
}
setupDrop($('#ocrdrop'),$('#ocrfile'),async files=>{
  for(const f of await readFiles(files)){
    if(!isPdf(f)&&!isImg(f)){toast(`${f.name}: not a PDF or image`,true);continue;}
    const el=document.createElement('div');el.className='file';
    el.innerHTML=`<div class="ico">${isPdf(f)?'pdf':'img'}</div><div><div class="nm">${esc(f.name)}</div><div class="stats">${fmtBytes(f.bytes.length)}</div></div><div></div>`;
    $('#ocr_list').appendChild(el);OC.files.push({...f,el});
  }
  $('#ocr_go').disabled=!OC.files.length;
});
$('#ocr_clear').onclick=()=>{OC.files=[];OC.results=[];$('#ocr_list').innerHTML='';$('#ocr_out').value='';setOcrOutputs(false);$('#ocr_go').disabled=true;$('#ocr_stats').textContent='';$('#ocr_bar').style.width='0';};
function setOcrOutputs(on){['ocr_txt','ocr_docx','ocr_docxl','ocr_pdf','ocr_send'].forEach(id=>$('#'+id).disabled=!on);}

function joinLines(lines){
  let s='';for(const l of lines){if(!s){s=l;continue;}
    if(/[A-Za-z]-$/.test(s)&&/^[a-z]/.test(l))s=s.slice(0,-1)+l;else s+=' '+l;}
  return s;
}
async function pdfTextParas(page){
  const tc=await page.getTextContent();const lines=[];let cur=null;
  for(const it of tc.items){
    if(!('str' in it))continue;
    const x=it.transform[4],y=it.transform[5],h=Math.abs(it.transform[3])||it.height||10;
    if(!cur||Math.abs(y-cur.y)>h*0.6){cur={y,h,text:'',xEnd:x};lines.push(cur);}
    else if(x-cur.xEnd>h*0.25&&!/\s$/.test(cur.text)&&!/^\s/.test(it.str))cur.text+=' ';
    cur.text+=it.str;cur.xEnd=x+(it.width||0);
    if(it.hasEOL)cur=null;
  }
  const paras=[];let p=null,prev=null;
  for(const ln of lines){
    const t=ln.text.replace(/\s+/g,' ').trim();if(!t){p=null;prev=null;continue;}
    if(!p||(prev&&Math.abs(prev.y-ln.y)>Math.max(prev.h,ln.h)*1.9)){p=[];paras.push(p);}
    p.push(t);prev=ln;
  }
  return paras.map(joinLines);
}
const ocrParas=text=>text.split(/\n\s*\n/).map(b=>joinLines(b.split('\n').map(s=>s.trim()).filter(Boolean))).filter(Boolean);

$('#ocr_go').onclick=ev=>busy(ev.target,async()=>{
  OC.results=[];const mode=$('#ocr_mode').value;
  // count pages for progress
  let total=0;const plan=[];
  for(const f of OC.files){if(isPdf(f)){const pj=await pdfjsOpen(f.bytes);plan.push({f,pj,n:pj.numPages});total+=pj.numPages;}else{plan.push({f,n:1});total++;}}
  let done=0,ocrCount=0,textCount=0;const bar=$('#ocr_bar'),st=$('#ocr_stats');
  const tick=(msg)=>{bar.style.width=(done/total*100)+'%';st.textContent=msg;};
  for(const p of plan){
    const res={file:p.f,pages:[]};OC.results.push(res);
    for(let i=0;i<p.n;i++){
      tick(`${p.f.name}: page ${i+1} of ${p.n}…`);
      let pg={};
      if(p.pj){
        const page=await p.pj.getPage(i+1);
        const paras=mode==='always'?[]:await pdfTextParas(page);
        if(paras.join('').replace(/\s/g,'').length>=25){pg={source:'text',paras};textCount++;}
        else{
          const scale=Math.min(3,3000/Math.max(page.view[2],page.view[3]));
          const {canvas,scale:s2}=await renderPdfPage(page,scale);
          OC.log=m=>{if(m.status==='recognizing text')st.textContent=`${p.f.name}: reading page ${i+1} of ${p.n} · ${Math.round(m.progress*100)}%`;else if(m.status)st.textContent=`Starting OCR engine: ${m.status}…`;};
          const w=await tessWorker();const {data}=await w.recognize(canvas);
          pg={source:'ocr',paras:ocrParas(data.text),words:(data.words||[]).map(x=>({t:x.text,b:x.bbox})),scale:s2,conf:data.confidence};ocrCount++;
        }
      }else{
        const up=await uprightImageBytes(p.f.bytes,p.f.type);
        const bmp=await createImageBitmap(new Blob([up.bytes],{type:up.mime}));
        const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;c.getContext('2d').drawImage(bmp,0,0);
        OC.log=m=>{if(m.status==='recognizing text')st.textContent=`${p.f.name}: reading · ${Math.round(m.progress*100)}%`;else if(m.status)st.textContent=`Starting OCR engine: ${m.status}…`;};
        const w=await tessWorker();const {data}=await w.recognize(c);
        pg={source:'ocr',paras:ocrParas(data.text),words:(data.words||[]).map(x=>({t:x.text,b:x.bbox})),imgW:bmp.width,imgH:bmp.height,img:up,conf:data.confidence};ocrCount++;
      }
      res.pages.push(pg);done++;
    }
    const conf=res.pages.filter(x=>x.source==='ocr').map(x=>x.conf);
    p.f.el.lastElementChild.innerHTML=`<span class="tag ok">${res.pages.length} page(s)</span>`+(conf.length?`<span class="tag ${Math.min(...conf)<70?'md':'ok'}">OCR confidence ${Math.round(conf.reduce((a,b)=>a+b,0)/conf.length)}%</span>`:'');
  }
  bar.style.width='100%';
  $('#ocr_out').value=OC.results.map(r=>(OC.results.length>1?`=== ${r.file.name} ===\n\n`:'')+r.pages.map(p=>p.paras.join('\n\n')).join('\n\n— page break —\n\n')).join('\n\n');
  st.textContent=`Done · ${textCount} page(s) had real text, ${ocrCount} page(s) read with OCR`;
  setOcrOutputs(true);
});
const ocrBase=r=>baseName(r.file.name);
function multiDownload(files,zipName){const k=Object.keys(files);if(k.length===1)download(new Blob([files[k[0]]]),k[0]);else zipDownload(files,zipName);}
$('#ocr_txt').onclick=()=>{const files={};OC.results.forEach(r=>files[ocrBase(r)+'.txt']=TE.encode(r.pages.map(p=>p.paras.join('\n\n')).join('\n\n\f\n\n')));multiDownload(files,'text.zip');};
$('#ocr_send').onclick=()=>{$('#tin').value=$('#ocr_out').value;document.querySelector('nav button[data-t=text]').click();refresh();};
const xmlEsc=s=>s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'');
function makeDocx(pages){
  let body='';
  pages.forEach((paras,pi)=>{
    paras.forEach(p=>body+=`<w:p><w:r><w:t xml:space="preserve">${xmlEsc(p)}</w:t></w:r></w:p>`);
    if(pi<pages.length-1)body+='<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
  });
  const W='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const files={
    '[Content_Types].xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
    '_rels/.rels':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'word/styles.xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`,
    'word/document.xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`
  };
  const z={};for(const [k,v] of Object.entries(files))z[k]=[TE.encode(v),{mtime:new Date(1980,0,2)}];
  return fflate.zipSync(z);
}
$('#ocr_docx').onclick=()=>{const files={};OC.results.forEach(r=>files[ocrBase(r)+'.docx']=makeDocx(r.pages.map(p=>p.paras)));multiDownload(files,'word.zip');};
$('#ocr_pdf').onclick=ev=>busy(ev.target,async()=>{
  const files={};let words=0;
  for(const r of OC.results){
    const out=await newPdf();const font=await out.embedFont(PDFLib.StandardFonts.Helvetica);
    let src=null,pj=null;if(isPdf(r.file)){src=await loadPdfLib(r.file.bytes);pj=await pdfjsOpen(r.file.bytes);}
    for(let i=0;i<r.pages.length;i++){
      const p=r.pages[i];let page,toPdf;
      if(src){
        const [cp]=await out.copyPages(src,[i]);page=out.addPage(cp);
        if(p.source==='ocr'){const vp1=(await pj.getPage(i+1)).getViewport({scale:1,rotation:cp.getRotation().angle});toPdf=(x,y)=>vp1.convertToPdfPoint(x/p.scale,y/p.scale);}
      }else{
        const img=await embedAnyImage(out,p.img.bytes,p.img.mime);const w=p.imgW*0.75,h=p.imgH*0.75;
        page=out.addPage([w,h]);page.drawImage(img,{x:0,y:0,width:w,height:h});toPdf=(x,y)=>[x*0.75,h-y*0.75];
      }
      if(p.source!=='ocr'||!toPdf)continue;
      for(const wd of p.words){
        const t=wd.t.trim();if(!t)continue;
        const [x0,y0]=toPdf(wd.b.x0,wd.b.y1),[x1,y1]=toPdf(wd.b.x1,wd.b.y0);
        const bw=Math.abs(x1-x0),bh=Math.abs(y1-y0);if(bw<1||bh<1)continue;
        try{const wu=font.widthOfTextAtSize(t,1);const size=Math.max(1,Math.min(bh*0.95,bw/wu));
          page.drawText(t,{x:Math.min(x0,x1),y:Math.min(y0,y1)+bh*0.15,size,font,opacity:0});words++;}catch(e){}
      }
    }
    files[ocrBase(r)+'_searchable.pdf']=await savePdf(out);
  }
  multiDownload(files,'searchable.zip');toast(`Searchable PDF saved · ${words} OCR words made selectable`);
});

/* ---- Word export that keeps the layout: graphics as a picture behind, every line as positioned, editable text ---- */
async function layoutPagesForPdf(r){
  const pj=await pdfjsOpen(r.file.bytes);const bgDoc=await loadPdfLib(r.file.bytes);const out=[];
  for(let i=0;i<pj.numPages;i++){
    const page=await pj.getPage(i+1);const vp1=page.getViewport({scale:1});const p=r.pages[i];
    if(p.source!=='text'||page.rotate){out.push({kind:'flow',w:vp1.width,h:vp1.height,paras:p.paras});continue;}
    const segs=await pageTextLines(page);
    const sc=150/72;const {canvas}=await renderPdfPage(page,sc);
    segs.forEach(s=>s.col=segColours(canvas,sc,vp1,s).fg);
    try{removeTextOnPage(bgDoc,i,h=>segs.some(s=>segMatch(s)(h)));}catch(e){console.warn(e);}
    out.push({kind:'layout',w:vp1.width,h:vp1.height,vp1,segs});
  }
  // render the page graphics without the text
  const bgPj=await pdfjsOpen(await bgDoc.save({useObjectStreams:false}));
  for(let i=0;i<out.length;i++){
    if(out[i].kind!=='layout')continue;
    const {canvas}=await renderPdfPage(await bgPj.getPage(i+1),150/72);
    const d=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;let ink=0;
    for(let k=0;k<d.length;k+=16)if(d[k]<245||d[k+1]<245||d[k+2]<245){ink++;if(ink>20)break;}
    if(ink>20)out[i].bg=await canvasBytes(canvas,'image/jpeg',0.88);
  }
  return out;
}
function makeLayoutDocx(pages){
  const tw=pt=>Math.round(pt*20),emu=pt=>Math.round(pt*12700);
  const fam=f=>{if(f.family&&!/^(Helvetica|Times|Courier|Symbol|Zapf)/i.test(f.family))return f.family;return f.mono?'Courier New':f.serif?'Times New Roman':'Arial';};
  const media={};let body='';
  pages.forEach((pg,pi)=>{
    const last=pi===pages.length-1;
    const sect=`<w:sectPr>${last?'':'<w:type w:val="nextPage"/>'}<w:pgSz w:w="${tw(pg.w)}" w:h="${tw(pg.h)}"/><w:pgMar w:top="${pg.kind==='layout'?0:1134}" w:right="${pg.kind==='layout'?0:1134}" w:bottom="${pg.kind==='layout'?0:1134}" w:left="${pg.kind==='layout'?0:1134}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`;
    let pBody='';
    if(pg.kind==='flow'){pBody=pg.paras.map(p=>`<w:p><w:r><w:t xml:space="preserve">${xmlEsc(p)}</w:t></w:r></w:p>`).join('');}
    else{
      let anchor='';
      if(pg.bg){const id=pi+1;media[`word/media/page${id}.jpeg`]=pg.bg;
        anchor=`<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="0" behindDoc="1" locked="1" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="${emu(pg.w)}" cy="${emu(pg.h)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${id}" name="Page ${id} graphics"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="page${id}.jpeg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rImg${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu(pg.w)}" cy="${emu(pg.h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;}
      pBody=`<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr>${anchor}<w:r><w:rPr><w:sz w:val="2"/></w:rPr><w:t></w:t></w:r></w:p>`;
      for(const s of pg.segs){
        const [vx,vy]=pg.vp1.convertToViewportPoint(s.x0,s.y);const lh=s.size*1.2;
        const top=vy-s.size*0.95;const width=(s.x1-s.x0)*1.12+s.size;
        const runs=s.runs.map(r=>{const f=r.font||{};return `<w:r><w:rPr><w:rFonts w:ascii="${xmlEsc(fam(f))}" w:hAnsi="${xmlEsc(fam(f))}" w:cs="${xmlEsc(fam(f))}"/>${f.bold?'<w:b/>':''}${f.italic?'<w:i/>':''}<w:color w:val="${(s.col||'#000000').slice(1)}"/><w:sz w:val="${Math.max(2,Math.round(s.size*2))}"/></w:rPr><w:t xml:space="preserve">${xmlEsc(r.text)}</w:t></w:r>`;}).join('');
        pBody+=`<w:p><w:pPr><w:framePr w:w="${tw(width)}" w:h="${tw(lh)}" w:hRule="exact" w:wrap="around" w:hAnchor="page" w:vAnchor="page" w:x="${tw(vx)}" w:y="${tw(Math.max(0,top))}"/><w:spacing w:before="0" w:after="0" w:line="${tw(lh)}" w:lineRule="exact"/><w:ind w:left="0" w:right="0"/></w:pPr>${runs}</w:p>`;
      }
    }
    body+=last?pBody+sect:pBody+`<w:p><w:pPr>${sect}</w:pPr></w:p>`;
  });
  const NS='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
  const imgRels=Object.keys(media).map(k=>{const id=k.match(/page(\d+)/)[1];return `<Relationship Id="rImg${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/page${id}.jpeg"/>`;}).join('');
  const files={
    '[Content_Types].xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
    '_rels/.rels':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${imgRels}</Relationships>`,
    'word/styles.xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`,
    'word/document.xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}</w:body></w:document>`
  };
  const z={};for(const [k,v] of Object.entries(files))z[k]=[TE.encode(v),{mtime:new Date(1980,0,2)}];
  for(const [k,v] of Object.entries(media))z[k]=[v,{level:0,mtime:new Date(1980,0,2)}];
  return fflate.zipSync(z);
}
$('#ocr_docxl').onclick=ev=>busy(ev.target,async()=>{
  const files={};let flow=0;
  for(const r of OC.results){
    let pages;
    if(isPdf(r.file))pages=await layoutPagesForPdf(r);
    else pages=r.pages.map(p=>({kind:'flow',w:A4[0],h:A4[1],paras:p.paras}));
    flow+=pages.filter(p=>p.kind==='flow').length;
    files[ocrBase(r)+'_layout.docx']=makeLayoutDocx(pages);
  }
  multiDownload(files,'word-layout.zip');
  toast('Word file saved, keeping the layout'+(flow?` · ${flow} scanned/rotated page(s) exported as plain paragraphs`:''));
});
