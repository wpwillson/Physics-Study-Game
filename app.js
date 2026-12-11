/* AP Physics Study Showdown: single-player study version of the classroom game.
   Question data is loaded from data/<course>.bin, which tools/build_study.py writes
   gzip-compressed and scrambled so the answer keys are not sitting in readable files.
   The scrambling only discourages casual copying; it is not encryption. */
"use strict";
(()=>{
const SEED=0x5f3759df; // must match SEED in tools/build_study.py
const $=s=>document.querySelector(s),app=$("#app");
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const LET="ABCD";
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const mem={};
const store={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return k in mem?mem[k]:d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){mem[k]=v}}};
const session={get(){try{return JSON.parse(sessionStorage.getItem("sg-game"))}catch(e){return null}},set(v){try{v?sessionStorage.setItem("sg-game",JSON.stringify(v)):sessionStorage.removeItem("sg-game")}catch(e){}}};
const KIND={C:"Conceptual",B:"Basic application",R:"Reasoning/application"};
const COURSES={p1:"AP Physics 1",cm:"AP Physics C: Mechanics",em:"AP Physics C: E&M"};
const LENGTHS={quick:{name:"Quick",n:[5,4,2]},standard:{name:"Standard",n:[10,8,5]},long:{name:"Long",n:[15,12,8]}};
const ROUNDS=[{name:"Rapid Fire",k:"C",pts:100,t:45},{name:"Double Down",k:"B",pts:200,t:90},{name:"Deep Dive",k:"R",pts:300,t:150}];

const param=new URLSearchParams(location.search).get("course");
const locked=COURSES[param]?param:null;
let course=locked||(COURSES[store.get("sg-course","")]?store.get("sg-course",""):null);
let D=null,loadErr="",S=null,tick=null;
const cache={};

/* ---------- data ---------- */
function unscramble(b,c){
  let x=SEED>>>0;for(const ch of c)x=Math.imul(x^ch.charCodeAt(0),16777619)>>>0;if(!x)x=1;
  for(let i=0;i<b.length;i++){x^=x<<13;x>>>=0;x^=x>>>17;x^=x<<5;x>>>=0;b[i]^=x&255}
}
async function load(c){
  if(cache[c])return cache[c];
  if(typeof DecompressionStream!=="function")throw new Error("old");
  const r=await fetch("data/"+c+".bin",{cache:"no-cache"});if(!r.ok)throw new Error("net");
  const b=new Uint8Array(await r.arrayBuffer());unscramble(b,c);
  const txt=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  return cache[c]=JSON.parse(txt);
}
const unitNums=()=>D.units.map((_,i)=>i+D.start);
const UN=u=>D.units[u-D.start]||"";

/* question HTML is rebuilt from an allow-list; images only from the bundled data */
const OK_TAGS=new Set(["P","EM","I","B","STRONG","SUB","SUP","BR","DIV","SPAN","IMG"]);
function safeHTML(h){
  const doc=new DOMParser().parseFromString("<div>"+h+"</div>","text/html");
  const walk=n=>Array.from(n.childNodes).map(c=>{
    if(c.nodeType===3)return esc(c.textContent);
    if(c.nodeType!==1||!OK_TAGS.has(c.tagName))return c.nodeType===1?walk(c):"";
    const t=c.tagName.toLowerCase();
    if(t==="br")return "<br>";
    if(t==="img"){const f=(c.getAttribute("src")||"").replace(/^IMG:/,"");const u=D.media[f];const h=parseFloat(c.getAttribute("data-h"));
      const eq=c.classList.contains("eq")?` class="eq" style="height:${h>0&&h<8?h.toFixed(2):"1.4"}em"`:"";
      return u&&/^data:image\/(png|svg\+xml|jpeg|gif);base64,[A-Za-z0-9+\/=]+$/.test(u)?`<img src="${u}" alt="${esc(c.getAttribute("alt")||"Diagram")}"${eq}>`:""}
    if(t==="span")return c.classList.contains("mt")?`<span class="mt">${esc(c.textContent)}</span>`:walk(c);
    return `<${t}>${walk(c)}</${t}>`;
  }).join("");
  return walk(doc.body.firstChild);
}
function mathify(el){
  if(!el)return;
  if(window.renderMathInElement){try{renderMathInElement(el,{delimiters:[{left:"\\(",right:"\\)",display:false}],throwOnError:false})}catch(e){}return}
  el.querySelectorAll(".mt").forEach(m=>{let t=m.textContent.replace(/^\\\(|\\\)$/g,"").replace(/\\displaystyle/g,"");
    for(let k=0;k<3;k++)t=t.replace(/\\(?:text|mathrm)\{([^{}]*)\}/g,"$1").replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g,"($1)/($2)").replace(/\\sqrt\{([^{}]*)\}/g,"√($1)");
    const sym={pi:"π",theta:"θ",tau:"τ",lambda:"λ",omega:"ω",alpha:"α",mu:"μ",Delta:"Δ",le:"≤",ge:"≥",times:"×",cdot:"·",circ:"°",to:"→",infty:"∞",int:"∫"};
    t=t.replace(/\\([a-zA-Z]+)/g,(a,w)=>sym[w]??w).replace(/\^\{?2\}?/g,"²").replace(/\^\{?3\}?/g,"³").replace(/\\[ ,;!]/g," ").replace(/[{}]/g,"");m.textContent=t});
}
const say=t=>{$("#live").textContent=t};
const save=()=>session.set(S?{...S,run:false}:null);

/* ---------- header ---------- */
function head(label,hot,inGame){
  $("#cname").textContent=course?COURSES[course]:"AP Physics";
  $("#hdr").textContent=label;$("#hdr").classList.toggle("hot",!!hot);$("#quit").hidden=!inGame;
}

/* ---------- course choice and loading ---------- */
function pickView(){
  head("Choose a course");
  app.innerHTML=`<section class="card splash"><div class="big" style="font-size:clamp(28px,4vw,40px)">Which course are you studying?</div>
    <div class="courses">${Object.entries(COURSES).map(([k,n])=>`<button class="btn" data-course="${k}">${esc(n)}</button>`).join("")}</div></section>`;
}
async function openCourse(c){
  course=c;if(!locked)store.set("sg-course",c);D=null;loadErr="";
  head("Loading");app.innerHTML=`<section class="card splash"><p>Loading ${esc(COURSES[c])} questions…</p></section>`;
  try{D=await load(c)}catch(e){loadErr=e.message==="old"?"This browser is too old to run the game. Please update Chrome, Edge, Safari or Firefox, then reload.":"The questions didn't load. Check your internet connection, then reload the page."}
  if(course!==c)return;
  const saved=session.get();
  if(D&&saved&&saved.course===c&&saved.rounds){S=saved;render();if(S.view==="q"&&S.timed&&!cur().done)startTimer();return}
  setupView();
}

/* ---------- setup ---------- */
function setupView(){
  stopTimer();S=null;save();
  if(!course)return pickView();
  if(!D){head("Setup");app.innerHTML=`<section class="card splash"><p class="err">${esc(loadErr||"Loading…")}</p></section>`;return}
  head("Setup");
  const nums=unitNums(),avail=nums.filter(u=>D.items.some(q=>q.u===u));
  const p=store.get("sg-setup-"+course,null)||{units:avail,len:"standard",timed:true,frq:true};
  p.units=p.units.filter(u=>avail.includes(u));if(!p.units.length)p.units=avail.slice();
  const best=store.get("sg-best-"+course,0);
  app.innerHTML=`<section class="card">
    <h2>Set up your study game</h2>
    <div class="field"><span class="lbl" id="ul">Units</span><div class="units" role="group" aria-labelledby="ul">${nums.map(u=>{const n=D.items.filter(q=>q.u===u).length;
      return `<label class="${n?"":"off"}"><input type="checkbox" id="u${u}" ${n&&p.units.includes(u)?"checked":""} ${n?"":"disabled"}><span>Unit ${u}: ${esc(UN(u))}<small>${n?n+" questions":"Not available yet"}</small></span></label>`}).join("")}</div>
      <div class="trow" style="margin-top:6px"><button class="link" id="all">Select all</button><button class="link" id="none">Clear</button></div></div>
    <div class="field"><span class="lbl">Game length</span><div class="seg" id="len">${Object.entries(LENGTHS).map(([k,v])=>`<button data-len="${k}" class="${p.len===k?"on":""}" aria-pressed="${p.len===k}">${v.name}<small>${v.n.join(" + ")} questions</small></button>`).join("")}</div></div>
    <div class="field"><span class="lbl">Timer</span><div class="seg" id="tm"><button data-t="1" class="${p.timed?"on":""}" aria-pressed="${!!p.timed}">On<small>Bonus points for fast answers</small></button><button data-t="0" class="${p.timed?"":"on"}" aria-pressed="${!p.timed}">Off<small>Take your time</small></button></div></div>
    <label class="chk"><input type="checkbox" id="frq" ${p.frq?"checked":""}> Finish with an FRQ practice prompt</label>
    <p id="err" class="err" role="alert"></p>
    <div class="trow"><span class="note">${best?`Your best score: <b>${best}</b>`:"Rounds: Rapid Fire (conceptual), Double Down (basic application), Deep Dive (reasoning)."}</span><span class="sp"></span>
      ${locked?"":`<button class="link" id="chg">Change course</button>`}<button id="start" class="go big">Start game</button></div>
  </section>`;
  const segPick=(id,attr,set)=>$(id).onclick=e=>{const b=e.target.closest("button");if(!b)return;$(id).querySelectorAll("button").forEach(x=>{x.classList.toggle("on",x===b);x.setAttribute("aria-pressed",x===b)});set(b.getAttribute(attr))};
  segPick("#len","data-len",v=>p.len=v);segPick("#tm","data-t",v=>p.timed=v==="1");
  $("#all").onclick=()=>avail.forEach(u=>$("#u"+u).checked=true);
  $("#none").onclick=()=>avail.forEach(u=>$("#u"+u).checked=false);
  if(!locked)$("#chg").onclick=()=>{course=null;D=null;store.set("sg-course","");pickView()};
  $("#start").onclick=()=>{
    p.units=avail.filter(u=>$("#u"+u).checked);p.frq=$("#frq").checked;
    if(!p.units.length){$("#err").textContent="Pick at least one unit.";return}
    store.set("sg-setup-"+course,p);
    const ids=D.items.map((q,i)=>i).filter(i=>p.units.includes(D.items[i].u));
    newGame(ids,LENGTHS[p.len].n,p.timed,p.frq,false);
  };
}
const mkQ=cid=>{const o=shuffle(D.items[cid].c.map((_,i)=>i));return{cid,o,a:o.indexOf(D.items[cid].a),pick:null,got:0,done:false}};
function newGame(ids,counts,timed,frqOn,retry){
  const rounds=ROUNDS.map((R,k)=>({name:(retry?"Second Chance: ":"")+R.name,pts:R.pts,t:R.t,qs:shuffle(ids.filter(i=>D.items[i].k===R.k)).slice(0,retry?999:counts[k]).map(mkQ)})).filter(r=>r.qs.length);
  if(!rounds.length){const e=$("#err");if(e)e.textContent="No questions match those units.";return}
  const used=new Set(rounds.flatMap(r=>r.qs.map(q=>D.items[q.cid].u)));
  const fs=(D.frqs||[]).map((f,i)=>i).filter(i=>used.has(D.frqs[i].u));
  S={course,rounds,r:0,i:0,view:"intro",score:0,streak:0,bestStreak:0,timed,left:rounds[0].t,run:false,retry,
     frq:frqOn&&fs.length?{f:shuffle(fs)[0],show:false,got:[],pts:0}:null,saved:false};
  save();render();
}

/* ---------- timer ---------- */
function stopTimer(){clearInterval(tick);tick=null;if(S)S.run=false}
function startTimer(){
  if(!S||!S.timed||S.left<=0)return;S.run=true;clearInterval(tick);
  tick=setInterval(()=>{S.left--;paintTimer();if(S.left<=0){stopTimer();if(S.view==="q"&&!cur().done)choose(-1)}},1000);paintTimer();
}
const fmt=s=>Math.floor(s/60)+":"+String(s%60).padStart(2,"0");
function paintTimer(){
  const c=$("#clock"),b=$("#tbar");if(!c||!S)return;const t=S.rounds[S.r].t;
  c.textContent=S.left>0?fmt(S.left):"Time!";c.classList.toggle("out",S.left<=0);b.style.width=(100*Math.max(0,S.left)/t)+"%";
}

/* ---------- views ---------- */
const cur=()=>S.rounds[S.r].qs[S.i];
const answered=()=>S.rounds.flatMap(r=>r.qs).filter(q=>q.done);
function hud(){
  const a=answered(),ok=a.filter(q=>q.pick===q.a).length;
  return `<div class="hud"><span>Score<b>${S.score}</b></span><span class="${S.streak>=3?"hot":""}">Streak<b>${S.streak}</b></span><span>Correct<b>${ok}/${a.length}</b></span></div>`;
}
function render(){
  if(!S)return setupView();
  ({intro:introView,q:qView,frq:frqView,summary:summaryView})[S.view]();
  save();
}
function introView(){
  const r=S.rounds[S.r];head(`Round ${S.r+1} of ${S.rounds.length}`,true,true);
  app.innerHTML=hud()+`<section class="card splash"><div class="note">Round ${S.r+1} of ${S.rounds.length}</div><div class="big">${esc(r.name)}</div>
    <p>${r.qs.length} question${r.qs.length>1?"s":""}, ${r.pts} points each.${S.timed?` ${r.t} seconds per question, and faster answers earn up to ${r.pts/2} bonus points.`:""}</p>
    <button id="go" class="go big">Start round</button></section>`;
  $("#go").focus();
  $("#go").onclick=()=>{S.view="q";S.i=0;S.left=r.t;render();startTimer()};
}
function qView(){
  const r=S.rounds[S.r],q=cur(),it=D.items[q.cid];
  head(`${r.name} · ${S.i+1} of ${r.qs.length}`,true,true);
  const last=S.i===r.qs.length-1,lastRound=S.r===S.rounds.length-1;
  const nextLabel=!last?"Next question":!lastRound?"On to "+S.rounds[S.r+1].name:S.frq?"On to the FRQ":"See results";
  let fb="";
  if(q.done)fb=q.pick===q.a?`<div class="fb good" id="fb">Correct! +${q.got}${q.got>r.pts?` <small>Includes ${q.got-r.pts} speed bonus</small>`:""}</div>`
    :`<div class="fb bad" id="fb">${q.pick<0?"Time's up.":"Not quite."} The answer is ${LET[q.a]}.<small>Topic ${esc(it.t)}: ${esc(UN(it.u))}. Worth a second look.</small></div>`;
  app.innerHTML=hud()+`<section class="card">
    <div class="meta"><span class="tag">Topic ${esc(it.t)}: ${esc(UN(it.u))}</span><span>${KIND[it.k]}</span><span>${r.pts} pts</span></div>
    <div class="q">${safeHTML(it.q)}</div>
    <div class="ch" role="group" aria-label="Answer choices">${q.o.map((ci,i)=>{const cls=q.done?(i===q.a?"right":i===q.pick?"wrong":"dim"):"";
      return `<button class="chb ${cls}" data-pick="${i}" ${q.done?"disabled":""}><span class="L">${LET[i]}</span><span class="tx">${safeHTML(it.c[ci])}</span></button>`}).join("")}</div>
    ${S.timed?`<div class="timer"><i id="tbar"></i></div>`:""}
    <div class="trow">${S.timed?`<span id="clock" class="clock"></span>`:`<span class="note">Press A–D or 1–4 to answer.</span>`}<span class="sp"></span>${q.done?`<button id="next" class="go">${nextLabel}</button>`:""}</div>
    ${fb}
  </section>`;
  mathify(app.querySelector(".card"));paintTimer();
  if(q.done){$("#next").onclick=next;$("#next").focus()}
}
function choose(i){
  if(!S||S.view!=="q")return;const q=cur(),r=S.rounds[S.r];if(q.done)return;
  stopTimer();q.done=true;q.pick=i;
  if(i===q.a){const bonus=S.timed?Math.round(r.pts*0.5*Math.max(0,S.left)/r.t/10)*10:0;q.got=r.pts+bonus;S.score+=q.got;S.streak++;S.bestStreak=Math.max(S.bestStreak,S.streak);say(`Correct. Plus ${q.got} points.`)}
  else{q.got=0;S.streak=0;say(`${i<0?"Time's up":"Incorrect"}. The answer is ${LET[q.a]}.`)}
  render();
}
function next(){
  if(!S||S.view!=="q"||!cur().done)return;
  const r=S.rounds[S.r];
  if(S.i<r.qs.length-1){S.i++;S.left=r.t;render();startTimer();return}
  if(S.r<S.rounds.length-1){S.r++;S.i=0;S.view="intro";S.left=S.rounds[S.r].t;render();return}
  S.view=S.frq?"frq":"summary";render();
}
function frqView(){
  const F=S.frq,f=D.frqs[F.f];head("Bonus: FRQ practice",true,true);
  app.innerHTML=hud()+`<section class="card frq">
    <div class="meta"><span class="tag">Unit ${f.u}: ${esc(UN(f.u))}</span><span>${esc(f.type)}</span><span>Up to ${f.rub.length*100} bonus points</span></div>
    <h2>${esc(f.title)}</h2>
    <p class="stem">${esc(f.stem)}</p>
    <ol type="a">${f.parts.map(p=>`<li>${esc(p)}</li>`).join("")}</ol>
    ${F.show?"":`<label class="lbl" for="resp">Write your response here or on paper. It isn't saved or sent anywhere.</label><textarea id="resp"></textarea>
      <div class="trow"><span class="sp"></span><button id="rubb" class="go">Show the scoring guide</button></div>`}
    ${F.show?`<div class="fb" style="color:inherit">Check each point your response earned. Be honest; this is for you.</div>
      <div class="rub">${f.rub.map((r,i)=>`<label><input type="checkbox" data-rub="${i}" ${F.got[i]?"checked":""}><span>${esc(r[1])}</span></label>`).join("")}</div>
      <div class="trow"><span class="note" id="fp"></span><span class="sp"></span><button id="fin" class="go">See results</button></div>`:""}
  </section>`;
  if(!F.show){$("#rubb").onclick=()=>{F.show=true;render()};return}
  const upd=()=>{F.got=f.rub.map((_,i)=>app.querySelector(`[data-rub="${i}"]`).checked);$("#fp").textContent=`${F.got.filter(Boolean).length} of ${f.rub.length} points: +${100*F.got.filter(Boolean).length}`};
  app.querySelectorAll("[data-rub]").forEach(c=>c.onchange=()=>{upd();save()});upd();
  $("#fin").onclick=()=>{upd();F.pts=100*F.got.filter(Boolean).length;S.score+=F.pts;S.view="summary";render()};
}
function summaryView(){
  stopTimer();head(S.retry?"Second chance results":"Results",false,false);
  const all=S.rounds.flatMap(r=>r.qs),ok=all.filter(q=>q.pick===q.a).length;
  let best=store.get("sg-best-"+course,0),pb=false;
  if(!S.retry&&!S.saved){S.saved=true;if(S.score>best){best=S.score;pb=true;S.pb=true;store.set("sg-best-"+course,best)}}
  pb=pb||!!S.pb;
  const topics={};all.forEach(q=>{const it=D.items[q.cid],k=it.t;topics[k]=topics[k]||{t:k,u:it.u,n:0,miss:0};topics[k].n++;if(q.pick!==q.a)topics[k].miss++});
  const weak=Object.values(topics).filter(t=>t.miss).sort((a,b)=>b.miss-a.miss||a.t.localeCompare(b.t,undefined,{numeric:true}));
  const missed=all.filter(q=>q.pick!==q.a).map(q=>q.cid);
  app.innerHTML=`<section class="card">
    ${pb?`<span class="pb">New personal best!</span>`:""}
    <h2>${S.retry?"Second chance done":"Game over"}: ${S.score} points</h2>
    <div class="stats"><div><b>${ok}/${all.length}</b>correct (${all.length?Math.round(100*ok/all.length):0}%)</div><div><b>${S.bestStreak}</b>longest streak</div>
      ${S.rounds.map(r=>{const c=r.qs.filter(q=>q.pick===q.a).length;return `<div><b>${c}/${r.qs.length}</b>${esc(r.name)}</div>`}).join("")}
      ${S.frq&&S.frq.show?`<div><b>+${S.frq.pts}</b>FRQ bonus</div>`:""}${S.retry?"":`<div><b>${best}</b>your best score</div>`}</div>
    ${weak.length?`<h2 style="font-size:18px;margin-top:4px">Topics to review</h2><ul class="review">${weak.map(t=>`<li><b>Topic ${esc(t.t)}</b><span>${esc(UN(t.u))}</span><span>missed ${t.miss} of ${t.n}</span></li>`).join("")}</ul>`:`<p class="note">You didn't miss any questions. Try a longer game or add more units.</p>`}
    <div class="trow" style="margin-top:18px"><span class="sp"></span>${missed.length?`<button id="retry" class="btn">Retry the ${missed.length} I missed</button>`:""}<button id="again" class="go">New game</button></div>
  </section>`;
  if(missed.length)$("#retry").onclick=()=>newGame(missed,[0,0,0],S.timed,false,true);
  $("#again").onclick=()=>{S=null;setupView()};
  $("#again").focus();
}

/* ---------- events ---------- */
app.addEventListener("click",e=>{
  const c=e.target.closest("[data-course]");if(c){openCourse(c.dataset.course);return}
  const p=e.target.closest("[data-pick]");if(p&&!p.disabled)choose(+p.dataset.pick);
});
$("#quit").onclick=()=>{const b=$("#quit");if(b.dataset.sure){b.dataset.sure="";b.textContent="Quit game";S=null;setupView()}
  else{b.dataset.sure=1;b.textContent="Click again to quit";setTimeout(()=>{b.dataset.sure="";b.textContent="Quit game"},3000)}};
document.addEventListener("keydown",e=>{
  if(!S||S.view!=="q"||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||e.ctrlKey||e.metaKey||e.altKey)return;
  const k=e.key.toLowerCase(),i="abcd".indexOf(k)>=0?"abcd".indexOf(k):"1234".indexOf(k);
  if(i>=0&&!cur().done&&i<cur().o.length){e.preventDefault();choose(i)}
  else if((k==="n"||k==="arrowright")&&cur().done){e.preventDefault();next()}
});
document.addEventListener("visibilitychange",()=>{if(document.hidden)save()});

/* ---------- boot ---------- */
if(course)openCourse(course);else pickView();
})();
