(() => {
const C = window.CONFIG, { $, E, md, wd } = H, tok = new URLSearchParams(location.search).get("t") || "";
const MAXPH = 6;
let info = null, pics = [], drop = {};
const post = async p => { const r = await fetch(C.GAS_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(p) }); return r.json(); };
const ST = { "待審": '<span class="chip wait">⏳ 待幹部審核</span>', "已發布": '<span class="chip ok">✅ 已上線</span>', "退回": '<span class="chip in">↩ 請修改後再送出</span>', "僅記錄": '<span class="chip ok">✅ 已完成</span>' };
const SRC = s => s && s != "家代填報" ? `<span class="mini">（${E(s)}）</span>` : "";
async function load() {
  if (!tok) return $("app").innerHTML = '<div class="empty">請使用幹部提供的個人連結（或掃描 QR Code）開啟這個頁面。</div>';
  try { info = await (await fetch(`${C.GAS_URL}?action=repinfo&t=${encodeURIComponent(tok)}`)).json(); } catch (e) { return $("app").innerHTML = '<div class="empty">連線失敗，請稍後再試。</div>'; }
  if (info.status !== "success") return $("app").innerHTML = `<div class="empty">${E(info.message)}<br><span class="mini">若是剛換新的 QR Code，請改用最新的那一張。</span></div>`;
  draw();
}
function draw() {
  // 重畫前先記住打到一半的內容：送出試菜時，提報區寫到一半的字不會不見；反過來也一樣
  const keepV = {}; ["tx", "rti", "rt", "rd", "rc"].forEach(k => { if ($(k)) keepV[k] = $(k).value; });
  const keepK = $("d") ? $("d").value : "", keepTpl = $("tx") ? $("tx").dataset.tpl || "" : "";
  info.open.forEach(o => o.k = o.d); const subs = (info.subs || []).map((x, i) => ({ k: "s" + i, d: x.d, sub: { c: x.c, n: x.n }, cand: 1, text: "" }));
  const ed = [...info.open.filter(o => !o.locked), ...subs], done = info.open.filter(o => o.locked);
  $("app").innerHTML = `<p class="hello">${E(info.name)} 家長代表，您好 👋<br><span class="mu">今天是 ${md(info.today)}（${wd(info.today)}）</span></p>
${ed.length ? `<section class="f"><h2>填寫試菜紀錄</h2>
${ed.length > 1 || subs.length ? `<label>輪值日期</label><select id="d">${ed.filter(o => !o.cand).map(o => `<option value="${o.k}">${md(o.d)}（${wd(o.d)}）${o.sub ? `｜🤝代 ${E(o.sub.c)} ${E(o.sub.n)}` : ""}${o.s ? "｜" + o.s : ""}</option>`).join("")}${subs.length ? `<optgroup label="🤝 幫忙代班（原輪值的家代臨時不能來）">${subs.map(o => `<option value="${o.k}">${md(o.d)}（${wd(o.d)}）代 ${E(o.sub.c)} ${E(o.sub.n)}</option>`).join("")}</optgroup>` : ""}</select>
${subs.length ? `<p class="mini">臨時幫別人代班試菜，請在上面選「代 ○○」那一項，這樣原本輪值的家代就不會被算成缺填。</p>` : ""}` : `<input type="hidden" id="d" value="${ed[0].k}"><p class="duty">📅 輪值日：<b>${md(ed[0].d)}（${wd(ed[0].d)}）</b>${ed[0].sub ? `　🤝代 ${E(ed[0].sub.c)} ${E(ed[0].sub.n)}` : ""}${ed[0].s ? "　" + (ST[ed[0].s] || "") : ""}</p>`}
<div id="note"></div><div id="menu"></div>
<label>試菜心得</label><button type="button" class="g" id="tpl">✏️ 插入填寫範本</button><span class="mini" id="tplh"></span>
<textarea id="tx" placeholder="依序寫下每道菜的味道、口感、溫度…"></textarea>
<label>📷 現場餐點照片（最多 ${MAXPH} 張，只拍餐點、不要拍到人）</label><input type="file" id="ph" accept="image/*" multiple><div class="th" id="th"></div>
<button id="go">送出給幹部審核</button><div class="msg" id="m"></div>
<p class="mu">送出後由幹部審核才會公開；審核前可再次送出覆蓋。</p></section>`
   : `<div class="empty">🌱 目前沒有需要填寫的輪值日${info.upcoming.length ? `<br>下一次輪值：<b>${info.upcoming.map(d => md(d) + "（" + wd(d) + "）").join("、")}</b>` : ""}</div>`}
${done.length ? `<section class="f"><h2>已完成</h2><ul class="hi">${done.map(o => `<li>${md(o.d)}　${o.sub ? `🤝代 ${E(o.sub.n)}　` : ""}${ST[o.s] || E(o.s)}</li>`).join("")}</ul></section>` : ""}
${ed.length && info.upcoming.length ? `<p class="mini" style="text-align:center">下一次輪值：${info.upcoming.slice(0, 3).map(d => md(d) + "（" + wd(d) + "）").join("、")}</p>` : ""}
${reportHtml()}
${info.history.length ? `<section class="f"><h2>我的歷史紀錄 <small class="mu">（僅供查看）</small></h2>${info.history.map(h => `<details class="hd"><summary>${md(h.d)}（${wd(h.d)}）　${h.sub ? `🤝代 ${E(h.sub)}　` : ""}${ST[h.s] || E(h.s)}${SRC(h.src)}</summary>
${h.note ? `<p class="mini">幹部備註：${E(h.note)}</p>` : ""}<div class="ht">${E(h.text || "（無文字內容）").replace(/\n/g, "<br>")}</div>${h.ph.length ? H.gal(h.ph, "real") : ""}</details>`).join("")}</section>` : ""}`;
  bindReport();
  if (!drop.report) { ["rti", "rt", "rd", "rc"].forEach(k => { if ($(k) && keepV[k]) $(k).value = keepV[k]; }); if ((keepV.rt || keepV.rti || rpics.length) && $("rgo")) { document.querySelector("details.rp").open = true; if (rpics.length) $("rth").innerHTML = rpics.map(p => `<img src="${p.u}" alt="">`).join(""); } }
  else rpics = [];
  const back = !drop.lunch && (keepV.tx || pics.length) ? keepV.tx || "" : null; drop = {};
  if (!ed.length) return;
  const cur = () => ed.find(x => x.k == $("d").value), ta = $("tx");
  const useMenu = () => !!$("um") && $("um").checked && cur().plat && cur().plat.length;
  const tplHint = () => { $("tplh").textContent = useMenu() ? "（依當日平台菜單）" : "（一般範本）"; };
  const showMenu = o => {
    const has = o.plat && o.plat.length;
    $("menu").innerHTML = has ? `<div class="mbox"><b>📋 當日菜單</b><span class="src">資料來源：教育部校園食材登錄平台</span>${H.platMenu(o.plat)}${H.nutHtml(o.nut)}
${o.pics && o.pics.length ? `<details class="pv"><summary class="mini">看平台菜色照片（${o.pics.length} 張，僅供對照）</summary>${H.moeGal(o.pics, false)}</details>` : ""}
<div class="opts"><label><input type="checkbox" id="um" ${o.useMenu === false ? "" : "checked"}> 帶入平台菜單（前台顯示菜單、營養與食材資訊）</label>
${o.pics && o.pics.length ? `<label><input type="checkbox" id="up" ${o.usePics === false ? "" : "checked"}> 帶入平台菜色照片（會和你拍的照片分開標示）</label>` : ""}</div></div>`
      : `<p class="mini">${o.menuTried ? "（這天的菜單還沒登錄在教育部平台，可以用一般範本）" : "正在查詢教育部平台菜單…"}</p>`;
    tplHint(); if ($("um")) $("um").onchange = () => { tplHint(); if (H.isTpl(ta) && ta.value.trim()) H.putTpl(ta, H.dishTpl(useMenu() ? cur().plat : "")); }; };
  const sync = async () => { const o = cur(); ta.value = o.text || ""; ta.dataset.tpl = ""; showMenu(o);
    $("note").innerHTML = o.note ? `<p class="msg er">幹部備註：${E(o.note)}</p>` : (o.nph ? `<p class="mu">已上傳 ${o.nph} 張照片；要換照片請重新選擇，沒選就保留原照片。</p>` : "");
    if (!(o.plat && o.plat.length) && !o.menuTried) { const r = await H.moeFetch(o.d, true); o.menuTried = true;
      if (r.dishes.length) { o.plat = r.dishes.map(d => ({ n: d.n, t: d.t })); o.pics = r.dishes.filter(d => d.u).map(d => ({ n: d.n, t: d.t, u: d.u })); o.nut = r.nut; o.ing = r.ing; o.local = { dishes: r.dishes.map(d => ({ n: d.n, t: d.t, u: d.u })), nut: r.nut, ing: r.ing }; }
      if (cur() == o) showMenu(o); } };
  if ($("d").tagName == "SELECT") $("d").onchange = sync;
  const backOk = back != null && ed.some(o => o.k == keepK); if (backOk && $("d").tagName == "SELECT") $("d").value = keepK; sync();
  if (backOk) { ta.value = back; ta.dataset.tpl = keepTpl; $("th").innerHTML = pics.map(p => `<img src="${p.u}" alt="">`).join(""); } else pics = [];
  $("tpl").onclick = () => H.putTpl(ta, H.dishTpl(useMenu() ? cur().plat : ""));
  // 選照片後要一點時間縮圖；處理完才送出，不然只會送出一部分
  let phBusy = null;
  $("ph").onchange = e => { pics = []; const fs = [...e.target.files]; $("th").innerHTML = '<span class="mini">照片處理中…</span>'; $("m").textContent = "";
    phBusy = (async () => { let bad = 0; for (const f of fs.slice(0, MAXPH)) { const p = await H.shrink(f); if (p) pics.push(p); else bad++; }
      $("m").className = bad ? "msg er" : "msg"; $("m").textContent = [fs.length > MAXPH ? `最多 ${MAXPH} 張，只會上傳前 ${MAXPH} 張` : "", H.badPics(bad)].filter(Boolean).join("；");
      $("th").innerHTML = pics.map(p => `<img src="${p.u}" alt="">`).join(""); phBusy = null; })(); };
  $("go").onclick = async () => {
    const m = $("m"), b = $("go"); if (phBusy) { m.className = "msg"; m.textContent = "照片處理中，請稍等…"; await phBusy; } if (H.isTpl(ta) && ta.value.trim() && !pics.length) { m.className = "msg er"; m.textContent = "範本還沒填寫內容喔"; return; }
    if (!ta.value.trim() && !pics.length) { m.className = "msg er"; m.textContent = "請填寫試菜心得或選照片"; return; }
    b.disabled = true; m.className = "msg"; m.textContent = "送出中…（有照片會比較久）";
    try { const o = cur(), r = await post({ type: "submit", t: tok, date: o.d, sub: o.sub ? o.sub.c : "", text: ta.value.trim(), photos: pics.map(p => p.b64), useMenu: $("um") ? $("um").checked : true, usePics: $("up") ? $("up").checked : true, menu: o.local });
      if (r.status !== "success") throw new Error(r.message); pics = []; drop = { lunch: 1 }; await load();
      $("app").insertAdjacentHTML("afterbegin", r.photoFailed ? `<div class="msg er">✅ 文字已送出，但有 ${r.photoFailed} 張照片沒有存進去，請重新選照片再送一次，或告訴幹部。</div>` : '<div class="msg ok">✅ 已送出，等待幹部審核。謝謝您！</div>'); scrollTo(0, 0);
    } catch (e) { m.className = "msg er"; m.textContent = "⚠️ " + (e.message === "Failed to fetch" ? "無法確認是否成功，請稍後重新整理確認，避免重複送出" : e.message); b.disabled = false; }
  };
}
// ---- 提報議題／反映事項（任何一天都可以提報，送出後由幹部查證、彙整轉達）----
const PROG = { "待查證": "🔎 幹部查證中", "已轉達": "📨 已轉達校方／廠商", "已回覆": "💬 已取得回覆", "持續追蹤": "⏳ 持續追蹤", "結案": "🏁 已結案" };
let rpics = [], justSent = false;
const reportHtml = () => `<details class="f rp"><summary><h2 style="display:inline-flex;margin:4px 0">📣 提報議題／反映事項</h2></summary>
<p class="mini">午餐有食安、份量、溫度、過敏或流程上的問題，可以在這裡提報（不限輪值日）。<b>非緊急事項</b>由幹部查證、彙整後統一轉達學校／營養師，並在「議題追蹤」頁更新進度，<b>不會即時回覆</b>。若有孩子身體不適等<b>緊急狀況</b>，請直接聯繫導師或學校健康中心。</p>
<label>事件發生日期</label><input type="date" id="rd" value="${info.today}" max="${info.today}">
<label>議題分類</label><select id="rc">${H.CATS.map(c => `<option>${c}</option>`).join("")}</select>
<label>標題 <span class="mini">（選填，一句話說明；沒填會用描述的第一句）</span></label><input id="rti" maxlength="30" placeholder="例如：魚排中心未熟">
<label>具體情況描述</label><textarea id="rt" placeholder="例如：今天的魚排中心還是粉紅色、沒有熟透，同桌好幾位小朋友都有發現。（請描述事實，不要寫孩子或其他人的姓名）"></textarea>
<label>📷 現場照片（選填，最多 4 張；只拍餐點，避免拍到人臉與名牌）</label><input type="file" id="rp" accept="image/*" multiple><div class="th" id="rth"></div>
<button id="rgo">送出提報</button><div class="msg" id="rm"></div>
<p class="mini">送出後只有幹部看得到。幹部確認後，可能把描述與照片整理到前台「議題追蹤」頁公開（不會出現您的姓名與班級），所以照片請只拍餐點。</p></details>
${info.myIssues && info.myIssues.length ? `<section class="f"><h2>我提報的議題 <small class="mu">（點開看內容與進度）</small></h2>${info.myIssues.map((x, i) => `<details class="hd"${i == 0 && justSent ? " open" : ""}><summary>${md(x.d)}　<b>${E(x.title || "（未填標題）")}</b><br><span class="mini">${PROG[x.prog] || E(x.prog)}${x.merged ? "・已和其他提報合併處理" : ""}${x.pub ? "・🌐 已公開" : ""}</span></summary>
<p class="mini">${x.at ? `送出時間：${E(x.at)}・` : ""}事件日期：${md(x.d)}${x.cat ? `・分類：${E(x.cat)}` : ""}</p>
<div class="ht">${E(x.text || "").replace(/\n/g, "<br>")}</div>${x.ph && x.ph.length ? H.gal(x.ph, "real") : ""}
<p class="mini">${{ "待查證": "幹部正在查證，確認後會轉達學校／營養師。", "已轉達": "已轉達學校／營養師，等待回覆。", "已回覆": "已取得學校／營養師回覆。", "持續追蹤": "幹部持續追蹤中。", "結案": x.pub ? "已結案。" : "幹部已處理完畢，這則已結案（未公開）。" }[x.prog] || ""}${x.merged ? `　和其他家長的反映合併為「${E(x.mergedTitle)}」一起處理。` : ""}</p>
${x.note ? `<p class="msg ok" style="font-size:.9rem">📝 幹部說明：${E(x.note)}</p>` : ""}${x.reply ? `<p class="mini">💬 最新回覆：${E(x.reply)}</p>` : ""}${x.pub && x.id ? `<p class="mini"><a href="issues.html#i-${encodeURIComponent(x.id)}">👉 到議題追蹤頁查看公開內容${x.pubTitle && x.pubTitle != x.title ? `（${E(x.pubTitle)}）` : ""}</a></p>` : ""}</details>`).join("")}</section>` : ""}`;
function bindReport() { if (!$("rgo")) return;
  let rBusy = null;
  $("rp").onchange = e => { rpics = []; const fs = [...e.target.files].slice(0, 4); $("rth").innerHTML = '<span class="mini">照片處理中…</span>';
    rBusy = (async () => { let bad = 0; for (const f of fs) { const p = await H.shrink(f); if (p) rpics.push(p); else bad++; } rBusy = null; if (!$("rth")) return; $("rth").innerHTML = rpics.map(p => `<img src="${p.u}" alt="">`).join(""); if (bad) { $("rm").className = "msg er"; $("rm").textContent = H.badPics(bad); } })(); if (e.target.files.length > 4) $("rm").textContent = "最多 4 張，只會上傳前 4 張"; };
  $("rgo").onclick = async () => { const m = $("rm"), b = $("rgo"), t = $("rt").value.trim(); if (rBusy) { m.className = "msg"; m.textContent = "照片處理中，請稍等…"; await rBusy; } if (t.length < 5) { m.className = "msg er"; m.textContent = "請描述具體情況"; return; }
    b.disabled = true; m.className = "msg"; m.textContent = "送出中…";
    try { const r = await post({ type: "report", t: tok, date: $("rd").value, cat: $("rc").value, title: $("rti").value.trim(), text: t, photos: rpics.map(p => p.b64) }); if (r.status !== "success") throw new Error(r.message);
      rpics = []; justSent = true; drop = { report: 1 }; await load(); justSent = false; $("app").insertAdjacentHTML("afterbegin", r.photoFailed ? `<div class="msg er">✅ 已收到您的提報，但有 ${r.photoFailed} 張照片沒有存進去，請告訴幹部或稍後再補。可在下方「我提報的議題」查看送出的內容。</div>` : '<div class="msg ok">✅ 已收到您的提報，幹部查證後會統一轉達並更新進度，謝謝您！可在下方「我提報的議題」查看送出的內容。</div>'); scrollTo(0, 0);
    } catch (e) { m.className = "msg er"; m.textContent = "⚠️ " + (e.message === "Failed to fetch" ? "無法確認是否成功，請稍後重新整理確認，避免重複送出" : e.message); b.disabled = false; } }; }
load();
})();
