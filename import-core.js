// Cliffhanger Story Import: pure logic (no DOM, no network) so it can be unit-tested. Exposed as window.IMP / module.exports.
// Everything here is deterministic. Nothing in this file calls AI; AI results are only ever VERIFIED against the source text here.
(function(root){
'use strict';
const LIM={file:25*1024*1024,chars:500000,chunk:9000,chunks:60};
const MIME={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',txt:'text/plain'};
const extOf=n=>((String(n).match(/\.([A-Za-z0-9]+)$/)||[])[1]||'').toLowerCase();
const fmtSize=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB';
const latin1=b=>{let s='';for(let i=0;i<b.length;i++)s+=String.fromCharCode(b[i]);return s};
// ---------- file validation ----------
function checkFile(f){const ext=extOf(f.name);
 if(ext==='doc')return{ok:false,error:'Legacy .doc files are not supported. Save the document as .docx (or PDF / TXT) and upload it again.'};
 if(!MIME[ext])return{ok:false,error:`".${ext||'?'}" files are not supported. Please upload a PDF, DOCX or TXT file.`};
 if(!f.size)return{ok:false,error:'This file is empty (0 bytes).'};
 if(f.size>LIM.file)return{ok:false,error:`This file is ${fmtSize(f.size)}. The limit is 25 MB.`};
 return{ok:true,ext}}
function sniff(b,ext){
 if(ext==='pdf')return latin1(b.subarray(0,1024)).includes('%PDF-')?{ok:true}:{ok:false,error:'This file is named .pdf but is not a PDF (the PDF header is missing). It may be corrupted or renamed.'};
 if(ext==='docx'){if(b[0]===0xD0&&b[1]===0xCF&&b[2]===0x11&&b[3]===0xE0)return{ok:false,error:'This Word file is password-protected (or is an old .doc). Remove the password / save as .docx and try again.'};
  return b[0]===0x50&&b[1]===0x4B?{ok:true}:{ok:false,error:'This file is named .docx but is not a valid Word document.'}}
 return{ok:true}}
function decodeText(b){let enc='utf-8',off=0;
 if(b[0]===0xEF&&b[1]===0xBB&&b[2]===0xBF)off=3;else if(b[0]===0xFF&&b[1]===0xFE){enc='utf-16le';off=2}else if(b[0]===0xFE&&b[1]===0xFF){enc='utf-16be';off=2}
 let t;try{t=new TextDecoder(enc,{fatal:true}).decode(b.subarray(off))}catch{t=new TextDecoder('windows-1252').decode(b.subarray(off));enc='windows-1252'}
 const n=Math.min(t.length,20000);let ctl=0;for(let i=0;i<n;i++){const c=t.charCodeAt(i);if(c<9||(c>13&&c<32)||c===0xFFFD)ctl++}
 if(n&&ctl/n>0.02)return{ok:false,error:'This file does not contain readable text (it looks like binary data).'};
 return{ok:true,text:t,encoding:enc}}
// ---------- DOCX (zip + xml) without dependencies ----------
async function inflateRaw(u8){const ds=new DecompressionStream('deflate-raw'),w=ds.writable.getWriter();w.write(u8);w.close();return new Uint8Array(await new Response(ds.readable).arrayBuffer())}
function zipEntries(u8){const dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);let e=-1;
 for(let i=u8.length-22;i>=Math.max(0,u8.length-65557);i--)if(dv.getUint32(i,true)===0x06054b50){e=i;break}
 if(e<0)throw new Error('NOT_ZIP');const n=dv.getUint16(e+10,true);let p=dv.getUint32(e+16,true);const out={};
 for(let k=0;k<n;k++){if(p+46>u8.length||dv.getUint32(p,true)!==0x02014b50)throw new Error('BAD_ZIP');
  const flags=dv.getUint16(p+8,true),method=dv.getUint16(p+10,true),csize=dv.getUint32(p+20,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),lo=dv.getUint32(p+42,true);
  out[new TextDecoder().decode(u8.subarray(p+46,p+46+nl))]={flags,method,csize,lo};p+=46+nl+xl+cl}
 return out}
async function zipRead(u8,en){const dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);if(en.csize===0xFFFFFFFF)throw new Error('ZIP64');
 if(dv.getUint32(en.lo,true)!==0x04034b50)throw new Error('BAD_ZIP');if(en.flags&1)throw new Error('ENCRYPTED');
 const s=en.lo+30+dv.getUint16(en.lo+26,true)+dv.getUint16(en.lo+28,true),d=u8.subarray(s,s+en.csize);
 if(en.method===0)return d;if(en.method===8)return inflateRaw(d);throw new Error('METHOD')}
const xmlDec=s=>s.replace(/&#x([0-9a-f]+);/gi,(_,h)=>String.fromCodePoint(parseInt(h,16))).replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(+d)).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');
async function docxToText(buf){const u8=buf instanceof Uint8Array?buf:new Uint8Array(buf);let ents;
 try{ents=zipEntries(u8)}catch{throw Object.assign(new Error('This file is not a valid .docx (it cannot be opened as a Word document).'),{code:'CORRUPT'})}
 const en=ents['word/document.xml'];if(!en)throw Object.assign(new Error('This .docx does not contain a Word document body.'),{code:'CORRUPT'});
 let xml;try{xml=new TextDecoder().decode(await zipRead(u8,en))}catch(e){throw Object.assign(new Error(e.message==='ENCRYPTED'?'This Word file is password-protected.':'This .docx could not be read (it may be corrupted).'),{code:e.message==='ENCRYPTED'?'PASSWORD':'CORRUPT'})}
 const paras=[];for(const m of xml.matchAll(/<w:p\b[^>]*\/>|<w:p[\s>][\s\S]*?<\/w:p>/g)){let t='';
  for(const r of m[0].matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\b[^>]*\/>|<w:cr\s*\/>/g))t+=r[0].startsWith('<w:t')&&r[0][4]!=='a'&&r[0][4]!=='\/'?xmlDec(r[1]):r[0].startsWith('<w:tab')?'\t':'\n';
  paras.push(t)}
 return{text:paras.join('\n'),paragraphs:paras.length}}
// ---------- PDF: rebuild lines from text positions (pdf.js drops blank lines and indentation) ----------
function pdfPageLines(items){const L=[];let cur=null;
 for(const it of items){if(typeof it.str!=='string'||!it.transform)continue;const x=it.transform[4],y=it.transform[5],w=it.width||0,h=it.height||Math.abs(it.transform[3])||10;
  if(cur&&Math.abs(y-cur.y)<=Math.max(2,h*.5)){cur.parts.push({x,str:it.str,w});cur.h=Math.max(cur.h,h)}else{cur={y,x,h,parts:[{x,str:it.str,w}]};L.push(cur)}}
 const med=a=>{a=a.filter(v=>v>0).sort((p,q)=>p-q);return a.length?a[a.length>>1]:0};
 const cw=med(items.map(i=>i.str&&i.str.trim()&&i.width?i.width/i.str.length:0));
 return{lines:L.map(l=>{l.parts.sort((a,b)=>a.x-b.x);let t='';for(const p of l.parts)t+=p.str;return{x:Math.min(...l.parts.map(p=>p.x)),y:l.y,h:l.h,text:t.replace(/\s+$/,'')}}).filter(l=>l.text.trim()),cw}}
function pdfPagesToText(pages,opts){opts=opts||{};const out=[];
 for(const pg of pages){const ls=pg.lines;if(!ls.length)continue;const dys=[];for(let i=1;i<ls.length;i++)dys.push(ls[i-1].y-ls[i].y);
  const pd=dys.filter(d=>d>0.5).sort((a,b)=>a-b),pitch=pd[Math.floor(pd.length*0.2)]||12,minX=Math.min(...ls.map(l=>l.x)),cw=pg.cw||5;
  ls.forEach((l,i)=>{if(i>0){const dy=ls[i-1].y-l.y;if(dy>pitch*1.35)out.push('');if(dy>pitch*2.6)out.push('')}
   const ind=opts.indent?' '.repeat(Math.max(0,Math.round((l.x-minX)/cw))):'';out.push(ind+l.text.replace(/^\s+/,''))})
  out.push('')}
 return out.join('\n').replace(/\n{3,}/g,'\n\n').replace(/^\n+|\n+$/g,'')}
function reflow(text){const HEAD=/^\s*(?:chapter|ch\.?|episode|ep\.?|season|part|prologue|epilogue|act)\b/i,SCENE=/^\s*(?:\d+\s+)?(?:INT|EXT|I\/E)[.\s\/]/;
 return text.split(/\n{2,}/).map(block=>{const ls=block.split('\n');let o='';
  ls.forEach((l,i)=>{const t=l.trim();if(i===0){o=t;return}const prev=ls[i-1].trim(),hd=s=>HEAD.test(s)&&/^\s*[A-Z]/.test(s)&&s.length<=70,brk=hd(t)||hd(prev)||SCENE.test(t)||SCENE.test(prev)||(prev.length<45&&!/[,;]$/.test(prev)&&/[.!?:"”']$/.test(prev));
   o+=(brk?'\n':(/-$/.test(prev)&&/^[a-z]/.test(t)?'':' '))+t});return o}).join('\n\n')}
function normalize(t){return String(t).replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').replace(/\u00a0/g,' ').replace(/[\ufb00-\ufb06]/g,m=>({'\ufb00':'ff','\ufb01':'fi','\ufb02':'fl','\ufb03':'ffi','\ufb04':'ffl','\ufb05':'st','\ufb06':'st'}[m])).replace(/[ \t]+\n/g,'\n').replace(/\n{4,}/g,'\n\n\n')}
// ---------- structure detection ----------
const WORDS={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20};
function toNum(s){s=String(s).toLowerCase().trim();if(/^\d+$/.test(s))return +s;if(WORDS[s])return WORDS[s];if(/^[ivxlcdm]+$/.test(s)){const v={i:1,v:5,x:10,l:50,c:100,d:500,m:1000};let n=0;for(let i=0;i<s.length;i++){const a=v[s[i]],b=v[s[i+1]]||0;n+=a<b?-a:a}return n}return null}
const NUM='(\\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)';
const RE={scene:/^\s*(?:(\d{1,3}[A-Z]?)\s+)?(INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|I\/E\.?|INT\.?|EXT\.?)(?=[\s.\-–—:])[\s.\-–—:]*(.*)$/,
 ep:new RegExp('^\\s*(?:(?:season|series)\\s*'+NUM+'\\s*[,:\\-–—|]*\\s*)?(?:episode|ep\\.?)\\s*'+NUM+'\\b[\\s:.\\-–—|]*(.*)$','i'),
 sxe:/^\s*S(\d{1,2})\s*[.\- ]?\s*E(\d{1,3})\b[\s:.\-–—|]*(.*)$/i,season:new RegExp('^\\s*(?:season|series)\\s*'+NUM+'\\b[\\s:.\\-–—|]*(.*)$','i'),
 ch:new RegExp('^\\s*(?:chapter|ch\\.?)\\s+'+NUM+'\\b[\\s:.\\-–—|]*(.*)$','i'),special:/^\s*(prologue|epilogue|interlude|preface|foreword)\b[\s:.\-–—|]*(.*)$/i};
const capFirst=t=>/^\s*[A-Z]/.test(t);
const isHeading=t=>t.length<=120&&t===t.toUpperCase()&&RE.scene.test(t)&&/[A-Z]/.test(t.replace(RE.scene,'$3'));
function linesOf(text){const o=[];let p=0;for(const l of text.split('\n')){o.push({t:l,s:p,e:p+l.length});p+=l.length+1}return o}
function gaps(nums){const a=[...new Set(nums)].filter(n=>n!=null).sort((x,y)=>x-y),m=[];for(let i=1;i<a.length;i++)for(let k=a[i-1]+1;k<a[i];k++)m.push(k);return m}
function detectStructure(text){const L=linesOf(text),scenes=[],eps=[],chs=[];let season=1;
 const nextTitle=i=>{for(let j=i+1;j<Math.min(L.length,i+3);j++){const t=L[j].t.trim();if(t)return t.length<=70&&!/[.!?]$/.test(t)&&!RE.ep.test(t)&&!RE.ch.test(t)&&!isHeading(t.toUpperCase()===t?t:'')?t:'';}return''};
 L.forEach((l,i)=>{const t=l.t.trim();if(!t||t.length>130)return;let m;
  if(isHeading(t)){scenes.push(l.s);return}
  if(!capFirst(t)&&!/^\s*S\d/i.test(t)){return}
  if((m=t.match(RE.season))&&!RE.ep.test(t)&&t.length<60){const n=toNum(m[1]);if(n)season=n;return}
  if((m=t.match(RE.sxe))){eps.push({season:+m[1],number:+m[2],title:(m[3]||'').trim()||nextTitle(i),start:l.s,line:i});return}
  if((m=t.match(RE.ep))){const s=m[1]?toNum(m[1]):season,n=toNum(m[2]);if(n!=null){eps.push({season:s||1,number:n,title:(m[3]||'').trim()||nextTitle(i),start:l.s,line:i})}return}
  if((m=t.match(RE.ch))){const n=toNum(m[1]);if(n!=null)chs.push({number:n,title:(m[2]||'').trim()||nextTitle(i),start:l.s,line:i});return}
  if((m=t.match(RE.special))&&t.length<60)chs.push({number:null,special:m[1].toLowerCase(),title:(m[2]||'').trim()||(m[1][0].toUpperCase()+m[1].slice(1).toLowerCase()),start:l.s,line:i})});
 const seal=(a,type)=>{a.forEach((x,i)=>{x.end=i+1<a.length?a[i+1].start:text.length;x.type=type;x.text=text.slice(x.start,x.end)});return a};
 const epDistinct=new Set(eps.map(e=>e.season+':'+e.number)).size,chNums=chs.filter(c=>c.number!=null).length+chs.filter(c=>c.number==null).length;
 let kind;if(scenes.length>=3&&epDistinct>=2)kind='series';else if(scenes.length>=3)kind='screenplay';else if(epDistinct>=2)kind='series';else if(chNums>=2)kind='novel';else kind=text.length>60000?'novel':'short_story';
 const useEps=kind==='series'?seal(eps,'episode'):[],useChs=kind==='novel'?seal(chs,'chapter'):[];
 const warnings=[];if(useEps.length){const g=gaps(useEps.filter(e=>e.season===useEps[0].season).map(e=>e.number));if(g.length)warnings.push(`Episode numbers skip ${g.slice(0,6).join(', ')} — the document may be incomplete.`)}
 if(useChs.length){const g=gaps(useChs.map(c=>c.number));if(g.length)warnings.push(`Chapter numbers skip ${g.slice(0,6).join(', ')} — the document may be incomplete.`)}
 return{kind,projectType:{screenplay:'Movie',series:'Web Series',novel:'Novel',short_story:'Short Story'}[kind],episodes:useEps,chapters:useChs,sceneStarts:scenes,warnings,length:text.length}}
// ---------- screenplay parsing (deterministic; the original text is never altered) ----------
const TRANS=/^(?:[A-Z0-9 .'’\-]*\bTO:|FADE (?:IN|OUT)[.:]?|FADE TO BLACK\.?|CUT TO BLACK\.?|THE END\.?|DISSOLVE TO:?|SMASH CUT:?|MATCH CUT:?)$/;
const TIME=/^(DAY|NIGHT|MORNING|AFTERNOON|EVENING|DUSK|DAWN|SUNSET|SUNRISE|NOON|MIDNIGHT|LATER|CONTINUOUS|MOMENTS LATER|SAME|SAME TIME|NIGHT\/DAY|DAY\/NIGHT)$/;
const TIMEMAP={MORNING:'DAY',AFTERNOON:'DAY',NOON:'DAY',EVENING:'DUSK',SUNSET:'DUSK',MIDNIGHT:'NIGHT',SUNRISE:'DAWN'};
function cleanCue(t){return t.replace(/\s*\([^)]*\)/g,'').replace(/[.:]+$/,'').trim()}
function isCue(t,next,indent){if(!t||t!==t.toUpperCase()||!/[A-Z]/.test(t)||t.length>42||isHeading(t)||TRANS.test(t))return false;
 const base=cleanCue(t);if(!base||base.split(/\s+/).length>4||/[.!?]$/.test(base.replace(/\b(?:MR|MRS|DR|MS|JR|SR|ST)\.?$/,'')))return false;return !!next&&next.trim().length>0&&/[A-Za-z]/.test(base)}
function screenLines(text){const L=linesOf(text);let after=false;
 L.forEach((l,i)=>{const t=l.t.trim();if(!t){l.k='blank';after=false;return}
  if(isHeading(t)){l.k='heading';after=false;return}
  if(TRANS.test(t)){l.k='transition';after=false;return}
  if(after){l.k=/^\(.*\)$/.test(t)?'paren':'dialogue';return}
  if(isCue(t,(L[i+1]||{}).t)){l.k='cue';after=true;return}
  l.k='action'});return L}
function parseHeading(h){const t=h.trim().replace(/^\d{1,3}[A-Z]?\s+/,''),m=t.match(/^(INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|I\/E\.?|INT\.?|EXT\.?)[\s.\-–—:]*(.*)$/i);if(!m)return{int_ext:'',location:t,time:''};
 const ie=/INT.*EXT|EXT.*INT|I\/E/i.test(m[1])?'INT/EXT':/^INT/i.test(m[1])?'INT':'EXT';let loc=m[2].trim(),time='';const tm=loc.match(/^(.*?)\s*[-–—]\s*([A-Z][A-Z .'\/&]*)$/);
 if(tm&&TIME.test(tm[2].trim())){loc=tm[1].trim();time=tm[2].trim()}return{int_ext:ie,location:loc.replace(/\s+\d{1,3}[A-Z]?$/,''),time,timeSelect:TIMEMAP[time]||(['DAY','NIGHT','DAWN','DUSK'].includes(time)?time:'')}}
const titleCase=s=>s===s.toUpperCase()?s.toLowerCase().replace(/(^|[\s'’\-])([a-z])/g,(_,a,b)=>a+b.toUpperCase()):s;
function parseScreenplay(text,from,to){const src=from!=null?text.slice(from,to):text,off=from||0,L=screenLines(src),scenes=[];let cur=null,speaker=null,n=0;
 L.forEach(l=>{const t=l.t.trim();
  if(l.k==='heading'){const hm=t.match(/^(\d{1,3}[A-Z]?)\s+/);n++;cur={number:hm?parseInt(hm[1],10)||n:n,heading:t.replace(/^\d{1,3}[A-Z]?\s+/,''),...parseHeading(t),characters:[],action:[],dialogue:[],transitions:[],start:l.s+off,end:l.e+off};scenes.push(cur);speaker=null;return}
  if(!cur)return;cur.end=l.e+off;
  if(l.k==='cue'){speaker=cleanCue(t);if(speaker&&!cur.characters.includes(speaker))cur.characters.push(speaker);cur.dialogue.push({who:speaker,par:'',line:''});return}
  if(l.k==='paren'&&speaker){const d=cur.dialogue[cur.dialogue.length-1];d.par=(d.par?d.par+' ':'')+t;return}
  if(l.k==='dialogue'&&speaker){const d=cur.dialogue[cur.dialogue.length-1];d.line=(d.line?d.line+' ':'')+t;return}
  if(l.k==='transition'){cur.transitions.push(t);speaker=null;return}
  if(l.k==='action'){cur.action.push(t);speaker=null}});
 return scenes.map(s=>({...s,characters:s.characters.map(titleCase),actionText:s.action.join('\n'),dialogueText:s.dialogue.map(d=>`${titleCase(d.who)}${d.par?' '+d.par:''}: ${d.line}`.trim()).join('\n'),raw:text.slice(s.start,s.end)}))}
// ---------- chunking (contiguous: the chunks cover the whole text exactly) ----------
function splitUnit(text,a,b,max){const out=[];let s=a;while(b-s>max){let cut=-1;const win=text.slice(s,s+max);
  for(const re of [/\n\s*\n(?=[^\n])/g,/\n(?=(?:\d+\s+)?(?:INT|EXT|I\/E)[.\s\/])/g,/[.!?]["”')\]]*\s+(?=[A-Z"“])/g,/\n/g,/\s/g]){let m,last=-1;re.lastIndex=0;while((m=re.exec(win))){if(m.index>max*.45)last=m.index+m[0].length;if(m.index>max)break}if(last>0){cut=last;break}}
  if(cut<=0)cut=max;out.push([s,s+cut]);s+=cut}
 out.push([s,b]);return out}
function splitChunks(text,st,max){max=max||LIM.chunk;const units=[];const secs=st.episodes.length?st.episodes:st.chapters;
 if(secs.length){if(secs[0].start>0&&text.slice(0,secs[0].start).trim().length>200)units.push({a:0,b:secs[0].start,label:'Front matter',u:-1});
  secs.forEach((x,i)=>units.push({a:i===0?Math.min(x.start,x.start):x.start,b:x.end,label:x.type==='episode'?`Season ${x.season} Episode ${x.number}${x.title?': '+x.title:''}`:`${x.number!=null?'Chapter '+x.number:x.title}${x.number!=null&&x.title?': '+x.title:''}`,u:i}));
  if(secs[0].start>0&&units[0].u!==-1)units[0].a=0}else units.push({a:0,b:text.length,label:st.kind==='screenplay'?'Screenplay':'Story',u:-1});
 const chunks=[];units.forEach(u=>{const parts=splitUnit(text,u.a,u.b,max);parts.forEach((p,i)=>chunks.push({label:parts.length>1?`${u.label} (part ${i+1}/${parts.length})`:u.label,unit:u.u,part:i+1,parts:parts.length,start:p[0],end:p[1],text:text.slice(p[0],p[1])}))});
 chunks.forEach((c,i)=>c.i=i);return chunks}
// ---------- verification of AI output against the source ----------
const normQ=s=>String(s).toLowerCase().replace(/[‘’‛′]/g,"'").replace(/[“”„″]/g,'"').replace(/[\u2010-\u2015]/g,'-').replace(/\s+/g,' ').trim();
function buildIndex(text){const map=[];let n='',prevSpace=true;for(let i=0;i<text.length;i++){let c=text[i];if(/\s/.test(c)){if(prevSpace)continue;let j=i;while(j<text.length&&/\s/.test(text[j]))j++;if(n.endsWith('-')&&text.slice(i,j).includes('\n')&&/[a-z]/.test(text[j]||'')){i=j-1;continue}c=' ';prevSpace=true}else prevSpace=false;
  c=c.toLowerCase();c=/[‘’‛′]/.test(c)?"'":/[“”„″]/.test(c)?'"':/[\u2010-\u2015]/.test(c)?'-':c;n+=c;map.push(i)}return{norm:n,map,text}}
function findQuote(ix,q){q=normQ(q||'').replace(/^["'.…]+|["'.…]+$/g,'');if(q.length<8)return null;const i=ix.norm.indexOf(q);if(i<0)return null;return{start:ix.map[i],end:ix.map[Math.min(i+q.length-1,ix.map.length-1)]+1}}
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function mentions(text,name){if(!name||name.trim().length<2)return{count:0,first:-1};const re=new RegExp('(?<![\\p{L}\\p{N}])'+esc(name.trim()).replace(/\s+/g,'\\s+')+'(?![\\p{L}\\p{N}])','giu');let c=0,first=-1,m;while((m=re.exec(text))){if(first<0)first=m.index;c++;if(c>=5000)break}return{count:c,first}}
// ---------- merging chunk results ----------
const S=(x,max)=>typeof x==='string'?x.trim().slice(0,max||600):'';
const A=x=>Array.isArray(x)?x:[];
const nkey=n=>S(n,80).toLowerCase().replace(/^(mr|mrs|ms|dr|miss|sir|lady|lord)\.?\s+/,'').replace(/[^\p{L}\p{N} ]/gu,'').replace(/\s+/g,' ').trim();
function joinUnique(a,b,max){a=S(a,max);b=S(b,max);if(!b)return a;if(!a)return b;if(a.toLowerCase().includes(b.toLowerCase()))return a;return(a+'; '+b).slice(0,max||600)}
function mergeResults(results,text,ix,labelOf){const chars=new Map(),locs=new Map(),events=[],sections=[],themes=new Set(),persp=new Set(),rejected=[];
 results.forEach((r,ci)=>{if(!r||!r.data)return;const d=r.data;sections.push({chunk:ci,summary:S(d.section_summary,900),ending:S(d.ending,400)});
  S(d.perspective,80)&&persp.add(S(d.perspective,80));A(d.themes).forEach(t=>S(t,60)&&themes.add(S(t,60)));
  A(d.characters).forEach(c=>{const name=S(c&&c.name,80);if(!name)return;const k=nkey(name);let e=chars.get(k);if(!e){e={name,aliases:new Set(),role:'',description:'',appearance:'',personality:'',background:'',goals:'',motivation:'',strengths:'',weaknesses:'',secrets:'',arc_note:'',first_chunk:ci,relationships:[],evidence:[]};chars.set(k,e)}
   A(c.aliases).forEach(a=>S(a,60)&&e.aliases.add(S(a,60)));for(const f of ['role','description','appearance','personality','background','goals','motivation','strengths','weaknesses','secrets','arc_note'])e[f]=f==='role'?(e[f]||S(c[f],120)):joinUnique(e[f],c[f],700);
   A(c.relationships).forEach(r=>{const w=S(r&&r.with,80),rel=S(r&&r.relation,120);if(w&&rel&&!e.relationships.some(x=>nkey(x.with)===nkey(w)&&x.relation.toLowerCase()===rel.toLowerCase()))e.relationships.push({with:w,relation:rel})});
   S(c.evidence,300)&&e.evidence.push(S(c.evidence,300))});
  A(d.locations).forEach(l=>{const name=S(l&&l.name,100);if(!name)return;const k=nkey(name);let e=locs.get(k);if(!e){e={name,description:'',place:'',int_ext:'',events:'',first_chunk:ci,evidence:[]};locs.set(k,e)}
   e.description=joinUnique(e.description,l.description,500);e.place=e.place||S(l.place,100);e.int_ext=e.int_ext||(/^(INT|EXT|INT\/EXT)$/i.test(S(l.int_ext,10))?S(l.int_ext,10).toUpperCase():'');e.events=joinUnique(e.events,l.events,500);S(l.evidence,300)&&e.evidence.push(S(l.evidence,300))});
  A(d.events).forEach(v=>{const desc=S(v&&v.description,400);if(desc)events.push({type:['plot_point','turning_point','climax','resolution','subplot'].includes(v.type)?v.type:'plot_point',description:desc,chunk:ci,evidence:S(v.evidence,300)})})});
 // conservative alias merge: a one-word name equal to the first/last word of exactly one longer name
 const list=[...chars.values()];for(const a of list.filter(c=>!/\s/.test(c.name))){const hits=list.filter(b=>b!==a&&/\s/.test(b.name)&&b.name.toLowerCase().split(/\s+/).some(w=>w===a.name.toLowerCase()));
  if(hits.length===1){const b=hits[0];b.aliases.add(a.name);for(const f of ['description','appearance','personality','background','goals','motivation','strengths','weaknesses','secrets','arc_note'])b[f]=joinUnique(b[f],a[f],700);b.role=b.role||a.role;a.relationships.forEach(r=>b.relationships.push(r));b.evidence.push(...a.evidence);b.first_chunk=Math.min(b.first_chunk,a.first_chunk);chars.delete(nkey(a.name))}}
 const outC=[];for(const e of chars.values()){const names=[e.name,...e.aliases];let m={count:0,first:-1};for(const n of names){const r=mentions(text,n);m.count+=r.count;if(r.first>=0&&(m.first<0||r.first<m.first))m.first=r.first}
  if(!m.count){rejected.push({kind:'character',name:e.name,reason:'Name does not appear anywhere in the document text'});continue}
  const ev=e.evidence.map(q=>({quote:q,pos:findQuote(ix,q)}));outC.push({...e,aliases:[...e.aliases],mentions:m.count,firstOffset:m.first,evidenceChecked:ev,verified:ev.some(x=>x.pos),first_label:labelOf?labelOf(m.first):''})}
 outC.sort((a,b)=>b.mentions-a.mentions);
 const outL=[];for(const e of locs.values()){const m=mentions(text,e.name);if(!m.count){rejected.push({kind:'location',name:e.name,reason:'Name does not appear anywhere in the document text'});continue}
  const ev=e.evidence.map(q=>({quote:q,pos:findQuote(ix,q)}));outL.push({...e,mentions:m.count,firstOffset:m.first,evidenceChecked:ev,verified:ev.some(x=>x.pos)})}
 outL.sort((a,b)=>b.mentions-a.mentions);
 const outE=events.map(v=>({...v,pos:v.evidence?findQuote(ix,v.evidence):null,verified:!!(v.evidence&&findQuote(ix,v.evidence))}));
 return{characters:outC,locations:outL,events:outE,sections,themes:[...themes],perspectives:[...persp],rejected}}
function runningContext(results,max){max=max||1600;const seen=[];let last='';for(const r of results){if(!r||!r.data)continue;for(const c of A(r.data.characters)){const n=S(c&&c.name,60);if(n&&!seen.some(s=>s.n===n))seen.push({n,r:S(c.role,50)})}if(S(r.data.section_summary,300))last=S(r.data.section_summary,300)}
 let s=(seen.length?'Characters named so far: '+seen.slice(0,40).map(x=>x.n+(x.r?` (${x.r})`:'')).join('; ')+'. ':'')+(last?'Previous section: '+last:'');return s.slice(0,max)}
function buildDigest(m,st,meta,max){max=max||11000;const L=[`Document: ${meta.name} | detected structure: ${st.kind} | length: ${meta.chars} characters | sections analysed: ${meta.analysed}/${meta.chunks}`];
 st.warnings.forEach(w=>L.push('Structure note: '+w));if(meta.failed)L.push(`WARNING: ${meta.failed} section(s) could not be analysed, so the digest is incomplete.`);
 L.push('SECTION SUMMARIES:');m.sections.forEach(s=>L.push(`- [${meta.labels[s.chunk]||s.chunk}] ${S(s.summary,260)}${s.ending?' | ends: '+S(s.ending,120):''}`));
 L.push('CHARACTERS:');m.characters.slice(0,25).forEach(c=>L.push(`- ${c.name}${c.role?' ('+c.role+')':''}: ${S(c.description||c.personality,140)}${c.relationships.length?' | rel: '+c.relationships.slice(0,3).map(r=>r.with+' '+r.relation).join(', '):''}`));
 L.push('KEY EVENTS:');m.events.slice(0,40).forEach(e=>L.push(`- (${e.type}) ${S(e.description,150)}`));
 if(m.themes.length)L.push('THEMES SEEN: '+m.themes.slice(0,12).join(', '));
 let s=L.join('\n');while(s.length>max&&L.length>6){const i=L.findLastIndex(x=>x.startsWith('- ('));if(i<0)break;L.splice(i,1);s=L.join('\n')}return s.slice(0,max)}
// ---------- html (the editor stores <div> lines) ----------
const H=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const textToHtml=t=>t.split('\n').map(l=>`<div>${H(l)||'<br>'}</div>`).join('');
function screenplayToHtml(t){const L=screenLines(t);return L.map(l=>{const x=H(l.t.trim());if(!x)return'<div><br></div>';
 const st={heading:'margin:1em 0 0 0em;font-weight:700;text-transform:uppercase',cue:'margin:1em 3em 0 2.2em;text-transform:uppercase',dialogue:'margin:0 3em 0 1em',paren:'margin:0 3em 0 1.6em',transition:'margin:1em 0 0 0em;text-align:right;text-transform:uppercase',action:'margin:1em 0 0 0em'}[l.k];return`<div style="${st}">${x}</div>`}).join('')}
const wordCount=t=>(t.trim().match(/\S+/g)||[]).length;
const sizeNote=(chars)=>chars>LIM.chars?`This document has ${chars.toLocaleString()} characters; the limit is ${LIM.chars.toLocaleString()} (about ${Math.round(LIM.chars/1800)} pages). Split it into parts and import them separately.`:'';
const api={LIM,MIME,extOf,fmtSize,checkFile,sniff,decodeText,docxToText,pdfPageLines,pdfPagesToText,reflow,normalize,toNum,detectStructure,screenLines,parseScreenplay,parseHeading,titleCase,splitChunks,buildIndex,findQuote,mentions,mergeResults,runningContext,buildDigest,textToHtml,screenplayToHtml,wordCount,sizeNote,nkey,normQ};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.IMP=api;
})(typeof window!=='undefined'?window:globalThis);
