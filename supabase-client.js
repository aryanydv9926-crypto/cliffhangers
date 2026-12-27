// Reusable Supabase client (the plain-JS equivalent of lib/supabase.js). Loaded once, before app.js; every other file just uses `sb`.
// Uses ONLY the public project URL + publishable/anon key from config.js.
// SECURITY: a service_role / sb_secret_ key must never be in this project. This file refuses to start if it finds one.
const SBINFO={mode:'local',host:'',keyType:'',reason:'',problem:''};
const sb=(function(){
 const C=window.CONFIG||{},key=String(C.key||''),url=String(C.url||'');
 let jwt=null;try{jwt=JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')))}catch{}
 if(/^sb_secret_/i.test(key)||(jwt&&jwt.role==='service_role')){
  SBINFO.reason='a secret key was found in config.js';SBINFO.problem='SECURITY: config.js contains a SECRET (service_role) key. It was NOT used. Remove it now and rotate the key in the Supabase dashboard.';console.error('[Cliffhanger] '+SBINFO.problem);return localSB()}
 if(C.forceLocal===true){SBINFO.reason='forceLocal is on in config.js';return localSB()}
 if(!url||!key||/YOUR-PROJECT|YOUR-ANON|PASTE_/i.test(url+key)){SBINFO.reason='no Supabase URL/key set in config.js';return localSB()}
 if(!/^https:\/\//.test(url)){SBINFO.reason='the Supabase URL must start with https://';SBINFO.problem='config.js: the Supabase URL must start with https://';console.error('[Cliffhanger] '+SBINFO.problem);return localSB()}
 if(typeof supabase==='undefined'||!supabase.createClient){SBINFO.reason='the Supabase library failed to load';SBINFO.problem='Could not load the Supabase library (network or CDN blocked?). Running in LOCAL mode — your changes are NOT being saved to Supabase.';console.error('[Cliffhanger] '+SBINFO.problem);return localSB()}
 try{
  const c=supabase.createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  SBINFO.mode='cloud';try{SBINFO.host=new URL(url).host}catch{SBINFO.host='?'}
  SBINFO.keyType=/^sb_publishable_/i.test(key)?'publishable':(jwt&&jwt.role==='anon')?'legacy anon (public)':'unrecognised';
  if(jwt&&jwt.ref&&!SBINFO.host.startsWith(jwt.ref))console.warn('[Cliffhanger] The API key belongs to a different Supabase project than the URL in config.js.');
  return c}catch(e){SBINFO.reason='client could not be created: '+e.message;return localSB()}})();

// ---- connection status (console + Settings) ----
const SBCheck={
 TABLES:['projects','episodes','documents','characters','scenes','dialogues','ideas','notes','writing_prefs','document_versions','correction_history','ai_usage','profiles','project_files','project_settings','story_outlines'],
 kind(e){const m=(e&&e.message||'')+'';if(!e)return'';if(e.code==='42P01'||e.code==='PGRST205'||/does not exist|schema cache|Could not find the table/i.test(m))return'missing';if(e.code==='42501'||/row-level security|permission denied/i.test(m))return'denied';if(/invalid api key|apikey|JWT/i.test(m))return'key';if(/failed to fetch|networkerror|load failed/i.test(m))return'network';return'other'},
 async log(){
  if(SBINFO.mode!=='cloud'){console.info('[Cliffhanger] Supabase: NOT connected — local mode ('+SBINFO.reason+'). Data is saved in this browser only.');return}
  const t0=performance.now();
  try{const r=await sb.from('projects').select('id').limit(1),ms=Math.round(performance.now()-t0),k=SBCheck.kind(r.error);
   if(!r.error)console.info(`[Cliffhanger] ✅ Supabase connected: ${SBINFO.host} (${ms} ms, key: ${SBINFO.keyType}). Database reachable; Row Level Security is active, so rows appear only after you log in.`);
   else if(k==='missing'){const m='Connected to Supabase, but the database tables are missing. Open the Supabase SQL Editor and run supabase/setup.sql (see README), then reload this page.';console.warn('[Cliffhanger] ⚠️ '+m);sbBanner(m)}
   else if(k==='key')console.error('[Cliffhanger] ❌ Supabase rejected the API key. Check CONFIG.key in config.js.');
   else console.error('[Cliffhanger] ❌ Supabase responded with an error:',r.error.code||'',r.error.message)
  }catch(e){console.error(`[Cliffhanger] ❌ Cannot reach Supabase (${SBINFO.host}). Check the URL and your connection.`)}},
 async run(){const out=[],add=(name,status,detail)=>out.push({name,status,detail});
  if(SBINFO.mode!=='cloud'){add('Mode','warn','Local mode — '+SBINFO.reason+'. Nothing is sent to Supabase.');return out}
  add('Project',SBINFO.keyType==='unrecognised'?'warn':'pass',`${SBINFO.host} · key: ${SBINFO.keyType}`);
  let uid=null;try{const s=await sb.auth.getSession();uid=s.data&&s.data.session&&s.data.session.user.id}catch{}
  add('Login session',uid?'pass':'warn',uid?'Signed in.':'Not signed in — log in, then run the check again.');
  const missing=[];let net=false,keyBad=false;
  for(const t of SBCheck.TABLES){try{const r=await sb.from(t).select('*').limit(1),k=SBCheck.kind(r.error);if(k==='missing')missing.push(t);else if(k==='network')net=true;else if(k==='key')keyBad=true}catch{net=true}}
  if(net)add('Database','fail','Cannot reach Supabase. Check the URL and your connection.');else if(keyBad)add('Database','fail','Supabase rejected the API key.');
  else add('Database tables',missing.length?'fail':'pass',missing.length?'Missing: '+missing.join(', ')+'. Run the SQL files in supabase/migrations/.':`All ${SBCheck.TABLES.length} tables found.`);
  if(uid&&!missing.includes('projects')){
   try{const other='00000000-0000-4000-8000-000000000000',r=await sb.from('projects').insert({title:'__rls_probe__',user_id:other}).select();
    if(r.error&&SBCheck.kind(r.error)==='denied')add('RLS: cannot write as another user','pass','Blocked by Row Level Security, as it should be.');
    else if(!r.error&&r.data&&r.data.length){try{await sb.from('projects').delete().eq('id',r.data[0].id)}catch{}add('RLS: cannot write as another user','fail','A row was created for another user! Row Level Security is NOT protecting this table. Re-run the migrations.')}
    else add('RLS: cannot write as another user','warn',(r.error&&r.error.message)||'Inconclusive.')}catch{add('RLS: cannot write as another user','warn','Inconclusive.')}
   try{const r=await sb.from('projects').select('id').neq('user_id',uid).limit(1);add('RLS: cannot read other users\' data',r.error?'warn':(r.data&&r.data.length?'fail':'pass'),r.error?r.error.message:(r.data&&r.data.length?'Other users\' rows are visible! Fix RLS before publishing.':'You only see your own rows.'))}catch{}}
  if(uid){try{const r=await sb.functions.invoke('cliffhangers-ai',{body:{tool:'health'}});
   if(r.error){let m=r.error.message||'';try{const j=await r.error.context.json();m=j.error||m}catch{}const nd=/not found|404|failed to send|failed to fetch|fetch/i.test(m);add('AI function',nd?'fail':'warn',nd?'Not deployed yet (or unreachable). Run: supabase functions deploy cliffhangers-ai':m)}
   else{const d=r.data||{};add('AI function','pass','Deployed and reachable.');add('OpenAI API key',d.keyConfigured?'pass':'fail',d.keyConfigured?'Secret OPENAI_API_KEY is set (value never shown).':'Secret OPENAI_API_KEY is not set. Run: supabase secrets set OPENAI_API_KEY=...');add('AI usage limits table',d.usageTable?'pass':'fail',d.usageTable?'Found.':'Missing — run supabase/migrations (02 and 03).')}}catch(e){add('AI function','warn','Could not reach the function.')}}
  return out}};
function sbBanner(t){const b=document.createElement('div');b.setAttribute('role','alert');b.style.cssText='position:fixed;top:0;left:0;right:0;z-index:99;background:#8f2f2f;color:#fff;padding:10px 16px;font:14px Inter,sans-serif;text-align:center';b.textContent=t;document.body.prepend(b)}
window.addEventListener('load',()=>{if(SBINFO.problem)sbBanner(SBINFO.problem);SBCheck.log()});
window.cliffhangerCheck=()=>SBCheck.run().then(r=>{console.table(r);return r});
function sbSettingsCard(){const g=document.querySelector('#view .grid');if(!g)return;
 g.insertAdjacentHTML('beforeend',`<div class="card" id="sbcard"><h3>Backend connection</h3><p class="mut" id="sb_sum">${SBINFO.mode==='cloud'?`Connected to <b>${esc(SBINFO.host)}</b> · key: ${esc(SBINFO.keyType)}`:`Local mode — ${esc(SBINFO.reason)}. Data stays in this browser.`}</p><button class="btn" id="sb_run">Run connection check</button><div id="sb_out" style="margin-top:12px" aria-live="polite"></div></div>`);
 $('#sb_run').onclick=async()=>{const o=$('#sb_out');o.innerHTML='<span class="mut">Checking…</span>';const r=await SBCheck.run();o.innerHTML=r.map(x=>`<div class="kv"><span>${{pass:'✅',warn:'⚠️',fail:'❌'}[x.status]||'•'} ${esc(x.name)}</span><span class="mut" style="text-align:right">${esc(x.detail)}</span></div>`).join('')}}
