// 議題（家代提問）與試菜後台：程式能在 Node 裡載入；午餐版沒有公告、推播、GitHub 的入口
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
test('Code.gs 是由 src 產生的最新版，且能載入', () => {
  const code = readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');
  for (const f of ['00-config.js', '25-issues.js', '50-lunch.js', '95-pages.js']) {
    const part = readFileSync(new URL('../apps-script/src/' + f, import.meta.url), 'utf8').trim().slice(0, 200);
    assert.ok(code.includes(part), f + ' 沒有合併進 Code.gs，請執行 node apps-script/build.mjs');
  }
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(code + ';this.r = { doGet: typeof doGet, doPost: typeof doPost, api: Object.keys(API).filter(function (k) { return typeof API[k] !== "function"; }), lunch: Object.keys(LUNCH.OPS), all: Object.keys(API), ver: APP_VERSION };', ctx);
  assert.equal(ctx.r.doGet, 'function'); assert.equal(ctx.r.doPost, 'function');
  assert.equal(JSON.stringify(ctx.r.api), '[]', '入口清單裡有不存在的函式');
  for (const gone of ['apiList', 'apiSave', 'apiImport', 'apiGitHubSave', 'apiUpdateNow', 'apiPushSetup', 'apiPushSubscribe']) assert.ok(!ctx.r.all.includes(gone), gone + ' 應該已經拿掉');
  for (const op of ['state', 'approve', 'rec_add', 'sch_save', 'rep_set', 'import_backup', 'menu_set']) assert.ok(ctx.r.lunch.includes(op), op);
  const site = readFileSync(new URL('../js/config.js', import.meta.url), 'utf8');
  assert.ok(site.includes("VERSION: '" + ctx.r.ver + "'"), '網站 js/config.js 的版本要和 Apps Script 一樣（' + ctx.r.ver + '）');
});

test('網站與管理頁的程式都能解析', () => {
  const files = ['js/gas.js', 'js/rep.js', 'js/ask-week.js', 'js/linechat.js', 'js/lunch.js', 'js/week.js', 'js/common.js', 'js/qr.js', 'shared.js', 'issues.js',
    'admin/js/common.js', 'admin/js/home.js', 'admin/js/issues.js', 'admin/js/settings.js', 'admin/js/lunch-admin.js', 'admin/js/cfg.js'];
  for (const f of files) new vm.Script(readFileSync(new URL('../' + f, import.meta.url), 'utf8'), { filename: f });
});
