// ======================= 小工具 =======================
function sideSheet_(name, cols) {
  var ss = spreadsheet_(), sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#EDEFF2'); sh.setFrozenRows(1); }
  return sh;
}
function log_(who, action, id, title) {
  try { sideSheet_(LOG_SHEET, ['時間', '操作者', '動作', 'ID', '標題']).appendRow([new Date(), String(who || '').slice(0, 20), action, String(id || ''), String(title || '').slice(0, 60)]); } catch (e) {}
}
function folder_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var f = DriveApp.createFolder(CONFIG.FOLDER);
  p.setProperty('FOLDER_ID', f.getId());
  return f;
}
function splitList_(v) { return String(v || '').split(/\n+/).map(function (s) { return s.trim(); }).filter(String); }
function iso_(d) { return d ? new Date(d).toISOString() : ''; }
// 2.x 存檔後會通知 GitHub 重新整理公告；午餐版網站都是即時讀取，不需要
function triggerSite_() { return false; }

