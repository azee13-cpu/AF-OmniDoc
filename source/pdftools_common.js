/* ================= PDF tools: shared helpers ================= */
const b64ToU8=b64=>{const s=atob(b64);const u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u;};
const _blobCache={};
function blobURLFromEmbedded(id,type,prefix=''){
  if(_blobCache[id])return _blobCache[id];
  const parts=[];if(prefix)parts.push(prefix);
  for(const one of id.split('+'))parts.push(b64ToU8(document.getElementById(one).textContent.trim()));
  return _blobCache[id]=URL.createObjectURL(new Blob(parts,{type}));
}
let _pdfjsReady=false;
function PJ(){
  if(!_pdfjsReady){pdfjsLib.GlobalWorkerOptions.workerSrc=blobURLFromEmbedded('b64-pdfjs-worker','text/javascript');_pdfjsReady=true;}
  return pdfjsLib;
}
async function pdfjsOpen(bytes){return PJ().getDocument({data:bytes.slice(),isEvalSupported:false,useSystemFonts:true}).promise;}
const MAX_CANVAS_PX=15e6;
async function renderPdfPage(page,scale,extraRot=0,opts={}){
  const rotation=((page.rotate+extraRot)%360+360)%360;
  let vp=page.getViewport({scale,rotation});
  if(vp.width*vp.height>MAX_CANVAS_PX){scale*=Math.sqrt(MAX_CANVAS_PX/(vp.width*vp.height));vp=page.getViewport({scale,rotation});}
  const c=document.createElement('canvas');c.width=Math.max(1,Math.floor(vp.width));c.height=Math.max(1,Math.floor(vp.height));
  const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
  await page.render({canvasContext:ctx,viewport:vp,optionalContentConfigPromise:opts&&opts.oc}).promise;
  return {canvas:c,vp,scale};
}
const canvasBlob=(c,type='image/jpeg',q=0.9)=>new Promise(r=>c.toBlob(r,type,q));
const canvasBytes=async(c,type='image/jpeg',q=0.9)=>new Uint8Array(await (await canvasBlob(c,type,q)).arrayBuffer());
async function loadPdfLib(bytes){
  const d=await PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true,updateMetadata:false});
  if(d.isEncrypted)throw new Error('this PDF is password-protected; open and re-save it without a password first');
  return d;
}
const newPdf=()=>PDFLib.PDFDocument.create({updateMetadata:false});
const savePdf=d=>d.save({useObjectStreams:true});
function zipDownload(files,name){
  const z={};for(const [n,d] of Object.entries(files))z[n]=[d,{level:0,mtime:new Date(1980,0,2)}];
  download(new Blob([fflate.zipSync(z)]),name);
}
// embed any image (bytes) into a pdf-lib doc. Formats other than JPG/PNG go through a canvas.
async function embedAnyImage(doc,bytes,mime){
  if(bytes[0]===0xFF&&bytes[1]===0xD8){try{return await doc.embedJpg(bytes)}catch(e){}}
  if(bytes[0]===0x89&&bytes[1]===0x50){try{return await doc.embedPng(bytes)}catch(e){}}
  const bmp=await createImageBitmap(new Blob([bytes],{type:mime||'image/png'}),{imageOrientation:'from-image'});
  const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;c.getContext('2d').drawImage(bmp,0,0);
  return doc.embedPng(await canvasBytes(c,'image/png'));
}
// JPEGs carry their own rotation flag; bake it in so the page is upright
async function uprightImageBytes(bytes,mime){
  if(bytes[0]===0xFF&&bytes[1]===0xD8){
    try{const {orient}=stripJpeg(bytes,null);if(orient===1)return {bytes,mime:'image/jpeg'};}catch(e){return {bytes,mime}}
    const bmp=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}),{imageOrientation:'from-image'});
    const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;c.getContext('2d').drawImage(bmp,0,0);
    return {bytes:await canvasBytes(c,'image/jpeg',0.92),mime:'image/jpeg'};
  }
  return {bytes,mime};
}
function parseRanges(str,max){
  const out=[];
  for(const part of str.split(/[,;]+/).map(s=>s.trim()).filter(Boolean)){
    const m=part.match(/^(\d+)\s*(?:-|–|to)\s*(\d+|end)?$/i)||part.match(/^(\d+)$/);
    if(!m)throw new Error(`can't read range "${part}"`);
    const a=+m[1],b=m[2]===undefined?(part.includes('-')?max:a):(m[2].toLowerCase()==='end'?max:+m[2]);
    if(a<1||b>max||a>b)throw new Error(`range "${part}" is outside pages 1–${max}`);
    const r=[];for(let i=a;i<=b;i++)r.push(i-1);out.push({label:part.replace(/\s+/g,''),idx:r});
  }
  if(!out.length)throw new Error('enter page ranges, e.g. 1-3, 4-6');
  return out;
}
function toast(msg,bad=false){
  const t=document.createElement('div');t.className='toast'+(bad?' bad':'');t.textContent=msg;document.body.appendChild(t);
  setTimeout(()=>t.classList.add('show'),10);setTimeout(()=>{t.classList.remove('show');setTimeout(()=>t.remove(),400)},bad?6000:3500);
}
async function busy(btn,fn){
  const old=btn.textContent;btn.disabled=true;btn.textContent='Working…';
  try{await fn();}catch(e){console.error(e);toast('Error: '+(e.message||e),true);}finally{btn.disabled=false;btn.textContent=old;}
}
const PT_PER_MM=72/25.4,A4=[595.28,841.89];
async function readFiles(files){const out=[];for(const f of files)out.push({name:f.name,type:f.type,bytes:new Uint8Array(await f.arrayBuffer())});return out;}
const isPdf=f=>f.type==='application/pdf'||/\.pdf$/i.test(f.name)||(f.bytes&&f.bytes[0]===0x25&&f.bytes[1]===0x50&&f.bytes[2]===0x44);
const isImg=f=>/^image\//.test(f.type)||/\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?)$/i.test(f.name);
// Save one file, letting the person choose name and folder where the platform allows it.
// Returns where it went, or null if they cancelled.
async function saveFile(blob,name){
  if(window.__TAURI_INTERNALS__){
    try{return await window.__TAURI_INTERNALS__.invoke('save_file',new Uint8Array(await blob.arrayBuffer()),{headers:{'x-file-name':encodeURIComponent(name),'x-ask':'1'}});}
    catch(e){if(String(e).includes('cancelled'))return null;throw new Error(String(e));}
  }
  if(window.showSaveFilePicker){
    let h=null;try{h=await window.showSaveFilePicker({suggestedName:name});}catch(e){if(e.name==='AbortError')return null;}
    if(h){const w=await h.createWritable();await w.write(blob);await w.close();return h.name;}
  }
  download(blob,name);return name+' (in Downloads)';
}

/* About dialog (logo click) */
(function(){const b=document.getElementById('brandbtn'),d=document.getElementById('aboutdlg');if(!b||!d)return;
 const open=()=>d.showModal?d.showModal():d.setAttribute('open','');
 b.addEventListener('click',open);b.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}});
 document.getElementById('aboutclose').addEventListener('click',()=>d.close());
 d.addEventListener('click',e=>{if(e.target===d)d.close();});})();

/* theme: automatic (follows the system), light or dark; remembered on this device */
(function(){const btn=document.getElementById('themebtn');if(!btn)return;const mq=window.matchMedia?matchMedia('(prefers-color-scheme: dark)'):null;
 const modes=['auto','light','dark'],label={auto:'Auto',light:'Light',dark:'Dark'};
 let mode='auto';try{mode=localStorage.getItem('af-theme')||'auto';}catch(e){}if(!modes.includes(mode))mode='auto';
 const apply=()=>{const dark=mode==='dark'||(mode==='auto'&&mq&&mq.matches);document.documentElement.dataset.theme=dark?'dark':'light';btn.textContent='Theme: '+label[mode];};
 btn.addEventListener('click',()=>{mode=modes[(modes.indexOf(mode)+1)%3];try{localStorage.setItem('af-theme',mode);}catch(e){}apply();});
 if(mq&&mq.addEventListener)mq.addEventListener('change',apply);apply();})();
