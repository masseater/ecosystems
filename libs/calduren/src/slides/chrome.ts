import { DARK, LIGHT } from "#/document/index.ts";

/** @hime5 calduren.slides.chrome.style */
export const DECK_STYLE = `
:root {${LIGHT}
  --font-body: "IBM Plex Sans JP", "Hiragino Sans", "Noto Sans JP", "Yu Gothic UI", system-ui, sans-serif;
  --topbar: 48px;
  --sidebar: 272px;
  --stage-bg: #eef0f3;
}
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {${DARK} --stage-bg: #0b0f17; } }
:root[data-theme="dark"] {${DARK} --stage-bg: #0b0f17; }
*, *::before, *::after { box-sizing: border-box; }
html, body { height: 100%; overflow: hidden; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 15px/1.65 var(--font-body); -webkit-text-size-adjust: 100%; }
button { font: inherit; color: inherit; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

.topbar { position: sticky; top: 0; z-index: 20; height: var(--topbar); display: flex; align-items: center; gap: 4px; padding: 0 max(12px, env(safe-area-inset-right, 0px)) 0 max(8px, env(safe-area-inset-left, 0px)); background: var(--bg); border-bottom: 1px solid var(--line); user-select: none; }
.icon-button { display: inline-flex; align-items: center; gap: 6px; height: 34px; min-width: 34px; justify-content: center; padding: 0 10px; border: 0; border-radius: 6px; background: transparent; color: var(--muted); cursor: pointer; font-size: 13px; font-weight: 500; white-space: nowrap; }
.icon-button:hover:not(:disabled) { background: var(--soft); color: var(--fg); }
.icon-button:disabled { opacity: 0.35; cursor: default; }
.icon-button[aria-pressed="true"] { background: color-mix(in oklab, var(--accent) 14%, var(--bg)); color: var(--accent); font-weight: 600; }
.icon-button svg { width: 18px; height: 18px; flex: none; }
.deck-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 600; padding: 0 4px; }
.counter { color: var(--muted); font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; min-width: 48px; text-align: center; }
.timer { color: var(--muted); font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; padding: 0 4px; }

.shell { display: grid; grid-template-columns: 0 minmax(0, 1fr); height: calc(100dvh - var(--topbar)); }
:root[data-sidebar="open"] .shell { grid-template-columns: var(--sidebar) minmax(0, 1fr); }
.sidebar { min-width: 0; overflow: hidden auto; padding: 20px 12px 48px; background: var(--side); border-right: 1px solid var(--line); font-size: 14px; line-height: 1.5; visibility: hidden; }
:root[data-sidebar="open"] .sidebar { visibility: visible; }
.sidebar h2 { margin: 20px 8px 6px; font-size: 12px; font-weight: 600; letter-spacing: 0.06em; color: var(--fg); }
.sidebar h2:first-child { margin-top: 0; }
.sidebar ol { margin: 0; padding: 0; list-style: none; }
.sidebar a { display: grid; grid-template-columns: 2.2em 1fr; padding: 6px 8px; border-radius: 6px; color: var(--muted); text-decoration: none; }
.sidebar a span:first-child { font-variant-numeric: tabular-nums; }
.sidebar a:hover { background: var(--soft); color: var(--fg); }
.sidebar a[aria-current="page"] { background: color-mix(in oklab, var(--accent) 11%, var(--bg)); color: var(--accent); font-weight: 500; }

.main { min-width: 0; height: 100%; overflow: hidden; background: var(--stage-bg); display: flex; flex-direction: column; }
:root[data-notes="open"] .main { overflow: auto; }
.column { flex: 1; min-height: 0; width: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 20px 28px; }
:root[data-notes="open"] .column { flex: none; max-width: 1200px; margin: 0 auto; padding: 24px clamp(16px, 3vw, 40px) 48px; }
.stage { container-type: inline-size; position: relative; width: min(100%, calc((100dvh - var(--topbar) - 40px) * 16 / 9)); aspect-ratio: 16 / 9; overflow: hidden; border: 1px solid var(--line); border-radius: 8px; background: #fff; box-shadow: 0 16px 48px rgba(0, 0, 0, 0.16); flex: none; }
:root[data-notes="open"] .stage { width: min(100%, calc(62dvh * 16 / 9)); }
.stage .slide { position: absolute; top: 0; left: 0; transform-origin: 0 0; }
.slide { width: 1920px; height: 1080px; overflow: hidden; }
.slide > .message { position: absolute; left: var(--message-inset, 128px); right: var(--message-inset, 128px); bottom: var(--message-bottom, 72px); margin: 0; }
.slide.statement { display: flex; flex-direction: column; justify-content: center; }
.slide.statement > .message { position: static; }
@media screen { .stage .slide:not(.is-current) { display: none; } }

.pager { display: none; width: 100%; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 16px; }
:root[data-notes="open"] .pager { display: grid; }
.pager button { display: flex; flex-direction: column; gap: 2px; min-height: 56px; padding: 10px 14px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); text-align: left; cursor: pointer; }
.pager button:hover:not(:disabled) { border-color: var(--accent); }
.pager button:disabled { visibility: hidden; }
.pager .next { text-align: right; align-items: flex-end; }
.pager small { color: var(--muted); font-size: 12px; }
.pager strong { font-weight: 500; }

.notes { display: none; width: 100%; margin-top: 20px; padding: 18px 22px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); }
:root[data-notes="open"] .notes { display: block; }
.notes h2 { margin: 0 0 8px; font-size: 12px; font-weight: 600; color: var(--muted); letter-spacing: 0.06em; }
.notes .note { display: none; font-size: 15px; line-height: 1.8; }
.notes .note.is-current { display: block; }
.notes .note p { margin: 0 0 0.7em; }
.notes .note p:last-child { margin-bottom: 0; }

.overview { display: none; position: fixed; inset: var(--topbar) 0 0 0; z-index: 30; overflow: auto; padding: 28px clamp(16px, 4vw, 48px) 48px; background: color-mix(in oklab, var(--bg) 94%, transparent); backdrop-filter: blur(6px); }
:root[data-overview="open"] .overview { display: block; }
.overview-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px; max-width: 1280px; margin: 0 auto; }
.overview-card { display: flex; flex-direction: column; gap: 6px; padding: 14px 16px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); text-align: left; cursor: pointer; }
.overview-card:hover { border-color: var(--accent); }
.overview-card[aria-current="page"] { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); background: color-mix(in oklab, var(--accent) 7%, var(--bg)); }
.overview-card small { font-size: 12px; font-weight: 600; color: var(--muted); font-variant-numeric: tabular-nums; }
.overview-card strong { font-size: 14px; font-weight: 600; line-height: 1.45; }

:root[data-present] .topbar, :root[data-present] .sidebar, :root[data-present] .pager, :root[data-present] .notes, :root[data-present] .overview { display: none !important; }
:root[data-present] .shell { display: block; height: 100dvh; }
:root[data-present] .main { height: 100dvh; padding: 0; display: grid; place-items: center; background: #000; overflow: hidden; }
:root[data-present] .column { padding: 0; width: min(100vw, calc(100dvh * 16 / 9)); max-width: none; }
:root[data-present] .stage { width: 100%; border: 0; border-radius: 0; box-shadow: none; }

@media (max-width: 760px) {
  .shell, :root[data-sidebar="open"] .shell { grid-template-columns: minmax(0, 1fr); }
  .sidebar { position: fixed; z-index: 25; top: var(--topbar); bottom: 0; left: 0; width: min(85vw, 320px); transform: translateX(-100%); visibility: hidden; transition: transform 0.2s ease, visibility 0.2s; }
  :root[data-drawer="open"] .sidebar { transform: none; visibility: visible; }
  .icon-button .btn-label { display: none; }
}

@page { size: 1920px 1080px; margin: 0; }
@media print {
  html, body { height: auto; overflow: visible; background: #fff; }
  .topbar, .sidebar, .pager, .notes, .overview { display: none !important; }
  .shell, .main, .column { display: block; height: auto; padding: 0; margin: 0; max-width: none; overflow: visible; background: #fff; }
  .stage { width: 100% !important; aspect-ratio: auto; border: 0; border-radius: 0; box-shadow: none; overflow: visible; container-type: normal; }
  .stage .slide { position: relative; transform: none !important; break-after: page; }
  .stage .slide:last-child { break-after: auto; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;

/** @hime5 calduren.slides.chrome.script */
export const DECK_SCRIPT = `
(() => {
  const root = document.documentElement;
  const slides = [...document.querySelectorAll(".slide")];
  const notes = [...document.querySelectorAll(".note")];
  const links = [...document.querySelectorAll(".sidebar a")];
  const cards = [...document.querySelectorAll(".overview-card")];
  const stage = document.querySelector(".stage");
  const prev = document.querySelector(".pager .prev");
  const next = document.querySelector(".pager .next");
  const navPrev = document.querySelector(".nav-prev");
  const navNext = document.querySelector(".nav-next");
  const sidebarBtn = document.querySelector(".sidebar-toggle");
  const notesBtn = document.querySelector(".notes-toggle");
  const overviewBtn = document.querySelector(".overview-toggle");
  const timerBtn = document.querySelector(".timer-toggle");
  const timerOut = document.querySelector(".timer");
  const counter = document.querySelector(".counter");
  const titles = slides.map((slide) => slide.dataset.title);
  let index = 0;
  let elapsed = 0;
  let timerId = 0;
  const fit = () => {
    const scale = stage.clientWidth / 1920;
    for (const slide of slides) slide.style.transform = "scale(" + scale + ")";
  };
  const show = (to, push) => {
    if (Number.isNaN(to)) return;
    index = Math.max(0, Math.min(slides.length - 1, to));
    slides.forEach((slide, i) => slide.classList.toggle("is-current", i === index));
    notes.forEach((note, i) => note.classList.toggle("is-current", i === index));
    links.forEach((link, i) => (i === index ? link.setAttribute("aria-current", "page") : link.removeAttribute("aria-current")));
    cards.forEach((card, i) => (i === index ? card.setAttribute("aria-current", "page") : card.removeAttribute("aria-current")));
    const atStart = index === 0;
    const atEnd = index === slides.length - 1;
    prev.disabled = atStart;
    next.disabled = atEnd;
    navPrev.disabled = atStart;
    navNext.disabled = atEnd;
    prev.querySelector("strong").textContent = titles[index - 1] ?? "";
    next.querySelector("strong").textContent = titles[index + 1] ?? "";
    counter.textContent = (index + 1) + " / " + slides.length;
    document.title = titles[index] + " · " + document.body.dataset.deck;
    if (push) history.replaceState(null, "", "#" + (index + 1));
    links[index]?.scrollIntoView({ block: "nearest" });
    delete root.dataset.drawer;
    delete root.dataset.overview;
    overviewBtn.setAttribute("aria-pressed", "false");
  };
  const fromHash = () => Number.parseInt(location.hash.slice(1), 10) - 1;
  const toggleSidebar = () => {
    if (matchMedia("(max-width: 760px)").matches) {
      const open = root.dataset.drawer !== "open";
      if (open) root.dataset.drawer = "open"; else delete root.dataset.drawer;
      sidebarBtn.setAttribute("aria-pressed", String(open));
    } else {
      const open = root.dataset.sidebar !== "open";
      if (open) root.dataset.sidebar = "open"; else delete root.dataset.sidebar;
      sidebarBtn.setAttribute("aria-pressed", String(open));
    }
    requestAnimationFrame(fit);
  };
  const toggleNotes = () => {
    const open = root.dataset.notes !== "open";
    if (open) root.dataset.notes = "open"; else delete root.dataset.notes;
    notesBtn.setAttribute("aria-pressed", String(open));
    requestAnimationFrame(fit);
  };
  const toggleOverview = () => {
    const open = root.dataset.overview !== "open";
    if (open) root.dataset.overview = "open"; else delete root.dataset.overview;
    overviewBtn.setAttribute("aria-pressed", String(open));
  };
  const formatTime = (sec) => String(Math.floor(sec / 60)).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0");
  const toggleTimer = () => {
    if (timerId) {
      clearInterval(timerId);
      timerId = 0;
      timerBtn.setAttribute("aria-pressed", "false");
    } else {
      timerBtn.setAttribute("aria-pressed", "true");
      timerId = setInterval(() => { elapsed += 1; timerOut.textContent = formatTime(elapsed); }, 1000);
    }
  };
  links.forEach((link, i) => link.addEventListener("click", (event) => { event.preventDefault(); show(i, true); }));
  cards.forEach((card, i) => card.addEventListener("click", () => show(i, true)));
  prev.addEventListener("click", () => show(index - 1, true));
  next.addEventListener("click", () => show(index + 1, true));
  navPrev.addEventListener("click", () => show(index - 1, true));
  navNext.addEventListener("click", () => show(index + 1, true));
  sidebarBtn.addEventListener("click", toggleSidebar);
  notesBtn.addEventListener("click", toggleNotes);
  overviewBtn.addEventListener("click", toggleOverview);
  timerBtn.addEventListener("click", toggleTimer);
  const present = (on) => {
    if (on) root.dataset.present = ""; else delete root.dataset.present;
    if (on && root.requestFullscreen) root.requestFullscreen().catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    requestAnimationFrame(fit);
  };
  document.querySelector(".present").addEventListener("click", () => present(true));
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && "present" in root.dataset) present(false); });
  document.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof HTMLElement && event.target.closest("input, textarea, [contenteditable]")) return;
    if (event.key === "Escape") {
      if ("present" in root.dataset) present(false);
      else if (root.dataset.overview === "open") toggleOverview();
      return;
    }
    if (["ArrowRight", "PageDown", " "].includes(event.key)) { event.preventDefault(); show(index + 1, true); }
    else if (["ArrowLeft", "PageUp"].includes(event.key)) { event.preventDefault(); show(index - 1, true); }
    else if (event.key === "Home") show(0, true);
    else if (event.key === "End") show(slides.length - 1, true);
    else if (event.key === "n" || event.key === "N") toggleNotes();
    else if (event.key === "g" || event.key === "G") toggleOverview();
    else if (event.key === "s" || event.key === "S") toggleSidebar();
    else if (event.key === "f" || event.key === "F") present(!("present" in root.dataset));
  });
  addEventListener("hashchange", () => show(fromHash(), false));
  new ResizeObserver(fit).observe(stage);
  fit();
  show(Number.isNaN(fromHash()) ? 0 : fromHash(), false);
})();
`;

/** @hime5 calduren.slides.chrome.icon */
export const ICON = {
  grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z"/></svg>',
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m10 6 6 6-6 6-1.4-1.4 4.6-4.6-4.6-4.6z"/></svg>',
  notes:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 5h16v2H4zm0 4h16v2H4zm0 4h10v2H4zm0 4h10v2H4z"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m14 6-6 6 6 6 1.4-1.4-4.6-4.6 4.6-4.6z"/></svg>',
  timer:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 2h6v2H9zm3 4a8 8 0 1 0 8 8 8 8 0 0 0-8-8zm0 14a6 6 0 1 1 6-6 6 6 0 0 1-6 6zm1-6.4 2.8 1.6-1 1.7L11 14.5V9h2z"/></svg>',
} as const;
