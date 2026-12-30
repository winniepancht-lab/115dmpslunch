// 前台：議題搜尋與篩選（關鍵字＋分類＋處理狀態＋時間區間，可複合）
(() => {
const { $, E, md } = H;
let ALL = [], today = new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10);
const F = { q: "", tags: new Set(), st: "", from: "", to: "", pre: "all", sort: "d", open: false };
const wkOpen = {};   // 使用者自己展開或收合過的週
const ST = [["", "全部"], ["wait", "⏳ 追蹤中"], ["ok", "✅ 已回覆"], ["done", "🏁 已改善／結案"]];
const PRE = [["all", "全部時間"], ["sem", "本學期"], ["d90", "近 3 個月"], ["d30", "近 30 天"], ["custom", "自訂"]];
const SORT = [["d", "發生日期（新→舊）"], ["up", "最近更新"], ["old", "發生日期（舊→新）"]];
const text = q => [q.t, q.q, q.a, ...(q.tl || []).map(x => x.t), ...(q.qas || []).flatMap(x => [x.q, x.a]), ...(q.ev || []).map(x => x.c)].join("\n");
const range = () => { const sem = H.semInfo(today), y = +today.slice(0, 4), m = +today.slice(5, 7);
  return { all: ["", ""], sem: [sem.t == 1 ? `${m >= 8 ? y : y - 1}-08-01` : `${y}-02-01`, ""], d90: [H.addDays(today, -90), ""], d30: [H.addDays(today, -30), ""], custom: [F.from, F.to] }[F.pre]; };
const match = q => { const [lo, hi] = range(), kw = F.q.trim().toLowerCase().split(/\s+/).filter(Boolean), t = text(q).toLowerCase();
  return (!lo || q.d >= lo) && (!hi || q.d <= hi) && (!F.st || H.stKey(q.s) == F.st) && (!F.tags.size || q.tags.some(c => F.tags.has(c))) && kw.every(k => t.includes(k)); };
const active = () => F.q.trim() || F.tags.size || F.st || F.pre != "all";
const pills = (id, opts, on) => `<div class="pills" data-p="${id}">${opts.map(([k, v]) => `<button type="button" data-v="${E(k)}" class="${on(k) ? "on" : ""}">${v}</button>`).join("")}</div>`;
// 收合時也看得到目前選了什麼
const picked = () => { const l = [...F.tags]; if (F.st) l.push(ST.find(x => x[0] == F.st)[1]); if (F.pre != "all") l.push(PRE.find(x => x[0] == F.pre)[1]); if (F.sort != "d") l.push(SORT.find(x => x[0] == F.sort)[1]);
  return l.length ? `<span class="pk">${l.map(E).join("、")}</span>` : ""; };
// 依週分組：預設展開最近一週；有搜尋或篩選時全部展開。「最近更新」排序不分週
function byWeek(rs) {
  if (F.sort == "up") return `<div class="qa">${rs.map(q => H.qaCard(q)).join("")}</div>`;
  const m = new Map(); rs.forEach(q => { const k = H.monday(q.d); m.has(k) ? m.get(k).push(q) : m.set(k, [q]); });
  const newest = [...m.keys()].sort().pop();
  return [...m].map(([k, l]) => { const w = l.filter(q => H.stKey(q.s) == "wait").length, open = active() ? true : k in wkOpen ? wkOpen[k] : k == newest;
    return `<details class="wk" data-w="${k}"${open ? " open" : ""}><summary><span class="wt">📅 ${md(k)} – ${md(H.addDays(k, 6))}</span><span class="sm">${l.length} 則</span>${w ? `<span class="chip wait">⏳ 追蹤 ${w}</span>` : ""}</summary><div class="body"><div class="qa">${l.map(q => H.qaCard(q)).join("")}</div></div></details>`; }).join("");
}
function drawFilters() { const cnt = c => ALL.filter(q => q.tags.includes(c)).length;
  $("flt").innerHTML = `<input type="search" id="fq" placeholder="🔍 搜尋標題、問題描述、校方／營養師回覆…（空白隔開可多個關鍵字）" value="${E(F.q)}">
<details class="more-f"${F.open ? " open" : ""}><summary>⚙️ 篩選與排序${picked()}</summary>
<label class="l">議題分類（可複選）</label>${pills("tag", H.CATS.filter(cnt).map(c => [c, `${H.CAT_ICON[c]} ${c} <small>${cnt(c)}</small>`]), k => F.tags.has(k))}
<label class="l">處理狀態</label>${pills("st", ST, k => F.st == k)}
<label class="l">時間區間（依發生／立案日期）</label>${pills("pre", PRE, k => F.pre == k)}
${F.pre == "custom" ? `<div class="row" style="margin-top:6px"><input type="date" id="ff" value="${F.from}" aria-label="從"><input type="date" id="ft" value="${F.to}" aria-label="到"></div>` : ""}
<label class="l">排序</label>${pills("sort", SORT, k => F.sort == k)}</details>
${active() ? `<button type="button" class="g" id="clr" style="margin-top:8px;font:inherit;background:#fff;border:2px solid var(--ac);color:var(--ac);border-radius:99px;padding:2px 14px;cursor:pointer">✕ 清除所有條件</button>` : ""}`; }
function drawList() { const feat = ALL.filter(q => q.pin || q.major), rs = ALL.filter(match).filter(q => active() || !(q.pin || q.major));
  const key = { d: (a, b) => b.d.localeCompare(a.d), old: (a, b) => a.d.localeCompare(b.d), up: (a, b) => String(b.up || b.d).localeCompare(String(a.up || a.d)) }[F.sort];
  rs.sort(key);
  $("feat").innerHTML = !active() && feat.length ? `<section class="featured"><h2>📣 重大事件與精選專題</h2><div class="qa">${feat.sort((a, b) => b.d.localeCompare(a.d)).map(q => H.qaCard(q)).join("")}</div></section>` : "";
  const c = { wait: 0, ok: 0, done: 0 }; ALL.filter(match).forEach(q => c[H.stKey(q.s)]++);
  $("cnt").innerHTML = active() ? `符合條件 <b>${rs.length}</b> 則（⏳ ${c.wait}・✅ ${c.ok}・🏁 ${c.done}）` : `共 ${ALL.length} 則議題（⏳ 追蹤中 ${ALL.filter(q => H.stKey(q.s) == "wait").length}・✅ 已回覆 ${ALL.filter(q => H.stKey(q.s) == "ok").length}・🏁 已改善／結案 ${ALL.filter(q => H.stKey(q.s) == "done").length}）${feat.length ? "；重大事件與精選專題在上方" : ""}`;
  $("list").innerHTML = rs.length ? byWeek(rs) : '<div class="empty">🔍 沒有符合條件的議題，試試放寬條件</div>'; }
$("list").addEventListener("click", e => { const s = e.target.closest(".wk>summary"); if (s && !active()) wkOpen[s.parentNode.dataset.w] = !s.parentNode.open; });
$("flt").addEventListener("toggle", e => { if (e.target.classList.contains("more-f")) F.open = e.target.open; }, true);
const draw = () => { drawFilters(); drawList(); };
$("flt").addEventListener("click", e => { const b = e.target.closest(".pills button"); if (b) { const p = b.parentNode.dataset.p, v = b.dataset.v;
    if (p == "tag") F.tags.has(v) ? F.tags.delete(v) : F.tags.add(v); if (p == "st") F.st = F.st == v ? "" : v; if (p == "pre") F.pre = v; if (p == "sort") F.sort = v; return draw(); }
  if (e.target.id == "clr") { Object.assign(F, { q: "", st: "", from: "", to: "", pre: "all" }); F.tags.clear(); draw(); } });
let tm; $("flt").addEventListener("input", e => { if (e.target.id == "fq") { F.q = e.target.value; clearTimeout(tm); tm = setTimeout(() => { drawList(); const c = $("clr"); if (!!active() != !!c) { const pos = e.target.selectionStart; drawFilters(); $("fq").focus(); $("fq").setSelectionRange(pos, pos); } }, 250); } });
$("flt").addEventListener("change", e => { if (e.target.id == "ff") F.from = e.target.value; if (e.target.id == "ft") F.to = e.target.value; if (e.target.id == "ff" || e.target.id == "ft") drawList(); });
const openHash = () => { const h = location.hash.slice(1); if (!h.startsWith("i-")) return; let el = document.getElementById(h);
  if (!el && active() && ALL.some(q => "i-" + q.id == h)) { Object.assign(F, { q: "", st: "", from: "", to: "", pre: "all" }); F.tags.clear(); draw(); el = document.getElementById(h); }  // 連結指定的議題被條件擋住時，先清除條件
  if (el) { const w = el.closest(".wk"); if (w) w.open = true; el.open = true; el.scrollIntoView({ block: "start" }); } };
(async () => { const { cache, fresh } = H.load(); let shown = "";
  const apply = d => { const sig = JSON.stringify(d.q); if (sig == shown) return; shown = sig; ALL = H.build(d.l, d.q).flatMap(s => s.qa); draw(); openHash(); };
  if (cache) apply(cache);
  try { apply(await fresh); } catch (e) { if (!cache) $("list").innerHTML = '<div class="empty">資料暫時載入失敗，請稍後重新整理 🙏</div>'; } })();
addEventListener("hashchange", openHash);
})();
