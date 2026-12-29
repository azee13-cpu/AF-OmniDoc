/* ================= PDF text engine: lines, fonts, colours, removing original text ================= */
// ---- 1. Find the lines of text on a page (pdf.js) ----
const _fontInfoCache=new WeakMap();
function cleanFontFamily(raw){
  let n=String(raw||'').replace(/^[A-Za-z0-9]{6}\+/,'').split(/[-,]/)[0].replace(/(PS)?MT$/,'').replace(/PS$/,'');
  n=n.replace(/(Bold|Italic|Oblique|Regular|Roman|Light|Medium|Semibold|SemiBold|Black|Heavy|Book|Demi)+$/,'')||n;
  return n.replace(/([a-z])([A-Z])/g,'$1 $2').trim();
}
function pdfFontInfo(page,styles,fn){
  let cache=_fontInfoCache.get(page);if(!cache){cache={};_fontInfoCache.set(page,cache);}
  if(cache[fn])return cache[fn];
  let f=null;try{if(page.commonObjs.has(fn))f=page.commonObjs.get(fn);}catch(e){}
  const name=(f&&f.name)||'',generic=(styles&&styles[fn]&&styles[fn].fontFamily)||'';
  const family=cleanFontFamily(name);
  const mono=generic==='monospace'||/courier|mono|consol/i.test(name);
  const serif=!mono&&(generic==='serif'||/times|georgia|garamond|cambria|minion|palatino|antiqua|bookman|century|serif(?!.*sans)/i.test(name)&&!/sans/i.test(name));
  const bold=!!(f&&(f.bold||f.black))||/bold|black|heavy|semibold|demi/i.test(name);
  const italic=!!(f&&f.italic)||/italic|oblique/i.test(name);
  return cache[fn]={family,mono,serif,bold,italic};
}
// Returns line segments in PDF user space: {x0,x1,y (baseline),size,text,runs:[{text,font}],font}
async function pageTextLines(page){
  const tc=await page.getTextContent();try{await page.getOperatorList();}catch(e){}
  const segs=[];let cur=null;
  const last=()=>cur.runs[cur.runs.length-1];
  for(const it of tc.items){
    if(!('str' in it))continue;
    const [a,b,c,d,e,f]=it.transform;
    if(Math.abs(b)>1e-3||Math.abs(c)>1e-3||a<=0||d<=0){cur=null;continue;}   // rotated or mirrored text: not editable
    if(!it.str){if(it.hasEOL)cur=null;continue;}
    const size=d,font=pdfFontInfo(page,tc.styles,it.fontName);
    const brk=!cur||Math.abs(f-cur.y)>cur.size*0.35||e<cur.x1-cur.size*0.5||e-cur.x1>cur.size*1.2||Math.abs(size-cur.size)>cur.size*0.25;
    if(brk){if(!it.str.trim()){cur=null;continue;}cur={x0:e,x1:e,y:f,size,runs:[]};segs.push(cur);}
    else if(e-cur.x1>size*0.2&&!/\s$/.test(last().text)&&!/^\s/.test(it.str))last().text+=' ';
    if(cur.runs.length&&last().fn===it.fontName)last().text+=it.str;else cur.runs.push({text:it.str,fn:it.fontName,font});
    cur.x1=Math.max(cur.x1,e+(it.width||0));
    if(it.hasEOL)cur=null;
  }
  return segs.map(s=>{
    s.runs.forEach(r=>r.text=r.text.replace(/\s+/g,' '));
    s.runs[0].text=s.runs[0].text.replace(/^\s+/,'');const l=s.runs[s.runs.length-1];l.text=l.text.replace(/\s+$/,'');
    s.runs=s.runs.filter(r=>r.text);s.text=s.runs.map(r=>r.text).join('');
    s.font=s.runs.reduce((m,r)=>r.text.length>m.text.length?r:m,s.runs[0]||{font:{}}).font;
    return s;
  }).filter(s=>s.text.trim());
}
// Text and background colour of a segment, read from a rendered page. canvas is drawn at `sc` × the scale-1 viewport.
function segColours(canvas,sc,vp1,s){
  const [ax,ay]=vp1.convertToViewportPoint(s.x0,s.y+s.size*0.8),[bx,by]=vp1.convertToViewportPoint(s.x1,s.y-s.size*0.2);
  const x=Math.max(0,Math.floor(Math.min(ax,bx)*sc)),y=Math.max(0,Math.floor(Math.min(ay,by)*sc));
  const w=Math.min(canvas.width-x,Math.ceil(Math.abs(bx-ax)*sc)),h=Math.min(canvas.height-y,Math.ceil(Math.abs(by-ay)*sc));
  if(w<1||h<1)return {fg:'#000000',bg:'#ffffff'};
  const d=canvas.getContext('2d').getImageData(x,y,w,h).data;const cnt=new Map();
  for(let i=0;i<d.length;i+=4){const k=(d[i]>>4)<<8|(d[i+1]>>4)<<4|(d[i+2]>>4);cnt.set(k,(cnt.get(k)||0)+1);}
  let bk=0,bn=-1;for(const [k,n] of cnt)if(n>bn){bn=n;bk=k;}
  let br=0,bgc=0,bb=0,n=0;for(let i=0;i<d.length;i+=4)if(((d[i]>>4)<<8|(d[i+1]>>4)<<4|(d[i+2]>>4))===bk){br+=d[i];bgc+=d[i+1];bb+=d[i+2];n++;}
  br/=n;bgc/=n;bb/=n;
  let best=-1,fi=0;for(let i=0;i<d.length;i+=4){const dist=(d[i]-br)**2+(d[i+1]-bgc)**2+(d[i+2]-bb)**2;if(dist>best){best=dist;fi=i;}}
  const hex=(r,g,b)=>'#'+[r,g,b].map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
  return {fg:best<900?'#000000':hex(d[fi],d[fi+1],d[fi+2]),bg:hex(br,bgc,bb)};
}
// Standard PDF font closest to the original (the original font is usually only a partial copy, so new letters can't use it)
function stdFontKey(f){
  f=f||{};const fam=f.mono?'Courier':f.serif?'TimesRoman':'Helvetica';
  if(fam==='TimesRoman')return fam+(f.bold&&f.italic?'BoldItalic':f.bold?'Bold':f.italic?'Italic':'');
  return fam+(f.bold&&f.italic?'BoldOblique':f.bold?'Bold':f.italic?'Oblique':'');
}

// ---- 2. Read a page's drawing instructions and remove chosen text from them (pdf-lib) ----
const CS_WS=new Uint8Array(256);[0,9,10,12,13,32].forEach(c=>CS_WS[c]=1);
const CS_DL=new Uint8Array(256);for(const ch of '()<>[]{}/%')CS_DL[ch.charCodeAt(0)]=1;
function csOps(u8){
  const n=u8.length,ops=[];let i=0,args=[],st=-1;
  const lat=(s,e)=>{let t='';for(let k=s;k<e;k++)t+=String.fromCharCode(u8[k]);return t;};
  const skip=()=>{for(;;){while(i<n&&CS_WS[u8[i]])i++;if(i<n&&u8[i]===37){while(i<n&&u8[i]!==10&&u8[i]!==13)i++;continue;}return;}};
  function val(){
    const c=u8[i];
    if(c===40){let d=0;for(;i<n;i++){const k=u8[i];if(k===92){i++;continue;}if(k===40)d++;else if(k===41&&--d===0){i++;break;}}return {s:1};}
    if(c===60){
      if(u8[i+1]===60){i+=2;for(;;){skip();if(i>=n)break;if(u8[i]===62&&u8[i+1]===62){i+=2;break;}val();}return {dict:1};}
      while(i<n&&u8[i]!==62)i++;i++;return {s:1};
    }
    if(c===91){i++;const a=[];for(;;){skip();if(i>=n)break;if(u8[i]===93){i++;break;}a.push(val());}return a;}
    if(c===47){i++;const s=i;while(i<n&&!CS_WS[u8[i]]&&!CS_DL[u8[i]])i++;return {name:lat(s,i)};}
    const s=i;while(i<n&&!CS_WS[u8[i]]&&!CS_DL[u8[i]])i++;
    if(i===s){i++;return {junk:1};}
    const t=lat(s,i);if(/^[+\-]?(\d+\.?\d*|\.\d+)$/.test(t))return +t;
    return {kw:t};
  }
  for(;;){
    skip();if(i>=n)break;if(st<0)st=i;const v=val();
    if(v&&v.kw!==undefined&&v.kw!=='true'&&v.kw!=='false'&&v.kw!=='null'){
      if(v.kw==='BI'){   // inline image: skip its binary data
        for(;;){skip();if(i>=n)break;const t=val();if(t&&t.kw==='ID')break;}
        i++;let j=i;while(j<n-1&&!(u8[j]===69&&u8[j+1]===73&&CS_WS[u8[j-1]]&&(j+2>=n||CS_WS[u8[j+2]])))j++;
        i=Math.min(n,j+2);ops.push({op:'BI',args:[],s:st,e:i});
      }else ops.push({op:v.kw,args,s:st,e:i});
      args=[];st=-1;
    }else args.push(v);
  }
  return ops;
}
// Where each text-drawing instruction starts, in page coordinates
function csShowOrigins(ops){
  const mul=(a,b)=>[a[0]*b[0]+a[1]*b[2],a[0]*b[1]+a[1]*b[3],a[2]*b[0]+a[3]*b[2],a[2]*b[1]+a[3]*b[3],a[4]*b[0]+a[5]*b[2]+b[4],a[4]*b[1]+a[5]*b[3]+b[5]];
  const num=a=>Array.isArray(a)&&a.length===6&&a.every(v=>typeof v==='number');
  let g={ctm:[1,0,0,1,0,0],TL:0,fs:0};const stack=[];let Tm=[1,0,0,1,0,0],Tlm=Tm;const out=[];
  const td=(x,y)=>{Tlm=mul([1,0,0,1,+x||0,+y||0],Tlm);Tm=Tlm;};
  ops.forEach((o,k)=>{const a=o.args;switch(o.op){
    case 'q':stack.push({...g});break;
    case 'Q':if(stack.length)g=stack.pop();break;
    case 'cm':if(num(a))g.ctm=mul(a,g.ctm);break;
    case 'BT':Tm=Tlm=[1,0,0,1,0,0];break;
    case 'Td':td(a[0],a[1]);break;
    case 'TD':g.TL=-(+a[1]||0);td(a[0],a[1]);break;
    case 'Tm':if(num(a))Tm=Tlm=a.slice();break;
    case 'T*':td(0,-g.TL);break;
    case 'TL':g.TL=+a[0]||0;break;
    case 'Tf':g.fs=+a[1]||0;break;
    case "'":case '"':td(0,-g.TL);// falls through
    case 'Tj':case 'TJ':{const M=mul(Tm,g.ctm);out.push({k,x:M[4],y:M[5],size:Math.abs(g.fs)*Math.hypot(M[2],M[3])});}
  }});
  return out;
}
function streamBytes(s){
  if(s instanceof PDFLib.PDFRawStream)return PDFLib.decodePDFRawStream(s).decode();
  if(typeof s.getUnencodedContents==='function')return s.getUnencodedContents();
  return s.getContents();
}
// Removes every text instruction on the page for which match({x,y,size}) is true. Returns how many were removed.
function removeTextOnPage(doc,pageIndex,match){
  const {PDFName,PDFArray,PDFRef}=PDFLib;
  const page=doc.getPage(pageIndex),raw=page.node.get(PDFName.of('Contents'));if(!raw)return 0;
  const refs=raw instanceof PDFArray?raw.asArray():[raw];
  const parts=refs.map(r=>streamBytes(r instanceof PDFRef?doc.context.lookup(r):r));
  const all=new Uint8Array(parts.reduce((t,p)=>t+p.length+1,0));let o=0;for(const p of parts){all.set(p,o);o+=p.length;all[o++]=10;}
  const ops=csOps(all),hits=csShowOrigins(ops).filter(match);if(!hits.length)return 0;
  const chunks=[];let prev=0;
  for(const h of hits){const op=ops[h.k];chunks.push(all.subarray(prev,op.s));
    if(op.op==="'")chunks.push(TE.encode('T*'));
    else if(op.op==='"')chunks.push(TE.encode(`${+op.args[0]||0} Tw ${+op.args[1]||0} Tc T*`));
    prev=op.e;}
  chunks.push(all.subarray(prev));
  const out=new Uint8Array(chunks.reduce((t,c)=>t+c.length,0));o=0;for(const c of chunks){out.set(c,o);o+=c.length;}
  page.node.set(PDFName.of('Contents'),doc.context.register(doc.context.flateStream(out)));
  // delete the old streams so the removed text isn't left inside the file
  const used=new Set();doc.getPages().forEach((p,i)=>{if(i===pageIndex)return;const c=p.node.get(PDFName.of('Contents'));(c instanceof PDFArray?c.asArray():[c]).forEach(r=>{if(r instanceof PDFRef)used.add(r.toString())});});
  refs.forEach(r=>{if(r instanceof PDFRef&&!used.has(r.toString()))doc.context.delete(r);});
  return hits.length;
}
const segMatch=s=>h=>Math.abs(h.y-s.y)<=s.size*0.35&&h.x>=s.x0-s.size*0.3&&h.x<=s.x1-s.size*0.1;
// Is any of the segment's original text still there? (e.g. it sat inside a nested object we don't rewrite)
async function segsStillPresent(bytes,segsByPage){
  const pj=await pdfjsOpen(bytes);const left=new Set();
  for(const [pi,segs] of segsByPage){
    const tc=await (await pj.getPage(pi+1)).getTextContent();
    for(const s of segs)if(tc.items.some(it=>it.str&&it.str.trim()&&Math.abs(it.transform[5]-s.y)<=s.size*0.35&&it.transform[4]>=s.x0-1&&it.transform[4]<=s.x1-s.size*0.1))left.add(s);
  }
  return left;
}
