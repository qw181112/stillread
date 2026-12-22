# 📰 StillRead 清淨閱讀器（v1.2）

> **Zero-Server, $0-Cost Ad-Free Web Reader & AI TL;DR PWA** — powered by **Cloudflare Workers**, **Mozilla Readability + LinkeDOM**, **JSON-LD Rescue**, **r.jina.ai Fallback**, and **Cloudflare Workers AI** with passcode quota protection & 24h edge caching.

[![CI Quality Gate](https://github.com/qw181112/stillread/actions/workflows/ci.yml/badge.svg)](https://github.com/qw181112/stillread/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live_Demo-Cloudflare_Workers-f38020?style=flat-square&logo=cloudflare&logoColor=white)](https://stillread.stillread.workers.dev)
[![Serverless Cost](https://img.shields.io/badge/Cost-%240%20Serverless-10b981?style=flat-square)](https://stillread.stillread.workers.dev)
[![Zero Frontend Build](https://img.shields.io/badge/Frontend-Zero_Build_PWA-2563eb?style=flat-square)](web/index.html)
[![License](https://img.shields.io/badge/License-MIT-f59e0b?style=flat-square)](LICENSE)

🔗 **立即體驗（免登入、免安裝）**：[https://stillread.stillread.workers.dev](https://stillread.stillread.workers.dev)

---

## ✨ 為什麼做這個工具？（Problem & Solution）

日常在手機上點開 Facebook、LINE 或新聞媒體連結時，常會遇到 4 個經典痛點：

| 常見痛點 | StillRead 的工程解法 |
| :--- | :--- |
| **蓋版廣告與追蹤參數滿天飛** | 後端自動展開 Facebook `l.php` 轉址、剝除 `utm_*` / `fbclid` / `gclid`，並清除廣告、彈窗與推薦區塊。 |
| **無限捲動新聞站誤抓廣編文** | 解析前先過濾多篇 `<article>`，並實作 **「標題 vs 正文相關性檢查」**；若偵測誤抓立即降級至 **JSON-LD `articleBody`** 或 **`r.jina.ai`** 救援。 |
| **Facebook 留言區無法點分享** | 首頁內建拇指友善 **「📋 一鍵貼上並淨化」**（自動從雜訊文字中抽出網址），且網址列貼上即自動觸發淨化。 |
| **公開免費 AI 怕被刷爆額度** | 雙軌保護：**通關密語（Cloudflare Secret）＋ 24 小時 Edge Cache** 供本人／親友站內直接生成；一般訪客或額度達上限時自動降級為 **「0 額度一鍵複製指令前往 Gemini / ChatGPT」**。 |

---

## 🏗️ 系統架構（Three-Tier Extraction + Protected AI Pipeline）

```mermaid
flowchart LR
    U["📱 iOS 捷徑 / PWA / 桌面書籤 / 一鍵貼上"] --> FE["🌐 StillRead 前端<br/>(Cloudflare Static Assets · Zero-Build)"]
    FE -->|"GET /?url=..."| W["⚡ clean-reader-worker<br/>(Cloudflare Workers)"]
    W --> C["🧹 URL 清洗 & 轉址展開<br/>(剝除 utm_* / fbclid)"]
    C --> P1["1️⃣ 主力解析<br/>LinkeDOM + 多篇過濾 + Readability"]
    P1 -->|"相關性檢查通過"| OUT["✅ 乾淨正文 HTML"]
    P1 -->|"誤抓廣編 / 字數不足"| P2["2️⃣ JSON-LD 救援<br/>(NewsArticle.articleBody)"]
    P2 -->|"無結構化正文"| P3["3️⃣ 備援解析<br/>(r.jina.ai Markdown)"]
    P2 --> OUT
    P3 --> OUT

    FE -->|"POST /summarize (可選)"| GATE{"🔑 驗證 AI_PASSCODE<br/>(Cloudflare Secret)"}
    GATE -->|"通過"| CACHE{"⚡ Edge Cache<br/>(24h 同篇共賞)"}
    CACHE -->|"Miss"| AI["🤖 Cloudflare Workers AI<br/>(Llama 3.1/3.3 免費版)"]
    CACHE -->|"Hit (0 額度)"| SUM["✨ 繁體中文 AI 懶人包"]
    AI --> SUM
    GATE -->|"無密語 / 額度滿"| FALLBACK["📋 0 額度降級<br/>一鍵複製指令 → Gemini / ChatGPT"]
```

---

## 🚀 核心功能

- **三層高可用正文擷取**：Readability 主力解析 → 標題相關性防誤抓驗證 → JSON-LD `articleBody` 救援 → `r.jina.ai` 備援。
- **極致懶人操作體驗**：
  - 首頁 **「📋 一鍵貼上並淨化」**（自動忽略留言前方的雜字並抓取網址）。
  - 網址列貼上即自動淨化，支援深色 / 米白 / 亮白三主題與字體縮放（14px–28px）。
  - 可勾選 **「淨化後自動展開 AI 懶人包」**，打開連結直接看重點。
- **零外洩資安與額度保護**：
  - 通關密語透過 Cloudflare Encrypted Secret（`AI_PASSCODE`）存放，程式碼與 Git 歷史絕不留存。
  - 前端支援一次性輸入記憶（`localStorage`）與 `?key=` 一次性匯入後自動清除網址參數。

---

## 📱 多平台快速上手

### 1. 直接貼上／一鍵貼上並淨化
打開 [https://stillread.stillread.workers.dev](https://stillread.stillread.workers.dev)，點選首頁 **「📋 一鍵貼上並淨化」**，或在網址列貼上新聞連結即可自動淨化。

### 2. iPhone（iOS 捷徑＋分享選單置頂）
1. 開啟內建 **「捷徑」App** → 新增捷徑命名為 `清淨閱讀` → 點下方 `i` 開啟 **「在分享表單中顯示」**。
2. 加入單一動作 **「打開 URL」**，填入：`https://stillread.stillread.workers.dev/?url=` 並接上變數 **`捷徑輸入`**。
3. 在任一 App 按「分享」→ 滑到最底點 **「編輯動作」** → 將 `清淨閱讀` 加入「常用項目」並拉到最頂端。

### 3. 電腦瀏覽器書籤小工具（Bookmarklet）
在書籤列新增書籤，名稱填 `清淨閱讀`，網址貼入：
```javascript
javascript:(function(){location.href='https://stillread.stillread.workers.dev/?url='+encodeURIComponent(location.href);})();
```

### 4. Android PWA 安裝
用 Chrome 開啟正式網址 → 右上角 `⋮` → **「安裝應用程式 / 加到主畫面」** 即可獨立視窗使用。

---

## 🧪 自動化測試與品質把關（CI Quality Gate）

本專案內建零外部依賴的 Node.js 測試套件（`tests/stillread.test.mjs`），並透過 GitHub Actions（`.github/workflows/ci.yml`）在每次 Push / PR 自動執行：
- **URL 淨化測試**：Facebook `l.php` 展開、`utm_*` / `fbclid` 剝除。
- **防誤抓回歸測試**：多篇 `<article>` 過濾與標題／正文相關性檢查（實測防堵數位時代無限捲動廣編文誤抓）。
- **JSON-LD 與 XSS 防護測試**：`@graph` / `NewsArticle` 正文提取與 HTML 注入跳脫。
- **前端靜態完整性檢查**：驗證 `web/index.html` 內嵌腳本語法、必要 DOM ID、`WORKER_URL` 與無密語外洩。

```bash
# 本地執行全部語法與單元測試
npm --prefix worker ci
node --check worker/worker.js
node --test tests/stillread.test.mjs
```

---

## 🛠️ 3 步驟自行免費部署

```bash
# 1. 安裝並部署後端 Worker（含免費 Workers AI 綁定）
npm --prefix worker install
npx wrangler deploy -c worker/wrangler.toml

# 2. 設定站內 AI 懶人包的加密通關密語（不寫進程式碼）
npx wrangler secret put AI_PASSCODE -c worker/wrangler.toml

# 3. 將輸出的 *.workers.dev 填入 web/index.html 的 WORKER_URL，並部署前端
npx wrangler deploy
```

---

## 📄 License

MIT License — 詳見 [LICENSE](LICENSE)。
