// 前台：午餐議題追蹤站（v4.0）
// 複合篩選：關鍵字＋類別（複選）＋年級（複選）＋發布單位（複選）＋處理狀態＋時間；條件會記在網址，可直接分享
(() => {
const { $, E, md } = H;
let ALL = [];
const today = H.today();
const F = { q: "", tags: new Set(), grades: new Set(), units: new Set(), st: "", pre: "all", from: "", to: "", sort: "d" };
const ST = [["wait", "⏳ 追蹤中", "還在等學校或廠商回覆"], ["ok", "✅ 已回覆", "學校／營養師已說明"], ["done", "🏁 已改善／結案", "已改善或處理完畢"]];
const PRE = [["all", "全部時間"], ["sem", "本學期"], ["d90", "近 3 個月"], ["d30", "近 30 天"], ["custom", "自訂日期"]];
const SORT = [["d", "🆕 發生日期（新→舊）"], ["up", "🔄 最近有更新"], ["old", "📜 發生日期（舊→新）"]];
const text = q => [q.t, q.q, q.a, ...(q.tags || []), ...(q.tl || []).map(x => x.t), ...(q.qas || []).flatMap(x => [x.q, x.a]), ...(q.ev || []).map(x => x.c)].join("\n").toLowerCase();
const range = () => { const y = +today.slice(0, 4), m = +today.slice(5, 7), sem = H.semInfo(today);
  return { all: ["", ""], sem: [sem.t == 1 ? `${m >= 8 ? y : y - 1}-08-01` : `${y}-02-01`, ""], d90: [H.addDays(today, -90), ""], d30: [H.addDays(today, -30), ""], custom: [F.from, F.to] }[F.pre] || ["", ""]; };
const upOf = q => { const t = (q.tl || []).map(x => x.d).filter(Boolean).sort().pop() || ""; return [String(q.up || "").slice(0, 10), t, q.d].sort().pop(); };
// 單一條件的判斷（skip：計算某一組選項的數量時，先不套用那一組）
const ok = (q, skip) => { const [lo, hi] = range(), kw = F.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return (!lo || q.d >= lo) && (!hi || q.d <= hi) && (skip == "st" || !F.st || H.stKey(q.s) == F.st)
    && (skip == "tags" || !F.tags.size || q.tags.some(c => F.tags.has(c)))
    && (skip == "grades" || !F.grades.size || q.grades.includes("全校") || q.grades.some(g => F.grades.has(g)))
    && (skip == "units" || !F.units.size || q.units.some(u => F.units.has(u)))
    && (!kw.length || kw.every(k => text(q).includes(k))); };
const nFilter = () => F.tags.size + F.grades.size + F.units.size + (F.st ? 1 : 0) + (F.pre != "all" ? 1 : 0);
const active = () => !!(F.q.trim() || nFilter());

// ---- 網址記住條件（?cat=…&g=…&u=…&st=…&t=…&q=…）----
const toUrl = () => { const p = new URLSearchParams();
  if (F.q.trim()) p.set("q", F.q.trim()); if (F.tags.size) p.set("cat", [...F.tags].join(",")); if (F.grades.size) p.set("g", [...F.grades].join(","));
  if (F.units.size) p.set("u", [...F.units].join(",")); if (F.st) p.set("st", F.st); if (F.pre != "all") p.set("t", F.pre == "custom" ? `${F.from}~${F.to}` : F.pre); if (F.sort != "d") p.set("sort", F.sort);
  const s = p.toString(); history.replaceState(null, "", location.pathname + (s ? "?" + s : "") + location.hash); };
const fromUrl = () => { const p = new URLSearchParams(location.search), set = (k, S) => (p.get(k) || "").split(",").filter(Boolean).forEach(v => S.add(v));
  F.q = p.get("q") || ""; set("cat", F.tags); set("g", F.grades); set("u", F.units); F.st = p.get("st") || ""; F.sort = p.get("sort") || "d";
  const t = p.get("t") || "all"; if (t.includes("~")) { F.pre = "custom"; [F.from, F.to] = t.split("~"); } else F.pre = t; };

// ---- 畫面 ----
const pill = (grp, k, label, on, n) => `<button type="button" class="pl${on ? " on" : ""}" data-g="${grp}" data-v="${E(k)}" aria-pressed="${on}"${n === 0 && !on ? " disabled" : ""}>${label}${n != null ? `<small>${n}</small>` : ""}</button>`;
function drawStats() { const c = { wait: 0, ok: 0, done: 0 }; ALL.forEach(q => c[H.stKey(q.s)]++);
  const SH = { wait: "⏳ 追蹤中", ok: "✅ 已回覆", done: "🏁 已改善" };
  $("stats").innerHTML = ST.map(([k, t, sub]) => `<button type="button" class="isb ${k}${F.st == k ? " on" : ""}" data-st="${k}" aria-pressed="${F.st == k}" title="${E(sub)}"><b>${c[k]}</b><span>${SH[k]}</span><small>${sub}</small></button>`).join("");
  const last = ALL.map(upOf).sort().pop(); $("upd").textContent = last ? `🕒 最近更新：${H.ago(last)}（${md(last)}）・共 ${ALL.length} 則議題` : ""; }
function drawCats() { const n = c => ALL.filter(q => q.tags.includes(c) && ok(q, "tags")).length;
  $("cats").innerHTML = `<button type="button" class="ct${F.tags.size ? "" : " on"}" data-cat="" style="--c:#3f7ddb"><span>🗂️</span><b>全部類別</b></button>`
    + H.CATS.filter(c => ALL.some(q => q.tags.includes(c))).map(c => `<button type="button" class="ct${F.tags.has(c) ? " on" : ""}" data-cat="${E(c)}" style="--c:${H.CAT_COLOR[c]}" aria-pressed="${F.tags.has(c)}"><span>${H.CAT_ICON[c]}</span><b>${E(c)}</b><small>${n(c)} 則</small></button>`).join(""); }
function drawPanel() { const cnt = (grp, f) => ALL.filter(q => ok(q, grp) && f(q)).length;
  const gs = H.GRADES.filter(([g]) => g == "全校" ? false : ALL.some(q => q.grades.includes(g) || q.grades.includes("全校")));
  const us = H.UNITS.filter(u => ALL.some(q => q.units.includes(u)));
  $("fpanel").innerHTML = `<div class="fs"><h3>🗂️ 類別 <small>可複選</small></h3><div class="pls">${H.CATS.filter(c => ALL.some(q => q.tags.includes(c))).map(c => pill("tags", c, `${H.CAT_ICON[c]} ${c}`, F.tags.has(c), cnt("tags", q => q.tags.includes(c)))).join("")}</div></div>
<div class="fs"><h3>🎒 年級 <small>可複選；「全校」的議題每個年級都會出現</small></h3><div class="pls">${gs.length ? gs.map(([g, n]) => pill("grades", g, n, F.grades.has(g), cnt("grades", q => q.grades.includes(g) || q.grades.includes("全校")))).join("") : '<span class="mu">目前議題還沒有標示年級</span>'}</div></div>
<div class="fs"><h3>📣 發布／說明單位 <small>可複選</small></h3><div class="pls">${us.map(u => pill("units", u, `${H.UNIT_ICON[u]} ${u}`, F.units.has(u), cnt("units", q => q.units.includes(u)))).join("") || '<span class="mu">—</span>'}</div></div>
<div class="fs"><h3>🚦 處理狀態</h3><div class="pls">${pill("st", "", "全部", !F.st)}${ST.map(([k, t]) => pill("st", k, t, F.st == k, cnt("st", q => H.stKey(q.s) == k))).join("")}</div></div>
<div class="fs"><h3>📅 時間 <small>依事件發生日期</small></h3><div class="pls">${PRE.map(([k, t]) => pill("pre", k, t, F.pre == k)).join("")}</div>
${F.pre == "custom" ? `<div class="drow"><label>從<input type="date" id="ff" value="${F.from}"></label><label>到<input type="date" id="ft" value="${F.to}"></label></div>` : ""}</div>
<div class="fs"><h3>↕️ 排序</h3><div class="pls">${SORT.map(([k, t]) => pill("sort", k, t, F.sort == k)).join("")}</div></div>`;
  $("fgo").textContent = `顯示 ${ALL.filter(q => ok(q)).length} 則結果`; }
function drawActive() { const ch = [];
  F.tags.forEach(c => ch.push(["tags", c, `${H.CAT_ICON[c] || ""} ${c}`])); F.grades.forEach(g => ch.push(["grades", g, `🎒 ${H.GN[g] || g}`])); F.units.forEach(u => ch.push(["units", u, `${H.UNIT_ICON[u] || ""} ${u}`]));
  if (F.st) ch.push(["st", F.st, ST.find(x => x[0] == F.st)[1]]); if (F.pre != "all") ch.push(["pre", F.pre, "📅 " + (F.pre == "custom" ? `${F.from ? md(F.from) : "…"}～${F.to ? md(F.to) : "…"}` : PRE.find(x => x[0] == F.pre)[1])]);
  $("actf").innerHTML = ch.length ? ch.map(([g, v, t]) => `<button type="button" class="ac" data-rm="${g}" data-v="${E(v)}" aria-label="移除條件 ${E(t)}">${E(t)}<i>✕</i></button>`).join("") + `<button type="button" class="ac clr" id="clr">全部清除</button>` : "";
  const n = nFilter(); $("fn").hidden = !n; $("fn").textContent = n; }
const hl = (html, kw) => kw.length ? html.replace(/>([^<]+)</g, (m, t) => ">" + t.replace(new RegExp(kw.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "gi"), x => `<mark>${x}</mark>`) + "<") : html;
function drawList() { const feat = ALL.filter(q => q.pin || q.major), kw = F.q.trim().split(/\s+/).filter(Boolean);
  const key = { d: (a, b) => b.d.localeCompare(a.d), old: (a, b) => a.d.localeCompare(b.d), up: (a, b) => upOf(b).localeCompare(upOf(a)) }[F.sort] || ((a, b) => b.d.localeCompare(a.d));
  const rs = ALL.filter(q => ok(q)).filter(q => active() || !(q.pin || q.major)).sort(key);
  $("feat").innerHTML = !active() && feat.length ? `<section class="featured"><h2>📣 重大事件與精選專題</h2><div class="qa">${feat.sort((a, b) => b.d.localeCompare(a.d)).map(q => H.qaCard(q)).join("")}</div></section>` : "";
  $("cnt").innerHTML = active() ? `🔎 找到 <b>${rs.length}</b> 則符合的議題` : feat.length ? `<h2>💬 所有議題</h2>` : "";
  $("list").innerHTML = rs.length ? hl(rs.map(q => H.qaCard(q)).join(""), kw) : `<div class="empty big"><div class="emo">🥢</div><b>沒有找到符合的議題</b><p>換個關鍵字，或減少一些篩選條件試試看</p>${active() ? '<button type="button" class="sh-clr" id="clr2">清除所有條件</button>' : ""}</div>`; }
const draw = () => { drawStats(); drawCats(); drawActive(); drawList(); if (!$("sheet").hidden) drawPanel(); toUrl(); };
const clearAll = () => { Object.assign(F, { q: "", st: "", pre: "all", from: "", to: "" }); F.tags.clear(); F.grades.clear(); F.units.clear(); $("fq").value = ""; draw(); };
const toggle = (grp, v) => { if (grp == "st") F.st = F.st == v ? "" : v; else if (grp == "pre") F.pre = v; else if (grp == "sort") F.sort = v; else F[grp].has(v) ? F[grp].delete(v) : F[grp].add(v); };

// ---- 互動 ----
document.addEventListener("click", e => { const t = e.target;
  const st = t.closest("[data-st]"); if (st) { F.st = F.st == st.dataset.st ? "" : st.dataset.st; return draw(); }
  const ct = t.closest("[data-cat]"); if (ct) { const c = ct.dataset.cat; if (!c) F.tags.clear(); else F.tags.has(c) ? F.tags.delete(c) : F.tags.add(c); return draw(); }
  const pl = t.closest(".pl"); if (pl) { toggle(pl.dataset.g, pl.dataset.v); return draw(); }
  const rm = t.closest("[data-rm]"); if (rm) { const g = rm.dataset.rm; if (g == "st") F.st = ""; else if (g == "pre") F.pre = "all"; else F[g].delete(rm.dataset.v); return draw(); }
  if (t.closest("#clr,#clr2,#fclr")) return clearAll();
  if (t.closest("#fbtn")) { $("sheet").hidden = false; document.body.classList.add("noscroll"); drawPanel(); return $("fgo").focus(); }
  if (t.closest("[data-close]")) { $("sheet").hidden = true; document.body.classList.remove("noscroll"); return; }
  const sh = t.closest("[data-share]"); if (sh) { const u = location.origin + location.pathname + "#i-" + sh.dataset.share;
    (navigator.share ? navigator.share({ title: document.title, url: u }).catch(() => {}) : navigator.clipboard.writeText(u).then(() => toast("✅ 已複製連結，可以貼到 LINE"), () => prompt("複製這個連結：", u))); } });
document.addEventListener("keydown", e => { if (e.key == "Escape" && !$("sheet").hidden) { $("sheet").hidden = true; document.body.classList.remove("noscroll"); } });
let tm; $("fq").addEventListener("input", e => { F.q = e.target.value; clearTimeout(tm); tm = setTimeout(() => { drawCats(); drawActive(); drawList(); toUrl(); }, 220); });
document.addEventListener("change", e => { if (e.target.id == "ff") F.from = e.target.value; if (e.target.id == "ft") F.to = e.target.value; if (e.target.id == "ff" || e.target.id == "ft") draw(); });
const toast = m => { const t = $("toast2"); t.textContent = m; t.classList.add("on"); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove("on"), 2200); };
const openHash = () => { const h = location.hash.slice(1); if (!h.startsWith("i-")) return; let el = document.getElementById(h);
  if (!el && active() && ALL.some(q => "i-" + q.id == h)) { clearAll(); el = document.getElementById(h); }   // 連結指定的議題被條件擋住時，先清除條件
  if (el) { el.open = true; el.classList.add("flash"); el.scrollIntoView({ block: "start" }); } };

fromUrl(); $("fq").value = F.q;
(async () => { const { cache, fresh } = H.load(); let shown = "";
  const apply = d => { const sig = JSON.stringify(d.q); if (sig == shown) return; shown = sig; ALL = H.build(d.l, d.q).flatMap(s => s.qa); draw(); openHash(); };
  if (cache) apply(cache);
  try { apply(await fresh); } catch (e) { if (!cache) $("list").innerHTML = '<div class="empty">資料暫時載入失敗，請稍後重新整理 🙏</div>'; } })();
addEventListener("hashchange", openHash);
})();
