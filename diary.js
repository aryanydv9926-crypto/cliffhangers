// Daily Diary - private entries stored in public.diary_entries (protected by Row Level Security).
// Uses the app's shared helpers: sb, S, $, esc, words, toast, confirmM, closeM.
(function(){
const TABLE='diary_entries',COLS='id,title,content,content_text,entry_date,created_at,updated_at';
const unsaved=new Set();            // entries with changes not yet in the database
let owner=null,list=[],cur=null,month=new Date(),day='',query='',clock;

const pad=n=>String(n).padStart(2,'0');
const ymd=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const stamp=v=>new Date(v).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
const nice=v=>new Date(v+'T00:00').toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short',year:'numeric'});

// keep only simple formatting tags and strip every attribute from saved HTML
const OK=['B','STRONG','I','EM','U','H2','H3','P','DIV','BR','UL','OL','LI','BLOCKQUOTE'];
function clean(html){const doc=new DOMParser().parseFromString(html||'','text/html');
  doc.body.querySelectorAll('script,style,iframe,object,template').forEach(n=>n.remove());
  [...doc.body.querySelectorAll('*')].reverse().forEach(n=>{
    if(!OK.includes(n.tagName))n.replaceWith(...n.childNodes);else [...n.attributes].forEach(a=>n.removeAttribute(a.name))});
  return doc.body.innerHTML}

const blank=()=>({id:null,title:'',content:'',content_text:'',entry_date:day||ymd(new Date()),created_at:null,updated_at:null,rev:0,saved:0,timer:null,chain:Promise.resolve(),gone:false,uid:S.user.id});
const wrap=row=>Object.assign(blank(),row);
const dirty=e=>e.rev!==e.saved;
const visible=e=>cur===e&&!!$('#dy');
function status(e,text){if(visible(e))$('#dy_st').textContent=text}

// ---------- saving ----------
function save(e){clearTimeout(e.timer);
  e.chain=e.chain.then(()=>write(e)).catch(x=>{console.error('[Diary] save failed',x);
    status(e,'Not saved - retrying');e.timer=setTimeout(()=>save(e),4000)});
  return e.chain}
async function write(e){
  if(e.gone||!dirty(e)||!S.user||S.user.id!==e.uid)return;
  const rev=e.rev,row={title:e.title.slice(0,200),content:e.content,content_text:e.content_text,entry_date:e.entry_date,
    word_count:words(e.content_text),char_count:e.content_text.replace(/\n/g,'').length};
  status(e,'Saving...');
  let data=null;
  if(e.id){const r=await sb.from(TABLE).update(row).eq('id',e.id).select(COLS);if(r.error)throw r.error;data=r.data[0]}
  if(!data){const r=await sb.from(TABLE).insert(row).select(COLS).single();if(r.error)throw r.error;data=r.data}
  e.id=data.id;e.created_at=data.created_at;e.updated_at=data.updated_at;e.saved=rev;
  if(!list.includes(e))list.unshift(e);
  if(!dirty(e))unsaved.delete(e);
  status(e,dirty(e)?'Unsaved changes':'Saved');
  if($('#dy')){side();meta()}}
function touch(){const e=cur,ed=$('#dy_ed');
  e.title=$('#dy_title').value;e.entry_date=$('#dy_date').value||ymd(new Date());
  e.content=ed.innerHTML;e.content_text=ed.innerText.trim()?ed.innerText:'';
  e.rev++;counts();
  // do not create an empty entry in the database
  if(!e.id&&!e.title.trim()&&!e.content_text){e.saved=e.rev;unsaved.delete(e);status(e,'New entry');return}
  unsaved.add(e);status(e,'Unsaved changes');clearTimeout(e.timer);e.timer=setTimeout(()=>save(e),1200)}
window.diarySave=async()=>{await Promise.all([...unsaved].map(save));return ![...unsaved].some(dirty)};
window.addEventListener('beforeunload',ev=>{if(S.user&&[...unsaved].some(dirty)){ev.preventDefault();ev.returnValue=''}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&S.user)unsaved.forEach(save)});

// ---------- drawing ----------
function counts(){const t=cur.content_text;$('#dy_count').textContent=`${words(t).toLocaleString()} words · ${t.replace(/\n/g,'').length.toLocaleString()} characters`}
function meta(){$('#dy_meta').textContent=cur.id?`Created ${stamp(cur.created_at)} · Last saved ${stamp(cur.updated_at)}`:'Not saved yet';
  $('#dy_del').disabled=!cur.id&&!unsaved.has(cur)}
function side(){
  const y=month.getFullYear(),m=month.getMonth(),has=new Set(list.map(e=>e.entry_date)),today=ymd(new Date());
  let cells=['Su','Mo','Tu','We','Th','Fr','Sa'].map(d=>`<span class="dy-dow">${d}</span>`).join('')+'<span></span>'.repeat(new Date(y,m,1).getDay());
  for(let d=1;d<=new Date(y,m+1,0).getDate();d++){const k=ymd(new Date(y,m,d));
    cells+=`<button class="dy-day${has.has(k)?' has':''}${k===today?' today':''}${k===day?' on':''}" data-day="${k}" aria-pressed="${k===day}" aria-label="${nice(k)}${has.has(k)?', has entries':''}">${d}</button>`}
  $('#dy_month').textContent=month.toLocaleDateString(undefined,{month:'long',year:'numeric'});
  $('#dy_grid').innerHTML=cells;
  const s=query.trim().toLowerCase();
  const rows=list.filter(e=>(!day||e.entry_date===day)&&(!s||(e.title+' '+e.content_text).toLowerCase().includes(s)))
    .sort((a,b)=>b.entry_date.localeCompare(a.entry_date)||String(b.created_at).localeCompare(String(a.created_at)));
  $('#dy_all').hidden=!day;
  $('#dy_list').innerHTML=rows.map(e=>`<button class="dy-item${e===cur?' on':''}" data-i="${list.indexOf(e)}"><b>${esc(e.title||'Untitled')}</b><small>${nice(e.entry_date)}</small><span>${esc(e.content_text.slice(0,90))}</span></button>`).join('')
    ||`<p class="mut">${s||day?'No matching entries.':'No entries yet. Write your first one.'}</p>`}
function show(e){
  if(cur&&cur!==e&&dirty(cur)&&unsaved.has(cur))save(cur);
  cur=e;$('#dy_title').value=e.title;$('#dy_date').value=e.entry_date;$('#dy_ed').innerHTML=clean(e.content);
  status(e,dirty(e)?'Unsaved changes':e.id?'Saved':'New entry');counts();meta();side()}
function remove(){const e=cur;
  confirmM(`Delete the diary entry "${esc(e.title||'Untitled')}"? This cannot be undone.`,async()=>{
    clearTimeout(e.timer);e.gone=true;await e.chain;
    if(e.id){const r=await sb.from(TABLE).delete().eq('id',e.id);
      if(r.error){e.gone=false;if(dirty(e))save(e);toast('Could not delete: '+r.error.message);return}}
    unsaved.delete(e);list=list.filter(x=>x!==e);
    if($('#dy')){cur=null;show(blank())}toast('Entry deleted')})}

async function load(){let all=[];
  for(let from=0;;from+=1000){let r=sb.from(TABLE).select(COLS).order('entry_date',{ascending:false}).order('id');
    if(!sb.__local)r=r.range(from,from+999);
    const {data,error}=await r;if(error)throw error;all=all.concat(data);
    if(sb.__local||data.length<1000)return all}}

window.diary=async function(){
  if(owner!==S.user.id){owner=S.user.id;unsaved.clear();list=[];cur=null;day='';query='';month=new Date()}
  const B=(c,l,h,a='')=>`<button type="button" data-cmd="${c}" data-arg="${a}" title="${l}" aria-label="${l}">${h}</button>`;
  $('#view').innerHTML=`<div id="dy">
  <div class="dy-head"><div><h2>Daily Diary</h2><p class="mut" id="dy_now"></p></div><button class="btn" id="dy_new">+ New entry</button></div>
  <div class="dy-wrap">
   <section class="dy-main" aria-label="Diary editor">
    <div class="dy-row"><input type="date" id="dy_date" aria-label="Entry date"><span class="mut" id="dy_st" role="status" aria-live="polite">Loading...</span></div>
    <input id="dy_title" maxlength="200" placeholder="Title of your day" aria-label="Entry title">
    <div class="dy-tools" role="toolbar" aria-label="Formatting">${B('bold','Bold','<b>B</b>')}${B('italic','Italic','<i>I</i>')}${B('underline','Underline','<u>U</u>')}${B('formatBlock','Heading','H','h2')}${B('formatBlock','Normal text','¶','div')}${B('insertUnorderedList','Bullet list','• List')}${B('insertOrderedList','Numbered list','1. List')}${B('formatBlock','Quote','❝','blockquote')}${B('undo','Undo','↶')}${B('redo','Redo','↷')}</div>
    <div id="dy_ed" class="dy-ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Diary text" data-ph="Dear diary..."></div>
    <div class="dy-row mut"><span id="dy_count"></span><span id="dy_meta"></span></div>
    <div class="dy-row dy-acts"><button class="btn" id="dy_save">Save</button><button class="btn danger" id="dy_del">Delete</button></div>
   </section>
   <aside class="dy-side" aria-label="Previous entries">
    <input type="search" id="dy_q" placeholder="Search entries..." aria-label="Search entries" value="${esc(query)}">
    <div class="dy-cal"><div class="dy-row"><button class="icon" id="dy_prev" aria-label="Previous month">‹</button><b id="dy_month"></b><button class="icon" id="dy_next" aria-label="Next month">›</button></div>
     <div class="dy-grid" id="dy_grid"></div><button class="btn ghost" id="dy_all" hidden>Show all dates</button></div>
    <div id="dy_list"></div>
   </aside>
  </div></div>`;
  const root=$('#dy'),parts=root.querySelectorAll('input,button'),ed=$('#dy_ed');
  parts.forEach(x=>x.disabled=true);ed.contentEditable='false';
  clearInterval(clock);const tick=()=>{if(!root.isConnected)return clearInterval(clock);$('#dy_now').textContent=new Date().toLocaleString(undefined,{dateStyle:'full',timeStyle:'medium'})};tick();clock=setInterval(tick,1000);
  let rows;
  try{await Promise.all([...unsaved].map(e=>e.chain));rows=await load()}
  catch(x){console.error('[Diary] load failed',x);if(root.isConnected){$('#dy_st').textContent='Could not load';$('#dy_list').innerHTML=`<p class="mut">Could not load your diary: ${esc(x.message)}. Open Daily Diary again to retry.</p>`}return}
  if(!root.isConnected)return;
  parts.forEach(x=>x.disabled=false);ed.contentEditable='true';
  const keep=new Map([...unsaved].filter(e=>e.id).map(e=>[e.id,e]));
  list=rows.map(r=>keep.get(r.id)||wrap(r));
  const open=cur&&(unsaved.has(cur)?cur:list.find(e=>e.id&&e.id===cur.id));
  cur=null;show(open||blank());

  $('#dy_title').oninput=touch;$('#dy_date').onchange=touch;ed.oninput=touch;
  ed.onpaste=ev=>{ev.preventDefault();document.execCommand('insertText',false,ev.clipboardData.getData('text/plain'))};
  ed.ondrop=ev=>ev.preventDefault();
  root.onkeydown=ev=>{if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='s'){ev.preventDefault();$('#dy_save').click()}};
  root.querySelectorAll('[data-cmd]').forEach(b=>{b.onmousedown=ev=>ev.preventDefault();
    b.onclick=()=>{ed.focus();document.execCommand(b.dataset.cmd,false,b.dataset.arg||null);touch()}});
  $('#dy_save').onclick=async()=>{if(!cur.id&&!unsaved.has(cur))return toast('Write something first');const e=cur;await save(e);if(!dirty(e))toast('Diary saved')};
  $('#dy_del').onclick=remove;
  $('#dy_new').onclick=()=>{show(blank());$('#dy_title').focus()};
  $('#dy_q').oninput=ev=>{query=ev.target.value;side()};
  $('#dy_prev').onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()-1,1);side()};
  $('#dy_next').onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()+1,1);side()};
  $('#dy_all').onclick=()=>{day='';side()};
  $('#dy_grid').onclick=ev=>{const k=ev.target.dataset.day;if(!k)return;day=day===k?'':k;
    if(day&&!cur.id&&!unsaved.has(cur)){cur.entry_date=day;$('#dy_date').value=day}side()};
  $('#dy_list').onclick=ev=>{const b=ev.target.closest('[data-i]');if(b)show(list[+b.dataset.i])};
};
})();
