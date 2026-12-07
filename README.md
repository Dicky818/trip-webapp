# Trip-WebApp（旅途作戰桌）

零資料庫架構的個人與小型團體旅遊規劃 WebApp，結合 **GitHub 私有儲存庫 + 本機快取**、行程地圖、多幣別支出分帳、情境打包清單、PDF 小冊子匯出與 Gemini AI 旅程助手。

- **線上版本**：https://dicky818.github.io/trip-webapp/
- **目前版本**：`v0.12.1`（可於網頁頂部導覽列點擊版本號查看完整歷程；系統設定內建 Supabase / JSON 一鍵遷移與完整備份）
- **版本歷程**：[CHANGELOG.md](./CHANGELOG.md)

---

## 核心功能（01–05 工具工作區）

- **🧭 01 概覽與預訂**：旅程健康卡 (`TripHealthCard`)、可折疊出發前準備與離線小冊子 (`DeparturePackageCard`)、航班手機卡片式排版、住宿地址一鍵複製、空狀態快捷新增按鈕、旅伴管理與 PDF 旅行小冊子匯出（內嵌繁中字體 `NotoSansTC-subset.ttf`）。
- **🗺️ 02 規劃路線**：
  - **今日作戰模式（Today Mode）**：Next Up 下一站導航大卡與景點到達打卡。
  - **每日行程與批次匯入**：Day 1–N 快速跳轉膠囊、拖曳排序、備案清單（一鍵加入正式行程）、**Markdown 行程批次匯入**（支援 `.md` 表格與條列自動解析）。
  - **地圖與時間表**：Leaflet / OpenStreetMap 地圖、Nominatim 地點搜尋、Google Maps 多點路線導航、互動式時間軸 (`TimetableTab`)、行程可行性鏡頭 (`DayLens`) 與 Open-Meteo 天氣預報。
- **💳 03 記錄支出**：Gemini AI 收據掃描辨識、多幣別與歷史匯率換算、各分類花費佔比長條圖 (`ExpenseBreakdownTab`)、成員結算與一鍵複製群組摘要 (`SettlementTab`)、即時搜尋篩選與 CSV 匯出。
- **🎒 04 打包清單**：分類打包清單、情境範本庫（基本必備、❄️ 冬季／滑雪、🚗 海外自駕、🏖️ 海島度假）、行內編輯、誤刪復原（Undo）與雲端／本機同步。
- **✨ 05 旅程助手**：依行程、航班、住宿與支出資料透過 Google Gemini 生成個人化行前提醒，結果自動保存於本機並支援一鍵複製與匯入打包清單。

---

## 技術棧

- **前端**：React 19、TypeScript、Vite 8、Tailwind CSS v4、React Router v7 (`HashRouter`)、Leaflet
- **資料儲存與同步**：GitHub REST API（專屬私有 Repo 儲存 `index.json` 與 `trips/{tripId}.json`）+ 瀏覽器 `localStorage` / `IndexedDB` 本機快取（亦支援免登入純本機儲存試用）
- **外部服務**：OpenStreetMap / Nominatim、Google Gemini REST API（由使用者於系統設定填入 API Key）、ExchangeRate-API、Frankfurter API、Open-Meteo API
- **測試與 CI/CD**：Vitest、Testing Library、ESLint、GitHub Actions（推送 `main` 自動測試並部署 `gh-pages`）

---

## 專案結構

```text
trip-webapp/
├── .github/workflows/       # CI & GitHub Pages 自動部署 (ci.yml)
├── docs/
│   ├── specs/               # UI/UX 設計規格與功能提案
│   ├── research/            # 市場競品研究、UX 稽核與規劃待辦
│   └── archive/validations/ # 歷史 QA 驗證與事故排查紀錄
├── public/                  # 靜態資源、自毀型 sw.js、繁中 PDF 字體
├── src/
│   ├── api/                 # 統一 API 介面層（對接 GitHub 私有儲存庫與本機快取）
│   ├── components/          # 共用元件（Layout 含版本歷程彈窗、TripHealthCard、DeparturePackageCard、DayLens、ui/）
│   ├── context/             # AuthContext（GitHub PAT / 本機模式）、AppContext
│   ├── hooks/               # useOfflineSync、useDeparturePackage
│   ├── lib/                 # githubStorage、geminiClient、markdownItineraryParser、nominatim、幣別、分帳、PDF 匯出
│   ├── pages/               # HomePage、LoginPage、SettingsPage 與 trip/ 各分頁
│   └── test/                # Vitest 單元與元件測試
├── CHANGELOG.md             # 版本歷程
└── package.json             # npm 套件設定與腳本
```

---

## 本機開發

### 1. 安裝與啟動（無需任何 `.env` 或資料庫設定）

```bash
npm install
npm run dev
```

啟動後可於登入畫面選擇：
- **連結 GitHub 私有儲存庫**：輸入具備 `repo` 權限的 GitHub Personal Access Token 與 Repo 名稱（預設 `trip-webapp-data`，若尚未建立會自動建為 Private）。
- **純本機儲存試用**：免 Token 直接於瀏覽器體驗全部功能，之後可隨時至「系統設定」綁定 GitHub 私有 Repo。
- **AI 助手／收據辨識**：於右上角「系統設定」填入自己的 Google Gemini API Key（僅存於本機）。

### 2. 常用指令

| 指令 | 說明 |
|---|---|
| `npm run dev` | 啟動本機開發伺服器 |
| `npm run typecheck` | 執行 TypeScript 型別檢查（不輸出檔案） |
| `npm test` | 執行 Vitest 單元與元件測試 |
| `npm run lint` | 執行 ESLint 靜態檢查 |
| `npm run build` | 型別檢查並建置正式版 `dist/` |
| `npm run preview` | 預覽建置結果 |

---

## 部署

推送至 `main` 分支後，GitHub Actions（`.github/workflows/ci.yml`）會自動執行型別檢查、單元測試與建置，並將 `dist/` 自動部署至 `gh-pages`（無需設定任何 Repository Secrets）。
