// ======================= 管理密碼與登入 =======================
function checkPin_(pin) {
  var real = PropertiesService.getScriptProperties().getProperty('PIN');
  if (!real || String(pin) !== real) throw new Error('密碼不對');
}

function apiLogin(pin) { checkPin_(pin); return true; }

// 第一次使用：還沒有密碼時，可以直接在管理頁設定，並自動建立試算表與圖片資料夾
function apiStatus() { return { ready: !!PropertiesService.getScriptProperties().getProperty('PIN') }; }
function apiInit(pin) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var p = PropertiesService.getScriptProperties();
    if (p.getProperty('PIN')) throw new Error('已經設定過密碼了，請直接登入');
    pin = String(pin || '').trim();
    if (pin.length < 6) throw new Error('密碼至少要 6 個字');
    var ss = spreadsheet_();
    p.setProperty('PIN', pin);
    return { sheetUrl: ss.getUrl() };
  } finally { lock.releaseLock(); }
}
function apiSheetUrl(pin) { checkPin_(pin); return spreadsheet_().getUrl(); }
function apiLog(pin) {
  checkPin_(pin);
  var sh = spreadsheet_().getSheetByName(LOG_SHEET);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(100, sh.getLastRow() - 1);
  return sh.getRange(sh.getLastRow() - n + 1, 1, n, 5).getValues().reverse().map(function (r) { return { at: iso_(r[0]), who: r[1], action: r[2], id: String(r[3]), title: r[4] }; });
}
