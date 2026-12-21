/* ================= PAGES TAB ================= */
const PG={sources:[],pages:[],nextId:1,dragId:null};
setupDrop($('#pgdrop'),$('#pgfile'),async files=>{
  for(const f of await readFiles(files)){
    try{
      if(isPdf(f)){
        const pj=await pdfjsOpen(f.bytes);
        const src={name:f.name,kind:'pdf',bytes:f.bytes,pj};PG.sources.push(src);
        for(let i=0;i<pj.numPages;i++)PG.pages.push({id:PG.nextId++,src,index:i,rot:0,sel:false});
      }else if(isImg(f)){
        const up=await uprightImageBytes(f.bytes,f.type);
        const src={name:f.name,kind:'image',bytes:up.bytes,mime:up.mime,url:URL.createObjectURL(new Blob([up.bytes],{type:up.mime}))};
        PG.sources.push(src);PG.pages.push({id:PG.nextId++,src,index:0,rot:0,sel:false});
      }else toast(`${f.name}: not a PDF or image`,true);
    }catch(e){toast(`${f.name}: ${e.message}`,true);}
  }
  renderGrid();
});
function renderGrid(){
  const g=$('#pggrid');
  PG.pages.forEach((pg,i)=>{
    if(!pg.el){
      const el=document.createElement('div');el.className='thumb';el.draggable=true;el.dataset.id=pg.id;
      el.innerHTML=`<div class="tv"></div><div class="tn"><span class="num"></span><span class="sn">${esc(pg.src.name)}${pg.src.kind==='pdf'?' · p'+(pg.index+1):''}</span></div><div class="tb"><button title="Rotate left" data-a="l">↺</button><button title="Rotate right" data-a="r">↻</button><button title="Remove" data-a="x">✕</button></div>`;
      el.onclick=ev=>{const a=ev.target.dataset.a;if(a==='l')pg.rot=(pg.rot+270)%360;else if(a==='r')pg.rot=(pg.rot+90)%360;else if(a==='x'){PG.pages.splice(PG.pages.indexOf(pg),1);el.remove();}else pg.sel=!pg.sel;renderGrid();};
      el.ondragstart=ev=>{PG.dragId=pg.id;el.classList.add('dragging');ev.dataTransfer.effectAllowed='move';};
      el.ondragend=()=>{el.classList.remove('dragging');document.querySelectorAll('.thumb.over').forEach(x=>x.classList.remove('over'));};
      el.ondragover=ev=>{if(PG.dragId==null)return;ev.preventDefault();el.classList.add('over');};
      el.ondragleave=()=>el.classList.remove('over');
      el.ondrop=ev=>{ev.preventDefault();ev.stopPropagation();el.classList.remove('over');
        const from=PG.pages.findIndex(p=>p.id===PG.dragId);if(from<0||PG.pages[from]===pg)return;
        const [m]=PG.pages.splice(from,1);let to=PG.pages.indexOf(pg);
        const r=el.getBoundingClientRect();if(ev.clientX>r.left+r.width/2)to++;
        PG.pages.splice(to,0,m);PG.dragId=null;renderGrid();};
      pg.el=el;drawThumb(pg);
    }
    pg.el.querySelector('.num').textContent=i+1;
    pg.el.classList.toggle('sel',pg.sel);
    pg.el.querySelector('.tv').style.transform=`rotate(${pg.rot}deg)`;
    g.appendChild(pg.el);
  });
  const sel=PG.pages.filter(p=>p.sel).length;
  $('#pgstats').innerHTML=PG.pages.length?`<b>${PG.pages.length}</b> pages from <b>${new Set(PG.pages.map(p=>p.src)).size}</b> file(s) · <b>${sel}</b> selected · drag to reorder, click to select`:'';
}
async function drawThumb(pg){
  const tv=pg.el.querySelector('.tv');
  if(pg.src.kind==='image'){tv.innerHTML=`<img src="${pg.src.url}">`;return;}
  try{const page=await pg.src.pj.getPage(pg.index+1);const w=page.getViewport({scale:1,rotation:page.rotate}).width;
    const {canvas}=await renderPdfPage(page,150/w);tv.appendChild(canvas);}catch(e){tv.textContent='?';}
}
$('#pg_all').onclick=()=>{PG.pages.forEach(p=>p.sel=true);renderGrid();};
$('#pg_none').onclick=()=>{PG.pages.forEach(p=>p.sel=false);renderGrid();};
$('#pg_rotL').onclick=()=>{PG.pages.filter(p=>p.sel).forEach(p=>p.rot=(p.rot+270)%360);renderGrid();};
$('#pg_rotR').onclick=()=>{PG.pages.filter(p=>p.sel).forEach(p=>p.rot=(p.rot+90)%360);renderGrid();};
$('#pg_del').onclick=()=>{PG.pages.filter(p=>p.sel).forEach(p=>p.el.remove());PG.pages=PG.pages.filter(p=>!p.sel);renderGrid();};
$('#pg_clear').onclick=()=>{PG.pages=[];PG.sources=[];$('#pggrid').innerHTML='';renderGrid();};
const outName=()=>($('#pg_name').value.trim()||'document').replace(/[^\p{L}\p{N} ._-]/gu,'');

// build a PDF from a list of page entries
async function buildPdfFrom(list){
  if(!list.length)throw new Error('no pages');
  const out=await newPdf();const libs=new Map();
  for(const pg of list){
    if(pg.src.kind==='pdf'){
      if(!libs.has(pg.src))libs.set(pg.src,await loadPdfLib(pg.src.bytes));
      const [cp]=await out.copyPages(libs.get(pg.src),[pg.index]);
      cp.setRotation(PDFLib.degrees((cp.getRotation().angle+pg.rot)%360));out.addPage(cp);
    }else{
      const img=await embedAnyImage(out,pg.src.bytes,pg.src.mime);
      const mode=$('#pg_isize').value,margin=+$('#pg_imargin').value*PT_PER_MM;
      let pw=img.width*0.75,ph=img.height*0.75;      // 96 dpi → points
      if(mode!=='fit'){[pw,ph]=A4;if(mode==='a4auto'&&img.width>img.height)[pw,ph]=[ph,pw];}
      const page=out.addPage([pw,ph]);
      const aw=pw-2*margin,ah=ph-2*margin,s=mode==='fit'&&!margin?1:Math.min(aw/img.width,ah/img.height);
      const w=mode==='fit'&&!margin?pw:img.width*s,h=mode==='fit'&&!margin?ph:img.height*s;
      if(mode==='fit'&&margin){page.setSize(pw+2*margin,ph+2*margin);page.drawImage(img,{x:margin,y:margin,width:pw,height:ph});}
      else page.drawImage(img,{x:(pw-w)/2,y:(ph-h)/2,width:w,height:h});
      if(pg.rot)page.setRotation(PDFLib.degrees(pg.rot));
    }
  }
  return out;
}
$('#pg_merge').onclick=ev=>busy(ev.target,async()=>{const d=await buildPdfFrom(PG.pages);download(new Blob([await savePdf(d)]),outName()+'.pdf');toast(`Saved ${PG.pages.length} pages as one PDF`);});
$('#pg_extract').onclick=ev=>busy(ev.target,async()=>{const s=PG.pages.filter(p=>p.sel);if(!s.length)throw new Error('select some pages first');const d=await buildPdfFrom(s);download(new Blob([await savePdf(d)]),outName()+'_selected.pdf');toast(`Saved ${s.length} selected page(s)`);});
$('#pg_split').onclick=ev=>busy(ev.target,async()=>{
  const files={};let i=0;for(const pg of PG.pages){i++;files[`${outName()}_p${String(i).padStart(3,'0')}.pdf`]=await savePdf(await buildPdfFrom([pg]));}
  if(!i)throw new Error('no pages');zipDownload(files,outName()+'_pages.zip');toast(`Split into ${i} PDFs (zip)`);});
$('#pg_ranges').onclick=ev=>busy(ev.target,async()=>{
  const rs=parseRanges($('#pg_rangestr').value,PG.pages.length);const files={};
  for(const r of rs)files[`${outName()}_${r.label}.pdf`]=await savePdf(await buildPdfFrom(r.idx.map(i=>PG.pages[i])));
  if(rs.length===1)download(new Blob([Object.values(files)[0]]),Object.keys(files)[0]);else zipDownload(files,outName()+'_ranges.zip');
  toast(`Saved ${rs.length} file(s)`);});
$('#pg_img').onclick=ev=>busy(ev.target,async()=>{
  const fmt=$('#pg_imgfmt').value,dpi=+$('#pg_imgdpi').value;const list=PG.pages.filter(p=>p.sel).length?PG.pages.filter(p=>p.sel):PG.pages;
  const files={};let i=0;
  for(const pg of list){i++;const c=await pageCanvas(pg,dpi);files[`${outName()}_p${String(i).padStart(3,'0')}.${fmt==='image/png'?'png':'jpg'}`]=await canvasBytes(c,fmt,0.92);}
  if(!i)throw new Error('no pages');
  if(i===1)download(new Blob([Object.values(files)[0]]),Object.keys(files)[0]);else zipDownload(files,outName()+'_images.zip');
  toast(`Exported ${i} image(s)`);});
async function pageCanvas(pg,dpi){
  if(pg.src.kind==='pdf'){const page=await pg.src.pj.getPage(pg.index+1);return (await renderPdfPage(page,dpi/72,pg.rot)).canvas;}
  const bmp=await createImageBitmap(new Blob([pg.src.bytes],{type:pg.src.mime}));const r=pg.rot%180!==0;
  const c=document.createElement('canvas');c.width=r?bmp.height:bmp.width;c.height=r?bmp.width:bmp.height;const x=c.getContext('2d');
  x.translate(c.width/2,c.height/2);x.rotate(pg.rot*Math.PI/180);x.drawImage(bmp,-bmp.width/2,-bmp.height/2);return c;
}

/* ---- compression ---- */
$('#pg_cq').oninput=()=>$('#pg_cqv').textContent=$('#pg_cq').value;
$('#pg_cmode').onchange=()=>{const f=$('#pg_cmode').value==='flatten';$('#pg_cedge').closest('label').style.display=f?'none':'';$('#pg_cdpi').closest('label').style.display=f?'':'none';};
$('#pg_compress').onclick=ev=>busy(ev.target,async()=>{
  if(!PG.pages.length)throw new Error('no pages');
  const q=+$('#pg_cq').value/100;let bytes,note;
  const before=await savePdf(await buildPdfFrom(PG.pages));
  if($('#pg_cmode').value==='flatten'){
    const dpi=+$('#pg_cdpi').value;const out=await newPdf();const pj=await pdfjsOpen(before);
    for(let i=1;i<=pj.numPages;i++){
      const page=await pj.getPage(i);const vp1=page.getViewport({scale:1,rotation:page.rotate});
      const {canvas}=await renderPdfPage(page,dpi/72);const img=await out.embedJpg(await canvasBytes(canvas,'image/jpeg',q));
      out.addPage([vp1.width,vp1.height]).drawImage(img,{x:0,y:0,width:vp1.width,height:vp1.height});
    }
    bytes=await savePdf(out);note='pages flattened to images (text is no longer selectable)';
  }else{
    const r=await shrinkPdfImages(before,+$('#pg_cedge').value,q);bytes=r.bytes;
    note=`${r.done} photo(s) shrunk`+(r.skipped?`, ${r.skipped} image(s) left as they were (unsupported type)`:'');
  }
  if(bytes.length>=before.length){toast(`Couldn't make it smaller (${fmtBytes(before.length)}). Try “Flatten pages” or lower quality.`,true);return;}
  download(new Blob([bytes]),outName()+'_compressed.pdf');
  toast(`${fmtBytes(before.length)} → ${fmtBytes(bytes.length)} (${Math.round(100-bytes.length/before.length*100)}% smaller) · ${note}`);
});
async function shrinkPdfImages(bytes,maxEdge,q){
  const {PDFName,PDFRawStream,PDFNumber,PDFArray,PDFDict}=PDFLib;
  const doc=await loadPdfLib(bytes);let done=0,skipped=0;
  for(const [ref,obj] of doc.context.enumerateIndirectObjects()){
    if(!(obj instanceof PDFRawStream))continue;const d=obj.dict;
    const st=d.get(PDFName.of('Subtype'));if(!st||st.toString()!=='/Image')continue;
    const f=d.get(PDFName.of('Filter'));const fs=f instanceof PDFArray?f.asArray().map(String):f?[String(f)]:[];
    const cs=d.get(PDFName.of('ColorSpace'));const csS=cs?String(doc.context.lookup(cs)):'';
    if(fs.length!==1||fs[0]!=='/DCTDecode'||d.has(PDFName.of('Decode'))||/CMYK|Separation|DeviceN|Indexed/.test(csS)||d.has(PDFName.of('ImageMask'))){skipped++;continue;}
    try{
      const bmp=await createImageBitmap(new Blob([obj.contents],{type:'image/jpeg'}));
      const s=Math.min(1,maxEdge/Math.max(bmp.width,bmp.height));
      const c=document.createElement('canvas');c.width=Math.max(1,Math.round(bmp.width*s));c.height=Math.max(1,Math.round(bmp.height*s));
      c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
      const nb=await canvasBytes(c,'image/jpeg',q);
      if(nb.length>=obj.contents.length*0.95)continue;
      d.set(PDFName.of('Width'),PDFNumber.of(c.width));d.set(PDFName.of('Height'),PDFNumber.of(c.height));
      d.set(PDFName.of('ColorSpace'),PDFName.of('DeviceRGB'));d.set(PDFName.of('BitsPerComponent'),PDFNumber.of(8));d.delete(PDFName.of('DecodeParms'));
      doc.context.assign(ref,PDFRawStream.of(d,nb));done++;
    }catch(e){skipped++;}
  }
  return {bytes:await savePdf(doc),done,skipped};
}
