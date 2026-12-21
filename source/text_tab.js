/* ================= TEXT TAB: review-then-apply humaniser ================= */
const CATS={
  hidden:{name:'Hidden characters & lookalike letters',on:true},
  filler:{name:'Chatbot filler & padding',on:true},
  ai:{name:'AI-sounding words → plain English',on:true},
  intens:{name:'Intensifiers (truly, incredibly…)',on:false},
  uk:{name:'US → British spelling',on:true},
  dash:{name:'Em/en dashes',on:true},
  format:{name:'Markdown formatting',on:true},
  quotes:{name:'Curly quotes & ellipsis',on:false},
  flag:{name:'Worth rewriting yourself (no auto-change)',on:false,flagOnly:true}
};
const CHARNAME={'\u200B':'ZWSP','\u200C':'ZWNJ','\u200D':'ZWJ','\u200E':'LRM','\u200F':'RLM','\u2060':'WJ','\uFEFF':'BOM','\u00AD':'SHY','\u00A0':'NBSP','\u202F':'NNBSP','\u2009':'THIN SP','\u200A':'HAIR SP','\u3000':'IDEO SP','\u2002':'EN SP','\u2003':'EM SP','\u202A':'LRE','\u202B':'RLE','\u202C':'PDF','\u202D':'LRO','\u202E':'RLO','\u2066':'LRI','\u2067':'RLI','\u2068':'FSI','\u2069':'PDI','\uFE0F':'VS16','\uFE0E':'VS15'};
const cname=c=>CHARNAME[c]||('U+'+c.codePointAt(0).toString(16).toUpperCase().padStart(4,'0'));
const SS='(?<=^|[.!?]["\'\u2019\u201D)]?[ \\t]+)';          // sentence start (also start of line, with m flag)

// --- word swaps. Each: [regex source, replacement, tip]. Case is matched automatically.
const V=(froms,tos,tail='',tip='')=>froms.map((f,i)=>['\\b'+f+tail+'\\b',tos[i],tip]);
const AI_RULES=[
  ...V(['delve into','delves into','delved into','delving into'],['look into','looks into','looked into','looking into']),
  ...V(['delve deeper','delves deeper','delved deeper','delving deeper'],['dig deeper','digs deeper','dug deeper','digging deeper']),
  ...V(['dive deep into','dives deep into','dived deep into','diving deep into'],['look closely at','looks closely at','looked closely at','looking closely at']),
  ['\\b(?:a )?deep dive into\\b','a close look at'],
  ...V(['utilise','utilises','utilised','utilising','utilize','utilizes','utilized','utilizing','utilisation','utilization'],['use','uses','used','using','use','uses','used','using','use','use']),
  ...V(['leverages','leveraged','leveraging'],['uses','used','using']),
  ['\\bleverage(?=\\s+(?:the|our|your|their|its|this|these|those|existing|a|an|new|modern|data|technology|AI|tools?|it|them)\\b)','use'],
  ...V(['embark on','embarks on','embarked on','embarking on'],['start','starts','started','starting']),
  ...V(['embark upon','embarks upon','embarked upon','embarking upon'],['start','starts','started','starting']),
  ...V(['commence','commences','commenced','commencing'],['start','starts','started','starting']),
  ...V(['facilitate','facilitates','facilitated','facilitating'],['help','helps','helped','helping']),
  ...V(['enhance','enhances','enhanced','enhancing'],['improve','improves','improved','improving']),
  ...V(['streamline','streamlines','streamlined','streamlining'],['simplify','simplifies','simplified','simplifying']),
  ...V(['bolster','bolsters','bolstered','bolstering'],['strengthen','strengthens','strengthened','strengthening']),
  ...V(['garner','garners','garnered','garnering'],['gain','gains','gained','gaining']),
  ...V(['ascertain','ascertains','ascertained','ascertaining'],['find out','finds out','found out','finding out']),
  ...V(['showcases','showcased','showcasing'],['shows','showed','showing']),
  ['(?<!\\b(?:a|the)\\s)\\bshowcase(?=\\s+(?:the|our|your|their|its|this|these|how|what)\\b)','show'],
  ...V(['foster','fosters','fostered','fostering'],['encourage','encourages','encouraged','encouraging'],'(?=\\s+(?:a|an|the|greater|stronger|better|more|innovation|collaboration|growth|community|relationships?|trust|creativity|engagement|inclusion|connections?|learning|teamwork|understanding)\\b)'),
  ...V(['elevate','elevates','elevated','elevating'],['improve','improves','improved','improving'],'(?=\\s+(?:your|the|our|their|its|this|any|every)\\b)'),
  ...V(['underscore','underscores','underscored','underscoring'],['highlight','highlights','highlighted','highlighting'],'(?=\\s+(?:the|that|how|its|our|their|this|why|what)\\b)'),
  ['\\bharness(?:es|ed|ing)? the power of\\b',null],
  ...V(['harness','harnesses','harnessed','harnessing'],['use','uses','used','using'],'(?=\\s+(?:the|AI|technology|data|our|your|their|its)\\b)'),
  ...V(['navigate the complexities of','navigates the complexities of','navigating the complexities of','navigate the challenges of','navigating the challenges of'],['deal with','deals with','dealing with','deal with','dealing with']),
  ...V(['unlock the full potential of','unlock the potential of','unlocks the potential of','unlocking the potential of'],['make the most of','make the most of','makes the most of','making the most of']),
  ['\\bboasts\\b','has'],
  ['\\b(?:plays|play|played|playing) an? (?:crucial|vital|pivotal|key|significant|important|critical|instrumental) role in\\b',null],
  ['\\bserves as an?\\b',null],['\\bstands as an?\\b',null],
  ['\\ba testament to\\b','proof of'],['\\b(?:a )?rich tapestry of\\b','a mix of'],['\\ba tapestry of\\b','a mix of'],
  ['\\ba myriad of\\b','many'],['\\bmyriad\\b(?=\\s+\\w+s\\b)','many'],['\\ba plethora of\\b','plenty of'],
  ['\\bin order to\\b','to'],['\\bdue to the fact that\\b','because'],['\\bowing to the fact that\\b','because'],
  ['\\bat this point in time\\b','now'],['\\bat the present time\\b','now'],['\\bin the event that\\b','if'],
  ['\\bprior to\\b','before'],['\\bsubsequent to\\b','after'],['\\bin close proximity to\\b','near'],
  ['\\bwith regard to\\b','about'],['\\bwith regards to\\b','about'],['\\bin regard to\\b','about'],
  ['\\ba wide variety of\\b','many'],['\\ba wide range of\\b','a range of'],['\\ba diverse range of\\b','a range of'],
  ['\\bin the realm of\\b','in'],['\\bthe realm of\\b','the world of'],
  ['\\bever-evolving\\b','changing'],['\\bever-changing\\b','changing'],['\\bcutting-edge\\b','latest'],['\\bstate-of-the-art\\b','modern'],
  ['\\bgame-changer\\b','big change'],['\\bgame-changing\\b','major'],
  ['\\brobust\\b','strong'],['\\bseamlessly\\b','smoothly'],['\\bseamless\\b','smooth'],['\\bpivotal\\b','key'],
  ['\\bcrucially\\b','importantly'],['\\bcrucial\\b','important'],['\\bparamount\\b','essential'],['\\boptimal\\b','best'],
  ['\\bmeticulously\\b','carefully'],['\\bmeticulous\\b','careful'],['\\bintricate\\b','detailed'],['\\bbustling\\b','busy'],
  ['\\binvaluable\\b','very useful'],['\\bnestled in\\b','in'],['\\bnestled\\b(?=\\s+(?:among|between|beside|amid)\\b)','set'],
];
// special replacements that depend on the matched text
const AI_FN={
  'harness(?:es|ed|ing)? the power of':m=>({harness:'use',harnesses:'uses',harnessed:'used',harnessing:'using'})[m.split(' ')[0].toLowerCase()],
  'role in':m=>{const v=m.split(' ')[0].toLowerCase();return ({plays:'is key to',play:'are key to',played:'was key to',playing:'being key to'})[v]},
  'serves as':()=> 'is a','stands as':()=> 'is a'
};
const FILLER_RULES=[
  // sentence-initial padding: deleted, next word capitalised
  ...["It is important to note that","It's important to note that","It is worth noting that","It's worth noting that","It should be noted that","It is worth mentioning that","It's worth mentioning that","Needless to say,","In essence,","Essentially,","Basically,","Simply put,","That being said,","With that being said,","With that said,","With that in mind,","At the end of the day,","Ultimately,","Overall,","In conclusion,","In summary,","To summarise,","To summarize,","All in all,","In today's fast-paced world,","In today's digital age,","In today's digital world,","In today's world,","In the modern world,","In this day and age,","When all is said and done,","Rest assured,"]
    .map(p=>[SS+reEsc(p)+'\\s*','', 'Padding phrase. Removing it keeps the meaning.']),
  ...[["Additionally,","Also,"],["Furthermore,","Also,"],["Moreover,","Also,"],["Consequently,","So,"],["Nevertheless,","Even so,"],["Subsequently,","Later,"]]
    .map(([a,b])=>[SS+reEsc(a),b,'Stiff connector.']),
  // chatbot openers / sign-offs
  [SS+'(?:Certainly|Absolutely|Of course|Sure thing|Great question|Good question|What a great question)[!.,]\\s*','','Chatbot opener.'],
  ['^\\s*(?:Here(?:\'s|’s| is| are)) (?:a|an|the|your|my) (?:revised|rewritten|updated|improved|polished|refined|draft|summary|breakdown|version|overview|edited)\\b[^\\n]*:[ \\t]*(?:\\r?\\n|$)','','Chatbot lead-in line.'],
  ['^[^\\n]*\\bas an AI(?: language model)?\\b[^\\n]*(?:\\r?\\n|$)','','Chatbot disclaimer line.'],
  ['^[^\\n]*\\bI hope (?:this|that) helps\\b[^\\n]*(?:\\r?\\n|$)','','Chatbot sign-off line.'],
  ['^[^\\n]*\\b(?:let me know|feel free to (?:ask|reach out))\\b[^\\n]*\\b(?:anything else|any (?:other|further|more) questions|further (?:help|assistance)|if you(?:\'d| would) like (?:me|more|any))\\b[^\\n]*(?:\\r?\\n|$)','','Chatbot sign-off line. Check it isn\u2019t a line you wrote yourself.'],
  ['^[^\\n]*\\b(?:Would you like me to|Do you want me to|Shall I)\\b[^\\n]*\\?[ \\t]*(?:\\r?\\n|$)','','Chatbot follow-up offer.'],
];
const INTENS_RULES=['truly','incredibly','remarkably','undeniably','undoubtedly','exceptionally','profoundly','tremendously','extremely','genuinely','deeply'].map(w=>['\\b'+w+'\\s+(?=[a-z])','','Intensifier. Removing it softens emphasis slightly.']);
const FLAG_RULES=[
  ['\\bnot only\\b[^.?!\\n]{1,80}?\\bbut also\\b','“Not only… but also” is a classic AI construction. Try “X and Y”.'],
  ['\\bit(?:\'s|’s| is) not (?:just|only|merely|simply|about) [^.?!\\n,;]{1,60}[,;] (?:it(?:\'s|’s| is)|but)\\b','“It’s not X, it’s Y” contrast. Usually just say Y.'],
  ['\\bwhether you(?:\'re|’re| are) an? [^.?!\\n]{1,60}?,','“Whether you’re a… or a…” opener. Cut it or speak to one reader.'],
  ['\\bwhen it comes to\\b','Wordy. Often “for” or “with” works.'],['\\bin the world of\\b','Wordy. Often just “in”.'],
  ['\\blet(?:\'s|’s) dive in\\b','Chatbot transition.'],['\\blook no further\\b','Advert cliché.'],['\\bimagine a world\\b','Cliché opener.'],
  ['\\b(?:vibrant|comprehensive|landscape|journey|transformative|synergy|holistic|empower(?:s|ed|ing)?|unleash(?:es|ed|ing)?|resonates?|testament|realm|tapestry|navigate|navigating|leverage|showcase|elevate|foster|beacon|symphony|treasure trove|labyrinth|multifaceted|nuanced|interplay)\\b','Common AI word. Swap only if a plainer word keeps the meaning.'],
];
// --- US → British spelling
const OUR=['color','favor','honor','labor','behavior','neighbor','humor','flavor','harbor','rumor','vapor','endeavor','armor','parlor','splendor','tumor','odor','savior','valor','candor','clamor','fervor','rigor','ardor','vigor','demeanor','glamor'];
const OUR_RE='\\b('+OUR.join('|')+')(s|ed|ing|ful|fully|less|able|ably|ite|ites|hood|hoods|al|ally|er|ers|y)?\\b';
const UKMAP={center:'centre',centers:'centres',centered:'centred',centering:'centring',theater:'theatre',theaters:'theatres',liter:'litre',liters:'litres',fiber:'fibre',fibers:'fibres',kilometer:'kilometre',kilometers:'kilometres',centimeter:'centimetre',centimeters:'centimetres',millimeter:'millimetre',millimeters:'millimetres',somber:'sombre',caliber:'calibre',luster:'lustre',specter:'spectre',meager:'meagre',saber:'sabre',maneuver:'manoeuvre',maneuvers:'manoeuvres',maneuvered:'manoeuvred',maneuvering:'manoeuvring',
  defense:'defence',defenses:'defences',offense:'offence',offenses:'offences',pretense:'pretence',
  catalog:'catalogue',catalogs:'catalogues',cataloged:'catalogued',analog:'analogue',dialog:'dialogue',dialogs:'dialogues',
  traveled:'travelled',traveling:'travelling',traveler:'traveller',travelers:'travellers',canceled:'cancelled',canceling:'cancelling',labeled:'labelled',labeling:'labelling',modeled:'modelled',modeling:'modelling',fueled:'fuelled',fueling:'fuelling',leveled:'levelled',leveling:'levelling',signaled:'signalled',signaling:'signalling',totaled:'totalled',counselor:'counsellor',counselors:'counsellors',counseling:'counselling',jewelry:'jewellery',marvelous:'marvellous',
  enrollment:'enrolment',enroll:'enrol',enrolls:'enrols',fulfill:'fulfil',fulfills:'fulfils',fulfillment:'fulfilment',skillful:'skilful',willful:'wilful',installment:'instalment',installments:'instalments',
  gray:'grey',grays:'greys',mom:'mum',moms:'mums',aluminum:'aluminium',aging:'ageing',artifact:'artefact',artifacts:'artefacts',cozy:'cosy',skeptic:'sceptic',skeptical:'sceptical',skepticism:'scepticism',mold:'mould',molds:'moulds',moldy:'mouldy',plow:'plough',pajamas:'pyjamas',math:'maths',airplane:'aeroplane',airplanes:'aeroplanes',donut:'doughnut',donuts:'doughnuts',mustache:'moustache',esthetic:'aesthetic',pediatric:'paediatric',acknowledgment:'acknowledgement',acknowledgments:'acknowledgements',toward:'towards',afterward:'afterwards',program_:'',check_:''};
const UK_RE='\\b('+Object.keys(UKMAP).filter(k=>!k.endsWith('_')).join('|')+')\\b';
const IZE_SKIP=/size|seiz|prize|maize|baize|capsiz/i;

// --- build the list of suggested edits over the original text
function findEdits(text){
  const C=[];
  const push=(s,e,repl,cat,tip,extra={})=>C.push({s,e,orig:text.slice(s,e),repl,cat,tip,...extra});
  const each=(src,flags,fn)=>{const re=new RegExp(src,flags);let m;while((m=re.exec(text))){if(m[0]==='') {re.lastIndex++;continue;}fn(m);}};
  // hidden
  each(INVIS.source,'gu',m=>{
    const c=m[0],off=m.index;
    if((c==='\u200D'||c==='\uFE0F'||c==='\uFE0E')&&off>0){const lo=text.charCodeAt(off-1);const cp=(lo>=0xDC00&&lo<=0xDFFF&&off>1)?text.codePointAt(off-2):text.codePointAt(off-1);if(EMOJI.test(String.fromCodePoint(cp)))return;}
    push(off,off+c.length,'','hidden','Invisible character '+cname(c)+'. Removed.',{hidden:true});
  });
  each(ODDSP.source,'g',m=>push(m.index,m.index+1,' ','hidden','Unusual space '+cname(m[0])+' → normal space.',{hidden:true}));
  each('[\\p{L}\\p{M}]+','gu',m=>{
    const w=m[0];if(!/[A-Za-z]/.test(w))return;
    for(let i=0;i<w.length;i++)if(HG[w[i]])push(m.index+i,m.index+i+1,HG[w[i]],'hidden',`Lookalike letter (${/[\u0370-\u03FF]/.test(w[i])?'Greek':'Cyrillic'}) disguised as “${HG[w[i]]}”.`);
  });
  each('[\\uFF01-\\uFF5E]+','g',m=>push(m.index,m.index+m[0].length,[...m[0]].map(c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0)).join(''),'hidden','Full-width characters → normal.'));
  each('[\\u{1D400}-\\u{1D7FF}]+','gu',m=>push(m.index,m.index+m[0].length,m[0].normalize('NFKC'),'hidden','Maths-style letters (often used for fake bold) → normal.'));
  // filler (sentence-level)
  for(const [src,repl,tip] of FILLER_RULES)each(src,'gmi',m=>push(m.index,m.index+m[0].length,repl,'filler',tip,{capNext:repl===''&&!/\n$/.test(m[0])}));
  // AI words
  for(const [src,repl,tip] of AI_RULES)each(src,'gi',m=>{
    let r=repl;
    if(r===null){const k=Object.keys(AI_FN).find(k=>src.includes(k.split(' ')[0])&&new RegExp(k,'i').test(m[0]));r=k?AI_FN[k](m[0]):m[0];}
    push(m.index,m.index+m[0].length,r,'ai',tip||`Plainer word, same meaning.`);
  });
  for(const [src,repl,tip] of INTENS_RULES)each(src,'gi',m=>push(m.index,m.index+m[0].length,repl,'intens',tip));
  // British spelling
  each(OUR_RE,'gi',m=>push(m.index,m.index+m[0].length,m[1].replace(/or$/i,x=>x[0]==='O'?'OUR':'our')+(m[2]||''),'uk','British spelling.'));
  each(UK_RE,'gi',m=>push(m.index,m.index+m[0].length,UKMAP[m[0].toLowerCase()],'uk','British spelling.'));
  each('\\b([A-Za-z]{2,})iz(e|es|ed|ing|er|ers|ation|ations|ational)\\b','g',m=>{if(IZE_SKIP.test(m[0]))return;push(m.index,m.index+m[0].length,m[1]+'is'+m[2],'uk','British -ise spelling.');});
  each('\\b([A-Za-z]{2,})yz(e|es|ed|ing|er|ers)\\b','g',m=>push(m.index,m.index+m[0].length,m[1]+'ys'+m[2],'uk','British -yse spelling.'));
  // dashes
  each('(\\d)[ \\t]*[\\u2013\\u2014][ \\t]*(?=\\d)','g',m=>push(m.index+1,m.index+m[0].length,'-','dash','Number range → hyphen.'));
  each('[ \\t]*[\\u2014\\u2015][ \\t]*','g',m=>push(m.index,m.index+m[0].length,', ','dash','Em dash is a strong AI tell → comma.'));
  each('[ \\t]+\\u2013[ \\t]+','g',m=>push(m.index,m.index+m[0].length,', ','dash','Spaced en dash → comma.'));
  // markdown
  each('\\*\\*(?=\\S)([^*\\n]+?)\\*\\*','g',m=>{push(m.index,m.index+2,'','format','Markdown bold markers.');push(m.index+m[0].length-2,m.index+m[0].length,'','format','Markdown bold markers.');});
  each('^#{1,6}[ \\t]+','gm',m=>push(m.index,m.index+m[0].length,'','format','Markdown heading marker.'));
  each('^([ \\t]*)[*•▪●◦][ \\t]+','gm',m=>push(m.index+m[1].length,m.index+m[0].length,'- ','format','Bullet → plain dash.'));
  each('`([^`\\n]+)`','g',m=>{push(m.index,m.index+1,'','format','Code marks.');push(m.index+m[0].length-1,m.index+m[0].length,'','format','Code marks.');});
  each('^[ \\t]*(?:---|\\*\\*\\*|___)[ \\t]*$','gm',m=>push(m.index,m.index+m[0].length,'','format','Markdown divider line.'));
  // quotes
  each('[\\u2018\\u2019\\u201A\\u201B]','g',m=>push(m.index,m.index+1,"'",'quotes','Curly apostrophe/quote → straight.'));
  each('[\\u201C\\u201D\\u201E\\u201F]','g',m=>push(m.index,m.index+1,'"','quotes','Curly quote → straight.'));
  each('\\u2026','g',m=>push(m.index,m.index+1,'...','quotes','Ellipsis character → three dots.'));
  // flags
  for(const [src,tip] of FLAG_RULES)each(src,'gi',m=>push(m.index,m.index+m[0].length,null,'flag',tip));

  // keep non-overlapping, in priority order
  const PRI={filler:0,hidden:1,ai:2,intens:3,uk:4,format:5,dash:6,quotes:7,flag:8};
  C.sort((a,b)=>PRI[a.cat]-PRI[b.cat]||a.s-b.s||(b.e-b.s)-(a.e-a.s));
  const kept=[];
  for(const c of C){
    if(c.repl!==null&&c.repl===c.orig)continue;
    if(kept.some(k=>c.s<k.e&&k.s<c.e))continue;
    kept.push(c);
  }
  kept.sort((a,b)=>a.s-b.s);
  kept.forEach((k,i)=>{k.id=i;k.on=!CATS[k.cat].flagOnly&&catOn[k.cat];if(k.repl!==null&&!k.hidden)k.repl=matchCase(k.orig,k.repl);});
  return kept;
}
function matchCase(o,r){
  if(!r)return r;
  if(o.length>1&&o===o.toUpperCase()&&/[A-Z]/.test(o))return r.toUpperCase();
  if(/^[A-Z]/.test(o.trimStart()))return r[0].toUpperCase()+r.slice(1);
  return r;
}
function fixArticle(out,next){
  const m=out.match(/(^|[^\w])(a|an|A|An)([ \t]+)$/);if(!m||!next)return out;
  const w=next.trimStart();if(!/^[A-Za-z]/.test(w))return out;
  const vowel=/^(?:[aeiou](?!n[iu]|s[eu]|ni|ur|ro|ti)|hour|honest|honou?r|heir)/i.test(w)&&!/^(?:one|once|uni|use|usu|euro|eu)/i.test(w);
  const want=vowel?'an':'a';const art=m[2];const fixed=/^[A]/.test(art)?want[0].toUpperCase()+want.slice(1):want;
  return out.slice(0,out.length-m[2].length-m[3].length)+fixed+m[3];
}
function applyEdits(text,edits){
  let out='',pos=0,cap=false;
  const emit=s=>{
    if(cap&&s){const i=s.search(/\S/);if(i>=0){s=s.slice(0,i)+s[i].toUpperCase()+s.slice(i+1);cap=false;}}
    out+=s;
  };
  for(const e of edits){
    if(!e.on||e.repl===null)continue;
    emit(text.slice(pos,e.s));
    if(e.cat!=='hidden')out=fixArticle(out,e.repl||text.slice(e.e,e.e+20));
    emit(e.repl);
    if(e.capNext)cap=true;
    pos=e.e;
  }
  emit(text.slice(pos));
  return out.replace(/[ \t]+([,.;:!?])/g,'$1').replace(/,(\s*[,.;:!?])/g,'$1').replace(/(^|\n)[ \t]*,[ \t]*/g,'$1')
            .replace(/[ \t]{2,}/g,' ').replace(/[ \t]+$/gm,'').replace(/\n{3,}/g,'\n\n').replace(/^\s+|\s+$/g,'');
}

// --- UI
const catOn={};for(const k in CATS)catOn[k]=CATS[k].on;
let EDITS=[],TXT='';
function renderLegend(){
  const counts={};EDITS.forEach(e=>counts[e.cat]=(counts[e.cat]||0)+1);
  $('#legend').innerHTML=Object.entries(CATS).map(([k,c])=>`<label class="lg c-${k}"><input type="checkbox" data-cat="${k}" ${catOn[k]?'checked':''} ${c.flagOnly?'disabled':''}><span class="sw"></span>${esc(c.name)} <b>${counts[k]||0}</b></label>`).join('');
  $('#legend').querySelectorAll('input').forEach(i=>i.onchange=()=>{catOn[i.dataset.cat]=i.checked;EDITS.forEach(e=>{if(e.cat===i.dataset.cat)e.on=i.checked});refresh(false);});
}
function showOrig(e){
  if(e.hidden&&!e.orig.trim())return `<span class="pill">${esc([...e.orig].map(cname).join(' '))}</span>`;
  return esc(e.orig).replace(/\n/g,'↵\n');
}
function renderReview(){
  if(!TXT.trim()){$('#review').textContent='Paste some text above.';return;}
  let h='',pos=0;
  for(const e of EDITS){
    h+=esc(TXT.slice(pos,e.s));
    const tip=e.tip+(e.repl!==null?(e.repl===''?'\nSuggestion: remove.':'\nSuggestion: “'+e.repl+'”'):'');
    h+=`<span class="ed c-${e.cat}${e.on?' on':''}${e.repl===null?' fl':''}" data-i="${e.id}" title="${esc(tip)}"><span class="o">${showOrig(e)}</span>${e.repl?`<span class="r">${esc(e.repl)}</span>`:''}</span>`;
    pos=e.e;
  }
  h+=esc(TXT.slice(pos));
  $('#review').innerHTML=h;
}
function refresh(reanalyse=true){
  if(reanalyse){TXT=$('#tin').value;EDITS=findEdits(TXT);}
  const out=applyEdits(TXT,EDITS);$('#tout').value=out;
  renderLegend();renderReview();
  const on=EDITS.filter(e=>e.on).length,fl=EDITS.filter(e=>e.cat==='flag').length;
  $('#tstats').innerHTML=TXT.trim()?`<b>${EDITS.length-fl}</b> suggested changes, <b>${on}</b> accepted · <b>${fl}</b> flagged for you to rewrite`:'';
}
$('#review').addEventListener('click',ev=>{
  const sp=ev.target.closest('.ed');if(!sp)return;const e=EDITS[+sp.dataset.i];if(!e||e.repl===null)return;
  e.on=!e.on;sp.classList.toggle('on',e.on);$('#tout').value=applyEdits(TXT,EDITS);
  const on=EDITS.filter(e=>e.on).length,fl=EDITS.filter(e=>e.cat==='flag').length;
  $('#tstats').innerHTML=`<b>${EDITS.length-fl}</b> suggested changes, <b>${on}</b> accepted · <b>${fl}</b> flagged for you to rewrite`;
});
$('#tin').addEventListener('input',()=>{clearTimeout(window._tt);window._tt=setTimeout(refresh,300)});
$('#tall').onclick=()=>{EDITS.forEach(e=>{if(e.repl!==null)e.on=true});for(const k in CATS)if(!CATS[k].flagOnly)catOn[k]=true;refresh(false);};
$('#tnone').onclick=()=>{EDITS.forEach(e=>e.on=false);for(const k in CATS)catOn[k]=false;refresh(false);};
$('#tcopy').onclick=()=>{navigator.clipboard.writeText($('#tout').value);$('#tcopy').textContent='Copied';setTimeout(()=>$('#tcopy').textContent='Copy result',1200)};
$('#tdl').onclick=()=>download(new Blob([$('#tout').value],{type:'text/plain'}),'cleaned.txt');
$('#tclr').onclick=()=>{$('#tin').value='';refresh();};
refresh();

