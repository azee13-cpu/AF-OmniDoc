/* ---- installed (system) fonts: listing, screen use and PDF embedding ---- */
const SYSF={fams:new Map(),loaded:false,note:''};
const sysKey=(b,i)=>(b?'b':'r')+(i?'i':'');
const cssFam=k=>typeof k==='string'&&k.startsWith('sys:')?`"${k.slice(4).replace(/"/g,'')}", Helvetica, Arial, sans-serif`:CSSFONT[k]||CSSFONT.Helvetica;
function sysAddFace(family,style,load){
  if(!family)return;style=style||'';
  const b=/bold|black|heavy/i.test(style)&&!/semi|demi|extra\s?light|thin/i.test(style),i=/italic|oblique/i.test(style);
  const plain=/^(regular|normal|roman|book|bold|italic|bold italic|oblique|bold oblique)?$/i.test(style.trim());
  let f=SYSF.fams.get(family);if(!f){f={name:family,faces:{}};SYSF.fams.set(family,f);}
  const k=sysKey(b,i);if(!f.faces[k]||(plain&&!f.faces[k].plain))f.faces[k]={style,plain,load};
}
async function loadSystemFonts(){
  const T=window.__TAURI_INTERNALS__;
  if(T){
    const list=await T.invoke('list_fonts');
    for(const f of list)sysAddFace(f.family,f.style,async()=>new Uint8Array(await T.invoke('read_font',{path:f.path})));
  }else if(window.queryLocalFonts){
    const list=await window.queryLocalFonts();
    for(const f of list)sysAddFace(f.family,f.style,async()=>new Uint8Array(await (await f.blob()).arrayBuffer()));
  }else throw new Error("This browser can't list installed fonts. Use the desktop app, or Chrome / Edge.");
  SYSF.loaded=true;fillFontSelect();
  return SYSF.fams.size;
}
function fillFontSelect(){
  const sel=$('#ed_font');if(!sel)return;const cur=sel.value;sel.querySelector('optgroup')?.remove();
  const g=document.createElement('optgroup');g.label='Installed fonts ('+SYSF.fams.size+')';
  [...SYSF.fams.keys()].sort((a,b)=>a.localeCompare(b)).forEach(n=>{const o=document.createElement('option');o.value='sys:'+n;o.textContent=n;g.appendChild(o);});
  sel.appendChild(g);if([...sel.options].some(o=>o.value===cur))sel.value=cur;
}
// The face to embed for a text item: exact style if installed, else the regular one (and say so).
function sysFace(fontKey,bold,italic){
  const f=SYSF.fams.get(fontKey.slice(4));if(!f)return null;
  const exact=f.faces[sysKey(bold,italic)];if(exact)return {face:exact,exact:true,fam:f.name};
  const reg=f.faces[sysKey(false,false)]||Object.values(f.faces)[0];return reg?{face:reg,exact:!bold&&!italic,fam:f.name}:null;
}
/* Embed an installed font (subset) into a pdf-lib document. Returns null if it can't be done. */
async function embedSysFont(doc,cache,fontKey,bold,italic,rep){
  if(typeof fontkit==='undefined')return null;
  const s=sysFace(fontKey,bold,italic);if(!s)return null;
  const ck='sys|'+s.fam+'|'+s.face.style;if(cache[ck]!==undefined)return cache[ck];
  try{
    doc.registerFontkit(fontkit);const bytes=await s.face.load();
    if(bytes[0]===0x4F&&bytes[1]===0x54&&bytes[2]===0x54&&bytes[3]===0x4F){rep.push(`${s.fam}: this is an OpenType/CFF font, which can't be embedded reliably yet, so that text is saved as a picture`);return cache[ck]=null;}
    const probe=fontkit.create(bytes);const fs=probe['OS/2']&&probe['OS/2'].fsType;
    if(fs&&(fs&0x0002)){rep.push(`${s.fam}: the font's licence doesn't allow embedding, so that text is saved as a picture`);return cache[ck]=null;}
    const font=await doc.embedFont(bytes,{subset:true});
    if(!s.exact)rep.push(`${s.fam}: no ${bold?'bold ':''}${italic?'italic ':''}style installed, used ${s.face.style||'Regular'}`);
    return cache[ck]=font;
  }catch(e){console.warn('font embed failed',e);return cache[ck]=null;}
}
const fontCanDraw=(font,text)=>{try{const ft=font.embedder&&font.embedder.font;if(!ft||!ft.hasGlyphForCodePoint)return true;return [...text].every(ch=>ch==='\n'||ft.hasGlyphForCodePoint(ch.codePointAt(0)));}catch(e){return true;}};
