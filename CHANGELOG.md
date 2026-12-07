# 版本歷程 (Changelog)

本文件記錄 **Trip-WebApp（旅途作戰桌）** 的主要功能演進、架構變更、安全性強化與錯誤修復歷程。  
版本編號遵循 [Semantic Versioning](https://semver.org/)，格式參考 [Keep a Changelog](https://keepachangelog.com/zh-TW/1.1.0/)。

---

## [0.12.2] - 2026-12-07

### Fixed
- **修復「02 路線」載入錯誤（移除殘留 Supabase 引用）**：將 `TransportCard.tsx` 的路線快取改為 `localStorage` 並徹底刪除 `src/lib/supabase.ts`，修復開啟行程路線分頁時觸發 ErrorBoundary 的問題

---

## [0.12.1] - 2026-12-07

### Added
- **舊版 Supabase → GitHub 私有 Repo 一鍵資料遷移與完整備份**：於「系統設定」新增 `資料遷移與備份（Supabase / JSON）` 卡片，內建一鍵複製 Supabase 匯出 SQL、貼上或上傳 JSON 一鍵匯入所有舊行程／景點／支出（含機票與住宿明細）並自動提交至 GitHub 私有 Repo，同時支援匯出完整 JSON 備份檔

---

## [0.12.0] - 2026-12-06

### Changed
- **全面移除 Supabase Database 依賴，改用「GitHub 私有 Repo + 本機快取」儲存架構**：
  - 新增 `src/lib/githubStorage.ts`，將行程索引（`index.json`）與各行程資料（`trips/{tripId}.json`）以 JSON 儲存於使用者的專屬私有 GitHub Repo（登入時若 Repo 尚未建立將自動建立為 Private，寫入採用 350ms 合併排程與 SHA 衝突重試）
  - 重寫 `AuthContext.tsx` 與 `LoginPage.tsx`，支援 **GitHub Personal Access Token 連結私有 Repo**，並提供**免登入純本機儲存試用模式**
  - 新增 `src/lib/geminiClient.ts` 與「系統設定 → Gemini API Key」欄位，無需後端 Edge Functions 即可使用「05 助手」與「收據掃描辨識」
  - 更新 `index.html` CSP 放行 `api.github.com` 與 `generativelanguage.googleapis.com`；簡化 `.github/workflows/ci.yml`，不再需要設定任何 Supabase Secrets 即可自動部署至 `gh-pages`

---

## [0.11.0] - 2026-12-06

### Added
- **應用程式內建版本號與版本歷程（Changelog）**：於頂部導覽列與用戶選單顯示目前版本號（`v0.11.0`），點擊即可隨時檢視完整更新歷程
- **Markdown 行程批次匯入（Phase 3）**：於「02 路線 → ⋯ → 匯入 Markdown 行程」支援上傳 `.md` 檔或貼上文字，自動解析每日行程表格、時間條列、當日交通重點與順路備選景點，預覽後一鍵寫入
- **旅途今日作戰模式（Today Mode）**：整合於「02 路線」頂部，提供 Next Up 下一站導航大卡與景點到達打卡；新增 Day 1–N 快速跳轉膠囊、全部展開／收合、備選景點一鍵加入正式行程與 Google Maps 多點路線導航
- **情境打包範本與復原保護**：於「04 打包」新增基本必備、❄️ 冬季／滑雪、🚗 海外自駕、🏖️ 海島度假範本，支援行內編輯、刪除復原（Undo）與全部重置
- **AI 助手持久化與連動**：於「05 助手」自動保存上次生成結果（切換分頁不再消失），新增一鍵複製與「匯入打包清單」功能
- **支出與概覽強化**：於「03 支出」新增結算文字摘要一鍵複製與各分類花費佔比視覺化長條圖；於「01 概覽」新增旅伴協作分享碼入口、手機卡片式航班排版、住宿地址一鍵複製、空狀態快捷新增按鈕，並將出發前包精簡為可折疊區塊（整合打包進度）

### Changed
- **行程工作區精簡為 5 大核心工具（方案 A）**：將原本重疊的 01–07 入口整併為 `01 概覽`、`02 路線`、`03 支出`、`04 打包`、`05 助手`，桌面與手機底部 Dock 達成 1:1 一致（並保留舊網址 `/tool/06`、`/tool/07` 向下相容）
- **修復 GitHub Actions CI 單元測試環境變數**：於 `.github/workflows/ci.yml` 的 `Unit tests` 步驟補齊 Supabase 預設測試環境變數
- **CI 自動發布至 GitHub Pages**：於 `.github/workflows/ci.yml` 新增 `deploy` 工作，推送至 `main` 且通過驗證後自動建置並部署至 `gh-pages`（需設定 `VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY` Secrets）
- **UI/UX 全面優化**：
  - 首頁補回「加入行程」入口（頂部列與空狀態）並於協作者行程卡顯示倒數狀態
  - 行程工具詳情頁新增桌面端 01–07 快捷切換 Pill 列與手機端固定 5 格底部快捷 Dock，免退回卡片牆即可一鍵切換工具
  - 支出清單新增即時搜尋、結清狀態（全部／未結清／已結清）與付款人快速篩選及小計統計
  - Leaflet 地圖新增「展開／收合地圖」（`300px` ⇄ `65vh`）與輪播卡一鍵「開啟導航」連結
  - 新增 `DropdownMenu`（點擊外部／ESC 自動關閉）、`TripCardSkeleton`／`TabContentSkeleton` 骨架屏，並統一全站設計系統色票（Spinner、PackingListTab、SettingsPage、分享 Modal、LoginPage）與修復手機端打包刪除按鈕不可見問題

### Changed
- **全面轉換為 Leaflet + OpenStreetMap（徹底移除 Google Maps JS SDK）**：
  - 將 `MapTab.tsx` 由 Google Maps JavaScript API 遷移至原生 `leaflet` + OpenStreetMap 圖磚與 Nominatim 自動定位（含 HTML XSS 跳脫、快取 polyline 繪製、編號圓點標記與輪播聯動）
  - 新增共用 `src/lib/nominatim.ts`，將 `ItineraryTab.tsx` 主行程與備案的地點搜尋自動補全同步改為 OpenStreetMap Nominatim（含 350ms debounce 與請求取消）
  - 移除前端 Google Maps JS SDK 載入器、`@types/google.maps` 依賴，並收緊 `index.html` CSP（移除 `maps.googleapis.com` / `maps.gstatic.com`，放行 `nominatim.openstreetmap.org`）

### Removed
- **移除 PWA Service Worker 快取**：移除 `vite-plugin-pwa`、`InstallPrompt.tsx` 與 Workbox 快取設定；改於 `src/main.tsx` 主動解除舊版 Service Worker 註冊與清理 Cache Storage，並提供自毀型 `public/sw.js` 協助舊裝置自動清除殘留快取

---

## [0.10.0] - 2026-12-06

### Added
- **GitHub Actions CI**：新增 `.github/workflows/ci.yml`，於每次推送或 PR 至 `main` 自動執行 `typecheck`、Vitest 測試與 `build`
- **打包清單雲端同步**：新增 `supabase/migrations/20261206_packing_items.sql` 資料表與 RLS，升級 `PackingListTab` 支援 Supabase 雲端同步與 `localStorage` 離線快取自動降級

### Changed
- **工具卡片精簡整併**：將行程工具頁由 10 張重疊卡片整併為 01–07 共 7 張無重複目的地的卡片（`TripDetailPage.tsx`、`AITab.tsx`）
- **專案目錄與文件梳理**：將根目錄 29 份歷史規格、研究與驗證文件分類歸檔至 `docs/specs/`、`docs/research/` 與 `docs/archive/validations/`；重寫正式 `README.md`
- **套件管理器統一**：統一採用 `npm` 與 `package-lock.json`，更新 `package.json` 版本至 `0.9.0` 並新增 `test`、`test:watch`、`typecheck` 指令
- **Phase 2 去重整併**：
  - 於 `src/lib/googleMaps.ts` 建立單例 `loadGoogleMaps()` 並由 `ItineraryTab`、`MapTab`、`TransportCard` 共用，避免切換分頁重複插入 Google Maps `<script>` 與金鑰不一致
  - 抽離共用日期工具 `src/lib/date.ts`、行程日期色盤 `src/lib/dayColors.ts`，並將全站 5 處幣別陣列統一改由 `src/lib/currency.ts` 的 `SUPPORTED_CURRENCIES` 匯入
  - 抽離共用 `<CategoryManager />` 元件整合 `SettingsPage` 與 `ExpensesTab` 重複的分類管理介面
  - 抽離 `supabase/functions/_shared/gemini.ts` 整合 `ai-advice` 與 `receipt-analysis` 共用的 CORS、逾時請求與重試延遲邏輯
- **Phase 3 模組拆分與體驗升級**：
  - 拆分巨型 `supabaseApi.ts`：抽離 `src/types/trip.ts`、`src/lib/flightDuration.ts`、`src/lib/settlement.ts`、`src/lib/exchangeRate.ts`（並維持原有 export 向後相容）；移除 `generateAIAdvice` 硬編碼 URL/Key
  - 拆分 `ExpensesTab.tsx`：抽離 `src/lib/receiptImage.ts` 與 `src/pages/trip/components/SortableExpenseItem.tsx`
  - 對齊 `useDeparturePackage.ts` 出發前包資料來源，當舊表為空時自動由 `expenses` 表補齊航班與住宿摘要
  - 將 Google Fonts 載入由 CSS `@import` 移至 `index.html` `<link>` 消除建置警告；統一 `theme-color` 為 `#111111`；天氣 API 改為 `timezone=auto` 支援全球目的地

### Fixed
- 修復 `InfoTab` 內點擊健康卡／出發前包按鈕時因缺少 `/tool/:toolNumber` 而退回卡片選單的深層導覽問題（`TripDetailPage.tsx`）
- 補齊 `index.html` CSP `connect-src` 遺漏的 `https://api.frankfurter.app`（歷史匯率）與 `https://api.open-meteo.com`（天氣），並移除未使用的 `https://api.manus.im`
- 於頂部使用者下拉選單新增「系統設定 (`/settings`)」入口，解決設定頁孤島問題（`Layout.tsx`）
- 修復透過 `tsc -b` 發現的兩項執行期錯誤：`ExpenseBreakdownTab.tsx` 誤讀 `result.rate`（應為 `result.data.rate`）導致歷史匯率永遠判定缺漏，以及 `SettlementTab.tsx`「重新計算」按鈕誤將 `MouseEvent` 作為幣別傳入 `fetchSettlement`

### Removed
- 移除無關專案檔 `autotrader-pro-deletion-inventory.md`、失效腳本 `scripts/prepareReceiptFunctionDeploy.mjs`、Vite 範本殘留（`src/App.css`、`src/assets/*`、`public/icons.svg`）與雙重鎖檔（`pnpm-lock.yaml`、`pnpm-workspace.yaml`）
- 移除 4 個未使用的 NPM 套件（`leaflet`、`react-leaflet`、`@types/leaflet`、`html2canvas-pro`）與冗餘的 `workbox-build` 直接依賴，並將 `vite-plugin-pwa` 移至 `devDependencies`
- 從 Git 追蹤移出 `dist/` 與 `.env.local` 並補齊 `.gitignore`
- 移除死碼元件與殘留：`TabBar`、`TripHealthCard` / `DeparturePackageCard` 的 `variant="portal"` 分支、6 支廢棄的舊版成員 API stub、`ExpensesTab.tsx` 除錯 `console.log` 與多處未使用 import

---

## [0.9.0] - 2026-10-09

### Changed
- 優化首頁行程卡片編輯體驗與行動端版面配置 (`4fe92f1`)
- 首頁行程卡片編輯按鈕改為精簡純圖示控制項 (`9edc55e`)

---

## [0.8.0] - 2026-09-08 ~ 2026-09-13

### Added
- **工具獨立路由與建立行程入口**：新增 `/trip/:tripId/tool/:toolNumber` 獨立工具頁路由與建立行程流程 (`050c47c`)
- **依日期區間分攤之支出分析**：新增 `expenseAllocation.ts`，支援租車、旅遊保險、住宿、鐵路周遊券等跨日支出的按日分攤計算 (`a8697c3`)
- **旅伴管理與行程日期分配**：支援行程旅伴名單同步 (`Traveler_Names`) 及支出項目日期歸屬 (`75a15bb`, `e0be2b3`)
- **歷史匯率查詢與多航段航班**：支援依消費日期查詢歷史匯率（Frankfurter API）與多航段航班資訊 (`6f61f68`)

### Fixed
- 修復 `autotrader_pro` 資料庫清理後 `trip_planner` schema 無法存取之問題 (`00830f2`)
- 首頁改為顯示所有具備存取權限的行程 (`976b2ec`, `2c62971`)
- 修正基礎幣別為 TWD 時支出分析圖表異常隱藏之問題 (`f2ba0c4`, `7bc707f`)
- 修正航班缺少時區偏移時的飛行時長計算 (`b9ae78d`)
- 當歷史匯率缺漏時，於單筆與每日合計顯示明確佔位符而非錯誤數值 (`0bea65a`, `c4fb541`, `44fefed`)

---

## [0.7.0] - 2026-08-21 ~ 2026-08-23

### Changed
- **首頁極簡化**：移除首頁過多的操作面板，聚焦為單純的行程選擇入口，並於首頁隱藏 PWA 安裝提示 (`f8b92b9`, `e03021d`, `748a69e`)
- **01–10 編號工具卡片導覽**：將所有行程操作工具移入行程詳情頁，改以編號卡片呈現、移除冗餘「工作區」字樣，並將「01 概覽」設為第一順位且動態計算工具數量 (`b704b5e`, `2c10797`, `7fdb740`, `c10015b`, `33cd9c0`)

### Fixed
- 停用 Workbox `navigateFallback` 並強化 SW 更新策略，防止 GitHub Pages 部署後舊版 PWA 外殼快取殘留 (`db32e9d`, `a146a3a`, `cd3b7be`)

---

## [0.6.0] - 2026-08-16 ~ 2026-08-18

### Added
- **編輯式旅程入口設計系統**：導入 Tabitime 風格「Canvas Ivory / Ink Black / Journey Yellow」色票與排版層級，統一行程分頁與地圖互動語彙 (`42eb244`, `b3ff9c7`, `3babf5e`, `83e44bc`, `b3ab57f`)
- **Trip Health 與今日作戰卡**：新增 `TripHealthCard` 與 `tripHealth.ts`，即時彙整行程健康度、今日行程焦點與離線同步狀態 (`fd9e7f8`, `fff5f45`, `49b8559`, `82b5adb`)
- **P1 日程負荷與可行性鏡頭**：新增 `DayLens` 與 `dayFeasibility.ts`，自動評估每日景點密度、時間缺口與行程可行性 (`2fc0ff7`, `02d1f90`, `441495d`)
- **P2.1 出發前包與離線就緒中心**：新增 `DeparturePackageCard`、`useDeparturePackage.ts` 與 `departurePackage.ts`，以 IndexedDB 保存精簡離線快照並追蹤五項出發檢查清單 (`3f9bbce`, `a1573c8`, `0b27926`)
- 完成旅遊競品基準評估報告 (`c8a2db0`)

### Changed
- 優化水平日期／行程卡片列、iOS Safari 行動版排版、精簡互動回饋與零金額支出復原驗證 (`62e3293`, `8846d64`, `c168d11`, `061fe61`, `c9944d5`, `7281a3a`)

### Fixed
- 修復 PWA 啟動白屏與 `TripHealthCard` 即時資料載入崩潰問題 (`c67e563`, `cfb856b`, `bdc8aac`, `eb9f08e`)
- 強化 AI 收據掃描傳輸穩定性與供應商逾時重試機制 (`c9028b7`, `f6d6e1c`, `a7349b8`)

---

## [0.5.0] - 2026-08-06 ~ 2026-08-15

### Added
- **AI 收據掃描功能**：新增 `receipt-analysis` Supabase Edge Function，支援上傳收據自動辨識商家、日期、金額、幣別與分類，內含圖片壓縮、過期請求取消、非阻塞匯率預填與配額錯誤提示 (`ade6e4a`, `d603f7b`, `b97fa2c`, `0e1c36c`, `91fe820`, `0feb943`, `dc02692`)
- **引導式旅程規劃改版**：重新設計旅程操作引導體驗 (`c587e2b`, `ef564cf`)

### Security
- 強化行程成員授權與 RLS 政策 (`42bb5cd`)
- 保護行程分享密碼雜湊欄位，防止未授權存取 (`1793027`, `0cb9eaf`)
- 開放協作者管理支出分類之 RLS 規則 (`b4b85b7`, `f746c46`)

### Fixed
- 修正加入行程表單密碼自動大寫問題 (`b1a2ac5`)
- 行動端付款人改採按鈕切換取代原生 `<select>`，並修復靜默儲存失敗問題 (`66d2a86`, `8a0d8ad`)
- 強化 iOS PWA Service Worker 更新（`skipWaiting` + `clientsClaim` + `controllerchange` 重載）與行動端自動檢查更新 (`e9f653d`, `1d9c21c`, `9a52608`)
- 修復正式環境 Supabase 環境變數與 Google Maps API 金鑰設定 (`d6d8993`, `92756bd`)

---

## [0.4.0] - 2026-07-01 ~ 2026-07-17

### Added
- **時間表與交通估時**：新增 `TimetableTab`（行事曆時間軸視圖）、`TransportCard`（Google Routes API + 30 天快取）與地圖路線 polyline 快取 (`2c085ae`)
- **旅程工具組擴充**：新增行程倒數、打包清單 (`PackingListTab`)、行事曆匯出、每日摘要與概覽儀表板 (`a922e16`)
- **PWA 離線支援與 PDF 旅行小冊子**：新增 Service Worker 離線佇列 (`offlineSync.ts`、`useOfflineSync.ts`) 與內嵌 `NotoSansTC-subset.ttf` 繁中字體的 PDF 小冊子匯出 (`pdfExport.ts`) (`e6f9c63`, `2185b1a`, `2830bb1`)
- **支出分頁內建分類管理**：於支出頁面新增分類管理快捷入口 (`f7ceb4f`)
- **資料模型正規化**：正規化支出資料表，改用 UUID 關聯付款人與分帳人 (`98d23af`)

### Security
- 修復 9 項安全稽核漏洞與關鍵 RLS 權限問題，新增稽核日誌與 CSP 違規回報 Edge Function (`csp-report`) (`29147b0`, `7fc73fe`, `c996621`)
- 輪換受限的 Google Maps 瀏覽器金鑰 (`bcde87d`)

### Changed
- 技術債清理：實作路由與分頁 Code Splitting、啟用嚴格 TypeScript 檢查、建立 Vitest 單元測試框架 (`c996621`)
- 修復 Gemini AI 旅程助手整合並移除舊版 GAS 錯誤訊息 (`de8c082`)
- 修正編輯／刪除後畫面跳回頂端問題、優化單日地圖色彩一致性與虛擬成員顯示 (`e2a57a5`, `655c7dc`, `33c07e3`, `92fc45a`, `b7dbcad`)

---

## [0.3.0] - 2026-06-07 ~ 2026-06-21

### Added
- 升級至 Plan B 資料表架構（`trip_members` 與 `expense_details`）(`502efab`, `b14a77e`)
- 新增行程每日天氣預報（Open-Meteo）、備案行程格式、地圖點擊 POI 自動平移縮放 (`c671a8a`, `aefbff0`)
- 新增支出清單 CSV 匯出 (`1a3c8c4`) 與結算頁原始欠款矩陣切換 (`eecaf63`)
- 新增可收合與拖曳排序支出清單、結算幣別選擇與成員餘額明細 (`4022ece`, `9304608`)

### Fixed
- 修正行程擁有者加入協作時重複新增的問題，並限制成員僅能編輯自身顯示名稱 (`4ca9f6e`, `15c0db1`)
- 修正匯率換算、Google Maps 名稱搜尋、行動端 Modal 自動適配與 iOS 日期欄位寬度問題 (`9304608`)

---

## [0.2.0] - 2026-05-22 ~ 2026-05-24

### Added
- **後端遷移至 Supabase**：由 Google Apps Script 全面遷移至 Supabase，新增 Google OAuth 登入與 Google Places 地點自動補全 (`f52f101`)
- **帳號制協作與分享**：導入 `user_profiles` 帳號成員系統、行程分享碼／密碼加入、結算矩陣與多幣別切換 (`1d9452c`, `a4a02a0`)
- **地圖檢視功能**：新增地圖子分頁、經緯度座標選取、編號標記與路線連線 (`1ba6227`, `0884660`)
- **支出整合航班與住宿**：於支出中記錄航班／住宿明細並於 `InfoTab` 統一顯示，支援已結清 (`Is_Settled`) 標記與支出依日期區間分攤 (`9a557b8`, `1d9452c`, `631e1a0`, `d6de4ac`)
- 行程備註支援多行網址並渲染為可點擊連結 (`971693c`)

---

## [0.1.0] - 2026-05-17 ~ 2026-05-19

### Added
- 專案初始化：建立 React + TypeScript + Vite 旅遊規劃 WebApp (`d631675`)
- 實作行程規劃（`HH:mm` 時間格式）、支出記錄（小數輸入、跨日航班時長自動計算）與支出分攤分析矩陣 (`58b98db`, `2736beb`, `b432642`, `61226ee`)
- 早期 GAS 後端 CORS 與時間格式正規化處理 (`c918d6f`, `3d3db3d`, `6d958fb`)
