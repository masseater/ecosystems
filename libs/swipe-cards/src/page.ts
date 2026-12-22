/** @hime5 swipe-cards.page.style */
export const PAGE_STYLE = `
:root{--paper:#f4f2ec;--ink:#121214;--blue:#2338ff;--tomato:#b02e14}
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;min-height:100svh;display:grid;grid-template-rows:auto 1fr auto;gap:16px;padding:20px;background:var(--blue);color:var(--ink);font:16px/1.6 "Instrument Sans","Zen Kaku Gothic New",system-ui,sans-serif}
header{display:flex;justify-content:space-between;align-items:baseline;gap:16px;color:var(--paper);width:min(560px,100%);margin:auto}
h1{font-size:18px;margin:0}output{font:14px/1 ui-monospace,monospace}
main{width:min(560px,100%);margin:auto;display:grid}
article,section{background:var(--paper);border:1.5px solid var(--ink);box-shadow:8px 8px 0 var(--ink);padding:28px 24px;min-height:min(60svh,420px);display:flex;flex-direction:column;gap:12px;touch-action:pan-y}
h2{font-size:clamp(26px,7vw,40px);line-height:1.15;margin:0;overflow-wrap:anywhere}
p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
textarea{margin-top:auto;min-height:72px;border:1.5px solid var(--ink);background:#fff;padding:10px;font:inherit;resize:vertical}
ul{margin:0;padding:0;list-style:none;display:grid;gap:8px}li{display:grid;grid-template-columns:5em 1fr;gap:12px;border-bottom:1px solid var(--ink);padding-bottom:8px}li b{color:var(--tomato)}li small{grid-column:2}
footer{display:grid;grid-template-columns:auto 1fr 1fr;gap:12px;width:min(560px,100%);margin:auto}
button{font-family:inherit;font-size:16px;font-weight:600;line-height:1;border:1.5px solid var(--ink);background:var(--paper);color:var(--ink);padding:18px 20px;cursor:pointer}
button[data-act=yes],button[data-act=copy]{background:var(--ink);color:var(--paper)}
button:focus-visible,textarea:focus-visible{outline:3px solid var(--paper);outline-offset:3px}
section button{margin-top:auto}
`;

/** @hime5 swipe-cards.page.script */
export const PAGE_SCRIPT = `
const cards=[...document.querySelectorAll("article")],end=document.querySelector("section"),count=document.querySelector("output");
const key="swipe:"+document.title;
let saved={};try{saved=JSON.parse(localStorage.getItem(key))||{}}catch{}
const label=(v)=>document.querySelector('[data-act="'+v+'"]').dataset.label;
const save=()=>{try{localStorage.setItem(key,JSON.stringify(saved))}catch{}};
const row=(c)=>saved[c.dataset.id]||(saved[c.dataset.id]={});
const results=()=>cards.map((c)=>({id:c.dataset.id,title:c.querySelector("h2").textContent,verdict:row(c).verdict,note:row(c).note||""}));
let history=cards.filter((c)=>row(c).verdict);
const show=()=>{const current=cards.find((c)=>!row(c).verdict);cards.forEach((c)=>{c.hidden=c!==current;c.style.transform=""});end.hidden=Boolean(current);count.textContent=history.length+" / "+cards.length;
end.querySelector("ul").replaceChildren(...results().filter((r)=>r.verdict).map((r)=>{const li=document.createElement("li"),b=document.createElement("b"),s=document.createElement("span"),n=document.createElement("small");b.textContent=label(r.verdict);s.textContent=r.title;n.textContent=r.note;li.append(b,s,n);return li}))};
const judge=(verdict)=>{const current=cards.find((c)=>!c.hidden);if(!current)return;row(current).verdict=verdict;history.push(current);save();show()};
cards.forEach((c)=>{const note=c.querySelector("textarea");note.value=row(c).note||"";note.addEventListener("input",()=>{row(c).note=note.value;save()});
let from=null;c.addEventListener("pointerdown",(e)=>{if(e.target===note)return;from=e.clientX;c.setPointerCapture(e.pointerId)});
c.addEventListener("pointermove",(e)=>{if(from!==null)c.style.transform="translateX("+(e.clientX-from)+"px) rotate("+(e.clientX-from)/30+"deg)"});
const drop=(e)=>{if(from===null)return;const d=e.clientX-from;from=null;c.style.transform="";if(Math.abs(d)>90)judge(d>0?"yes":"no")};
c.addEventListener("pointerup",drop);c.addEventListener("pointercancel",()=>{from=null;c.style.transform=""})});
document.addEventListener("click",(e)=>{const act=e.target.dataset&&e.target.dataset.act;if(act==="yes"||act==="no")judge(act);
if(act==="undo"&&history.length){delete row(history.pop()).verdict;save();show()}
if(act==="copy")navigator.clipboard.writeText(JSON.stringify(results(),null,2)).then(()=>{e.target.textContent="Copied"})});
document.addEventListener("keydown",(e)=>{if(e.target.tagName==="TEXTAREA")return;if(e.key==="ArrowRight")judge("yes");if(e.key==="ArrowLeft")judge("no")});
show();
`;
