# Trip-WebApp（旅途作戰桌）

個人與小型團體的旅遊規劃、行程地圖、多幣別支出分帳、離線出發準備與 AI 旅程助手 PWA WebApp。

- **線上版本**：https://dicky818.github.io/trip-webapp/
- **版本歷程**：[CHANGELOG.md](./CHANGELOG.md)

---

## 核心功能

- **01 概覽與預訂**：旅程健康卡 (`TripHealthCard`)、出發前包離線就緒清單 (`DeparturePackageCard`)、航班與住宿彙整、旅伴管理。
- **02 今日路線 / 03 規劃路線**：每日行程、拖曳排序、備案清單、行程可行性鏡頭 (`DayLens`)、行事曆時間軸 (`TimetableTab`)、Leaflet / OpenStreetMap 地圖與 Nominatim 地點搜尋 (`MapTab` / `ItineraryTab`)、Routes 交通估時 (`TransportCard`)、Open-Meteo 天氣預報。
- **04 記錄支出**：AI 收據掃描 (`receipt-analysis`)、多幣別與歷史匯率換算、依日期區間分攤分析 (`ExpenseBreakdownTab`)、成員結算與原始欠款矩陣 (`SettlementTab`)、CSV 匯出與離線寫入佇列。
- **05 打包清單**：分類打包清單與預設範本（支援雲端同步與離線保存）。
- **06 旅程助手**：依行程資料透過 Supabase Edge Function (`ai-advice`) 呼叫 Gemini 生成旅遊提醒。
- **07 出發前包 & PDF 小冊子**：IndexedDB 離線摘要快照與內嵌繁中字體 (`NotoSansTC-subset.ttf`) 的 PDF 旅行小冊子匯出。

---

## 技術棧

- **前端**：React 19、TypeScript、Vite 8、Tailwind CSS v4、React Router v7 (`HashRouter`)、Leaflet、vite-plugin-pwa
- **後端與資料庫**：Supabase（Auth、PostgreSQL `trip_planner` schema + RLS、Deno Edge Functions）
- **外部服務**：OpenStreetMap / Nominatim、Google Routes API、ExchangeRate-API、Frankfurter API、Open-Meteo API
- **測試與品質**：Vitest、Testing Library、ESLint

---

## 專案結構

```text
trip-webapp/
├── docs/
│   ├── specs/               # UI/UX 設計規格與功能提案
│   ├── research/            # 市場競品研究、UX 稽核與規劃待辦
│   └── archive/validations/ # 歷史 QA 驗證與事故排查紀錄
├── public/                  # 靜態資源、PWA 圖示、繁中 PDF 字體
├── src/
│   ├── api/                 # Supabase API 封裝與型別
│   ├── components/          # 共用元件（Layout、TripHealthCard、DeparturePackageCard、DayLens、ui/）
│   ├── context/             # AuthContext、AppContext
│   ├── hooks/               # useOfflineSync、useDeparturePackage
│   ├── lib/                 # 幣別、日期分攤、行程可行性、離線同步、PDF 匯出、地圖設定
│   ├── pages/               # HomePage、LoginPage、SettingsPage 與 trip/ 各分頁
│   └── test/                # Vitest 單元與元件測試
├── supabase/
│   ├── functions/           # ai-advice、receipt-analysis、csp-report
│   └── migrations/          # PostgreSQL RLS 與結構遷移 SQL
├── CHANGELOG.md             # 版本歷程
└── package.json             # npm 套件設定與腳本
```

---

## 本機開發

### 1. 環境變數

複製 `.env.example` 為 `.env.local` 並填入 Supabase 設定（`.env.local` 已列入 `.gitignore`，請勿提交）：

```bash
cp .env.example .env.local
```

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key-here
# 選填：覆寫預設受限的 Google Maps 瀏覽器金鑰
# VITE_GOOGLE_MAPS_API_KEY=your-google-maps-key
```

### 2. 安裝與執行（使用 `npm`）

```bash
npm install
npm run dev
```

### 3. 常用指令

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

正式站透過 GitHub Pages 由 `gh-pages` 分支發布（`base: '/trip-webapp/'`）：

```bash
npm run build
npx gh-pages -d dist
```
