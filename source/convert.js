/* ================= Phase 2: one document model, five writers (DOCX, ODT, RTF, HTML, TXT) ================= */
const cvEsc=s=>xmlEsc(String(s)).replace(/"/g,'&quot;');
const cvHex=h=>String(h||'#000000').replace('#','').toUpperCase();
const cvLum=h=>{const n=parseInt(cvHex(h),16),r=n>>16&255,g=n>>8&255,b=n&255;return (0.2126*r+0.7152*g+0.0722*b)/255;};
const cvFam=f=>{f=f||{};const n=(f.family||'').replace(/[^A-Za-z0-9 \-]/g,'').trim();
  if(n&&!/^(Helvetica|Times|Courier|Symbol|Zapf|Arial MT|Type|Identity|Font)/i.test(n)&&!/^g_d\d/i.test(n))return n;return f.mono?'Courier New':f.serif?'Times New Roman':'Arial';};
const cvBlank=r=>!r.some(x=>x.t&&x.t.trim());
function cvMergeRuns(runs){const o=[];for(const r of runs){const p=o[o.length-1];
  if(p&&p.b===r.b&&p.i===r.i&&p.fam===r.fam&&Math.abs(p.size-r.size)<0.3&&p.col===r.col&&p.bg===r.bg)p.t+=r.t;else o.push({...r});}return o;}
const cvPlain=runs=>runs.map(r=>r.t).join('');

/* ---- reading one PDF page into blocks ---- */
async function cvPageRows(page,vp1){
  const segs=await pageTextLines(page);
  if(!segs.length)return {rows:[],segs};
  const sc=1.5;const {canvas}=await renderPdfPage(page,sc);
  segs.forEach(s=>{try{const c=segColours(canvas,sc,vp1,s);s.col=c.fg;s.bgc=c.bg;}catch(e){s.col='#000000';s.bgc='#ffffff';}});
  const rows=[];
  for(const s of segs){const r=rows[rows.length-1];
    if(r&&Math.abs(s.y-r.y)<Math.max(s.size,r.size)*0.3){r.cells.push(s);r.x1=Math.max(r.x1,s.x1);}
    else rows.push({y:s.y,size:s.size,cells:[s],x0:s.x0,x1:s.x1});}
  rows.forEach(r=>{r.cells.sort((a,b)=>a.x0-b.x0);r.x0=r.cells[0].x0;r.size=Math.max(...r.cells.map(c=>c.size));r.text=r.cells.map(c=>c.text).join('\t');});
  return {rows,segs};
}
const cvRuns=s=>{
  const hasBg=cvLum(s.bgc||'#ffffff')<0.9,light=cvLum(s.col||'#000')>0.8;
  const col=(s.col&&cvLum(s.col)<0.12)?null:s.col;
  return cvMergeRuns(s.runs.map(r=>{const f=r.font||{};return {t:r.text,b:!!f.bold,i:!!f.italic,fam:cvFam(f),size:Math.round(s.size*2)/2,col:col,bg:(hasBg&&(light||true))?s.bgc:null};}))
    .map(r=>({...r,bg:(r.bg&&cvLum(r.bg)<0.9)?r.bg:null}));
};
function cvTables(rows){      // returns items: {row} or {table:{rows:[{cells:[seg|null]}],cols}}
  const items=[];let i=0;
  while(i<rows.length){
    const r=rows[i];
    if(r.cells.length<2){items.push({row:r});i++;continue;}
    const n=r.cells.length;const grid=[r];let j=i+1;
    const colsOf=g=>g.cells.map(c=>({x0:c.x0,x1:c.x1}));let cols=colsOf(r);
    const find=c=>cols.findIndex(k=>Math.abs(c.x0-k.x0)<9||Math.abs(c.x1-k.x1)<9);
    while(j<rows.length){
      const q=rows[j],prev=grid[grid.length-1];
      if(q.cells.length<2||prev.y-q.y>Math.max(prev.size,q.size)*3.2||q.y>=prev.y)break;
      if(q.cells.length!==n&&!q.cells.every(c=>find(c)>=0))break;j++;grid.push(q);}
    if(grid.length>=2){
      const ref=grid.find(g=>g.cells.length===n&&g!==r)||r;cols=colsOf(ref);       // data rows set the columns; headers are often centred
      items.push({table:{cols,rows:grid.map(g=>{const cells=cols.map(()=>null);
        g.cells.forEach((c,idx)=>{const k=g.cells.length===n?idx:cols.findIndex(z=>Math.abs(c.x0-z.x0)<9||Math.abs(c.x1-z.x1)<9);if(k>=0)cells[k]=cells[k]?{...cells[k],text:cells[k].text+' '+c.text,runs:cells[k].runs.concat(c.runs)}:c;});return {y:g.y,cells};})}});
      i=j;
    }else{items.push({row:r});i++;}
  }
  return items;
}
const CV_LIST=/^(\u2022|\u25E6|\u25AA|\u25CF|[-\u2013\u2014*\u00B7])\s+|^(\d{1,2}[.)]|[a-z][.)]|\([a-z0-9]{1,2}\))\s+/;
function cvBlocks(items,pg){
  const out=[];let cur=null;const W=pg.w,L=pg.left,R=pg.right,body=pg.body;
  const flush=()=>{if(cur){cur.runs=cvMergeRuns(cur.runs);out.push(cur);cur=null;}};
  for(const it of items){
    if(it.table){flush();
      const widths=it.table.cols.map((c,k,a)=>k<a.length-1?a[k+1].x0-c.x0:Math.max(30,R-c.x0));
      out.push({type:'table',widths,rows:it.table.rows.map((r,ri)=>r.cells.map(c=>c?cvMergeRuns(cvRuns(c)):[]))});continue;}
    const r=it.row,s=r.cells[0];
    let runs;
    if(r.cells.length>1){runs=[];r.cells.forEach((c,k)=>{if(k)runs.push({t:'\t',b:false,i:false,fam:cvFam(c.font),size:Math.round(c.size*2)/2,col:null,bg:null});runs.push(...cvRuns(c));});}
    else runs=cvRuns(s);
    const text=cvPlain(runs).replace(/\t/g,' ');if(!text.trim())continue;
    const ratio=r.size/body,short=text.length<=120;
    const isHead=r.cells.length===1&&ratio>=1.15&&short;
    const centred=r.cells.length===1&&Math.abs((s.x0+s.x1)/2-W/2)<10&&(s.x1-s.x0)<(R-L)*0.85&&s.x0-L>W*0.06;
    const lm=text.match(CV_LIST);
    if(isHead){
      const lvl=ratio>=1.7?1:ratio>=1.35?2:3;
      if(cur&&cur.type==='h'&&cur.lvl===lvl&&cur.lastY-r.y<r.size*1.6){cur.runs.push({...runs[0],t:' '},...runs);cur.lastY=r.y;continue;}
      flush();cur={type:'h',lvl,runs,lastY:r.y,size:r.size,center:centred};continue;}
    if(lm&&r.cells.length===1){
      flush();const ordered=/^\(?[a-z0-9]/i.test(lm[0].trim())&&!/^[-\u2013\u2014*\u00B7\u2022]/.test(lm[0].trim());
      const stripped=runs.slice();stripped[0]={...stripped[0],t:stripped[0].t.replace(CV_LIST,'')};
      cur={type:'li',ordered,runs:stripped,lastY:r.y,x0:s.x0,size:r.size};continue;}
    const indent=Math.max(0,s.x0-L);
    if(cur&&(cur.type==='p'||cur.type==='li')&&!centred&&!cur.center&&r.cells.length===1&&cur.lastY-r.y>0&&cur.lastY-r.y<r.size*1.75&&Math.abs(r.size-cur.size)<0.6
       &&(cur.type==='li'?s.x0>=cur.x0-2:Math.abs(s.x0-cur.lastX0)<r.size*2.6)&&!(cur.endsSentence&&cur.lastX1<R-r.size*4)){
      const last=cur.runs[cur.runs.length-1];
      if(/[A-Za-z]-$/.test(last.t)&&/^[a-z]/.test(runs[0].t))last.t=last.t.slice(0,-1);else cur.runs.push({...runs[0],t:' '});
      cur.runs.push(...runs);cur.lastY=r.y;cur.lastX0=s.x0;cur.lastX1=s.x1;cur.endsSentence=/[.!?:\u201D")]\s*$/.test(text);continue;}
    flush();
    cur={type:'p',runs,lastY:r.y,size:r.size,lastX0:s.x0,lastX1:s.x1,center:centred,indent:(!centred&&indent>14)?Math.round(indent):0,endsSentence:/[.!?:\u201D")]\s*$/.test(text),tabs:r.cells.length>1};
  }
  flush();return out;
}
async function cvBuildModel(r,st){
  const pj=await pdfjsOpen(r.file.bytes);const pages=[];const hf={header:null,footer:null};
  const per=[];
  for(let i=0;i<pj.numPages;i++){
    const page=await pj.getPage(i+1);const vp1=page.getViewport({scale:1});const p=r.pages[i];
    st&&st(`Reading structure: page ${i+1} of ${pj.numPages}…`);
    if(p.source==='text'&&!page.rotate){const {rows}=await cvPageRows(page,vp1);per.push({page,vp1,rows,paras:null,H:vp1.height,W:vp1.width});}
    else per.push({page,vp1,rows:null,paras:p.paras,H:vp1.height,W:vp1.width,plain:true});
  }
  // body size and margins across the document
  const sizeW=new Map();per.forEach(p=>p.rows&&p.rows.forEach(r=>sizeW.set(Math.round(r.size*2)/2,(sizeW.get(Math.round(r.size*2)/2)||0)+r.text.length)));
  let body=11,best=-1;for(const [s,n] of sizeW)if(n>best){best=n;body=s;}
  // repeated header / footer lines (same text, top or bottom 7%, on most pages)
  const keyOf=t=>t.replace(/\d+/g,'#').replace(/\s+/g,' ').trim();const seen=new Map();
  per.forEach((p,pi)=>{if(!p.rows)return;p.rows.forEach(r=>{const top=r.y>p.H*0.93,bot=r.y<p.H*0.07;if(!top&&!bot)return;r.zone=top?'header':'footer';
    const k=r.zone+'|'+keyOf(r.text);if(!seen.has(k))seen.set(k,{pages:new Set(),first:r});seen.get(k).pages.add(pi);});});
  const textPages=per.filter(p=>p.rows).length,need=Math.max(2,Math.ceil(textPages*0.6));
  const repeated=new Set();for(const [k,v] of seen)if(v.pages.size>=need){repeated.add(k);const z=k.split('|')[0];if(!hf[z])hf[z]={text:v.first.text.replace(/\t/g,' '),key:k.split('|')[1],runs:cvMergeRuns(v.first.cells.flatMap(cvRuns)),center:Math.abs((v.first.x0+v.first.x1)/2-per[0].W/2)<per[0].W*0.08};}
  const flags={headers:0,tables:0,lists:0,headings:0,plainPages:per.filter(p=>p.plain).length};
  for(const p of per){
    if(p.plain){pages.push({w:p.W,h:p.H,blocks:p.paras.map(t=>({type:'p',runs:[{t,b:false,i:false,fam:'Arial',size:11,col:null,bg:null}],plain:true}))});continue;}
    let rows=p.rows.filter(r=>!(r.zone&&repeated.has(r.zone+'|'+keyOf(r.text))));
    const xs=rows.filter(r=>r.size<=body*1.05).map(r=>r.x0).sort((a,b)=>a-b),xe=rows.filter(r=>r.size<=body*1.05).map(r=>r.x1).sort((a,b)=>a-b);
    const pg={w:p.W,left:xs.length?xs[Math.floor(xs.length*0.1)]:50,right:xe.length?xe[Math.floor(xe.length*0.9)]:p.W-50,body};
    pg.w=p.W;const blocks=cvBlocks(cvTables(rows),pg);pages.push({w:p.W,h:p.H,blocks});
  }
  // join paragraphs that run across a page break
  for(let i=1;i<pages.length;i++){const a=pages[i-1].blocks,b=pages[i].blocks,x=a[a.length-1],y=b[0];
    if(x&&y&&x.type==='p'&&y.type==='p'&&!x.plain&&!y.plain&&!/[.!?:\u201D")]\s*$/.test(cvPlain(x.runs))&&/^[a-z]/.test(cvPlain(y.runs))){x.runs=cvMergeRuns(x.runs.concat([{...y.runs[0],t:' '}],y.runs));b.shift();}}
  const blocks=pages.flatMap(p=>p.blocks);
  flags.tables=blocks.filter(b=>b.type==='table').length;flags.lists=blocks.filter(b=>b.type==='li').length;flags.headings=blocks.filter(b=>b.type==='h').length;
  flags.headers=(hf.header?1:0)+(hf.footer?1:0);
  return {name:baseName(r.file.name),w:pages[0]?pages[0].w:595.28,h:pages[0]?pages[0].h:841.89,blocks,header:hf.header,footer:hf.footer,flags,body};
}
function cvModelFromImages(r){   // photos / scans: plain paragraphs
  const pages=r.pages;const blocks=pages.flatMap(p=>p.paras.map(t=>({type:'p',runs:[{t,b:false,i:false,fam:'Arial',size:11,col:null,bg:null}],plain:true})));
  return {name:baseName(r.file.name),w:A4[0],h:A4[1],blocks,header:null,footer:null,flags:{headers:0,tables:0,lists:0,headings:0,plainPages:pages.length},body:11};
}
async function cvModel(r,st){if(r.model)return r.model;r.model=isPdf(r.file)?await cvBuildModel(r,st):cvModelFromImages(r);return r.model;}
const cvDropPageNum=h=>{if(!h)return null;if(!/#/.test(h.key||''))return h.text;return h.text.replace(/\d+/g,'').replace(/\s{2,}/g,' ').trim().replace(/^(page|p\.)(\s+of)?$/i,'').trim();};

/* ---- writers ---- */
function cvHtmlBody(m){
  const run=r=>{if(r.t==='\t')return '<span style="display:inline-block;width:2em"></span>';
    let st=`font-family:'${cvEsc(r.fam)}',sans-serif;font-size:${r.size}pt;`+(r.col?`color:${r.col};`:'')+(r.bg?`background:${r.bg};padding:0 2px;`:'');
    let s=`<span style="${st}">${cvEsc(r.t)}</span>`;if(r.b)s=`<b>${s}</b>`;if(r.i)s=`<i>${s}</i>`;return s;};
  let h='';const hd=cvDropPageNum(m.header);if(hd)h+=`<p class="hf">${cvEsc(hd)}</p>`;
  let list=null;const closeList=()=>{if(list){h+=`</${list}>`;list=null;}};
  for(const b of m.blocks){
    if(b.type!=='li')closeList();
    if(b.type==='h')h+=`<h${b.lvl}${b.center?' style="text-align:center"':''}>${b.runs.map(run).join('')}</h${b.lvl}>`;
    else if(b.type==='li'){const t=b.ordered?'ol':'ul';if(list!==t){closeList();h+=`<${t}>`;list=t;}h+=`<li>${b.runs.map(run).join('')}</li>`;}
    else if(b.type==='table')h+=`<table border="1" cellpadding="4" cellspacing="0">${b.rows.map(r=>`<tr>${r.map((c,k)=>`<td style="width:${Math.round(b.widths[k])}px">${c.map(run).join('')}</td>`).join('')}</tr>`).join('')}</table>`;
    else h+=`<p style="${b.center?'text-align:center;':''}${b.indent?`margin-left:${b.indent}pt;`:''}">${b.runs.map(run).join('')}</p>`;}
  closeList();const ft=cvDropPageNum(m.footer);if(ft)h+=`<p class="hf">${cvEsc(ft)}</p>`;
  return h;
}
const CV_CSS="body{font-family:Arial,Helvetica,sans-serif;color:#000;line-height:1.35;margin:0}.cvdoc{max-width:794px;margin:0 auto;padding:40px 56px;background:#fff}p{margin:0 0 .7em}h1,h2,h3{margin:.9em 0 .4em;line-height:1.15}h1{font-size:24pt}h2{font-size:18pt}h3{font-size:14pt}table{border-collapse:collapse;margin:.6em 0}td{border:1px solid #9aa3b5;padding:3px 7px;vertical-align:top}.hf{color:#586685;font-size:9pt}";
const cvHtmlDoc=m=>`<!DOCTYPE html>\n<html lang="en-GB"><head><meta charset="utf-8"><title>${cvEsc(m.name)}</title><style>${CV_CSS}</style></head><body><div class="cvdoc">${cvHtmlBody(m)}</div></body></html>`;
function cvTxt(m){
  const lines=[];const hd=cvDropPageNum(m.header);if(hd)lines.push(hd,'');let n=0,prevList=false;
  for(const b of m.blocks){
    const t=cvPlain(b.runs||[]).replace(/\t/g,'  ');
    if(b.type==='li'){n=prevList&&b.ordered?n+1:1;lines.push((b.ordered?n+'. ':'\u2022 ')+t);prevList=true;continue;}
    if(prevList)lines.push('');prevList=false;
    if(b.type==='table'){const rows=b.rows.map(r=>r.map(c=>cvPlain(c)));const w=rows[0].map((_,k)=>Math.max(...rows.map(r=>(r[k]||'').length)));rows.forEach(r=>lines.push(r.map((c,k)=>(c||'').padEnd(w[k])).join('  ').trimEnd()));lines.push('');}
    else{lines.push(t,'');}}
  const ft=cvDropPageNum(m.footer);if(ft)lines.push(ft);return lines.join('\n').replace(/\n{3,}/g,'\n\n').trim()+'\n';
}
const cvHfParts=h=>{if(!h||!/#/.test(h.key||''))return null;const m=h.text.match(/^(.*?)(\d+)\s*(?:(of|\/)\s*\d+)?\s*(.*)$/i);if(!m)return null;return {pre:m[1],sep:m[3]?(m[3].toLowerCase()==='of'?' of ':'/'):'',post:m[4]||''};};
const cvNS='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
function cvDocx(m){
  const W2=pt=>Math.round(pt*20);
  const rPr=r=>`<w:rPr><w:rFonts w:ascii="${cvEsc(r.fam)}" w:hAnsi="${cvEsc(r.fam)}" w:cs="${cvEsc(r.fam)}"/>${r.b?'<w:b/>':''}${r.i?'<w:i/>':''}${r.col?`<w:color w:val="${cvHex(r.col)}"/>`:''}<w:sz w:val="${Math.round(r.size*2)}"/>${r.bg?`<w:shd w:val="clear" w:color="auto" w:fill="${cvHex(r.bg)}"/>`:''}</w:rPr>`;
  const runX=r=>r.t==='\t'?'<w:r><w:tab/></w:r>':`<w:r>${rPr(r)}<w:t xml:space="preserve">${xmlEsc(r.t)}</w:t></w:r>`;
  const nums=['<w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num>'];let nid=2;let curNum=null;
  let body='';
  for(const b of m.blocks){
    if(b.type!=='li')curNum=null;
    if(b.type==='h')body+=`<w:p><w:pPr><w:pStyle w:val="Heading${b.lvl}"/>${b.center?'<w:jc w:val="center"/>':''}</w:pPr>${b.runs.map(runX).join('')}</w:p>`;
    else if(b.type==='li'){let id=1;if(b.ordered){if(curNum===null){curNum=nid++;nums.push(`<w:num w:numId="${curNum}"><w:abstractNumId w:val="2"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`);}id=curNum;}
      body+=`<w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr></w:pPr>${b.runs.map(runX).join('')}</w:p>`;}
    else if(b.type==='table'){const tot=b.widths.reduce((a,c)=>a+c,0)||1;const avail=m.w-110;
      body+=`<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${b.widths.map(w=>`<w:gridCol w:w="${W2(w/tot*Math.min(avail,tot))}"/>`).join('')}</w:tblGrid>${b.rows.map(r=>`<w:tr>${r.map((c,k)=>`<w:tc><w:tcPr><w:tcW w:w="${W2(b.widths[k]/tot*Math.min(avail,tot))}" w:type="dxa"/></w:tcPr><w:p>${c.map(runX).join('')}</w:p></w:tc>`).join('')}</w:tr>`).join('')}</w:tbl><w:p/>`;}
    else body+=`<w:p><w:pPr>${b.center?'<w:jc w:val="center"/>':''}${b.indent?`<w:ind w:left="${W2(b.indent)}"/>`:''}</w:pPr>${b.runs.map(runX).join('')}</w:p>`;
  }
  const fld=(code,res)=>`<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>${res}</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const tx=t=>t?`<w:r><w:t xml:space="preserve">${xmlEsc(t)}</w:t></w:r>`:'';
  const hfXml=(h,tag)=>{if(!h)return null;const pp=cvHfParts(h);
    const runs=pp?tx(pp.pre)+fld('PAGE','1')+(pp.sep?tx(pp.sep)+fld('NUMPAGES','1'):'')+tx(pp.post?' '+pp.post:''):tx(h.text);
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:${tag} ${cvNS}><w:p><w:pPr>${h.center?'<w:jc w:val="center"/>':''}</w:pPr>${runs}</w:p></w:${tag}>`;};
  const hx=hfXml(m.header,'hdr'),fx=hfXml(m.footer,'ftr');
  const sect=`<w:sectPr>${hx?'<w:headerReference w:type="default" r:id="rIdH"/>':''}${fx?'<w:footerReference w:type="default" r:id="rIdF"/>':''}<w:pgSz w:w="${W2(m.w)}" w:h="${W2(m.h)}"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>`;
  const hs=(n,sz,sp)=>`<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${sp}" w:after="120"/><w:outlineLvl w:val="${n-1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${sz}"/></w:rPr></w:style>`;
  const bodySz=Math.round((m.body||11)*2);
  const files={
    '[Content_Types].xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>${hx?'<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>':''}${fx?'<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>':''}</Types>`,
    '_rels/.rels':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>${hx?'<Relationship Id="rIdH" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>':''}${fx?'<Relationship Id="rIdF" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>':''}</Relationships>`,
    'word/styles.xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${cvNS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="${bodySz}"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${hs(1,48,320)}${hs(2,36,260)}${hs(3,28,200)}<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="60"/></w:pPr></w:style><w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="9AA3B5"/><w:left w:val="single" w:sz="4" w:space="0" w:color="9AA3B5"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="9AA3B5"/><w:right w:val="single" w:sz="4" w:space="0" w:color="9AA3B5"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="9AA3B5"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="9AA3B5"/></w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`,
    'word/numbering.xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ${cvNS}><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="\u2022"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="2"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>${nums.join('')}</w:numbering>`,
    'word/document.xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${cvNS}><w:body>${body||'<w:p/>'}${sect}</w:body></w:document>`};
  if(hx)files['word/header1.xml']=hx;if(fx)files['word/footer1.xml']=fx;
  const z={};for(const [k,v] of Object.entries(files))z[k]=[TE.encode(v),{mtime:new Date(1980,0,2)}];return fflate.zipSync(z);
}
function cvOdt(m){
  const styles=new Map();const sName=r=>{const k=[r.fam,r.size,r.b,r.i,r.col,r.bg].join('|');if(!styles.has(k))styles.set(k,{n:'T'+(styles.size+1),r});return styles.get(k).n;};
  const run=r=>r.t==='\t'?'<text:tab/>':`<text:span text:style-name="${sName(r)}">${xmlEsc(r.t).replace(/ {2,}/g,s=>' <text:s text:c="'+(s.length-1)+'"/>')}</text:span>`;
  const colStyles=[];let body='';let inList=null;const closeList=()=>{if(inList){body+='</text:list>';inList=null;}};
  for(const b of m.blocks){
    if(b.type!=='li')closeList();
    if(b.type==='h')body+=`<text:h text:style-name="${b.center?'HC':'H'+b.lvl}" text:outline-level="${b.lvl}">${b.runs.map(run).join('')}</text:h>`;
    else if(b.type==='li'){const t=b.ordered?'LN':'LB';if(inList!==t){closeList();body+=`<text:list text:style-name="${t}">`;inList=t;}body+=`<text:list-item><text:p text:style-name="P">${b.runs.map(run).join('')}</text:p></text:list-item>`;}
    else if(b.type==='table'){const id='Tb'+Math.random().toString(36).slice(2,6);const tot=b.widths.reduce((a,c)=>a+c,0)||1;b.widths.forEach((w,k)=>colStyles.push(`<style:style style:name="${id}c${k}" style:family="table-column"><style:table-column-properties style:column-width="${(w/tot*17).toFixed(2)}cm"/></style:style>`));body+=`<table:table table:name="${id}" table:style-name="TB">${b.widths.map((w,k)=>`<table:table-column table:style-name="${id}c${k}"/>`).join('')}${b.rows.map(r=>`<table:table-row>${r.map(c=>`<table:table-cell table:style-name="TC" office:value-type="string"><text:p text:style-name="P">${c.map(run).join('')}</text:p></table:table-cell>`).join('')}</table:table-row>`).join('')}</table:table>`;}
    else body+=`<text:p text:style-name="${b.center?'PC':b.indent?'PI'+Math.round(b.indent/10):'P'}">${b.runs.map(run).join('')}</text:p>`;
  }
  closeList();
  const indents=[...new Set(m.blocks.filter(b=>b.type==='p'&&b.indent&&!b.center).map(b=>Math.round(b.indent/10)))];
  const auto=[...styles.values()].map(({n,r})=>`<style:style style:name="${n}" style:family="text"><style:text-properties style:font-name="${cvEsc(r.fam)}" fo:font-family="${cvEsc(r.fam)}" fo:font-size="${r.size}pt" ${r.b?'fo:font-weight="bold"':''} ${r.i?'fo:font-style="italic"':''} ${r.col?`fo:color="#${cvHex(r.col)}"`:''} ${r.bg?`fo:background-color="#${cvHex(r.bg)}"`:''}/></style:style>`).join('');
  const NS='xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"';
  const pstyle=(n,extra='',tp='')=>`<style:style style:name="${n}" style:family="paragraph"><style:paragraph-properties fo:margin-top="0cm" fo:margin-bottom="0.2cm" ${extra}/>${tp}</style:style>`;
  const content=`<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS} office:version="1.2"><office:automatic-styles>${auto}${colStyles.join('')}${pstyle('P')}${pstyle('PC','fo:text-align="center"')}${indents.map(i=>pstyle('PI'+i,`fo:margin-left="${(i*10/28.35).toFixed(2)}cm"`)).join('')}${[1,2,3].map(l=>`<style:style style:name="H${l}" style:family="paragraph" style:parent-style-name="Heading_20_${l}"/>`).join('')}<style:style style:name="HC" style:family="paragraph" style:parent-style-name="Heading_20_2"><style:paragraph-properties fo:text-align="center"/></style:style><style:style style:name="TB" style:family="table"><style:table-properties style:width="17cm" table:align="left" fo:margin-bottom="0.35cm"/></style:style><style:style style:name="TC" style:family="table-cell"><style:table-cell-properties fo:padding="0.1cm" fo:border="0.5pt solid #9aa3b5"/></style:style><text:list-style style:name="LB"><text:list-level-style-bullet text:level="1" text:bullet-char="\u2022"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="1.27cm" fo:text-indent="-0.635cm" fo:margin-left="1.27cm"/></style:list-level-properties></text:list-level-style-bullet></text:list-style><text:list-style style:name="LN"><text:list-level-style-number text:level="1" style:num-suffix="." style:num-format="1"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="1.27cm" fo:text-indent="-0.635cm" fo:margin-left="1.27cm"/></style:list-level-properties></text:list-level-style-number></text:list-style></office:automatic-styles><office:body><office:text>${body}</office:text></office:body></office:document-content>`;
  const hf=(h,tag)=>{if(!h)return '';const pp=cvHfParts(h);
    return `<style:${tag}><text:p text:style-name="Standard">${pp?xmlEsc(pp.pre)+'<text:page-number text:select-page="current"/>'+(pp.sep?xmlEsc(pp.sep)+'<text:page-count/>':'')+(pp.post?' '+xmlEsc(pp.post):''):xmlEsc(h.text)}</text:p></style:${tag}>`;};
  const stylesX=`<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${NS} office:version="1.2"><office:styles><style:default-style style:family="paragraph"><style:text-properties style:font-name="Arial" fo:font-family="Arial" fo:font-size="${m.body||11}pt" fo:language="en" fo:country="GB"/></style:default-style><style:style style:name="Standard" style:family="paragraph" style:class="text"/>${[[1,24],[2,18],[3,14]].map(([l,s])=>`<style:style style:name="Heading_20_${l}" style:display-name="Heading ${l}" style:family="paragraph" style:next-style-name="Standard" style:class="text" style:default-outline-level="${l}"><style:paragraph-properties fo:margin-top="0.4cm" fo:margin-bottom="0.2cm" fo:keep-with-next="always"/><style:text-properties fo:font-size="${s}pt" fo:font-weight="bold"/></style:style>`).join('')}</office:styles><office:automatic-styles><style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="${(m.w/28.35).toFixed(2)}cm" fo:page-height="${(m.h/28.35).toFixed(2)}cm" fo:margin-top="1cm" fo:margin-bottom="1cm" fo:margin-left="2cm" fo:margin-right="2cm"/><style:header-style><style:header-footer-properties fo:min-height="0.6cm"/></style:header-style><style:footer-style><style:header-footer-properties fo:min-height="0.6cm"/></style:footer-style></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1">${hf(m.header,'header')}${hf(m.footer,'footer')}</style:master-page></office:master-styles></office:document-styles>`;
  const z={'mimetype':[TE.encode('application/vnd.oasis.opendocument.text'),{level:0,mtime:new Date(1980,0,2)}],
    'content.xml':[TE.encode(content),{mtime:new Date(1980,0,2)}],'styles.xml':[TE.encode(stylesX),{mtime:new Date(1980,0,2)}],
    'meta.xml':[TE.encode(`<?xml version="1.0" encoding="UTF-8"?><office:document-meta ${NS} office:version="1.2"><office:meta><text:p/></office:meta></office:document-meta>`.replace('<text:p/>','')),{mtime:new Date(1980,0,2)}],
    'META-INF/manifest.xml':[TE.encode('<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/></manifest:manifest>'),{mtime:new Date(1980,0,2)}]};
  return fflate.zipSync(z);
}
function cvRtf(m){
  const fonts=[],cols=[];const fi=n=>{let k=fonts.indexOf(n);if(k<0){k=fonts.length;fonts.push(n);}return k;};const ci=h=>{h=cvHex(h);let k=cols.indexOf(h);if(k<0){k=cols.length;cols.push(h);}return k+1;};
  const esc=s=>[...s].map(ch=>{const c=ch.codePointAt(0);if(ch==='\\'||ch==='{'||ch==='}')return '\\'+ch;if(c>126){const u=c>0xFFFF?[0xD800+((c-0x10000)>>10),0xDC00+((c-0x10000)&0x3FF)]:[c];return u.map(x=>`\\u${x>32767?x-65536:x}?`).join('');}return ch;}).join('');
  const run=r=>{if(r.t==='\t')return '\\tab ';const c=r.col?`\\cf${ci(r.col)}`:'';const bg=r.bg?`\\chcbpat${ci(r.bg)}`:'';return `{\\f${fi(r.fam)}\\fs${Math.round(r.size*2)}${r.b?'\\b':''}${r.i?'\\i':''}${c}${bg} ${esc(r.t)}}`;};
  let body='';let n=0,prevList=false;
  for(const b of m.blocks){
    if(b.type==='h')body+=`\\pard\\sb200\\sa100\\keepn${b.center?'\\qc':''}\\outlinelevel${b.lvl-1} ${b.runs.map(r=>run({...r,b:true})).join('')}\\par\n`;
    else if(b.type==='li'){n=prevList&&b.ordered?n+1:1;prevList=true;body+=`\\pard\\fi-360\\li720\\sa60 ${b.ordered?n+'.':'\\bullet'}\\tab ${b.runs.map(run).join('')}\\par\n`;continue;}
    else if(b.type==='table'){let x=0;const tot=b.widths.reduce((a,c)=>a+c,0)||1,avail=Math.min(tot,m.w-110);const edge=k=>{x=0;for(let q=0;q<=k;q++)x+=b.widths[q]/tot*avail*20;return Math.round(x);};
      for(const r of b.rows){body+='\\trowd\\trgaph100'+b.widths.map((_,k)=>'\\clbrdrt\\brdrs\\brdrw10\\clbrdrl\\brdrs\\brdrw10\\clbrdrb\\brdrs\\brdrw10\\clbrdrr\\brdrs\\brdrw10\\cellx'+edge(k)).join('')+r.map(c=>`\\pard\\intbl ${c.map(run).join('')}\\cell`).join('')+'\\row\n';}
      body+='\\pard\\par\n';}
    else body+=`\\pard\\sa140${b.center?'\\qc':''}${b.indent?`\\li${Math.round(b.indent*20)}`:''} ${b.runs.map(run).join('')}\\par\n`;
    prevList=false;
  }
  const hfR=(h,tag)=>{if(!h)return '';const pp=cvHfParts(h);return `{\\${tag}\\pard${h.center?'\\qc':''} ${pp?esc(pp.pre)+'\\chpgn '+(pp.sep?esc(pp.sep)+'{\\field{\\*\\fldinst NUMPAGES}{\\fldrslt 1}}':'')+(pp.post?' '+esc(pp.post):''):esc(h.text)}\\par}`;};
  const hdr=hfR(m.header,'header')+hfR(m.footer,'footer');
  if(!fonts.length)fi('Arial');
  return `{\\rtf1\\ansi\\ansicpg1252\\deff0\\deflang2057{\\fonttbl${fonts.map((f,k)=>`{\\f${k}\\fnil\\fcharset0 ${f};}`).join('')}}{\\colortbl;${cols.map(h=>`\\red${parseInt(h.slice(0,2),16)}\\green${parseInt(h.slice(2,4),16)}\\blue${parseInt(h.slice(4),16)};`).join('')}}\\paperw${Math.round(m.w*20)}\\paperh${Math.round(m.h*20)}\\margl1134\\margr1134\\margt1134\\margb1134\n${hdr}${body}}`;
}
const CV_FMT={docx:{ext:'docx',mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',make:m=>cvDocx(m)},
  odt:{ext:'odt',mime:'application/vnd.oasis.opendocument.text',make:m=>cvOdt(m)},
  rtf:{ext:'rtf',mime:'application/rtf',make:m=>TE.encode(cvRtf(m))},
  html:{ext:'html',mime:'text/html',make:m=>TE.encode(cvHtmlDoc(m))},
  txt:{ext:'txt',mime:'text/plain',make:m=>TE.encode('\uFEFF'+cvTxt(m))}};

/* ---- UI: preview and save ---- */
const cvSt=msg=>{$('#ocr_stats').textContent=msg;};
function cvSummary(m){const f=m.flags;return [`${f.headings} heading(s)`,`${f.tables} table(s)`,`${f.lists} list item(s)`,f.headers?'repeated header/footer kept out of the body':null,f.plainPages?`${f.plainPages} scanned or rotated page(s) as plain paragraphs`:null].filter(Boolean).join(' \u00B7 ');}
function cvFileName(r,fmt){const one=OC.results.length===1,typed=($('#cv_name').value||'').trim().replace(/\.(docx|odt|rtf|html?|txt)$/i,'');return (one&&typed?typed:baseName(r.file.name))+'.'+CV_FMT[fmt].ext;}
async function cvSave(btn){
  const fmt=$('#cv_fmt').value;const files={};const meta=[];
  for(const r of OC.results){const m=await cvModel(r,cvSt);files[cvFileName(r,fmt)]=CV_FMT[fmt].make(m);meta.push(cvSummary(m));}
  const names=Object.keys(files);
  if(names.length===1){const where=await saveFile(new Blob([files[names[0]]],{type:CV_FMT[fmt].mime}),names[0]);if(where===null){toast('Save cancelled');return;}toast('Saved: '+where+' \u00B7 '+meta[0]);}
  else{zipDownload(files,'converted-'+fmt+'.zip');toast(names.length+' files saved in one zip');}
  cvSt('Done \u00B7 '+meta[0]);
}
$('#cv_save').onclick=ev=>busy(ev.target,()=>cvSave(ev.target));
$('#cv_prev').onclick=ev=>busy(ev.target,async()=>{
  const sel=$('#cv_which');sel.innerHTML=OC.results.map((r,k)=>`<option value="${k}">${esc(r.file.name)}</option>`).join('');sel.hidden=OC.results.length<2;
  await cvShow(0);$('#cvdlg').showModal();
});
async function cvShow(k){
  const r=OC.results[k];if(!r)return;const m=await cvModel(r,cvSt);const fmt=$('#cv_fmt').value;
  $('#cv_pv').innerHTML=fmt==='txt'?`<pre class="cvpre">${cvEsc(cvTxt(m))}</pre>`:`<div class="cvdoc">${cvHtmlBody(m)}</div>`;
  $('#cv_sum').textContent=cvSummary(m);
}
$('#cv_which').onchange=()=>cvShow(+$('#cv_which').value);
$('#cv_fmt').onchange=()=>{if($('#cvdlg').open)cvShow(+$('#cv_which').value||0);};
$('#cv_close').onclick=()=>$('#cvdlg').close();
$('#cv_save2').onclick=ev=>busy(ev.target,async()=>{await cvSave(ev.target);$('#cvdlg').close();});
