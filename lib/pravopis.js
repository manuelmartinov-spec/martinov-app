/* Pravopis – provera reči (srpski latinica + engleski) i kvačice (č ć š ž đ) u poljima za tekst.
   Podaci: lib/pravopis/sr.txt i en.txt (pravi ih tools/pravopis/napravi.py; izvori i licence u lib/pravopis/IZVORI.txt).
   Upotreba: Pravopis.watch({sel:'textarea', ...}); Pravopis.scan(); Pravopis.learn([...tekstovi], pouzdano)
   Kako radi:
   - reč bez kvačica koja postoji samo sa kvačicama (covek → čovek, moze → može) se ispravi sama čim se otkuca razmak/znak
     (ako je jasno koja je reč; Ctrl+Z ili „vrati“ poništava); ako ima više mogućnosti, ponudi se ispod polja;
   - reč koje nema ni u srpskom ni u engleskom rečniku ponudi se ispod polja sa predlozima i dugmetom „+ u rečnik“;
   - imena (velikim slovom), skraćenice (MDF, PDV), brojevi, mejl i adrese sajtova se ne proveravaju. */
(function(){
'use strict';
if(window.Pravopis)return;
const BASE=(()=>{try{const s=document.currentScript&&document.currentScript.src;if(s)return s.replace(/[^/]*$/,'')}catch(e){}return 'lib/'})();
const LS=k=>{try{return localStorage.getItem(k)}catch(e){return null}};
const LSset=(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}};
const opt={on:LS('mt.pv.on')!=='0',auto:LS('mt.pv.auto')!=='0'};
const SR=new Set(),EN=new Set(),FR=new Map(),FE=new Map(),USER=new Set(),IGN=new Set(['sto']),LEARN=new Set();
let FOLD=null,loaded=false,loadP=null,store=null,cfg={sel:'textarea',skip:'[data-no-pv]'};
const LET='A-Za-zČĆŠŽĐčćšžđ';
const TOK=new RegExp('['+LET+']+(?:[-\'’]['+LET+']+)*','g');
const DIA=/[čćšžđ]/i;
const lower=w=>w.toLocaleLowerCase('sr');
const fold=w=>lower(w).replace(/[čć]/g,'c').replace(/š/g,'s').replace(/ž/g,'z').replace(/đ/g,'dj');
const isCap=w=>w[0]!==lower(w[0]);
const isUpper=w=>w===w.toLocaleUpperCase('sr')&&w!==lower(w);
/* ---------- podaci ---------- */
function decode(txt,set,fr){let prev='';const L=txt.split('\n');
  for(let i=0;i<L.length;i++){const l=L[i];if(!l)continue;const n=l.charCodeAt(0)-48;let r=l.slice(1),f=0;const t=r.indexOf('\t');
    if(t>=0){f=r.charCodeAt(t+1)-96;r=r.slice(0,t)}const w=prev.slice(0,n)+r;prev=w;set.add(w);if(f)fr.set(w,f)}}
function load(){if(loadP)return loadP;
  loadP=Promise.all(['sr','en'].map(n=>fetch(BASE+'pravopis/'+n+'.txt').then(r=>{if(!r.ok)throw new Error(n);return r.text()})))
    .then(([s,e])=>{decode(s,SR,FR);decode(e,EN,FE);FOLD=new Map();
      for(const w of SR){if(!DIA.test(w))continue;const k=fold(w);let a=FOLD.get(k);if(!a)FOLD.set(k,a=[]);a.push(w)}
      for(const a of FOLD.values())a.sort((x,y)=>fq(y)-fq(x)||(isCap(x)?1:0)-(isCap(y)?1:0));
      loaded=true;pendLearn.splice(0).forEach(a=>learn(a[0],a[1]));return true})
    .catch(e=>{loadP=null;throw e});
  return loadP}
const fq=w=>FR.get(w)||FR.get(lower(w))||0;
const fqe=w=>FE.get(w)||FE.get(lower(w))||0;
const inSR=w=>SR.has(w)||SR.has(lower(w));
const inEN=w=>EN.has(w)||EN.has(lower(w));
const mine=w=>{const l=lower(w);return USER.has(l)||LEARN.has(l)};
const known=w=>inSR(w)||inEN(w)||mine(w);
/* varijante sa kvačicama za reč (bez nje same) – najčešća prva; mala slova ostaju mala (osim imena zemalja itd.) */
function variants(w){if(!FOLD)return [];const a=FOLD.get(fold(w))||[];const l=lower(w);return a.filter(v=>lower(v)!==l)}
function keepCase(src,dst){if(isUpper(src)&&src.length>1)return dst.toLocaleUpperCase('sr');if(isCap(src))return dst[0].toLocaleUpperCase('sr')+dst.slice(1);return dst}
/* ---------- procena jedne reči ---------- */
/* vraća null (u redu) ili {t:'auto'|'kv'|'soft'|'err', w, s:[predlozi]} */
function judge(w,srCtx){
  if(w.length<2)return null;
  if(isUpper(w)&&w.length<=6)return null;                 /* MDF, PDV, RAL */
  const l=lower(w),dia=DIA.test(w);
  if(known(w)){
    if(dia||IGN.has(l))return null;
    const vs=variants(w).filter(v=>!isCap(v));if(!vs.length)return null;
    const fs=fq(vs[0]),fw=fq(w);
    if(!inSR(w)&&inEN(w)&&srCtx&&fs>=10&&fqe(w)<fs+2)return {t:vs.length===1||fs-fq(vs[1])>=3?'auto':'kv',w,s:vs.slice(0,3)};
    if(inSR(w)&&fs-fw>=4&&fs>=12)return {t:'soft',w,s:vs.slice(0,2)};
    return null}
  const vs=variants(w);
  if(vs.length){
    const ok=vs.filter(v=>!isCap(v)||isCap(w));const c=ok.length?ok:vs;
    const sure=c.length===1||fq(c[0])-fq(c[1])>=3;
    return {t:sure?'auto':'kv',w,s:c.slice(0,3)}}
  if(isCap(w))return null;                                  /* ime, naziv */
  return {t:'err',w,s:null}}
/* predlozi za nepoznatu reč: jedna izmena (slovo više/manje/drugo/zamenjeno mesto) + kvačice */
const ABC='abcdefghijklmnoprstuvzčćšžđ'+'qwxy';
function suggest(w){const l=lower(w),seen=new Map();
  const add=c=>{if(c===l||seen.has(c))return;let s=0;if(SR.has(c))s=fq(c)+3;else if(EN.has(c))s=fqe(c)+2;else if(USER.has(c)||LEARN.has(c))s=6;else return;seen.set(c,s)};
  const ed=[];for(let i=0;i<=l.length;i++){const a=l.slice(0,i),b=l.slice(i);
    if(b)ed.push(a+b.slice(1));if(b.length>1)ed.push(a+b[1]+b[0]+b.slice(2));
    for(const ch of ABC){if(b)ed.push(a+ch+b.slice(1));ed.push(a+ch+b)}}
  for(const c of ed){add(c);if(FOLD&&!DIA.test(c)){const v=FOLD.get(fold(c));if(v)v.forEach(x=>{if(!isCap(x))add(x)})}}
  if(FOLD){const v=FOLD.get(fold(l));if(v)v.forEach(x=>add(lower(x)))}
  return [...seen.entries()].sort((a,b)=>b[1]-a[1]).slice(0,4).map(x=>keepCase(w,x[0]))}
/* ---------- tekst ---------- */
function tokens(text){const out=[];const chunks=/\S+/g;let m;
  while((m=chunks.exec(text))){const ch=m[0];if(/@|:\/\/|^www\.|\.(rs|com|net|org|ba|hr|me|eu|de|hu)\b/i.test(ch))continue;
    let t;TOK.lastIndex=0;while((t=TOK.exec(ch))){const s=m.index+t.index;const w=t[0];
      const pre=text[s-1]||'',post=text[s+w.length]||'';if(/\d/.test(pre)||/\d/.test(post))continue;out.push({w,s,e:s+w.length})}}
  return out}
function srContext(toks){let s=0,e=0;for(const t of toks){if(inSR(t.w))s++;else if(inEN(t.w))e++}return s>=e}
function analyze(text){const toks=tokens(text),ctx=srContext(toks),out=[];
  for(const t of toks){const j=judge(t.w,ctx);if(j){j.i=t.s;j.e=t.e;out.push(j)}}return out}
/* ---------- učenje (reči iz cenovnika i ranijih dokumenata) ---------- */
const pendLearn=[];
function learn(texts,trusted){if(!loaded){pendLearn.push([texts,trusted]);return}
  const cnt=new Map();for(const tx of texts||[]){if(!tx)continue;for(const t of tokens(String(tx))){const l=lower(t.w);if(l.length<3||known(l)||isCap(t.w))continue;
    if(!DIA.test(l)&&variants(l).length)continue;cnt.set(l,(cnt.get(l)||0)+1)}}
  for(const [l,n] of cnt)if(trusted||n>=2)LEARN.add(l);rescan()}
/* ---------- sopstveni rečnik ---------- */
function setUser(d){USER.clear();IGN.clear();IGN.add('sto');(d&&d.words||[]).forEach(w=>USER.add(lower(w)));(d&&d.ign||[]).forEach(w=>IGN.add(lower(w)));rescan()}
function saveUser(){const d={words:[...USER].sort(),ign:[...IGN].filter(x=>x!=='sto').sort()};LSset('mt.pv.user',JSON.stringify(d));if(store&&store.save)try{store.save(d)}catch(e){}}
try{const d=JSON.parse(LS('mt.pv.user')||'null');if(d)setUser(d)}catch(e){}
/* ---------- izgled ---------- */
const CSS=`.pv-bar{display:flex;flex-wrap:wrap;gap:5px 6px;align-items:center;margin:5px 0 2px;font:12.5px/1.35 inherit;color:#55606C}
.pv-bar[hidden]{display:none}
.pv-bar .pv-l{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#8A7A60;font-weight:600;margin-right:2px}
.pv-bar button{font:inherit;font-size:12.5px;border:1px solid #E2DCD2;background:#fff;color:#232B36;border-radius:999px;padding:3px 9px;cursor:pointer;line-height:1.3;min-height:28px}
.pv-bar button:hover{border-color:#B99C71}
.pv-bar .pv-kv{background:#F3ECE1;border-color:#E3D3B8}
.pv-bar .pv-kv b{color:#7A5B2E}
.pv-bar .pv-bad{color:#B0412E;text-decoration:underline wavy #B0412E;text-underline-offset:3px;font-weight:600;margin:0 1px}
.pv-bar .pv-add{border-style:dashed;color:#55606C}
.pv-bar .pv-x{border:0;background:none;color:#8A93A0;padding:3px 4px;min-height:0}
.pv-bar .pv-all{background:#333F50;color:#fff;border-color:#333F50}
.pv-bar .pv-done{font-size:12px;color:#2F7D57}
.pv-bar .pv-done button{border:0;background:none;color:#2F7D57;text-decoration:underline;padding:2px 4px;min-height:0}
.pv-bar .pv-sep{width:100%;height:0}`;
function style(){if(document.getElementById('pv-css'))return;const s=document.createElement('style');s.id='pv-css';s.textContent=CSS;document.head.appendChild(s)}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
/* ---------- polja ---------- */
const ST=new WeakMap();/* ta → {iss:[], done:[{i,from,to,at}], tm} */
const st=ta=>{let s=ST.get(ta);if(!s)ST.set(ta,s={iss:[],done:[],tm:0});return s};
let busy=false;
function matches(el){return el&&el.tagName==='TEXTAREA'&&el.matches(cfg.sel)&&!el.closest(cfg.skip)&&!el.readOnly&&!el.disabled}
function barFor(ta,make){let b=ta.nextElementSibling;if(b&&b.classList.contains('pv-bar'))return b;if(!make)return null;
  b=document.createElement('div');b.className='pv-bar';b.hidden=true;b.setAttribute('role','group');b.setAttribute('aria-label','Pravopis');ta.insertAdjacentElement('afterend',b);return b}
function replace(ta,s,e,txt){busy=true;try{
  if(document.activeElement!==ta)ta.focus({preventScroll:true});ta.setSelectionRange(s,e);let ok=false;
  try{ok=document.execCommand('insertText',false,txt)}catch(x){}
  if(!ok||ta.value.slice(s,s+txt.length)!==txt){ta.setRangeText(txt,s,e,'end');ta.dispatchEvent(new Event('input',{bubbles:true}))}}finally{busy=false}}
function check(ta){if(!loaded||!opt.on||!ta.isConnected)return;const s=st(ta);s.iss=analyze(ta.value);
  const now=Date.now();s.done=s.done.filter(d=>now-d.at<8000&&ta.value.slice(d.i,d.i+d.to.length)===d.to);draw(ta)}
function draw(ta){const s=st(ta);const iss=s.iss;
  const kv=iss.filter(x=>x.t==='auto'||x.t==='kv'),soft=iss.filter(x=>x.t==='soft'),err=iss.filter(x=>x.t==='err').slice(0,6);
  if(!kv.length&&!soft.length&&!err.length&&!s.done.length){const b=barFor(ta,false);if(b){b.hidden=true;b.innerHTML=''}return}
  const b=barFor(ta,true);let h='';
  if(s.done.length&&document.activeElement===ta)h+=`<span class="pv-done">✓ Kvačice: ${s.done.slice(-3).map((d,i)=>`${esc(d.from)} → ${esc(d.to)}`).join(', ')}<button type="button" data-pv="undo">vrati</button></span><span class="pv-sep"></span>`;
  if(kv.length){h+='<span class="pv-l">Kvačice</span>';
    kv.forEach(x=>{const k=s.iss.indexOf(x);x.s.forEach((v,j)=>{h+=`<button type="button" class="pv-kv" data-pv="fix" data-k="${k}" data-j="${j}" title="Zameni ${esc(x.w)} sa ${esc(keepCase(x.w,v))}">${j?'':esc(x.w)+' → '}<b>${esc(keepCase(x.w,v))}</b></button>`})});
    if(kv.length>1)h+=`<button type="button" class="pv-all" data-pv="all">Ispravi sve (${kv.length})</button>`;
    h+='<span class="pv-sep"></span>'}
  if(soft.length){h+='<span class="pv-l">Možda</span>';
    soft.forEach(x=>{const k=s.iss.indexOf(x);h+=`<button type="button" class="pv-kv" data-pv="fix" data-k="${k}" data-j="0">${esc(x.w)} → <b>${esc(keepCase(x.w,x.s[0]))}</b>?</button><button type="button" class="pv-x" data-pv="ign" data-k="${k}" title="„${esc(x.w)}“ je dobro – ne pitaj više" aria-label="${esc(x.w)} je dobro, ne pitaj više">✕</button>`});
    h+='<span class="pv-sep"></span>'}
  if(err.length){h+='<span class="pv-l">Proveri</span>';
    err.forEach(x=>{const k=s.iss.indexOf(x);if(!x.s)x.s=suggest(x.w);
      h+=`<span class="pv-bad">${esc(x.w)}</span>`+x.s.map((v,j)=>`<button type="button" data-pv="fix" data-k="${k}" data-j="${j}" title="Zameni sa ${esc(v)}">${esc(v)}</button>`).join('')+
        `<button type="button" class="pv-add" data-pv="add" data-k="${k}" title="„${esc(x.w)}“ je dobro napisano – dodaj u moj rečnik">+ u rečnik</button>`});}
  b.innerHTML=h;b.hidden=false;b.__shown=iss.map(x=>({...x}))}
function fixOne(ta,x,v){const cur=ta.value.slice(x.i,x.e);if(cur!==x.w)return false;const to=keepCase(x.w,v);replace(ta,x.i,x.e,to);return {from:x.w,to,i:x.i}}
/* posle razmaka/znaka: poslednja otkucana reč dobija kvačice ako je jasno */
function autoFix(ta,ev){if(!opt.auto||busy||(ev&&ev.isComposing))return;const c=ta.selectionStart;if(c!==ta.selectionEnd||c<2)return;
  const ch=ta.value[c-1];if(!/[\s.,;:!?)"'”»…]/.test(ch))return;
  let s=c-1;while(s>0&&new RegExp('['+LET+'\\-\'’]').test(ta.value[s-1]))s--;const w=ta.value.slice(s,c-1).replace(/^[-'’]+|[-'’]+$/g,'');if(w.length<2)return;
  const st0=ta.value.slice(0,s).search(/\S+$/);const chunk=ta.value.slice(st0<0?s:st0,c);if(/@|:\/\/|www\./i.test(chunk))return;
  if(/\d/.test(ta.value[s-1]||''))return;
  const ctx=srContext(tokens(ta.value));const j=judge(w,ctx);if(!j||j.t!=='auto')return;
  const to=keepCase(w,j.s[0]);const e=s+w.length;replace(ta,s,e,to);const d=to.length-w.length;ta.setSelectionRange(c+d,c+d);
  st(ta).done.push({i:s,from:w,to,at:Date.now()})}
function onInput(e){const ta=e.target;if(!matches(ta)||busy||!opt.on)return;
  if(!loaded){load().then(()=>check(ta)).catch(()=>{});return}
  if(e.inputType!=='insertFromPaste')autoFix(ta,e);
  const s=st(ta);clearTimeout(s.tm);s.tm=setTimeout(()=>check(ta),350)}
function onFocus(e){const ta=e.target;if(!matches(ta)||!opt.on)return;ta.spellcheck=false;if(!ta.lang)ta.lang='sr-Latn';
  load().then(()=>check(ta)).catch(()=>{})}
function onBlur(e){const ta=e.target;if(!matches(ta)||!loaded)return;setTimeout(()=>{if(ta.isConnected&&document.activeElement!==ta){const s=st(ta);s.done=[];check(ta)}},150)}
function onDown(e){const b=e.target.closest&&e.target.closest('.pv-bar button');if(b)e.preventDefault()}
function onClick(e){const b=e.target.closest&&e.target.closest('.pv-bar button');if(!b)return;const bar=b.closest('.pv-bar');const ta=bar.previousElementSibling;if(!ta||ta.tagName!=='TEXTAREA')return;
  e.preventDefault();e.stopPropagation();const s=st(ta);s.iss=analyze(ta.value);const a=b.dataset.pv;
  const pick=()=>(bar.__shown||[])[+b.dataset.k]||null;
  if(a==='undo'){for(const d of s.done.slice().reverse()){if(ta.value.slice(d.i,d.i+d.to.length)===d.to)replace(ta,d.i,d.i+d.to.length,d.from)}s.done=[];check(ta);return}
  if(a==='all'){const kv=s.iss.filter(x=>x.t==='auto'||x.t==='kv').sort((p,q)=>q.i-p.i);for(const x of kv)fixOne(ta,x,x.s[0]);check(ta);return}
  const x=pick();if(!x){check(ta);return}
  const live=s.iss.find(y=>y.i===x.i&&y.w===x.w)||x;
  if(a==='fix'){const v=(x.s||[])[+b.dataset.j];if(v)fixOne(ta,live,v);check(ta);return}
  if(a==='add'){USER.add(lower(x.w));saveUser();rescan();return}
  if(a==='ign'){IGN.add(lower(x.w));saveUser();rescan();return}}
function rescan(){if(!loaded)return;document.querySelectorAll(cfg.sel).forEach(ta=>{if(matches(ta)&&(ST.has(ta)||document.activeElement===ta))check(ta)})}
function scan(){if(!opt.on)return;load().then(()=>{document.querySelectorAll(cfg.sel).forEach(ta=>{if(matches(ta)&&ta.value.trim()){ta.spellcheck=false;check(ta)}})}).catch(()=>{})}
function watch(o){Object.assign(cfg,o||{});store=cfg.store||null;style();
  document.addEventListener('input',onInput,true);document.addEventListener('focusin',onFocus,true);document.addEventListener('focusout',onBlur,true);
  document.addEventListener('pointerdown',onDown,true);document.addEventListener('mousedown',onDown,true);document.addEventListener('click',onClick,true)}
function setOpt(k,v){opt[k]=!!v;LSset('mt.pv.'+k,v?'1':'0');if(k==='on'&&!v)document.querySelectorAll('.pv-bar').forEach(b=>{b.hidden=true;b.innerHTML=''});if(k==='on'&&v)scan()}
window.Pravopis={watch,scan,learn,load,setUser,setOpt,opt,analyze:t=>loaded?analyze(t):null,suggest:w=>loaded?suggest(w):null,
  user:()=>({words:[...USER].sort(),ign:[...IGN].filter(x=>x!=='sto').sort()}),
  setWords(list){USER.clear();(list||[]).forEach(w=>{w=lower(String(w).trim());if(w)USER.add(w)});saveUser();rescan()},
  get ready(){return loaded}};
})();
