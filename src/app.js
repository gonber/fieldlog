const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const uid = () =>
  crypto.randomUUID
    ? crypto.randomUUID()
    : Date.now() + Math.random().toString(36).slice(2);
const nrm = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const D = {
    sites: [],
    notes: [],
    actions: [],
    plants: [],
    logs: [],
    species: [],
    extra: [],
  },
  KS = ["sites", "notes", "actions", "plants", "logs"],
  CAP = 5;
const N = { site: "", text: "", fa: false, ft: "", fty: "by", fd: "", fh: "" },
  P = { sp: null, site: "", q: "" },
  O = { text: "" },
  pend = { n: [], p: [], o: [], s: [] },
  F = { sq: "" },
  PG = { n: 20, l: 20, s: 60 },
  S1 = { name: "" },
  AI = { key: "", msgs: [], log: [], busy: false },
  GL = { t: null, s: null, ref: null };
let db = null,
  base = "",
  ready = false,
  svc = { assets: true },
  page = "note",
  cur = "",
  pid = "",
  editN = "",
  pos = null,
  last = null,
  wid = null,
  gerr = "",
  lastAcc = null,
  tt,
  dt0,
  st,
  armed = "";
const toast = (m) => {
  const t = $("#toast");
  t.textContent = m;
  t.style.display = "block";
  clearTimeout(tt);
  tt = setTimeout(() => (t.style.display = "none"), 4000);
};
const setSt = (m) => {
  $("#st").textContent = m;
  $("#st").hidden = !m;
};
const can = () => ready || (toast("Still loading…"), false);
const use = (n) =>
  window.claude ? claude.use(n).catch(() => null) : Promise.resolve(null);
const cnt = (n, w) => n + " " + w + (n === 1 ? "" : "s");
/* dates */
const ymd = (d) => d.toLocaleDateString("en-CA"),
  dd = (s) => new Date(s + "T12:00:00");
const add = (s, n) => {
  const d = dd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
const isW = (s) => {
  const g = dd(s).getDay();
  return g > 0 && g < 6;
};
const nW = (s) => {
    while (!isW(s)) s = add(s, 1);
    return s;
  },
  pW = (s) => {
    while (!isW(s)) s = add(s, -1);
    return s;
  };
const fD = (s) => dd(s).toLocaleDateString("en-GB"),
  fT = (t) => new Date(t).toLocaleString("en-GB");
/* storage: IndexedDB through idb-keyval; photos and videos are kept as blobs */
const IDB = idbKeyval,
  urls = new Map();
async function put(k, o) {
  const i = D[k].findIndex((x) => x.id === o.id);
  i < 0 ? D[k].push(o) : (D[k][i] = o);
  if (k === "notes") SI = null;
  try {
    await IDB.set("fl_" + k, D[k]);
  } catch (e) {
    toast("Could not save");
  }
}
async function del(k, id) {
  D[k] = D[k].filter((x) => x.id !== id);
  if (k === "notes") SI = null;
  try {
    await IDB.set("fl_" + k, D[k]);
  } catch (e) {
    toast("Could not delete");
  }
}
const mergeSp = () => {
  const m = new Map();
  for (const s of [...(window.SPECIES || []), ...D.extra]) {
    const k = nrm(s[0]);
    if (!m.has(k)) m.set(k, s);
  }
  return [...m.values()].sort((a, b) => a[0].localeCompare(b[0]));
};
async function saveSp() {
  try {
    await IDB.set("fl_sp", D.extra);
  } catch (e) {
    toast("Could not save species");
  }
}
async function load() {
  try {
    for (const k of KS) D[k] = (await IDB.get("fl_" + k)) || [];
    D.extra = (await IDB.get("fl_sp")) || [];
    D.species = mergeSp();
    G = (await IDB.get("fl_geo")) || {};
    Object.assign(GL, (await IDB.get("fl_global")) || {});
    AI.key = (await IDB.get("fl_key")) || "";
    ready = true;
    setSt("");
    setTimeout(enrich, 1500);
  } catch (e) {
    setSt("Storage is unavailable here – nothing will be saved");
  }
  render();
}
const urlOf = async (k) => {
  let u = urls.get(k);
  if (u) return u;
  const b = await IDB.get(k);
  if (!b) return "";
  u = URL.createObjectURL(b);
  urls.set(k, u);
  return u;
};
async function thumbOf(id) {
  const k = "t_" + id;
  let u = urls.get(k);
  if (u) return u;
  let b = await IDB.get(k);
  if (!b) {
    const full = await IDB.get("b_" + id);
    if (!full) return "";
    b = await shrink(full, 640, 0.72);
    if (b !== full) IDB.set(k, b);
  }
  u = URL.createObjectURL(b);
  urls.set(k, u);
  return u;
}
const io = new IntersectionObserver(
  (es) =>
    es.forEach(async (e) => {
      if (!e.isIntersecting) return;
      const el = e.target;
      io.unobserve(el);
      const u =
        el.tagName === "IMG" && !el.dataset.full
          ? await thumbOf(el.dataset.b)
          : await urlOf("b_" + el.dataset.b);
      if (u) el.src = u;
    }),
  { rootMargin: "300px" },
);
function hydrate() {
  $$("[data-b]").forEach((el) => io.observe(el));
}
async function openLb(id) {
  const u = await urlOf("b_" + id);
  if (!u) return;
  $("#lbi").src = u;
  $("#lb").hidden = false;
}
/* position: GPS until 5 m, or validated typed coordinates */
function gui() {
  const b = $("#gst");
  if (!b) return;
  let t,
    s,
    sp = "";
  if (pos && pos.manual) {
    t = "Manual position";
    s = pos.lat.toFixed(5) + ", " + pos.lon.toFixed(5);
  } else if (pos) {
    t = "Position ready";
    s =
      "±" +
      pos.acc.toFixed(1) +
      " m · " +
      pos.lat.toFixed(5) +
      ", " +
      pos.lon.toFixed(5);
  } else if (gerr === "policy") {
    t = "This view blocks location access";
    s = "The page can’t ask for it here.";
  } else if (gerr === "denied") {
    t = "Location access was denied";
    s = "Allow precise location for this page, then reload.";
  } else if (gerr === "nogeo") {
    t = "No location support here";
    s = "This browser can’t provide a position.";
  } else {
    sp = '<i class="sp"></i>';
    t = "Finding a 5 m position…";
    s =
      (lastAcc != null ? "Now ±" + Math.round(lastAcc) + " m. " : "") +
      "Allow precise location access to save this " +
      (page === "note" ? "note" : page === "snew" ? "site" : "plant") +
      ".";
  }
  b.innerHTML = `<div class="gps">${sp}<div><b>${t}</b><div class="m">${s}</div></div></div>`;
  const v = $("#sv");
  if (v) v.disabled = !pos;
}
function startGPS() {
  if (wid !== null) return;
  if (!navigator.geolocation) {
    gerr = "nogeo";
    return gui();
  }
  wid = navigator.geolocation.watchPosition(
    (p) => {
      const c = p.coords,
        had = !!last;
      gerr = "";
      lastAcc = c.accuracy;
      last = { lat: c.latitude, lon: c.longitude };
      if (c.accuracy <= 5 && (!pos || pos.manual || c.accuracy <= pos.acc))
        pos = { lat: c.latitude, lon: c.longitude, acc: c.accuracy };
      if ((page === "plants" || page === "sites") && !had) render();
      else gui();
    },
    (e) => {
      if (e.code === 1) {
        const pl = document.permissionsPolicy || document.featurePolicy;
        gerr =
          pl && pl.allowsFeature && !pl.allowsFeature("geolocation")
            ? "policy"
            : "denied";
        stopGPS();
      }
      gui();
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 },
  );
}
function stopGPS() {
  if (wid !== null && navigator.geolocation) {
    navigator.geolocation.clearWatch(wid);
  }
  wid = null;
}
const mrow = "";
const dist = (a, b) => {
  const r = (x) => (x * Math.PI) / 180,
    h =
      Math.sin(r(b.lat - a.lat) / 2) ** 2 +
      Math.cos(r(a.lat)) *
        Math.cos(r(b.lat)) *
        Math.sin(r(b.lon - a.lon) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
};
/* media */
const prev = (f) =>
  pend[f]
    .map(
      (x, i) =>
        `<span class="pv">${x.v ? `<video class="th" src="${x.u}" muted></video>` : `<img class="th" src="${x.u}" alt="">`}<button class="x" data-rm="${f}:${i}">×</button></span>`,
    )
    .join("");
const picker = (f) =>
  svc.assets
    ? `<label class="drop" for="pf-${f}">Add photos or videos</label><input id="pf-${f}" data-f="${f}" type="file" accept="image/*,video/*" multiple hidden><div id="pv-${f}">${prev(f)}</div>`
    : "";
const mediaH = (m) =>
  (m || [])
    .map((x) =>
      x.t === "v"
        ? `<video class="th" data-b="${esc(x.id)}" controls preload="metadata" playsinline></video>`
        : `<img class="th" data-b="${esc(x.id)}" alt="">`,
    )
    .join("");
function addFiles(f, files) {
  for (const x of files) {
    const v = x.type.startsWith("video/");

    pend[f].push({ b: x, v, u: URL.createObjectURL(x) });
  }
  $("#pv-" + f).innerHTML = prev(f);
}
async function shrink(f, M = 1600, Q = 0.82) {
  try {
    const b = await createImageBitmap(f),
      k = Math.min(1, M / Math.max(b.width, b.height)),
      c = document.createElement("canvas");
    c.width = Math.round(b.width * k);
    c.height = Math.round(b.height * k);
    c.getContext("2d").drawImage(b, 0, 0, c.width, c.height);
    return (await new Promise((r) => c.toBlob(r, "image/jpeg", Q))) || f;
  } catch (e) {
    return f;
  }
}
async function upload(f) {
  const o = [];
  for (const x of pend[f]) {
    const id = uid();
    if (x.v) await IDB.set("b_" + id, x.b);
    else {
      const fb = await shrink(x.b);
      await IDB.set("b_" + id, fb);
      await IDB.set("t_" + id, await shrink(fb, 640, 0.72));
    }
    o.push({ id, u: "", t: x.v ? "v" : "i" });
  }
  return o;
}
const dropMedia = (a) =>
  (a || []).forEach((m) => {
    for (const k of ["b_" + m.id, "t_" + m.id]) {
      IDB.del(k);
      const u = urls.get(k);
      if (u) {
        URL.revokeObjectURL(u);
        urls.delete(k);
      }
    }
  });
/* scheduling: Mon–Fri, 5 h a day, finish by due date */
function plan(list) {
  const used = {},
    out = {},
    t0 = nW(ymd(new Date()));
  const take = (day, h) => {
    const g = Math.min(h, CAP - (used[day] || 0));
    if (g > 0) used[day] = (used[day] || 0) + g;
    return Math.max(g, 0);
  };
  const give = (a, day, g) =>
    (out[a.id] = out[a.id] || []).push({ d: day, h: g });
  const fwd = (a, day, h) => {
    while (h > 1e-9) {
      day = nW(day);
      const g = take(day, h);
      if (g > 0) {
        give(a, day, g);
        h -= g;
      }
      day = add(day, 1);
    }
  };
  list.filter((a) => a.type === "on").forEach((a) => fwd(a, a.target, a.hours));
  list
    .filter((a) => a.type !== "on")
    .sort((x, y) => y.target.localeCompare(x.target))
    .forEach((a) => {
      let h = a.hours,
        day = pW(a.target);
      while (h > 1e-9 && day >= t0) {
        const g = take(day, h);
        if (g > 0) {
          give(a, day, g);
          h -= g;
        }
        day = pW(add(day, -1));
      }
      if (h > 1e-9) fwd(a, a.target < t0 ? t0 : add(a.target, 1), h);
    });
  for (const k in out) out[k].sort((p, q) => p.d.localeCompare(q.d));
  return out;
}
const withPlan = (a, o) => ({ ...a, alloc: o[a.id], start: o[a.id][0].d });
/* phrase suggestions from earlier notes */
const cutAt = (v) =>
  Math.max(
    v.lastIndexOf("\n"),
    v.lastIndexOf("."),
    v.lastIndexOf("!"),
    v.lastIndexOf("?"),
  ) + 1;
let SI = null;
const sentIdx = () => {
  const m = {};
  D.notes.forEach((n) =>
    (n.text || "").split(/(?<=[.!?])\s+|\n+/).forEach((s) => {
      s = s.trim();
      if (s.length > 2) {
        const k = s.toLowerCase();
        (m[k] = m[k] || { s, l: k, n: 0 }).n++;
      }
    }),
  );
  return Object.values(m);
};
function suggest() {
  const box = $("#sug");
  if (!box) return;
  const v = N.text,
    frag = v.slice(cutAt(v)).trimStart(),
    q = frag.toLowerCase();
  if (frag.length < 3) {
    box.innerHTML = "";
    return;
  }
  const r = [];
  for (const x of SI || (SI = sentIdx())) {
    const p = x.l === q ? 0 : x.l.startsWith(q) ? 2 : x.l.includes(q) ? 1 : 0;
    if (p) r.push({ x, p });
  }
  r.sort((a, b) => b.p - a.p || b.x.n - a.x.n);
  box.innerHTML = r
    .slice(0, 5)
    .map(
      ({ x }) =>
        `<button class="sg" data-sg="${esc(x.s)}">${esc(x.s)}</button>`,
    )
    .join("");
}
/* species search */
function spInput(v) {
  P.q = v;
  P.sp = null;
  clearTimeout(st);
  const r = $("#sr");
  if (v.trim().length < 3) {
    r.innerHTML = "";
    return;
  }
  st = setTimeout(() => {
    const q = nrm(v.trim()),
      h = D.species
        .filter((s) => nrm(s[0] + " " + s[1]).includes(q))
        .slice(0, 8);
    r.innerHTML =
      h
        .map(
          (s) =>
            `<button class="sg" data-sp="${esc(s[0])}"><i>${esc(s[0])}</i> ${esc(s[1])}</button>`,
        )
        .join("") +
      `<button class="sg" data-sp="+">Add “${esc(v.trim())}” as a new species</button>`;
  }, 600);
}
const chip = (s) =>
  `<div class="chip"><i>${esc(s[0])}</i> ${esc(s[1])} <button class="del" style="margin:0" data-sp="x">×</button></div>`;
/* pages */
const vPlants = () => {
  const c = pos || last,
    L = D.plants
      .map((p) => ({ p, d: c ? dist(c, p) : null }))
      .sort((a, b) => (c ? a.d - b.d : a.p.sci.localeCompare(b.p.sci)))
      .slice(0, 20);
  return `<div class="hd"><div><h1>Plants</h1><div class="m">Identify and track plants near you</div></div><button class="pri sm" data-go="pnew">+ New</button></div>
<h2>Nearest plants (${L.length})</h2><div class="grid">${L.map(({ p, d }) => `<div class="card pc" data-pl="${p.id}">${p.photo ? `<img class="pimg" data-b="${esc(p.photo.id)}" alt="">` : '<div class="pimg"></div>'}<div class="pb"><div class="sci">${esc(p.sci)}</div><div class="m">${esc(p.com)}</div><div class="m">${d == null ? "Distance unknown" : Math.round(d) + "m away"}</div></div></div>`).join("") || '<p class="m">No plants yet.</p>'}</div>`;
};
const vPNew =
  () => `<div class="card narrow"><button class="lnk" data-go="plants">← Plants</button><h1>New plant</h1><div id="gst"></div>${mrow}
<label class="lb">Species</label><input id="sq" placeholder="Type 3+ letters of a scientific or common name" autocomplete="off" value="${esc(P.q)}"><div id="sr">${P.sp ? chip(P.sp) : ""}</div>
<label class="lb">Site</label><select id="ps"><option value="">No site</option>${sOpts(P.site)}</select>
${picker("p")}<button class="pri" id="sv" disabled>Save plant</button></div>`;
const vPlant = () => {
  const p = D.plants.find((x) => x.id === pid);
  if (!p) return '<p class="m">Plant not found.</p>';
  const L = D.logs
      .filter((l) => l.plant === p.id)
      .sort((a, b) => b.ts.localeCompare(a.ts)),
    s = D.sites.find((x) => x.id === p.site);
  return `<div class="card narrow"><button class="lnk" data-go="plants">← Plants</button>${p.photo ? `<img class="pimg big" data-b="${esc(p.photo.id)}" data-full="1" alt="">` : ""}<h1 class="sci">${esc(p.sci)}</h1><div class="m">${esc(p.com)}${s ? " · " + esc(s.name) : ""} · ${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}</div>
<h2>Observations (${L.length})</h2>${
    L.slice(0, PG.l)
      .map(
        (l) =>
          `<div class="note"><div class="m">${fT(l.ts)}</div><div class="n">${esc(l.text)}</div>${(l.media || []).map((m) => (m.t === "v" ? mediaH([m]) : `<span class="pv"><img class="th" data-b="${esc(m.id)}" alt=""></span><button class="ic" data-dp="${p.id}:${m.id}">Use as photo</button>`)).join("")}</div>`,
      )
      .join("") || '<p class="m">No observations yet.</p>'
  }${L.length > PG.l ? `<button class="out" data-more="l">Show more (${L.length - PG.l} more)</button>` : ""}
<h2>Add observation</h2><textarea id="oq" rows="3" placeholder="What changed?">${esc(O.text)}</textarea>${picker("o")}<button class="pri" id="ob">Add observation</button>
<button class="del" data-del="plants:${p.id}">Delete plant</button></div>`;
};
const siteDist = () => {
  const c = pos || last;
  return D.sites
    .map((s) => ({ s, d: c ? dist(c, s) : null }))
    .sort((a, b) => (c ? a.d - b.d : a.s.name.localeCompare(b.s.name)));
};
const sOpts = (sel) =>
  siteDist()
    .map(
      ({ s }) =>
        `<option value="${s.id}"${sel === s.id ? " selected" : ""}>${esc(s.name)}</option>`,
    )
    .join("");
const noteCard = (n) => {
  const s = D.sites.find((x) => x.id === n.site);
  return editN === n.id
    ? `<div class="note"><textarea id="en" rows="4">${esc(n.text)}</textarea><button class="out" data-ns="${n.id}">Save</button> <button class="out" data-ne="">Cancel</button></div>`
    : `<div class="note"><div class="hd2"><b class="m">${fT(n.ts)}${s ? " · " + esc(s.name) : ""}</b><span><button class="ic" data-ne="${n.id}">Edit</button><button class="ic" data-del="notes:${n.id}">Delete</button></span></div><div class="n">${esc(n.text)}</div>${mediaH(n.media)}</div>`;
};
const vNote = () => {
  const R = D.notes.slice().sort((a, b) => b.ts.localeCompare(a.ts));
  return `<div class="card narrow"><div class="eb">Quick capture</div><h1>Log a field note</h1><div id="gst"></div>
<label class="lb">Site</label><select id="ns"><option value="">No site</option>${sOpts(N.site)}</select>
<textarea id="nt" rows="6" placeholder="What did you observe? Start typing for suggestions…">${esc(N.text)}</textarea><div id="sug"></div>
${picker("n")}
<label class="chk"><input type="checkbox" id="fa"${N.fa ? " checked" : ""}> Add follow-up action</label>
<div id="fz"${N.fa ? "" : " hidden"}><input id="ft" placeholder="Action title" value="${esc(N.ft)}"><div class="r"><select id="fty"><option value="by"${N.fty === "by" ? " selected" : ""}>Finish by</option><option value="on"${N.fty === "on" ? " selected" : ""}>Start on</option></select><input id="fd" type="date" value="${N.fd}"></div><input id="fh" type="number" min="0.5" step="0.5" value="${N.fh}" placeholder="Estimated hours"></div>
<button class="pri" id="sv" disabled>Save note</button></div>
<div class="card narrow"><h2>Recent notes</h2>${R.slice(0, PG.n).map(noteCard).join("") || '<p class="m">No notes yet.</p>'}${R.length > PG.n ? `<button class="out" data-more="n">Show more (${R.length - PG.n} more)</button>` : ""}</div>`;
};
const sgrid = () => {
  const q = F.sq.toLowerCase(),
    cn = {},
    cp = {};
  D.notes.forEach((n) => (cn[n.site] = (cn[n.site] || 0) + 1));
  D.plants.forEach((p) => (cp[p.site] = (cp[p.site] || 0) + 1));
  const L = siteDist().filter((x) => x.s.name.toLowerCase().includes(q));
  return (
    L.slice(0, PG.s)
      .map(
        ({ s, d }) =>
          `<div class="card pc" data-site="${s.id}">${s.photo ? `<img class="pimg" data-b="${esc(s.photo.id)}" alt="">` : '<div class="pimg"></div>'}<div class="pb"><div class="sci" style="font-style:normal">${esc(s.name)}</div><div class="m">${cnt(cn[s.id] || 0, "note")} · ${cnt(cp[s.id] || 0, "plant")}</div><div class="m">${d == null ? "Distance unknown" : Math.round(d) + "m away"}</div></div></div>`,
      )
      .join("") +
      (L.length > PG.s
        ? `<button class="out" data-more="s" style="grid-column:1/-1">Show more (${L.length - PG.s} more)</button>`
        : "") || '<p class="m">No sites found.</p>'
  );
};
const vSites =
  () => `<div class="hd"><div><h1>Sites</h1><div class="m">Create, search and open your sites</div></div><button class="pri sm" data-go="snew">+ New</button></div>
<input id="sq2" placeholder="Search site names…" value="${esc(F.sq)}"><h2>Nearest sites</h2><div class="grid" id="sg">${sgrid()}</div>`;
const vSNew =
  () => `<div class="card narrow"><button class="lnk" data-go="sites">← Sites</button><h1>New site</h1><div id="gst"></div>
<label class="lb">Name</label><input id="sn" placeholder="Site name" autocomplete="off" value="${esc(S1.name)}">
${picker("s")}<button class="pri" id="sv" disabled>Save site</button></div>`;
const vSite = () => {
  const s = D.sites.find((x) => x.id === cur);
  if (!s) return '<p class="m">Site not found.</p>';
  const L = D.logs
      .filter((l) => l.site === s.id)
      .sort((a, b) => b.ts.localeCompare(a.ts)),
    NS = D.notes
      .filter((n) => n.site === s.id)
      .sort((a, b) => b.ts.localeCompare(a.ts)),
    A = D.actions
      .filter((a) => a.site === s.id && a.status === "pending")
      .sort((a, b) => a.start.localeCompare(b.start)),
    PL = D.plants.filter((p) => p.site === s.id);
  return `<div class="card narrow"><button class="lnk" data-go="sites">← Sites</button>${s.photo ? `<img class="pimg big" data-b="${esc(s.photo.id)}" data-full="1" alt="">` : ""}<h1>${esc(s.name)}</h1><div class="m">${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}</div>
<h2>Observations (${L.length})</h2>${
    L.slice(0, PG.l)
      .map(
        (l) =>
          `<div class="note"><div class="m">${fT(l.ts)}</div><div class="n">${esc(l.text)}</div>${(l.media || []).map((m) => (m.t === "v" ? mediaH([m]) : `<span class="pv"><img class="th" data-b="${esc(m.id)}" alt=""></span><button class="ic" data-dp="${s.id}:${m.id}">Use as photo</button>`)).join("")}</div>`,
      )
      .join("") || '<p class="m">No observations yet.</p>'
  }${L.length > PG.l ? `<button class="out" data-more="l">Show more (${L.length - PG.l} more)</button>` : ""}
<h2>Add observation</h2><textarea id="oq" rows="3" placeholder="What changed?">${esc(O.text)}</textarea>${picker("o")}<button class="pri" id="ob">Add observation</button></div>
<div class="card narrow"><h2>Notes (${NS.length})</h2>${NS.slice(0, PG.n).map(noteCard).join("") || '<p class="m">No notes yet.</p>'}${NS.length > PG.n ? `<button class="out" data-more="n">Show more (${NS.length - PG.n} more)</button>` : ""}</div>
${A.length ? `<div class="card narrow"><h2>Pending tasks (${A.length})</h2>${A.map((a) => `<div class="note"><b>${esc(a.title)}</b><div class="m">${a.type === "by" ? "Finish by" : "Start on"} ${fD(a.target)} · ${a.hours} h · starts ${fD(a.start)}</div></div>`).join("")}</div>` : ""}
${PL.length ? `<div class="card narrow"><h2>Plants (${PL.length})</h2>${PL.map((p) => `<div class="note" data-pl="${p.id}" style="cursor:pointer"><i>${esc(p.sci)}</i> <span class="m">${esc(p.com)}</span></div>`).join("")}</div>` : ""}
<div class="narrow"><button class="del" data-del="sites:${s.id}">Delete site</button></div>`;
};
const vData = () =>
  `<div class="hd"><div><h1>Data</h1><div class="m">Back up and restore records, photos and videos</div></div></div><div class="card narrow"><h2>Backup</h2><p class="m">Export one month at a time: its notes and observations with their photos and videos. “Everything, no media” is small and holds all records. A very large month is split into parts.</p><select id="bm">${months()
    .map(([k, c]) => `<option value="${k}">${k} · ${c} media</option>`)
    .join(
      "",
    )}<option value="data">Everything, no media</option></select><button class="out" id="ez">Export ZIP</button><h2>Restore</h2><p class="m">Choose a ZIP exported from FieldLog. Records already here are kept and missing ones are added.</p><input id="zip" type="file" accept=".zip,application/zip"></div>`;
async function saveSite() {
  if (!can() || !pos) return;
  const nm = S1.name.trim();
  if (!nm) return toast("Name the site");
  let media = [];
  try {
    media = await upload("s");
  } catch (e) {
    return toast("Upload failed – nothing was saved");
  }
  const ph = media.find((x) => x.t === "i"),
    ts = new Date().toISOString(),
    id = uid();
  await put("sites", {
    id,
    name: nm,
    lat: pos.lat,
    lon: pos.lon,
    acc: pos.acc,
    label: "",
    photo: ph ? { id: ph.id, u: ph.u } : null,
    ts,
  });
  if (media.length)
    await put("logs", {
      id: uid(),
      plant: "",
      site: id,
      text: "Initial observation",
      lat: pos.lat,
      lon: pos.lon,
      ts,
      media,
    });
  S1.name = "";
  pend.s = [];
  toast("Site saved");
  cur = id;
  go("site");
  enrich();
}
async function addObs() {
  const isS = page === "site",
    p = isS
      ? D.sites.find((x) => x.id === cur)
      : D.plants.find((x) => x.id === pid);
  if (!p || !can()) return;
  const text = O.text.trim();
  if (!text && !pend.o.length)
    return toast("Write an observation or add a photo");
  let media = [];
  try {
    media = await upload("o");
  } catch (e) {
    return toast("Upload failed");
  }
  const c = pos || last || p;
  await put("logs", {
    id: uid(),
    plant: isS ? "" : p.id,
    site: isS ? p.id : "",
    text: text || "Observation",
    lat: c.lat,
    lon: c.lon,
    ts: new Date().toISOString(),
    media,
  });
  const m = media.find((x) => x.t === "i");
  if (!p.photo && m)
    await put(isS ? "sites" : "plants", { ...p, photo: { id: m.id, u: m.u } });
  O.text = "";
  pend.o = [];
  render();
  enrich();
}
async function remove(v) {
  if (!can()) return;
  const [k, id] = v.split(":");
  if (k === "notes") {
    const n = D.notes.find((x) => x.id === id);
    dropMedia(n && n.media);
    for (const a of D.actions.filter((x) => x.note === id))
      await del("actions", a.id);
    await del("notes", id);
  } else if (k === "plants") {
    for (const l of D.logs.filter((x) => x.plant === id)) {
      dropMedia(l.media);
      await del("logs", l.id);
    }
    await del("plants", id);
    page = "plants";
  } else {
    for (const l of D.logs.filter((x) => x.site === id)) {
      dropMedia(l.media);
      await del("logs", l.id);
    }
    for (const n of D.notes.filter((x) => x.site === id))
      await put("notes", { ...n, site: "" });
    for (const a of D.actions.filter((x) => x.site === id))
      await put("actions", { ...a, site: "" });
    for (const p of D.plants.filter((x) => x.site === id))
      await put("plants", { ...p, site: "" });
    await del("sites", id);
    page = "sites";
    cur = "";
  }
  render();
}
/* Analysis: the browser talks to the Anthropic Messages API directly with the user's own key */
const md = (t) =>
  window.marked && window.DOMPurify
    ? DOMPurify.sanitize(marked.parse(t))
    : esc(t).replace(/\n/g, "<br>");
const chatH = () =>
  AI.log
    .map((m) =>
      m.r === "u"
        ? `<div class="card q">${esc(m.t)}</div>`
        : m.r === "e"
          ? `<div class="card bad">${esc(m.t)}</div>`
          : `<div class="card">${md(m.t)}</div>`,
    )
    .join("") + (AI.busy ? '<p class="m c">Thinking…</p>' : "");
const vAnalysis =
  () => `<div class="hd"><div><h1>Analysis</h1><div class="m">Ask questions about all your sites, notes, plants, tasks, environment data and photos</div></div><button class="out" id="an">New chat</button></div>
${AI.key ? "" : `<div class="card narrow"><h2>Anthropic API key</h2><p class="m">Analysis calls the Anthropic API directly from this phone and you pay per use. The key is stored only on this device.</p><input id="ak" type="password" placeholder="sk-ant-…" autocomplete="off"><button class="out" id="aks">Save key</button></div>`}
<div id="chat">${chatH()}</div>
<div class="card narrow"><textarea id="aq" rows="3" placeholder="Ask about patterns, for example: which plants struggle after dry spells?"></textarea><button class="pri" id="as"${AI.busy ? " disabled" : ""}>Ask</button>${AI.key ? '<button class="del" id="akc">Remove API key</button>' : ""}</div>`;
const SYS = `You analyse field records from FieldLog, a field notebook for a small regenerative agroforestry plot. The first user message starts with <data>: all sites, notes, plant observations, plants and follow-up actions as JSON. Each note and observation has an "environment" block (astronomy, weather, chill, and terrain or soil overrides) added automatically; terrain and soil values are in global_environment unless a record overrides them. Records reference photos and videos by media id. Call view_photos with up to 8 ids to look at photos (videos cannot be viewed). Answer in the language of the question. Cite dates, sites and plants. Say plainly when the data is too thin to support a pattern, and keep observations separate from guesses.`;
const TOOLS = [
  {
    name: "view_photos",
    description:
      "Look at photos stored in the app by media id (up to 8 per call). Returns JPEG thumbnails. Videos cannot be viewed.",
    input_schema: {
      type: "object",
      properties: {
        ids: { type: "array", items: { type: "string" }, maxItems: 8 },
      },
      required: ["ids"],
    },
  },
];
function dataset() {
  const slim = (r) => ({
      ...xo(r),
      media: (r.media || []).map((m) => ({
        id: m.id,
        type: m.t === "v" ? "video" : "image",
      })),
    }),
    ph = (x) => ({ ...x, photo: x.photo && x.photo.id });
  const o = {
      sites: D.sites.map(ph),
      notes: D.notes.map(slim),
      observations: D.logs.map(slim),
      plants: D.plants.map(ph),
      actions: D.actions.map(({ alloc, ...a }) => a),
    },
    J = () =>
      JSON.stringify({
        generated: new Date().toISOString(),
        global_environment: gOut(),
        ...o,
      });
  let s = J();
  while (s.length > 6e5 && (o.notes.length || o.observations.length)) {
    o.notes = o.notes.slice(Math.ceil(o.notes.length * 0.1));
    o.observations = o.observations.slice(
      Math.ceil(o.observations.length * 0.1),
    );
    s = J();
  }
  return s;
}
const b64 = (b) =>
  new Promise((r) => {
    const f = new FileReader();
    f.onload = () => r(f.result.split(",")[1]);
    f.readAsDataURL(b);
  });
async function runTool(c) {
  const out = [];
  for (const id of (c.input.ids || []).slice(0, 8)) {
    let b = await IDB.get("t_" + id);
    if (!b) {
      const f = await IDB.get("b_" + id);
      b = f && f.type.startsWith("image") ? await shrink(f, 640, 0.72) : f;
    }
    if (!b || !b.type.startsWith("image")) {
      out.push({ type: "text", text: id + ": not an image or not found" });
      continue;
    }
    out.push(
      { type: "text", text: "Photo " + id + ":" },
      {
        type: "image",
        source: { type: "base64", media_type: b.type, data: await b64(b) },
      },
    );
  }
  return {
    type: "tool_result",
    tool_use_id: c.id,
    content: out.length ? out : [{ type: "text", text: "No ids given" }],
  };
}
const paint = () => {
  const c = $("#chat");
  if (c) c.innerHTML = chatH();
  const b = $("#as");
  if (b) b.disabled = AI.busy;
};
async function ask() {
  const q = ($("#aq").value || "").trim();
  if (!q || AI.busy) return;
  if (!AI.key) return toast("Save your API key first");
  AI.busy = true;
  AI.log.push({ r: "u", t: q });
  $("#aq").value = "";
  paint();
  try {
    AI.msgs.push(
      AI.msgs.length
        ? { role: "user", content: q }
        : {
            role: "user",
            content: [
              {
                type: "text",
                text: "<data>\n" + dataset() + "\n</data>",
                cache_control: { type: "ephemeral" },
              },
              { type: "text", text: q },
            ],
          },
    );
    for (let i = 0; i < 8; i++) {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": AI.key,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({
          model: "claude-sonnet-5-5",
          max_tokens: 4096,
          system: SYS,
          tools: TOOLS,
          messages: AI.msgs,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error((j.error && j.error.message) || r.status);
      AI.msgs.push({ role: "assistant", content: j.content });
      const t = j.content
          .filter((c) => c.type === "text")
          .map((c) => c.text)
          .join("\n"),
        calls = j.content.filter((c) => c.type === "tool_use");
      if (t) AI.log.push({ r: "a", t });
      if (j.stop_reason !== "tool_use" || !calls.length) break;
      AI.msgs.push({
        role: "user",
        content: await Promise.all(calls.map(runTool)),
      });
      paint();
    }
  } catch (e) {
    AI.msgs = [];
    AI.log.push({ r: "e", t: "Error: " + e.message });
  }
  AI.busy = false;
  paint();
}
const vSched = () => {
  const A = D.actions
      .filter((a) => a.status === "pending")
      .sort((a, b) => a.start.localeCompare(b.start)),
    load = {};
  A.forEach((a) =>
    a.alloc.forEach((x) => (load[x.d] = (load[x.d] || 0) + x.h)),
  );
  return `<div class="hd"><div><h1>Task scheduler</h1><div class="m">Edit duration, postpone, or archive actions</div></div><button class="out" id="ab">Auto-balance</button></div>
${
  A.length
    ? A.map((a) => {
        const e = a.alloc[a.alloc.length - 1],
          late = a.type === "by" && e.d > a.target,
          s = D.sites.find((x) => x.id === a.site);
        return `<div class="card"><b>${esc(a.title)}</b><div class="m">${esc(s ? s.name : "")} · ${a.type === "by" ? "Finish by" : "Start on"} ${fD(a.target)} · starts ${fD(a.start)}</div>${late ? '<div class="m bad">Can’t finish by the due date within 5 h workdays</div>' : ""}
<label class="m">Hours<input type="number" min="0.5" step="0.5" value="${a.hours}" data-dur="${a.id}"></label>
<div class="r"><button class="out" data-ac="done:${a.id}">Complete</button><button class="out" data-ac="post:${a.id}">Postpone</button><button class="out" data-ac="arch:${a.id}">Archive</button></div></div>`;
      }).join("") +
      `<div class="card"><h2>Workload by date</h2>${Object.keys(load)
        .sort()
        .map(
          (d) =>
            `<div class="wl"><span>${dd(d).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "2-digit" })}</span><i style="width:${Math.min(100, (load[d] / CAP) * 100)}%" class="${load[d] > CAP ? "over" : ""}"></i><span>${load[d]} h</span></div>`,
        )
        .join("")}</div>`
    : '<p class="m c">No pending follow-ups.</p>'
}`;
};
const PAGES = {
  note: vNote,
  plants: vPlants,
  pnew: vPNew,
  plant: vPlant,
  sites: vSites,
  snew: vSNew,
  site: vSite,
  sched: vSched,
  analysis: vAnalysis,
  data: vData,
};
const NAV = [
  ["note", "New Note"],
  ["plants", "Plants"],
  ["sites", "Sites"],
  ["sched", "Scheduler"],
  ["analysis", "Analysis"],
  ["data", "Data"],
];
function go(p) {
  page = p;
  PG.n = PG.l = 20;
  PG.s = 60;
  render();
  scrollTo(0, 0);
}
function render() {
  $("#v").innerHTML = PAGES[page]();
  const on =
    { pnew: "plants", plant: "plants", snew: "sites", site: "sites" }[page] ||
    page;
  $$("nav button").forEach((b) =>
    b.classList.toggle("on", b.dataset.go === on),
  );
  if (["note", "pnew", "plants", "snew", "sites"].includes(page)) startGPS();
  else stopGPS();
  gui();
  if (page === "note") suggest();
  hydrate();
}
/* actions */
async function saveNote() {
  if (!can() || !pos) return;
  const text = N.text.trim(),
    h = +N.fh;
  if (!text && !pend.n.length)
    return toast("Write a note or add a photo or video");
  if (N.fa && (!N.ft.trim() || !N.fd || !(h > 0)))
    return toast("Add a title, a date and the hours for the follow-up");
  let media = [];
  try {
    media = await upload("n");
  } catch (e) {
    return toast("Upload failed – nothing was saved");
  }
  const sid = N.site,
    id = uid();
  await put("notes", {
    id,
    site: sid,
    text,
    lat: pos.lat,
    lon: pos.lon,
    acc: pos.acc,
    ts: new Date().toISOString(),
    media,
  });
  if (N.fa) {
    const a = {
      id: uid(),
      site: sid,
      note: id,
      plant: "",
      title: N.ft.trim(),
      type: N.fty,
      target: N.fd,
      hours: h,
      status: "pending",
    };
    await put("actions", withPlan(a, plan([a])));
  }
  Object.assign(N, { site: "", text: "", fa: false, ft: "", fd: "", fh: "" });
  pend.n = [];
  toast("Note saved");
  render();
  enrich();
}
async function savePlant() {
  if (!can() || !pos) return;
  if (!P.sp) return toast("Select a species from the list");
  let media = [];
  try {
    media = await upload("p");
  } catch (e) {
    return toast("Upload failed – nothing was saved");
  }
  const ph = media.find((x) => x.t === "i"),
    ts = new Date().toISOString(),
    id = uid();
  await put("plants", {
    id,
    sci: P.sp[0],
    com: P.sp[1],
    site: P.site,
    lat: pos.lat,
    lon: pos.lon,
    acc: pos.acc,
    photo: ph ? { id: ph.id, u: ph.u } : null,
    ts,
  });
  if (media.length)
    await put("logs", {
      id: uid(),
      plant: id,
      text: "Initial observation",
      lat: pos.lat,
      lon: pos.lon,
      ts,
      media,
    });
  Object.assign(P, { sp: null, site: "", q: "" });
  pend.p = [];
  toast("Plant saved");
  pid = id;
  go("plant");
  enrich();
}
async function balance() {
  if (!can()) return;
  const A = D.actions.filter((a) => a.status === "pending");
  if (!A.length) return;
  const o = plan(A);
  for (const a of A) await put("actions", withPlan(a, o));
  render();
  toast("Schedule balanced");
}
/* backup: ZIP with data.json, the media files and an index */
async function saveBlob(name, blob) {
  const f = new File([blob], name, { type: blob.type });
  try {
    if (navigator.canShare && navigator.canShare({ files: [f] })) {
      await navigator.share({ files: [f] });
      return;
    }
  } catch (e) {
    if (e.name === "AbortError") return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
const months = () => {
  const m = {};
  [...D.notes, ...D.logs].forEach((r) => {
    const k = r.ts.slice(0, 7);
    m[k] = (m[k] || 0) + (r.media || []).length;
  });
  return Object.keys(m)
    .sort()
    .reverse()
    .map((k) => [k, m[k]]);
};
const PT = {};
async function exportZip() {
  const v = $("#bm").value;
  if (!v) return toast("Nothing to export yet");
  toast("Preparing export…");
  const all = v === "data",
    sel = (r) => all || r.ts.slice(0, 7) === v,
    notes = D.notes.filter(sel),
    logs = D.logs.filter(sel),
    ch = [[]];
  let sz = 0;
  if (!all)
    for (const m of [...notes, ...logs].flatMap((r) => r.media || [])) {
      const b = await IDB.get("b_" + m.id);
      if (!b) continue;
      if (sz + b.size > 200e6 && ch[ch.length - 1].length) {
        ch.push([]);
        sz = 0;
      }
      ch[ch.length - 1].push({ m, b });
      sz += b.size;
    }
  const i = Math.min(PT[v] || 0, ch.length - 1),
    z = new JSZip(),
    idx = [];
  z.file(
    "data.json",
    JSON.stringify(
      {
        app: "fieldlog",
        v: 4,
        exported: new Date().toISOString(),
        global_environment: gOut(),
        sites: D.sites,
        notes: notes.map(xo),
        actions: D.actions,
        plants: D.plants,
        logs: logs.map(xo),
        species: D.extra,
      },
      null,
      1,
    ),
  );
  z.file("README.txt", README);
  for (const { m, b } of ch[i]) {
    const p =
      "media/" +
      m.id +
      "." +
      (b.type.split("/")[1] || "bin")
        .replace("quicktime", "mov")
        .replace("jpeg", "jpg");
    z.file(p, b);
    idx.push({ id: m.id, file: p, type: m.t === "v" ? "video" : "image" });
  }
  z.file("media-index.json", JSON.stringify(idx, null, 1));
  await saveBlob(
    "fieldlog-" + v + (ch.length > 1 ? "-part" + (i + 1) : "") + ".zip",
    await z.generateAsync({ type: "blob", compression: "STORE" }),
  );
  PT[v] = i + 1 < ch.length ? i + 1 : 0;
  toast(
    ch.length > 1
      ? "Part " +
          (i + 1) +
          " of " +
          ch.length +
          (PT[v]
            ? " saved – tap Export again for the next part"
            : " saved – all parts done")
      : "Export ready",
  );
}
async function importZip(f) {
  if (!f || !can()) return;
  const MT = {
    jpg: "image/jpeg",
    png: "image/png",
    gif: "image/gif",
    webp: "image/webp",
    mp4: "video/mp4",
    mov: "video/quicktime",
    webm: "video/webm",
  };
  try {
    const z = await JSZip.loadAsync(f),
      j = JSON.parse(await z.file("data.json").async("string"));
    let n = 0;
    const bg = gIn(j.global_environment);
    if (bg) {
      for (const x of ["t", "s"]) if (!GL[x] && bg[x]) GL[x] = bg[x];
      if (!GL.ref && bg.ref) GL.ref = bg.ref;
      await IDB.set("fl_global", GL);
    }
    const imp = (r) => {
      if (!r.env) return r;
      const e = envIn(r.env);
      if ((e.v || 0) >= 3 && bg)
        for (const x of ["t", "s"])
          if (e[x] && bg[x] && GL[x])
            e[x] = sdiff({ ...bg[x], ...e[x] }, GL[x]);
      return { ...r, env: e };
    };
    for (const k of KS) {
      const have = new Set(D[k].map((x) => x.id));
      for (const r of j[k] || [])
        if (!have.has(r.id)) {
          D[k].push(imp(r));
          n++;
        }
      await IDB.set("fl_" + k, D[k]);
    }
    for (const s of j.species || [])
      if (!D.species.some((x) => nrm(x[0]) === nrm(s[0]))) D.extra.push(s);
    D.species = mergeSp();
    await saveSp();
    for (const [p, e] of Object.entries(z.files)) {
      if (e.dir || !p.startsWith("media/")) continue;
      const id = p.slice(6).replace(/\.[^.]+$/, ""),
        ext = p.split(".").pop();
      if (!(await IDB.get("b_" + id)))
        await IDB.set(
          "b_" + id,
          new Blob([await e.async("arraybuffer")], { type: MT[ext] || "" }),
        );
    }
    SI = null;
    toast(n + " records added");
    render();
  } catch (e) {
    toast("That file isn’t a FieldLog backup");
  }
}
/* behind-the-scenes metadata: moon and sun computed on the phone, weather from Open-Meteo (no key) */
const MN = [
  "New moon",
  "Waxing crescent",
  "First quarter",
  "Waxing gibbous",
  "Full moon",
  "Waning gibbous",
  "Last quarter",
  "Waning crescent",
];
function astro(ts, lat, lon) {
  const d = new Date(ts),
    m = SunCalc.getMoonIllumination(d),
    t = SunCalc.getTimes(d, lat, lon),
    p = SunCalc.getPosition(d, lat, lon),
    l = (t.sunset - t.sunrise) / 36e5;
  const o = {
    mp: +m.phase.toFixed(3),
    mi: +m.fraction.toFixed(3),
    mn: MN[Math.round(m.phase * 8) % 8],
    day: isNaN(l) ? null : +l.toFixed(2),
    el: +((p.altitude * 180) / Math.PI).toFixed(1),
  };
  try {
    const ob = new Astronomy.Observer(lat, lon, 0),
      q = (x) => Astronomy.Equator(Astronomy.Body.Moon, x, ob, false, true),
      a = q(d),
      b = q(new Date(+d + 6 * 36e5));
    o.dec = +a.dec.toFixed(1);
    o.asc = b.dec > a.dec;
    o.cn = Astronomy.Constellation(a.ra, a.dec).symbol;
    o.md = Math.round(a.dist * 149597870.7);
  } catch (e) {}
  return o;
}
const jget = async (u) => {
  const r = await fetch(u);
  if (!r.ok) throw new Error(r.status);
  return r.json();
};
async function weather(ts, lat, lon) {
  const d = ts.slice(0, 10),
    old = (Date.now() - new Date(ts)) / 864e5 > 85,
    B = old
      ? "https://archive-api.open-meteo.com/v1/archive"
      : "https://api.open-meteo.com/v1/forecast";
  const [ST, SM] = old
    ? ["soil_temperature_0_to_7cm", "soil_moisture_0_to_7cm"]
    : ["soil_temperature_6cm", "soil_moisture_3_to_9cm"];
  const q = `${B}?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&timezone=GMT`;
  const [h, y] = await Promise.all([
    jget(
      `${q}&start_date=${add(d, -1)}&end_date=${d}&hourly=temperature_2m,relative_humidity_2m,precipitation,cloud_cover,wind_speed_10m,shortwave_radiation,${ST},${SM}`,
    ),
    jget(
      `${q}&start_date=${add(d, -60)}&end_date=${add(d, -1)}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration`,
    ),
  ]);
  const H = h.hourly,
    i = H.time.indexOf(ts.slice(0, 13) + ":00");
  if (i < 23) throw new Error("hour");
  const at = (k) => H[k][i],
    w24 = (k) => H[k].slice(i - 23, i + 1).filter((x) => x != null),
    Y = y.daily,
    n = Y.time.length;
  const S = (a, f = 1) => +a.reduce((s, x) => s + (x || 0), 0).toFixed(f),
    L = (k, m) => Y[k].slice(Math.max(0, n - m));
  let dry = 0;
  for (let k = n - 1; k >= 0 && (Y.precipitation_sum[k] || 0) < 1; k--) dry++;
  const gdd = (b) =>
    Math.round(
      Y.temperature_2m_max.reduce((s, x, k) => {
        const m = Y.temperature_2m_min[k];
        return x == null || m == null ? s : s + Math.max(0, (x + m) / 2 - b);
      }, 0),
    );
  const t24 = w24("temperature_2m"),
    tn = L("temperature_2m_min", 30).filter((x) => x != null);
  return {
    t: at("temperature_2m"),
    rh: at("relative_humidity_2m"),
    cc: at("cloud_cover"),
    ws: at("wind_speed_10m"),
    sr: at("shortwave_radiation"),
    st: at(ST),
    sm: at(SM),
    r24: S(w24("precipitation")),
    tn24: Math.min(...t24),
    tx24: Math.max(...t24),
    r7: S(L("precipitation_sum", 7)),
    r30: S(L("precipitation_sum", 30)),
    r60: S(Y.precipitation_sum),
    dry,
    fr30: tn.filter((x) => x <= 0).length,
    tn30: tn.length ? Math.min(...tn) : null,
    et7: S(L("et0_fao_evapotranspiration", 7)),
    et30: S(L("et0_fao_evapotranspiration", 30)),
    g5: gdd(5),
    g10: gdd(10),
  };
}
let G = {},
  enriching = false;
const fl = {};
const cell = (la, lo) => la.toFixed(3) + "," + lo.toFixed(3);
async function cached(k, f) {
  if (G[k] !== undefined) return G[k];
  const v = await f();
  G[k] = v;
  try {
    await IDB.set("fl_geo", G);
  } catch (e) {}
  return v;
}
async function terrain(la, lo) {
  la = +la.toFixed(3);
  lo = +lo.toFixed(3);
  const dy = 90 / 111320,
    dx = 90 / (111320 * Math.cos((la * Math.PI) / 180)),
    A = [],
    O = [];
  for (const i of [1, 0, -1])
    for (const j of [-1, 0, 1]) {
      A.push((la + i * dy).toFixed(5));
      O.push((lo + j * dx).toFixed(5));
    }
  const [a, b, c, d, e, f, g, h, i] = (
    await jget(
      `https://api.open-meteo.com/v1/elevation?latitude=${A}&longitude=${O}`,
    )
  ).elevation;
  const gx = (c + 2 * f + i - (a + 2 * d + g)) / 720,
    gy = (a + 2 * b + c - (g + 2 * h + i)) / 720,
    sl = (Math.atan(Math.hypot(gx, gy)) * 180) / Math.PI;
  return {
    el: Math.round(e),
    sl: +sl.toFixed(1),
    as:
      sl < 1
        ? null
        : Math.round(((Math.atan2(-gx, -gy) * 180) / Math.PI + 360) % 360),
  };
}
async function soil(la, lo) {
  la = +la.toFixed(3);
  lo = +lo.toFixed(3);
  const P = ["phh2o", "clay", "sand", "silt", "soc", "bdod", "cec", "cfvo"],
    B = "https://rest.isric.org/soilgrids/v2.0/";
  const [p, c] = await Promise.all([
    jget(
      `${B}properties/query?lon=${lo}&lat=${la}&${P.map((x) => "property=" + x).join("&")}&depth=5-15cm&value=mean`,
    ),
    jget(`${B}classification/query?lon=${lo}&lat=${la}&number_classes=1`),
  ]);
  const v = {};
  for (const L of p.properties.layers) v[L.name] = L.depths[0].values.mean;
  const f = (k, n) => (v[k] == null ? null : +(v[k] / n).toFixed(1)),
    w = c.wrb_class_probability;
  return {
    wrb: c.wrb_class_name,
    wp: w && w[0] ? w[0][1] : null,
    ph: f("phh2o", 10),
    clay: f("clay", 10),
    sand: f("sand", 10),
    silt: f("silt", 10),
    soc: f("soc", 10),
    bd: f("bdod", 100),
    cec: f("cec", 10),
    cf: f("cfvo", 10),
  };
}
async function tempSeries(a, b, la, lo) {
  const cut = add(ymd(new Date()), -7),
    out = [],
    q = `latitude=${la.toFixed(2)}&longitude=${lo.toFixed(2)}&timezone=GMT&hourly=temperature_2m`;
  if (a <= cut)
    out.push(
      ...(
        await jget(
          `https://archive-api.open-meteo.com/v1/archive?${q}&start_date=${a}&end_date=${b < cut ? b : cut}`,
        )
      ).hourly.temperature_2m,
    );
  if (b > cut)
    out.push(
      ...(
        await jget(
          `https://api.open-meteo.com/v1/forecast?${q}&start_date=${a > cut ? a : add(cut, 1)}&end_date=${b}`,
        )
      ).hourly.temperature_2m,
    );
  return out;
}
async function chill(ts, la, lo) {
  const y = +ts.slice(0, 4),
    mo = +ts.slice(5, 7),
    s = (mo >= 11 ? y : y - 1) + "-11-01",
    e0 = (mo >= 11 ? y + 1 : y) + "-03-31",
    d = ts.slice(0, 10),
    full = d >= e0;
  const run = async () => {
    const a = await tempSeries(s, full ? e0 : d, la, lo),
      u = full
        ? a
        : a.slice(
            0,
            Math.floor((Date.parse(ts) - Date.parse(s + "T00:00:00Z")) / 36e5) +
              1,
          );
    return {
      ch: u.filter((t) => t != null && t > 0 && t <= 7.2).length,
      cs: +s.slice(0, 4),
      full,
    };
  };
  return full ? cached("c:" + s.slice(0, 4) + ":" + cell(la, lo), run) : run();
}
const sdiff = (v, g) => {
  const o = {};
  for (const k in v) if (v[k] !== g[k]) o[k] = v[k];
  return o;
};
async function glob(n, v, r) {
  if (!GL[n]) {
    GL[n] = v;
    if (!GL.ref) GL.ref = { lat: r.lat, lon: r.lon };
    try {
      await IDB.set("fl_global", GL);
    } catch (e) {}
  }
  return sdiff(v, GL[n]);
}
const gOut = () => ({
  terrain: ren(GL.t, EN.t[1]),
  soil: ren(GL.s, EN.s[1]),
  reference_position: GL.ref
    ? { latitude: GL.ref.lat, longitude: GL.ref.lon }
    : null,
});
const gIn = (g) =>
  g
    ? {
        t: ren(g.terrain, inv(EN.t[1])),
        s: ren(g.soil, inv(EN.s[1])),
        ref: g.reference_position
          ? {
              lat: g.reference_position.latitude,
              lon: g.reference_position.longitude,
            }
          : null,
      }
    : null;
async function enrich() {
  if (enriching || !ready) return;
  enriching = true;
  try {
    for (const k of ["notes", "logs"])
      for (const r of D[k].slice()) {
        if (r.lat == null) continue;
        const env = { ...(r.env || {}) };
        let ch = false;
        if (!env.a || (env.a.asc === undefined && window.Astronomy)) {
          env.a = astro(r.ts, r.lat, r.lon);
          ch = true;
        }
        if ((env.v || 0) < 3) {
          for (const n of ["t", "s"])
            if (env[n]) env[n] = await glob(n, env[n], r);
          env.v = 3;
          ch = true;
        }
        const need = (n, f) =>
          env[n] !== undefined ||
          !navigator.onLine ||
          Date.now() - (fl[n] || 0) < 6e5
            ? 0
            : f().then(
                (v) => {
                  env[n] = v;
                  ch = true;
                },
                () => {
                  fl[n] = Date.now();
                },
              );
        await Promise.all([
          need("w", () => weather(r.ts, r.lat, r.lon)),
          need("t", async () =>
            glob(
              "t",
              await cached("t:" + cell(r.lat, r.lon), () =>
                terrain(r.lat, r.lon),
              ),
              r,
            ),
          ),
          need("s", async () =>
            glob(
              "s",
              await cached("s:" + cell(r.lat, r.lon), () => soil(r.lat, r.lon)),
              r,
            ),
          ),
          need("c", () => chill(r.ts, r.lat, r.lon)),
        ]);
        const cur = D[k].find((x) => x.id === r.id);
        if (ch && cur) await put(k, { ...cur, env: { ...env, v: 3 } });
      }
  } finally {
    enriching = false;
  }
}
/* readable names for the environment data in backups; the app keeps short keys internally */
const EN = {
  a: [
    "astronomy",
    {
      mp: "moon_phase_fraction",
      mi: "moon_illuminated_fraction",
      mn: "moon_phase_name",
      day: "daylight_hours",
      el: "sun_elevation_deg",
      dec: "moon_declination_deg",
      asc: "moon_ascending",
      cn: "moon_constellation_abbrev",
      md: "moon_distance_km",
    },
  ],
  w: [
    "weather",
    {
      t: "air_temperature_c",
      rh: "relative_humidity_pct",
      cc: "cloud_cover_pct",
      ws: "wind_speed_10m_kmh",
      sr: "solar_radiation_wm2",
      st: "soil_temperature_c",
      sm: "soil_moisture_m3_per_m3",
      r24: "rain_prev_24h_mm",
      tn24: "air_temp_min_prev_24h_c",
      tx24: "air_temp_max_prev_24h_c",
      r7: "rain_prev_7d_mm",
      r30: "rain_prev_30d_mm",
      r60: "rain_prev_60d_mm",
      dry: "days_since_rain_1mm_or_more",
      fr30: "frost_days_prev_30d",
      tn30: "coldest_night_prev_30d_c",
      et7: "reference_evapotranspiration_prev_7d_mm",
      et30: "reference_evapotranspiration_prev_30d_mm",
      g5: "growing_degree_days_base5c_prev_60d",
      g10: "growing_degree_days_base10c_prev_60d",
    },
  ],
  t: ["terrain", { el: "elevation_m", sl: "slope_deg", as: "slope_faces_deg" }],
  s: [
    "soil",
    {
      wrb: "wrb_soil_class",
      wp: "wrb_class_probability_pct",
      ph: "ph_in_water",
      clay: "clay_pct",
      sand: "sand_pct",
      silt: "silt_pct",
      soc: "organic_carbon_g_per_kg",
      bd: "bulk_density_kg_per_dm3",
      cec: "cation_exchange_capacity_cmol_per_kg",
      cf: "coarse_fragments_vol_pct",
    },
  ],
  c: [
    "chill",
    {
      ch: "chill_hours_0_to_7_2c",
      cs: "chill_season_start_year",
      full: "chill_season_complete",
    },
  ],
};
const ren = (o, m) =>
  o && typeof o === "object"
    ? Object.fromEntries(Object.entries(o).map(([a, b]) => [m[a] || a, b]))
    : o;
const inv = (m) =>
  Object.fromEntries(Object.entries(m).map(([a, b]) => [b, a]));
const envOut = (e) => {
  if (!e) return e;
  const o = {};
  for (const k in e) {
    const m = EN[k];
    o[m ? m[0] : k === "v" ? "schema_version" : k] = m ? ren(e[k], m[1]) : e[k];
  }
  for (const k of ["terrain", "soil"])
    if (o[k] && !Object.keys(o[k]).length) delete o[k];
  return o;
};
const envIn = (e) => {
  if (!e) return e;
  const o = {};
  for (const k in e) {
    const kk =
        Object.keys(EN).find((x) => EN[x][0] === k) ||
        (k === "schema_version" ? "v" : k),
      m = EN[kk];
    o[kk] = m ? ren(e[k], inv(m[1])) : e[k];
  }
  return o;
};
const xo = (r) => (r.env ? { ...r, env: envOut(r.env) } : r);
const README = `FieldLog backup
data.json holds sites, notes, actions, plants, logs (plant observations) and species added by hand.
Each note and observation has an "environment" block filled in automatically from its UTC timestamp and position.
astronomy: moon_phase_fraction is 0 at new moon and 0.5 at full moon; sun_elevation_deg is negative below the horizon; moon_ascending is true while the moon's declination is rising; moon_constellation_abbrev is the IAU abbreviation.
weather: Open-Meteo model data on a 10 to 25 km grid, so it shows regional conditions. Fields named *_prev_* cover the days before the record, in UTC days. Soil temperature is at 6 cm and soil moisture at 3-9 cm for records under 85 days old; older records use the 0-7 cm layer.
terrain: from a 90 m elevation model, so slope describes the hillside, not a terrace. slope_faces_deg is the compass direction the slope faces (0 = north) and is null on flat ground.
chill: hours between 0 and 7.2 C from 1 Nov to 31 Mar of the season starting in chill_season_start_year; chill_season_complete is false while the season is still running.
soil: ISRIC SoilGrids at 250 m, 5-15 cm layer.
terrain and soil do not change over time or across a hectare, so they are stored once in global_environment; a record has a terrain or soil block only for values that differ from it.
A missing block means that lookup has not succeeded yet.
`;
/* events */
const FM = {
  sn: [S1, "name"],
  nt: [N, "text"],
  ft: [N, "ft"],
  fd: [N, "fd"],
  fh: [N, "fh"],
  oq: [O, "text"],
};
document.addEventListener("input", (e) => {
  const t = e.target,
    m = FM[t.id];
  if (m) m[0][m[1]] = t.value;
  if (t.id === "nt") suggest();
  else if (t.id === "sq") spInput(t.value);
  else if (t.id === "sq2") {
    F.sq = t.value;
    $("#sg").innerHTML = sgrid();
    hydrate();
  }
});
document.addEventListener("change", async (e) => {
  const t = e.target,
    i = t.id;
  if (i === "ns") N.site = t.value;
  else if (i === "fa") {
    N.fa = t.checked;
    $("#fz").hidden = !t.checked;
  } else if (i === "fty") N.fty = t.value;
  else if (i === "ps") P.site = t.value;
  else if (i === "zip") importZip(t.files[0]);
  else if (t.dataset.f) {
    addFiles(t.dataset.f, t.files);
    t.value = "";
  } else if (t.dataset.dur) {
    const a = D.actions.find((x) => x.id === t.dataset.dur),
      h = +t.value;
    if (!a || !(h > 0) || !can()) return;
    const b = { ...a, hours: h };
    await put("actions", withPlan(b, plan([b])));
    render();
  }
});
document.addEventListener("click", async (e) => {
  if (e.target.closest("#lb")) {
    $("#lb").hidden = true;
    return;
  }
  const im = e.target.closest("img.th[data-b]");
  if (im) {
    openLb(im.dataset.b);
    return;
  }
  const b = e.target.closest("button,[data-site],[data-pl]");
  if (!b) return;
  const d = b.dataset,
    i = b.id;
  if (d.go) go(d.go);
  else if (d.site) {
    cur = d.site;
    go("site");
  } else if (d.pl) {
    pid = d.pl;
    go("plant");
  } else if (d.del) {
    if (armed !== d.del) {
      armed = d.del;
      b.dataset.t = b.textContent;
      b.textContent = "Tap again to confirm";
      clearTimeout(dt0);
      dt0 = setTimeout(() => {
        armed = "";
        b.textContent = b.dataset.t;
      }, 3000);
    } else {
      armed = "";
      clearTimeout(dt0);
      await remove(d.del);
    }
  } else if (d.more) {
    PG[d.more] += d.more === "s" ? 60 : 20;
    render();
  } else if (d.sg) {
    const t = $("#nt"),
      v = t.value,
      k = cutAt(v);
    t.value = N.text = v.slice(0, k) + v.slice(k).match(/^\s*/)[0] + d.sg;
    $("#sug").innerHTML = "";
    t.focus();
  } else if (d.sp) {
    const r = $("#sr");
    if (d.sp === "x") {
      P.sp = null;
      P.q = "";
      $("#sq").value = "";
      r.innerHTML = "";
    } else {
      let s = d.sp === "+" ? null : D.species.find((x) => x[0] === d.sp);
      if (!s) {
        const n = P.q.trim();
        s = D.species.find((x) => nrm(x[0]) === nrm(n));
        if (!s) {
          s = [n, ""];
          D.species.push(s);
          D.extra.push(s);
          D.species.sort((x, y) => x[0].localeCompare(y[0]));
          await saveSp();
        }
      }
      P.sp = s;
      P.q = s[0];
      $("#sq").value = s[0];
      r.innerHTML = chip(s);
    }
  } else if (d.rm) {
    const [f, k] = d.rm.split(":");
    pend[f].splice(+k, 1);
    $("#pv-" + f).innerHTML = prev(f);
  } else if (d.dp) {
    const [a, m] = d.dp.split(":"),
      x = D.logs.flatMap((l) => l.media || []).find((y) => y.id === m),
      k = D.plants.some((y) => y.id === a) ? "plants" : "sites",
      p = D[k].find((y) => y.id === a);
    if (p && x && can()) {
      await put(k, { ...p, photo: { id: x.id, u: x.u } });
      render();
      toast("Display photo set");
    }
  } else if (d.ns) {
    const n = D.notes.find((x) => x.id === d.ns);
    if (n && can()) {
      await put("notes", { ...n, text: $("#en").value.trim() });
      editN = "";
      render();
    }
  } else if (d.ne !== undefined) {
    editN = d.ne;
    render();
  } else if (d.ac) {
    const [k, id] = d.ac.split(":"),
      a = D.actions.find((x) => x.id === id);
    if (!a || !can()) return;
    if (k === "post") {
      const b2 = { ...a, target: nW(add(a.target, 1)) };
      await put("actions", withPlan(b2, plan([b2])));
    } else
      await put("actions", {
        ...a,
        status: k === "done" ? "done" : "archived",
      });
    render();
  } else if (i === "sv") {
    if (page === "note") saveNote();
    else if (page === "snew") saveSite();
    else savePlant();
  } else if (i === "ob") addObs();
  else if (i === "ab") balance();
  else if (i === "ez") exportZip();
  else if (i === "upd") checkUpd();
  else if (i === "as") ask();
  else if (i === "an") {
    AI.msgs = [];
    AI.log = [];
    render();
  } else if (i === "aks") {
    const k = $("#ak").value.trim();
    if (k) {
      AI.key = k;
      await IDB.set("fl_key", k);
      render();
    }
  } else if (i === "akc") {
    AI.key = "";
    AI.msgs = [];
    await IDB.del("fl_key");
    render();
  }
});
$("#nav").innerHTML = NAV.map(
  ([p, l]) => `<button data-go="${p}">${l}</button>`,
).join("");
render();
load();
window.addEventListener("online", () => enrich());
let reg = null;
if ("serviceWorker" in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker
    .register("sw.js")
    .then((r) => (reg = r))
    .catch(() => {});
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (had) {
      setSt("A new version is ready – tap here to reload");
      $("#st").style.cursor = "pointer";
      $("#st").onclick = () => location.reload();
    }
  });
}
async function checkUpd() {
  if (!reg) return toast("Can’t check for updates right now");
  toast("Checking…");
  try {
    await reg.update();
  } catch (e) {
    return toast("Couldn’t check – are you online?");
  }
  setTimeout(() => {
    if (!$("#st").onclick) toast("You have the latest version");
  }, 3000);
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
