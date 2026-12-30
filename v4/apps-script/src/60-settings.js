// ======================= 網站設定：製作資訊、聯絡方式 =======================
// 試菜紀錄、議題、連結都是網站「即時」讀這支程式，存檔後重新整理就看得到。
function settings_() {
  var p = PropertiesService.getScriptProperties(), s = jsonOf_(p.getProperty('SITE_SETTINGS'), {});
  return { credit: s.credit || CONFIG.CREDIT, contact: s.contact || '' };
}
function apiSettings(pin) { checkPin_(pin); var s = settings_(); s.version = APP_VERSION; s.sheetUrl = spreadsheet_().getUrl(); return s; }
function apiSettingsSave(pin, d, who) {
  checkPin_(pin);
  var p = PropertiesService.getScriptProperties(), s = jsonOf_(p.getProperty('SITE_SETTINGS'), {});
  if (d.credit !== undefined) s.credit = String(d.credit || '').trim().slice(0, 80);
  if (d.contact !== undefined) s.contact = String(d.contact || '').trim().slice(0, 200);
  p.setProperty('SITE_SETTINGS', JSON.stringify(s));
  log_(who, '修改網站設定', '', '');
  return settings_();
}
