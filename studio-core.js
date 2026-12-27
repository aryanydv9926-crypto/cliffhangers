// Cliffhanger writing core: pure functions (no DOM) so they can be unit-tested. Exposed as window.SVC / module.exports.
(function(root){
// Unambiguous Roman-Hindi words (words that are also common English words are deliberately left out).
const HIN=new Set(('hai hain hoon hun tha thi the_ thin ka ki ke ko se mein mai mera meri mere mujhe mujhko tum tumhara tumhari tera teri tere hum humara hamara hamare aap aapka aapki apna apni apne woh wo yeh ye kya kyun kyu kaise kab kahan kaha kaun kitna kitni kitne nahi nahin nhi bhi toh aur lekin magar kyunki isliye phir abhi kal aaj parso jab agar bahut bohot thoda thodi zyada kuch koi sab sabhi kabhi hamesha kaam ghar dost yaar bhai behen maa papa sahi galat accha acha theek thik chalo chal jao jaao aao aaja gaya gya gyi gayi gaye gye aaya aayi aaye kiya kiye karo karna karta karti karte raha rahi rahe rehna hota hoti hote hua hui hue dekha dekhna bola bolna kehna suna sunna samajh samjha mila mili mile waha wahan yaha yahan idhar udhar upar neeche andar bahar saath liye wala wali wale baad pehle sirf lagta lagti laga lagi dil pyaar pyar zindagi duniya raat subah shaam paisa kahani naam baat haan sach jhooth bilkul shayad zaroor ek do_ teen char paanch bhaiya didi beta beti chahiye chahta chahti pata matlab mushkil asaan jaldi dheere sapna sapne ghabra pagal bekar mast lagta kaisa kaisi kaise tumhe humein unhe usne maine tumne humne usko unko isko inka unka iska uska yahi wahi yaar').split(/\s+/).filter(w=>!w.endsWith('_')));
const DEV=/[\u0900-\u097F]/g,LAT=/[A-Za-z]/g;
function detectLang(s){const d=(s.match(DEV)||[]).length,l=(s.match(LAT)||[]).length;if(!d&&!l)return 'none';
 if(d&&!l)return 'hindi';if(d&&l)return 'mixed';
 const w=(s.toLowerCase().match(/[a-z']+/g)||[]);let h=0;for(const x of w)if(HIN.has(x))h++;
 return h>=2&&h/w.length>=.18||h>=1&&h/w.length>=.5?'hinglish':'english'}
const ABBR=/(?:^|\s)(?:mr|mrs|ms|dr|st|vs|etc|e\.g|i\.e|prof|sr|jr|no)$/i;
function splitSentences(text){const out=[];let st=0;const n=text.length;
 for(let i=0;i<n;i++){const c=text[i];if('.!?।'.includes(c)){let j=i;while(j+1<n&&'.!?।'.includes(text[j+1]))j++;let k=j+1;while(k<n&&'"\'”’)]'.includes(text[k]))k++;
   if(k>=n||/\s/.test(text[k])){const before=text.slice(st,i);if(c==='.'&&(ABBR.test(before)||/\b[A-Z]$/.test(before)&&j===i))continue;
    push(st,k);st=k;i=k-1}}}
 if(st<n)push(st,n);
 function push(a,b){let s=a,e=b;while(s<e&&/\s/.test(text[s]))s++;while(e>s&&/\s/.test(text[e-1]))e--;if(e>s)out.push({text:text.slice(s,e),start:s,end:e})}
 return out}
const CONTR={dont:"don't",cant:"can't",wont:"won't",doesnt:"doesn't",didnt:"didn't",isnt:"isn't",arent:"aren't",wasnt:"wasn't",werent:"weren't",hasnt:"hasn't",havent:"haven't",hadnt:"hadn't",couldnt:"couldn't",wouldnt:"wouldn't",shouldnt:"shouldn't",im:"I'm",ive:"I've",youre:"you're",theyre:"they're",thats:"that's",whats:"what's",hes:"he's",shes:"she's"};
const MISS={recieve:'receive',recieved:'received',definately:'definitely',definatly:'definitely',seperate:'separate',occured:'occurred',occurence:'occurrence',untill:'until',wich:'which',teh:'the',adress:'address',begining:'beginning',beleive:'believe',comming:'coming',goverment:'government',enviroment:'environment',tommorow:'tomorrow',tomorow:'tomorrow',freind:'friend',freinds:'friends',wierd:'weird',arguement:'argument',alot:'a lot',truely:'truly',foriegn:'foreign',neccessary:'necessary',necesary:'necessary',accomodate:'accommodate',occassion:'occasion',calender:'calendar',existance:'existence',independant:'independent',publically:'publicly',refered:'referred',relevent:'relevant',succesful:'successful',successfull:'successful',tounge:'tongue',writting:'writing',wether:'whether',thier:'their',becuase:'because',becasue:'because',beacuse:'because',shoudl:'should',woudl:'would',coudl:'could',peice:'piece',beutiful:'beautiful',beatiful:'beautiful',intresting:'interesting',interesing:'interesting',diffrent:'different',diffirent:'different',probly:'probably',probaly:'probably',realy:'really',realize_:'',sence:'sense',swiming:'swimming',tryed:'tried',unfortunatly:'unfortunately',usally:'usually',wanna_:'',wellcome:'welcome',whith:'with',wiht:'with',yeild:'yield',knowlege:'knowledge',langauge:'language',lenght:'length',libary:'library',mesage:'message',millenium:'millennium',mispell:'misspell',noticable:'noticeable',persue:'pursue',posible:'possible',potatos:'potatoes',prefered:'preferred',priviledge:'privilege',reccomend:'recommend',recomend:'recommend',rember:'remember',remeber:'remember',resistence:'resistance',responsability:'responsibility',rythm:'rhythm',scedule:'schedule',secratary:'secretary',sieze:'seize',similiar:'similar',sincerly:'sincerely',strenght:'strength',suprise:'surprise',surprize:'surprise',tecnology:'technology',temperture:'temperature',tendancy:'tendency',thourough:'thorough',threshhold:'threshold',tyrany:'tyranny',vaccum:'vacuum',visable:'visible',wensday:'Wednesday',wich_:'',writen:'written'};
Object.keys(MISS).forEach(k=>{if(k.endsWith('_'))delete MISS[k]});
const HVAR={mai:['main',"'main' is the usual Roman-Hindi spelling (मैं)."],gya:['gaya',"'gaya' is the usual Roman-Hindi spelling."],gyi:['gayi',"'gayi' is the usual Roman-Hindi spelling."],gye:['gaye',"'gaye' is the usual Roman-Hindi spelling."],waha:['wahan',"'wahan' (there) is the usual spelling."],yaha:['yahan',"'yahan' (here) is the usual spelling."],nhi:['nahi',"'nahi' is the usual spelling (SMS style 'nhi' is informal)."],kyu:['kyun',"'kyun' (why) is the usual spelling."]};
const VERBS='knows|goes|says|wants|likes|has|does|takes|makes|comes|thinks|sees|gets|needs|feels|looks|tells';
const BASE={knows:'know',goes:'go',says:'say',wants:'want',likes:'like',has:'have',does:'do',takes:'take',makes:'make',comes:'come',thinks:'think',sees:'see',gets:'get',needs:'need',feels:'feel',looks:'look',tells:'tell'};
const UVOW=/^(user|users|used|useful|unique|uniform|university|unit|united|union|universe|universal|one|once|european|usual|usually|utility|uranium|usage)$/i,HCONS=/^(hour|hours|honest|honour|honor|heir|heiress)$/i;
const cap=w=>w?w[0].toUpperCase()+w.slice(1):w,keepCase=(orig,r)=>orig[0]===orig[0].toUpperCase()&&orig[0]!==orig[0].toLowerCase()?cap(r):r;
const WH=/^(what|why|how|when|where|who|whom|whose|which|kya|kyun|kyu|kaise|kaisa|kaisi|kab|kahan|kaun|kitna|kitni|kitne)$/i;
function isScreenLine(t){const s=t.trim();return /^(INT|EXT|INT\.?\/EXT|I\/E)[. ]/i.test(s)&&s===s.toUpperCase()||/^\(.*\)$/.test(s)||s.length>1&&s===s.toUpperCase()&&/[A-Z]/.test(s)||/^(CUT|DISSOLVE|FADE|SMASH|MATCH)\b.*:?$/.test(s)}
function localCheck(text,o={}){const out=[],pref=o.pref||'auto',sp=!!o.screenplay;
 if(!text||!text.trim())return out;if(sp&&isScreenLine(text)&&!/[a-z]/.test(text))return out;if(sp&&/^\(.*\)$/.test(text.trim()))return out;
 const sents=splitSentences(text),langOf=p=>{const s=sents.find(x=>p>=x.start&&p<x.end)||sents[sents.length-1];let l=detectLang(s?s.text:text);if(l==='english'||l==='hinglish'){if(pref==='english')l='english';else if(pref==='hinglish')l='hinglish'}return l};
 const add=(kind,start,end,replacement,explanation,rule,lang)=>out.push({kind,start,end,quote:text.slice(start,end),replacement,explanation,rule,lang:lang||langOf(start),src:'local'});
 // repeated words (all languages)
 for(const m of text.matchAll(/(^|[^\p{L}\p{M}\p{N}'’])(\p{L}[\p{L}\p{M}'’]*)(\s+)\2(?![\p{L}\p{M}\p{N}'’])/giu)){const w=m[2].toLowerCase();if(/^(had|that|very|so|bye|no|ha|haan|nahi|hai)$/i.test(w))continue;const s=m.index+m[1].length;add('repeated',s,s+m[2].length*2+m[3].length,m[2],`The word "${m[2]}" is repeated.`,'repeat')}
 // sentence-start capitalisation + end punctuation
 sents.forEach((s,idx)=>{const l=detectLang(s.text),first=s.text.match(/^[("'“‘\[]*([A-Za-z][A-Za-z'’]*)/);
  if(!sp&&first&&(l==='english'||l==='hinglish'||l==='mixed')&&/^[a-z]/.test(first[1])&&!/^[a-z][A-Z]/.test(first[1])&&!/^(e\.g|i\.e)/.test(s.text)){const st=s.start+s.text.indexOf(first[1]);add('grammar',st,st+first[1].length,cap(first[1]),'A sentence should start with a capital letter.','cap',l)}
  if(idx===sents.length-1&&!/[.!?।…"'”’)\]:]$/.test(s.text)){const ws=s.text.match(/[\p{L}\p{M}\p{N}'’]+/gu)||[];
   if(ws.length>=4&&!(sp&&isScreenLine(s.text))&&!/[:;]$/.test(s.text)){const dev=/[\u0900-\u097F]$/.test(s.text),q=WH.test(ws[0])&&!dev,end=s.end,lm=s.text.match(/[\p{L}\p{M}\p{N}'’]+$/u);if(lm){const st=end-lm[0].length;add('punctuation',st,end,lm[0]+(dev?'।':q?'?':'.'),'This sentence has no ending punctuation.','endpunct',l)}}}});
 for(const m of text.matchAll(/(^|[\s(“"'])(i)(?=[\s,.!?;:')”"]|$)/g)){const s=m.index+m[1].length;if(langOf(s)==='english')add('grammar',s,s+1,'I',"The pronoun 'I' is always capitalised.",'i')}
 for(const m of text.matchAll(/\b[A-Za-z']+\b/g)){const w=m[0],lw=w.toLowerCase(),l=langOf(m.index);if(l!=='english')continue;
  if(CONTR[lw]&&!(lw==='im'&&/^[A-Z]/.test(w)&&false))add('spelling',m.index,m.index+w.length,keepCase(w,CONTR[lw]),`Missing apostrophe: "${CONTR[lw]}".`,'contr');
  else if(MISS[lw])add('spelling',m.index,m.index+w.length,keepCase(w,MISS[lw]),`"${w}" is a common misspelling of "${MISS[lw]}".`,'miss')}
 for(const m of text.matchAll(/\b[A-Za-z']+\b/g)){const lw=m[0].toLowerCase();if(HVAR[lw]&&langOf(m.index)==='hinglish')add('style',m.index,m.index+m[0].length,keepCase(m[0],HVAR[lw][0]),HVAR[lw][1]+' Both are understood — use one consistently.','hvar','hinglish')}
 // verb agreement / articles (English only)
 const en=(re,fn)=>{for(const m of text.matchAll(re)){if(langOf(m.index)!=='english')continue;fn(m)}};
 en(new RegExp(`\\b(he|she|it)\\s+(?:don't|dont)\\s+(${VERBS})\\b`,'gi'),m=>add('grammar',m.index,m.index+m[0].length,`${m[1]} doesn't ${BASE[m[2].toLowerCase()]}`,"With 'he/she/it' use \"doesn't\", and the verb after it stays in its base form.",'v1'));
 en(new RegExp(`\\b(don't|doesn't|didn't|can't|won't|couldn't|wouldn't|shouldn't)\\s+(${VERBS})\\b`,'gi'),m=>add('grammar',m.index,m.index+m[0].length,`${m[1]} ${BASE[m[2].toLowerCase()]}`,`After "${m[1]}" the verb stays in its base form.`,'v2'));
 en(/\b(he|she|it)\s+(don't|dont)\b/gi,m=>add('grammar',m.index,m.index+m[0].length,`${m[1]} doesn't`,"With 'he/she/it' use \"doesn't\".",'v3'));
 en(/\b(I|you|we|they)\s+doesn't\b/gi,m=>add('grammar',m.index,m.index+m[0].length,`${m[1]} don't`,`With "${m[1]}" use "don't".`,'v4'));
 en(/\b(we|you|they)\s+was\b/gi,m=>add('grammar',m.index,m.index+m[0].length,`${m[1]} were`,`With "${m[1]}" use "were".`,'v5'));
 en(/\b(he|she|it)\s+have\b(?!\s+been)/gi,m=>add('grammar',m.index,m.index+m[0].length,`${m[1]} has`,`With "${m[1]}" use "has".`,'v6'));
 en(/\b(he|she|it)\s+are\b/gi,m=>add('grammar',m.index,m.index+m[0].length,`${m[1]} is`,`With "${m[1]}" use "is".`,'v7'));
 en(/\b(they|we|you)\s+is\b/gi,m=>add('grammar',m.index,m.index+m[0].length,`${m[1]} are`,`With "${m[1]}" use "are".`,'v8'));
 en(/\bI\s+is\b/g,m=>add('grammar',m.index,m.index+m[0].length,'I am','Use "I am".','v9'));
 en(/\b(a)\s+([aeiou][a-z]*)\b/gi,m=>{if(!UVOW.test(m[2]))add('grammar',m.index,m.index+m[0].length,`${m[1]==='A'?'An':'an'} ${m[2]}`,`Use "an" before a vowel sound.`,'art')});
 en(/\b(an)\s+([b-df-hj-np-tv-z][a-z]*)\b/gi,m=>{if(!HCONS.test(m[2])&&!/^[A-Z]{2,}$/.test(m[2]))add('grammar',m.index,m.index+m[0].length,`${m[1]==='An'?'A':'a'} ${m[2]}`,`Use "a" before a consonant sound.`,'art2')});
 // punctuation spacing
 for(const m of text.matchAll(/(\S)(\s+)([,;:!?])(?=\s|$)/g))add('punctuation',m.index+1,m.index+1+m[2].length+1,m[3],'Remove the space before the punctuation mark.','spc');
 for(const m of text.matchAll(/(\p{L})([,;])(\p{L})/gu))add('punctuation',m.index+1,m.index+2,m[2]+' ','Add a space after the punctuation mark.','spc2');
 for(const m of text.matchAll(/([a-z])([.!?])([A-Z][a-z])/g)){if(/\b(e\.g|i\.e)$/i.test(text.slice(0,m.index+2)))continue;add('punctuation',m.index+1,m.index+2,m[2]+' ','Add a space after the full stop.','spc3')}
 for(const m of text.matchAll(/[,;]{2,}/g))add('punctuation',m.index,m.index+m[0].length,m[0][0],'Doubled punctuation.','dbl');
 for(const m of text.matchAll(/(?<!\.)\.\.(?!\.)/g))add('punctuation',m.index,m.index+2,'.','Two dots: use one full stop, or three for an ellipsis.','dots');
 return resolve(out)}
function resolve(is){is.sort((a,b)=>a.start-b.start||(b.end-b.start)-(a.end-a.start));const out=[];let last=-1;for(const i of is){if(i.start>=last){out.push(i);last=i.end}}return out}
const CAT={spelling:'spelling',grammar:'grammar',punctuation:'punctuation',word_usage:'word_usage',style:'style',voice:'style',emotion:'style',clarity:'style',repeated:'repeated'};
const catOf=k=>CAT[k]||'style',colOf=k=>({spelling:'spell',grammar:'grammar',punctuation:'grammar',word_usage:'grammar'}[catOf(k)]||'style');
function normalizeAi(text,issues,max=15){const used=[],out=[];for(const i of issues||[]){if(!i||typeof i.quote!=='string'||!i.quote.trim())continue;
  const rep=typeof i.replacement==='string'?i.replacement:null;if(rep!==null&&rep===i.quote)continue;
  let from=0,idx=-1;while((idx=text.indexOf(i.quote,from))>=0){if(!used.some(u=>idx<u[1]&&idx+i.quote.length>u[0]))break;from=idx+1}
  if(idx<0)continue;used.push([idx,idx+i.quote.length]);
  out.push({kind:CAT[i.kind]?i.kind:'style',start:idx,end:idx+i.quote.length,quote:i.quote,replacement:rep,explanation:String(i.explanation||'').slice(0,400),lang:i.lang||'',src:'ai',rule:'ai'});if(out.length>=max)break}
 return resolve(out)}
const STOP=new Set('the and that this with from have for was were are not you your his her she him they them their there then than what when where which would could should about into over after before been being just like very more some such only also because while these those into out its our but can will had has did does'.split(' '));
function repeatStats(text){const m=new Map();for(const w of text.toLowerCase().match(/\p{L}[\p{L}\p{M}'’]{3,}/gu)||[])if(!STOP.has(w)&&!HIN.has(w))m.set(w,(m.get(w)||0)+1);return [...m].filter(x=>x[1]>=3).sort((a,b)=>b[1]-a[1]).slice(0,8)}
function syl(w){w=w.toLowerCase().replace(/[^a-z]/g,'');if(!w)return 0;if(w.length<=3)return 1;w=w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/,'').replace(/^y/,'');const m=w.match(/[aeiouy]{1,2}/g);return Math.max(1,m?m.length:1)}
function readability(text){const ws=text.match(/\p{L}[\p{L}\p{M}'’]*/gu)||[],ss=splitSentences(text),W=ws.length,S=Math.max(1,ss.length),sy=ws.reduce((a,w)=>a+syl(w),0);
 const langs={english:0,hinglish:0,hindi:0,mixed:0};ss.forEach(s=>{const l=detectLang(s.text);if(langs[l]!==undefined)langs[l]++});
 const fre=W?206.835-1.015*(W/S)-84.6*(sy/W):0,grade=W?.39*(W/S)+11.8*(sy/W)-15.59:0;
 return {words:W,sentences:ss.length,chars:text.length,avgLen:W?+(W/S).toFixed(1):0,fre:+fre.toFixed(0),grade:+Math.max(0,grade).toFixed(1),long:ss.filter(s=>(s.text.match(/\p{L}[\p{L}\p{M}]*/gu)||[]).length>30).length,langs,
  label:fre>=80?'Very easy':fre>=60?'Easy / plain':fre>=50?'Fairly difficult':fre>=30?'Difficult':'Very difficult'}}
// ---- voice commands ----
const CMDS={'new paragraph':'para','new line':'line','full stop':'.','comma':',','question mark':'?','exclamation mark':'!','exclamation point':'!','delete last sentence':'delsent','stop listening':'stop',
 'नया पैराग्राफ':'para','नया अनुच्छेद':'para','पूर्ण विराम':'।','अल्पविराम':',','प्रश्न चिह्न':'?','अंतिम वाक्य हटाओ':'delsent','आखिरी वाक्य हटाओ':'delsent','सुनना बंद करो':'stop',
 'naya paragraph':'para','nayi line':'line','poorn viram':'.','purn viram':'.','alp viram':',','alpviram':',','last sentence hatao':'delsent','aakhri sentence hatao':'delsent','sunna band karo':'stop'};
const CMDRE=new RegExp('(?<![\\p{L}\\p{N}])('+Object.keys(CMDS).sort((a,b)=>b.length-a.length).map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+')(?![\\p{L}\\p{N}])','giu');
function parseVoice(t,commands=true){t=String(t||'').trim();if(!commands)return t?[{t:'text',v:t}]:[];const ops=[];let last=0;
 for(const m of t.matchAll(CMDRE)){const seg=t.slice(last,m.index).trim();if(seg)ops.push({t:'text',v:seg});ops.push({t:'cmd',v:CMDS[m[1].toLowerCase()]||CMDS[m[1]]});last=m.index+m[0].length}
 const tail=t.slice(last).trim();if(tail)ops.push({t:'text',v:tail});return ops}
function fmtVoice(text,before,lang){text=text.trim();if(!text)return '';const nb=!before||/\n$/.test(before),sentStart=nb||/[.!?।]["'”’)]*\s*$/.test(before);
 if(sentStart&&lang!=='hindi')text=text.replace(/^[a-z]/,c=>c.toUpperCase());
 const need=before&&!/[\s(\[“"'‘]$/.test(before);return (need?' ':'')+text}
function lastSentenceStart(before){let e=before.length;while(e>0&&/[\s.!?।]/.test(before[e-1]))e--;if(e<=0)return 0;let i=e-1;for(;i>=0;i--){if('.!?।'.includes(before[i])&&(i+1>=before.length||/\s/.test(before[i+1])))break}return i<0?0:i+1+((before.slice(i+1).match(/^\s*/)||[''])[0].length)}
const api={detectLang,splitSentences,localCheck,resolve,normalizeAi,catOf,colOf,repeatStats,readability,parseVoice,fmtVoice,lastSentenceStart,HIN,CMDS};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SVC=api;
})(typeof window!=='undefined'?window:globalThis);
