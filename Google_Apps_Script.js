// ===== 東門國小營養午餐試菜系統 v3（Apps Script）=====
// 貼到「試算表 → 擴充功能 → Apps Script」取代原本程式碼並儲存。
// 部署：部署 → 管理部署作業 → 鉛筆圖示 → 版本選「新版本」→ 部署（網址不變）。KEY 沿用原本的指令碼屬性。
// 試算表「不要」發布到網路，也不要分享給別人；所有資料只由這支程式讀寫。

const VERSION = '3.10.1';
const TZ = 'Asia/Taipei';
const PHOTO_FOLDER = '東門試菜照片';
const WINDOW_DAYS = 2;   // 家代可在輪值日當天起、往後 2 天內補填
const S_REC = '紀錄', S_ISS = '議題', S_SCH = '班表', S_ROS = '家代名冊', S_MENU = '菜單';
const REC_COLS = ['ID', '日期', '姓名', '班級', '年級', '填報時間', '試菜內容', '照片連結', '狀態', '審核備註', '審核時間', '來源', '菜單圖片', '使用平台照片', '使用平台菜單', '代班', '取代ID'];
const ISS_COLS = ['ID', '日期', '標題', '摘要', '回覆', '狀態', '照片連結', '公開', '建立時間', '更新時間', '分類', '進度', '時間軸', '問答', '佐證', '置頂', '重大', '合併至', '來源', '提報人', '班級', '原始提報', '處理說明'];
// 議題：內部「進度」五段 → 前台只看到三種狀態燈號
const PROG = ['待查證', '已轉達', '已回覆', '持續追蹤', '結案'];
const CATS = ['食安與衛生', '菜色與份量', '溫度與供餐時間', '特殊飲食／過敏', '制度與流程', '其他'];
const TL_KINDS = ['通報', '查核', '說明', '改善', '進度', '提報'];
const REPORT_PER_DAY = 5;   // 每位家代每天最多提報幾則
const SCH_COLS = ['日期', '姓名', '班級'];
const ROS_COLS = ['姓名', '班級', '年級', 'Token', '啟用', '建立時間'];
const MENU_COLS = ['日期', '菜色', '來源', '更新時間', '平台照片', '顯示照片', '平台菜色', '顯示菜單', '營養', '食材'];

// ---------- 基礎工具 ----------
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function nowDate_() { return new Date(); }
function now_() { return Utilities.formatDate(nowDate_(), TZ, 'yyyy-MM-dd HH:mm:ss'); }
function today_() { return Utilities.formatDate(nowDate_(), TZ, 'yyyy-MM-dd'); }
function id_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 10); }
function token_() { return Utilities.getUuid().replace(/-/g, ''); }
function gradeOf_(c) { const m = String(c || '').match(/[1-6]/); return m ? m[0] : ''; }
function err_(m) { return { status: 'error', message: m }; }
function addDays_(d, n) { return Utilities.formatDate(new Date(new Date(d + 'T12:00:00Z').getTime() + n * 864e5), 'UTC', 'yyyy-MM-dd'); }
function ds_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  const m = String(v).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : String(v).trim();
}
function cell_(v) { return v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : (v == null ? '' : String(v)); }
function lock_(fn) { const l = LockService.getScriptLock(); l.waitLock(25000); try { return fn(); } finally { l.releaseLock(); } }

// 取得分頁（不存在就建立、缺少的欄位自動補上；以欄位名稱對應，順序不影響）
function tbl_(name, cols) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name, ss.getNumSheets());
  const c = sh.getLastColumn();
  const hs = c ? sh.getRange(1, 1, 1, c).getValues()[0].map(function (x) { return String(x).trim(); }) : [];
  cols.forEach(function (k) { if (hs.indexOf(k) < 0) { sh.getRange(1, hs.length + 1).setValue(k); hs.push(k); } });
  return { sh: sh, hs: hs };
}
function rows_(t) {
  const n = t.sh.getLastRow(); if (n < 2) return [];
  return t.sh.getRange(2, 1, n - 1, t.hs.length).getValues().map(function (r, i) {
    const o = { _r: i + 2 }; t.hs.forEach(function (h, j) { o[h] = cell_(r[j]); }); return o;
  });
}
function add_(t, obj) {
  const row = t.hs.map(function (h) { return obj[h] == null ? '' : obj[h]; });
  const r = t.sh.getLastRow() + 1;
  t.sh.getRange(r, 1, 1, row.length).setNumberFormat('@').setValues([row]);
  return r;
}
function set_(t, r, obj) {
  const rg = t.sh.getRange(r, 1, 1, t.hs.length), row = rg.getValues()[0].map(cell_);
  t.hs.forEach(function (h, j) { if (obj[h] !== undefined) row[j] = obj[h]; });
  rg.setNumberFormat('@').setValues([row]);
}
function clearRows_(t) { const n = t.sh.getLastRow(); if (n > 1) t.sh.getRange(2, 1, n - 1, t.hs.length).clearContent(); }

// 照片存雲端硬碟（知道連結者可看；連結只出現在私有試算表與管理後台，退回／刪除時會丟進垃圾桶）
// 存不進去的照片不會讓整筆失敗：記在 photoErr_，回應時告訴網頁（見 doPost）
let photoErr_ = [];
function savePhotos_(photos, date) {
  if (!photos || !photos.length) return '';
  let folder;
  try { const it = DriveApp.getFoldersByName(PHOTO_FOLDER); folder = it.hasNext() ? it.next() : DriveApp.createFolder(PHOTO_FOLDER); }
  catch (e) { photoErr_.push('雲端硬碟資料夾：' + (e.message || e)); return ''; }
  return photos.map(function (b64, i) {
    try {
      if (!b64 || typeof b64 !== 'string') throw new Error('照片是空的');
      const blob = Utilities.newBlob(Utilities.base64Decode(b64), 'image/jpeg', date + '-' + Date.now() + '-' + (i + 1) + '.jpg');
      const f = folder.createFile(blob);
      try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); }
      catch (e) { photoErr_.push('第 ' + (i + 1) + ' 張已存，但無法設成「知道連結者可檢視」，網站上會看不到：' + (e.message || e)); }
      return 'https://drive.google.com/thumbnail?id=' + f.getId() + '&sz=w800';
    } catch (e) { photoErr_.push('第 ' + (i + 1) + ' 張：' + (e.message || e)); return ''; }
  }).filter(Boolean).join(',');
}
function photoRes_(o) { if (photoErr_.length && o && o.status === 'success') { o.photoFailed = photoErr_.length; o.photoError = photoErr_.slice(0, 3).join('；'); } photoErr_ = []; return o; }
function trashPhotos_(urls) {
  String(urls || '').split(',').forEach(function (u) {
    const m = u.match(/[?&]id=([\w-]+)/); if (!m) return;
    try { DriveApp.getFileById(m[1]).setTrashed(true); } catch (e) {}
  });
}
function checkKey_(k) {
  const key = PropertiesService.getScriptProperties().getProperty('KEY');
  if (!key) return '尚未在指令碼屬性設定 KEY';
  if (k !== key) return '通關密語不符';
  return '';
}

// ---------- 教育局菜單（教育部校園食材登錄平台・公開查詢）----------
// 實際格式（2026/11 確認）：
//   /offered/meal?KitchenId=all&MenuType=1&period=YYYY-MM-DD&SchoolId=353606 → data[]：BatchDataId、KitchenName、營養份量 Type*、Calorie
//   /dish?BatchDataId=… → data[]：DishName、DishType（主食/主菜/副菜/蔬菜/湯品…）、DishId、DishOrder（「調味料」沒有 DishType）
//   /ingredient?BatchDataId=…&DishId=… → data[]：IngredientName、IngredientSourceNameList（產地）、Certification
//   菜色照片：/dish/pic/{DishId}（PicturePath 是平台主機內部路徑，不能當網址用）
const MOE_HOST = 'https://fatraceschool.k12ea.gov.tw', SCHOOL_ID = '353606';
const NUT_KEYS = [['TypeGrains', 'g'], ['TypeMeatBeans', 'm'], ['TypeVegetable', 'v'], ['TypeOil', 'o'], ['TypeMilk', 'k'], ['TypeFruit', 'f'], ['Calorie', 'cal']];
function picUrl_(u) {   // 修正舊版存錯的照片網址（/mnt/hdb/…/28_{DishId}.）
  u = String(u || ''); const m = u.match(/\/mnt\/hdb\/.*_(\d+)\.\w*$/);
  return m ? MOE_HOST + '/dish/pic/' + m[1] : u;
}
function moeGet_(u, log) {
  const r = UrlFetchApp.fetch(u, { muteHttpExceptions: true, headers: { 'Accept': 'application/json, text/plain, */*', 'Referer': MOE_HOST + '/frontend/search.html?school=' + SCHOOL_ID } });
  log.push(r.getResponseCode() + ' ' + u.replace(MOE_HOST, ''));
  return JSON.parse(r.getContentText());
}
function fetchMoe_(date, withIng) {
  const log = [], out = { dishes: [], nut: null, ing: [], log: log, raw: '' };
  try {
    const meal = moeGet_(MOE_HOST + '/offered/meal?KitchenId=all&MenuType=1&period=' + date + '&SchoolId=' + SCHOOL_ID, log);
    const batches = (meal && meal.data) || [];
    if (!batches.length) { out.raw = JSON.stringify(meal).slice(0, 500); return out; }
    const b0 = batches[0], nut = {}; NUT_KEYS.forEach(function (k) { const v = parseFloat(b0[k[0]]); if (!isNaN(v)) nut[k[1]] = v; });
    out.nut = Object.keys(nut).length ? nut : null;
    batches.forEach(function (b) {
      const ds = (moeGet_(MOE_HOST + '/dish?BatchDataId=' + encodeURIComponent(b.BatchDataId), log).data || []);
      ds.filter(function (d) { return d.DishName && d.DishType && d.DishName !== '調味料'; })
        .sort(function (a, c) { return (a.DishOrder || 0) - (c.DishOrder || 0); })
        .forEach(function (d) {
          if (out.dishes.some(function (x) { return x.n === d.DishName; })) return;
          out.dishes.push({ n: String(d.DishName).trim(), t: d.DishType || '', u: d.DishId ? MOE_HOST + '/dish/pic/' + d.DishId : '', id: String(d.DishId || ''), b: String(b.BatchDataId) });
        });
    });
    if (withIng) out.dishes.forEach(function (d) {
      if (!d.id) return;
      try {
        const list = (moeGet_(MOE_HOST + '/ingredient?BatchDataId=' + d.b + '&DishId=' + d.id, log).data || []).map(function (x) {
          const cert = (x.Certification || []).map(function (c) { return c.SourceCertification; }).filter(Boolean).join('/');
          return [String(x.IngredientName || '').trim(), String(x.IngredientSourceNameList || '').trim(), cert];
        }).filter(function (x) { return x[0]; });
        if (list.length) out.ing.push({ n: d.n, i: list });
      } catch (e) { log.push('食材讀取失敗：' + d.n); }
    });
  } catch (e) { log.push('連線或格式錯誤：' + e); }
  return out;
}
function jsonOf_(v, dflt) { try { return v ? JSON.parse(v) : dflt; } catch (e) { return dflt; } }
function picsOf_(row) { return jsonOf_(row && row['平台照片'], []).map(function (p) { return { n: p.n, t: p.t || '', u: picUrl_(p.u) }; }); }
function menuInfo_(ex) {
  return { dishes: ex ? ex['菜色'] : '', source: ex ? ex['來源'] : '', plat: jsonOf_(ex && ex['平台菜色'], []), pics: picsOf_(ex),
    nut: jsonOf_(ex && ex['營養'], null), ing: jsonOf_(ex && ex['食材'], []),
    showMenu: (ex && ex['顯示菜單']) || '自動', showPics: (ex && ex['顯示照片']) || '自動' };
}
// 取得某日菜單：已存的直接用；沒有平台資料才向平台查（失敗 15 分鐘內不重試）。force＝重新查（手動菜色保留）
function menuFor_(date, doFetch, force, withIng) {
  const t = tbl_(S_MENU, MENU_COLS), ex = rows_(t).filter(function (r) { return ds_(r['日期']) === date; })[0], cur = menuInfo_(ex);
  if (cur.plat.length && !force) return cur;
  if (!doFetch) return cur;
  const cache = CacheService.getScriptCache();
  if (!force && cache.get('mf_' + date)) { cur.skipped = true; return cur; }
  const r = fetchMoe_(date, withIng !== false);
  if (!r.dishes.length) { cache.put('mf_' + date, '1', 900); cur.failed = true; cur.log = r.log; cur.raw = r.raw; return cur; }
  menuSet_({ date: date, platform: { dishes: r.dishes, nut: r.nut, ing: r.ing } });
  const now = menuInfo_(rows_(t).filter(function (x) { return ds_(x['日期']) === date; })[0]); now.log = r.log; now.kept = cur.source === '幹部'; return now;
}
function menuGet_(b) {
  const d = ds_(b.date || today_()), r = menuFor_(d, b.fetch !== false, !!b.force, b.ing !== false);
  r.status = 'success'; r.date = d; return r;
}
function authorizeAll() {   // 在編輯器執行一次，授權「連外網」「雲端硬碟」「快取」
  SpreadsheetApp.getActiveSpreadsheet().getName(); DriveApp.getRootFolder();
  UrlFetchApp.fetch(MOE_HOST + '/frontend/', { muteHttpExceptions: true }); CacheService.getScriptCache().put('x', '1', 5);
  Logger.log('授權完成');
}

// ---------- 公開資料（完全去識別化：只有年級，沒有姓名、班級、填報時間）----------
const showOf_ = function (setting, recs, col, has) {   // 自動＝依家代/補登的選擇；沒有人表示意見時，有資料就顯示
  if (setting === '是') return has; if (setting === '否') return false;
  if (recs.some(function (r) { return r[col] === '是'; })) return has;
  if (recs.length && recs.every(function (r) { return r[col] === '否'; })) return false;
  return has;
};
function publicData_() {
  const menu = {}, byDay = {};
  rows_(tbl_(S_MENU, MENU_COLS)).forEach(function (m) { menu[ds_(m['日期'])] = menuInfo_(m); });
  const pub = rows_(tbl_(S_REC, REC_COLS)).filter(function (r) { return r['狀態'] === '已發布'; });
  pub.forEach(function (r) { const d = ds_(r['日期']); (byDay[d] = byDay[d] || []).push(r); });
  const seen = {};
  const l = pub.map(function (r) {
    const d = ds_(r['日期']), first = !seen[d], m = menu[d]; seen[d] = 1;
    const o = { '日期': d, '班級': r['年級'], '午餐菜色': '', '菜單來源': '', '平台菜色': '', '平台照片': '', '營養': '', '食材': '', '家代意見反饋': r['試菜內容'], '照片連結': r['照片連結'], '營養師回應': '', '菜單圖片': r['菜單圖片'] };
    if (first && m) {
      const recs = byDay[d], hasPlat = m.plat.length > 0, sm = showOf_(m.showMenu, recs, '使用平台菜單', hasPlat), sp = showOf_(m.showPics, recs, '使用平台照片', m.pics.length > 0);
      if (sm) { o['平台菜色'] = JSON.stringify(m.plat); o['營養'] = m.nut ? JSON.stringify(m.nut) : ''; o['食材'] = m.ing.length ? JSON.stringify(m.ing) : ''; o['菜單來源'] = '教育局'; o['午餐菜色'] = m.plat.map(function (x) { return x.n; }).join('、'); }
      else if (m.dishes && m.source !== '教育局') { o['午餐菜色'] = m.dishes; o['菜單來源'] = m.source; }
      if (sp) o['平台照片'] = JSON.stringify(m.pics);
    }
    return o;
  });
  // 只輸出公開、沒有被合併的議題；不含提報人、班級、來源、內部進度
  const q = rows_(tbl_(S_ISS, ISS_COLS)).filter(function (r) { return r['公開'] !== '否' && !r['合併至'] && progOf_(r) !== '待查證'; }).map(function (r) {
    return { 'ID': r['ID'], '日期': ds_(r['日期']), '標題': r['標題'], '反映摘要': r['摘要'], '營養師回覆': r['回覆'], '狀態': pubSt_(progOf_(r)), '照片連結': r['照片連結'],
      '分類': r['分類'], '時間軸': r['時間軸'], '問答': r['問答'], '佐證': JSON.stringify(jsonOf_(r['佐證'], []).filter(function (x) { return !x.h; }).map(function (x) { return { u: x.u, c: x.c || '' }; })), '置頂': r['置頂'], '重大': r['重大'], '更新時間': String(r['更新時間'] || '').slice(0, 10) };
  });
  return { status: 'success', version: VERSION, l: l, q: q };
}

// ---------- 家代（個人連結 token）----------
function repByToken_(tok) {
  if (!tok || String(tok).length < 20) return null;
  const r = rows_(tbl_(S_ROS, ROS_COLS)).filter(function (x) { return x['Token'] === tok && x['啟用'] !== '否'; });
  return r.length ? r[0] : null;
}
function mask_(n) { n = String(n || ''); return n.length <= 1 ? n : n.length == 2 ? n[0] + '○' : n[0] + '○'.repeat(n.length - 2) + n.slice(-1); }
function repInfo_(tok) {
  const rep = repByToken_(tok); if (!rep) return err_('連結無效或已停用，請向幹部確認');
  const today = today_(), minD = addDays_(today, -WINDOW_DAYS);
  const sched = rows_(tbl_(S_SCH, SCH_COLS)).filter(function (r) { return r['姓名'] === rep['姓名']; }).map(function (r) { return ds_(r['日期']); }).sort();
  const mine = rows_(tbl_(S_REC, REC_COLS)).filter(function (r) { return r['姓名'] === rep['姓名'] && r['狀態'] !== '隱藏'; });
  const rec = function (d) { return mine.filter(function (r) { return ds_(r['日期']) === d; })[0]; };
  const allRec = rows_(tbl_(S_REC, REC_COLS)).filter(function (r) { return r['狀態'] !== '隱藏'; }), allSch = rows_(tbl_(S_SCH, SCH_COLS));
  const covered = function (n, d) { return allRec.some(function (r) { return ds_(r['日期']) === d && (r['姓名'] === n || r['代班'] === n); }); };
  // 可以幫忙代班的輪值（同樣只開放今天與前 WINDOW_DAYS 天、還沒有人填、不是自己的輪值日）；其他家代姓名遮一個字
  const subs = allSch.map(function (r) { return { d: ds_(r['日期']), n: r['姓名'], c: String(r['班級'] || '') }; }).filter(function (x) {
    return x.d <= today && x.d >= minD && x.n !== rep['姓名'] && sched.indexOf(x.d) < 0 && !covered(x.n, x.d) && !mine.some(function (r) { return ds_(r['日期']) === x.d; }); })
    .map(function (x) { return { d: x.d, c: x.c, n: mask_(x.n) }; }).sort(function (a, b) { return a.d < b.d ? 1 : a.d > b.d ? -1 : a.c < b.c ? -1 : 1; });
  const lockedRec = function (r) { return !!r && (r['狀態'] === '已發布' || r['狀態'] === '僅記錄' || (r['來源'] && r['來源'] !== '家代填報')); };
  let fetched = 0;
  return {
    status: 'success', name: rep['姓名'], cls: rep['班級'], today: today,
    subs: subs,
    open: sched.filter(function (d) { return d <= today && d >= minD; }).concat(mine.filter(function (r) { return r['代班'] && sched.indexOf(ds_(r['日期'])) < 0 && ds_(r['日期']) >= minD; }).map(function (r) { return ds_(r['日期']); })).map(function (d) {
      const r = rec(d); let m = { dishes: '' };
      const sub = r && r['代班'] ? { c: String((allSch.filter(function (x) { return x['姓名'] === r['代班'] && ds_(x['日期']) === d; })[0] || {})['班級'] || ''), n: mask_(r['代班']) } : null;
      try { m = menuFor_(d, fetched++ < 2, false, true); } catch (e) {}
      return { d: d, sub: sub, s: r ? r['狀態'] : '', locked: lockedRec(r), text: r ? r['試菜內容'] : '', note: r ? r['審核備註'] : '', nph: r && r['照片連結'] ? r['照片連結'].split(',').filter(Boolean).length : 0, menu: m.dishes || '', menuSrc: m.source || '', plat: m.plat || [], pics: m.pics || [], nut: m.nut || null, usePics: !r || r['使用平台照片'] !== '否', useMenu: !r || r['使用平台菜單'] !== '否' };
    }),
    upcoming: sched.filter(function (d) { return d > today; }).slice(0, 5),
    myIssues: rows_(tbl_(S_ISS, ISS_COLS)).filter(function (r) { return r['來源'] === '家代提報' && r['提報人'] === rep['姓名']; })
      .sort(function (a, b) { return String(a['建立時間']) < String(b['建立時間']) ? 1 : -1; }).slice(0, 20).map(function (r) {
        const m = r['合併至'] ? rows_(tbl_(S_ISS, ISS_COLS)).filter(function (x) { return x['ID'] === r['合併至']; })[0] : null, src = m || r;
        const o = jsonOf_(r['原始提報'], null) || { title: r['標題'], text: r['摘要'], cat: r['分類'] }, pub = src['公開'] !== '否' && progOf_(src) !== '待查證';
        return { id: pub ? src['ID'] : '', d: ds_(r['日期']), at: String(r['建立時間'] || '').slice(0, 16), title: o.title || r['標題'], text: o.text || '', cat: o.cat || r['分類'], ph: jsonOf_(r['佐證'], []).filter(function (x) { return x.f === '家代'; }).map(function (x) { return x.u; }),
          prog: progOf_(src), note: String(r['處理說明'] || (m && m['處理說明']) || ''), merged: !!m, mergedTitle: m ? m['標題'] : '', pub: pub, pubTitle: pub ? src['標題'] : '', reply: pub ? String(src['回覆'] || '') : '' };
      }),
    history: mine.sort(function (a, b) { return ds_(a['日期']) < ds_(b['日期']) ? 1 : -1; }).slice(0, 40).map(function (r) {
      return { d: ds_(r['日期']), s: r['狀態'], sub: r['代班'] ? mask_(r['代班']) : '', src: r['來源'] || '', note: r['審核備註'], text: r['試菜內容'], ph: String(r['照片連結'] || '').split(',').filter(Boolean) };
    })
  };
}
function submit_(b) {
  const rep = repByToken_(b.t); if (!rep) return err_('連結無效或已停用，請向幹部確認');
  const date = ds_(b.date), today = today_();
  const sch = rows_(tbl_(S_SCH, SCH_COLS)).filter(function (r) { return ds_(r['日期']) === date; });
  const mySched = sch.some(function (r) { return r['姓名'] === rep['姓名']; });
  let subFor = '';
  if (b.sub) {   // 代班：幫當天排班的某位家代填（用班級對應）
    const o = sch.filter(function (r) { return String(r['班級']) === String(b.sub) && r['姓名'] !== rep['姓名']; })[0];
    if (!o) return err_('找不到這一天 ' + b.sub + ' 的輪值，請重新整理'); subFor = o['姓名'];
    const other = rows_(tbl_(S_REC, REC_COLS)).some(function (r) { return ds_(r['日期']) === date && r['狀態'] !== '隱藏' && r['姓名'] !== rep['姓名'] && (r['姓名'] === subFor || r['代班'] === subFor); });
    if (other) return err_('這個輪值已經有人填了');
    if (mySched) return err_('這天你自己也有輪值，請直接填自己的紀錄');
  } else if (!mySched) return err_('這一天不是你的輪值日');
  if (date > today || date < addDays_(today, -WINDOW_DAYS)) return err_('只能填寫今天（或輪值後 ' + WINDOW_DAYS + ' 天內補填）的紀錄');
  const text = String(b.text || '').trim().slice(0, 2000), photos = (b.photos || []).slice(0, 6);
  if (!text && !photos.length) return err_('請填寫試菜心得或附照片');
  const t = tbl_(S_REC, REC_COLS);
  const ex = rows_(t).filter(function (r) { return r['姓名'] === rep['姓名'] && ds_(r['日期']) === date && r['狀態'] !== '隱藏'; })[0];
  if (ex && (ex['狀態'] === '已發布' || ex['狀態'] === '僅記錄' || (ex['來源'] && ex['來源'] !== '家代填報'))) return err_('這筆已由幹部登錄或已上線，無法修改；如需更正請聯絡幹部');
  let ph = ex ? ex['照片連結'] : '';
  if (photos.length) { const nw = savePhotos_(photos, date); if (nw) { trashPhotos_(ph); ph = nw; } }
  const data = { '日期': date, '姓名': rep['姓名'], '班級': rep['班級'], '年級': rep['年級'], '填報時間': now_(), '試菜內容': text, '照片連結': ph, '狀態': '待審', '審核備註': '', '來源': '家代填報', '使用平台照片': b.usePics === false ? '否' : '是', '使用平台菜單': b.useMenu === false ? '否' : '是', '代班': subFor };
  // 家代裝置查到的平台菜單（伺服器沒有存到時才採用；照片網址限平台網域）
  try { if (b.menu && b.menu.dishes && b.menu.dishes.length && !menuFor_(date, false, false).plat.length) menuSet_({ date: date, platform: b.menu }); } catch (e) {}
  if (ex) set_(t, ex._r, data); else { data['ID'] = id_(); add_(t, data); }
  return { status: 'success', photos: photos.length };
}

// ---------- 幹部操作（需通關密語）----------
function state_() {
  return {
    status: 'success', version: VERSION, today: today_(),
    roster: rows_(tbl_(S_ROS, ROS_COLS)),
    schedule: rows_(tbl_(S_SCH, SCH_COLS)).map(function (r) { return { d: ds_(r['日期']), n: r['姓名'], c: r['班級'] }; }),
    records: rows_(tbl_(S_REC, REC_COLS)).map(function (r) { r['日期'] = ds_(r['日期']); return r; }),
    issues: rows_(tbl_(S_ISS, ISS_COLS)).map(function (r) { r['日期'] = ds_(r['日期']); return r; }),
    menu: rows_(tbl_(S_MENU, MENU_COLS)).map(function (r) { r['日期'] = ds_(r['日期']); return r; })
  };
}
function recById_(t, id) { return rows_(t).filter(function (r) { return r['ID'] === id; })[0]; }
function approve_(b) {
  const t = tbl_(S_REC, REC_COLS); let n = 0;
  rows_(t).forEach(function (r) {
    if (b.all ? r['狀態'] === '待審' : (b.ids || []).indexOf(r['ID']) >= 0) { set_(t, r._r, { '狀態': '已發布', '審核時間': now_(), '審核備註': '' }); if (r['取代ID']) llMergeRev_(t, r['ID']); n++; }
  });
  return { status: 'success', count: n };
}
function recStatus_(b) {
  if (['待審', '已發布', '退回', '隱藏', '僅記錄'].indexOf(b.status) < 0) return err_('狀態不正確');
  const t = tbl_(S_REC, REC_COLS), r = recById_(t, b.id); if (!r) return err_('找不到這筆紀錄');
  set_(t, r._r, { '狀態': b.status, '審核時間': now_(), '審核備註': b.note || '' });
  if (b.status === '已發布' && r['取代ID']) llMergeRev_(t, r['ID']);
  return { status: 'success' };
}
function recUpdate_(b) {
  const t = tbl_(S_REC, REC_COLS), r = recById_(t, b.id); if (!r) return err_('找不到這筆紀錄');
  const o = {};
  if (b.text != null) o['試菜內容'] = String(b.text).slice(0, 2000);
  if (b.date) o['日期'] = ds_(b.date);
  if (b.name != null) o['姓名'] = b.name;
  if (b.sub != null) o['代班'] = String(b.sub).trim();
  if (b.cls != null) { o['班級'] = b.cls; o['年級'] = gradeOf_(b.cls); }
  if (b.usePics != null) o['使用平台照片'] = b.usePics ? '是' : '否';
  if (b.useMenu != null) o['使用平台菜單'] = b.useMenu ? '是' : '否';
  let ph = r['照片連結'].split(',').filter(Boolean);
  (b.removePhotos || []).forEach(function (u) { trashPhotos_(u); ph = ph.filter(function (x) { return x !== u; }); });
  const add = savePhotos_(b.addPhotos, ds_(r['日期'])); if (add) ph = ph.concat(add.split(','));
  o['照片連結'] = ph.join(',');
  set_(t, r._r, o); return { status: 'success' };
}
function recDelete_(b) {
  const t = tbl_(S_REC, REC_COLS), r = recById_(t, b.id); if (!r) return err_('找不到這筆紀錄');
  trashPhotos_(r['照片連結']); t.sh.deleteRow(r._r); return { status: 'success' };
}
function recAdd_(b) {   // 補登：可一次多筆，預設直接上線；回傳每筆的 ID（略過的為 null），方便之後補照片
  const t = tbl_(S_REC, REC_COLS), have = rows_(t); let n = 0; const skipped = [], ids = [];
  (b.items || []).forEach(function (x) {
    const d = ds_(x.date), name = String(x.name || '').trim();
    if (name && have.some(function (r) { return r['姓名'] === name && ds_(r['日期']) === d && r['狀態'] !== '隱藏'; })) { skipped.push(d + ' ' + name); ids.push(null); return; }
    const st = x.status || '已發布', pub = st !== '待審', nid = id_(); ids.push(nid);
    add_(t, { 'ID': nid, '日期': d, '姓名': name, '班級': x.cls || '', '年級': gradeOf_(x.cls), '填報時間': now_(), '試菜內容': String(x.text || '').slice(0, 2000),
      '照片連結': savePhotos_(x.photos, d), '狀態': st, '審核時間': pub ? now_() : '', '來源': x.source || '幹部補登', '使用平台照片': x.usePics == null ? '' : (x.usePics ? '是' : '否'), '使用平台菜單': x.useMenu == null ? '' : (x.useMenu ? '是' : '否'), '代班': String(x.sub || '').trim() });
    have.push({ '姓名': name, '日期': d, '狀態': '已發布' });   // 同一批內的重複也要擋下
    n++;
  });
  return { status: 'success', count: n, skipped: skipped, ids: ids };
}
function recBulk_(b) {   // 多筆一起改狀態或刪除
  const t = tbl_(S_REC, REC_COLS), ids = b.ids || [], rs = rows_(t).filter(function (r) { return ids.indexOf(r['ID']) >= 0; });
  if (b.del) { rs.sort(function (a, c) { return c._r - a._r; }).forEach(function (r) { trashPhotos_(r['照片連結']); t.sh.deleteRow(r._r); }); return { status: 'success', count: rs.length }; }
  if (['待審', '已發布', '退回', '隱藏', '僅記錄'].indexOf(b.status) < 0) return err_('狀態不正確');
  rs.forEach(function (r) { set_(t, r._r, { '狀態': b.status, '審核時間': now_() }); if (b.status === '已發布' && r['取代ID']) llMergeRev_(t, r['ID']); });
  return { status: 'success', count: rs.length };
}
const okPic_ = function (u) { return String(u || '').indexOf(MOE_HOST + '/dish/pic/') === 0; };
const sw_ = function (v) { return v === true ? '是' : v === false ? '否' : (['自動', '是', '否'].indexOf(v) >= 0 ? v : null); };
function menuSet_(b) {
  const t = tbl_(S_MENU, MENU_COLS), d = ds_(b.date), ex = rows_(t).filter(function (r) { return ds_(r['日期']) === d; })[0];
  const o = { '日期': d, '更新時間': now_() };
  if (b.dishes != null) { o['菜色'] = String(b.dishes).slice(0, 300); o['來源'] = b.source || '幹部'; }
  const P = b.platform;
  if (P && P.dishes && P.dishes.length) {   // 平台資料（伺服器或使用者瀏覽器取得）：只接受平台網域的照片
    const ds = P.dishes.slice(0, 15).map(function (x) { return { n: String(x.n || '').slice(0, 40), t: String(x.t || '').slice(0, 10), u: okPic_(x.u) ? String(x.u) : '' }; }).filter(function (x) { return x.n; });
    o['平台菜色'] = JSON.stringify(ds.map(function (x) { return { n: x.n, t: x.t }; }));
    o['平台照片'] = JSON.stringify(ds.filter(function (x) { return x.u; }));
    if (P.nut) { const n = {}; ['g', 'm', 'v', 'o', 'k', 'f', 'cal'].forEach(function (k) { const v = parseFloat(P.nut[k]); if (!isNaN(v)) n[k] = v; }); o['營養'] = JSON.stringify(n); }
    if (P.ing) o['食材'] = JSON.stringify((P.ing || []).slice(0, 15).map(function (x) { return { n: String(x.n || '').slice(0, 40), i: (x.i || []).slice(0, 20).map(function (y) { return [String(y[0] || '').slice(0, 30), String(y[1] || '').slice(0, 30), String(y[2] || '').slice(0, 30)]; }) }; }));
    if (!ex || !ex['菜色'] || ex['來源'] === '教育局') { o['菜色'] = ds.map(function (x) { return x.n; }).join('、'); o['來源'] = '教育局'; }
  }
  if (b.pics != null) o['平台照片'] = JSON.stringify((b.pics || []).filter(function (x) { return x && okPic_(picUrl_(x.u)); }).map(function (x) { return { n: String(x.n || '').slice(0, 40), t: String(x.t || ''), u: picUrl_(x.u) }; }).slice(0, 15));
  const sp = sw_(b.showPics), sm = sw_(b.showMenu);
  if (sp) o['顯示照片'] = sp; if (sm) o['顯示菜單'] = sm;
  if (ex) set_(t, ex._r, o); else add_(t, o);
  return { status: 'success' };
}
// ---------- 議題 ----------
function progOf_(r) {   // 舊資料沒有「進度」：依舊的狀態推算
  if (r['進度'] && PROG.indexOf(r['進度']) >= 0) return r['進度'];
  return r['狀態'] === '追蹤中' ? '已轉達' : r['狀態'] === '已結案' ? '結案' : r['狀態'] ? '已回覆' : '待查證';
}
function pubSt_(p) { return p === '結案' ? '已結案' : p === '已回覆' ? '已回覆' : '追蹤中'; }
function cleanTl_(a) { return (a || []).slice(0, 60).map(function (x) { return { d: ds_(x.d || ''), k: TL_KINDS.indexOf(x.k) >= 0 ? x.k : '進度', t: String(x.t || '').slice(0, 3000) }; }).filter(function (x) { return x.t.trim(); })
  .sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; }); }
function cleanQa_(a) { return (a || []).slice(0, 40).map(function (x) { return { q: String(x.q || '').slice(0, 500), a: String(x.a || '').slice(0, 3000) }; }).filter(function (x) { return x.q.trim(); }); }
function cleanCats_(a) { return (Array.isArray(a) ? a : String(a || '').split(',')).map(function (x) { return String(x).trim(); }).filter(function (x) { return CATS.indexOf(x) >= 0; }).join(','); }
// 存議題：只更新有傳的欄位。photos（base64）＋caption → 佐證；removePhotos 會從照片連結與佐證都移除
function issueSave_(b) {
  const t = tbl_(S_ISS, ISS_COLS), ex = b.id ? recById_(t, b.id) : null; if (b.id && !ex) return err_('找不到這則議題');
  const d = ds_(b.date || (ex && ex['日期']) || today_()), o = { '更新時間': now_() };
  if (b.date != null) o['日期'] = d;
  if (b.title != null) o['標題'] = String(b.title).slice(0, 80);
  if (b.summary != null) o['摘要'] = String(b.summary).slice(0, 3000);
  if (b.reply != null) o['回覆'] = String(b.reply).slice(0, 3000);
  if (b.public != null) o['公開'] = b.public === false ? '否' : '是';
  if (b.tags != null) o['分類'] = cleanCats_(b.tags);
  if (b.tl != null) o['時間軸'] = JSON.stringify(cleanTl_(b.tl));
  if (b.qa != null) o['問答'] = JSON.stringify(cleanQa_(b.qa));
  if (b.pin != null) o['置頂'] = b.pin ? '是' : '';
  if (b.major != null) o['重大'] = b.major ? '是' : '';
  if (b.note != null) o['處理說明'] = String(b.note).slice(0, 500);   // 給提報家代看的說明（不公開）
  // 進度：新版傳 prog；舊版只傳 status（auto＝有回覆就是已回覆）
  let prog = PROG.indexOf(b.prog) >= 0 ? b.prog : null;
  if (!prog && b.status != null) prog = b.status === 'auto' || !b.status ? (b.reply ? '已回覆' : (ex ? progOf_(ex) : '已轉達')) : b.status === '追蹤中' ? '已轉達' : b.status === '已結案' ? '結案' : '已回覆';
  if (!prog && !ex) prog = '待查證';
  if (prog) { o['進度'] = prog; o['狀態'] = pubSt_(prog); }
  let ph = ex ? String(ex['照片連結'] || '').split(',').filter(Boolean) : [], ev = ex ? jsonOf_(ex['佐證'], []) : [];
  (b.removePhotos || []).forEach(function (u) { trashPhotos_(u); ph = ph.filter(function (x) { return x !== u; }); ev = ev.filter(function (x) { return x.u !== u; }); });
  if (b.captions) { ph.forEach(function (u) { ev.unshift({ u: u, c: '' }); }); ph = []; }   // 舊的「照片連結」併入佐證，才能加圖說、隱藏
  (b.captions || []).forEach(function (c) { ev.forEach(function (x) { if (x.u === c.u) { x.c = String(c.c || '').slice(0, 100); if (c.h) x.h = 1; else delete x.h; } }); });
  const add = savePhotos_(b.photos, d); if (add) add.split(',').forEach(function (u) { const e = { u: u, c: String(b.caption || '').slice(0, 100) }; if (b.photoFrom) e.f = b.photoFrom; ev.push(e); });
  o['照片連結'] = ph.join(','); o['佐證'] = JSON.stringify(ev);
  if (ex) set_(t, ex._r, o);
  else { o['ID'] = id_(); o['建立時間'] = now_(); o['日期'] = d; o['來源'] = b.source || '幹部'; if (o['公開'] == null) o['公開'] = '否'; add_(t, o); return { status: 'success', id: o['ID'] }; }
  return { status: 'success', id: ex['ID'] };
}
function issueBatch_(b) {   // LINE 對話分析後勾選的議題：一次新增／更新多則（不含照片）
  let added = 0, updated = 0;
  (b.items || []).forEach(function (x) {
    if (!x || (!x.id && !x.title)) return;
    const r = issueSave_({ id: x.id || undefined, date: x.date, title: x.title, summary: x.summary, reply: x.reply, status: x.status, prog: x.prog, public: x.public, tags: x.tags, tl: x.tl, source: x.id ? undefined : 'LINE匯入' });
    if (r.status === 'success') { if (x.id) updated++; else added++; }
  });
  return { status: 'success', added: added, updated: updated };
}
// 合併：把多則（例如同一事件的多筆提報／LINE 討論）歸到同一張主議題底下
function issueMerge_(b) {
  const t = tbl_(S_ISS, ISS_COLS), all = rows_(t), main = all.filter(function (r) { return r['ID'] === b.into; })[0]; if (!main) return err_('找不到主議題');
  const tl = jsonOf_(main['時間軸'], []), ev = jsonOf_(main['佐證'], []), ph = String(main['照片連結'] || '').split(',').filter(Boolean); let n = 0;
  (b.ids || []).forEach(function (id) {
    const c = all.filter(function (r) { return r['ID'] === id && id !== b.into; })[0]; if (!c) return;
    const txt = [c['標題'], c['摘要']].filter(Boolean).join('：');
    if (txt) tl.push({ d: ds_(c['日期']), k: '提報', t: txt });
    if (c['回覆']) tl.push({ d: ds_(c['日期']), k: '說明', t: c['回覆'] });
    jsonOf_(c['時間軸'], []).forEach(function (x) { tl.push(x); });
    String(c['照片連結'] || '').split(',').filter(Boolean).map(function (u) { return { u: u, c: '' }; }).concat(jsonOf_(c['佐證'], [])).forEach(function (e) { if (ph.indexOf(e.u) < 0 && !ev.some(function (x) { return x.u === e.u; })) ev.push(e); });
    set_(t, c._r, { '合併至': b.into, '公開': '否', '更新時間': now_() }); n++;
  });
  set_(t, main._r, { '時間軸': JSON.stringify(cleanTl_(tl)), '佐證': JSON.stringify(ev), '更新時間': now_() });
  return { status: 'success', count: n };
}
function issueUnmerge_(b) { const t = tbl_(S_ISS, ISS_COLS), r = recById_(t, b.id); if (!r) return err_('找不到這則議題'); set_(t, r._r, { '合併至': '', '更新時間': now_() }); return { status: 'success' }; }
function issueDelete_(b) {
  const t = tbl_(S_ISS, ISS_COLS), r = recById_(t, b.id); if (!r) return err_('找不到這則議題');
  trashPhotos_(r['照片連結']); trashPhotos_(jsonOf_(r['佐證'], []).map(function (x) { return x.u; }).join(','));
  t.sh.deleteRow(r._r); return { status: 'success' };
}
// 家代提報議題（用個人連結）：一律不公開、待查證，由幹部查證後再決定是否公開
function reportIssue_(b) {
  const rep = repByToken_(b.t); if (!rep) return err_('連結無效或已停用，請向幹部確認');
  const text = String(b.text || '').trim().slice(0, 1500); if (text.length < 5) return err_('請描述具體情況');
  const t = tbl_(S_ISS, ISS_COLS), today = today_();
  const n = rows_(t).filter(function (r) { return r['提報人'] === rep['姓名'] && String(r['建立時間']).slice(0, 10) === today; }).length;
  if (n >= REPORT_PER_DAY) return err_('今天已提報 ' + n + ' 則，請明天再提報，或直接聯絡幹部');
  const d = ds_(b.date || today); if (d > today) return err_('發生日期不能是未來');
  const title = String(b.title || '').trim() || text.split('\n')[0].slice(0, 24);
  const r = issueSave_({ date: d, title: title, summary: text, tags: cleanCats_([b.cat]), photos: (b.photos || []).slice(0, 4), caption: '', photoFrom: '家代', public: false, prog: '待查證', source: '家代提報' });
  set_(t, recById_(t, r.id)._r, { '提報人': rep['姓名'], '班級': rep['班級'], '原始提報': JSON.stringify({ title: String(b.title || '').trim(), text: text, cat: cleanCats_([b.cat]) }) });   // 家代送出的原文（幹部改標題摘要後，家代仍看得到自己送了什麼）
  return { status: 'success' };
}
function rsImport_(b) {   // 匯入家代名冊與班表（姓名只存在私有試算表）
  const rt = tbl_(S_ROS, ROS_COLS), cur = rows_(rt), byName = {}, clsOf = {}, merged = {};
  cur.forEach(function (r) { byName[r['姓名']] = r; clsOf[r['姓名']] = r['班級']; });
  (b.roster || []).forEach(function (x) {
    const n = String(x.name || '').trim(), c = String(x.cls || '').trim(); if (!n || !c) return;
    merged[n] = merged[n] || []; if (merged[n].indexOf(c) < 0) merged[n].push(c);
  });
  let added = 0, updated = 0;
  Object.keys(merged).forEach(function (n) {
    const cls = merged[n].join('/'); clsOf[n] = cls;
    if (byName[n]) { set_(rt, byName[n]._r, { '班級': cls, '年級': gradeOf_(merged[n][0]) }); updated++; }
    else { add_(rt, { '姓名': n, '班級': cls, '年級': gradeOf_(merged[n][0]), 'Token': token_(), '啟用': '是', '建立時間': now_() }); added++; }
  });
  // schMode：all＝整份取代（預設）；range＝只取代檔案涵蓋的日期區間；add＝只追加；none＝只更新名冊
  const mode = b.schMode || 'all';
  if (mode === 'none') return { status: 'success', added: added, updated: updated, schedule: rows_(tbl_(S_SCH, SCH_COLS)).length };
  const inc = (b.schedule || []).map(function (x) { return { d: ds_(x.date), n: String(x.name || '').trim() }; }).filter(function (x) { return x.n && clsOf[x.n]; });
  const ds = inc.map(function (x) { return x.d; }).sort(), lo = ds[0] || '', hi = ds[ds.length - 1] || '';
  const keep = mode === 'all' ? [] : schRead_().filter(function (x) { return mode === 'add' || x.d < lo || x.d > hi; });
  const n = schWrite_(keep.concat(inc), clsOf);
  return { status: 'success', added: added, updated: updated, schedule: n };
}
// ---------- 班表手動調整 ----------
function schRead_() { return rows_(tbl_(S_SCH, SCH_COLS)).map(function (r) { return { d: ds_(r['日期']), n: String(r['姓名']).trim() }; }).filter(function (x) { return x.n; }); }
function clsMap_() { const m = {}; rows_(tbl_(S_ROS, ROS_COLS)).forEach(function (r) { m[r['姓名']] = r['班級']; }); return m; }
function schWrite_(list, clsOf) {   // 整份重寫（依日期、原順序），同日同人只留一筆
  clsOf = clsOf || clsMap_();
  const st = tbl_(S_SCH, SCH_COLS), seen = {}, rows = [];
  list.map(function (x, i) { return { d: x.d, n: x.n, i: i }; }).sort(function (a, c) { return a.d < c.d ? -1 : a.d > c.d ? 1 : a.i - c.i; }).forEach(function (x) {
    const k = x.d + '|' + x.n; if (!/^\d{4}-\d\d-\d\d$/.test(x.d) || seen[k] || !clsOf[x.n]) return; seen[k] = 1;
    rows.push(st.hs.map(function (h) { return h === '日期' ? x.d : h === '姓名' ? x.n : h === '班級' ? clsOf[x.n] : ''; }));
  });
  clearRows_(st);
  if (rows.length) st.sh.getRange(2, 1, rows.length, st.hs.length).setNumberFormat('@').setValues(rows);
  return rows.length;
}
function schSave_(b) {   // days：[{date, names:[…]}]，把這些日期的輪值整天換成 names（空陣列＝清空那天）
  const days = {}; (b.days || []).forEach(function (x) { days[ds_(x.date)] = (x.names || []).map(function (n) { return String(n).trim(); }).filter(Boolean); });
  const list = schRead_().filter(function (x) { return !days.hasOwnProperty(x.d); });
  Object.keys(days).forEach(function (d) { days[d].forEach(function (n) { list.push({ d: d, n: n }); }); });
  return { status: 'success', schedule: schWrite_(list), days: Object.keys(days).length };
}
// ---------- 家代名冊手動維護 ----------
function repAdd_(b) {
  const n = String(b.name || '').trim(), c = String(b.cls || '').trim(); if (!n || !c) return err_('請填姓名與班級');
  const t = tbl_(S_ROS, ROS_COLS); if (rows_(t).some(function (x) { return x['姓名'] === n; })) return err_('名冊已有「' + n + '」');
  add_(t, { '姓名': n, '班級': c, '年級': gradeOf_(c), 'Token': token_(), '啟用': '是', '建立時間': now_() }); return { status: 'success' };
}
function repDelete_(b) {   // 刪除家代：一併移除班表；試菜紀錄保留
  const t = tbl_(S_ROS, ROS_COLS), r = rows_(t).filter(function (x) { return x['姓名'] === b.name; })[0]; if (!r) return err_('找不到這位家代');
  t.sh.deleteRow(r._r); const n = schWrite_(schRead_().filter(function (x) { return x.n !== b.name; }));
  return { status: 'success', schedule: n };
}
function repSet_(b) {
  const t = tbl_(S_ROS, ROS_COLS), r = rows_(t).filter(function (x) { return x['姓名'] === b.name; })[0]; if (!r) return err_('找不到這位家代');
  const o = {}; if (b.newToken) o['Token'] = token_(); if (b.enabled != null) o['啟用'] = b.enabled ? '是' : '否';
  if (b.cls != null && String(b.cls).trim()) { o['班級'] = String(b.cls).trim(); o['年級'] = gradeOf_(o['班級']); }
  const nn = b.rename != null ? String(b.rename).trim() : '';
  if (nn && nn !== b.name) {
    if (rows_(t).some(function (x) { return x['姓名'] === nn; })) return err_('名冊已有「' + nn + '」');
    o['姓名'] = nn;
  }
  set_(t, r._r, o);
  if (o['姓名'] || o['班級']) {   // 改名／改班級：班表與試菜紀錄一起更新
    const name = o['姓名'] || b.name, cls = o['班級'] || r['班級'];
    schWrite_(schRead_().map(function (x) { return x.n === b.name ? { d: x.d, n: name } : x; }));
    const rt = tbl_(S_REC, REC_COLS);
    rows_(rt).forEach(function (x) { if (x['姓名'] === b.name) set_(rt, x._r, { '姓名': name, '班級': cls, '年級': gradeOf_(cls) }); });
  }
  return { status: 'success' };
}
function repResetAll_(b) {   // 整批重產所有家代的個人連結（舊連結與 QR Code 立即失效）
  const t = tbl_(S_ROS, ROS_COLS); let n = 0;
  rows_(t).forEach(function (r) { if (b.onlyEnabled && r['啟用'] === '否') return; set_(t, r._r, { 'Token': token_() }); n++; });
  return { status: 'success', count: n };
}
function migrateV2_(b) {   // 一次性：把 v2 的「試菜」「反映」分頁資料搬進 v3
  const ss = SpreadsheetApp.getActiveSpreadsheet(), rt = tbl_(S_REC, REC_COLS), it = tbl_(S_ISS, ISS_COLS);
  if ((rows_(rt).length || rows_(it).length) && !b.force) return err_('v3 已有資料；若確定要再匯入，請勾選「強制匯入」');
  const objs = function (sh) {
    if (!sh || sh.getLastRow() < 2) return [];
    const v = sh.getDataRange().getValues(), hs = v[0].map(function (x) { return String(x).trim(); });
    return v.slice(1).map(function (r) { const o = {}; hs.forEach(function (h, j) { o[h] = cell_(r[j]); }); return o; });
  };
  let a = 0, q = 0;
  objs(ss.getSheetByName('試菜')).forEach(function (o) {
    const d = ds_(o['日期']); if (!/^\d{4}-/.test(d) || o['公開'] === '否') return;
    const cls = String(o['班級'] || '').replace(/\D/g, '');
    add_(rt, { 'ID': id_(), '日期': d, '姓名': '', '班級': cls, '年級': gradeOf_(cls), '填報時間': '', '試菜內容': o['家代意見反饋'], '照片連結': o['照片連結'], '狀態': '已發布', '來源': 'v2匯入', '菜單圖片': o['菜單圖片'] || '' });
    if (o['午餐菜色']) menuSet_({ date: d, dishes: o['午餐菜色'], source: 'v2匯入' });
    a++;
  });
  objs(ss.getSheetByName('反映')).forEach(function (o) {
    const d = ds_(o['日期']); if (!/^\d{4}-/.test(d) || !o['標題']) return;
    add_(it, { 'ID': id_(), '日期': d, '標題': o['標題'], '摘要': o['反映摘要'], '回覆': o['營養師回覆'], '狀態': o['狀態'] || (o['營養師回覆'] ? '已回覆' : '追蹤中'), '照片連結': o['照片連結'] || '', '公開': o['公開'] === '否' ? '否' : '是', '建立時間': now_(), '更新時間': now_() });
    q++;
  });
  return { status: 'success', records: a, issues: q };
}
function status_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return { status: 'success', version: VERSION, driveFolder: DriveApp.getFoldersByName(PHOTO_FOLDER).hasNext(),
    sheets: ss.getSheets().map(function (sh) { const c = sh.getLastColumn(); return { name: sh.getName(), rows: sh.getLastRow(), headers: c ? sh.getRange(1, 1, 1, c).getValues()[0] : [] }; }) };
}
// ======================= LINE 小幫手（3.10 新增；沒設定金鑰前完全不動作）=======================
// 設定在後台「⚙️ QR 與設定 → LINE 小幫手」。群組角色：lunch＝試菜群、空白＝不處理（什麼都不留）。
var LINE_P = function () { return PropertiesService.getScriptProperties(); };
function lineGroups_() { try { return JSON.parse(LINE_P().getProperty('LINE_GROUPS') || '{}'); } catch (e) { return {}; } }
function lineGroupsSave_(g) { LINE_P().setProperty('LINE_GROUPS', JSON.stringify(g)); }
function lineStat_(o) {
  var s; try { s = JSON.parse(LINE_P().getProperty('LINE_STAT') || '{}'); } catch (e) { s = {}; }
  if (o) { Object.keys(o).forEach(function (k) { s[k] = o[k]; }); LINE_P().setProperty('LINE_STAT', JSON.stringify(s)); }
  return s;
}
function lineApi_(path, data) {
  var o = { headers: { Authorization: 'Bearer ' + LINE_P().getProperty('LINE_TOKEN') }, muteHttpExceptions: true };
  return UrlFetchApp.fetch((data ? 'https://api-data.line.me' : 'https://api.line.me') + path, o);
}
function lineGroupName_(gid) {
  var r = lineApi_('/v2/bot/group/' + gid + '/summary');
  return r.getResponseCode() === 200 ? JSON.parse(r.getContentText()).groupName : '';
}

// ---- 後台操作（都要通關密語，見 OPS）----
function lineInfo_() {
  var p = LINE_P(), g = lineGroups_();
  return { status: 'success', hasToken: !!p.getProperty('LINE_TOKEN'), key: p.getProperty('LINE_KEY') || '', stat: lineStat_(), auto: llAuto_(),
    groups: Object.keys(g).map(function (id) { return { id: id, name: g[id].name || '', role: g[id].role || '', left: !!g[id].left }; }) };
}
function lineSave_(b) {
  var tok = String(b.token || '').trim(); if (!tok) return err_('請貼上 Channel access token');
  // 先確認 LINE 認得這組，才換掉原本的
  var r = UrlFetchApp.fetch('https://api.line.me/v2/bot/info', { headers: { Authorization: 'Bearer ' + tok }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return err_('LINE 不接受這組 Channel access token（' + r.getResponseCode() + '），請確認是「長期」的那組、整串都有複製到');
  var p = LINE_P(); p.setProperty('LINE_TOKEN', tok);
  if (!p.getProperty('LINE_KEY')) p.setProperty('LINE_KEY', token_());
  var o = lineInfo_(); o.bot = JSON.parse(r.getContentText()).displayName || ''; return o;
}
function lineOff_() {   // 停用：金鑰與網址都清掉，LINE 送來的一律不收；已經整理好的紀錄不受影響
  var p = LINE_P(); p.setProperty('LINE_TOKEN', ''); p.setProperty('LINE_KEY', ''); return lineInfo_();
}
function lineGroupSet_(b) {
  var g = lineGroups_(); if (!g[b.id]) return err_('找不到這個群組');
  g[b.id].role = b.role === 'lunch' ? 'lunch' : ''; if (!g[b.id].name) g[b.id].name = lineGroupName_(b.id);
  lineGroupsSave_(g); return lineInfo_();
}
function lineAutoSet_(b) { LINE_P().setProperty('LINE_AUTO_LUNCH', b.on ? '1' : '0'); return lineInfo_(); }
// 檢查連線：讀 LINE 那邊設定的 Webhook 網址與開關，必要時幫忙填好，再請 LINE 送一次測試
function lineCheck_(b) {
  var hook = b.hook, fix = b.fix;
  if (!LINE_P().getProperty('LINE_TOKEN')) throw new Error('請先完成第 1 步（貼上金鑰）');
  hook = String(hook || ''); if (hook.indexOf('?key=' + LINE_P().getProperty('LINE_KEY')) < 0) throw new Error('Webhook 網址不對，請重新整理後台再試');
  if (fix) {
    var w = UrlFetchApp.fetch('https://api.line.me/v2/bot/channel/webhook/endpoint', { method: 'put', contentType: 'application/json', payload: JSON.stringify({ endpoint: hook }),
      headers: { Authorization: 'Bearer ' + LINE_P().getProperty('LINE_TOKEN') }, muteHttpExceptions: true });
    if (w.getResponseCode() !== 200) throw new Error('LINE 不讓我們填網址（' + w.getResponseCode() + '）：' + w.getContentText().slice(0, 120));
  }
  var g = lineApi_('/v2/bot/channel/webhook/endpoint'), info = g.getResponseCode() === 200 ? JSON.parse(g.getContentText()) : {};
  var cache = CacheService.getScriptCache(), before = cache.get('line_ping') || '';
  var t = UrlFetchApp.fetch('https://api.line.me/v2/bot/channel/webhook/test', { method: 'post', contentType: 'application/json', payload: JSON.stringify({ endpoint: hook }),
    headers: { Authorization: 'Bearer ' + LINE_P().getProperty('LINE_TOKEN') }, muteHttpExceptions: true });
  var test = t.getResponseCode() === 200 ? JSON.parse(t.getContentText()) : { success: false, reason: 'HTTP ' + t.getResponseCode() };
  var reached = false;
  for (var i = 0; i < 4 && !reached; i++) { if (i) Utilities.sleep(1000); reached = (cache.get('line_ping') || '') !== before; }
  return { status: 'success', endpoint: info.endpoint || '', active: !!info.active, same: info.endpoint === hook, test: test, reached: reached, line: lineInfo_() };
}

// 由 doPost 轉過來（網址上有 ?key= 的才是 LINE）
function lineWebhook_(e) {
  var p = LINE_P();
  // Apps Script 讀不到 LINE 的簽章標頭，所以用網址上的密鑰確認是 LINE 送來的
  if (!p.getProperty('LINE_KEY') || !e || !e.parameter || e.parameter.key !== p.getProperty('LINE_KEY')) return ContentService.createTextOutput('forbidden');
  // 記下「LINE 有連到這裡」（用快取，後台檢查時才讀得到最新的；指令碼屬性在同一次執行中可能讀到舊值）
  try { CacheService.getScriptCache().put('line_ping', String(Date.now()), 21600); } catch (x) {}
  var body; try { body = JSON.parse(e.postData.contents || '{}'); } catch (x) { return ContentService.createTextOutput('OK'); }
  var evs = body.events || [], g = lineGroups_(), changed = false, n = 0;
  try {
    evs.forEach(function (ev) {
      var src = ev.source || {}, gid = src.groupId; if (src.type !== 'group' || !gid) return;
      if (!g[gid]) { g[gid] = { name: lineGroupName_(gid),   // 小幫手早就在群組裡（沒有 join 事件）時，也看得到群組名稱
        role: '', at: new Date().toISOString() }; changed = true; }
      if (ev.type === 'join') { g[gid].name = lineGroupName_(gid) || g[gid].name; g[gid].left = false; g[gid].at = new Date(ev.timestamp).toISOString(); changed = true; return; }
      if (ev.type === 'leave') { g[gid].left = true; changed = true; return; }
      if (ev.type === 'unsend') { if (g[gid].role === 'lunch') lineLunchUnsend_(ev); return; }
      if (ev.type !== 'message') return;
      n++;
      if (g[gid].role === 'lunch') lineLunchEvent_(ev);
      // 沒設定角色的群組：什麼都不留
    });
    if (changed) lineGroupsSave_(g);
    if (evs.length) lineStat_({ last: new Date().toISOString(), events: (lineStat_().events || 0) + n });
    else lineStat_({ ping: new Date().toISOString() });   // LINE 的連線測試（沒有事件）
  } catch (err) { console.error(err); lineStat_({ lastErr: new Date().toISOString() + ' ' + (err.message || err) }); }
  try { fillLineMenus_(); } catch (err) { console.error(err); }   // 紀錄都存好了，最後才去查教育部菜單
  if (evs.length) lineDaily_();
  return ContentService.createTextOutput('OK');
}

// 每天第一次收到訊息時：清掉兩天前的暫存、補抓最近的教育部菜單（不用排程，就不必多要授權）
function lineDaily_() {
  var p = LINE_P(), d = today_(); if (p.getProperty('LINE_DAILY') === d) return;
  p.setProperty('LINE_DAILY', d);
  try { cleanupLineLunch_(); } catch (e) { console.error(e); }
  try { fillRecentMenus_(); } catch (e) { console.error(e); }
}
function lineName_(groupId, userId) {
  var cache = CacheService.getScriptCache(), k = 'n:' + userId;
  var hit = cache.get(k); if (hit) return hit;
  var res = UrlFetchApp.fetch('https://api.line.me/v2/bot/group/' + groupId + '/member/' + userId, {
    headers: { Authorization: 'Bearer ' + PropertiesService.getScriptProperties().getProperty('LINE_TOKEN') }, muteHttpExceptions: true,
  });
  var name = res.getResponseCode() === 200 ? JSON.parse(res.getContentText()).displayName : '';
  cache.put(k, name, 21600);
  return name;
}

// LINE 收到的回報：把那天的菜單補上。查詢平台要好幾秒，所以不鎖試算表，只有寫入時才鎖；查不到不影響已存好的紀錄
function fillMenu_(date) {
  if (menuFor_(date, false).plat.length) return true;
  const cache = CacheService.getScriptCache(); if (cache.get('mf_' + date)) return false;
  const r = fetchMoe_(date, true), md = date.slice(5).replace('-', '/');
  if (!r.dishes.length) { cache.put('mf_' + date, '1', 900); lineStat_({ lastMenu: now_() + ' ' + md + ' 平台查不到菜單，晚點會再試' }); return false; }
  lock_(function () { menuSet_({ date: date, platform: { dishes: r.dishes, nut: r.nut, ing: r.ing } }); });
  lineStat_({ lastMenu: now_() + ' ' + md + ' 菜單已帶入' }); return true;
}
let llDays = {};   // 這次收到的回報是哪幾天的
function fillLineMenus_() { const ds = Object.keys(llDays); llDays = {}; ds.forEach(function (d) { try { fillMenu_(d); } catch (e) { console.error(e); } }); }
// 每天第一次收到訊息時補一次：最近 14 天有試菜紀錄、還沒有平台菜單的日子（廠商較晚登錄，或當時平台連不上）
function fillRecentMenus_() {
  const from = addDays_(today_(), -14), have = {}, need = {};
  rows_(tbl_(S_MENU, MENU_COLS)).forEach(function (m) { if (menuInfo_(m).plat.length) have[ds_(m['日期'])] = 1; });
  rows_(tbl_(S_REC, REC_COLS)).forEach(function (r) { const d = ds_(r['日期']); if (d >= from && d <= today_() && !have[d] && ['待審', '已發布', '僅記錄'].indexOf(r['狀態']) >= 0) need[d] = 1; });
  Object.keys(need).sort().reverse().slice(0, 5).forEach(function (d) { try { fillMenu_(d); } catch (e) { console.error(e); } });
}
// ---- LINE-LUNCH-BEGIN ----
// ======================= LINE 小幫手：試菜群 =======================
// 試菜群裡的「試菜回報」整理成一筆試菜紀錄：對得到家代和日期就直接上線，不確定的才放「待審」（後台可改成一律待審）；同一人回報前後 30 分鐘內傳的照片自動附上。
// 不是試菜回報的文字（聊天、公告、問答）一收到就丟掉，不保存。
var LL_SHEET = 'LINE試菜暫存';
var LL_COLS = ['訊息ID', '時間', '使用者', '顯示名稱', '類型', '照片連結', '紀錄ID'];
var LL_WIN = 30 * 60000, LL_PRE = 60 * 60000;   // 回報後 30 分鐘、回報前 60 分鐘內的照片算同一筆

function llTbl_() { return tbl_(LL_SHEET, LL_COLS); }

// ---- 判斷是不是試菜回報（純文字規則，跟後台「貼 LINE 補登」同一套想法） ----
var LL_DISH = /^[\s*＊・•\-－➡️▶️►→✅☑️🔸🔹]*(?:\(right\)|right\))?\s*[^\s：:，。,]{1,16}?\s*(?:[（(][^）)]{0,20}[）)])?\s*[：:－\-—]/;
var LL_DATE = /(?:^|[^\d])\d{1,2}\s*[\/／.]\s*\d{1,2}(?![\d:：])/;
// 班級號碼：1～6 年級的 01～11 班（115、116 是民國年，不算）
var LL_CLS = /(?:^|[^\d])([1-6](?:0[1-9]|1[01]))(?!\d)/;
var LL_TIME = /\d{1,2}\s*[:：]\s*\d{2}(?!\d)/g;
function llLines_(t) { return String(t || '').split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean); }
function llIsTrial_(t) {
  t = String(t || '').trim(); if (t.length < 12) return false;
  var lines = llLines_(t), head = lines.slice(0, 5).join(' '), first = lines[0] || '';
  if (/@All|請各位|請大家|提醒各位/i.test(lines.slice(0, 3).join(' '))) return false;
  // 先拿掉「11:30」這種時間，才不會被當成「菜名：心得」
  var dish = lines.filter(function (x) { x = x.replace(LL_TIME, ''); return LL_DISH.test(x) || /^(白飯|糙米|主食|主菜|副菜|湯品|青菜|蔬菜|甜湯|水果|點心)/.test(x); }).length;
  if (!dish && /簽到|簽名|補簽|排班|輪值|提醒|入校/.test(head)) return false;   // 試菜的行政通知
  var kw = /試菜|試吃|試餐/.test(head), dated = LL_DATE.test(first), cls = LL_CLS.test(first), multi = lines.length >= 2;
  return (kw && dish >= 1) || (kw && dated && multi) || (kw && cls && lines.length >= 3) || dish >= 3 || (dated && multi && (dish >= 1 || lines.length >= 4));
}
// 回報裡寫的日期（例如「12/18」「115/11/20」「2026/11/12」），和傳訊息的日子差太多就不採用
function llDate_(t, evDay) {
  var head = String(t || '').split('\n').slice(0, 3).join(' ');
  var y = Number(evDay.slice(0, 4)), m, d, r;
  if ((r = head.match(/(?:(\d{3,4})\s*[\/／.年]\s*)?(\d{1,2})\s*[\/／.月]\s*(\d{1,2})/))) { m = Number(r[2]); d = Number(r[3]); }
  if (!m || m > 12 || !d || d > 31) return evDay;
  var cand = [y - 1, y, y + 1].map(function (yy) { return yy + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2); });
  var best = evDay, gap = 1e9;
  cand.forEach(function (c) { var g = Math.abs(new Date(c + 'T12:00:00Z') - new Date(evDay + 'T12:00:00Z')) / 864e5; if (g < gap) { gap = g; best = c; } });
  return gap <= 7 ? best : evDay;
}
// 寫的日期和傳訊息的日子不同時：看輪值班表決定；班表看不出來就先待審
function llPickDate_(d, evDay, name, dutyOf) {
  if (d === evDay) return { d: d, ok: true };
  var wd = new Date(d + 'T12:00:00Z').getUTCDay();
  if (d > evDay || wd === 0 || wd === 6) return { d: evDay, ok: true };   // 未來或週末不可能試菜：是打錯
  var a = !!name && dutyOf(d).indexOf(name) >= 0, b = !!name && dutyOf(evDay).indexOf(name) >= 0;
  if (a !== b) return { d: a ? d : evDay, ok: true };
  return { d: d, ok: false };
}
// 對到名冊：內文的全名 > 內文的名字（後兩字）> 內文的班級 > LINE 顯示名稱。
// sure=false 表示不確定（例如幫別班代貼、姓名和班級不符），要先待審；name 是建議人選。
function llWho_(t, disp, ros, duty) {
  var txt = llLines_(t).slice(0, 5).filter(function (x, i) { return i < 2 || /試菜|試吃|試餐|家代/.test(x); }).join(' ');
  var cls = (txt.match(LL_CLS) || [])[1] || '';
  var inCls = function (r) { return (String(r['班級']).match(/[1-6]\d\d/g) || []).indexOf(cls) >= 0; };
  var hit = function (s) {
    var full = ros.filter(function (r) { return r['姓名'] && s.indexOf(r['姓名']) >= 0; });
    return full.length ? full : ros.filter(function (r) { var n = r['姓名']; return n && n.length >= 3 && s.indexOf(n.slice(-2)) >= 0; });
  };
  var res = function (r, sure, why) { return { name: r ? r['姓名'] : '', cls: cls && (!r || !sure || !inCls(r)) ? cls : (r ? r['班級'] : ''), sure: !!r && sure, why: why || '' }; };
  var a = hit(txt); if (a.length > 1 && cls) { var n = a.filter(inCls); if (n.length) a = n; }
  if (a.length === 1) return res(a[0], !cls || inCls(a[0]), '內文的姓名和班級對不起來');
  if (a.length > 1) return res(null, false, '內文對到不只一位家代');
  var b = hit(String(disp || '')), me = b.length === 1 ? b[0] : null;
  if (!cls) return res(me, true, '名冊對不到人');
  if (me && inCls(me)) return res(me, true);
  var c = ros.filter(inCls), on = c.filter(function (r) { return (duty || []).indexOf(r['姓名']) >= 0; });
  var one = c.length === 1 ? c[0] : on.length === 1 ? on[0] : null;
  if (me) return res(one, false, '傳訊息的人不是 ' + cls + ' 的家代，可能是代貼');
  return res(one, true, c.length > 1 ? '這班有兩位家代' : '名冊對不到人');
}

// 公開前去識別：拿掉開頭的「日期／班級／姓名／試菜」標頭行，內文裡的家代姓名、班級號碼也拿掉（前台只顯示年級）
var LL_HEAD = /試菜|試吃|試餐|家代|回報|填寫人|補記錄|補登/;
var LL_DATE2 = /\d{1,2}\s*月\s*\d{1,2}/;
function llClean_(t, names) {
  var s = String(t || '').replace(/\r/g, '');
  (names || []).filter(function (n) { return n && n.length >= 2; }).sort(function (a, b) { return b.length - a.length; }).forEach(function (n) {
    s = s.split(n).join(''); if (n.length >= 3) s = s.split(n.slice(-2)).join('');
  });
  // 100、200 這種整百不是班級；後面接單位（分、克、大卡、元、人…）的是數量，都要留著
  s = s.replace(/^\s*\(right\)\s*/gm, '').replace(/(^|[^\d.\/／\-])[1-6](?:0[1-9]|1[0-2])(?:\s*[\/／]\s*[1-6](?:0[1-9]|1[0-2]))?(?!\d|[ \t]*(?:[.:：％%度元克卡]|大卡|公克|毫升|cc|ml|g(?![a-z])|kcal|分(?!享|量)|人(?!員)))/gi, '$1');
  var out = [], head = true;
  s.split('\n').forEach(function (ln) {
    var x = ln.trim();
    if (head) {
      if (!x) return;
      var dateOnly = /^[\d\s\/／.年月日（）()\-一二三四五六日~～:：、，,]+$/.test(x);
      var dish = /[：:]\s*\S{4,}/.test(x.replace(/時間\s*\d{1,2}\s*[:：]\s*\d{2}/, '').replace(/試菜人員\s*[:：].*/, ''));
      if (dateOnly || (LL_HEAD.test(x) && !dish && (x.length <= 16 || LL_DATE.test(x) || LL_DATE2.test(x)))) return;
      if (/家代.{0,4}試[菜吃餐][\s，,。]*(?:時間[\s\d:：，,。]*)?$/.test(x)) return;   // 「○○班家代小明試菜，時間11:40。」
      if (/^[（(]?[）)]?\s*供[菜餐]廠商/.test(x)) { out.push(ln); return; }   // 廠商這行保留，後面還可能有標頭
      head = false;
    }
    out.push(ln);
  });
  return out.join('\n').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
function llAuto_() { return PropertiesService.getScriptProperties().getProperty('LINE_AUTO_LUNCH') !== '0'; }

function lineLunchEvent_(ev) {
  var m = ev.message, uid = ev.source.userId || '', ts = ev.timestamp, day = Utilities.formatDate(new Date(ts), TZ, 'yyyy-MM-dd');
  if (m.type === 'image') {
    var url = llSavePhoto_(m.id, day); if (!url) return;
    lock_(function () {
      var t = llTbl_(), rows = rows_(t);
      // 回報之後才傳的照片：附到這個人 30 分鐘內的那筆回報
      var rec = rows.filter(function (r) { return r['使用者'] === uid && r['紀錄ID'] && ts - Number(r['時間']) <= LL_WIN && ts >= Number(r['時間']) && r['類型'] === 'text'; }).pop();
      var rid = rec ? llAttach_(rec['紀錄ID'], [url]) : '';
      add_(t, { '訊息ID': m.id, '時間': String(ts), '使用者': uid, '顯示名稱': '', '類型': 'image', '照片連結': url, '紀錄ID': rid });
    });
    return;
  }
  if (m.type !== 'text') return;
  if (!llIsTrial_(m.text)) { llSupplement_(m.text, uid, ts, m.id); return; }   // 不是試菜回報：只看是不是剛剛那則的補充，其他不保存
  var disp = lineName_(ev.source.groupId, uid);
  lock_(function () {
    var ros = rows_(tbl_(S_ROS, ROS_COLS)).filter(function (r) { return r['啟用'] !== '否'; });
    var sch = rows_(tbl_(S_SCH, SCH_COLS)), dutyOf = function (dd) { return sch.filter(function (x) { return ds_(x['日期']) === dd; }).map(function (x) { return x['姓名']; }); };
    var wd = llDate_(m.text, day), who = llWho_(m.text, disp, ros, dutyOf(day).concat(wd === day ? [] : dutyOf(wd)));
    var pd = llPickDate_(wd, day, who.name, dutyOf), d = pd.d;
    var rt = tbl_(S_REC, REC_COLS), recs = rows_(rt), t = llTbl_(), rows = rows_(t);
    var note = 'LINE 小幫手（顯示名稱：' + String(disp || '未知').slice(0, 30) + '）';
    // 同一人同一天又貼一次（多半是修正）：以後面那則為準
    var mineIds = rows.filter(function (r) { return r['使用者'] === uid && r['紀錄ID'] && r['類型'] === 'text'; }).map(function (r) { return r['紀錄ID']; });
    var same = recs.filter(function (r) { return mineIds.indexOf(r['ID']) >= 0 && ds_(r['日期']) === d && (r['狀態'] === '待審' || r['狀態'] === '已發布') && r['來源'] === 'LINE小幫手' &&
      (r['姓名'] && who.name ? r['姓名'] === who.name : (!r['班級'] || !who.cls || r['班級'] === who.cls)); });   // 幫不同家代代貼的不算修正
    var live = same.filter(function (r) { return r['狀態'] === '已發布'; }).pop(), wait = same.filter(function (r) { return r['狀態'] === '待審'; }).pop();
    var text = llClean_(m.text, ros.map(function (r) { return r['姓名']; })).slice(0, 2000), blank = !text;
    // 同一人這天已經用填寫連結或幹部補登送過：先待審，網站上才不會出現兩筆
    var dup = !!who.name && recs.some(function (r) { return r['姓名'] === who.name && ds_(r['日期']) === d && r['來源'] !== 'LINE小幫手' && ['待審', '已發布', '僅記錄'].indexOf(r['狀態']) >= 0; });
    var pub = llAuto_() && who.sure && pd.ok && !blank && !dup, rid;   // 人、日期都確定才直接上線
    var why = blank ? '只有標題，沒有內容' : !who.name || !who.sure ? who.why + '，請確認「家代」是誰' : !pd.ok ? '寫的日期（' + d + '）和傳訊息的日子（' + day + '）不同，請確認日期' : dup ? '這位家代這天已經有一筆紀錄，請擇一上線' : '';
    var pre = rows.filter(function (r) { return r['使用者'] === uid && r['類型'] === 'image' && !r['紀錄ID'] && Number(r['時間']) <= ts && ts - Number(r['時間']) <= LL_PRE; });
    var addPre = function (id) { if (!pre.length) return; id = llAttach_(id, pre.map(function (r) { return r['照片連結']; })) || id; pre.forEach(function (r) { set_(t, r._r, { '紀錄ID': id }); }); };
    if (blank && (live || wait)) { addPre((wait || live)['ID']); return; }   // 只重貼標題：原本的內容照舊，不能被清空
    var old = pub ? live || wait : wait, whoIs = { '姓名': who.name, '班級': who.cls, '年級': gradeOf_(who.cls) };
    if (old) {
      var o = { '試菜內容': text, '填報時間': now_(), '審核備註': note + '（已用後來的修正版取代）' + (old['取代ID'] && !pub ? '：' + LL_REV : '') + (why ? '：' + why : '') };
      if (old['狀態'] === '待審' && pub) { o['狀態'] = '已發布'; o['審核時間'] = now_(); }
      if (old['狀態'] === '待審' && who.name && (pub || !old['姓名'])) Object.assign(o, whoIs);
      set_(rt, old._r, o); rid = old['ID'];
      if (pub && live && wait && wait['取代ID'] === live['ID']) llCloseRev_(rt, wait, live);   // 等審核的修正版已經用不到了
      else if (pub && old === wait && old['取代ID']) { llMergeRev_(rt, rid); rid = (recById_(rt, rid)['狀態'] === '隱藏' ? old['取代ID'] : rid); }
    } else if (live) {   // 已上線的不直接蓋掉：另存一筆待審的修正版，核可後才取代
      rid = llRevise_(rt, live, Object.assign({ '試菜內容': text }, who.name ? whoIs : {}), note + '：' + LL_REV + (why ? '：' + why : ''));
    } else {
      rid = id_();
      add_(rt, Object.assign({ 'ID': rid, '日期': d, '填報時間': now_(), '試菜內容': text,
        '照片連結': '', '狀態': pub ? '已發布' : '待審', '審核時間': pub ? now_() : '', '來源': 'LINE小幫手',
        '審核備註': note + (pub ? '：已自動上線' : why ? '：' + why : '') }, whoIs));
    }
    // 回報之前先傳的照片（同一人、30 分鐘內、還沒附到別筆）
    addPre(rid); llDays[d] = 1;
    add_(t, { '訊息ID': m.id, '時間': String(ts), '使用者': uid, '顯示名稱': '', '類型': 'text', '照片連結': '', '紀錄ID': rid });
    lineStat_({ lastRec: now_() + ' ' + d + ' ' + (who.name || who.cls || '未對到名冊') + (pub ? '（已自動上線）' : '（待審' + (why ? '：' + why : '') + '）') });
  });
}
// 回報後 60 分鐘內，同一人傳「補充／更正…」開頭的訊息：接到那筆紀錄後面
function llSupplement_(text, uid, ts, mid) {
  var x = String(text || '').trim(), mm = x.match(/^(?:補充|更正|修正|補記|另外補充|再補充)\s*[:：]?\s*([\s\S]{4,})$/);
  if (!mm) return;
  lock_(function () {
    var rows = rows_(llTbl_()), rec = rows.filter(function (r) { return r['使用者'] === uid && r['紀錄ID'] && r['類型'] === 'text' && ts >= Number(r['時間']) && ts - Number(r['時間']) <= LL_PRE; }).pop();
    if (!rec) return;
    var rt = tbl_(S_REC, REC_COLS), r = recById_(rt, rec['紀錄ID']);
    if (!r || r['來源'] !== 'LINE小幫手' || r['狀態'] === '隱藏') return;
    var add = llClean_(mm[1], rows_(tbl_(S_ROS, ROS_COLS)).map(function (q) { return q['姓名']; }));
    var rid = r['ID'], base = r;
    if (r['狀態'] === '已發布' && !llAuto_()) { rid = llRevise_(rt, r, {}, 'LINE 小幫手：家代傳了補充，' + LL_REV); base = recById_(rt, rid); }   // 設成「一律待審」時，補充也要先審
    set_(rt, base._r, { '試菜內容': (String(base['試菜內容'] || '') + '\n\n補充：' + add).slice(0, 2000) });
    add_(llTbl_(), { '訊息ID': mid || '', '時間': String(ts), '使用者': uid, '顯示名稱': '', '類型': 'supp', '照片連結': '', '紀錄ID': rid });
  });
}
// 在 LINE 收回訊息：回報就從網站拿掉（改成「隱藏」）、照片就移除、補充就退回待審讓幹部看
function lineLunchUnsend_(ev) {
  var mid = String((ev.unsend || {}).messageId || ''); if (!mid) return;
  lock_(function () {
    var t = llTbl_(), rows = rows_(t), x = rows.filter(function (r) { return String(r['訊息ID']) === mid; }).pop(); if (!x) return;
    var rt = tbl_(S_REC, REC_COLS), r = x['紀錄ID'] ? recById_(rt, x['紀錄ID']) : null; if (r && r['來源'] !== 'LINE小幫手') r = null;
    if (x['類型'] === 'image') {
      if (r) set_(rt, r._r, { '照片連結': String(r['照片連結'] || '').split(',').filter(function (u) { return u && u !== x['照片連結']; }).join(',') });
      trashPhotos_(x['照片連結']); t.sh.deleteRow(x._r); return;
    }
    if (!r) return;
    if (x['類型'] === 'supp') { if (r['狀態'] === '待審' || r['狀態'] === '已發布') set_(rt, r._r, { '狀態': '待審', '審核備註': '家代收回了「補充」，請刪掉那段再核可' }); return; }   // 幹部已下架、退回的維持原狀
    var last = rows.filter(function (q) { return q['紀錄ID'] === x['紀錄ID'] && q['類型'] === 'text'; }).pop();
    if (last && last._r !== x._r) return;   // 收回的是舊版，後來已經有修正版
    // 由補充、照片產生的修正版（沒有自己的訊息）內容也是這一則，要一起拿掉
    var gone = [r['ID']];
    rows_(rt).forEach(function (q) { if (q['取代ID'] === r['ID'] && q['狀態'] === '待審' && !rows.some(function (y) { return y['紀錄ID'] === q['ID'] && y['類型'] === 'text'; })) gone.push(q['ID']); });
    gone.forEach(function (id) { set_(rt, recById_(rt, id)._r, { '狀態': '隱藏', '照片連結': '', '審核備註': '家代已在 LINE 收回這則回報' }); });
    // 照片先放開，家代重貼時會再附上（沒重貼的兩天後清掉）
    rows.forEach(function (q) { if (gone.indexOf(q['紀錄ID']) >= 0 && q['類型'] === 'image') set_(t, q._r, { '紀錄ID': '' }); });
    set_(t, x._r, { '紀錄ID': '' });
  });
}
// ---- 修正版：已上線的紀錄又有改動、但不能直接公開時，另存一筆待審（「取代ID」指向原本那筆），核可後併回去 ----
var LL_REV = '這是修正版，核可後會取代已上線的那筆';
function llRevise_(rt, live, change, note) {   // 已經有等審核的修正版就改那一筆；回傳修正版的 ID。照片只放新的，舊的留在原本那筆
  var w = rows_(rt).filter(function (q) { return q['取代ID'] === live['ID'] && q['狀態'] === '待審'; }).pop();
  var o = Object.assign({ '填報時間': now_(), '審核備註': note }, change);
  if (w) { set_(rt, w._r, o); return w['ID']; }
  var rid = id_();
  add_(rt, Object.assign({ 'ID': rid, '日期': ds_(live['日期']), '姓名': live['姓名'], '班級': live['班級'], '年級': live['年級'], '代班': live['代班'], '試菜內容': live['試菜內容'],
    '照片連結': '', '狀態': '待審', '來源': 'LINE小幫手', '取代ID': live['ID'] }, o));
  return rid;
}
function llMergeRev_(rt, revId) {   // 修正版核可了：內容併回原本那筆。原本那筆已下架或刪除時，修正版自己上線
  var w = recById_(rt, revId), live = w && recById_(rt, w['取代ID']); if (!w) return;
  if (!live || live['狀態'] !== '已發布') { set_(rt, w._r, { '取代ID': '' }); return; }
  var o = { '日期': ds_(w['日期']), '試菜內容': w['試菜內容'], '填報時間': w['填報時間'], '審核時間': now_(), '審核備註': '' };
  if (w['姓名']) { o['姓名'] = w['姓名']; o['班級'] = w['班級']; o['年級'] = w['年級']; o['代班'] = w['代班']; }
  set_(rt, live._r, o); llCloseRev_(rt, w, live);
}
function llCloseRev_(rt, w, live) {   // 修正版收尾：照片與 LINE 訊息改掛到原本那筆，修正版隱藏
  w = recById_(rt, w['ID']); live = recById_(rt, live['ID']);
  var have = String(live['照片連結'] || '').split(',').filter(Boolean);
  String(w['照片連結'] || '').split(',').filter(Boolean).forEach(function (u) { if (have.indexOf(u) < 0) have.push(u); });
  set_(rt, live._r, { '照片連結': have.join(',') });
  set_(rt, w._r, { '狀態': '隱藏', '照片連結': '', '審核備註': '修正版已併入原本的紀錄', '取代ID': '' });
  var t = llTbl_(); rows_(t).forEach(function (q) { if (q['紀錄ID'] === w['ID']) set_(t, q._r, { '紀錄ID': live['ID'] }); });
}
function llAttach_(rid, urls) {
  var rt = tbl_(S_REC, REC_COLS), r = recById_(rt, rid);
  if (!r || (r['狀態'] !== '待審' && !(r['狀態'] === '已發布' && r['來源'] === 'LINE小幫手'))) return '';
  if (r['狀態'] === '已發布' && !llAuto_()) { rid = llRevise_(rt, r, {}, 'LINE 小幫手：家代補傳了照片，' + LL_REV); r = recById_(rt, rid); }   // 設成「一律待審」時，照片也要先審
  var have = String(r['照片連結'] || '').split(',').filter(Boolean);
  urls.forEach(function (u) { if (have.indexOf(u) < 0) have.push(u); });
  set_(rt, r._r, { '照片連結': have.join(',') });
  return rid;
}
function llSavePhoto_(mid, day) {
  var res = lineApi_('/v2/bot/message/' + mid + '/content', true);
  if (res.getResponseCode() !== 200) { lineStat_({ lastErr: new Date().toISOString() + ' 照片下載失敗 ' + res.getResponseCode() }); return ''; }
  var it = DriveApp.getFoldersByName(PHOTO_FOLDER), folder = it.hasNext() ? it.next() : DriveApp.createFolder(PHOTO_FOLDER);
  var f = folder.createFile(res.getBlob().setName(day + '-line-' + mid + '.jpg'));
  try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
  return 'https://drive.google.com/thumbnail?id=' + f.getId() + '&sz=w800';
}
// 每天清理：兩天前的暫存列刪掉；沒附到任何紀錄的照片（例如聊天時傳的）丟進垃圾桶
function cleanupLineLunch_() {
  lock_(function () {
  var t = llTbl_(), rows = rows_(t), cut = Date.now() - 2 * 864e5;
  for (var i = rows.length - 1; i >= 0; i--) {
    var r = rows[i]; if (Number(r['時間']) >= cut) continue;
    if (r['類型'] === 'image' && !r['紀錄ID']) trashPhotos_(r['照片連結']);
    t.sh.deleteRow(r._r);
  }
  });
}
// ---- LINE-LUNCH-END ----

const OPS = { line_info: lineInfo_, line_save: lineSave_, line_off: lineOff_, line_group: lineGroupSet_, line_auto: lineAutoSet_, line_check: lineCheck_,
  state: state_, status: status_, menu_test: menuGet_, menu_get: menuGet_, approve: approve_, rec_status: recStatus_, rec_update: recUpdate_, rec_delete: recDelete_, rec_add: recAdd_,
  menu_set: menuSet_, issue_save: issueSave_, issue_delete: issueDelete_, rs_import: rsImport_, rep_set: repSet_, rep_reset_all: repResetAll_, migrate_v2: migrateV2_,
  rec_bulk: recBulk_, issue_batch: issueBatch_, issue_merge: issueMerge_, issue_unmerge: issueUnmerge_, sch_save: schSave_, rep_add: repAdd_, rep_delete: repDelete_ };
const READ_ONLY = { state: 1, status: 1, line_info: 1, line_check: 1 };   // 不必鎖試算表的操作

function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    if (p.action === 'public') return out_(publicData_());
    if (p.action === 'repinfo') return out_(repInfo_(p.t));
  } catch (x) { return out_(err_(String(x))); }
  return out_({ ok: true, version: VERSION });
}
function doPost(e) {
  if (e && e.parameter && e.parameter.key) return lineWebhook_(e);   // LINE 送來的訊息（網址帶 ?key=）
  try {
    const b = JSON.parse(e.postData.contents);
    photoErr_ = [];
    if (b.type === 'submit') return out_(photoRes_(lock_(function () { return submit_(b); })));
    if (b.type === 'report') return out_(photoRes_(lock_(function () { return reportIssue_(b); })));
    const bad = checkKey_(b.key); if (bad) return out_(err_(bad));
    const fn = OPS[b.op]; if (!fn) return out_(err_('未知的操作：' + b.op));
    return out_(photoRes_(READ_ONLY[b.op] ? fn(b) : lock_(function () { return fn(b); })));
  } catch (x) { return out_(err_(String(x))); }
}
