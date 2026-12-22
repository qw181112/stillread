# StillRead（清淨閱讀器）專案記憶（SSOT）

## 專案定位
- **名稱**：StillRead / 清淨閱讀器（Clean Reader v1.0）
- **目標**：$0 無伺服器行動與桌面淨化閱讀器，一鍵移除廣告與雜訊、支援三種閱讀主題（深色 / 米白 / 亮白）、字體縮放、AI 懶人包（通關密語保護）、一鍵貼上並淨化、PWA 分享目標與 iOS 捷徑。
- **GitHub 儲存庫**：`https://github.com/qw181112/stillread`
- **正式公開前端網址（Cloudflare）**：`https://stillread.stillread.workers.dev`（不顯示個人帳號，由 `wrangler.jsonc` 託管 `web/`）
- **備用前端網址（GitHub Pages）**：`https://qw181112.github.io/stillread/`
- **Cloudflare Worker 後端 API 網址**：`https://clean-reader-worker.stillread.workers.dev`

## 核心架構
- **後端 (`worker/`)**：Cloudflare Worker（`clean-reader-worker`，部署須明確帶入 `-c worker/wrangler.toml` 避免被根目錄 `wrangler.jsonc` 覆蓋）
  - 網址清洗：展開 Facebook `l.php` 轉址、移除常見追蹤參數（`fbclid`、`utm_*` 等）。
  - 主力解析：`linkedom` + `@mozilla/readability`，修正懶載入圖片、相對路徑與常見廣告節點。
  - 備援解析：當 Readability 擷取失敗或正文不足時，自動降級至 `https://r.jina.ai/<url>`（免 API Key）。
  - AI 懶人包（`POST /verify`、`POST /summarize`）：透過 Cloudflare Workers AI 免費版（`[ai] binding = "AI"`，每日 10,000 Neurons 免費額度）生成繁體中文懶人包，搭配 Cloudflare Secret `AI_PASSCODE` 驗證與 24 小時 Edge Cache 防重複扣額。
- **前端 (`web/`)**：純原生 HTML / CSS / JS + PWA `manifest.json`，零前端建置依賴，`localStorage` 儲存偏好、一次性通關密語（支援 `?key=` 自動匯入並清除網址參數）與自動生成懶人包開關；支援首頁「一鍵貼上並淨化」與網址列貼上即淨化；無密語訪客或額度滿時自動降級為「一鍵複製指令去問 Gemini / ChatGPT」。
- **部署 (`/.github/workflows/pages.yml`)**：透過 GitHub Actions 自動只將 `web/` 發佈至 GitHub Pages。

## 版本演進
- **v1.0（2026-12-22）**：專案初始化，建立前後端與 GitHub Pages 自動部署工作流，修正兩處原始草稿貼上語法錯誤（Jina URL 與 `||` 運算子）。
- **v1.1（2026-12-22）**：新增 AI 懶人包功能（Cloudflare Workers AI 免費版 + 24 小時快取 + `AI_PASSCODE` 通關密語一次性輸入 + 一般訪客零額度一鍵複製去問 Gemini / ChatGPT）；移除收藏與清單並新增「一鍵貼上並淨化」、網址列貼上即淨化與「自動展開 AI 懶人包」開關。
- **v1.1.1（2026-12-22）**：修正數位時代等無限捲動新聞站誤抓廣編／推薦文問題，新增多篇 `<article>` 過濾、標題與正文相關性檢查、JSON-LD `articleBody` 救援及短網址跳轉後真實網址清洗。
- **v1.2（2026-12-22）**：全面對齊個人作品集高標準，新增零依賴自動化單元測試（`tests/stillread.test.mjs`）、GitHub Actions CI Quality Gate（`.github/workflows/ci.yml`）、MIT `LICENSE`、Mermaid 系統架構圖與完整專業版 `README.md`。
