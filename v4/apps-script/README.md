# 試菜網 4.0：後台程式（Google Apps Script）

網站畫面都在 GitHub 上（`admin.html`、`rep.html`、`index.html`…），這支程式只負責把資料存在 Google 試算表、照片存在雲端硬碟。

| 角色 | 入口 | 做什麼 |
|---|---|---|
| 一般家長 | 網站首頁（試菜紀錄）、議題、週報 | 看公開內容（只有年級，沒有姓名、班級） |
| 家代 | `rep.html?t=個人連結碼`（QR Code） | 輪值試菜填寫、向家長會提問、看自己的提問進度 |
| 幹部 | `admin.html`（管理密碼） | 試菜審核與補登、排班、議題、家代名冊與 QR、LINE 小幫手 |

## 第一次建立（新的 Apps Script 專案，不動舊試菜網）

1. 到 <https://script.google.com> →「新專案」，專案名稱例如「東門試菜網 4.0（測試）」。
2. 把 [`Code.gs`](Code.gs) **整份**貼進編輯器（取代原本的 `function myFunction`）→ 儲存。
3. 上方函式選單選 `authorizeAll` →「執行」→ 照畫面授權（試算表、雲端硬碟、連外網路）。
   - 出現「Google 尚未驗證這個應用程式」：按「進階」→「前往（不安全）」，這是自己的程式。
4. 右上角「部署」→「新增部署作業」→ 齒輪選「網頁應用程式」：
   - 執行身分：**我**　／　誰可以存取：**所有人** → 部署 → 複製「網頁應用程式網址」（…/exec）。
5. 把網址貼到網站 `js/config.js` 的 `GAS_URL`（測試環境是 `v4/js/config.js`）。
6. 打開網站的 `admin.html`：第一次會請你設定**管理密碼**，同時自動在你的雲端硬碟建立「東門試菜網-資料」試算表和照片資料夾。
7. 登入後到「🍱 試菜 → 🍱 菜單與資料 → 📦 從舊試菜網搬資料」，輸入**舊試菜網的通關密語** →「一鍵搬過來」。
   - 會搬：家代名冊（保留原本的個人連結碼）、班表、試菜紀錄與照片連結、菜單、議題（含家代提報）。重複按不會重複。
   - 搬的來源是 `apps-script/src/00-config.js` 的 `OLD_LUNCH_URL`（測試版指向測試的舊試菜網）。舊試菜網只會被「讀取」，不會被改。
   - 個人連結碼雖然保留，但網址是新網站的，所以 QR 要重發：「👥 家代 → 📱 個人連結與 QR Code」。

## 之後改版

1. 改 `apps-script/src/` 裡的檔案 → `node apps-script/build.mjs` 產生新的 `Code.gs`。
2. 整份貼進 Apps Script → 儲存 → 部署 → 管理部署作業 → 鉛筆 → 版本選「**新版本**」→ 部署（網址不變）。
3. 版本號要一致：`src/00-config.js` 的 `APP_VERSION` 和 `js/config.js` 的 `VERSION`。不一致時後台上方會出現紅色警告。

## LINE 試菜小幫手

設定都在後台「⚙️ 設定 → LINE 小幫手」，手機也能操作：

1. 在 LINE Developers 建立 Messaging API channel，把 Channel access token（長期）和 Channel secret 貼到第 1 步。
2. 第 2 步按「自動填到 LINE 並檢查」，Webhook 網址會自動寫進 LINE。到 LINE Developers 打開「Use webhook」。
3. 把小幫手邀進**試菜群**，回到第 3 步按「重新整理」，把那個群組設成「試菜群」。
   - 家代在群組貼試菜回報和照片，會自動整理成試菜紀錄；對得到名冊的直接上線，對不到的進「待審核」。
   - 沒設定角色的群組什麼都不保存。小幫手只收不回，不會在群組發言。
4. 家代群（整理議題）先預留，之後要用再加。

> 同一個 LINE 官方帳號同時只能指向一個 Webhook。測試版接上後，原本接在別處的小幫手會停止；測完要切回時，在原本那邊的後台按「自動填到 LINE 並檢查」即可。

## 本機測試（開發用）

```
node apps-script/build.mjs        # 產生 Code.gs
npm test                          # 單元測試
node apps-script/dev/fake-gas.mjs # 模擬 Apps Script，打開 http://localhost:8768/
```
`fake-gas.mjs` 只用編造的假資料，不會連到真的試算表或 LINE。
