// Idle Dex - mini serveur (aucune dépendance). Sert le jeu ET le classement/amis/chat/boss monde.
// Lancer : node server.js   (variables : PORT, DATA_FILE, ALLOWED_ORIGIN, STATIC_DIR, ADMIN_UIDS)
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=+process.env.PORT||3000,DATA=process.env.DATA_FILE||path.join(__dirname,'data.json');
const ORIGIN=process.env.ALLOWED_ORIGIN||'*',STATIC=process.env.STATIC_DIR||path.join(__dirname,'..');
const ID=/^[A-Za-z0-9_-]{6,64}$/;
const COLS={lb:1,fr:1,chat:1,wb:1,pvp:1,twr:1,gld:1,glm:1,adm:1},ADMIN_KEY=process.env.ADMIN_KEY||'',ADMIN_UIDS=new Set((process.env.ADMIN_UIDS||'').split(',').map(x=>x.trim()).filter(x=>ID.test(x))),ADM_SESS=new Map(),MAXSAVE=4000000,MAXDOC=16384,MAXDOCS=50000;
/*CENSOR_BEGIN*/
function pidCensor(t){
 if(typeof t!="string"||!t)return t;
 const SQ=s=>s.replace(/(.)\1+/g,"$1");
 const NORM=s=>SQ(s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[@4]/g,"a").replace(/3|€/g,"e").replace(/[1!|]/g,"i").replace(/0/g,"o").replace(/[5$]/g,"s").replace(/7/g,"t").replace(/[^a-z]/g,""));
 const W=a=>new Set(a.split(" ").map(SQ));
 const EXACT=W("con cons conne connes cul culs bite bites tg ftg ntm fdp pd pds pede pedes pedale pedales tapette tapettes tarlouze fiotte gouine gouines pute putes ptn ptns pttn pttns nsm tmtc tgl salo encule enculee encules enculer enculez bz bzz nik niker stfu fck fuk kys kms gtfo wtf nazi nazis heil negre negres negresse negro negros nga ngr niak niaks niaque bicot bicots bicote bougnoule bougnoules youpin youpins youpine feuj crouille crouilles bamboula rebeu renoi retard retarde retards retardee mongol mongols mongole attarde attardee triso trisos debile slut sluts whore whores cunt cunts dick dickhead fag fags faggot faggots bastard bastards asshole assholes shit shits merde merdes batard batards batarde bitch bitches chintok chintoks chleuh sidaique vtff");
 const PRE=["nique","niqu","fuck","bitch","nigg","salop","connard","connass","conasse","petass","pouffi","batard","trouduc","putain","encul","branl","merd","negro","bougnoul","enfoire","tarlouz","pedal"].map(SQ);
 const STEM=["connard","salope","encule","fuck","bitch","nigga","nigger","bougnoul","negresse","chintok","enfoire","trouduc","putain","tarlouze","nique"].map(SQ).filter(x=>x.length>=6);
 const RACE=W("arabe arabes noir noire noirs noires blanc blanche juif juive juifs juives negre negres asiat asiatique chinois chinoise musulman musulmane rebeu renoi gitan gitane gitans turc turque");
 const SAL=W("sale sales sal sal salle sacre");
 const bad=n=>{if(!n||n.length<2)return false;if(EXACT.has(n))return true;for(const p of PRE)if(p.length>=4&&n.startsWith(p))return true;for(const s of STEM)if(n.includes(s))return true;return false};
 // liens
 let o=t.replace(/(?:https?:\/\/|ftp:\/\/|www\.)\S*/gi,"***")
  .replace(/\b(?:discord|dsc|disc0rd)\s*\.?\s*(?:gg|com|me)\b[\s\/]*\S*/gi,"***")
  .replace(/\b[a-z0-9-]+(?:\s*(?:\.|\(\s*\.\s*\)|\[\s*\.\s*\]|\bpoint\b|\bdot\b)\s*)(?:com|fr|net|org|io|gg|me|xyz|tk|ru|co|be|ly|tv|app|dev|info|gl|to|cc|ws|ch|de|uk|us|eu|biz|shop|site|online|link|click|top|club|live|pro|cn|jp|ml|ga|cf|gq|su)\b(?:\/\S*)?/gi,"***")
  .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g,"***")
  .replace(/\S+@\S+\.\S+/g,"***")
  .replace(/\b(?:t\.me|bit\.ly|tinyurl)\S*/gi,"***");
 const parts=o.split(/(\s+)/),idx=[];
 for(let i=0;i<parts.length;i++)if(!/^\s*$/.test(parts[i]))idx.push(i);
 const hit=new Set();
 for(let k=0;k<idx.length;k++){
  const raw=parts[idx[k]],n=NORM(raw);
  if(raw=="1488"||/^n[i1!|]+g{2,}[ae4]/i.test(raw.replace(/[^a-z0-9!|]/gi,""))||bad(n))hit.add(idx[k]);
  if(RACE.has(n)&&k>0&&SAL.has(NORM(parts[idx[k-1]]))){hit.add(idx[k]);hit.add(idx[k-1])}
 }
 // lettres espacees : "c o n n a r d"
 for(let k=0;k<idx.length;){
  let j=k;while(j<idx.length&&NORM(parts[idx[j]]).length==1&&parts[idx[j]].length<=2)j++;
  if(j-k>=3){const n=idx.slice(k,j).map(i=>NORM(parts[i])).join("");if(bad(SQ(n)))for(let q=k;q<j;q++)hit.add(idx[q]);k=j}else k++}
 hit.forEach(i=>{parts[i]="*".repeat(Math.max(3,Math.min(parts[i].length,8)))});
 return parts.join("");
}
/*CENSOR_END*/
const CHAT_RESET=1;
let db={};try{db=JSON.parse(fs.readFileSync(DATA,'utf8'))}catch(e){db={}}
for(const c in COLS)db[c]=db[c]||{};
db.acc=db.acc||{};
db.meta=db.meta||{};
var resetChat=0;if(db.meta.chatReset!==CHAT_RESET){db.chat={};db.meta.chatReset=CHAT_RESET;resetChat=1}
const RANK_RESET=1;
if(db.meta.rankReset!==RANK_RESET){ // remise a zero unique : etages (lb.bf), JCJ, Tower, XP de guilde ; Pokedex et chromatiques intacts
 for(const k in db.lb){if(db.lb[k]&&typeof db.lb[k]=='object')db.lb[k].bf=0}
 db.pvp={};db.twr={};
 for(const k in db.glm){if(db.glm[k]&&typeof db.glm[k]=='object')db.glm[k].gx=0}
 db.meta.rankReset=RANK_RESET;resetChat=1}
if(db.meta.floorReset!==1){ // remise a zero unique des SEULS etages du classement (apres la hausse de difficulte) : chaque joueur remonte a son etage actuel a sa prochaine connexion
 for(const k in db.lb){if(db.lb[k]&&typeof db.lb[k]=='object')db.lb[k].bf=0;if(db.lb[k]&&db.lb[k].d&&typeof db.lb[k].d=='object')db.lb[k].d.bf=0}
 db.meta.floorReset=1}
/* remise a zero generale (nouvelle epoque EP) : copie de securite puis tout est efface, sauf les identifiants de compte (pseudo, mot de passe, Google/Discord)
   et les bannis. Les jeux a jour envoient ep=EP ; les anciennes versions encore ouvertes sont refusees pour ne rien recreer. */
const EP='r3',FULL_RESET=2;
if(db.meta.fullReset!==FULL_RESET){
 try{if(fs.existsSync(DATA))fs.copyFileSync(DATA,DATA+'.avant-reset-'+FULL_RESET)}catch(e){console.error('backup',e.message)}
 for(const c in COLS)db[c]={};
 db.dm={};
 const fl={};for(const k in (db.flag||{})){if(db.flag[k]&&db.flag[k].m)fl[k]={m:1,s:[],l:[],t:db.flag[k].t||0}}db.flag=fl;
 for(const k in db.acc){const a=db.acc[k];if(!(typeof a.save=='string'&&a.save.includes('"ep":"'+EP+'"'))){a.save='';a.t=0}}
 db.meta.fullReset=FULL_RESET;db.meta.chatReset=CHAT_RESET;db.meta.rankReset=RANK_RESET;resetChat=1;console.log('Remise a zero generale effectuee')}
const epOk=d=>!!d&&d.ep===EP,svOk=sv=>typeof sv=='string'&&sv.includes('"ep":"'+EP+'"');
const pwh=(pw,salt)=>crypto.scryptSync(String(pw),salt,32).toString('hex');
const NAME=/^[\p{L}\p{N}_ -]{2,16}$/u;
/* copies de secours : 4 versions par joueur (une toutes les 10 min au plus), dans <dossier des données>/snap */
const SNAPDIR=path.join(path.dirname(DATA),'snap'),SNAPN=4,SNAPGAP=10*60*1000;
const snapId=u=>String(u||'').replace(/[^A-Za-z0-9_-]/g,'').slice(0,64);
const snapProg=t=>{try{const o=JSON.parse(t);return[(o.st|0),+o.caps||0,+o.ko||0]}catch(e){return null}};
const snapList=u=>{const id=snapId(u),r=[];if(!id)return r;for(let i=0;i<SNAPN;i++){const f=path.join(SNAPDIR,id+'.'+i+'.json');try{const m=fs.statSync(f).mtimeMs;r.push({slot:i,f,t:m})}catch(e){r.push({slot:i,f,t:0})}}return r};
const snapMaybe=(u,save)=>{try{const id=snapId(u);if(!id||typeof save!='string'||!save)return;const L=snapList(u),newest=L.reduce((a,b)=>b.t>a.t?b:a),n=Date.now();if(n-newest.t<SNAPGAP)return;
 if(newest.t){const a=snapProg(save),b=snapProg(fs.readFileSync(newest.f,'utf8'));if(a&&b&&(a[0]<b[0]||a[1]<b[1]*.8)){if(n-(snapWarn.get(id)||0)>36e5){snapWarn.set(id,n);console.log('SNAP-RECUL',id,'prestiges',b[0],'->',a[0],'captures',b[1],'->',a[1],'(copie non remplacee)')}return}}
 const old=L.reduce((a,b)=>b.t<a.t?b:a);fs.mkdirSync(SNAPDIR,{recursive:true});fs.writeFile(old.f,save,e=>{if(e)console.error('snap',e.message)})}catch(e){console.error('snap',e.message)}};
const snapWarn=new Map();
let dirty=resetChat;const flush=()=>{if(!dirty)return;dirty=0;try{fs.writeFileSync(DATA+'.tmp',JSON.stringify(db));fs.renameSync(DATA+'.tmp',DATA)}catch(e){console.error('save',e.message)}};
setInterval(flush,5000);process.on('SIGTERM',()=>{flush();process.exit(0)});process.on('SIGINT',()=>{flush();process.exit(0)});
/* guildes vides : supprimees automatiquement (aucun membre, doc inchange depuis 1 h) */

/* ---- messages prives ---- */
db.dm=db.dm||{};
db.sug=Array.isArray(db.sug)?db.sug:[];
if(db.mkt||db.mkd){delete db.mkt;delete db.mkd;dirty=1}
const dmKey=(a,b)=>a<b?a+'.'+b:b+'.'+a,dmLast=new Map();
const dmFr=(a,b)=>{const f=x=>{const o=db.fr[x]&&db.fr[x].d;return o&&Array.isArray(o.f)?o.f:[]};return f(a).includes(b)&&f(b).includes(a)};
setInterval(()=>{try{const n=Date.now();for(const k in db.dm){const m=db.dm[k].m||[];if(!m.length||n-m[m.length-1].t>30*864e5){delete db.dm[k];dirty=1}}}catch(e){console.error('dm',e.message)}},36e5);

const rid=p=>p+crypto.randomBytes(7).toString('hex');
const mkAuth=(uid,tok)=>{uid=String(uid||'');tok=String(tok||'');if(!ID.test(uid)||tok.length<16||tok.length>100)return null;const l=db.lb[uid];return l&&l.h===sha(tok)?uid:null};

/* ---- anti-triche : detection de valeurs impossibles (les joueurs suspects sont masques des classements) ---- */
db.flag=db.flag||{};
let DUC=null;
let CSTC=null;
const hidden=id=>{const f=db.flag[id];return !!f&&!!(f.m||(f.s&&f.s.length)||(f.l&&f.l.length))};
const setFlag=(uid,key,arr)=>{if(!uid)return;const f=db.flag[uid]=db.flag[uid]||{m:0,s:[],l:[],t:0};
 const had=hidden(uid);f[key]=arr;if(arr.length)f.t=Date.now();
 if(!f.m&&!(f.s&&f.s.length)&&!(f.l&&f.l.length))delete db.flag[uid];
 if(arr.length&&!had)console.log('SUSPECT',uid,arr.join(' | '));dirty=1};
/* Seuils de l'anti-triche (réglés le 19/12/2026 : trop de faux positifs chez les gros joueurs)
   - pièces : les récompenses du courrier, du casino, etc. ne passent pas toutes par « gain » : on ne signale que l'absurde.
     29/12/2026 : le calendrier de l'Avent donne à lui seul ~7e15 pièces et les paquets cadeaux encore plus, même à un débutant : seuil 1e17
   - prestige : les codes et packs offrent jusqu'à ~35 M de points
   - mutations : avec les objets et traits de mutation, plus de 50 % des captures peuvent être mutées ; les invocations, raids et le Laboratoire en ajoutent sans capture : on ne signale que plus du double */
const SUS_M=gain=>Math.max(gain*100+5e9,1e17),SUS_P=(st,bf)=>{const k=Math.floor(bf/8);return 300*Math.max(1,st)*Math.max(k*k+4*k,5)+4e7},SUS_MU=caps=>caps*2+5000,
 /* chromatiques / mutés possédés : une mutation passe à toute la famille d'évolution, et la Pension, l'Entraînement, le Laboratoire, les invocations et les codes en donnent sans mutation capturée (29/12/2026 : faux positif, attaques de Faille refusées). On ne signale que l'absurde : presque toute la collection mutée sans presque rien avoir joué */
 SUS_SM=(own,mut,caps,ko)=>own>mut*4+600&&own>(caps+ko)/2;
const susp=sv=>{let G;try{G=JSON.parse(sv)}catch(e){return[]}if(!G||typeof G!='object')return[];
 const r=[],n=x=>+x||0,col=G.col&&typeof G.col=='object'?G.col:{};
 const m=n(G.m),gain=n(G.gain);
 if(!isFinite(m)||m<0||m>SUS_M(gain))r.push('pieces '+m.toExponential(2)+' pour '+gain.toExponential(2)+' gagnes');
 const k=Math.floor(n(G.bf)/8),pts=k*k+4*k,pt=Math.max(n(G.pp),n(G.pt));
 if(pt>SUS_P(n(G.st),n(G.bf)))r.push('prestige '+pt+' points pour '+n(G.st)+' prestige(s), etage max '+n(G.bf));
 const ids=Object.keys(col),sh=ids.filter(i=>col[i]&&col[i].sh).length,mu=ids.filter(i=>col[i]&&col[i].mi>0).length;
 if(n(G.mut)>SUS_MU(n(G.caps)))r.push('mutations '+n(G.mut)+' pour '+n(G.caps)+' captures');
 if(SUS_SM(Math.max(sh,mu),n(G.mut),n(G.caps),n(G.ko)))r.push('chromatiques/mutes possedes '+sh+'/'+mu+' pour '+n(G.mut)+' mutations captees');
 if(n(G.caps)>n(G.ko)*20+5000)r.push('captures '+n(G.caps)+' pour '+n(G.ko)+' ko');
 if(G.tw&&(!Number.isFinite(+G.tw.b)||n(G.tw.b)>1600))r.push('tour etage '+n(G.tw.b));
 if(!isFinite(+G.bf)||n(G.bf)<0||n(G.bf)>100000||n(G.cl)>100000||n(G.fl)>100000)r.push('etage impossible '+n(G.bf)+'/'+n(G.cl)+'/'+n(G.fl));
 /* valeurs impossibles dans les Pokemon : signe d'une modification de la partie */
 let bad=0;for(const i of ids){const c=col[i];if(!c||typeof c!='object')continue;
  if(n(c.mi)>12||n(c.mi)<0||n(c.zi)>8||n(c.zi)<0||n(c.l)>5000||n(c.n)<0)bad++;
  else if(Array.isArray(c.iv)&&c.iv.some(v=>n(v)>31||n(v)<0))bad++;
  else if(Array.isArray(c.ev)&&(c.ev.some(v=>n(v)>252||n(v)<0)||c.ev.reduce((a,v)=>a+n(v),0)>1000))bad++}
 if(bad>0)r.push('pokemon impossibles : '+bad+' (iv/ev/mutation/taille/niveau hors limites)');
 /* objets en quantite absurde */
 const inv=G.inv&&typeof G.inv=='object'?G.inv:{};let big=0;for(const k in inv){if(!isFinite(+inv[k])||n(inv[k])>1e12||n(inv[k])<0)big++}
 if(big>0)r.push('objets en quantite impossible : '+big);
 if(!isFinite(+G.gem)||n(G.gem)<0||n(G.gem)>1e9)r.push('gemmes '+G.gem);
 return r};
// Clear only obsolete Tower-limit flags, retaining every other moderation reason.
for(const uid of Object.keys(db.flag)){const f=db.flag[uid];if(!f||!Array.isArray(f.s))continue;const next=f.s.filter(x=>{const m=/^tour etage (\d+)$/.exec(x);return !m||+m[1]>1600});if(next.length!==f.s.length)setFlag(uid,'s',next)}
/* au démarrage : on relit les raisons déjà enregistrées avec les nouveaux seuils, pour débloquer tout de suite les faux positifs */
for(const uid of Object.keys(db.flag)){const f=db.flag[uid];if(!f||!Array.isArray(f.s)||!f.s.length)continue;const next=f.s.filter(x=>{let m;
 if((m=/^pieces ([\d.e+-]+) pour ([\d.e+-]+) gagnes$/.exec(x)))return +m[1]>SUS_M(+m[2]);
 if((m=/^prestige (\d+(?:\.\d+)?(?:e\+?\d+)?) points pour (\d+) prestige\(s\), etage max (\d+)$/.exec(x)))return +m[1]>SUS_P(+m[2],+m[3]);
 if((m=/^mutations (\d+) pour (\d+) captures$/.exec(x)))return +m[1]>SUS_MU(+m[2]);
 if((m=/^chromatiques\/mutes possedes (\d+)\/(\d+) pour (\d+) mutations captees$/.exec(x)))return SUS_SM(Math.max(+m[1],+m[2]),+m[3],0,0);/* la prochaine sauvegarde du joueur refait le calcul complet */
 return true});if(next.length!==f.s.length)setFlag(uid,'s',next)}
const ckT=new Map();
const lbSus=d=>{const r=[],n=x=>+x||0;if(!isFinite(+d.bf)||n(d.bf)<0||n(d.bf)>100000)r.push('classement : etage impossible '+d.bf);/* exclusifs, formes Halloween / Four Seasons, escouades : un compte complet a plus de chromatiques que d'especes du Pokedex *//* chromatiques : depuis le 21/12 le classement envoie le total cumulé (doublons compris), qu'on ne peut pas comparer au Pokédex : plus de contrôle ici (le contrôle de la sauvegarde reste) */if(n(d.dx)>1600)r.push('classement : '+n(d.dx)+' especes');if(n(d.bf)>20000)r.push('classement : etage '+n(d.bf));if(n(d.caps)<0)r.push('classement : captures negatives');return r};
/* au demarrage : les signalements du classement sont recalcules avec les regles actuelles (faux positifs retires) */
for(const uid of Object.keys(db.flag)){const f=db.flag[uid];if(!f||!Array.isArray(f.l)||!f.l.length)continue;const d=db.lb[uid]&&db.lb[uid].d;setFlag(uid,'l',d?lbSus(d):[])}
const gldClean=()=>{try{const used=new Set();for(const id in db.glm){const d=db.glm[id].d;if(d&&d.g)used.add(d.g)}let n=0;for(const id in db.gld){if(!used.has(id)&&Date.now()-(db.gld[id].t||0)>36e5){delete db.gld[id];n++}}if(n){dirty=1;console.log('guildes vides supprimees:',n)}}catch(e){console.error('gldClean',e.message)}};
setInterval(gldClean,6e5);setTimeout(gldClean,15000);
/* connexion Discord (OAuth2) : le secret reste dans l'environnement du serveur (DISCORD_SECRET), jamais dans le jeu */
const DC_ID=process.env.DISCORD_ID||'1561441130355237014',DC_SECRET=process.env.DISCORD_SECRET||'',DC_RED='https://api.pokeidledex.com/api/oauth/discord',SITE=process.env.SITE_URL||'https://pokeidledex.com';
const pendO=new Map();setInterval(()=>{const n=Date.now();pendO.forEach((v,k)=>{if(n-v.ts>6e5)pendO.delete(k)})},6e4);
const hreq=(url,opt,body)=>new Promise((ok,ko)=>{const r=require('https').request(url,opt,s=>{let x='';s.on('data',c=>x+=c);s.on('end',()=>{try{ok(JSON.parse(x))}catch(e){ko(new Error('json'))}})});r.on('error',ko);r.setTimeout(8000,()=>r.destroy(new Error('timeout')));if(body)r.write(body);r.end()});
/* Parrainage Discord : lit le salon #parrainage (bot) ; un joueur dont le compte Discord est lie et qui y poste le code d'un parrain double la recompense de ce parrain */
const REF_TOK=process.env.DISCORD_BOT_TOKEN||'',REF_CH=process.env.DISCORD_REF_CHANNEL||'',REF_ON=!!(REF_TOK&&/^\d{5,25}$/.test(REF_CH));
const REFN=x=>String(x||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
db.refdc=db.refdc||{};db.meta.refLast=db.meta.refLast||'';
async function refPoll(){if(!REF_ON)return;
 for(let n=0;n<5;n++){
  const url='https://discord.com/api/v10/channels/'+REF_CH+'/messages?limit=100'+(db.meta.refLast?'&after='+db.meta.refLast:'');
  const L=await hreq(url,{method:'GET',headers:{Authorization:'Bot '+REF_TOK,'User-Agent':'PokeIdleDex (pokeidledex.com, 1)'}});
  if(!Array.isArray(L)||!L.length)return;
  L.sort((x,y)=>(BigInt(x.id)<BigInt(y.id)?-1:1));
  for(const m of L){db.meta.refLast=m.id;if(!m.author||m.author.bot)continue;const t=REFN(m.content);
   const o=db.refdc[m.author.id]=db.refdc[m.author.id]||{};
   for(const w of String(m.content||'').toUpperCase().split(/[^A-Z0-9-]+/)){const c=REFN(w);if(/^[A-HJ-NP-Z2-9]{8}$/.test(c))o[c]=Date.now()}
   const j=t.match(/[A-HJ-NP-Z2-9]{8}/g);if(j)for(const c of j)o[c]=o[c]||Date.now()}
  dirty=1;if(L.length<100)return}}
if(REF_ON){const run=()=>refPoll().catch(e=>console.error('refpoll',e.message));setTimeout(run,3000);setInterval(run,45000)}
/* Titre Discord Boost : verifie (bot) si le compte Discord lie du joueur booste le serveur (DISCORD_GUILD = ID du serveur Discord, meme bot que le parrainage) */
const VIP_GUILD=process.env.DISCORD_GUILD||'',VIP_ON=!!(REF_TOK&&/^\d{5,25}$/.test(VIP_GUILD)),vipCache=new Map();
async function vipBoosting(dc){const c=vipCache.get(dc);if(c&&Date.now()-c.t<6e5)return c.v;
 const m=await hreq('https://discord.com/api/v10/guilds/'+VIP_GUILD+'/members/'+dc,{method:'GET',headers:{Authorization:'Bot '+REF_TOK,'User-Agent':'PokeIdleDex (pokeidledex.com, 1)'}});
 const v=m&&m.premium_since?1:0;if(m&&(m.user||m.code===10007))vipCache.set(dc,{v,t:Date.now()});return v}
const GG_ID=process.env.GOOGLE_ID||'637104354464-n2esf9qoa4mh514f70v65qintii1lr3g.apps.googleusercontent.com',usedG=new Set();setInterval(()=>usedG.clear(),36e5);
/* fin de connexion Discord/Google : retrouve, lie ou cree le compte (champ f = 'dc' ou 'gg') */
function ssoFinish(res,d,tok,p,f){
 for(const kk in db.acc){const a=db.acc[kk];if(a[f]==p.id){send(res,200,{ok:1,exists:1,name:a.n,uid:a.uid,tok:a.tok,save:a.save||'',t:a.t||0});return}}
 if(tok.length>=16){for(const kk in db.acc){const a=db.acc[kk];if(a.tok===tok&&!a[f]){a[f]=p.id;dirty=1;send(res,200,{ok:1,linked:1,name:a.n});return}}}
 if(!ID.test(String(d.uid||''))||tok.length<16||tok.length>100){send(res,400,{e:'id'});return}
 if(Object.keys(db.acc).length>=20000){send(res,507,{e:'full'});return}
 const sv=typeof d.save=='string'&&d.save.length<MAXSAVE&&svOk(d.save)?d.save:'',want=String(d.want||'').replace(/\s+/g,' ').trim();
 const mk=(n,named)=>{const o={n,salt:crypto.randomBytes(12).toString('hex'),ph:crypto.randomBytes(32).toString('hex'),uid:d.uid,tok,save:sv,t:Date.now()};o[f]=p.id;db.acc[n.toLowerCase()]=o;dirty=1;send(res,200,{ok:1,created:1,named,name:n})};
 if(NAME.test(want)&&pidCensor(want)===want&&!db.acc[want.toLowerCase()]){mk(want,1);return}
 let base=p.un.replace(/[^\p{L}\p{N}_ -]/gu,'').replace(/\s+/g,' ').trim().slice(0,12);if(base.length<2||pidCensor(base)!==base)base='Dresseur';
 let n2=base;while(db.acc[n2.toLowerCase()])n2=base+(1000+Math.floor(Math.random()*9000));
 mk(n2,0)}
const hits=new Map();setInterval(()=>hits.clear(),60000);
const limited=(ip,n)=>{const v=(hits.get(ip)||0)+1;hits.set(ip,v);return v>n};
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const PRES=new Map(),BPDC=new Map();
const LAST=new Map();
/* Failles mondiales : 6 boss communs à tout le serveur, une ouverture par période (décalée d'1 h : minuit heure de Paris).
   db.rift["r:w"] = {uid:[dégâts cumulés, attaques]} ; une attaque gratuite par ouverture + 3 de réserve au plus. */
const RF_P=[1,2,4,8,12,24].map(h=>h*36e5),RF_OFF=36e5,RF_MAXH=4,RF_KEEP=8*864e5;
db.rift=db.rift&&typeof db.rift=='object'?db.rift:{};
const rfWin=(r,t)=>Math.floor(((t||Date.now())+RF_OFF)/RF_P[r]);
const rfEnd=(r,w)=>(w+1)*RF_P[r]-RF_OFF;
const rfName=id=>{const l=db.lb[id],d=l&&l.d;return pidCensor(String((d&&d.n)||'Dresseur').replace(/[<>"&]/g,'').trim().slice(0,24))||'Dresseur'};
const RFC=new Map();
function rfRows(k){const c=RFC.get(k),now=Date.now();if(c&&now-c.at<8000)return c;const m=db.rift[k]||{},rows=[];let t=0;
 for(const id in m){if(hidden(id))continue;const d=+m[id][0]||0;if(!(d>0))continue;rows.push([id,d]);t+=d}
 rows.sort((a,b)=>b[1]-a[1]);const o={at:now,rows,t};RFC.set(k,o);return o}
const rfPl=(o,id)=>{const i=o.rows.findIndex(x=>x[0]==id);return i<0?0:i+1};
setInterval(()=>{try{const now=Date.now();for(const k in db.rift){const[r,w]=k.split(':').map(Number);if(!(r>=0&&r<6)||rfEnd(r,w)<now-RF_KEEP){delete db.rift[k];RFC.delete(k);dirty=1}}}catch(e){console.error('rift',e.message)}},6e5);
const SEEN_PID='#1397371';
const SUG_PID='#7458921',sugLast=new Map(),sugDay=new Map();
const pidOfS=u=>{let h=2166136261;for(const c of String(u)){h^=c.charCodeAt(0);h=Math.imul(h,16777619)>>>0}return '#'+(1000000+h%9000000)};
const zlib=require('zlib');
/* 29/12/2026 : réponses compressées (4 à 6 fois plus petites) et classements gardés 6 s en mémoire */
const LCH=new Map();setInterval(()=>LCH.clear(),6000).unref();
const sendZ=(req,res,b,key)=>{const H={'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'Content-Type,X-Token,X-Admin-Session','Access-Control-Allow-Methods':'GET,PUT,POST,OPTIONS','Cache-Control':'no-store','Vary':'Accept-Encoding'};
 if(!/\bgzip\b/.test(String(req.headers['accept-encoding']||''))){res.writeHead(200,H);res.end(b);return}
 zlib.gzip(b,{level:5},(e,z)=>{if(e){res.writeHead(200,H);res.end(b);return}if(key)LCH.set(key,z);res.writeHead(200,Object.assign(H,{'Content-Encoding':'gzip'}));res.end(z)})};
const send=(res,code,obj,extra)=>{const b=JSON.stringify(obj);res.writeHead(code,Object.assign({'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'Content-Type,X-Token,X-Admin-Session','Access-Control-Allow-Methods':'GET,PUT,POST,OPTIONS','Cache-Control':'no-store'},extra));res.end(b)};
const MIME={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.webmanifest':'application/manifest+json','.json':'application/json','.svg':'image/svg+xml','.txt':'text/plain'};
const CK=new Set(['n','x','nm','name','desc','tag','motd','bio','t0']);
const clean=(v,k)=>{if(typeof v=='string')return CK.has(k)&&k!='t0'?pidCensor(v.slice(0,2000)):v.slice(0,2000);if(Array.isArray(v))return v.slice(0,500).map(e=>clean(e,k));if(v&&typeof v=='object'){const o={};for(const k of Object.keys(v).slice(0,200)){if(k=='__proto__'||k=='constructor'||k=='prototype')continue;o[k]=(k=='ai'&&typeof v[k]=='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]*$/.test(v[k]))?v[k].slice(0,9000):clean(v[k],k)}return o}return v};
/* Fil d'activité public : taille bornée, identité du classement, horodatage serveur. */
const ACT_EPOCH=EP+'.'+FULL_RESET;
if(!db.activity||db.activity.epoch!==ACT_EPOCH)db.activity={epoch:ACT_EPOCH,events:[],seen:{},joins:Object.fromEntries(Object.keys(db.lb).map(k=>[k,1])),boss:{}};
const JP_SEED=1e11,JP_CUT=.05,JP_PRICE={b:5e8,s:2e9,o:6e9,p:1e10,d:2e11},JP_ODDS={b:1/60000,s:1/20000,o:1/8000,p:1/4000,d:1/1500};
const ACT_RARE=new Set([5,6,7,8,9,10]);
const actName=d=>pidCensor(String(d.n||'Dresseur').replace(/[<>"&]/g,'').trim().slice(0,24))||'Dresseur';
function actAdd(e,key){
 const a=db.activity;if(a.seen[key])return false;const now=Date.now();a.seen[key]=now;a.events.unshift(Object.assign({id:rid('A'),t:now},e));
 a.events=a.events.filter(x=>now-x.t<7*864e5).slice(0,100);const keys=Object.keys(a.seen);if(keys.length>2000)keys.sort((x,y)=>a.seen[y]-a.seen[x]).slice(1500).forEach(k=>delete a.seen[k]);dirty=1;return true}
function actJoin(uid,d){if(db.activity.joins[uid]||hidden(uid)||!d||(!d.n)||(/^(Dresseur|Trainer)$/i.test(d.n)&&!(d.caps>30||d.bf>1)))return;db.activity.joins[uid]=1;actAdd({kind:'join',uid,n:actName(d),tt:String(d.tt||'t0').slice(0,32)},'join:'+uid)}
function actBossState(k){
 const rows=Object.keys(db.wb).filter(id=>!hidden(id)).map(id=>db.wb[id].d).filter(d=>d&&d.k===k&&d.rg),clamp=x=>Math.max(0,Math.min(1e15,+x||0));
 const base=rows.reduce((n,x)=>n+clamp(x.pa),0)*11,mins=[15e4,45e4,12e5,22e5,4e6,6e6,9e6,13e6,2e7,3e7],frac=[.01,.02,.04,.06,.09,.13,.18,.25,.33,.45];
 const thresholds=mins.map((v,i)=>Math.max(v,Math.round(frac[i]*base))),total=rows.reduce((n,x)=>n+clamp(x.d),0);
 const hp=Math.round(Math.min(1e15,Math.max(1e6,rows.reduce((n,x)=>n+clamp(x.pa)*(1+.03*Math.max(0,thresholds.filter(t=>clamp(x.d)>=t).length-1)),0)*11)));
 return {dead:!!rows.length&&total>=hp,total,hp}}
function actBossChanged(k,before){if(!k||!before||before.dead||db.activity.boss[k])return;const now=actBossState(k);if(!now.dead)return;db.activity.boss[k]=Date.now();const keys=Object.keys(db.activity.boss);if(keys.length>50)keys.sort((a,b)=>db.activity.boss[b]-db.activity.boss[a]).slice(40).forEach(k=>delete db.activity.boss[k]);actAdd({kind:'worldboss',uid:'server',n:'Communauté',cycle:String(k).slice(0,64)},'boss:'+k)}
/* Annonces des captures très rares : une par joueur, par Pokémon et par chromatique ; les félicitations sont comptées une fois par joueur. */
const ACT_LEG=new Set([90034,90043,90044,90045]);
function actLegend(uid,ev){
 const id=+ev.id;if(!ACT_LEG.has(id))return false;const p=db.lb[uid]&&db.lb[uid].d;if(!p)return false;
 return actAdd({kind:'legend',uid,n:actName(p),tt:/^[a-z0-9_-]{1,32}$/i.test(String(p.tt||''))?p.tt:'t0',p:id,sh:ev.sh?1:0,mi:0,zi:0,hf:0,hfv:'',mf:0,ch:0,cu:[]},'legend:'+uid+':'+id+(ev.sh?'s':''))}
function actCheer(uid,eid){
 const e=db.activity.events.find(x=>x.id===eid);if(!e||e.kind!=='legend'||e.uid===uid||Date.now()-e.t>864e5)return null;
 e.cu=Array.isArray(e.cu)?e.cu:[];if(!e.cu.includes(uid)){if(e.cu.length>=2000)return e.ch|0;e.cu.push(uid);e.ch=e.cu.length;dirty=1}return e.ch|0}
const actOut=x=>{if(x.kind!=='legend')return x;const o=Object.assign({},x);const cu=Array.isArray(x.cu)?x.cu:[];o.cn=cu.slice(-8).map(id=>db.lb[id]&&db.lb[id].d?actName(db.lb[id].d):'').filter(Boolean);delete o.cu;return o};
function actAccept(uid,ev){
 if(ev&&ev.kind==='legend'&&/^[a-z0-9_-]{8,80}$/i.test(String(ev.k||'')))return actLegend(uid,ev);
 if(!ev||!['shiny','mutation','size'].includes(ev.kind)||!/^[a-z0-9_-]{8,80}$/i.test(String(ev.k||'')))return false;
 const id=+ev.id,mi=+ev.mi,zi=+ev.zi;if(!Number.isInteger(id)||!((id>=1&&id<=1025)||(id>=90001&&id<=90099))||!Number.isInteger(mi)||mi<0||mi>12||!Number.isInteger(zi)||zi<0||zi>8)return false;
 if(ev.kind==='shiny'&&!ev.sh||ev.kind==='mutation'&&!ACT_RARE.has(mi)||ev.kind==='size'&&zi<4)return false;
 const p=db.lb[uid].d,mf=+ev.mf||0,hfv=['','normal','heat','wash','frost','fan','mow','altered','origin'].includes(ev.hfv)?ev.hfv:'';
 return actAdd({kind:ev.kind,uid,n:actName(p),tt:/^[a-z0-9_-]{1,32}$/i.test(String(p.tt||''))?p.tt:'t0',p:id,sh:ev.sh?1:0,mi,zi,hf:ev.hf?1:0,hfv,mf:Number.isInteger(mf)&&mf>=10001&&mf<=11000?mf:0},uid+':'+ev.k)}

/* Échange de cartes holo entre amis : Normale et Holo seulement, doubles seulement, même rareté, pas d'exclusifs,
   amis depuis 3 jours, 3 échanges par jour, double confirmation puis 5 secondes pour annuler. Les cartes vivent dans la sauvegarde :
   le serveur vérifie les listes publiées par les joueurs et arbitre l'échange, chaque jeu applique ensuite sa moitié. */
const TR_DAYS=3*864e5,TR_MAX=3,TR_CANCEL=5000,TR_OPEN=864e5;
if(!db.trd)db.trd={};if(!db.trl)db.trl={};
if(!db.frs){db.frs={};try{for(const a in db.fr)for(const b of ((db.fr[a].d&&db.fr[a].d.f)||[]))if(a<b&&dmFr(a,b))db.frs[a+'.'+b]=1}catch(e){}dirty=1}
const trPair=(a,b)=>a<b?a+'.'+b:b+'.'+a;
function trSince(a,b){if(!dmFr(a,b))return 0;const k=trPair(a,b);if(!db.frs[k]){db.frs[k]=Date.now();dirty=1}return db.frs[k]}
const trDay=t=>Math.floor((t+36e5)/864e5);
function trTick(t){if(t.st==='lock'&&Date.now()>=t.tc+TR_CANCEL){t.st='done';dirty=1}if(t.st==='open'&&Date.now()-t.t>TR_OPEN){t.st='x';t.why='exp';dirty=1}return t}
function trCount(uid){const d=trDay(Date.now());let n=0;for(const k in db.trd){const t=trTick(db.trd[k]);if((t.a===uid||t.b===uid)&&(t.st==='lock'||t.st==='done')&&trDay(t.tc)===d)n++}return n}
function trClean(){const n=Date.now();for(const k in db.trd){const t=trTick(db.trd[k]);if((t.st==='done'||t.st==='x')&&n-(t.tc||t.t)>7*864e5)delete db.trd[k]}}
setInterval(trClean,36e5);
const trCardOk=c=>Array.isArray(c)&&Number.isInteger(c[0])&&c[0]>=1&&c[0]<9e4&&(c[1]===0||c[1]===1);
const trDup=(uid,c)=>{const L=db.trl[uid];return !!L&&Array.isArray(L.d)&&L.d.some(x=>x[0]===c[0]&&x[1]===c[1]&&x[2]>=2)};
const trOwns=(uid,id)=>{const L=db.trl[uid];return !!L&&Array.isArray(L.o)&&L.o.includes(id)};
const trOut=(t,uid)=>({id:t.id,me:t.a===uid?'a':'b',w:t.a===uid?t.b:t.a,wn:(db.lb[t.a===uid?t.b:t.a]&&actName(db.lb[t.a===uid?t.b:t.a].d))||'',ga:t.ga,gb:t.gb,st:t.st,ka:t.ka,kb:t.kb,t:t.t,tc:t.tc||0,left:t.st==='lock'?Math.max(0,t.tc+TR_CANCEL-Date.now()):0,ack:t.ack&&t.ack[uid]?1:0,why:t.why||''});
function trApi(act,uid,d){
 if(act==='pub'){const o=Array.isArray(d.o)?d.o.filter(x=>Number.isInteger(x)&&x>0&&x<2e5).slice(0,4000):[];const dp=Array.isArray(d.d)?d.d.filter(x=>Array.isArray(x)&&trCardOk([x[0],x[1]])&&Number.isInteger(x[2])&&x[2]>=2&&x[2]<1e6).slice(0,1500).map(x=>[x[0],x[1],x[2]]):[];
  db.trl[uid]={o,d:dp,t:Date.now()};dirty=1;return [200,{ok:1}]}
 if(act==='get'){const L=[];for(const k in db.trd){const t=trTick(db.trd[k]);if(t.a!==uid&&t.b!==uid)continue;if(t.st==='x'&&Date.now()-(t.tx||t.t)>864e5)continue;if(t.st==='done'&&t.ack&&t.ack[uid]&&Date.now()-t.tc>864e5)continue;L.push(trOut(t,uid))}
  const out={ok:1,tr:L.sort((a,b)=>b.t-a.t).slice(0,30),n:trCount(uid),max:TR_MAX};
  const w=String(d.with||'');if(ID.test(w)&&w!==uid){const since=trSince(uid,w);out.fr=since?{since,ok:Date.now()-since>=TR_DAYS?1:0,wait:Math.max(0,since+TR_DAYS-Date.now())}:null;out.wn=trCount(w);
   const mine=(db.trl[uid]&&db.trl[uid].d)||[],theirs=(db.trl[w]&&db.trl[w].d)||[];out.pub=!!db.trl[w];
   out.mine=mine.filter(x=>trOwns(w,x[0]));out.theirs=theirs.filter(x=>trOwns(uid,x[0]))}
  return [200,out]}
 if(act==='new'){const w=String(d.to||'');if(!ID.test(w)||w===uid)return [400,{e:'to'}];const g=d.g,x=d.w;if(!trCardOk(g)||!trCardOk(x)||g[1]!==x[1]||g[0]===x[0])return [400,{e:'card'}];
  const since=trSince(uid,w);if(!since)return [403,{e:'friends'}];if(Date.now()-since<TR_DAYS)return [403,{e:'young',wait:since+TR_DAYS-Date.now()}];
  if(trCount(uid)>=TR_MAX||trCount(w)>=TR_MAX)return [429,{e:'day'}];
  if(!trDup(uid,g)||!trDup(w,x))return [409,{e:'dup'}];if(!trOwns(w,g[0])||!trOwns(uid,x[0]))return [409,{e:'own'}];
  for(const k in db.trd){const t=trTick(db.trd[k]);if(t.st==='open'&&((t.a===uid&&t.b===w)||(t.a===w&&t.b===uid)))return [409,{e:'busy'}]}
  const id=rid('T');db.trd[id]={id,a:uid,b:w,ga:[g[0],g[1]],gb:[x[0],x[1]],st:'open',ka:1,kb:0,t:Date.now(),tc:0,ack:{}};dirty=1;return [200,{ok:1,id}]}
 const t=db.trd[String(d.id||'')];if(!t||(t.a!==uid&&t.b!==uid))return [404,{e:'trade'}];trTick(t);
 if(act==='ok'){if(t.st!=='open')return [409,{e:'st'}];if(t.b!==uid)return [403,{e:'side'}];
  if(trCount(t.a)>=TR_MAX||trCount(t.b)>=TR_MAX)return [429,{e:'day'}];if(!trDup(t.a,t.ga)||!trDup(t.b,t.gb))return [409,{e:'dup'}];
  t.kb=1;t.st='lock';t.tc=Date.now();dirty=1;return [200,{ok:1,t:trOut(t,uid)}]}
 if(act==='x'){if(t.st==='open'||(t.st==='lock'&&Date.now()<t.tc+TR_CANCEL)){t.st='x';t.tx=Date.now();t.why=t.a===uid?'xa':'xb';dirty=1;return [200,{ok:1}]}return [409,{e:'st'}]}
 if(act==='ack'){if(t.st!=='done')return [409,{e:'st'}];t.ack=t.ack||{};t.ack[uid]=1;dirty=1;
  const L=db.trl[uid];if(L&&Array.isArray(L.d)){const mineG=t.a===uid?t.ga:t.gb,got=t.a===uid?t.gb:t.ga;const e=L.d.find(x=>x[0]===mineG[0]&&x[1]===mineG[1]);if(e)e[2]--;L.d=L.d.filter(x=>x[2]>=2);if(!L.o.includes(got[0]))L.o.push(got[0])}
  return [200,{ok:1}]}
 return [404,{e:'act'}]}

http.createServer((req,res)=>{
 const u=new URL(req.url,'http://x'),ip=(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim();
 if(req.method=='OPTIONS'){send(res,204,{});return}
 if(u.pathname==='/api/activity'){
  if(req.method==='GET'){if(limited(ip+'activity-read',240)){send(res,429,{e:'rate'});return}send(res,200,{ok:1,events:db.activity.events.filter(x=>Date.now()-x.t<7*864e5&&(x.uid==='server'||!hidden(x.uid))).slice(0,35).map(actOut)});return}
  if(req.method==='POST'){
   if(limited(ip+'activity-post',60)){send(res,429,{e:'rate'});return}let body='';req.on('data',c=>{body+=c;if(body.length>8000)req.destroy()});
   req.on('end',()=>{let d;try{d=JSON.parse(body)}catch(e){send(res,400,{e:'json'});return}if(!d||!epOk(d)){send(res,409,{e:'ep'});return}
    const uid=mkAuth(d.uid,req.headers['x-token']);if(!uid||hidden(uid)){send(res,403,{e:'auth'});return}if(limited(uid+'activity',10)){send(res,429,{e:'rate'});return}
    if(!Array.isArray(d.events)||d.events.length>6){send(res,400,{e:'events'});return}let accepted=0;for(const e of d.events)if(actAccept(uid,e))accepted++;send(res,200,{ok:1,accepted})});return}
  send(res,405,{e:'method'});return}
 if(u.pathname.startsWith('/api/trade/')&&req.method==='POST'){
  const act=u.pathname.slice(11);if(limited(ip+'trade',120)){send(res,429,{e:'rate'});return}let body='';req.on('data',c=>{body+=c;if(body.length>60000)req.destroy()});
  req.on('end',()=>{let d;try{d=JSON.parse(body)}catch(e){send(res,400,{e:'json'});return}if(!d||typeof d!='object'||!epOk(d)){send(res,409,{e:'ep'});return}
   const uid=mkAuth(d.uid,req.headers['x-token']);if(!uid||hidden(uid)){send(res,403,{e:'auth'});return}if(limited(uid+'trade',60)){send(res,429,{e:'rate'});return}
   let r;try{r=trApi(act,uid,d)}catch(e){r=[500,{e:'err'}]}send(res,r[0],r[1])});return}
 if(u.pathname==='/api/activity/cheer'&&req.method==='POST'){
  if(limited(ip+'activity-cheer',60)){send(res,429,{e:'rate'});return}let body='';req.on('data',c=>{body+=c;if(body.length>2000)req.destroy()});
  req.on('end',()=>{let d;try{d=JSON.parse(body)}catch(e){send(res,400,{e:'json'});return}if(!d||!epOk(d)){send(res,409,{e:'ep'});return}
   const uid=mkAuth(d.uid,req.headers['x-token']);if(!uid||hidden(uid)){send(res,403,{e:'auth'});return}if(limited(uid+'cheer',20)){send(res,429,{e:'rate'});return}
   const ch=actCheer(uid,String(d.id||'').slice(0,40));if(ch===null){send(res,404,{e:'event'});return}send(res,200,{ok:1,ch})});return}

/* suggestions et bugs : tout joueur connecte peut envoyer ; seul le proprietaire (SUG_PID) peut les lire */
 if(u.pathname.startsWith('/api/sug/')&&req.method=='POST'){
  const act=u.pathname.slice(9);
  if(limited(ip+'g',30)){send(res,429,{e:'rate'});return}
  let b='';req.on('data',c=>{b+=c;if(b.length>8000)req.destroy()});
  req.on('end',()=>{let d;try{d=JSON.parse(b)}catch(e){send(res,400,{e:'json'});return}
   const me=d&&typeof d=='object'?mkAuth(d.uid,req.headers['x-token']):null;if(!me){send(res,401,{e:'auth'});return}
   if(act=='send'){
    const x=String(d.x||'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/\r/g,'').trim().slice(0,1000);
    if(x.length<5){send(res,400,{e:'short'});return}
    const now=Date.now(),day=new Date(now).toISOString().slice(0,10);
    if(now-(sugLast.get(me)||0)<30000){send(res,429,{e:'slow'});return}
    const dd=sugDay.get(me);const cnt=dd&&dd.d==day?dd.n:0;if(cnt>=10){send(res,429,{e:'day'});return}
    sugLast.set(me,now);sugDay.set(me,{d:day,n:cnt+1});if(sugLast.size>20000){sugLast.clear();sugDay.clear()}
    const n=String(d.n||'Dresseur').replace(/[<>"&\u0000-\u001f]/g,'').trim().slice(0,20)||'Dresseur';
    const m=String(d.m||'').replace(/[\u0000-\u001f]/g,' ').trim().slice(0,300);
    db.sug.unshift({id:rid('S'),t:now,u:me,p:pidOfS(me),n,k:d.k=='b'?'b':'s',x,m});
    if(db.sug.length>300)db.sug.length=300;dirty=1;send(res,200,{ok:1});return}
   if(pidOfS(me)!==SUG_PID){send(res,403,{e:'no'});return}
   if(act=='inbox'){send(res,200,{ok:1,l:db.sug.slice(0,50).reverse()});return}
   if(act=='ack'){const ids=new Set((Array.isArray(d.ids)?d.ids:[]).slice(0,100).map(String));db.sug=db.sug.filter(v=>!ids.has(v.id));dirty=1;send(res,200,{ok:1});return}
   send(res,404,{e:'act'})});return}
 if(u.pathname=='/api/seen'&&req.method=='POST'){
  if(limited(ip+'s',60)){send(res,429,{e:'rate'});return}
  let b='';req.on('data',c=>{b+=c;if(b.length>4000)req.destroy()});
  req.on('end',()=>{let d;try{d=JSON.parse(b)}catch(e){send(res,400,{e:'json'});return}
   const me=d&&mkAuth(d.uid,req.headers['x-token']);if(!me||pidOfS(me)!==SEEN_PID){send(res,403,{e:'no'});return}
   const now=Date.now(),on=new Set();for(const[k,v]of PRES){if(v.u&&now-v.t<=25000)on.add(v.u)}
   const out={};(Array.isArray(d.ids)?d.ids:[]).slice(0,500).forEach(id=>{id=String(id);if(!ID.test(id))return;const l=db.lb[id];const t=Math.max(LAST.get(id)||0,(l&&l.t)||0);out[id]={t,o:on.has(id)?1:0}});
   send(res,200,{ok:1,m:out})});return}
 if(u.pathname=='/api/vip'&&req.method=='POST'){
  if(limited(ip+'vp',60)){send(res,429,{e:'rate'});return}
  let b='';req.on('data',c=>{b+=c;if(b.length>2000)req.destroy()});
  req.on('end',()=>{let d;try{d=JSON.parse(b)}catch(e){send(res,400,{e:'json'});return}
   const me=d&&typeof d=='object'?mkAuth(d.uid,req.headers['x-token']):null;if(!me){send(res,401,{e:'auth'});return}
   let a=null;for(const k in db.acc){if(db.acc[k].uid==me){a=db.acc[k];break}}
   const out=v=>send(res,200,{ok:1,vip:v?1:0,dc:a&&a.dc?1:0,on:VIP_ON?1:0});
   if(!a||!a.dc||!VIP_ON){out(0);return}
   vipBoosting(String(a.dc)).then(out).catch(()=>out(0))});return}
 if(u.pathname=='/api/ref/dc'&&req.method=='GET'){
  if(limited(ip+'rd',60)){send(res,429,{e:'rate'});return}
  const uid=String(u.searchParams.get('u')||''),c=REFN(u.searchParams.get('c'));
  if(!REF_ON||!ID.test(uid)||c.length!=8){send(res,200,{on:REF_ON?1:0,v:0});return}
  let dc='';for(const k in db.acc){const a=db.acc[k];if(a.uid==uid&&a.dc){dc=String(a.dc);break}}
  const m=dc&&db.refdc[dc];send(res,200,{on:1,v:m&&m[c]?1:0});return}
 /* Duel Terre contre Océan : total des heures de jeu par camp (docs « lb » publiés par les joueurs : dc = camp 1 Terre / 2 Océan, dh = heures, dv = événement) */
 if(u.pathname=='/api/duel'&&req.method=='GET'){
  if(limited(ip+'u',120)){send(res,429,{e:'rate'});return}
  const v=String(u.searchParams.get('v')||'du30').slice(0,16),now=Date.now();
  if(!DUC||DUC.v!==v||now-DUC.t>30000){let a=0,b=0,na=0,nb=0;
   for(const id of Object.keys(db.lb)){const d=db.lb[id]&&db.lb[id].d;if(!d||d.dv!==v||hidden(id))continue;const h=Math.min(72,Math.max(0,+d.dh||0));if(d.dc===1){a+=h;na++}else if(d.dc===2){b+=h;nb++}}
   DUC={v,t:now,a:Math.round(a*100)/100,b:Math.round(b*100)/100,na,nb}}
  send(res,200,{a:DUC.a,b:DUC.b,na:DUC.na,nb:DUC.nb});return}
 /* Constellation commune (Lunala Aurore Boréale) : somme des K.O. faits par chaque joueur depuis la sortie (champ cs de son classement) */
 /* Failles mondiales : état des 6 failles (ouverture en cours, dégâts du serveur, top 10, ma place) */
 if(u.pathname=='/api/rift'&&req.method=='GET'){
  if(limited(ip+'rf',90)){send(res,429,{e:'rate'});return}
  const me=String(u.searchParams.get('u')||''),now=Date.now(),out=[];
  for(let r=0;r<6;r++){const w=rfWin(r,now),k=r+':'+w,o=rfRows(k),m=db.rift[k]||{},mine=ID.test(me)&&m[me];
   out.push({r,w,e:rfEnd(r,w),t:o.t,n:o.rows.length,top:o.rows.slice(0,10).map(x=>({n:rfName(x[0]),d:x[1],u:x[0]==me?1:0})),me:mine?{d:+mine[0]||0,h:mine[1]|0,pl:rfPl(o,me)}:null})}
  send(res,200,{ok:1,now,f:out});return}
 /* résultats des ouvertures fermées où j'ai attaqué : k=r:w,r:w… */
 if(u.pathname=='/api/rift/res'&&req.method=='GET'){
  if(limited(ip+'rfr',60)){send(res,429,{e:'rate'});return}
  const me=String(u.searchParams.get('u')||''),now=Date.now(),o={};
  if(ID.test(me))String(u.searchParams.get('k')||'').split(',').slice(0,40).forEach(k=>{const[r,w]=k.split(':').map(Number);if(!(r>=0&&r<6)||!Number.isInteger(w))return;const kk=r+':'+w;
   if(rfEnd(r,w)>now){o[kk]={open:1};return}const x=db.rift[kk];if(!x){o[kk]={gone:1};return}if(!x[me]){o[kk]={pl:0};return}const R=rfRows(kk);o[kk]={pl:rfPl(R,me),n:R.rows.length,d:+x[me][0]||0}});
  send(res,200,{ok:1,res:o});return}
 /* une attaque de 20 s : {uid,r,w,d} ; l'ouverture reste acceptée 90 s après sa fermeture (attaque commencée juste avant) */
 if(u.pathname=='/api/rift/hit'&&req.method=='POST'){
  if(limited(ip+'rfh',30)){send(res,429,{e:'rate'});return}
  let b='';req.on('data',c=>{b+=c;if(b.length>2000)req.destroy()});
  req.on('end',()=>{let d;try{d=JSON.parse(b)}catch(e){send(res,400,{e:'json'});return}
   const me=d&&typeof d=='object'?mkAuth(d.uid,req.headers['x-token']):null;if(!me){send(res,401,{e:'auth'});return}if(hidden(me)){send(res,403,{e:'hid'});return}
   const r=d.r|0,w=+d.w,dm=+d.d,now=Date.now();
   if(!(r>=0&&r<6)||!Number.isInteger(w)||!(Number.isFinite(dm)&&dm>0&&dm<1e300)){send(res,400,{e:'bad'});return}
   const cw=rfWin(r,now);if(!(w==cw||(w==cw-1&&now<rfEnd(r,w)+90000))){send(res,409,{e:'closed'});return}
   const k=r+':'+w,m=db.rift[k]||(db.rift[k]={}),x=m[me]||(m[me]=[0,0]);
   if(x[1]>=RF_MAXH){send(res,409,{e:'max'});return}
   x[0]+=dm;x[1]++;dirty=1;RFC.delete(k);const o=rfRows(k);
   send(res,200,{ok:1,d:x[0],h:x[1],pl:rfPl(o,me),n:o.rows.length,t:o.t})});return}
 if(u.pathname=='/api/cst'&&req.method=='GET'){
  if(limited(ip+'cst',60)){send(res,429,{e:'rate'});return}
  const now=Date.now();
  if(!CSTC||now-CSTC.at>60000){let t=0,n=0;for(const id of Object.keys(db.lb)){const d=db.lb[id]&&db.lb[id].d;if(!d||hidden(id))continue;const c=Math.min(5e6,Math.max(0,+d.cs||0));if(c>0){t+=c;n++}}CSTC={at:now,t:Math.round(t),n}}
  send(res,200,{ok:1,t:CSTC.t,n:CSTC.n});return}
 if(u.pathname=='/api/online'&&req.method=='GET'){
  if(limited(ip+'o',150)){send(res,429,{e:'rate'});return}
  const sid=String(u.searchParams.get('s')||'');const uid=String(u.searchParams.get('u')||'');const now=Date.now();const lst=!!u.searchParams.get('l');
  if(u.searchParams.get('x')){const pv=PRES.get(sid);if(pv&&pv.u)LAST.set(pv.u,now);PRES.delete(sid);send(res,200,{n:0});return}
  if(!lst&&/^[a-z0-9]{8,24}$/.test(sid)&&(PRES.size<20000||PRES.has(sid)))PRES.set(sid,{t:now,u:/^u?[A-Za-z0-9_-]{6,40}$/.test(uid)?uid:''});
  if(!lst&&uid&&/^u?[A-Za-z0-9_-]{6,40}$/.test(uid)&&(LAST.size<60000||LAST.has(uid)))LAST.set(uid,now);
  const seen=new Set(),L=[];let anon=0;
  for(const[k,v]of PRES){if(now-v.t>25000){PRES.delete(k);continue}
   const r=v.u&&db.lb[v.u]&&db.lb[v.u].d;const nm=r&&typeof r.n=='string'?r.n.slice(0,16):'';
   if(nm){if(!seen.has(v.u)){seen.add(v.u);if(L.length<100)L.push({u:v.u,n:nm})}}else anon++}
  const n=seen.size+anon;
  if(lst){send(res,200,{n,l:L,a:anon});return}
  send(res,200,{n});return}
 /* fiche du meilleur Pokémon d'un joueur (classement), lue dans sa sauvegarde en ligne : seulement les champs utiles de ce Pokémon */
 if(u.pathname.startsWith('/api/bpd/')&&req.method=='GET'){
  if(limited(ip+'b',60)){send(res,429,{e:'rate'});return}
  const uid=decodeURIComponent(u.pathname.slice(9));if(!ID.test(uid)){send(res,400,{e:'id'});return}
  const l=db.lb[uid],bp=l&&l.d&&Array.isArray(l.d.bp)?l.d.bp:null,id=bp?+bp[6]:0;if(!id){send(res,404,{e:'none'});return}
  let a=null;for(const k in db.acc){if(db.acc[k].uid===uid){a=db.acc[k];break}}
  if(!a||!a.save){send(res,404,{e:'nosave'});return}
  const ck=BPDC.get(uid);if(ck&&ck.t===a.t&&ck.i===id){send(res,200,ck.r);return}
  let g=null;try{g=JSON.parse(a.save)}catch(e){}
  const c=g&&g.col&&g.col[id];if(!c){send(res,404,{e:'nomon'});return}
  const pick={};['l','mx','n','st','iv','ev','it','ha','ai','mv','src','mi','zi','sh','al','mf','dy','q'].forEach(k=>{if(c[k]!==undefined)pick[k]=c[k]});
  const r={ok:1,i:id,c:pick};BPDC.set(uid,{t:a.t,i:id,r});if(BPDC.size>2000)BPDC.clear();send(res,200,r);return}
 /* Jackpot commun du casino : une part de chaque ticket remplit une cagnotte partagée ; le tirage se fait ici, pas dans le navigateur */
 if(u.pathname=='/api/jp'){
  if(!db.jp||typeof db.jp!='object')db.jp={v:JP_SEED,w:null,n:0};
  if(req.method=='GET'){if(limited(ip+'jp',120)){send(res,429,{e:'rate'});return}send(res,200,{ok:1,v:Math.round(db.jp.v),w:db.jp.w,n:db.jp.n|0});return}
  if(req.method=='POST'){
   if(limited(ip+'jpw',40)){send(res,429,{e:'rate'});return}let body='';req.on('data',c=>{body+=c;if(body.length>2000)req.destroy()});
   req.on('end',()=>{let d;try{d=JSON.parse(body)}catch(e){send(res,400,{e:'json'});return}if(!d||!epOk(d)){send(res,409,{e:'ep'});return}
    const uid=mkAuth(d.uid,req.headers['x-token']);if(!uid){send(res,403,{e:'auth'});return}if(limited(uid+'jp',30)){send(res,429,{e:'rate'});return}
    /* un compte signalé par l'anti-triche remplit quand même la cagnotte, mais ne peut pas la gagner (sauf les admins) */const canWin=!hidden(uid)||ADMIN_UIDS.has(uid);
    const k=String(d.k||''),n=+d.n;if(!JP_PRICE[k]||!Number.isInteger(n)||n<1||n>1000){send(res,400,{e:'bad'});return}
    const J=db.jp;J.v=J.v+JP_PRICE[k]*n*JP_CUT; /* pas de plafond : la cagnotte monte tant que personne ne gagne */J.n=(J.n|0)+n;
    const q=1-Math.pow(1-JP_ODDS[k],n);let win=0;
    if(canWin&&Math.random()<q){win=Math.round(J.v);const nm=db.lb[uid]&&db.lb[uid].d?actName(db.lb[uid].d):'Dresseur';J.w={u:uid,n:nm,a:win,t:Date.now()};J.v=JP_SEED}
    dirty=1;send(res,200,{ok:1,v:Math.round(J.v),win,w:J.w})});return}
  send(res,405,{e:'method'});return}
 if(u.pathname=='/api/health'){let tw=0,tmax=0;for(const id in db.twr){const b=+(db.twr[id]&&db.twr[id].d&&db.twr[id].d.b)||0;if(b>tmax)tmax=b;if(b>1000&&hidden(id))tw++}send(res,200,{ok:1,v:'2026-11-23-constellation',docs:Object.keys(COLS).reduce((a,c)=>a+Object.keys(db[c]).length,0),tourMax:tmax,tourCaches:tw});return}
  if(u.pathname==='/api/guild/transfer'&&req.method==='POST'){
   if(limited(ip+'guild-transfer',20)){send(res,429,{e:'rate'});return}
   let body='';req.on('data',c=>{body+=c;if(body.length>2000)req.destroy()});
   req.on('end',()=>{let d;try{d=JSON.parse(body)}catch(e){send(res,400,{e:'json'});return}
    if(!epOk(d)){send(res,409,{e:'ep'});return}
    const uid=mkAuth(d.uid,req.headers['x-token']),gid=String(d.guild||''),target=String(d.target||'');
    if(!uid||!ID.test(gid)||!ID.test(target)||uid===target){send(res,403,{e:'auth'});return}
    const guild=db.gld[gid],from=db.glm[uid],to=db.glm[target];
    if(!guild||!from||!to||guild.d.ow!==uid||from.d.g!==gid||to.d.g!==gid||to.d.pend||!to.d.a){send(res,409,{e:'member'});return}
    const mod=from.d.mod||{};
    if((mod.kick||[]).some(k=>k.u===target&&(+to.d.jd||0)<=k.ts)){send(res,409,{e:'kicked'});return}
    // The guild document must become writable with the successor's own token.
    guild.d.ow=target;guild.d.mod=mod;guild.d.transferAt=Date.now();guild.h=to.h;guild.t=Date.now();
    to.d.mod=Object.assign({},mod,{kick:(mod.kick||[]).filter(k=>k.u!==target)});
    from.d.g='';from.d.pend=0;from.d.a=0;from.t=Date.now();dirty=1;
    send(res,200,{ok:1,owner:target})});return}

 if(u.pathname=='/api/oauth/discord'&&req.method=='GET'){
  const back=q=>{res.writeHead(302,{Location:SITE+'/?'+q});res.end()};
  const code=u.searchParams.get('code')||'',st=u.searchParams.get('state')||'';
  if(limited(ip+'o',20)||!code||!/^[A-Za-z0-9]{16,64}$/.test(st)||!DC_SECRET){back('dcerr=1');return}
  (async()=>{try{
   const tk=await hreq('https://discord.com/api/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'}},new URLSearchParams({client_id:DC_ID,client_secret:DC_SECRET,grant_type:'authorization_code',code,redirect_uri:DC_RED}).toString());
   if(!tk.access_token){back('dcerr=2');return}
   const me=await hreq('https://discord.com/api/users/@me',{headers:{Authorization:'Bearer '+tk.access_token}});
   if(!me.id){back('dcerr=3');return}
   pendO.set(st,{id:String(me.id),un:String(me.global_name||me.username||'Dresseur'),ts:Date.now()});back('dc='+st)
  }catch(e){back('dcerr=4')}})();return}
 if(u.pathname.startsWith('/api/acc/')&&req.method=='POST'){
  const act=u.pathname.slice(9);
  const sy=act=='load'||act=='save';if(limited(ip+(sy?'y':'a'),sy?40:12)){send(res,429,{e:'rate'});return}
  let b='';req.on('data',c=>{b+=c;if(b.length>MAXSAVE+20000){req.destroy()}});
  req.on('end',()=>{let d;try{d=JSON.parse(b)}catch(e){send(res,400,{e:'json'});return}
   if(!d||typeof d!='object'){send(res,400,{e:'obj'});return}
   const nm=String(d.name||'').trim(),k=nm.toLowerCase(),tok=req.headers['x-token']||'';
   if(act=='register'){
    if(!NAME.test(nm)||pidCensor(nm)!==nm){send(res,400,{e:'name'});return}
    if(String(d.pw||'').length<4||String(d.pw).length>64){send(res,400,{e:'pw'});return}
    if(db.acc[k]){send(res,409,{e:'taken'});return}
    if(!ID.test(String(d.uid||''))||tok.length<16||tok.length>100){send(res,400,{e:'id'});return}
    if(Object.keys(db.acc).length>=20000){send(res,507,{e:'full'});return}
    const salt=crypto.randomBytes(12).toString('hex');
    db.acc[k]={n:nm,salt,ph:pwh(d.pw,salt),uid:d.uid,tok,save:typeof d.save=='string'&&d.save.length<MAXSAVE&&svOk(d.save)?d.save:'',t:Date.now()};dirty=1;send(res,200,{ok:1});return}
   if(act=='login'){
    const a=db.acc[k];
    if(!a||!crypto.timingSafeEqual(Buffer.from(pwh(d.pw,a.salt)),Buffer.from(a.ph))){send(res,401,{e:'bad'});return}
    send(res,200,{ok:1,name:a.n,uid:a.uid,tok:a.tok,save:a.save||'',t:a.t||0});return}
   if(act=='load'){
    const a=db.acc[k];
    if(!a||a.tok!==tok){send(res,401,{e:'bad'});return}
    const t=a.t||0,since=+d.since||0;
    if(since>=t){send(res,200,{ok:1,t});return}
    send(res,200,{ok:1,t,save:a.save||''});return}
   if(act=='save'){
    const a=db.acc[k];
    if(!a||a.tok!==tok){send(res,401,{e:'bad'});return}
    if(typeof d.save!='string'||d.save.length>=MAXSAVE){send(res,400,{e:'size'});return}
    if(!svOk(d.save)){send(res,409,{e:'ep'});return}
    /* synchro multi-appareils : si un autre appareil a sauvegardé depuis la dernière synchro de celui-ci, on refuse (l'appareil récupère alors la version en ligne) */
    if(typeof d.base=='number'&&!d.force&&(a.t||0)>d.base){send(res,409,{e:'stale',t:a.t});return}
    a.save=d.save;a.t=Math.max(Date.now(),(a.t||0)+1);dirty=1;snapMaybe(a.uid,d.save);try{const nw=Date.now();if(a.uid&&nw-(ckT.get(a.uid)||0)>60000){ckT.set(a.uid,nw);setFlag(a.uid,'s',susp(d.save))}}catch(e){console.error('susp',e.message)}send(res,200,{ok:1,t:a.t});return}
   if(act=='oauth'){
    const p=pendO.get(String(d.state||''));if(!p){send(res,400,{e:'state'});return}pendO.delete(String(d.state));
    ssoFinish(res,d,tok,p,'dc');return}
   if(act=='google'){
    hreq('https://oauth2.googleapis.com/tokeninfo?id_token='+encodeURIComponent(String(d.idt||'').slice(0,4000)),{}).then(t=>{
     if(!t||t.aud!==GG_ID||!t.sub||!/^accounts\.google\.com$|^https:\/\/accounts\.google\.com$/.test(String(t.iss))||String(t.nonce||'')!==String(d.nonce||'')||!d.nonce||+t.exp<Date.now()/1000){send(res,400,{e:'state'});return}
     if(usedG.has(String(t.sub)+String(t.exp))){send(res,400,{e:'state'});return}usedG.add(String(t.sub)+String(t.exp));
     ssoFinish(res,d,tok,{id:String(t.sub),un:String(t.name||t.given_name||'Dresseur')},'gg')}).catch(()=>send(res,502,{e:'net'}));return}
   if(act=='rename'){
    const a=db.acc[k];if(!a||a.tok!==tok){send(res,401,{e:'bad'});return}
    const nn=String(d.nn||'').replace(/\s+/g,' ').trim();if(!NAME.test(nn)||pidCensor(nn)!==nn){send(res,400,{e:'name'});return}
    const k2=nn.toLowerCase();if(k2!=k&&db.acc[k2]){send(res,409,{e:'taken'});return}
    delete db.acc[k];a.n=nn;db.acc[k2]=a;dirty=1;send(res,200,{ok:1,name:nn});return}
   send(res,404,{e:'act'})});
  return}

  /* Panel admin : sessions courtes, liees au compte Garrys configure par ADMIN_UIDS.
     Aucun secret serveur ne quitte le VPS et les commandes ciblent toujours ce compte. */
  if(u.pathname.startsWith('/api/adm/')&&req.method=='POST'&&['session','poll','command'].includes(u.pathname.slice(9))){
   const op=u.pathname.slice(9);if(limited(ip+'adm-'+op,op=='poll'?120:30)){send(res,429,{e:'rate'});return}
   let b='';req.on('data',c=>{b+=c;if(b.length>20000)req.destroy()});
   req.on('end',()=>{let d;try{d=JSON.parse(b||'{}')}catch(e){send(res,400,{e:'json'});return}if(!d||typeof d!=='object'||Array.isArray(d)){send(res,400,{e:'obj'});return}
    if(op=='session'||op=='poll'){
     const uid=mkAuth(d.uid,req.headers['x-token']);if(!uid||!ADMIN_UIDS.has(uid)){send(res,403,{e:'admin'});return}
     if(op=='session'){const token=crypto.randomBytes(32).toString('hex'),exp=Date.now()+30*60*1000;ADM_SESS.set(token,{uid,exp});if(ADM_SESS.size>1000)for(const [k,v] of ADM_SESS)if(v.exp<Date.now())ADM_SESS.delete(k);send(res,200,{ok:1,token,exp});return}
     const q=db.adm[uid],c=q&&q.d&&Array.isArray(q.d.c)?q.d.c:[];send(res,200,{ok:1,c});return
    }
    const st=ADM_SESS.get(String(req.headers['x-admin-session']||''));if(!st||st.exp<Date.now()||!ADMIN_UIDS.has(st.uid)){send(res,403,{e:'session'});return}
    let c={op:String(d.op||'')};const num=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
    if(c.op=='coin'||c.op=='gem'){if(!num(d.n,-1e300,1e300)||d.n===0){send(res,400,{e:'amount'});return}c.n=d.n}
    else if(c.op=='item'){if(typeof d.k!='string'||! /^[a-zA-Z0-9_-]{1,40}$/.test(d.k)||!num(d.n,-1e9,1e9)||d.n===0){send(res,400,{e:'item'});return}c.k=d.k;c.n=d.n}
    else if(c.op=='mon'||c.op=='allMon'){if(c.op=='mon'&&(!Number.isInteger(d.id)||!((d.id>=1&&d.id<=1025)||(d.id>=90001&&d.id<=99999)))||c.op=='allMon'&&(!Array.isArray(d.ids)||d.ids.length<1||d.ids.length>1500||d.ids.some(id=>!Number.isInteger(id)||!((id>=1&&id<=1025)||(id>=90001&&id<=99999))))||!Number.isInteger(d.count)||d.count<1||d.count>1000||!Number.isInteger(d.level)||d.level<1||d.level>1000||!Number.isInteger(d.stars)||d.stars<0||d.stars>5||!Number.isInteger(d.asc)||d.asc<0||d.asc>5||!Number.isInteger(d.mi)||d.mi<0||d.mi>8||!Number.isInteger(d.zi)||d.zi<0||d.zi>7){send(res,400,{e:'pokemon'});return}Object.assign(c,{id:d.id,ids:c.op=='allMon'?[...new Set(d.ids)]:undefined,count:d.count,level:d.level,stars:d.stars,asc:d.asc,mi:d.mi,zi:d.zi,sh:d.sh?1:0,al:d.al?1:0,hf:d.hf?1:0,fullIv:d.fullIv?1:0,fullEv:d.fullEv?1:0,replaceTraits:1})}
    else if(c.op=='floor'){if(!Number.isInteger(d.n)||d.n<1||d.n>100000){send(res,400,{e:'floor'});return}c.n=d.n}
    else if(c.op=='prestige'){if(!Number.isInteger(d.n)||d.n<0||d.n>1000000){send(res,400,{e:'prestige'});return}c.n=d.n}
    else if(c.op=='prestigePoints'){if(!num(d.n,0,1e300)){send(res,400,{e:'points'});return}c.n=d.n}
    else if(c.op=='removePokemon'){if(!Number.isInteger(d.id)||d.id<1||d.id>99999){send(res,400,{e:'pokemon'});return}c.id=d.id}
    else{send(res,400,{e:'op'});return}
    c.i=crypto.randomBytes(12).toString('hex');c.t=Date.now();const cur=db.adm[st.uid],q=cur&&cur.d&&Array.isArray(cur.d.c)?cur.d.c.slice(-39):[];q.push(c);db.adm[st.uid]={h:sha('admin-panel'),d:{c:q},t:Date.now()};dirty=1;send(res,200,{ok:1,id:c.i})
   });return
  }

  if(u.pathname.startsWith('/api/adm/')&&req.method=='POST'){
  const op=u.pathname.slice(9);
  if(!ADMIN_KEY||ADMIN_KEY.length<12||req.headers['x-admin']!==ADMIN_KEY){send(res,403,{e:'admin'});return}
  let b='';req.on('data',c=>{b+=c;if(b.length>5000)req.destroy()});
  req.on('end',()=>{let d={};try{d=JSON.parse(b||'{}')}catch(e){}
   const uid=String(d.uid||'');
   if(op=='flags'){send(res,200,{ok:1,flags:Object.keys(db.flag).map(id=>Object.assign({uid:id,n:(db.lb[id]&&db.lb[id].d&&db.lb[id].d.n)||''},db.flag[id]))});return}
   if(op=='glreset'){let n=0;for(const id in db.glm){const x=db.glm[id]&&db.glm[id].d;if(!x||!x.g)continue;x.gx=0;x.x2=0;x.dn2={t:0,k:'',v:0};x.bk2=null;if(x.mod){x.mod.bl={};x.mod.sp=0;x.mod.bk=null}n++}dirty=1;send(res,200,{ok:1,membres:n});return}
   if(op=='twcap'){const m=Math.max(1,+d.floor||700);let n=0;for(const id in db.twr){const x=db.twr[id];if(x&&x.d&&(+x.d.b||0)>m){x.d.b=m;n++}}dirty=1;send(res,200,{ok:1,n,floor:m});return}
   if(!ID.test(uid)){send(res,400,{e:'id'});return}
   if(op=='purge'){let n=0;['lb','pvp','twr','wb','glm'].forEach(c=>{if(db[c][uid]){delete db[c][uid];n++}});
    const f=db.flag[uid]=db.flag[uid]||{m:0,s:[],l:[],t:0};f.m=1;f.t=Date.now();dirty=1;send(res,200,{ok:1,supprimes:n});return}
   if(op=='unflag'){delete db.flag[uid];dirty=1;send(res,200,{ok:1});return}
   if(op=='snaps'){const r=snapList(uid).map(x=>{let p=null;if(x.t){try{p=snapProg(fs.readFileSync(x.f,'utf8'))}catch(e){}}return{slot:x.slot,t:x.t,p}});send(res,200,{ok:1,s:r});return}
   if(op=='restoresnap'){const sl=+d.slot,L=snapList(uid);if(!(sl>=0&&sl<SNAPN)||!L[sl].t){send(res,404,{e:'slot'});return}let sv='';try{sv=fs.readFileSync(L[sl].f,'utf8')}catch(e){send(res,500,{e:'read'});return}
    let a=null;for(const k in db.acc){if(db.acc[k].uid===uid){a=db.acc[k];break}}if(!a||!svOk(sv)){send(res,404,{e:'acc'});return}
    a.save=sv;a.t=Math.max(Date.now(),(a.t||0)+1);dirty=1;send(res,200,{ok:1,t:a.t});return}
   send(res,404,{e:'op'})});
  return}
/* ---- Messages prives entre amis (visibles uniquement par les deux participants) ---- */
 if(u.pathname.startsWith('/api/dm/')){
  const act=u.pathname.slice(8);
  if(limited(ip+'d',240)){send(res,429,{e:'rate'});return}
  if(req.method!='POST'){send(res,404,{e:'act'});return}
  let b='';req.on('data',c=>{b+=c;if(b.length>8000)req.destroy()});
  req.on('end',()=>{let d;try{d=JSON.parse(b)}catch(e){send(res,400,{e:'json'});return}
   if(!d||typeof d!='object'){send(res,400,{e:'obj'});return}
   const uid=mkAuth(d.uid,req.headers['x-token']);if(!uid){send(res,401,{e:'auth'});return}
   if(act=='list'){const out=[];for(const k in db.dm){const p=k.split('.');if(p[0]!=uid&&p[1]!=uid)continue;const o=p[0]==uid?p[1]:p[0],c=db.dm[k],m=c.m||[],r=(c.r&&c.r[uid])||0;if(!m.length)continue;const l=m[m.length-1];out.push({u:o,x:l.x.slice(0,60),t:l.t,f:l.u==uid?1:0,n:m.filter(q=>q.u!=uid&&q.t>r).length})}
    send(res,200,{ok:1,c:out.sort((a,b)=>b.t-a.t).slice(0,80)});return}
   const to=String(d.with||d.to||'');if(!ID.test(to)||to==uid){send(res,400,{e:'to'});return}
   if(!dmFr(uid,to)){send(res,403,{e:'friends'});return}
   const k=dmKey(uid,to),c=db.dm[k]=db.dm[k]||{m:[],r:{}};
   if(act=='get'){if(d.mark){c.r[uid]=Date.now();dirty=1}send(res,200,{ok:1,m:c.m.slice(-80),r:c.r[to]||0});return}
   if(act=='send'&&!epOk(d)){send(res,409,{e:'ep'});return}
   if(act=='send'){const x=pidCensor(String(d.x||'').replace(/\s+/g,' ').trim().slice(0,300));if(!x){send(res,400,{e:'empty'});return}
    const n=Date.now(),lt=dmLast.get(uid)||0;if(n-lt<1500){send(res,429,{e:'slow'});return}dmLast.set(uid,n);
    if(db.dm[k].m.length&&db.dm[k].m[db.dm[k].m.length-1].u==uid&&db.dm[k].m[db.dm[k].m.length-1].x==x&&n-db.dm[k].m[db.dm[k].m.length-1].t<20000){send(res,429,{e:'dup'});return}
    c.m.push({u:uid,x,t:n});if(c.m.length>80)c.m.splice(0,c.m.length-80);c.r[uid]=n;dirty=1;send(res,200,{ok:1,t:n});return}
   send(res,404,{e:'act'})});return}
 const m=/^\/api\/(c|d)\/(\w+)(?:\/([^/]+))?$/.exec(u.pathname);
 if(m){
  if(!COLS[m[2]]){send(res,404,{e:'col'});return}
  const col=db[m[2]];
  if(m[1]=='c'&&req.method=='GET'){
   if(limited(ip,240)){send(res,429,{e:'rate'});return}
   const ck=(m[2]=='lb'||m[2]=='pvp'||m[2]=='twr')&&!u.searchParams.get('f')?m[2]+u.search:'',hit=ck&&/\bgzip\b/.test(String(req.headers['accept-encoding']||''))?LCH.get(ck):null;
   if(hit){res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':ORIGIN,'Cache-Control':'no-store','Vary':'Accept-Encoding','Content-Encoding':'gzip'});res.end(hit);return}
   const HID={lb:1,pvp:1,wb:1,glm:1}; /* la Tour n'est jamais masquee : tous les joueurs y apparaissent *//* les membres d'une guilde se voient toujours entre eux (sinon un joueur masqué perd sa guilde) */const gq=m[2]=='glm'&&u.searchParams.get('f')=='g';let L=Object.keys(col).filter(id=>!(HID[m[2]]&&!gq&&hidden(id))).map(id=>({id,d:col[id].d}));
   const f=u.searchParams.get('f'),v=u.searchParams.get('v');
   if(f){if(u.searchParams.get('op')=='ac')L=L.filter(x=>x.d&&Array.isArray(x.d[f])&&x.d[f].map(String).includes(v));else L=L.filter(x=>String(x.d&&x.d[f])===v)}
   const ob=u.searchParams.get('ob');
   if(ob){const dir=u.searchParams.get('dir')=='asc'?1:-1;L.sort((a,b)=>dir*((+a.d[ob]||0)-(+b.d[ob]||0)))}
   L=L.slice(0,Math.min(+u.searchParams.get('lim')||200,2000));
   /* photos de profil : na=1 = aucune (le jeu les a déjà), sinon seulement pour les 150 premiers du classement */
   if(m[2]=='lb'&&!f&&L.length>20){const na=u.searchParams.get('na')=='1';L=L.map((x,i)=>x.d&&x.d.ai&&(na||i>=150)?{id:x.id,d:Object.assign({},x.d,{ai:''})}:x)}
   sendZ(req,res,JSON.stringify({docs:L}),ck);return}
  if(m[1]=='d'&&m[3]&&ID.test(m[3])){
    if(req.method=='GET'){if(m[2]=='adm'&&req.headers['x-admin']!==ADMIN_KEY&&mkAuth(m[3],req.headers['x-token'])!==m[3]){send(res,403,{e:'admin'});return}const x=col[m[3]];send(res,200,x?{exists:true,id:m[3],d:x.d}:{exists:false,id:m[3]});return}
   if(req.method=='PUT'){
    if(limited(ip+'w',40)){send(res,429,{e:'rate'});return}
    const tok=req.headers['x-token'];if(!tok||tok.length<16||tok.length>100){send(res,401,{e:'token'});return}
    if(m[2]=='adm'&&(!ADMIN_KEY||ADMIN_KEY.length<12||req.headers['x-admin']!==ADMIN_KEY)){send(res,403,{e:'admin'});return}
    let b='';req.on('data',c=>{b+=c;if(b.length>MAXDOC){req.destroy()}});
    req.on('end',()=>{let d;try{d=JSON.parse(b)}catch(e){send(res,400,{e:'json'});return}
     if(!d||typeof d!='object'||Array.isArray(d)){send(res,400,{e:'obj'});return}
     if(m[2]!='adm'&&!epOk(d)){send(res,409,{e:'ep'});return}
     const x=col[m[3]],h=sha(tok);
     if(x&&x.h!==h&&m[2]!='adm'){send(res,403,{e:'owner'});return}
     if(!x&&Object.keys(col).length>=MAXDOCS){send(res,507,{e:'full'});return}
     const bossBefore=m[2]==='wb'?actBossState(d.k):null;
     // An authenticated replay, prestige or older device cannot lower a published Tower best.
     if(m[2]==='twr'&&x&&x.d&&x.d.ep===d.ep&&(+x.d.rs||1)===(+d.rs||1)&&(+x.d.b||0)>=(+d.b||0)){if((+x.d.b||0)>(+d.b||0)){for(const k of ['tm','mv','it','lv','sx','up'])if(x.d[k]!=null)d[k]=x.d[k]}d.b=x.d.b;d.bt=x.d.bt||d.bt}
     col[m[3]]={h,d:clean(d),t:Date.now()};dirty=1;if(m[2]=='lb'){try{setFlag(m[3],'l',lbSus(d));actJoin(m[3],col[m[3]].d)}catch(e){}}
     if(m[2]==='wb')actBossChanged(d.k,bossBefore);send(res,200,{ok:1})});
    return}
  }
  send(res,400,{e:'bad'});return}
 // fichiers statiques
 let p=decodeURIComponent(u.pathname);if(p=='/')p='/index.html';
 const f=path.normalize(path.join(STATIC,p));
 if(!f.startsWith(path.resolve(STATIC))||f.includes(path.sep+'server'+path.sep)){res.writeHead(404);res.end('404');return}
 fs.readFile(f,(e,buf)=>{if(e){res.writeHead(404);res.end('404');return}
  res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream','Cache-Control':p=='/sw.js'||p=='/index.html'?'no-cache':(p.indexOf('/img/')==0?'public, max-age=2592000, immutable':'public, max-age=3600')});res.end(buf)});
}).listen(PORT,()=>console.log('Idle Dex sur http://localhost:'+PORT));
