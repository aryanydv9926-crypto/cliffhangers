// Local mode: same API subset as supabase-js, stored in this browser (used when config.js has no real keys)
function localSB(){
const K='sv_db',U='sv_users',SS='sv_sess',L=k=>JSON.parse(localStorage.getItem(k)||'null'),W=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
const uid=()=>L(SS)?.user.id;
const DEF={projects:{type:'Movie',status:'Draft'},documents:{title:'Untitled',content:'',word_count:0},ideas:{favourite:false}};
const REL={projects:['episodes','documents','characters','scenes','dialogues','notes','ideas'].map(c=>[c,'project_id',c==='ideas'?'null':'del']),episodes:[['documents','episode_id','del'],['scenes','episode_id','null']]};
function cascade(D,t,id){(REL[t]||[]).forEach(([c,col,m])=>{const rows=(D[c]||[]).filter(r=>r[col]===id);
 if(m==='del'){rows.forEach(r=>cascade(D,c,r.id));D[c]=(D[c]||[]).filter(r=>!rows.includes(r))}else rows.forEach(r=>r[col]=null)})}
function Q(t){let op='select',pay,f=[],ord,lim,single=false;
 const b={select(){return b},insert(o){op='insert';pay=o;return b},update(o){op='update';pay=o;return b},delete(){op='delete';return b},
  eq(c,v){f.push(r=>r[c]==v);return b},is(c,v){f.push(r=>(r[c]??null)===v);return b},not(c,_,v){f.push(r=>(r[c]??null)!==v);return b},
  or(s){const ps=s.split(',').map(x=>{const [c,,...v]=x.split('.');return [c,v.join('.').replace(/%/g,'').toLowerCase()]});f.push(r=>ps.some(([c,v])=>String(r[c]??'').toLowerCase().includes(v)));return b},
  in(c,a){f.push(r=>a.includes(r[c]));return b},order(c,o){ord=[c,o?.ascending!==false];return b},limit(n){lim=n;return b},single(){single=true;return b},
  then(res,rej){try{res(run())}catch(e){res({data:null,error:{message:e.message}})}}};
 function run(){const D=L(K)||{};D[t]=D[t]||[];const all=D[t],u=uid(),now=new Date().toISOString(),m=r=>f.every(x=>x(r));let d;
  if(op==='insert'){d={id:crypto.randomUUID(),user_id:u,created_at:now,updated_at:now,...DEF[t],...pay};all.push(d);W(K,D);return {data:single?d:[d],error:null}}
  const x=all.filter(r=>r.user_id===u&&m(r));
  if(op==='update'){x.forEach(r=>Object.assign(r,pay,{updated_at:now}));W(K,D);d=x}
  else if(op==='delete'){x.forEach(r=>cascade(D,t,r.id));D[t]=all.filter(r=>!x.includes(r));W(K,D);d=x}
  else d=x;
  if(ord)d=[...d].sort((a,c)=>((a[ord[0]]??'')>(c[ord[0]]??'')?1:-1)*(ord[1]?1:-1));
  if(lim)d=d.slice(0,lim);
  if(single){if(!d[0])return {data:null,error:{message:'Not found'}};d=d[0]}
  return {data:d,error:null}}
 return b}
const sess=u=>{const s={user:{id:u.id,email:u.email,user_metadata:u.meta||{},created_at:u.created_at}};W(SS,s);return {data:{session:s},error:null}};
return {__local:true,functions:{async invoke(){return {data:null,error:{message:'AI needs the Supabase backend (local mode has no secure server).'}}}},from:Q,
 auth:{async getSession(){return {data:{session:L(SS)}}},
  async signInWithPassword({email,password}){const u=(L(U)||[]).find(x=>x.email===email&&x.pw===password);return u?sess(u):{data:{},error:{message:'Wrong email or password'}}},
  async signUp({email,password}){const us=L(U)||[];if(!email||password.length<6)return {data:{},error:{message:'Enter an email and a password of 6+ characters'}};if(us.some(x=>x.email===email))return {data:{},error:{message:'Account already exists'}};const u={id:crypto.randomUUID(),email,pw:password,created_at:new Date().toISOString()};us.push(u);W(U,us);return sess(u)},
  async updateUser({data}){const s=L(SS),us=L(U)||[],u=us.find(x=>x.id===s.user.id);u.meta={...(u.meta||{}),...data};W(U,us);s.user.user_metadata=u.meta;W(SS,s);return {data:{user:s.user},error:null}},
  async signOut(){localStorage.removeItem(SS);return {}},onAuthStateChange(){}},
 storage:{from:()=>({async upload(p,file){const url=await new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.readAsDataURL(file)});const m=L('sv_files')||{};m[p]=url;W('sv_files',m);return {error:null}},getPublicUrl:p=>({data:{publicUrl:(L('sv_files')||{})[p]}})})}}}
