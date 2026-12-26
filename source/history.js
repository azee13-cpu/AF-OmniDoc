/* ---- version history + autosave (kept on this device, in the app's own storage) ---- */
const VH={db:null,lastAuto:0,MAX_PER_DOC:12,MAX_TOTAL:400*1048576};
function vhDb(){return VH.db||(VH.db=new Promise((res,rej)=>{
  if(!window.indexedDB)return rej(new Error('no storage'));
  const r=indexedDB.open('afomnidoc',1);
  r.onupgradeneeded=()=>{const s=r.result.createObjectStore('versions',{keyPath:'id',autoIncrement:true});s.createIndex('doc','doc');};
  r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);}));}
const vhTx=async(mode,fn)=>{const db=await vhDb();return new Promise((res,rej)=>{const t=db.transaction('versions',mode),s=t.objectStore('versions');let out;
  try{out=fn(s);}catch(e){return rej(e);}t.oncomplete=()=>res(out&&out.result!==undefined?out.result:out);t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error);});};
const vhKey=n=>String(n||'').toLowerCase();
async function vhAll(){const db=await vhDb();return new Promise((res,rej)=>{const r=db.transaction('versions').objectStore('versions').getAll();r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});}
async function vhList(doc){return (await vhAll()).filter(v=>v.doc===vhKey(doc)).sort((a,b)=>b.ts-a.ts);}
async function vhDelete(id){await vhTx('readwrite',s=>s.delete(id));}
async function vhAdd(doc,label,bytes,auto){
  try{
    const all=(await vhAll()).filter(v=>v.doc===vhKey(doc));
    if(auto)for(const v of all.filter(v=>v.auto))await vhDelete(v.id);           // only one autosave slot per document
    await vhTx('readwrite',s=>s.add({doc:vhKey(doc),name:doc,label,ts:Date.now(),size:bytes.length,auto:!!auto,bytes:bytes.slice()}));
    await vhPrune(doc);
  }catch(e){console.warn('history',e);}
}
async function vhPrune(doc){
  let all=await vhAll();
  const mine=all.filter(v=>v.doc===vhKey(doc)&&!v.auto&&v.label!=='Original').sort((a,b)=>b.ts-a.ts);
  for(const v of mine.slice(VH.MAX_PER_DOC))await vhDelete(v.id);
  all=await vhAll();let total=all.reduce((a,v)=>a+v.size,0);
  for(const v of all.filter(v=>v.label!=='Original').sort((a,b)=>a.ts-b.ts)){if(total<=VH.MAX_TOTAL)break;await vhDelete(v.id);total-=v.size;}
}
const vhTime=ts=>new Date(ts).toLocaleString([], {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
async function vhOnOpen(){
  const doc=ED.file.name;
  try{
    const list=await vhList(doc);
    if(!list.some(v=>v.label==='Original'&&v.size===ED.file.bytes.length))await vhAdd(doc,'Original',ED.file.bytes);
    const auto=list.find(v=>v.auto),lastSave=list.find(v=>!v.auto&&v.label!=='Original');
    const bar=$('#recover');
    if(auto&&(!lastSave||auto.ts>lastSave.ts)&&auto.size!==ED.file.bytes.length){
      bar.hidden=false;$('#rec_txt').textContent=`An autosaved copy from ${vhTime(auto.ts)} exists for this file.`;
      $('#rec_go').onclick=async()=>{bar.hidden=true;await edOpen(auto.bytes,doc,{noSnap:true});setDirty(true);toast('Autosaved copy restored');};
      $('#rec_no').onclick=()=>{bar.hidden=true;};
    }else bar.hidden=true;
  }catch(e){console.warn(e);}
}
async function vhOnSave(name,bytes){await vhAdd(name,'Saved',bytes);if(ED.file){const l=await vhList(ED.file.name).catch(()=>[]);for(const v of l.filter(v=>v.auto))await vhDelete(v.id);}}
/* autosave: every 60 s while there are unsaved changes, built exactly as a save would build it */
setInterval(async()=>{
  if(!ED.file||!ED.dirty||ED.busyAuto||document.querySelector('dialog[open]'))return;
  if(ED.dirtyAt&&ED.dirtyAt<=VH.lastAuto)return;
  ED.busyAuto=true;
  try{const r=await buildEditedPdf(false);await vhAdd(ED.file.name,'Autosave',r.bytes,true);VH.lastAuto=Date.now();$('#ed_dirty').textContent='● Unsaved changes · autosaved '+new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});}
  catch(e){console.warn('autosave',e);}finally{ED.busyAuto=false;}
},60000);
/* history dialog */
async function openHistory(){
  if(!ED.file)return;const box=$('#hist_list');box.textContent='Loading…';$('#histdlg').showModal();
  const list=await vhList(ED.file.name).catch(()=>[]);
  if(!list.length){box.innerHTML='<div class="stats">No versions yet. A version is kept each time you save.</div>';return;}
  box.innerHTML=list.map(v=>`<div class="hrow" data-id="${v.id}"><div><b>${esc(v.label)}</b> <span class="stats">${vhTime(v.ts)} · ${fmtBytes(v.size)}</span></div><div class="row"><button class="btn sec mini" data-a="open">Open</button><button class="btn sec mini" data-a="dl">Save a copy…</button><button class="btn sec mini" data-a="del">Delete</button></div></div>`).join('');
}
$('#ed_hist').onclick=openHistory;$('#hist_close').onclick=()=>$('#histdlg').close();
$('#hist_list').addEventListener('click',async ev=>{
  const b=ev.target.closest('button[data-a]');if(!b)return;const id=+b.closest('.hrow').dataset.id;
  const v=(await vhAll()).find(x=>x.id===id);if(!v)return;
  if(b.dataset.a==='del'){await vhDelete(id);openHistory();}
  else if(b.dataset.a==='dl'){const w=await saveFile(new Blob([v.bytes],{type:'application/pdf'}),baseName(v.name)+' ('+v.label.toLowerCase()+').pdf');if(w)toast('Saved: '+w);}
  else if(b.dataset.a==='open'){if(ED.dirty&&!confirm('You have unsaved changes. Open this version anyway?'))return;$('#histdlg').close();await edOpen(v.bytes,v.name,{noSnap:true});toast('Opened version from '+vhTime(v.ts));}
});
