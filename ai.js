// ---- AI Intelligence (frontend) ----
// Talks ONLY to the Supabase Edge Function "cliffhangers-ai" (secure, server-side). No API keys exist in this file.
const A_GEN=['Drama','Thriller','Psychological Thriller','Horror','Romance','Comedy','Mystery','Sci-Fi','Action','Fantasy'],A_DST=['Emotional','Romantic','Suspenseful','Funny','Dark','Realistic','Dramatic','Philosophical'],A_END=['Unexpected twist','Emotional','Happy','Tragic','Open','Cliffhanger','Sequel possibilities'];
const A_CP=[['synopsis','Synopsis'],['characters','Characters'],['scenes','Scenes'],['dialogues','Dialogues'],['episodes','Timeline / episodes'],['world','World & locations']];
const A_SC={originality:'Story originality',plot_development:'Plot development',character_development:'Character development',emotional_impact:'Emotional impact',dialogue_quality:'Dialogue quality',suspense_tension:'Suspense & tension',pacing:'Story pacing',scene_transitions:'Scene transitions',audience_engagement:'Audience engagement',ending_quality:'Ending quality'};
const A_CHIPS=['Improve this scene','Make this dialogue more emotional','Find mistakes in my story','Suggest a better plot twist','Develop my villain','Make the ending more powerful'];
const AIT={
 story:{n:'Story Generator',ic:'book-open',d:'Story concepts, loglines, three-act structure and plot twists — then expand any idea into a full story.',modes:[['concepts','Generate concepts'],['expand','Expand an idea']],
  f:m=>[['genre','Genre','sel',['',...A_GEN]],['theme','Theme'],['mood','Mood'],['setting','Setting'],...(m==='concepts'?[['count','Alternative concepts','sel',['1','2','3']]]:[]),['prompt',m==='concepts'?'Your idea or prompt (optional if you give a theme)':'The idea to expand','area']],
  req:(m,v)=>m==='concepts'?(v.prompt||v.theme?'':'Add a prompt or a theme.'):(v.prompt?'':'Describe the idea to expand.')},
 screenplay:{n:'Screenplay Assistant',ic:'clapperboard',d:'Story to screenplay format, scene descriptions, pacing, transitions, camera ideas and section rewrites.',modes:[['convert','Story → screenplay'],['narrative','Paragraphs → scenes'],['format','Improve formatting'],['scene_desc','Scene descriptions'],['dialogue','Professional dialogue'],['transitions','Transitions'],['pacing','Improve pacing'],['camera','Camera & visuals'],['rewrite','Rewrite a section']],
  f:m=>[['text',m==='rewrite'?'Selected screenplay section':'Your story / scene / screenplay text','area'],...(m==='rewrite'||m==='scene_desc'||m==='dialogue'?[['instruction',m==='rewrite'?'How should it be rewritten?':'Extra direction (optional)']]:[])],
  req:(m,v)=>!v.text?'Paste the text to work on.':m==='rewrite'&&!v.instruction?'Say how the section should be rewritten.':'',sbs:1,mono:1},
 character:{n:'Character Intelligence',ic:'users',d:'Detailed profiles, motivations, conflicts, arcs, relationships, role analysis and consistency checks.',modes:[['generate','Generate profile'],['analyze','Personality analysis'],['conflicts','Conflicts'],['arc','Development arc'],['relationships','Relationships'],['role','Hero / villain / supporting'],['consistency','Consistency check']],
  f:m=>m==='generate'?[['role','Role','sel',['','hero','villain','supporting']],['prompt','Describe the character you need','area']]:[['characterId','Character','char'],...(m==='role'?[['role','Role to analyse','sel',['hero','villain','supporting']]]:[])],
  req:(m,v,c)=>m==='generate'?(v.prompt||v.role?'':'Describe the character or pick a role.'):(!c?'Turn on project context and choose a project.':!v.characterId?'Pick a character.':'')},
 dialogue:{n:'Dialogue Improver',ic:'message-square-quote',d:'Generate and polish cinematic dialogue, catch repetition, and tune tone and emotion per character.',modes:[['generate','Generate dialogue'],['improve','Improve dialogue'],['repetition','Detect repetition'],['emotion','Emotional expressions'],['multi','Multi-character scene'],['openclose','Opening & closing lines']],
  f:m=>[['style','Dialogue style','sel',['',...A_DST]],['characters','Characters involved (comma separated)'],...(m==='generate'||m==='openclose'?[['situation','Situation / context','area']]:[['text','Existing dialogue','area']])],
  req:(m,v)=>m==='generate'||m==='openclose'?(v.situation?'':'Describe the situation.'):(v.text?'':'Paste the dialogue to work on.'),sbs:1,mono:1},
 plothole:{n:'Plot Hole Detector',ic:'scan-search',d:'Finds continuity, timeline and motivation problems — separating confirmed contradictions from creative concerns.',modes:[['scan','Scan story']],
  f:()=>[['text','Optionally paste extra story text','area']],req:(m,v,c)=>v.text||c?'':'Choose a project (or paste your story text).',needCtx:1},
 analyzer:{n:'Story Analyzer',ic:'gauge',d:'Script-doctor evaluation with category scores, strengths, weaknesses and improvement suggestions.',modes:[['evaluate','Evaluate story']],
  f:()=>[['text','Optionally paste extra story text','area']],req:(m,v,c)=>v.text||c?'':'Choose a project (or paste your story text).',needCtx:1},
 scene:{n:'Scene Expander',ic:'maximize-2',d:'Turn a short scene idea into a rich, cinematic scene — short, medium or detailed.',modes:[['expand','Expand scene']],
  f:()=>[['text','Short scene description','area'],['length','Length','sel',['short','medium','detailed']],['instruction','Extra direction (optional)']],req:(m,v)=>v.text?'':'Describe the scene to expand.',sbs:1,mono:1},
 ending:{n:'Ending Generator',ic:'flag',d:'Twist, emotional, happy, tragic, open and cliffhanger endings plus sequel hooks that respect your story.',modes:[['generate','Generate endings']],
  f:()=>[['endings','Ending types (none selected = all)','chips',A_END],['text','Story so far / notes (optional with a project)','area']],req:(m,v,c)=>v.text||c?'':'Choose a project (or describe your story so far).',needCtx:1},
 series:{n:'Six-Episode Series',ic:'tv',d:'Generate a complete six-episode connected series with titles, detailed scenes, dialogue, emotional beats and cliffhangers — full continuity across all episodes.',modes:[['generate6','Generate 6 episodes']],
  f:()=>[['genre','Genre','sel',['',...A_GEN]],['mood','Tone / mood'],['prompt','Premise or story idea (or rely on open project context)','area'],['text','Existing story text / outline (optional)','area']],
  req:(m,v,c)=>v.prompt||v.text||c?'':'Describe the premise, paste story text, or open a project with context.'},
 chat:{n:'AI Writing Chat',ic:'messages-square',d:'Ask for rewrites, mistakes, twists or villain ideas — the AI knows your project when you allow it.',modes:[['reply','Chat']]}};
const A_ORDER=['story','screenplay','series','character','dialogue','plothole','analyzer','scene','ending','chat'];
const aiCtx=()=>S.aictx;
const aiUsable=()=>!sb.__local;
function aiProc(msg){clearInterval(S.procT);const m=['Reading your project…','Studying the characters…','Drafting…','Polishing the dialogue…','Checking continuity…'];let i=0;S.procT=setInterval(()=>{const e=$('#procmsg');if(!e)return clearInterval(S.procT);e.textContent=m[++i%m.length]},1800);
 return `<div class="proc" role="status" aria-live="polite"><span class="bars"><i></i><i></i><i></i><i></i><i></i></span><b id="procmsg">${msg||m[0]}</b></div>`}
async function aiCall(payload,attempt=1){
 if(!aiUsable())throw new Error('AI needs your Supabase backend. You are in local mode, which has no secure server.');
 try{
  const {data,error}=await sb.functions.invoke('cliffhangers-ai',{body:payload});
  if(error){let m='The AI request failed. Please retry.',st=error.context?.status;try{const j=await error.context.json();if(j.error)m=j.error}catch{if(error.message&&!/non-2xx/i.test(error.message))m=error.message}
   if((st===429||st>=500)&&attempt<3){await new Promise(r=>setTimeout(r,800*attempt));return aiCall(payload,attempt+1)}
   throw Object.assign(new Error(m),{status:st})}
  if(!data||data.error)throw new Error(data?.error||'The AI returned nothing. Please retry.');return data
 }catch(e){if(e.status&&(e.status===429||e.status>=500)&&attempt<3){await new Promise(r=>setTimeout(r,800*attempt));return aiCall(payload,attempt+1)}throw e}}
// ---- AI Studio home + tool routing ----
async function aiHome(){
 const ps=await q(sb.from('projects').select('id,title').is('deleted_at',null).order('updated_at',{ascending:false}));if(S.view!=='ai')return;S.aiProjects=ps;
 const C=S.aictx=S.aictx||{on:!!S.project,pid:S.project?.id||null,parts:A_CP.map(p=>p[0]),sceneIds:null};if(C.pid&&!ps.find(p=>p.id===C.pid)){C.pid=null;C.on=false}if(!C.pid&&S.project){C.pid=S.project.id;C.on=true}
 if(S.aiTool)return aiTool();
 $('#view').innerHTML=`<header class="ph"><div><h2>AI Studio</h2><p class="mut" style="margin:0">Your screenwriter, script doctor and story editor — grounded in your own project.</p></div></header>${aiUsable()?'':`<div class="card ainote" role="note"><b>AI is switched off in local mode.</b> The AI runs on a secure Supabase Edge Function so your API key never reaches the browser. Connect Supabase and deploy the <code>ai</code> function (see README), then reload.</div>`}<div class="aicards">${A_ORDER.map(k=>{const t=AIT[k];return `<button class="card aicard" data-aitool="${k}"><i data-lucide="${t.ic}"></i><h3>${t.n}</h3><p class="mut">${t.d}</p><span class="tag">Open tool</span></button>`}).join('')}</div>`}
function aiOpen(k){S.aiTool=k||null;S.ai=null;aiHome().then(()=>{window.lucide?.createIcons();reveal('#view .aicard')})}
async function aiTool(){
 const k=S.aiTool,T=AIT[k];if(!S.ai||S.ai.tool!==k)S.ai={tool:k,mode:T.modes[0][0],vals:{},res:null,err:null,busy:false,last:null,orig:''};const A=S.ai,C=aiCtx();
 if(C.on&&C.pid&&(!S.aiChars||S.aiChars.pid!==C.pid))S.aiChars={pid:C.pid,rows:await q(sb.from('characters').select('id,name').eq('project_id',C.pid))};
 const fld=([f,l,t,o])=>{const v=A.vals[f]??'',id='ai_'+f;
  if(t==='area')return `<label for="${id}">${l}</label><textarea id="${id}" data-f="${f}" maxlength="12000">${esc(v)}</textarea>`;
  if(t==='sel')return `<label for="${id}">${l}</label><select id="${id}" data-f="${f}">${o.map(x=>`<option value="${esc(x)}" ${x==v?'selected':''}>${x||'Any'}</option>`).join('')}</select>`;
  if(t==='char')return `<label for="${id}">${l}</label><select id="${id}" data-f="${f}"><option value="">Choose…</option>${(S.aiChars?.rows||[]).map(c=>`<option value="${c.id}" ${c.id==v?'selected':''}>${esc(c.name)}</option>`).join('')}</select>`;
  if(t==='chips')return `<label>${l}</label><div class="chips">${o.map(x=>`<label class="chip ${(v||[]).includes(x)?'on':''}"><input type="checkbox" data-f="${f}" value="${esc(x)}" ${(v||[]).includes(x)?'checked':''}> ${x}</label>`).join('')}</div>`;
  return `<label for="${id}">${l}</label><input id="${id}" data-f="${f}" maxlength="300" value="${esc(v)}">`};
 const ctxHtml=`<div class="aictx"><label class="chk"><input type="checkbox" id="cx_on" ${C.on?'checked':''}> Use project context</label><select id="cx_pid" aria-label="Project" ${C.on?'':'disabled'}><option value="">Choose a project…</option>${S.aiProjects.map(p=>`<option value="${p.id}" ${p.id===C.pid?'selected':''}>${esc(p.title)}</option>`).join('')}</select><div class="chips">${A_CP.map(([p,l])=>`<label class="chip ${C.parts.includes(p)?'on':''}"><input type="checkbox" data-cp="${p}" ${C.parts.includes(p)?'checked':''} ${C.on?'':'disabled'}> ${l}</label>`).join('')}</div><button class="btn ghost" id="cx_sc" ${C.on&&C.pid?'':'disabled'}>Choose scenes (${C.sceneIds==null?'all':C.sceneIds.length})</button><p class="mut" style="margin:8px 0 0">Only this project's saved content is sent to the AI — never other projects or other users' data.</p></div>`;
 const chat=k==='chat';
 $('#view').innerHTML=`<header class="ph"><div><button class="btn ghost" data-aitool="">← AI Studio</button></div><div><h2><i data-lucide="${T.ic}"></i> ${T.n}</h2></div></header>${aiUsable()?'':'<div class="card ainote" role="note"><b>AI is switched off in local mode.</b> Connect Supabase and deploy the <code>ai</code> function (see README).</div>'}
 <div class="aigrid"><section class="card aiin" id="aiin" aria-label="Inputs">${T.modes.length>1?`<div class="chips" role="tablist">${T.modes.map(([m,l])=>`<button class="chip ${m===A.mode?'on':''}" role="tab" aria-selected="${m===A.mode}" data-mode="${m}">${l}</button>`).join('')}</div>`:''}${chat?`<p class="mut">Quick prompts</p><div class="chips">${A_CHIPS.map(c=>`<button class="chip" data-qp="${esc(c)}">${c}</button>`).join('')}</div>`:T.f(A.mode).map(fld).join('')}${ctxHtml}${chat?'<button class="btn ghost" id="cclr">Clear chat</button>':`<button class="btn lg" id="airun" ${aiUsable()?'':'disabled title="Needs the Supabase AI backend"'}>Generate</button>`}<p class="mut" id="aierr" role="alert" style="color:#d98080;margin:8px 0 0"></p></section>
 <section class="card aiout" id="aiout" aria-live="polite" aria-label="Result">${chat?'<div class="cmsgs" id="cmsgs"></div><div class="cin"><textarea id="cinp" placeholder="Ask anything about your story…" maxlength="4000"></textarea><button class="btn" id="csend" '+(aiUsable()?'':'disabled')+'>Send</button></div>':'<div class="mut aiempty">Your result appears here. You can edit it, regenerate it, copy it, or save it to a project.</div>'}</section></div>`;
 window.lucide?.createIcons();aiWire();if(chat){S.aichat=S.aichat||[];chatRender($('#aiout'),'aichat','aibusy','aiebusy')}else aiRender()}
function aiCollect(){const v={};document.querySelectorAll('#aiin [data-f]').forEach(e=>{const f=e.dataset.f;if(e.type==='checkbox'){(v[f]=v[f]||[]);if(e.checked)v[f].push(e.value)}else v[f]=e.value.trim()});if(v.count)v.count=Number(v.count);return v}
function aiWire(){const A=S.ai,C=aiCtx();
 document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{A.vals={...A.vals,...aiCollect()};A.mode=b.dataset.mode;A.res=null;A.err=null;aiTool()});
 $('#cx_on').onchange=e=>{C.on=e.target.checked;aiPersist();aiTool()};$('#cx_pid').onchange=e=>{C.pid=e.target.value||null;C.sceneIds=null;S.aiChars=null;aiPersist();aiTool()};
 document.querySelectorAll('[data-cp]').forEach(e=>e.onchange=()=>{C.parts=[...document.querySelectorAll('[data-cp]')].filter(x=>x.checked).map(x=>x.dataset.cp);e.closest('.chip').classList.toggle('on',e.checked)});
 document.querySelectorAll('#aiin .chip input[data-f]').forEach(e=>e.onchange=()=>e.closest('.chip').classList.toggle('on',e.checked));
 $('#cx_sc').onclick=aiPickScenes;
 if($('#airun'))$('#airun').onclick=aiRun;
 if(S.aiTool==='chat'){$('#csend').onclick=()=>chatSend($('#aiout'),'aichat','aibusy','aiebusy',()=>({}));$('#cinp').onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey))$('#csend').click()};$('#cclr').onclick=()=>{S.aichat=[];chatRender($('#aiout'),'aichat','aibusy','aiebusy')};document.querySelectorAll('[data-qp]').forEach(b=>b.onclick=()=>{$('#cinp').value=b.dataset.qp;$('#csend').click()})}}
const aiPersist=()=>{};
async function aiPickScenes(){const C=aiCtx(),sc=await q(sb.from('scenes').select('id,number,title').eq('project_id',C.pid).order('number',{ascending:true}));
 if(!sc.length)return toast('This project has no scenes yet.');
 modal(`<h3>Scenes the AI may read</h3><div class="row" style="margin:8px 0"><button class="btn ghost" id="sc_all">All</button><button class="btn ghost" id="sc_none">None</button></div><div id="sc_l" style="max-height:50vh;overflow:auto">${sc.map(s=>`<label class="chk"><input type="checkbox" value="${s.id}" ${C.sceneIds==null||C.sceneIds.includes(s.id)?'checked':''}> #${s.number} ${esc(s.title||'Untitled')}</label>`).join('')}</div><div class="row" style="margin-top:12px"><button class="btn" id="sc_ok">Use selection</button><button class="btn ghost" onclick="closeM()">Cancel</button></div>`);
 $('#sc_all').onclick=()=>document.querySelectorAll('#sc_l input').forEach(i=>i.checked=true);$('#sc_none').onclick=()=>document.querySelectorAll('#sc_l input').forEach(i=>i.checked=false);
 $('#sc_ok').onclick=()=>{const ids=[...document.querySelectorAll('#sc_l input:checked')].map(i=>i.value);C.sceneIds=ids.length===sc.length?null:ids;closeM();$('#cx_sc').textContent=`Choose scenes (${C.sceneIds==null?'all':C.sceneIds.length})`}}
function aiPayload(tool,mode,v,extra={}){const C=aiCtx(),use=C.on&&C.pid;const input={};for(const [k,x] of Object.entries(v)){if(Array.isArray(x)){if(x.length||k==='endings')input[k]=x}else if(x!==''&&x!=null)input[k]=x}
 return {tool,mode,input,projectId:use?C.pid:null,...(use?{context:{include:C.parts,sceneIds:C.sceneIds}}:{}),...extra}}
async function aiRun(){const A=S.ai,T=AIT[A.tool],C=aiCtx(),v=aiCollect();A.vals=v;const use=C.on&&C.pid,m=T.req(A.mode,v,use);$('#aierr').textContent=m||'';if(m)return;
 A.orig=v.text||v.situation||v.prompt||'';A.last=aiPayload(A.tool,A.mode,v);aiExec()}
async function aiExec(){const A=S.ai;A.busy=true;A.err=null;aiRender();try{A.res=await aiCall(A.last)}catch(e){A.err=e;A.res=null}A.busy=false;aiRender()}
// ---- result rendering ----
const aiB=(t,c)=>`<span class="tag ${c||''}">${esc(t)}</span>`,aiRow=(l,v)=>v?`<p><b>${l}:</b> ${esc(v)}</p>`:'';
function aiToText(tool,mode,r){const L=(a)=>(a||[]).map(x=>'- '+x).join('\n');
 if(typeof r==='string')return r;
 if(tool==='story')return (r.concepts||[]).map(c=>`# ${c.title}\n${c.genre||''}\n\nLogline: ${c.logline}\n\nPremise: ${c.premise}\n\nAct I: ${c.three_act?.act1}\nAct II: ${c.three_act?.act2}\nAct III: ${c.three_act?.act3}\n\nBeginning: ${c.beginning}\nMiddle: ${c.middle}\nEnding: ${c.ending}\n\nTwist: ${c.twist}`).join('\n\n---\n\n');
 if(tool==='character')return (r.characters||[]).map(c=>`# ${c.name} (${c.age||''}) ${c.role||''}\nPersonality: ${c.personality}\nAppearance: ${c.appearance}\nBackground: ${c.background}\nMotivation: ${c.motivation}\nFear: ${c.fear}\nGoal: ${c.goal}\nConflict: ${c.conflict}\nStrengths: ${c.strengths}\nWeaknesses: ${c.weaknesses}\nArc — beginning: ${c.arc?.beginning}; middle: ${c.arc?.middle}; ending: ${c.arc?.ending}`).join('\n\n---\n\n');
 if(tool==='plothole')return `Plot hole report\n${r.summary||''}\nCoverage: ${r.coverage||''}\n\n`+(r.issues||[]).map((i,n)=>`${n+1}. [${i.classification==='confirmed_inconsistency'?'CONFIRMED':'POSSIBLE'} · ${i.severity}] ${i.title}\nReference: ${i.reference}\nEvidence: ${i.evidence}\nProblem: ${i.problem}\nWhy it matters: ${i.why_it_matters}\nSuggested fix: ${i.suggested_fix}`).join('\n\n')+`\n\nLimitations: ${r.limitations||''}`;
 if(tool==='analyzer')return `Story analysis (subjective AI assessment)\nOverall ${r.overall?.score}/10: ${r.overall?.summary}\n\n`+Object.entries(A_SC).map(([k,l])=>`${l}: ${r.scores?.[k]?.score==null?'n/a':r.scores[k].score+'/10'} — ${r.scores?.[k]?.note||''}`).join('\n')+`\n\nStrengths:\n${L(r.strengths)}\nWeaknesses:\n${L(r.weaknesses)}\nImprovements:\n${L(r.improvements)}\n\nScript doctor: ${r.script_doctor}\n\n${r.disclaimer||'Subjective AI assessment, not an industry rating.'}`;
 return JSON.stringify(r,null,2)}
function aiRender(){const A=S.ai,o=$('#aiout');if(!o||!A)return;
 if(A.busy){o.innerHTML=aiProc();return}
 if(A.err){o.innerHTML=`<div class="aierr" role="alert"><b>Something went wrong</b><p>${esc(A.err.message)}</p><div class="row"><button class="btn" id="airetry">Retry</button></div></div>`;$('#airetry').onclick=aiExec;return}
 const r=A.res;if(!r)return;const T=AIT[A.tool],res=r.result;let h='';
 if(r.kind==='json'&&A.tool==='story')h=(res.concepts||[]).map((c,i)=>`<article class="card concept"><h3>${esc(c.title)}</h3><p>${aiB(c.genre||'')}</p><p><b>Logline</b><br>${esc(c.logline)}</p><p><b>Premise</b><br>${esc(c.premise)}</p><div class="acts3"><div><b>Act I</b><p>${esc(c.three_act?.act1)}</p></div><div><b>Act II</b><p>${esc(c.three_act?.act2)}</p></div><div><b>Act III</b><p>${esc(c.three_act?.act3)}</p></div></div>${aiRow('Beginning',c.beginning)}${aiRow('Middle',c.middle)}${aiRow('Ending',c.ending)}${aiRow('Plot twist',c.twist)}<div class="row acts"><button class="btn" data-ca="expand" data-i="${i}">Expand into full story</button><button class="btn ghost" data-ca="idea" data-i="${i}">Save as idea</button><button class="btn ghost" data-ca="project" data-i="${i}">Create project</button></div></article>`).join('');
 else if(r.kind==='json'&&A.tool==='character')h=(res.characters||[]).map((c,i)=>`<article class="card concept"><h3>${esc(c.name)}</h3><p>${aiB(c.role||'')} ${aiB(c.age?'Age '+c.age:'')}</p>${[['Personality','personality'],['Appearance','appearance'],['Background','background'],['Motivation','motivation'],['Fear','fear'],['Goal','goal'],['Conflict','conflict'],['Strengths','strengths'],['Weaknesses','weaknesses']].map(([l,k])=>aiRow(l,c[k])).join('')}<h4>Character arc</h4><div class="tl"><div><b>Beginning</b><p class="mut">${esc(c.arc?.beginning)}</p></div><div><b>Middle</b><p class="mut">${esc(c.arc?.middle)}</p></div><div><b>Ending</b><p class="mut">${esc(c.arc?.ending)}</p></div></div><div class="row acts"><button class="btn" data-ca="char" data-i="${i}">Save as character</button></div></article>`).join('');
 else if(r.kind==='json'&&A.tool==='plothole'){const is=res.issues||[],cf=is.filter(x=>x.classification==='confirmed_inconsistency'),ps=is.filter(x=>x.classification!=='confirmed_inconsistency'),card=x=>`<article class="card iss sev-${esc(x.severity)}"><div class="row">${aiB(x.classification==='confirmed_inconsistency'?'Confirmed inconsistency':'Possible creative concern',x.classification==='confirmed_inconsistency'?'bad':'')}${aiB(x.severity+' severity','sev')}${aiB((x.category||'').replace(/_/g,' '))}</div><h3>${esc(x.title)}</h3>${aiRow('Reference',x.reference)}${x.evidence?`<blockquote>${esc(x.evidence)}</blockquote>`:''}${aiRow('Problem',x.problem)}${aiRow('Why it matters',x.why_it_matters)}${aiRow('Suggested solution',x.suggested_fix)}</article>`;
  h=`<p>${esc(res.summary)}</p><p class="mut">Analysed: ${esc(res.coverage)}</p>${is.length?'':'<div class="card"><b>No issues found</b> in the material provided.</div>'}${cf.length?`<h4>Confirmed inconsistencies (${cf.length})</h4>${cf.map(card).join('')}`:''}${ps.length?`<h4>Possible creative concerns (${ps.length})</h4>${ps.map(card).join('')}`:''}${res.limitations?`<p class="mut"><i>Limitations: ${esc(res.limitations)}</i></p>`:''}`}
 else if(r.kind==='json'&&A.tool==='analyzer')h=`<div class="card overall"><div class="stat">${res.overall?.score??'–'}<small>/10</small></div><p>${esc(res.overall?.summary)}</p></div><div class="scores">${Object.entries(A_SC).map(([k,l])=>{const s=res.scores?.[k];return `<div class="sc"><div class="row" style="justify-content:space-between"><b>${l}</b><span>${s?.score==null?'Not assessable':s.score+'/10'}</span></div>${s?.score==null?'':barP(s.score*10)}<p class="mut">${esc(s?.note)}</p></div>`}).join('')}</div><div class="aitri"><div><h4>Strengths</h4><ul>${(res.strengths||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div><div><h4>Weaknesses</h4><ul>${(res.weaknesses||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div><div><h4>Improvements</h4><ul>${(res.improvements||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div></div><h4>Script doctor</h4><p>${esc(res.script_doctor)}</p><p class="mut"><i>${esc(res.disclaimer||'Subjective AI assessment, not an industry rating.')}</i></p>`;
 else if(r.kind==='json'&&A.tool==='series'){const eps=res.episodes||[];
  h=`<div class="card overall"><h3>${esc(res.series_title||'Six-Episode Series')}</h3><p>${aiB(res.genre||'')}</p><p><b>Logline</b><br>${esc(res.logline||'')}</p><p class="mut">${esc(res.overall_arc||'')}</p></div>`+
  (res.characters?.length?`<h4>Series characters</h4><div class="row" style="gap:10px;flex-wrap:wrap;margin-bottom:16px">${res.characters.map(c=>`<span class="tag">${esc(c.name)} · ${esc(c.role||'')}</span>`).join('')}</div>`:'')+
  eps.map(ep=>`<article class="card concept"><div class="row" style="justify-content:space-between"><h3>Episode ${ep.number}: ${esc(ep.title||'')}</h3></div><p>${esc(ep.summary||'')}</p>
  ${(ep.scenes||[]).map(sc=>`<div class="scene-block" style="margin:12px 0;padding:12px;background:var(--raise);border-radius:10px"><b>${esc(sc.heading||'Scene '+sc.number)}</b><p class="mut">${esc(sc.description||'')}</p>${sc.action?`<p><b>Action</b> ${esc(sc.action)}</p>`:''}${sc.dialogue?`<blockquote style="margin:8px 0;padding-left:12px;border-left:3px solid var(--acc)">${esc(sc.dialogue)}</blockquote>`:''}${sc.emotional_beat?`<p class="mut"><i>${esc(sc.emotional_beat)}</i></p>`:''}</div>`).join('')}
  ${ep.key_events?.length?`<p><b>Key events</b>: ${esc((ep.key_events||[]).join(' · '))}</p>`:''}
  ${ep.cliffhanger?`<p style="margin-top:10px;padding:10px;border:1px solid var(--acc);border-radius:8px"><b>Cliffhanger</b><br>${esc(ep.cliffhanger)}</p>`:''}
  </article>`).join('')+
  `<div class="row acts" style="margin-top:16px"><button class="btn" id="series-save">Save series as project</button><button class="btn ghost" data-ca="copy">Copy all</button></div>`;
 }
 else{const txt=typeof res==='string'?res:aiToText(A.tool,A.mode,res),m=T.mono?' mono':'';
  h=(r.parseError?'<p class="mut">The AI reply was not in the expected structure, so it is shown as plain text.</p>':'')+(T.sbs&&A.orig?`<div class="sbs"><div><label>Original</label><textarea class="aiedit${m}" readonly aria-label="Original">${esc(A.orig)}</textarea></div><div><label>AI version (editable)</label><textarea id="aitxt" class="aiedit${m}" aria-label="AI result">${esc(txt)}</textarea></div></div>`:`<textarea id="aitxt" class="aiedit${m}" aria-label="AI result (editable)">${esc(txt)}</textarea>`)}
 const u=r.usage;o.innerHTML=`<div class="res">${h}<div class="row acts aibar"><button class="btn ghost" id="aicopy">Copy</button><button class="btn ghost" id="airegen">Regenerate</button><button class="btn" id="aisave">Save…</button>${u?`<span class="mut" style="margin-left:auto">${u.requestsToday}/${u.dailyLimit} requests today · ${u.input+u.output} tokens</span>`:''}</div></div>`;
 if(window.gsap&&!RM())gsap.from('#aiout .res',{opacity:0,y:10,duration:.35,clearProps:'all'});
 $('#aicopy').onclick=async()=>{try{await navigator.clipboard.writeText(aiText());toast('Copied')}catch{toast('Copy failed — select the text and copy manually')}};$('#airegen').onclick=aiExec;$('#aisave').onclick=()=>aiSave();
 document.querySelectorAll('[data-ca]').forEach(b=>b.onclick=()=>aiCard(b.dataset.ca,+b.dataset.i));
 const ss=$('#series-save');if(ss)ss.onclick=async()=>{const r=A.res?.result;if(!r)return;
  try{
   const p=await q(sb.from('projects').insert({title:r.series_title||'Untitled Series',type:'Web Series',status:'Draft',genre:r.genre||null,logline:r.logline,description:r.logline,synopsis:r.overall_arc,summary:r.overall_arc,episode_count:6}).select().single());
   for(const c of (r.characters||[])){
    await q(sb.from('characters').insert({project_id:p.id,name:c.name,personality:c.personality||'',background:c.arc_across_series||'',goals:c.role||''}));
   }
   for(const ep of (r.episodes||[])){
    const e=await q(sb.from('episodes').insert({project_id:p.id,number:ep.number,title:ep.title||`Episode ${ep.number}`,description:ep.summary,storyline:ep.summary,status:'Draft'}).select().single());
    let n=0;for(const sc of (ep.scenes||[])){
     n++;await q(sb.from('scenes').insert({project_id:p.id,episode_id:e.id,number:n,title:sc.heading||`Scene ${n}`,description:sc.description||'',action:sc.action||'',dialogue:sc.dialogue||''}));
    }
   }
   toast('Series saved as project ✓');S.project=p;if(typeof go==='function')go('details');
  }catch(e){toast(e.message||'Could not save series');console.error(e)}
 }
}
const aiText=()=>{const A=S.ai,e=$('#aitxt');return e?e.value:aiToText(A.tool,A.mode,A.res.result)};
const aiPid=()=>aiCtx()?.pid||S.project?.id||'';
const aiHtml=t=>t.split('\n').map(l=>`<div>${esc(l)||'<br>'}</div>`).join('');
function aiSave(text,title){const A=S.ai||{tool:'ai'};text=text??aiText();title=title||`${(AIT[A.tool]||{n:'AI'}).n} — ${new Date().toLocaleDateString()}`;
 formFor([['title','Title'],['kind','Save as','sel',['Document','Note','Idea']],['project_id','Project','proj']],{title,kind:'Document',project_id:aiPid()},async o=>{
  if(!o.title){toast('Add a title');throw new Error('title')}if(o.kind!=='Idea'&&!o.project_id){toast('Choose a project to save into');throw new Error('project')}
  if(o.kind==='Document')await q(sb.from('documents').insert({title:o.title,content:aiHtml(text),word_count:words(text),project_id:o.project_id}));
  else if(o.kind==='Note')await q(sb.from('notes').insert({title:o.title,body:text,category:'Research',project_id:o.project_id}));
  else await q(sb.from('ideas').insert({title:o.title,description:text,kind:'Idea',project_id:o.project_id||null}));
  toast('Saved ✓')},'Save AI result')}
async function aiCard(a,i){const A=S.ai,r=A.res.result,c=(r.concepts||r.characters||[])[i];
 if(a==='expand'){A.mode='expand';A.vals={genre:c.genre&&A_GEN.includes(c.genre)?c.genre:'',prompt:aiToText('story','concepts',{concepts:[c]})};A.res=null;A.orig='';await aiTool();return aiRun()}
 if(a==='idea')return aiSave(aiToText('story','concepts',{concepts:[c]}),c.title);
 if(a==='project'){const p=await q(sb.from('projects').insert({title:c.title,type:'Movie',status:'Idea',genre:c.genre||null,logline:c.logline,description:c.logline,synopsis:c.premise,summary:aiToText('story','concepts',{concepts:[c]})}).select().single());toast('Project created ✓');S.project=p;return}
 if(a==='char'){const pid=aiPid();if(!pid)return toast('Choose a project in the context panel first.');
  await q(sb.from('characters').insert({project_id:pid,name:c.name,age:String(c.age||''),personality:c.personality,appearance:c.appearance,background:c.background,goals:[c.motivation&&'Motivation: '+c.motivation,c.goal&&'Goal: '+c.goal].filter(Boolean).join('\n'),fears:c.fear,strengths:c.strengths,weaknesses:c.weaknesses,key_moments:c.conflict?'Core conflict: '+c.conflict:'',arc_begin:c.arc?.beginning,arc_middle:c.arc?.middle,arc_end:c.arc?.ending}));toast('Character saved to the project ✓')}}
// ---- chat (page + editor drawer share this) ----
function chatRender(root,key,busyKey,errKey){const msgs=S[key]||[],on=!!S[busyKey],er=S[errKey];
 root.querySelector('.cmsgs').innerHTML=(msgs.length?'':'<div class="mut aiempty">Ask for a rewrite, a mistake check, a better twist — or pick a quick prompt.</div>')+msgs.map((m,i)=>`<div class="cm ${m.role}"><div class="cb">${esc(m.content).replace(/\n/g,'<br>')}</div>${m.role==='assistant'?`<div class="row acts"><button class="btn ghost" data-cm="copy" data-i="${i}">Copy</button><button class="btn ghost" data-cm="save" data-i="${i}">Save</button>${root._ins?`<button class="btn ghost" data-cm="ins" data-i="${i}">Insert</button>`:''}</div>`:''}</div>`).join('')+(on?aiProc():'')+(er?`<div class="aierr" role="alert"><p>${esc(er)}</p><button class="btn" data-cm="retry">Retry</button></div>`:'');
 root.querySelectorAll('[data-cm]').forEach(b=>b.onclick=async()=>{const m=msgs[+b.dataset.i];if(b.dataset.cm==='copy'){try{await navigator.clipboard.writeText(m.content);toast('Copied')}catch{toast('Copy failed')}}if(b.dataset.cm==='save')aiSave(m.content,'AI chat — '+new Date().toLocaleDateString());if(b.dataset.cm==='ins')root._ins(m.content);if(b.dataset.cm==='retry')chatCall(root,key,busyKey,errKey,root._extra||(()=>({})))});
 const box=root.querySelector('.cmsgs');box.scrollTop=box.scrollHeight}
async function chatSend(root,key,busyKey,errKey,extra){const inp=root.querySelector('textarea'),t=inp.value.trim();if(!t||S[busyKey])return;(S[key]=S[key]||[]).push({role:'user',content:t});inp.value='';S[errKey]=null;root._extra=extra;return chatCall(root,key,busyKey,errKey,extra)}
async function chatCall(root,key,busyKey,errKey,extra){S[busyKey]=true;S[errKey]=null;chatRender(root,key,busyKey,errKey);const C=aiCtx(),use=C.on&&C.pid;
 try{const e=extra();const r=await aiCall({tool:'chat',mode:'reply',messages:S[key].slice(-20),input:e.selection?{selection:e.selection.slice(0,12000)}:{},projectId:use?C.pid:null,...(use?{context:{include:C.parts,sceneIds:C.sceneIds}}:{})});S[key].push({role:'assistant',content:r.result})}catch(e){S[errKey]=e.message}
 S[busyKey]=false;chatRender(root,key,busyKey,errKey)}
function aiDrawer(o){document.querySelector('.aid')?.remove();const C=S.aictx=S.aictx||{on:!!S.project,pid:S.project?.id||null,parts:A_CP.map(p=>p[0]),sceneIds:null};if(S.project&&!C.pid){C.pid=S.project.id;C.on=true}
 const d=document.createElement('aside');d.className='aid';d.setAttribute('role','dialog');d.setAttribute('aria-label','AI Writing Chat');
 d.innerHTML=`<div class="aidh"><b><i data-lucide="sparkles"></i> AI Writing Chat</b><button class="icon" id="aix" aria-label="Close AI chat"><i data-lucide="x"></i></button></div><div class="aidc"><label class="chk"><input type="checkbox" id="dx_ctx" ${C.on&&C.pid?'checked':''} ${C.pid?'':'disabled'}> Use project context${C.pid?'':' (open a project)'}</label><label class="chk"><input type="checkbox" id="dx_sel" checked> Include my selected text</label></div><div class="chips">${A_CHIPS.map(c=>`<button class="chip" data-qp="${esc(c)}">${c}</button>`).join('')}</div><div class="cmsgs"></div><div class="cin"><textarea placeholder="Ask about your scene…" maxlength="4000" aria-label="Message"></textarea><button class="btn" id="dsend" ${aiUsable()?'':'disabled'}>Send</button></div>${aiUsable()?'':'<p class="mut" style="padding:0 14px">AI needs the Supabase backend (see README).</p>'}`;
 document.body.append(d);window.lucide?.createIcons();d._ins=o.insert;S.aidrw=S.aidrw||[];
 const R=()=>chatRender(d,'aidrw','aidbusy','aideerr'),extra=()=>($('#dx_sel',d).checked?{selection:o.getSel().text}:{});R();
 $('#dx_ctx',d).onchange=e=>{C.on=e.target.checked};$('#aix',d).onclick=()=>d.remove();$('#dsend',d).onclick=()=>chatSend(d,'aidrw','aidbusy','aideerr',extra);
 d.querySelector('textarea').onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey))$('#dsend',d).click();if(e.key==='Escape')d.remove()};
 d.querySelectorAll('[data-qp]').forEach(b=>b.onclick=()=>{d.querySelector('textarea').value=b.dataset.qp;$('#dsend',d).click()});
 if(window.gsap&&!RM())gsap.from(d,{x:40,opacity:0,duration:.3,clearProps:'all'});d.querySelector('textarea').focus()}
