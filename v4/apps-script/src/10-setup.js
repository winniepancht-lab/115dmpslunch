// ======================= 試算表選單與初始設定 =======================
function onOpen() {
  SpreadsheetApp.getUi().createMenu('東門試菜網')
    .addItem('① 初始設定', 'setup')
    .addItem('② 設定／更換管理密碼', 'setPin')
    .addToUi();
}

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId());
  setupSheet_(ss);
  var ui = SpreadsheetApp.getUi();
  if (!PropertiesService.getScriptProperties().getProperty('PIN')) setPin();
  ui.alert('初始設定完成',
    '下一步：右上角「部署」→「新增部署作業」→ 類型選「網頁應用程式」\n' +
    '執行身分：我　／　誰可以存取：所有人\n\n' +
    '部署後會拿到一個網址，請填到網站 js/config.js 的 GAS_URL。',
    ui.ButtonSet.OK);
}

// 新試算表的整理：工作表都會在第一次用到時自動建立，這裡只刪掉空白的預設工作表、建立照片資料夾
function setupSheet_(ss) {
  tbl_(ROSTER_SHEET, ROSTER_COLS);
  var def = ss.getSheetByName('工作表1') || ss.getSheetByName('Sheet1');
  if (def && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);
  folder_();
}

// 試算表：已記錄就打開；沒有的話（獨立專案、在手機上建立）自動新建一份
function spreadsheet_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('SHEET_ID');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) {} }
  var active = null;
  try { active = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) {}
  var ss = active || SpreadsheetApp.create('東門試菜網-資料');
  p.setProperty('SHEET_ID', ss.getId());
  setupSheet_(ss);
  return ss;
}

function setPin() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('設定管理密碼', '幹部登入管理頁用的密碼（至少 6 個字，請私下告訴幹部）：', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var pin = r.getResponseText().trim();
  if (pin.length < 6) { ui.alert('密碼至少要 6 個字'); return; }
  PropertiesService.getScriptProperties().setProperty('PIN', pin);
  ui.alert('已設定。換密碼後，大家需要重新登入。');
}
