/* ================= EDIT & SIGN TAB ================= */
const ED={file:null,pages:[],items:[],tool:'select',sel:null,nextId:1,fields:[],sig:null,zoom:'fitw',undo:[],redo:[],dirty:false,renderToken:0};
const EXT={};
const hexRgb=h=>{const n=parseInt(h.slice(1),16);return PDFLib.rgb((n>>16&255)/255,(n>>8&255)/255,(n&255)/255);};
const CSSFONT={Helvetica:'Helvetica, Arial, sans-serif',TimesRoman:'"Times New Roman", Times, serif',Courier:'"Courier New", Courier, monospace'};
const textFontKey=it=>stdFontKey({mono:it.font==='Courier',serif:it.font==='TimesRoman',bold:it.bold,italic:it.italic});
const cssFontOf=(it,px)=>`${it.italic?'italic ':''}${it.bold?'700 ':''}${px}px ${cssFam(it.font)}`;
setupDrop($('#eddrop'),$('#edfile'),async files=>{
  const [f]=await readFiles(files.slice(0,1));if(!f)return;
  try{
    let bytes=f.bytes,name=f.name;
    if(!isPdf(f)){ if(!isImg(f))throw new Error('not a PDF or image');
      const up=await uprightImageBytes(f.bytes,f.type);const d=await newPdf();const img=await embedAnyImage(d,up.bytes,up.mime);
      const w=img.width*0.75,h=img.height*0.75;d.addPage([w,h]).drawImage(img,{x:0,y:0,width:w,height:h});bytes=await d.save();name=baseName(f.name)+'.pdf';}
    await edOpen(bytes,name);
  }catch(e){toast(`${f.name}: ${e.message}`,true);}
});
async function edOpen(bytes,name,opt={}){
  await loadPdfLib(bytes);                                    // throws if encrypted
  ED.file={bytes,name};ED.items=[];ED.sel=null;ED.pages=[];ED.undo=[];ED.redo=[];ED.zoom='fitw';setDirty(false);histButtons();ED.dirtyAt=0;VH.lastAuto=0;
  const pj=await pdfjsOpen(bytes);await loadLayers(pj);
  $('#edpages').innerHTML='';$('#edbar').hidden=false;$('#eddrop').hidden=true;
  for(let i=0;i<pj.numPages;i++){
    const page=await pj.getPage(i+1);const vp1=page.getViewport({scale:1,rotation:page.rotate});
    const wrap=document.createElement('div');wrap.className='epage';
    const ov=document.createElement('div');ov.className='eov';ov.dataset.p=i;ov.dataset.tool=ED.tool;
    const lab=document.createElement('div');lab.className='plab';lab.textContent=`Page ${i+1} of ${pj.numPages}`;
    wrap.append(ov);$('#edpages').append(lab,wrap);
    const meta={i,page,vp1,scale:1,dpr:1,wrap,canvas:null,ov,rot:page.rotate};ED.pages.push(meta);wireOverlay(meta);
  }
  setTool('select');await edRender();
  // form fields
  ED.fields=[];const doc=await loadPdfLib(bytes);
  try{ED.fields=doc.getForm().getFields().filter(f=>!(f instanceof PDFLib.PDFSignature)&&!(f instanceof PDFLib.PDFButton));}catch(e){}
  renderFormPanel();edStats();updatePageInfo();
  toast(`Opened ${name} · ${pj.numPages} page(s)${ED.fields.length?` · ${ED.fields.length} form field(s)`:''}`);
  if(!opt.noSnap)vhOnOpen();else $('#recover').hidden=true;
}
function zoomFor(){
  const box=$('#edpages'),W=Math.max(200,box.clientWidth-40),H=Math.max(200,box.clientHeight-50);
  const maxW=Math.max(...ED.pages.map(m=>m.vp1.width)),maxH=Math.max(...ED.pages.map(m=>m.vp1.height));
  return ED.zoom==='fitw'?W/maxW:ED.zoom==='fitp'?Math.min(W/maxW,H/maxH):ED.zoom;
}
async function edRender(){
  if(!ED.pages.length)return;
  const token=++ED.renderToken,s=Math.max(0.1,Math.min(8,zoomFor())),dpr=Math.min(2,window.devicePixelRatio||1);
  const box=$('#edpages'),rel=box.scrollHeight?box.scrollTop/box.scrollHeight:0;
  $('#ed_zoomv').textContent=Math.round(s*75)+'%';
  for(const m of ED.pages){m.scale=s;m.dpr=dpr;m.wrap.style.width=m.vp1.width*s+'px';m.wrap.style.height=m.vp1.height*s+'px';}
  box.scrollTop=rel*box.scrollHeight;
  ED.items.forEach(it=>it.el&&drawItem(it));
  for(const m of ED.pages){
    if(token!==ED.renderToken)return;
    const {canvas}=await renderPdfPage(m.page,s*dpr,0,ED.oc?{oc:Promise.resolve(ED.oc)}:undefined);canvas.style.width='100%';canvas.style.height='100%';
    if(token!==ED.renderToken)return;
    if(m.canvas)m.canvas.replaceWith(canvas);else m.wrap.prepend(canvas);m.canvas=canvas;
  }
}
function setZoom(z){ED.zoom=z;edRender();}
$('#ed_zin').onclick=()=>setZoom(zoomFor()*1.25);
$('#ed_zout').onclick=()=>setZoom(zoomFor()/1.25);
$('#ed_fitw').onclick=()=>setZoom('fitw');
$('#ed_fitp').onclick=()=>setZoom('fitp');
$('#ed_full').onclick=()=>{const w=$('#edbar');if(document.fullscreenElement)document.exitFullscreen();else(w.requestFullscreen||w.webkitRequestFullscreen).call(w);};
document.addEventListener('fullscreenchange',()=>{if(ED.file&&typeof ED.zoom==='string')setTimeout(edRender,100);});
window.addEventListener('resize',()=>{clearTimeout(ED.rt);ED.rt=setTimeout(()=>{if(ED.file&&typeof ED.zoom==='string'&&$('#edit').classList.contains('on'))edRender();},250);});
function currentPage(){const box=$('#edpages').getBoundingClientRect();let best=0,bd=1e9;
  ED.pages.forEach(m=>{const r=m.wrap.getBoundingClientRect();const d=Math.abs((r.top+r.bottom)/2-(box.top+box.bottom)/2);if(d<bd){bd=d;best=m.i;}});return best;}
function updatePageInfo(){if(ED.pages.length)$('#ed_pageinfo').textContent=`Page ${currentPage()+1} of ${ED.pages.length}`;}
$('#edpages').addEventListener('scroll',()=>{clearTimeout(ED.st);ED.st=setTimeout(updatePageInfo,80);});
const goPage=d=>{const i=Math.max(0,Math.min(ED.pages.length-1,currentPage()+d));const m=ED.pages[i];if(m)$('#edpages').scrollTop=m.wrap.offsetTop-$('#edpages').offsetTop-30;setTimeout(updatePageInfo,50);};
$('#ed_prev').onclick=()=>goPage(-1);$('#ed_next').onclick=()=>goPage(1);
$('#ed_open').onclick=()=>{if(ED.dirty&&!confirm('You have unsaved changes. Open another file anyway?'))return;$('#edfile').click();};
function renderFormPanel(){
  const p=$('#edform');if(!ED.fields.length){p.hidden=true;return;}
  p.hidden=false;
  p.innerHTML='<label class="h">Form fields</label>'+ED.fields.map((f,i)=>{
    const n=esc(f.getName().split('.').pop());
    if(f instanceof PDFLib.PDFCheckBox)return `<label class="ff"><input type="checkbox" data-f="${i}" ${f.isChecked()?'checked':''}> ${n}</label>`;
    if(f instanceof PDFLib.PDFDropdown||f instanceof PDFLib.PDFOptionList){const sel=f.getSelected()[0]||'';return `<label class="ff">${n}<select data-f="${i}"><option></option>${f.getOptions().map(o=>`<option ${o===sel?'selected':''}>${esc(o)}</option>`).join('')}</select></label>`;}
    if(f instanceof PDFLib.PDFRadioGroup){const sel=f.getSelected()||'';return `<label class="ff">${n}<select data-f="${i}"><option></option>${f.getOptions().map(o=>`<option ${o===sel?'selected':''}>${esc(o)}</option>`).join('')}</select></label>`;}
    if(f instanceof PDFLib.PDFTextField){let v='';try{v=f.getText()||''}catch(e){}return `<label class="ff">${n}${f.isMultiline()?`<textarea data-f="${i}" rows="3">${esc(v)}</textarea>`:`<input data-f="${i}" value="${esc(v)}">`}</label>`;}
    return '';
  }).join('')+'<label class="ff"><input type="checkbox" id="ed_fflat"> Flatten form (fields can no longer be edited)</label>';
}
function wireOverlay(m){
  m.ov.addEventListener('pointerdown',ev=>{
    if(ED.tool==='hand'){startPan(ev);return;}
    if(ED.tool==='eraser'){startEraser(ev);return;}
    if(ED.tool==='tedit'&&ev.target.closest('.it.tedit'))return;
    if(ev.target.closest('.it')&&!DRAWTOOLS.includes(ED.tool))return;
    const r=m.ov.getBoundingClientRect(),x=(ev.clientX-r.left)/m.scale,y=(ev.clientY-r.top)/m.scale;
    if(SHAPES.includes(ED.tool)){ev.preventDefault();drawShapeDrag(m,ev,x,y,r);return;}
    if(ED.tool==='highlight'||ED.tool==='underline'||ED.tool==='strike'){ev.preventDefault();markupAt(m,ev,x,y,r);return;}
    if(ED.tool==='pick'){
      const px=m.canvas.getContext('2d').getImageData(Math.floor(x*m.scale*m.dpr),Math.floor(y*m.scale*m.dpr),1,1).data;
      $('#ed_ecol').value='#'+[px[0],px[1],px[2]].map(v=>v.toString(16).padStart(2,'0')).join('');setTool('erase');toast('Erase colour set from page');return;
    }
    if(ED.tool==='text'){const it=addItem({page:m.i,type:'text',x,y:y-+$('#ed_fsize').value*0.6,w:10,h:10,text:'',size:+$('#ed_fsize').value,font:$('#ed_font').value,color:$('#ed_tcol').value,bold:$('#ed_bold').classList.contains('on'),italic:$('#ed_italic').classList.contains('on')});
      setTimeout(()=>{const t=it.el.querySelector('.tx');t.focus();},0);setTool('select');return;}
    if(ED.tool==='tedit'){ev.preventDefault();editLineAt(m,x,y,ev.clientX,ev.clientY);return;}
    if(ED.tool==='brush'){
      ev.preventDefault();m.ov.setPointerCapture(ev.pointerId);
      const bw=+$('#ed_bsize').value/m.scale,col=$('#ed_ecol').value,pts=[[x,y]];
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('class','bghost');
      Object.assign(svg.style,{position:'absolute',inset:'0',width:'100%',height:'100%',pointerEvents:'none'});
      const pl=document.createElementNS('http://www.w3.org/2000/svg','polyline');
      Object.entries({fill:'none',stroke:col,'stroke-width':bw*m.scale,'stroke-linecap':'round','stroke-linejoin':'round'}).forEach(([k,v])=>pl.setAttribute(k,v));
      svg.appendChild(pl);m.ov.appendChild(svg);
      const draw=()=>pl.setAttribute('points',pts.map(([a,b])=>`${a*m.scale},${b*m.scale}`).join(' '));draw();
      const move=e=>{const p=[(e.clientX-r.left)/m.scale,(e.clientY-r.top)/m.scale],l=pts[pts.length-1];if(Math.hypot(p[0]-l[0],p[1]-l[1])*m.scale>=1.5){pts.push(p);draw();}};
      const up=()=>{m.ov.removeEventListener('pointermove',move);m.ov.removeEventListener('pointerup',up);svg.remove();
        if(pts.length===1)pts.push([pts[0][0]+0.01,pts[0][1]]);
        const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),h=bw/2;
        const bx=Math.min(...xs)-h,by=Math.min(...ys)-h;
        addItem({page:m.i,type:'brush',x:bx,y:by,w:Math.max(...xs)+h-bx,h:Math.max(...ys)+h-by,bw,pts:pts.map(([a,b])=>[a-bx,b-by]),color:col,flatten:$('#ed_eflat').checked});};
      m.ov.addEventListener('pointermove',move);m.ov.addEventListener('pointerup',up);return;
    }
    if(ED.tool==='redact'||ED.tool==='erase'){
      ev.preventDefault();m.ov.setPointerCapture(ev.pointerId);
      const ghost=document.createElement('div');ghost.className='it ghost '+ED.tool;m.ov.appendChild(ghost);
      const move=e=>{const x2=(e.clientX-r.left)/m.scale,y2=(e.clientY-r.top)/m.scale;Object.assign(ghost.style,{left:Math.min(x,x2)*m.scale+'px',top:Math.min(y,y2)*m.scale+'px',width:Math.abs(x2-x)*m.scale+'px',height:Math.abs(y2-y)*m.scale+'px'});if(ED.tool==='erase')ghost.style.background=$('#ed_ecol').value;};
      const up=e=>{m.ov.removeEventListener('pointermove',move);m.ov.removeEventListener('pointerup',up);ghost.remove();
        const x2=(e.clientX-r.left)/m.scale,y2=(e.clientY-r.top)/m.scale;const w=Math.abs(x2-x),h=Math.abs(y2-y);
        if(w>2&&h>2)addItem({page:m.i,type:ED.tool,x:Math.min(x,x2),y:Math.min(y,y2),w,h,color:ED.tool==='redact'?'#000000':$('#ed_ecol').value,flatten:ED.tool==='redact'||$('#ed_eflat').checked});};
      m.ov.addEventListener('pointermove',move);m.ov.addEventListener('pointerup',up);return;
    }
    if(BOXTOOLS[ED.tool]){ev.preventDefault();boxDrag(m,ev,x,y,r);return;}
    if(ED.tool==='note'){ev.preventDefault();addNote(m,x,y);return;}
    selectItem(null);
  });
}
function addItem(it){it.id=ED.nextId++;ED.items.push(it);drawItem(it);selectItem(it);edStats();pushHist({t:'add',it});return it;}
function drawItem(it){
  const m=ED.pages[it.page];
  if(!it.el){
    const el=document.createElement('div');el.className='it '+it.type;
    if(it.type==='text'){const t=document.createElement('div');t.className='tx';t.contentEditable='true';t.spellcheck=true;t.innerText=it.text||'';
      t.addEventListener('input',()=>{it.text=t.innerText.replace(/\n$/,'');measure();});t.addEventListener('blur',()=>{if(!it.text.trim())removeItem(it);});el.appendChild(t);}
    if(it.type==='shape'){el.innerHTML='<svg xmlns="http://www.w3.org/2000/svg"><path class="sp"/><path class="hd"/></svg>';}
    if(it.type==='tedit'){const t=document.createElement('div');t.className='tx';t.contentEditable='true';t.spellcheck=true;t.innerText=it.text;
      t.addEventListener('input',()=>{it.text=t.innerText.replace(/\n/g,' ');measure();});
      t.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();t.blur();}});el.appendChild(t);}
    if(it.type==='image'){const im=document.createElement('img');im.src=it.url;im.draggable=false;el.appendChild(im);}
    if(it.type==='brush'){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.style.cssText='width:100%;height:100%;display:block;overflow:visible;pointer-events:none';
      const pl=document.createElementNS('http://www.w3.org/2000/svg','polyline');Object.entries({fill:'none',stroke:it.color,'stroke-linecap':'round','stroke-linejoin':'round'}).forEach(([k,v])=>pl.setAttribute(k,v));svg.appendChild(pl);el.appendChild(svg);}
    if(it.type==='text'||it.type==='tedit'){const t=el.querySelector('.tx');t.addEventListener('focus',()=>{it._before=snap(it);});t.addEventListener('blur',()=>{if(it._before&&it._before.text!==it.text)pushHist({t:'chg',it,before:it._before,after:snap(it)});it._before=null;});}
    if(EXT[it.type])EXT[it.type].make(el,it);
    if(!(EXT[it.type]&&EXT[it.type].noRs)&&it.type!=='text'&&it.type!=='brush'&&it.type!=='tedit'&&!(it.type==='shape'&&it.kind==='pen')){const rs=document.createElement('span');rs.className='rs';el.appendChild(rs);}
    el.addEventListener('pointerdown',ev=>startDrag(ev,it));
    m.ov.appendChild(el);it.el=el;
  }
  const el=it.el,s=m.scale;
  el.style.left=it.x*s+'px';el.style.top=it.y*s+'px';
  if(it.type==='text'){const t=el.querySelector('.tx');Object.assign(t.style,{fontSize:it.size*s+'px',fontFamily:cssFam(it.font),fontWeight:it.bold?'700':'400',fontStyle:it.italic?'italic':'normal',color:it.color,lineHeight:1.2});measure();}
  else if(it.type==='shape'){el.style.width=Math.max(it.w*s,6)+'px';el.style.height=Math.max(it.h*s,6)+'px';
    const sp=el.querySelector('.sp'),hd=el.querySelector('.hd'),P=shapePaths(it,s,0,0);
    sp.setAttribute('d',P.d);sp.setAttribute('fill',it.fill||'none');sp.setAttribute('stroke',it.stroke||'none');sp.setAttribute('stroke-width',(it.lw||0)*s);sp.setAttribute('stroke-linecap','round');sp.setAttribute('stroke-linejoin','round');
    sp.setAttribute('opacity',it.op);sp.style.mixBlendMode=it.hl?'multiply':'normal';hd.setAttribute('d',P.head||'');hd.setAttribute('fill',it.stroke||'none');hd.setAttribute('opacity',it.op);}
  else if(it.type==='tedit'){const t=el.querySelector('.tx'),f=it.seg.font||{};
    Object.assign(el.style,{background:it.bg,height:it.h*s+'px',minWidth:it.w0*s+'px'});
    Object.assign(t.style,{fontSize:it.size*s+'px',fontFamily:CSSFONT[f.mono?'Courier':f.serif?'TimesRoman':'Helvetica'],fontWeight:f.bold?'700':'400',fontStyle:f.italic?'italic':'normal',color:it.color,lineHeight:it.h*s+'px'});measure();}
  else if(EXT[it.type]){el.style.width=it.w*s+'px';el.style.height=it.h*s+'px';EXT[it.type].draw(it,s,el);}
  else if(it.type!=='shape'){el.style.width=it.w*s+'px';el.style.height=it.h*s+'px';}
  postDraw(it,el,s);
  if(it.type==='erase')el.style.background=it.color;
  if(it.type==='brush'){const pl=el.querySelector('polyline');pl.setAttribute('stroke-width',it.bw*s);pl.setAttribute('points',it.pts.map(([a,b])=>`${a*s},${b*s}`).join(' '));}
  function measure(){if(it.type==='tedit'){it.w=Math.max(it.w0,el.querySelector('.tx').offsetWidth/s);return;}if(it.type!=='text')return;const t=el.querySelector('.tx');it.w=Math.max(t.offsetWidth,8)/s;it.h=Math.max(t.offsetHeight,8)/s;}
}
function startDrag(ev,it){
  if(ED.tool==='hand'){startPan(ev);return;}
  if(ED.tool==='eraser'){ev.preventDefault();removeItem(it);return;}
  if(DRAWTOOLS.includes(ED.tool))return;
  selectItem(it);if(it.type==='tedit')return;if(ev.target.classList.contains('tx')&&document.activeElement===ev.target)return;
  const m=ED.pages[it.page],resize=ev.target.classList.contains('rs');ev.preventDefault();
  const sx=ev.clientX,sy=ev.clientY,o={x:it.x,y:it.y,w:it.w,h:it.h},ar=o.w/o.h,before=snap(it),tgt=ev.target;let moved=false;
  const move=e=>{const dx=(e.clientX-sx)/m.scale,dy=(e.clientY-sy)/m.scale;if(Math.abs(dx)+Math.abs(dy)>0.5)moved=true;
    if(resize){it.w=Math.max(4,o.w+dx);it.h=it.type==='image'&&!e.shiftKey?it.w/ar:Math.max(4,o.h+dy);}else{it.x=o.x+dx;it.y=o.y+dy;}drawItem(it);};
  const up=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);
    if(moved)pushHist({t:'chg',it,before,after:snap(it)});
    if(!moved&&it.type==='text')it.el.querySelector('.tx').focus();
    if(!moved&&EXT[it.type]&&EXT[it.type].click)EXT[it.type].click(it,tgt);};
  window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);
}
function selectItem(it){if(ED.sel&&ED.sel.el)ED.sel.el.classList.remove('sel');ED.sel=it;if(it&&it.el)it.el.classList.add('sel');showProps();if(it)loadProps(it);objListRefresh();}
function detachItem(it){it.el&&it.el.remove();const i=ED.items.indexOf(it);if(i>=0)ED.items.splice(i,1);if(ED.sel===it){ED.sel=null;showProps();}edStats();return i;}
function attachItem(it,i){if(it.el)ED.pages[it.page].ov.appendChild(it.el);ED.items.splice(i<0?ED.items.length:i,0,it);drawItem(it);edStats();}
function removeItem(it){if(!it||!ED.items.includes(it))return;const i=detachItem(it);pushHist({t:'rm',it,i});}
const SHAPES=['line','arrow','rect','rrect','ellipse','pen'];
const DRAWTOOLS=[...SHAPES,'highlight','underline','strike','tedit','erase','brush','redact','pick'];
const TOOLNAME={select:'Select and move',hand:'Hand: drag to move around',tedit:'Edit existing text',text:'Add new text',highlight:'Highlight',underline:'Underline',strike:'Strikethrough',line:'Line',arrow:'Arrow',rect:'Rectangle',rrect:'Rounded rectangle',ellipse:'Ellipse',pen:'Freehand drawing',eraser:'Eraser',erase:'White-out box',brush:'White-out brush',redact:'Permanent redaction',pick:'Pick a colour from the page'};
const TOOLHELP={select:'Click something you added to select it. Drag to move it, drag its corner to resize, Delete to remove. Esc deselects.',
  hand:'Drag the page to move around. Esc returns to Select.',
  tedit:"Click any line of the document's text and type. Enter or click away to finish. The old words are removed from the file. Lines don't re-wrap, and new letters use Arial, Times or Courier.",
  text:'Click where the text should start, then type. Returns to Select afterwards.',
  highlight:'Click a line of text, or drag across any area.',underline:'Click a line of text.',strike:'Click a line of text.',
  line:'Drag to draw. Shift keeps it straight.',arrow:'Drag from the tail to the point. Shift keeps it straight.',rect:'Drag to draw. Shift makes a square.',rrect:'Drag to draw. Shift makes a square.',ellipse:'Drag to draw. Shift makes a circle.',pen:'Draw freehand.',
  eraser:'Click or drag over anything you added to remove it. It never touches the original document, so use Redact or White-out for that.',
  erase:'Drag a box. The pink outline is a guide only and is never saved. If "Also remove what\'s underneath" is ticked, that page is saved as an image so the covered content is really gone.',
  brush:'Paint over small areas. The pink outline is a guide only and is never saved.',
  redact:'Drag a box over anything that must be permanently removed. That page is saved as an image so nothing underneath survives, and the save check confirms it.',
  pick:'Click the page to copy its colour for White-out.'};
const PROPS_FOR={text:'text',tedit:'text',highlight:'mark',underline:'mark',strike:'mark',erase:'white',brush:'white',pick:'white',line:'shape',arrow:'shape',rect:'shape',rrect:'shape',ellipse:'shape',pen:'shape'};
function showProps(){
  const sel=ED.sel;let want=PROPS_FOR[ED.tool]||null;
  if(ED.tool==='select'&&sel)want=sel.type==='text'||sel.type==='tedit'?'text':sel.type==='shape'?(sel.hl||sel.mk?'mark':'shape'):sel.type==='erase'||sel.type==='brush'?'white':(PP_SEL[sel.type]||null);
  document.querySelectorAll('#ed_props .pp[data-for]').forEach(p=>p.hidden=!(p.dataset.for===want||p.dataset.for==='page'));
  $('#ed_toolname').textContent=TOOLNAME[ED.tool]+(ED.tool!=='select'?'  ·  Esc to exit':'');
  $('#ed_help').textContent=TOOLHELP[ED.tool]||'';
}
function setTool(t){
  if(t===ED.tool&&t!=='select')t='select';
  ED.tool=t;document.querySelectorAll('#edbar [data-tool]').forEach(b=>b.classList.toggle('on',b.dataset.tool===t));
  document.querySelectorAll('.eov').forEach(o=>o.dataset.tool=t);
  if(t!=='select')selectItem(null);else showProps();
}
document.querySelectorAll('#edbar [data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));
document.addEventListener('keydown',ev=>{
  if(!$('#edit').classList.contains('on')||!ED.file)return;
  const typing=ev.target.isContentEditable||/INPUT|TEXTAREA|SELECT/.test(ev.target.tagName);const mod=ev.ctrlKey||ev.metaKey;
  if(ev.key==='Escape'){if(ev.target.isContentEditable){ev.target.blur();return;}if($('#savedlg').open)return;setTool('select');selectItem(null);return;}
  if(mod&&ev.key.toLowerCase()==='z'&&!typing){ev.preventDefault();ev.shiftKey?redo():undo();return;}
  if(mod&&ev.key.toLowerCase()==='y'&&!typing){ev.preventDefault();redo();return;}
  if(mod&&ev.key.toLowerCase()==='s'){ev.preventDefault();openSaveDialog();return;}
  if(typing||mod)return;
  if((ev.key==='Delete'||ev.key==='Backspace')&&ED.sel){ev.preventDefault();removeItem(ED.sel);return;}
  const k={v:'select',h:'hand',e:'tedit',t:'text'}[ev.key.toLowerCase()];if(k){setTool(k);}
});
/* ---- undo / redo ---- */
const HF=['x','y','w','h','text','size','font','color','bold','italic','stroke','fill','lw','op','bg','fx','fy','rows','cols','cells','head','hfill','bfill','bcol','blw','rot','name','options','val','ncol'];
const snap=it=>{const o={};HF.forEach(k=>{if(k in it)o[k]=Array.isArray(it[k])?JSON.parse(JSON.stringify(it[k])):it[k];});return o;};
function applySnap(it,o){Object.assign(it,JSON.parse(JSON.stringify(o)));if((it.type==='text'||it.type==='tedit')&&it.el){const t=it.el.querySelector('.tx');if(t.innerText!==it.text)t.innerText=it.text;}drawItem(it);if(ED.sel===it)loadProps(it);}
function pushHist(op){if(ED.noHist)return;ED.undo.push(op);ED.redo=[];setDirty(true);histButtons();}
function histButtons(){$('#ed_undo').disabled=!ED.undo.length;$('#ed_redo').disabled=!ED.redo.length;}
function setDirty(d){ED.dirty=d;if(d)ED.dirtyAt=Date.now();$('#ed_dirty').textContent='● Unsaved changes';$('#ed_dirty').hidden=!d;}
function runOp(op,back){
  if(op.t==='add'){if(back)detachItem(op.it);else attachItem(op.it,-1);}
  else if(op.t==='rm'){if(back)attachItem(op.it,op.i);else detachItem(op.it);}
  else if(op.t==='chg')applySnap(op.it,back?op.before:op.after);
  else if(op.t==='form')op.el[op.prop]=back?op.before:op.after;
  else if(op.t==='order')placeAt(op.it,back?op.from:op.to);
}
function undo(){const op=ED.undo.pop();if(!op)return;runOp(op,true);ED.redo.push(op);setDirty(true);histButtons();}
function redo(){const op=ED.redo.pop();if(!op)return;runOp(op,false);ED.undo.push(op);setDirty(true);histButtons();}
$('#ed_undo').onclick=undo;$('#ed_redo').onclick=redo;
window.addEventListener('beforeunload',e=>{if(ED.dirty){e.preventDefault();e.returnValue='';}});
$('#ed_close').onclick=()=>{if(ED.dirty&&!confirm('Close without saving your changes?'))return;
  ED.file=null;ED.items=[];ED.pages=[];ED.undo=[];ED.redo=[];setDirty(false);$('#edpages').innerHTML='';$('#edbar').hidden=true;$('#eddrop').hidden=false;$('#edform').hidden=true;};
$('#ed_guides').onchange=()=>$('#edbar').classList.toggle('noguides',!$('#ed_guides').checked);
/* ---- properties panel ---- */
function setSizeUI(v){v=Math.max(1,Math.min(400,Math.round(v*2)/2));$('#ed_fsize').value=v;$('#ed_fsizer').value=Math.min(96,v);$('#ed_fsizes').value='';return v;}
function loadProps(it){
  if(it.type==='text'||it.type==='tedit'){setSizeUI(it.size);$('#ed_tcol').value=it.color;if(it.type==='text'){$('#ed_font').value=it.font;$('#ed_bold').classList.toggle('on',!!it.bold);$('#ed_italic').classList.toggle('on',!!it.italic);}}
  if(it.type==='shape'){if(it.hl)$('#ed_hcol').value=it.fill;else if(it.mk)$('#ed_ucol').value=it.stroke;else{if(it.stroke)$('#ed_scol').value=it.stroke;$('#ed_sfillon').checked=!!it.fill;if(it.fill)$('#ed_sfill').value=it.fill;$('#ed_slw').value=it.lw;$('#ed_slwv').textContent=it.lw;$('#ed_sop').value=Math.round(it.op*100);$('#ed_sopv').textContent=Math.round(it.op*100);}}
}
function editSel(fn){const it=ED.sel;if(!it)return;const before=snap(it);fn(it);drawItem(it);pushHist({t:'chg',it,before,after:snap(it)});}
function onSize(v){v=setSizeUI(v);if(ED.sel&&(ED.sel.type==='text'||ED.sel.type==='tedit'))editSel(it=>it.size=v);}
$('#ed_fsize').addEventListener('change',()=>onSize(+$('#ed_fsize').value||11));
$('#ed_fsizer').addEventListener('input',()=>onSize(+$('#ed_fsizer').value));
$('#ed_fsizes').addEventListener('change',()=>{if($('#ed_fsizes').value)onSize(+$('#ed_fsizes').value);});
$('#ed_finc').onclick=()=>onSize((+$('#ed_fsize').value||11)+1);$('#ed_fdec').onclick=()=>onSize((+$('#ed_fsize').value||11)-1);
$('#ed_tcol').addEventListener('change',()=>{if(ED.sel&&(ED.sel.type==='text'||ED.sel.type==='tedit'))editSel(it=>it.color=$('#ed_tcol').value);});
$('#ed_font').addEventListener('change',()=>{if(ED.sel&&ED.sel.type==='text')editSel(it=>it.font=$('#ed_font').value);});
['ed_bold','ed_italic'].forEach(id=>$('#'+id).onclick=()=>{const b=$('#'+id);b.classList.toggle('on');if(ED.sel&&ED.sel.type==='text')editSel(it=>it[id==='ed_bold'?'bold':'italic']=b.classList.contains('on'));});
$('#ed_slw').addEventListener('input',()=>$('#ed_slwv').textContent=$('#ed_slw').value);$('#ed_sop').addEventListener('input',()=>$('#ed_sopv').textContent=$('#ed_sop').value);
['ed_scol','ed_sfillon','ed_sfill','ed_slw','ed_sop'].forEach(id=>$('#'+id).addEventListener('change',()=>{const it=ED.sel;if(it&&it.type==='shape'&&!it.hl&&!it.mk)editSel(it=>{it.stroke=$('#ed_scol').value;it.fill=it.kind==='line'||it.kind==='arrow'||it.kind==='pen'?null:($('#ed_sfillon').checked?$('#ed_sfill').value:null);it.lw=+$('#ed_slw').value;it.op=+$('#ed_sop').value/100;});}));
$('#ed_hcol').addEventListener('change',()=>{if(ED.sel&&ED.sel.hl)editSel(it=>it.fill=$('#ed_hcol').value);});
$('#ed_ucol').addEventListener('change',()=>{if(ED.sel&&ED.sel.mk)editSel(it=>it.stroke=$('#ed_ucol').value);});
$('#edform').addEventListener('focusin',e=>{const t=e.target;if(t.dataset&&t.dataset.f!==undefined)t._b=t.type==='checkbox'?t.checked:t.value;});
$('#edform').addEventListener('change',e=>{const t=e.target;if(!t.dataset||t.dataset.f===undefined)return;const prop=t.type==='checkbox'?'checked':'value';pushHist({t:'form',el:t,prop,before:t._b!==undefined?t._b:(prop==='checked'?!t.checked:''),after:t[prop]});t._b=t[prop];});
function edStats(){const c={};ED.items.forEach(i=>c[i.type]=(c[i.type]||0)+1);
  $('#ed_stats').textContent=Object.keys(c).length?Object.entries(c).map(([k,v])=>`${v} ${({redact:'redaction',erase:'white-out box',brush:'white-out stroke',tedit:'line edit',shape:'shape',text:'text box',image:'image',table:'table',note:'sticky note',field:'form field'})[k]}${v>1?(k==='erase'?'es':'s'):''}`).join(' · '):'Nothing added yet';}
function placeImage(bytes,mime,widthPt){
  const m=ED.pages[currentPage()];const url=URL.createObjectURL(new Blob([bytes],{type:mime}));const im=new Image();
  im.onload=()=>{const w=Math.min(widthPt||m.vp1.width*0.3,m.vp1.width*0.9),h=w*im.naturalHeight/im.naturalWidth;
    addItem({page:m.i,type:'image',x:(m.vp1.width-w)/2,y:(m.vp1.height-h)/2,w,h,bytes,mime,url});setTool('select');};
  im.src=url;
}
$('#ed_img').onclick=()=>$('#ed_imgfile').click();
$('#ed_imgfile').onchange=async()=>{const [f]=await readFiles([...$('#ed_imgfile').files]);$('#ed_imgfile').value='';if(!f)return;
  const up=await uprightImageBytes(f.bytes,f.type);let {bytes,mime}=up;
  if(!/jpeg|png/.test(mime)){const bmp=await createImageBitmap(new Blob([bytes],{type:mime}));const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;c.getContext('2d').drawImage(bmp,0,0);bytes=await canvasBytes(c,'image/png');mime='image/png';}
  placeImage(bytes,mime);};

/* ---- signature dialog ---- */
const SIG={pad:null,ink:'#111111',drawn:false};
const sigList=()=>{let l=[];try{l=JSON.parse(localStorage.getItem('afomni_sigs')||'[]');const old=localStorage.getItem('afcl_sig');if(old){if(!l.includes(old))l.unshift(old);localStorage.removeItem('afcl_sig');localStorage.setItem('afomni_sigs',JSON.stringify(l));}}catch(e){}return Array.isArray(l)?l:[];};
const sigSave=l=>{try{localStorage.setItem('afomni_sigs',JSON.stringify(l.slice(0,6)));}catch(e){toast("Couldn't store the signature on this computer",true);}};
function sigRender(){const l=sigList(),box=$('#sig_list');box.innerHTML='';$('#sig_saved').hidden=!l.length;
  l.forEach((u,i)=>{const w=document.createElement('span');w.className='sg';w.innerHTML=`<img alt="saved signature ${i+1}" title="Place this signature"><button title="Forget this one">×</button>`;w.querySelector('img').src=u;
    w.querySelector('img').onclick=()=>{$('#sigdlg').close();placeImage(b64ToU8(u.split(',')[1]),'image/png',150);toast('Signature placed. Drag it into position; drag the corner to resize');};
    w.querySelector('button').onclick=()=>{const n=sigList();n.splice(i,1);sigSave(n);sigRender();};box.appendChild(w);});}
$('#ed_sig').onclick=()=>{
  const d=$('#sigdlg');d.showModal();
  const c=$('#sigpad');const x=c.getContext('2d');x.clearRect(0,0,c.width,c.height);SIG.drawn=false;sigRender();
};
(function(){
  const c=$('#sigpad'),x=c.getContext('2d');let drawing=false,last=null;
  const pt=e=>{const r=c.getBoundingClientRect();return [(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height,e.pressure||0.5];};
  c.addEventListener('pointerdown',e=>{drawing=true;c.setPointerCapture(e.pointerId);last=pt(e);SIG.drawn=true;});
  c.addEventListener('pointermove',e=>{if(!drawing)return;const p=pt(e);x.strokeStyle=$('#sig_ink').value;x.lineCap='round';x.lineJoin='round';x.lineWidth=2.2+p[2]*2.5;x.beginPath();x.moveTo(last[0],last[1]);x.lineTo(p[0],p[1]);x.stroke();last=p;});
  c.addEventListener('pointerup',()=>drawing=false);
})();
$('#sig_clear').onclick=()=>{const c=$('#sigpad');c.getContext('2d').clearRect(0,0,c.width,c.height);SIG.drawn=false;$('#sig_text').value='';};
$('#sig_cancel').onclick=()=>$('#sigdlg').close();
$('#sig_text').oninput=()=>{const c=$('#sigpad'),x=c.getContext('2d');x.clearRect(0,0,c.width,c.height);const t=$('#sig_text').value;if(!t){SIG.drawn=false;return;}
  x.fillStyle=$('#sig_ink').value;let size=90;x.font=`${size}px ${$('#sig_font').value}`;while(x.measureText(t).width>c.width-40&&size>20){size-=4;x.font=`${size}px ${$('#sig_font').value}`;}
  x.textBaseline='middle';x.fillText(t,20,c.height/2);SIG.drawn=true;};
$('#sig_font').onchange=()=>$('#sig_text').oninput();$('#sig_ink').onchange=()=>{if($('#sig_text').value)$('#sig_text').oninput();};
function trimCanvas(c){const x=c.getContext('2d'),d=x.getImageData(0,0,c.width,c.height).data;let t=c.height,l=c.width,b=-1,r=-1;
  for(let y=0;y<c.height;y++)for(let i=0;i<c.width;i++)if(d[(y*c.width+i)*4+3]>8){if(y<t)t=y;if(y>b)b=y;if(i<l)l=i;if(i>r)r=i;}
  if(b<0)return null;const p=6;l=Math.max(0,l-p);t=Math.max(0,t-p);r=Math.min(c.width-1,r+p);b=Math.min(c.height-1,b+p);
  const o=document.createElement('canvas');o.width=r-l+1;o.height=b-t+1;o.getContext('2d').drawImage(c,l,t,o.width,o.height,0,0,o.width,o.height);return o;}
$('#sig_use').onclick=async()=>{
  if(!SIG.drawn){toast('Draw or type a signature first',true);return;}
  const o=trimCanvas($('#sigpad'));if(!o)return;const bytes=await canvasBytes(o,'image/png');
  if($('#sig_remember').checked){const l=sigList(),u=o.toDataURL('image/png');if(!l.includes(u)){l.unshift(u);sigSave(l);}}
  $('#sigdlg').close();placeImage(bytes,'image/png',150);toast('Signature placed. Drag it into position; drag the corner to resize');};

/* ---- layer watermark removal ---- */
const u8ToLatin1=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return s;};
const latin1ToU8=s=>{const u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i)&255;return u;};
function stripWatermarkBlocks(txt){
  const re=/\/Artifact\s*<<(?:(?!>>)[\s\S])*?\/Watermark(?:(?!>>)[\s\S])*>>\s*BDC/g;let out='',pos=0,count=0,m;
  while((m=re.exec(txt))){const tok=/(?:^|[\s\]>)])(BDC|BMC|EMC)(?=[\s\[<(/]|$)/g;tok.lastIndex=re.lastIndex;let depth=1,t;
    while(depth>0&&(t=tok.exec(txt)))depth+=t[1]==='EMC'?-1:1;
    if(depth>0)break;out+=txt.slice(pos,m.index);pos=tok.lastIndex;re.lastIndex=pos;count++;}
  return {out:out+txt.slice(pos),count};
}
function removeLayerWatermarks(doc){
  const {PDFName,PDFArray,PDFRawStream,PDFDict,PDFRef}=PDFLib;let n=0;const targets=new Set();
  for(const page of doc.getPages()){
    const annots=page.node.Annots();
    if(annots)for(let i=annots.size()-1;i>=0;i--){const a=annots.lookup(i);if(a instanceof PDFDict){const st=a.get(PDFName.of('Subtype'));if(st&&String(st)==='/Watermark'){annots.remove(i);n++;}}}
    const c=page.node.get(PDFName.of('Contents'));(c instanceof PDFArray?c.asArray():[c]).forEach(r=>{if(r instanceof PDFRef)targets.add(r)});
  }
  for(const [ref,obj] of doc.context.enumerateIndirectObjects()){if(obj instanceof PDFRawStream){const st=obj.dict.get(PDFName.of('Subtype'));if(st&&String(st)==='/Form')targets.add(ref);}}
  for(const ref of targets){
    const s=doc.context.lookup(ref);if(!(s instanceof PDFRawStream))continue;
    const f=s.dict.get(PDFName.of('Filter'));const fs=f instanceof PDFArray?f.asArray().map(String).join(''):f?String(f):'';
    let raw=s.contents;if(fs==='/FlateDecode'){try{raw=fflate.unzlibSync(raw)}catch(e){continue}}else if(fs)continue;
    const {out,count}=stripWatermarkBlocks(u8ToLatin1(raw));if(!count)continue;n+=count;
    const nd=s.dict.clone(doc.context);nd.delete(PDFName.of('Filter'));nd.delete(PDFName.of('DecodeParms'));nd.delete(PDFName.of('Length'));
    nd.set(PDFName.of('Filter'),PDFName.of('FlateDecode'));doc.context.assign(ref,PDFRawStream.of(nd,fflate.zlibSync(latin1ToU8(out))));
  }
  return n;
}

/* ---- saving ---- */
function itemRectPdf(meta,it){
  const [x1,y1]=meta.vp1.convertToPdfPoint(it.x,it.y+it.h),[x2,y2]=meta.vp1.convertToPdfPoint(it.x+it.w,it.y);
  return {x:Math.min(x1,x2),y:Math.min(y1,y2),width:Math.abs(x2-x1),height:Math.abs(y2-y1)};
}
async function textItemPng(it,scale=4){
  const c=document.createElement('canvas');c.width=Math.ceil(it.w*scale)+4;c.height=Math.ceil(it.h*scale)+4;const x=c.getContext('2d');
  drawTextOnCanvas(x,{...it,x:0,y:0},scale);return canvasBytes(c,'image/png');
}
function drawTextOnCanvas(x,it,s){
  x.fillStyle=it.color;x.textBaseline='alphabetic';x.font=cssFontOf(it,it.size*s);
  it.text.split('\n').forEach((ln,k)=>x.fillText(ln,it.x*s+2*s,it.y*s+(it.size*0.95+it.size*1.2*k)*s));
}
async function drawItemOnCanvas(x,it,s){
  if(it.type==='redact'||it.type==='erase'){x.fillStyle=it.color;x.fillRect(it.x*s,it.y*s,it.w*s,it.h*s);}
  else if(it.type==='brush'){x.save();x.strokeStyle=it.color;x.lineWidth=it.bw*s;x.lineCap='round';x.lineJoin='round';x.beginPath();
    it.pts.forEach(([a,b],k)=>x[k?'lineTo':'moveTo']((it.x+a)*s,(it.y+b)*s));x.stroke();x.restore();}
  else if(it.type==='tedit'){const sg=it.seg,f=sg.font||{},m=ED.pages[it.page];const [bx,by]=m.vp1.convertToViewportPoint(sg.x0,sg.y);
    if(it.cover){x.fillStyle=it.bg;x.fillRect(it.x*s,it.y*s,it.w*s,it.h*s);}
    if(it.text.trim()){x.fillStyle=it.color;x.textBaseline='alphabetic';x.font=`${f.italic?'italic ':''}${f.bold?'700 ':''}${it.size*s}px ${CSSFONT[f.mono?'Courier':f.serif?'TimesRoman':'Helvetica']}`;x.fillText(it.text,bx*s,by*s);}}
  else if(it.type==='shape'){const P=shapePaths(it,s,it.x*s,it.y*s);x.save();x.globalAlpha=it.op;if(it.hl)x.globalCompositeOperation='multiply';x.lineCap='round';x.lineJoin='round';
    const p=new Path2D(P.d);if(it.fill){x.fillStyle=it.fill;x.fill(p);}if(it.stroke&&it.lw){x.strokeStyle=it.stroke;x.lineWidth=it.lw*s;x.stroke(p);}if(P.head){x.fillStyle=it.stroke;x.fill(new Path2D(P.head));}x.restore();}
  else if(it.type==='text'){textBoxCanvas(x,it,s);drawTextOnCanvas(x,it,s);}
  else if(it.type==='image'){const b=await createImageBitmap(new Blob([it.bytes],{type:it.mime}));x.save();x.translate((it.x+it.w/2)*s,(it.y+it.h/2)*s);x.rotate((it.rot||0)*Math.PI/180);x.drawImage(b,-it.w*s/2,-it.h*s/2,it.w*s,it.h*s);x.restore();}
  else if(EXT[it.type]&&EXT[it.type].canvas)await EXT[it.type].canvas(x,it,s);
}
async function buildEditedPdf(flatAll){
  const {StandardFonts}=PDFLib;const rep=[];
  let srcBytes=ED.file.bytes;
  const tedits=ED.items.filter(it=>it.type==='tedit');
  if(tedits.length){
    const d0=await loadPdfLib(srcBytes);const byPage=new Map();tedits.forEach(it=>{if(!byPage.has(it.page))byPage.set(it.page,[]);byPage.get(it.page).push(it.seg);});
    let removed=0;for(const [pi,segs] of byPage){try{removed+=removeTextOnPage(d0,pi,h=>segs.some(sg=>segMatch(sg)(h)));}catch(e){console.warn(e);}}
    srcBytes=await d0.save({useObjectStreams:false});
    const left=await segsStillPresent(srcBytes,byPage);tedits.forEach(it=>it.cover=left.has(it.seg));
    rep.push(`${tedits.length} line(s) edited`+(left.size?` · ${left.size} line(s) couldn't be removed from the file, so they're covered over instead`:''));
  }
  const doc=await loadPdfLib(srcBytes);ext3SetLayers(doc,rep);
  // form values
  if(ED.fields.length){
    const form=doc.getForm();const all=form.getFields();
    document.querySelectorAll('#edform [data-f]').forEach(el=>{
      const f0=ED.fields[+el.dataset.f];const f=all.find(x=>x.getName()===f0.getName());if(!f)return;
      try{
        if(f instanceof PDFLib.PDFCheckBox)el.checked?f.check():f.uncheck();
        else if(f instanceof PDFLib.PDFTextField)f.setText(el.value||undefined);
        else if(el.value&&(f instanceof PDFLib.PDFDropdown||f instanceof PDFLib.PDFOptionList||f instanceof PDFLib.PDFRadioGroup))f.select(el.value);
      }catch(e){rep.push(`couldn't set “${f.getName()}”`);}
    });
    rep.push('form filled');
  }
  if($('#ed_wm').checked){const n=removeLayerWatermarks(doc);rep.push(n?`removed ${n} layer watermark(s)`:'no layer watermarks found (use Erase for flattened ones)');}
  // pages that need flattening: redactions, "remove underneath" erases, and anything on rotated pages
  const raster=flatAll?new Set(ED.pages.map(m=>m.i)):new Set(ED.items.filter(it=>it.type==='redact'||((it.type==='erase'||it.type==='brush')&&it.flatten)||ED.pages[it.page].rot!==0).map(it=>it.page));
  if(ED.fields.length&&(raster.size||($('#ed_fflat')&&$('#ed_fflat').checked))){doc.getForm().flatten();rep.push('form flattened');}
  // vector items on the other pages
  const fonts={};
  for(const it of ED.items){
    if(raster.has(it.page))continue;
    const meta=ED.pages[it.page],page=doc.getPage(it.page),R=itemRectPdf(meta,it);
    if(it.type==='erase')page.drawRectangle({...R,color:hexRgb(it.color)});
    else if(it.type==='brush'){const [ox,oy]=meta.vp1.convertToPdfPoint(it.x,it.y);
      page.drawSvgPath(it.pts.map(([a,b],k)=>`${k?'L':'M'}${a.toFixed(2)} ${b.toFixed(2)}`).join(' '),{x:ox,y:oy,borderColor:hexRgb(it.color),borderWidth:it.bw,borderLineCap:PDFLib.LineCapStyle.Round});}
    else if(it.type==='tedit'){const sg=it.seg;
      if(it.cover)page.drawRectangle({x:sg.x0-1,y:sg.y-sg.size*0.25,width:it.w+2,height:sg.size*1.15,color:hexRgb(it.bg)});
      if(it.text.trim()){const k=stdFontKey(sg.font);const font=fonts[k]||(fonts[k]=await doc.embedFont(StandardFonts[k]));
        const safe=[...it.text].map(ch=>{try{font.encodeText(ch);return ch;}catch(e){return '?';}}).join('');
        page.drawText(safe,{x:sg.x0,y:sg.y,size:it.size,font,color:hexRgb(it.color)});}}
    else if(it.type==='image'){const img=it.mime==='image/png'?await doc.embedPng(it.bytes):await doc.embedJpg(it.bytes);imgDrawPdf(page,img,R,it);}
    else if(it.type==='shape'){const [ox,oy]=meta.vp1.convertToPdfPoint(0,0),P=shapePaths(it,1,it.x,it.y);
      const o={x:ox,y:oy,opacity:it.op,borderOpacity:it.op,borderLineCap:PDFLib.LineCapStyle.Round};if(it.hl)o.blendMode=PDFLib.BlendMode.Multiply;
      if(it.fill)o.color=hexRgb(it.fill);if(it.stroke&&it.lw){o.borderColor=hexRgb(it.stroke);o.borderWidth=it.lw;}
      page.drawSvgPath(P.d,o);if(P.head)page.drawSvgPath(P.head,{x:ox,y:oy,color:hexRgb(it.stroke),opacity:it.op});}
    else if(it.type==='text'){
      textBoxPdf(page,R,it);
      let font,ok=true;
      if(String(it.font).startsWith('sys:')){font=await embedSysFont(doc,fonts,it.font,it.bold,it.italic,rep);if(!font||!fontCanDraw(font,it.text)){ok=false;if(font)rep.push(`${it.font.slice(4)}: some characters aren't in the font, so that text is saved as a picture`);}}
      else{const fk=textFontKey(it);font=fonts[fk]||(fonts[fk]=await doc.embedFont(StandardFonts[fk]));try{it.text.split('\n').forEach(l=>font.encodeText(l));}catch(e){ok=false;}}
      if(ok)it.text.split('\n').forEach((ln,k)=>page.drawText(ln,{x:R.x+2,y:R.y+R.height-it.size*0.95-it.size*1.2*k,size:it.size,font,color:hexRgb(it.color)}));
      else page.drawImage(await doc.embedPng(await textItemPng(it)),R);
    }
    else if(EXT[it.type]&&EXT[it.type].pdf)await EXT[it.type].pdf({doc,page,meta,it,R,fonts,rep});
  }
  let bytes=await doc.save({useObjectStreams:false});
  if(raster.size){
    const pj=await pdfjsOpen(bytes);const d2=await loadPdfLib(bytes);
    for(const i of [...raster].sort((a,b)=>a-b)){
      const page=await pj.getPage(i+1);const vp1=page.getViewport({scale:1,rotation:page.rotate});
      const {canvas,scale}=await renderPdfPage(page,200/72);const x=canvas.getContext('2d');
      for(const it of ED.items.filter(it=>it.page===i))await drawItemOnCanvas(x,it,scale);
      const img=await d2.embedJpg(await canvasBytes(canvas,'image/jpeg',0.92));
      const np=d2.insertPage(i,[vp1.width,vp1.height]);np.drawImage(img,{x:0,y:0,width:vp1.width,height:vp1.height});d2.removePage(i+1);
    }
    rep.push(flatAll?`all ${raster.size} page(s) saved as images`:`${raster.size} page(s) saved as images so redacted or whited-out content is really gone`);
    bytes=await savePdf(d2);
  }else bytes=await savePdf(await loadPdfLib(bytes));
  ext3Report(raster,rep);
  return {bytes,rep,raster};
}
/* ---- save dialog: prepare + integrity check, then save ---- */
const SV={prepared:null};
function openSaveDialog(){
  if(!ED.file)return;const d=$('#savedlg');
  if(!d.open){$('#sv_name').value=$('#sv_name').dataset.for===ED.file.name&&$('#sv_name').value?$('#sv_name').value:baseName(ED.file.name)+'_edited';$('#sv_name').dataset.for=ED.file.name;}
  SV.prepared=null;$('#sv_checks').innerHTML='';$('#sv_go').textContent='Check and prepare';$('#sv_where').textContent='';
  if(!d.open)d.showModal();
}
$('#ed_save').onclick=openSaveDialog;
$('#sv_cancel').onclick=()=>$('#savedlg').close();
$('#sv_name').oninput=()=>{SV.prepared=null;$('#sv_go').textContent='Check and prepare';};
document.querySelectorAll('input[name=sv_kind]').forEach(r=>r.onchange=$('#sv_name').oninput);
$('#sv_go').onclick=ev=>busy(ev.target,async()=>{
  const name=($('#sv_name').value.trim()||'document').replace(/\.pdf$/i,'')+'.pdf';
  if(!SV.prepared){
    const flat=document.querySelector('input[name=sv_kind]:checked').value==='flat';
    const r=await buildEditedPdf(flat);const checks=await integrityCheck(r.bytes,r);
    SV.prepared={...r,checks,name};renderChecks(checks,r.rep);
    const bad=checks.some(c=>c.level==='bad');
    setTimeout(()=>{$('#sv_go').textContent=bad?'Save anyway':'Save';},0);return;
  }
  const where=await saveFile(new Blob([SV.prepared.bytes],{type:'application/pdf'}),name);
  if(where===null){toast('Save cancelled');return;}
  vhOnSave(name,SV.prepared.bytes);setDirty(false);$('#savedlg').close();toast('Saved: '+where+' · '+(SV.prepared.rep.join(' · ')||`${ED.items.length} change(s)`));SV.prepared=null;
});
function renderChecks(checks,rep){
  const L={bad:'Problem',warn:'Warning',ok:'OK',info:'Note'};
  $('#sv_checks').innerHTML='<b>Document check</b>'+checks.map(c=>`<div class="ck ${c.level}"><b>${L[c.level]}</b><span>${esc(c.msg)}</span></div>`).join('')+(rep.length?`<div class="ck info"><b>Changes</b><span>${esc(rep.join(' · '))}</span></div>`:'');
}

async function editLineAt(m,x,y,cx,cy){
  if(m.rot){toast("Text editing works on pages that aren't rotated",true);return;}
  await ensureSegs(m);
  if(!m.segs.length){toast("This page has no real text to edit. If it's a scan, it's a picture of text.",true);return;}
  const pad=3,sg=m.segs.find(q=>x>=q.r.x-pad&&x<=q.r.x+q.r.w+pad&&y>=q.r.y-pad&&y<=q.r.y+q.r.h+pad);
  if(!sg){toast('Click directly on a line of text');return;}
  const ex=ED.items.find(it=>it.type==='tedit'&&it.seg===sg);if(ex){ex.el.querySelector('.tx').focus();return;}
  const col=segColours(m.canvas,m.scale*m.dpr,m.vp1,sg);
  const it=addItem({page:m.i,type:'tedit',seg:sg,x:sg.r.x,y:sg.r.y,w:sg.r.w,w0:sg.r.w,h:sg.r.h,text:sg.text,size:sg.size,color:col.fg,bg:col.bg});
  const t=it.el.querySelector('.tx');t.focus();
  try{const r=document.caretRangeFromPoint?document.caretRangeFromPoint(cx,cy):null;if(r&&t.contains(r.startContainer)){const sl=getSelection();sl.removeAllRanges();sl.addRange(r);}}catch(e){}
}

async function ensureSegs(m){
  if(m.segs)return m.segs;m.segs=await pageTextLines(m.page);
  for(const sg of m.segs){const [ax,ay]=m.vp1.convertToViewportPoint(sg.x0,sg.y+sg.size*0.9),[bx,by]=m.vp1.convertToViewportPoint(sg.x1,sg.y-sg.size*0.25);
    sg.r={x:Math.min(ax,bx),y:Math.min(ay,by),w:Math.abs(bx-ax),h:Math.abs(by-ay)};const [,base]=m.vp1.convertToViewportPoint(sg.x0,sg.y);sg.vb=base;}
  return m.segs;
}
const segAt=(m,x,y,pad=3)=>(m.segs||[]).find(q=>x>=q.r.x-pad&&x<=q.r.x+q.r.w+pad&&y>=q.r.y-pad&&y<=q.r.y+q.r.h+pad);
/* ---- shapes ---- */
function shapePaths(it,s,ox,oy){
  const f=n=>(+n).toFixed(2),w=it.w*s,h=it.h*s,X=v=>f(ox+v),Y=v=>f(oy+v);
  if(it.kind==='pen')return {d:it.pts.map(([a,b],k)=>`${k?'L':'M'}${X(a*s)} ${Y(b*s)}`).join(' ')};
  if(it.kind==='rect')return {d:`M${X(0)} ${Y(0)}H${X(w)}V${Y(h)}H${X(0)}Z`};
  if(it.kind==='rrect'){const r=Math.min(w,h)*0.18,R=f(r);return {d:`M${X(r)} ${Y(0)}H${X(w-r)}A${R} ${R} 0 0 1 ${X(w)} ${Y(r)}V${Y(h-r)}A${R} ${R} 0 0 1 ${X(w-r)} ${Y(h)}H${X(r)}A${R} ${R} 0 0 1 ${X(0)} ${Y(h-r)}V${Y(r)}A${R} ${R} 0 0 1 ${X(r)} ${Y(0)}Z`};}
  if(it.kind==='ellipse'){const rx=f(w/2),ry=f(h/2);return {d:`M${X(0)} ${Y(h/2)}A${rx} ${ry} 0 1 0 ${X(w)} ${Y(h/2)}A${rx} ${ry} 0 1 0 ${X(0)} ${Y(h/2)}Z`};}
  const x1=it.fx?w:0,y1=it.fy?h:0,x2=it.fx?0:w,y2=it.fy?0:h;
  if(it.kind==='arrow'){const L=Math.hypot(x2-x1,y2-y1)||1,ux=(x2-x1)/L,uy=(y2-y1)/L,hs=Math.max(7,it.lw*4)*s,bx=x2-ux*hs,by=y2-uy*hs,px=-uy*hs*0.45,py=ux*hs*0.45;
    return {d:`M${X(x1)} ${Y(y1)}L${X(bx)} ${Y(by)}`,head:`M${X(x2)} ${Y(y2)}L${X(bx+px)} ${Y(by+py)}L${X(bx-px)} ${Y(by-py)}Z`};}
  return {d:`M${X(x1)} ${Y(y1)}L${X(x2)} ${Y(y2)}`};
}
function drawShapeDrag(m,ev,x,y,r){
  m.ov.setPointerCapture(ev.pointerId);const kind=ED.tool;const lw=+$('#ed_slw').value,op=+$('#ed_sop').value/100,stroke=$('#ed_scol').value;
  const fill=(kind==='rect'||kind==='rrect'||kind==='ellipse')&&$('#ed_sfillon').checked?$('#ed_sfill').value:null;
  const g={type:'shape',kind,stroke,fill,lw,op,x,y,w:0,h:0,fx:false,fy:false,pts:kind==='pen'?[[0,0]]:null,page:m.i};
  const ghost=document.createElement('div');ghost.className='it shape';ghost.style.pointerEvents='none';m.ov.appendChild(ghost);
  ghost.innerHTML='<svg xmlns="http://www.w3.org/2000/svg"><path class="sp"/><path class="hd"/></svg>';
  const paint=()=>{const save=g.el;g.el=ghost;drawItem(g);g.el=save;};
  const raw=[[x,y]];
  const move=e=>{let x2=(e.clientX-r.left)/m.scale,y2=(e.clientY-r.top)/m.scale;
    if(kind==='pen'){raw.push([x2,y2]);const xs=raw.map(p=>p[0]),ys=raw.map(p=>p[1]);g.x=Math.min(...xs);g.y=Math.min(...ys);g.w=Math.max(...xs)-g.x;g.h=Math.max(...ys)-g.y;g.pts=raw.map(([a,b])=>[a-g.x,b-g.y]);paint();return;}
    let dx=x2-x,dy=y2-y;
    if(e.shiftKey){if(kind==='line'||kind==='arrow'){const a=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*(Math.PI/4),L=Math.hypot(dx,dy);dx=Math.cos(a)*L;dy=Math.sin(a)*L;}else{const d=Math.max(Math.abs(dx),Math.abs(dy));dx=Math.sign(dx||1)*d;dy=Math.sign(dy||1)*d;}}
    g.x=Math.min(x,x+dx);g.y=Math.min(y,y+dy);g.w=Math.abs(dx);g.h=Math.abs(dy);g.fx=dx<0;g.fy=dy<0;paint();};
  const up=()=>{m.ov.removeEventListener('pointermove',move);m.ov.removeEventListener('pointerup',up);ghost.remove();
    if(Math.max(g.w,g.h)<3)return;const it={...g};delete it.el;addItem(it);if(kind!=='pen')setTool('select'),selectItem(it);};
  m.ov.addEventListener('pointermove',move);m.ov.addEventListener('pointerup',up);
}
async function markupAt(m,ev,x,y,r){
  await ensureSegs(m);const sg=segAt(m,x,y);const kind=ED.tool;
  if(kind==='highlight'){
    m.ov.setPointerCapture(ev.pointerId);let moved=false,x2=x,y2=y;
    const ghost=document.createElement('div');ghost.className='it ghost';ghost.style.background='rgba(255,225,77,.45)';m.ov.appendChild(ghost);
    const move=e=>{x2=(e.clientX-r.left)/m.scale;y2=(e.clientY-r.top)/m.scale;if(Math.abs(x2-x)+Math.abs(y2-y)>4)moved=true;
      Object.assign(ghost.style,{left:Math.min(x,x2)*m.scale+'px',top:Math.min(y,y2)*m.scale+'px',width:Math.abs(x2-x)*m.scale+'px',height:Math.abs(y2-y)*m.scale+'px'});};
    const up=()=>{m.ov.removeEventListener('pointermove',move);m.ov.removeEventListener('pointerup',up);ghost.remove();
      let box=null;if(moved)box={x:Math.min(x,x2),y:Math.min(y,y2),w:Math.abs(x2-x),h:Math.abs(y2-y)};else if(sg)box={x:sg.r.x-1,y:sg.r.y,w:sg.r.w+2,h:sg.r.h};
      if(!box){toast('Click a line of text, or drag across an area');return;}
      addItem({page:m.i,type:'shape',kind:'rect',hl:true,stroke:null,fill:$('#ed_hcol').value,lw:0,op:0.45,...box});};
    m.ov.addEventListener('pointermove',move);m.ov.addEventListener('pointerup',up);return;
  }
  if(!sg){toast('Click directly on a line of text');return;}
  const lw=Math.max(0.6,sg.size*0.07),yy=kind==='underline'?sg.vb+sg.size*0.12:sg.vb-sg.size*0.3;
  addItem({page:m.i,type:'shape',kind:'line',mk:true,stroke:$('#ed_ucol').value,fill:null,lw,op:1,x:sg.r.x,y:yy,w:sg.r.w,h:0,fx:false,fy:false});
}
/* ---- hand and eraser ---- */
function startPan(ev){ev.preventDefault();const box=$('#edpages'),sx=ev.clientX,sy=ev.clientY,l=box.scrollLeft,t=box.scrollTop;box.classList.add('panning');
  const move=e=>{box.scrollLeft=l-(e.clientX-sx);box.scrollTop=t-(e.clientY-sy);};
  const up=()=>{box.classList.remove('panning');window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);updatePageInfo();};
  window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);}
function startEraser(ev){ev.preventDefault();
  const hit=e=>{for(const el of document.elementsFromPoint(e.clientX,e.clientY)){const d=el.closest&&el.closest('.it');if(d){const it=ED.items.find(i=>i.el===d);if(it)removeItem(it);}}};
  hit(ev);const up=()=>{window.removeEventListener('pointermove',hit);window.removeEventListener('pointerup',up);};
  window.addEventListener('pointermove',hit);window.addEventListener('pointerup',up);}
/* ---- integrity check ---- */
async function integrityCheck(bytes,build){
  const out=[];const pj=await pdfjsOpen(bytes);const doc=await loadPdfLib(bytes);const {PDFName,PDFDict,PDFArray}=PDFLib;
  // 1. redactions / white-out really applied: no text left under them
  const covers=ED.items.filter(it=>it.type==='redact'||((it.type==='erase'||it.type==='brush')&&it.flatten));
  let leaks=0;
  for(const it of covers){const m=ED.pages[it.page];const page=await pj.getPage(it.page+1);const tc=await page.getTextContent();const R=itemRectPdf(m,it);
    for(const t of tc.items){if(!t.str||!t.str.trim())continue;const x=t.transform[4],y=t.transform[5];if(x>=R.x-1&&x<=R.x+R.width&&y>=R.y-1&&y<=R.y+R.height){leaks++;break;}}}
  if(covers.length)out.push(leaks?{level:'bad',msg:`${leaks} redaction or white-out area(s) still have text underneath.`}:{level:'ok',msg:`${covers.length} redaction/white-out area(s): nothing left underneath.`});
  // 2. guides
  out.push({level:'ok',msg:'Editing guides: none in the file (outlines and selection boxes are screen-only).'});
  // 3. fonts
  const std=/^(Helvetica|Times|Courier|Symbol|ZapfDingbats)/;const missing=new Set(),stdUsed=new Set();
  for(const [,obj] of doc.context.enumerateIndirectObjects()){
    if(!(obj instanceof PDFDict))continue;const ty=obj.get(PDFName.of('Type'));if(!ty||String(ty)!=='/Font')continue;
    const st=String(obj.get(PDFName.of('Subtype'))||'');if(st==='/Type3'||st==='/Type0')continue;
    const base=String(obj.get(PDFName.of('BaseFont'))||'').replace(/^\//,'').replace(/^[A-Z]{6}\+/,'');
    const fd=obj.lookup(PDFName.of('FontDescriptor'));const emb=fd instanceof PDFDict&&['FontFile','FontFile2','FontFile3'].some(k=>fd.get(PDFName.of(k)));
    if(!emb){if(std.test(base))stdUsed.add(base);else missing.add(base);}
  }
  if(missing.size)out.push({level:'warn',msg:`Fonts not embedded (other computers may show a substitute): ${[...missing].join(', ')}`});
  if(stdUsed.size)out.push({level:'info',msg:`Standard PDF fonts used without embedding: ${[...stdUsed].join(', ')}. Every PDF viewer supplies these.`});
  if(!missing.size&&!stdUsed.size)out.push({level:'ok',msg:'All fonts are embedded.'});
  // 4. pages: blank, text past edge
  const blank=[],over=[];
  for(let i=1;i<=pj.numPages;i++){const page=await pj.getPage(i);const [x0,y0,x1,y1]=page.view;
    const tc=await page.getTextContent();if(tc.items.some(t=>t.str&&t.str.trim()&&(t.transform[4]<x0-1||t.transform[4]+(t.width||0)>x1+1||t.transform[5]<y0-1||t.transform[5]>y1+1)))over.push(i);
    if(!tc.items.some(t=>t.str&&t.str.trim())){const {canvas}=await renderPdfPage(page,0.25);const d=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;let ink=0;for(let k=0;k<d.length;k+=4)if(d[k]<235||d[k+1]<235||d[k+2]<235)ink++;if(ink<4)blank.push(i);}}
  out.push(blank.length?{level:'warn',msg:`Blank page(s): ${blank.join(', ')}`}:{level:'ok',msg:'No blank pages.'});
  if(over.length)out.push({level:'warn',msg:`Text runs past the page edge on page(s): ${over.join(', ')}`});
  // 4b. page numbers in sequence, and content too close to the paper edge
  {const pnum=new Map(),near=new Set();const EDGE=18;
   for(let i=1;i<=pj.numPages;i++){const page=await pj.getPage(i);const [x0,y0,x1,y1]=page.view,H=y1-y0;const tc=await page.getTextContent();
     for(const t of tc.items){if(!t.str||!t.str.trim())continue;const tx=t.transform[4],ty=t.transform[5],tw=t.width||0,th=t.height||0;
       if(tx<x0+EDGE||tx+tw>x1-EDGE||ty<y0+EDGE||ty+th>y1-EDGE)near.add(i);
       if(!page.rotate&&(ty<y0+H*0.1||ty>y1-H*0.1)){const m=t.str.trim().match(/^(?:page\s*)?(\d{1,4})(?:\s*(?:of|\/)\s*\d{1,4})?$/i);if(m&&!pnum.has(i))pnum.set(i,+m[1]);}}}
   ED.items.forEach(it=>{const m=ED.pages[it.page];if(m&&it.type!=='erase'&&it.type!=='redact'&&(it.x<EDGE||it.y<EDGE||it.x+it.w>m.vp1.width-EDGE||it.y+it.h>m.vp1.height-EDGE)&&!(it.x<-1||it.y<-1))near.add(it.page+1);});
   if(pj.numPages>=3&&pnum.size>=Math.ceil(pj.numPages*0.5)){
     const first=[...pnum.keys()][0],base=pnum.get(first)-first,bad=[];
     for(let i=1;i<=pj.numPages;i++)if(pnum.get(i)!==base+i)bad.push(i);
     out.push(bad.length?{level:'warn',msg:`Page numbers are missing or out of sequence on page(s): ${bad.join(', ')}`}:{level:'ok',msg:`Page numbers run in sequence on all ${pj.numPages} pages.`});}
   if(near.size)out.push({level:'info',msg:`Content sits within 0.25 in (6 mm) of the paper edge on page(s) ${[...near].slice(0,12).join(', ')}${near.size>12?'…':''}. Many printers can't print that close.`});
  }
  // 5. items placed outside the page
  const outside=ED.items.filter(it=>{const m=ED.pages[it.page];return it.x<-1||it.y<-1||it.x+it.w>m.vp1.width+1||it.y+it.h>m.vp1.height+1;});
  if(outside.length)out.push({level:'warn',msg:`${outside.length} added item(s) sit partly off the page and will be cut off.`});
  // 6. annotations and links
  let annots=0,links=0,badLinks=0;const n=doc.getPageCount();
  doc.getPages().forEach(p=>{const a=p.node.Annots();if(!a)return;for(let i=0;i<a.size();i++){const d=a.lookup(i);if(!(d instanceof PDFDict))continue;const st=String(d.get(PDFName.of('Subtype'))||'');
    if(st==='/Link'){links++;const act=d.lookup(PDFName.of('A'));const dest=d.lookup(PDFName.of('Dest'))||(act instanceof PDFDict?act.lookup(PDFName.of('D')):null);
      const uri=act instanceof PDFDict?act.lookup(PDFName.of('URI')):null;
      if(uri){const u=String(uri.decodeText?uri.decodeText():uri).replace(/^\(|\)$/g,'');if(!/^(https?:|mailto:|tel:)/i.test(u))badLinks++;}
      else if(dest instanceof PDFArray){const pr=dest.get(0);if(!doc.getPages().some(pg=>pg.ref===pr))badLinks++;}}
    else if(st!=='/Widget'&&st!=='/Popup')annots++;}});
  if(annots)out.push({level:'info',msg:`${annots} comment/annotation(s) remain in the file.`});
  if(links)out.push(badLinks?{level:'warn',msg:`${badLinks} of ${links} link(s) look broken (bad address or missing page). Web addresses can't be tested offline.`}:{level:'ok',msg:`${links} link(s): targets valid. Web addresses can't be tested offline.`});
  // 7. unsaved form edits are included
  if(ED.fields.length)out.push({level:'ok',msg:'Form entries are included.'});
  return out;
}
$('#ed_sysfonts').onclick=ev=>busy(ev.target,async()=>{const n=await loadSystemFonts();toast(n+' font families available');});
