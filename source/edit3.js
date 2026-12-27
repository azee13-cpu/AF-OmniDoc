/* ================= PHASE 3: tables, sticky notes, form fields, text boxes, object tools, page tools, layers ================= */
Object.assign(TOOLNAME,{table:'Table',note:'Sticky note',ftext:'Text field',fcheck:'Checkbox',fdrop:'Dropdown',fradio:'Radio button'});
Object.assign(TOOLHELP,{
  table:'Drag a box where the table should go (or just click). Set rows and columns first. Click a cell to type. Enter finishes a cell.',
  note:'Click where the note should sit, then type its text in the panel. Saved as a real PDF comment.',
  ftext:'Drag a box. Saved as a fillable text field.',fcheck:'Click or drag to place a tick box.',fdrop:'Drag a box. Put the choices in the panel, separated by commas.',fradio:'Click to place a round button. Buttons with the same group name act as one choice.'});
Object.assign(PROPS_FOR,{table:'table',note:'note',ftext:'field',fcheck:'field',fdrop:'field',fradio:'field'});
const BOXTOOLS={table:1,ftext:1,fcheck:1,fdrop:1,fradio:1};
const PP_SEL={table:'table',note:'note',field:'field',image:'image'};
DRAWTOOLS.push('table','note','ftext','fcheck','fdrop','fradio');
const FKIND={ftext:'text',fcheck:'check',fdrop:'drop',fradio:'radio'};
const FDEF={text:[170,22],check:[16,16],drop:[170,22],radio:[16,16]};
const FNAME={text:'Text',check:'Check',drop:'Dropdown',radio:'Choice'};
const stdFont=async(doc,fonts,bold)=>{const k=stdFontKey({bold});return fonts[k]||(fonts[k]=await doc.embedFont(PDFLib.StandardFonts[k]));};
const safeText=(font,t)=>[...String(t||'')].map(ch=>{try{font.encodeText(ch);return ch;}catch(e){return '?';}}).join('');

/* ---- drawing boxes for tables and form fields ---- */
function boxDrag(m,ev,x,y,r){
  m.ov.setPointerCapture(ev.pointerId);const tool=ED.tool;
  const ghost=document.createElement('div');ghost.className='it ghost boxg';m.ov.appendChild(ghost);let x2=x,y2=y,moved=false;
  const move=e=>{x2=(e.clientX-r.left)/m.scale;y2=(e.clientY-r.top)/m.scale;if(Math.abs(x2-x)+Math.abs(y2-y)>4)moved=true;
    Object.assign(ghost.style,{left:Math.min(x,x2)*m.scale+'px',top:Math.min(y,y2)*m.scale+'px',width:Math.abs(x2-x)*m.scale+'px',height:Math.abs(y2-y)*m.scale+'px'});};
  const up=()=>{m.ov.removeEventListener('pointermove',move);m.ov.removeEventListener('pointerup',up);ghost.remove();
    let bx=Math.min(x,x2),by=Math.min(y,y2),bw=Math.abs(x2-x),bh=Math.abs(y2-y);
    if(tool==='table'){
      const rows=Math.max(1,Math.min(40,+$('#ed_trows').value||3)),cols=Math.max(1,Math.min(20,+$('#ed_tcols').value||3)),size=+$('#ed_tsize').value||11;
      if(!moved||bw<30||bh<12){bw=Math.min(320,m.vp1.width*0.7);bh=rows*size*2;bx=x;by=y;}
      const it=addItem({page:m.i,type:'table',x:bx,y:by,w:bw,h:bh,rows,cols,cells:Array.from({length:rows},()=>Array(cols).fill('')),size,color:'#000000',bcol:'#333333',lw:+$('#ed_tlw').value||1,head:$('#ed_thead').checked,hfill:'#e6ecf8',fill:null});
      setTool('select');selectItem(it);return;
    }
    const kind=FKIND[tool],[dw,dh]=FDEF[kind];if(!moved||bw<8||bh<8){bw=dw;bh=dh;bx=x;by=y;}
    if(kind==='check'||kind==='radio'){bw=bh=Math.max(12,Math.min(bw,bh,40));}
    const it=addItem({page:m.i,type:'field',kind,name:nextFieldName(kind),options:kind==='drop'?'Option 1, Option 2, Option 3':'',val:kind==='radio'?nextRadioVal():'',x:bx,y:by,w:bw,h:bh});
    setTool('select');selectItem(it);};
  m.ov.addEventListener('pointermove',move);m.ov.addEventListener('pointerup',up);
}
function nextRadioVal(){const g=nextFieldName('radio');const n=ED.items.filter(i=>i.type==='field'&&i.kind==='radio'&&i.name===g).length;return 'Choice '+(n+1);}
function nextFieldName(kind){const used=new Set(ED.items.filter(i=>i.type==='field').map(i=>i.name));
  try{ED.fields.forEach(f=>used.add(f.getName()));}catch(e){}
  if(kind==='radio'){const g=ED.items.filter(i=>i.type==='field'&&i.kind==='radio').map(i=>i.name)[0];if(g)return g;}
  let n=1;while(used.has(FNAME[kind]+n))n++;return FNAME[kind]+n;}

/* ---- table ---- */
EXT.table={noRs:false,
  make(el){el.innerHTML='<table class="tbl"><tbody></tbody></table>';},
  draw(it,s,el){
    const tb=el.querySelector('table'),sig=[it.rows,it.cols,it.head,it.hfill,JSON.stringify(it.cells)].join('|');
    if(tb.dataset.sig!==sig){
      const body=tb.querySelector('tbody');body.innerHTML='';
      for(let r=0;r<it.rows;r++){const tr=document.createElement('tr');
        for(let c=0;c<it.cols;c++){const td=document.createElement('td');td.className='tx';td.contentEditable='true';td.spellcheck=true;td.innerText=(it.cells[r]&&it.cells[r][c])||'';td.dataset.r=r;td.dataset.c=c;
          td.addEventListener('focus',()=>{it._before=snap(it);});
          td.addEventListener('input',()=>{(it.cells[r]=it.cells[r]||[])[c]=td.innerText.replace(/\n/g,' ');tb.dataset.sig=[it.rows,it.cols,it.head,it.hfill,JSON.stringify(it.cells)].join('|');});
          td.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();td.blur();}else if(e.key==='Tab'){e.preventDefault();const n=body.querySelectorAll('td'),i=[...n].indexOf(td)+(e.shiftKey?-1:1);if(n[i])n[i].focus();}});
          td.addEventListener('blur',()=>{if(it._before&&JSON.stringify(it._before.cells)!==JSON.stringify(it.cells))pushHist({t:'chg',it,before:it._before,after:snap(it)});it._before=null;});
          tr.appendChild(td);}
        body.appendChild(tr);}
      tb.dataset.sig=sig;
    }
    tb.querySelectorAll('tr').forEach((tr,r)=>{tr.style.height=100/it.rows+'%';tr.querySelectorAll('td').forEach(td=>{
      Object.assign(td.style,{border:`${Math.max(0.5,it.lw*s)}px solid ${it.bcol}`,fontSize:it.size*s+'px',color:it.color,padding:`0 ${3*s}px`,
        background:it.head&&r===0?it.hfill:(it.fill||'transparent'),fontWeight:it.head&&r===0?'700':'400',lineHeight:1.1});});});
  },
  click(it,tgt){const td=tgt&&tgt.closest&&tgt.closest('td');if(td)td.focus();},
  async pdf({doc,page,it,R,fonts}){
    const regular=await stdFont(doc,fonts,false),bold=await stdFont(doc,fonts,true);const cw=R.width/it.cols,rh=R.height/it.rows;
    for(let r=0;r<it.rows;r++)for(let c=0;c<it.cols;c++){
      const hd=it.head&&r===0,fill=hd?it.hfill:it.fill;
      page.drawRectangle({x:R.x+c*cw,y:R.y+R.height-(r+1)*rh,width:cw,height:rh,color:hexRgb(fill||'#ffffff'),opacity:fill?1:0,borderColor:hexRgb(it.bcol),borderWidth:it.lw,borderOpacity:1});
      const f=hd?bold:regular,txt=safeText(f,(it.cells[r]&&it.cells[r][c])||'');if(!txt.trim())continue;
      let sz=it.size;while(sz>5&&f.widthOfTextAtSize(txt,sz)>cw-6)sz-=0.5;
      page.drawText(txt,{x:R.x+c*cw+3,y:R.y+R.height-(r+1)*rh+(rh-sz)/2+sz*0.22,size:sz,font:f,color:hexRgb(it.color)});}
  },
  canvas(x,it,s){const cw=it.w/it.cols,rh=it.h/it.rows;x.save();x.textBaseline='middle';
    for(let r=0;r<it.rows;r++)for(let c=0;c<it.cols;c++){const hd=it.head&&r===0,fill=hd?it.hfill:it.fill,X=(it.x+c*cw)*s,Y=(it.y+r*rh)*s;
      if(fill){x.fillStyle=fill;x.fillRect(X,Y,cw*s,rh*s);}x.strokeStyle=it.bcol;x.lineWidth=it.lw*s;x.strokeRect(X,Y,cw*s,rh*s);
      const t=(it.cells[r]&&it.cells[r][c])||'';if(!t)continue;let sz=it.size;x.font=`${hd?'700 ':''}${sz*s}px Helvetica, Arial, sans-serif`;
      while(sz>5&&x.measureText(t).width>(cw-6)*s){sz-=0.5;x.font=`${hd?'700 ':''}${sz*s}px Helvetica, Arial, sans-serif`;}
      x.fillStyle=it.color;x.fillText(t,X+3*s,Y+rh*s/2);}
    x.restore();}
};
function tableGrow(it,dr,dc){
  const before=snap(it);
  if(dr>0)it.cells.push(Array(it.cols).fill(''));if(dr<0&&it.rows>1)it.cells.pop();
  it.rows=it.cells.length;
  if(dc>0)it.cells.forEach(r=>r.push(''));if(dc<0&&it.cols>1)it.cells.forEach(r=>r.pop());
  it.cols=it.cells[0].length;
  const rh=before.h/before.rows;it.h=rh*it.rows;
  drawItem(it);pushHist({t:'chg',it,before,after:snap(it)});
}
$('#ed_tradd').onclick=()=>ED.sel&&ED.sel.type==='table'&&tableGrow(ED.sel,1,0);
$('#ed_trdel').onclick=()=>ED.sel&&ED.sel.type==='table'&&tableGrow(ED.sel,-1,0);
$('#ed_tcadd').onclick=()=>ED.sel&&ED.sel.type==='table'&&tableGrow(ED.sel,0,1);
$('#ed_tcdel').onclick=()=>ED.sel&&ED.sel.type==='table'&&tableGrow(ED.sel,0,-1);
const isTbl=()=>ED.sel&&ED.sel.type==='table';
$('#ed_tsel_size').addEventListener('change',()=>{if(isTbl())editSel(it=>it.size=+$('#ed_tsel_size').value||11);});
$('#ed_tsel_col').addEventListener('change',()=>{if(isTbl())editSel(it=>it.color=$('#ed_tsel_col').value);});
$('#ed_tsel_bcol').addEventListener('change',()=>{if(isTbl())editSel(it=>it.bcol=$('#ed_tsel_bcol').value);});
$('#ed_tsel_lw').addEventListener('change',()=>{if(isTbl())editSel(it=>it.lw=+$('#ed_tsel_lw').value);});
$('#ed_tsel_head').addEventListener('change',()=>{if(isTbl())editSel(it=>it.head=$('#ed_tsel_head').checked);});
$('#ed_tsel_hfill').addEventListener('change',()=>{if(isTbl())editSel(it=>it.hfill=$('#ed_tsel_hfill').value);});
$('#ed_tsel_fillon').addEventListener('change',()=>{if(isTbl())editSel(it=>it.fill=$('#ed_tsel_fillon').checked?$('#ed_tsel_fill').value:null);});
$('#ed_tsel_fill').addEventListener('change',()=>{if(isTbl()&&$('#ed_tsel_fillon').checked)editSel(it=>it.fill=$('#ed_tsel_fill').value);});

/* ---- sticky notes (saved as real PDF comments) ---- */
const NOTECOL={yellow:'#ffe14d',blue:'#8ec5ff',green:'#8fe3a8',pink:'#ffb3c9'};
function addNote(m,x,y){const it=addItem({page:m.i,type:'note',x:Math.max(0,x-4),y:Math.max(0,y-4),w:22,h:22,text:'',ncol:'yellow'});setTool('select');selectItem(it);setTimeout(()=>$('#ed_ntext').focus(),0);}
EXT.note={noRs:true,
  make(el){el.innerHTML='<svg viewBox="0 0 22 22"><rect x="1" y="1" width="20" height="20" rx="3" class="nb"/><path d="M5 7h12M5 11h12M5 15h7" stroke="#5a4300" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>';},
  draw(it,s,el){el.querySelector('.nb').setAttribute('fill',NOTECOL[it.ncol]||NOTECOL.yellow);el.title=it.text||'Empty note';},
  async pdf({doc,page,it,R,rep}){
    if(!$('#ed_ncomm').checked)return;
    const {PDFHexString}=PDFLib,c=hexRgb(NOTECOL[it.ncol]||NOTECOL.yellow);
    const col=[c.red,c.green,c.blue].map(v=>+v.toFixed(3)),w=R.width,h=R.height;
    const ap=doc.context.stream(`${col.join(' ')} rg 0 0 ${w} ${h} re f 0.35 0.26 0 RG 0.8 w 0.4 0.4 ${w-0.8} ${h-0.8} re S ${w*0.2} ${h*0.7} m ${w*0.8} ${h*0.7} l ${w*0.2} ${h*0.5} m ${w*0.8} ${h*0.5} l ${w*0.2} ${h*0.3} m ${w*0.55} ${h*0.3} l S`,{Type:'XObject',Subtype:'Form',BBox:[0,0,w,h],Resources:{}});
    const an=doc.context.obj({Type:'Annot',Subtype:'Text',Rect:[R.x,R.y,R.x+w,R.y+h],Contents:PDFHexString.fromText(it.text||''),Name:'Comment',C:col,F:28,Open:false,AP:{N:doc.context.register(ap)}});
    page.node.addAnnot(doc.context.register(an));rep.noteCount=(rep.noteCount||0)+1;
  },
  canvas(x,it,s){x.save();x.fillStyle=NOTECOL[it.ncol]||NOTECOL.yellow;x.strokeStyle='#5a4300';x.lineWidth=0.8*s;x.fillRect(it.x*s,it.y*s,it.w*s,it.h*s);x.strokeRect(it.x*s,it.y*s,it.w*s,it.h*s);
    x.beginPath();[0.3,0.5,0.7].forEach(k=>{x.moveTo((it.x+it.w*0.2)*s,(it.y+it.h*k)*s);x.lineTo((it.x+it.w*0.8)*s,(it.y+it.h*k)*s);});x.stroke();x.restore();}
};
$('#ed_ntext').addEventListener('focus',()=>{if(ED.sel&&ED.sel.type==='note')ED.sel._before=snap(ED.sel);});
$('#ed_ntext').addEventListener('input',()=>{if(ED.sel&&ED.sel.type==='note'){ED.sel.text=$('#ed_ntext').value;drawItem(ED.sel);}});
$('#ed_ntext').addEventListener('blur',()=>{const it=ED.sel;if(it&&it.type==='note'&&it._before&&it._before.text!==it.text)pushHist({t:'chg',it,before:it._before,after:snap(it)});if(it)it._before=null;});
$('#ed_ncol').addEventListener('change',()=>{if(ED.sel&&ED.sel.type==='note')editSel(it=>it.ncol=$('#ed_ncol').value);});

/* ---- form fields ---- */
const FICON={text:'',check:'☐',drop:'▾',radio:'◯'};
EXT.field={noRs:false,
  make(el){el.innerHTML='<span class="fl"></span>';},
  draw(it,s,el){const fl=el.querySelector('.fl');fl.style.fontSize=Math.max(9,Math.min(it.h*s*0.6,13))+'px';
    fl.textContent=it.kind==='text'||it.kind==='drop'?it.name+(it.kind==='drop'?'  ▾':''):FICON[it.kind];el.dataset.kind=it.kind;el.style.borderRadius=it.kind==='radio'?'50%':'';},
  async pdf({doc,page,it,R,rep}){
    const form=doc.getForm(),{rgb}=PDFLib,opt={x:R.x,y:R.y,width:R.width,height:R.height,borderWidth:1,borderColor:rgb(0.17,0.48,0.89),backgroundColor:rgb(0.95,0.97,1)};
    const taken=n=>{try{return !!form.getFieldMaybe(n);}catch(e){return false;}};
    let nm=(it.name||'Field').trim()||'Field';
    try{
      if(it.kind==='radio'){const G=ext3Groups(doc);let g=G[nm];if(!g){if(taken(nm)){let k=2;while(taken(nm+'_'+k))k++;nm=nm+'_'+k;}g=G[it.name]=form.createRadioGroup(nm);}
        g.addOptionToPage((it.val||'Choice').trim()||'Choice',page,{x:R.x,y:R.y,width:R.width,height:R.height,borderWidth:1,borderColor:opt.borderColor,backgroundColor:opt.backgroundColor});rep.fieldCount=(rep.fieldCount||0)+1;return;}
      if(taken(nm)){let k=2;while(taken(nm+'_'+k))k++;rep.push(`form field “${nm}” already existed, so this one is named “${nm}_${k}”`);nm=nm+'_'+k;}
      if(it.kind==='text'){form.createTextField(nm).addToPage(page,opt);}
      else if(it.kind==='check'){form.createCheckBox(nm).addToPage(page,opt);}
      else if(it.kind==='drop'){const d=form.createDropdown(nm);d.addOptions(String(it.options||'').split(',').map(s=>s.trim()).filter(Boolean));d.addToPage(page,opt);}
      rep.fieldCount=(rep.fieldCount||0)+1;
    }catch(e){rep.push(`form field “${nm}” couldn't be added (${e.message})`);}
  }
};
const _fg=new WeakMap();function ext3Groups(doc){if(!_fg.has(doc))_fg.set(doc,{});return _fg.get(doc);}
$('#ed_fname').addEventListener('change',()=>{if(ED.sel&&ED.sel.type==='field'){const v=$('#ed_fname').value.trim();if(v)editSel(it=>{it.name=v;});}});
$('#ed_fopts').addEventListener('change',()=>{if(ED.sel&&ED.sel.type==='field')editSel(it=>it.options=$('#ed_fopts').value);});
$('#ed_fval').addEventListener('change',()=>{if(ED.sel&&ED.sel.type==='field')editSel(it=>it.val=$('#ed_fval').value);});
function ext3Report(raster,rep){
  if(rep.noteCount){rep.push(`${rep.noteCount} sticky note(s) saved as PDF comments`);}
  else if(ED.items.some(i=>i.type==='note')&&!$('#ed_ncomm').checked)rep.push('sticky notes left out as you asked');
  if(rep.fieldCount)rep.push(`${rep.fieldCount} fillable field(s) added`);
  const lost=ED.items.filter(i=>(i.type==='field'||i.type==='note')&&raster.has(i.page)).length;
  if(lost)rep.push(`${lost} field(s)/note(s) sit on pages saved as images, so they are drawn on the page but are not live`);
  if(ED.ocDirty&&rep.layerSet)rep.push('layer visibility saved');
}
function ext3SetLayers(doc,rep){
  if(!ED.ocDirty||!ED.oc)return;
  const {PDFName,PDFDict,PDFRef}=PDFLib;
  try{const ocp=doc.catalog.lookup(PDFName.of('OCProperties'));if(!(ocp instanceof PDFDict))return;
    let d=ocp.lookup(PDFName.of('D'));if(!(d instanceof PDFDict)){d=doc.context.obj({});ocp.set(PDFName.of('D'),d);}
    const off=[];const g=ED.oc.getGroups();
    for(const id of Object.keys(g||{})){if(!g[id].visible){const m=/^(\d+)R(\d*)$/.exec(id);if(m)off.push(PDFRef.of(+m[1],+(m[2]||0)));}}
    d.set(PDFName.of('BaseState'),PDFName.of('ON'));d.set(PDFName.of('OFF'),doc.context.obj(off));d.delete(PDFName.of('ON'));rep.layerSet=true;
  }catch(e){console.warn('layers',e);}
}

/* ---- text box styling (fill and border around text) ---- */
function postDraw(it,el,s){
  if(it.type==='text'){
    const f=!!it.bfill,b=(it.blw||0)>0;
    el.style.background=f?it.bfill:'';el.style.padding=(f||b)?3*s+'px':'';
    el.style.border=b?`${it.blw*s}px solid ${it.bcol||'#000000'}`:(f?'0':'');
    const off=(f||b)?-(3+(b?it.blw:0))*s:0;el.style.margin=off?`${off}px 0 0 ${off}px`:'';
  }
  if(it.type==='image')el.style.transform=it.rot?`rotate(${it.rot}deg)`:'';
}
function textBoxPdf(page,R,it){
  const f=!!it.bfill,b=(it.blw||0)>0;if(!f&&!b)return;const e=3+(b?it.blw/2:0);
  page.drawRectangle({x:R.x-e,y:R.y-e,width:R.width+2*e,height:R.height+2*e,color:hexRgb(it.bfill||'#ffffff'),opacity:f?1:0,borderColor:hexRgb(it.bcol||'#000000'),borderWidth:b?it.blw:0,borderOpacity:b?1:0});
}
function textBoxCanvas(x,it,s){
  const f=!!it.bfill,b=(it.blw||0)>0;if(!f&&!b)return;const e=3+(b?it.blw/2:0);
  if(f){x.fillStyle=it.bfill;x.fillRect((it.x-e)*s,(it.y-e)*s,(it.w+2*e)*s,(it.h+2*e)*s);}
  if(b){x.strokeStyle=it.bcol||'#000000';x.lineWidth=it.blw*s;x.strokeRect((it.x-e)*s,(it.y-e)*s,(it.w+2*e)*s,(it.h+2*e)*s);}
}
function imgDrawPdf(page,img,R,it){
  const deg=-(it.rot||0),th=deg*Math.PI/180,cx=R.x+R.width/2,cy=R.y+R.height/2;
  page.drawImage(img,{x:cx+(-R.width/2*Math.cos(th)+R.height/2*Math.sin(th)),y:cy+(-R.width/2*Math.sin(th)-R.height/2*Math.cos(th)),width:R.width,height:R.height,rotate:PDFLib.degrees(deg)});
}
const isTxt=()=>ED.sel&&ED.sel.type==='text';
$('#ed_tbfillon').addEventListener('change',()=>{if(isTxt())editSel(it=>it.bfill=$('#ed_tbfillon').checked?$('#ed_tbfill').value:null);});
$('#ed_tbfill').addEventListener('change',()=>{if(isTxt()&&$('#ed_tbfillon').checked)editSel(it=>it.bfill=$('#ed_tbfill').value);});
$('#ed_tbcol').addEventListener('change',()=>{if(isTxt())editSel(it=>it.bcol=$('#ed_tbcol').value);});
$('#ed_tblw').addEventListener('change',()=>{if(isTxt())editSel(it=>{it.blw=+$('#ed_tblw').value;it.bcol=it.bcol||$('#ed_tbcol').value;});});
/* image rotation */
const isImg2=()=>ED.sel&&ED.sel.type==='image';
const rotBy=d=>{if(isImg2())editSel(it=>it.rot=(((it.rot||0)+d)%360+360)%360);$('#ed_rot').value=ED.sel&&ED.sel.rot||0;};
$('#ed_rotl').onclick=()=>rotBy(-90);$('#ed_rotr').onclick=()=>rotBy(90);
$('#ed_rot').addEventListener('change',()=>{if(isImg2())editSel(it=>it.rot=((+$('#ed_rot').value||0)%360+360)%360);});

/* ---- load panel values when something is selected ---- */
const _lp=loadProps;
loadProps=function(it){_lp(it);
  if(it.type==='text'){$('#ed_tbfillon').checked=!!it.bfill;if(it.bfill)$('#ed_tbfill').value=it.bfill;if(it.bcol)$('#ed_tbcol').value=it.bcol;$('#ed_tblw').value=String(it.blw||0);}
  if(it.type==='table'){$('#ed_tsel_size').value=it.size;$('#ed_tsel_col').value=it.color;$('#ed_tsel_bcol').value=it.bcol;$('#ed_tsel_lw').value=String(it.lw);$('#ed_tsel_head').checked=!!it.head;$('#ed_tsel_hfill').value=it.hfill;$('#ed_tsel_fillon').checked=!!it.fill;if(it.fill)$('#ed_tsel_fill').value=it.fill;}
  if(it.type==='note'){$('#ed_ntext').value=it.text||'';$('#ed_ncol').value=it.ncol||'yellow';}
  if(it.type==='field'){$('#ed_fname').value=it.name;$('#ed_fopts').value=it.options||'';$('#ed_fval').value=it.val||'';
    document.querySelectorAll('#ed_props [data-fk]').forEach(e=>e.hidden=!e.dataset.fk.split(',').includes(it.kind));}
  if(it.type==='image')$('#ed_rot').value=it.rot||0;
};

/* ---- object tools: duplicate, stacking order, nudge, list ---- */
function placeAt(it,to){const a=ED.items,i=a.indexOf(it);if(i<0)return;a.splice(i,1);a.splice(Math.max(0,Math.min(a.length,to)),0,it);
  const ov=ED.pages[it.page].ov;a.filter(q=>q.page===it.page&&q.el).forEach(q=>ov.appendChild(q.el));objListRefresh();}
function moveZ(it,how){
  if(!it){toast('Select something first');return;}
  const a=ED.items,i=a.indexOf(it),sib=a.map((q,k)=>q.page===it.page?k:-1).filter(k=>k>=0),p=sib.indexOf(i);let to=i;
  if(how==='fwd'&&p<sib.length-1)to=sib[p+1];else if(how==='back'&&p>0)to=sib[p-1];else if(how==='front')to=sib[sib.length-1];else if(how==='bottom')to=sib[0];
  if(to===i)return;placeAt(it,to);pushHist({t:'order',it,from:i,to});
}
function cloneItem(it){
  if(!it){toast('Select something first');return;}
  if(it.type==='tedit'){toast("Edited lines can't be duplicated");return;}
  const o={...it};delete o.el;delete o.id;delete o._before;['pts','cells'].forEach(k=>{if(o[k])o[k]=JSON.parse(JSON.stringify(o[k]));});
  o.x+=10;o.y+=10;if(o.type==='field'){if(o.kind!=='radio')o.name=nextFieldName(o.kind);else o.val=nextRadioVal();}
  addItem(o);
}
$('#ed_dup').onclick=()=>cloneItem(ED.sel);
$('#ed_zfwd').onclick=()=>moveZ(ED.sel,'fwd');$('#ed_zback').onclick=()=>moveZ(ED.sel,'back');
$('#ed_zfront').onclick=()=>moveZ(ED.sel,'front');$('#ed_zbottom').onclick=()=>moveZ(ED.sel,'bottom');
$('#ed_del').onclick=()=>ED.sel?removeItem(ED.sel):toast('Select something first');
document.addEventListener('keydown',ev=>{
  if(!$('#edit').classList.contains('on')||!ED.file||!ED.sel)return;
  if(ev.target.isContentEditable||/INPUT|TEXTAREA|SELECT/.test(ev.target.tagName))return;
  const mod=ev.ctrlKey||ev.metaKey;
  if(mod&&ev.key.toLowerCase()==='d'){ev.preventDefault();cloneItem(ED.sel);return;}
  const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[ev.key];
  if(d&&!mod&&ED.sel.type!=='tedit'){ev.preventDefault();const n=ev.shiftKey?10:1,it=ED.sel,before=snap(it);it.x+=d[0]*n;it.y+=d[1]*n;drawItem(it);
    clearTimeout(ED._nt);ED._nb=ED._nb||before;ED._ni=it;ED._nt=setTimeout(()=>{if(ED._ni===it)pushHist({t:'chg',it,before:ED._nb,after:snap(it)});ED._nb=null;ED._ni=null;},500);}
});
const ILAB={text:'Text',tedit:'Edited line',shape:'Shape',image:'Image',redact:'Redaction',erase:'White-out',brush:'White-out stroke',table:'Table',note:'Note',field:'Field'};
function itemLabel(it){
  const t=it.type;
  if(t==='text'||t==='tedit')return `Text: ${(it.text||'').replace(/\s+/g,' ').slice(0,22)||'(empty)'}`;
  if(t==='shape')return it.hl?'Highlight':it.mk?'Underline/strike':({line:'Line',arrow:'Arrow',rect:'Rectangle',rrect:'Rounded box',ellipse:'Ellipse',pen:'Drawing'})[it.kind]||'Shape';
  if(t==='table')return `Table ${it.rows}×${it.cols}`;
  if(t==='note')return `Note: ${(it.text||'').slice(0,18)||'(empty)'}`;
  if(t==='field')return `${({text:'Text field',check:'Checkbox',drop:'Dropdown',radio:'Radio'})[it.kind]}: ${it.name}`;
  return ILAB[t]||t;
}
function objListRefresh(){
  const ts=document.getElementById('ed_tsel');if(ts){const on=ED.sel&&ED.sel.type==='table'&&ED.tool==='select';ts.hidden=!on;document.querySelectorAll('[data-newonly]').forEach(n=>n.hidden=!!on);}
  const box=document.getElementById('ed_objs');if(!box)return;
  if(!ED.items.length){box.innerHTML='<div class="stats">Nothing added yet</div>';return;}
  box.innerHTML='';
  [...ED.items].map((it,i)=>[it,i]).sort((a,b)=>a[0].page-b[0].page||b[1]-a[1]).forEach(([it])=>{
    const b=document.createElement('button');b.className='objrow'+(ED.sel===it?' on':'');b.innerHTML=`<span>${esc(itemLabel(it))}</span><span class="pn">p${it.page+1}</span>`;
    b.onclick=()=>{if(ED.tool!=='select')setTool('select');selectItem(it);if(it.el)it.el.scrollIntoView({block:'center',inline:'nearest'});};box.appendChild(b);});
}

/* ---- page tools: insert, duplicate, delete, page numbers, header and footer ---- */
async function pageOp(label,fn){
  if(!ED.file)return;
  try{
    const cur=currentPage();
    await vhAdd(ED.file.name,'Before: '+label,ED.file.bytes);
    const doc=await loadPdfLib(ED.file.bytes),remap=await fn(doc,cur);
    const bytes=await savePdf(doc),keep=ED.items.slice(),rot=ED.oc,ocd=ED.ocDirty;
    await edOpen(bytes,ED.file.name,{noSnap:true});
    keep.forEach(it=>{const np=remap(it.page);if(np==null)return;it.page=np;it.el=null;ED.items.push(it);drawItem(it);});
    edStats();setDirty(true);objListRefresh();
    toast(`${label}. Undo doesn't cover page changes; History has a copy from just before.`);
    return cur;
  }catch(e){toast(`${label}: ${e.message}`,true);}
}
$('#ed_pblank').onclick=async()=>{const c=await pageOp('Blank page added',async(doc,cur)=>{const p=doc.getPage(cur),{width,height}=p.getSize();doc.insertPage(cur+1,[width,height]);return i=>i<=cur?i:i+1;});
  if(c!=null)goToPage(c+1);};
$('#ed_pdup').onclick=async()=>{const c=await pageOp('Page duplicated',async(doc,cur)=>{const [cp]=await doc.copyPages(doc,[cur]);doc.insertPage(cur+1,cp);return i=>i<=cur?i:i+1;});
  if(c!=null)goToPage(c+1);};
$('#ed_pdel').onclick=async()=>{
  if(ED.pages.length<2){toast("Can't delete the only page",true);return;}
  const n=ED.items.filter(i=>i.page===currentPage()).length;
  if(!confirm(`Delete page ${currentPage()+1}?${n?` ${n} item(s) you added to it will go too.`:''} History keeps a copy from just before.`))return;
  const c=await pageOp('Page deleted',async(doc,cur)=>{doc.removePage(cur);return i=>i===cur?null:i>cur?i-1:i;});
  if(c!=null)goToPage(Math.min(c,ED.pages.length-1));};
function goToPage(i){const m=ED.pages[i];if(m)$('#edpages').scrollTop=m.wrap.offsetTop-$('#edpages').offsetTop-30;setTimeout(updatePageInfo,60);}
$('#ed_phf').onclick=()=>{if(!ED.file)return;$('#hf_to').value=ED.pages.length;$('#hfdlg').showModal();};
$('#hf_cancel').onclick=()=>$('#hfdlg').close();
const hfPages=n=>{const sc=$('#hf_scope').value;if(sc==='all')return [...Array(n).keys()];
  const a=Math.max(1,+$('#hf_from').value||1),b=Math.min(n,+$('#hf_to').value||n);return [...Array(Math.max(0,b-a+1)).keys()].map(k=>a-1+k);};
$('#hf_go').onclick=ev=>busy(ev.target,async()=>{
  const slots={hl:$('#hf_hl').value,hc:$('#hf_hc').value,hr:$('#hf_hr').value,fl:$('#hf_fl').value,fc:$('#hf_fc').value,fr:$('#hf_fr').value};
  if(!Object.values(slots).some(v=>v.trim())){toast('Type something in at least one box',true);return;}
  const size=+$('#hf_size').value||10,mar=(+$('#hf_margin').value||12)*PT_PER_MM,col=hexRgb($('#hf_col').value),start=+$('#hf_start').value||1;
  $('#hfdlg').close();let skipped=0,done=0;
  await pageOp('Header/footer added',async doc=>{
    const font=await doc.embedFont(PDFLib.StandardFonts.Helvetica),pgs=doc.getPages(),N=pgs.length,list=hfPages(N),first=list[0]||0;
    const today=new Date().toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});
    for(const i of list){const p=pgs[i];if(p.getRotation().angle%360!==0){skipped++;continue;}
      const {width,height}=p.getSize();
      for(const [k,tpl] of Object.entries(slots)){if(!tpl.trim())continue;
        const t=safeText(font,tpl.replace(/\{n\}/gi,start+i-first).replace(/\{N\}/g,N).replace(/\{date\}/gi,today));
        const w=font.widthOfTextAtSize(t,size),x=k[1]==='l'?mar:k[1]==='c'?(width-w)/2:width-mar-w,y=k[0]==='h'?height-mar-size*0.8:mar;
        p.drawText(t,{x,y,size,font,color:col});}
      done++;}
    return i=>i;
  });
  if(skipped)toast(`${skipped} rotated page(s) were skipped (header/footer isn't placed on rotated pages yet)`,true);
});

/* ---- layers panel (PDFs that have layers) ---- */
async function loadLayers(pj){
  ED.oc=null;ED.ocDirty=false;const box=$('#ed_layers');box.innerHTML='';$('#ed_layerspp').hidden=true;
  try{const oc=await pj.getOptionalContentConfig(),g=oc&&oc.getGroups();if(!g||!Object.keys(g).length)return;
    ED.oc=oc;$('#ed_layerspp').hidden=false;
    for(const id of Object.keys(g)){const l=document.createElement('label');l.className='chk';l.innerHTML=`<input type="checkbox" ${g[id].visible?'checked':''}> ${esc(g[id].name||'Layer')}`;
      l.querySelector('input').onchange=e=>{oc.setVisibility(id,e.target.checked);ED.ocDirty=true;setDirty(true);edRender();};box.appendChild(l);}
  }catch(e){console.warn('layers',e);}
}
