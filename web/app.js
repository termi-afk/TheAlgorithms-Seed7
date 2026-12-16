"use strict";

const $ = id => document.getElementById(id);
const paths = {
  moon: "M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11Z",
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0",
  github: "M9 22v-4c-4 1-4-2-6-2m12 6v-4c0-1-.3-1.6-1-2 3-.3 6-1.5 6-6 0-1.4-.5-2.6-1.4-3.5.2-.8.5-2-.1-3.5-1.6 0-3 1-3.7 1.5a12 12 0 0 0-5.6 0C8.5 4 7 3 5.5 3c-.6 1.5-.3 2.7-.1 3.5A5 5 0 0 0 4 10c0 4.5 3 5.7 6 6-.6.4-1 1-1 2",
  external: "M6 18 18 6M7 6h11v11",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  code: "m7 7-5 5 5 5M17 7l5 5-5 5M14 4l-4 16",
  play: "M6 4v16l13-8z",
  left: "M20 12H4m7-7-7 7 7 7", right: "M4 12h16m-7-7 7 7-7 7",
  shuffle: "M3 6h2q3 0 6 6t6 6h4m-3-3 3 3-3 3M3 18h2q2 0 4-3m4-6q2-3 4-3h4m-3-3 3 3-3 3",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
  sorts: "M4 20v-6m5 6V5m6 15V9m5 11V3",
  graphs: "M5 15 10 7m4 0 5 8M8 18h8M15 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M8 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0m14 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  maths: "M19 6V4H5l8 8-8 8h14v-2",
  data_structures: "m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  strings: "M4 7V4h16v3M12 4v16m-4 0h8",
  dynamic_programming: "M2 12h6l4-9 4 18 3-9h3",
  backtracking: "M6 8h9a6 6 0 0 1 0 12h-2M9 3 4 8l5 5",
  first: "M5 5v14m14 0L8 12l11-7z", last: "M19 5v14M5 5l11 7-11 7z",
  reverse: "M12 5 2 12l10 7zm10 0-10 7 10 7z",
  over: "M3 15a9 9 0 0 1 18 0m-6-4 6 5 1-7M11 18h2",
  undo: "M21 15A9 9 0 0 0 3 15m6-4-6 5-1-7M11 18h2",
  out: "M6 10l6-6 6 6m-6-6v10q0 6 6 6",
  refresh: "M20 10a8 8 0 1 0-1 7m1-13v6h-6",
  interpreters: "M4 17l6-5-6-5m8 12h8",
};
paths.searches = paths.search;
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[name] || paths.code}"/></svg>`;
document.querySelectorAll("[data-icon]").forEach(el => el.outerHTML = icon(el.dataset.icon));
function theme(dark) {
  document.documentElement.classList.toggle("dark", dark);
  $("theme").innerHTML = icon(dark ? "sun" : "moon");
}
theme(localStorage.theme === "dark");
$("theme").onclick = () => {
  const dark = !document.documentElement.classList.contains("dark");
  localStorage.theme = dark ? "dark" : "light";
  theme(dark);
};

// Isometric array with a pair of elements marked for exchange.
function illustration() {
  const bars = [40, 67, 33, 89, 49, 75, 58, 103, 125];
  let art = `<defs><pattern id="dots" width="18" height="10" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="currentColor" opacity=".17"/></pattern></defs>
    <path d="M0 116 211 0H425V113L316 178H0Z" fill="url(#dots)"/>
    <g fill="none" stroke="currentColor" opacity=".24"><path d="M13 116 275 171l146-76M7 137 269 17M70 167 414 65" stroke-dasharray="4 5"/></g>`;
  bars.forEach((h, i) => {
    const x = 56 + i * 36, y = 124 + (i < 4 ? i * 8 : (8-i) * 8);
    const [top, face, side] = i === 3 || i === 6 ? ["#ffd7a3","#ffa35f","#dc6837"] :
      i % 3 === 1 ? ["#8cd3b3","#329478","#16614f"] : ["#c2f0d7","#75cfa5","#37997c"];
    art += `<g transform="translate(${x} ${y})" stroke="#1b5345" stroke-linejoin="round" stroke-width="1.25">
      <path d="M-15 0 0 8 15 0 0-8Z" transform="translate(-10 5)" fill="#78a892" opacity=".2" stroke="none"/>
      <path fill="${face}" d="M-15 0 0 8v-${h}l-15-8Z"/>
      <path fill="${side}" d="M15 0 0 8v-${h}l15-8Z"/>
      <path fill="${top}" d="M-15 -${h}l15-8 15 8-15 8Z"/>
    </g>`;
  });
  return art + `<g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
    <path d="M164 39Q211 -22 272 59" stroke-dasharray="4 5"/><path d="m162 29 1 11 11-2M261 56l12 4-1-11"/>
    <path d="M31 49h10m-5-5v10m345 55h10m-5-5v10M254 155h10m-5-5v10"/></g>`;
}
$("art").innerHTML = illustration();

const repo = "https://github.com/termi-afk/TheAlgorithms-Seed7";
const featured = ["interpreters/cow/cow", "sorts/bubble_sort", "searches/binary_search", "graphs/dijkstra", "maths/fibonacci",
  "sorts/quick_sort", "data_structures/trie", "graphs/breadth_first_search", "backtracking/n_queens",
  "sorts/merge_sort", "strings/knuth_morris_pratt"];
const labels = {sorts:"Sorting", searches:"Searching", maths:"Mathematics", "":"All algorithms"};
const category = key => labels[key] || key.replaceAll("_"," ").replace(/^./, c => c.toUpperCase());
const normalize = s => s.toLowerCase().replace(/[_./-]/g, " ");
const size = 25;
let catalog, categories, current = "", page = 1, active, scrollYBefore = 0;
const format = n => n.toLocaleString("en-US");
const sourceUrl = p => repo + "/blob/HEAD/" + p.path.split("/").map(encodeURIComponent).join("/");

function selectCategory(key) {
  current = key;
  $("mobileCategory").value = key;
  for (const button of $("categories").children) button.setAttribute("aria-pressed", button.value === key);
  page = 1;
  render();
}

function render() {
  const tokens = normalize($("query").value).trim().split(/\s+/);
  const items = catalog.filter(p => (!current || p.key === current) && tokens.every(t => p.search.includes(t)));
  const alpha = (a,b) => a.title.localeCompare(b.title,"en",{numeric:true});
  switch ($("order").value) {
    case "az": items.sort(alpha); break;
    case "za": items.sort((a,b) => alpha(b,a)); break;
    case "category": items.sort((a,b) => category(a.key).localeCompare(category(b.key)) || alpha(a,b)); break;
    default: items.sort((a,b) => a.rank-b.rank || alpha(a,b));
  }
  $("heading").textContent = category(current);
  $("count").textContent = format(items.length);
  $("list").replaceChildren();
  for (const p of items.slice((page-1)*size, page*size)) {
    const row = document.createElement("article");
    row.innerHTML = `<span class="tile tone${p.tone}">${icon(p.key)}</span>
      <a class="title"></a><span class="tag"></span>
      <a class="source" target="_blank" rel="noopener" aria-label="View source on GitHub">${icon("code")}<span>Source</span></a>
      <a class="run">${icon("play")}Run<span> &amp; debug</span></a>`;
    const link = row.querySelector(".title");
    link.textContent = p.title;
    link.title = p.path;
    link.href = row.querySelector(".run").href = "#" + encodeURI(p.path);
    row.querySelector(".tag").textContent = category(p.key);
    row.querySelector(".source").href = sourceUrl(p);
    $("list").append(row);
  }
  if (!items.length) {
    $("list").innerHTML = '<div class="empty">No algorithms match these filters. <button>Clear filters</button></div>';
    $("list").querySelector("button").onclick = () => { $("query").value = ""; selectCategory(""); };
  }
  const last = Math.ceil(items.length/size);
  $("pages").replaceChildren();
  if (last <= 1) return;
  for (let i=1; i<=last; i++) {
    if (i !== 1 && i !== last && Math.abs(i-page)>2) {
      if (i === 2 || i === page + 3) $("pages").append("…");
      continue;
    }
    const b = document.createElement("button");
    b.textContent = i;
    b.disabled = i === page;
    b.onclick = () => { page=i; render(); $("results").scrollIntoView(); };
    $("pages").append(b);
  }
}

function execute() {
  $("dbgOutput").textContent = "";
  $("stop").hidden = false;
  $("restart").hidden = true;
  const status = (text, error=false) => {
    $("status").textContent = text;
    $("status").classList.toggle("error",error);
  };
  Stepper.start(active.path, {
    onStatus: status,
    onLog: text => $("dbgOutput").textContent += text + "\n",
    onDone(text, error) {
      status(text,error);
      $("stop").hidden = true;
      $("restart").hidden = false;
    },
  }, active.view === "cow" ? CowView.debuggerExtra() : {});
}

function route() {
  const found = catalog.find(p => "#" + encodeURI(p.path) === location.hash);
  if (!active && found) scrollYBefore = window.scrollY;
  active = found;
  Stepper.stop();
  CowView.close();
  $("browse").hidden = !!active;
  $("detail").hidden = !active;
  document.title = (active ? active.title : "Algorithm Explorer") + " · Seed7";
  if (!active) {
    window.scrollTo(0,scrollYBefore);
    return;
  }
  $("source").href = sourceUrl(active);
  $("name").textContent = active.title;
  $("filename").textContent = active.path;
  $("fixture").hidden = !active.fixture;
  window.scrollTo(0,0);
  if (active.view === "cow") CowView.open(active, execute);
  else execute();
}

async function init() {
  const response = await fetch("catalog.json");
  if (!response.ok) throw new Error("HTTP " + response.status);
  catalog = await response.json();
  categories = new Map([["",catalog.length]]);
  for (const p of catalog) {
    p.key = p.path.split("/")[0];
    categories.set(p.key, (categories.get(p.key) || 0)+1);
    const rank = featured.indexOf(p.path.slice(0,-4));
    p.rank = rank < 0 ? featured.length : rank;
    p.search = normalize([p.title,p.path,category(p.key)].join(" "));
    p.tone = ({sorts:0, searches:1, graphs:2, maths:3, data_structures:4})[p.key] ?? p.key.length%5;
  }
  $("total").textContent = format(catalog.length);
  $("ncat").textContent = categories.size-1;
  const first = ["","sorts","searches","data_structures","graphs","maths","strings","dynamic_programming","backtracking"];
  const keys = [...new Set([...first.filter(k=>categories.has(k)),...categories.keys()])];
  for (const key of keys) {
    const name = category(key);
    const b = document.createElement("button");
    b.value = key;
    b.innerHTML = icon(key || "grid");
    b.append(name);
    b.appendChild(document.createElement("span")).textContent = format(categories.get(key));
    b.onclick = () => selectCategory(key);
    $("categories").append(b);
    $("mobileCategory").add(new Option(name+" ("+format(categories.get(key))+")",key));
  }
  $("mobileCategory").onchange = e => selectCategory(e.target.value);
  $("query").oninput = $("order").onchange = () => { page = 1; render(); };
  $("random").onclick = () => { location.hash = encodeURI(catalog[Math.floor(Math.random()*catalog.length)].path); };
  document.addEventListener("keydown", e => {
    if (!active && e.key === "/" && e.target !== $("query")) {
      e.preventDefault();
      $("query").focus();
    }
  });
  $("restart").onclick = () => active.view === "cow" ? CowView.run() : execute();
  $("stop").onclick = () => {
    Stepper.stop(true);
    CowView.stop();
    $("stop").hidden = true;
    $("restart").hidden = false;
    $("status").textContent = "Execution stopped.";
  };
  Stepper.init();
  CowView.init();
  selectCategory("");
  window.addEventListener("hashchange",route);
  history.scrollRestoration = "manual";
  route();
}
init().catch(error => $("list").textContent = "Could not load catalog. " + error.message);
