# StillRead（清淨閱讀器）專案記憶（SSOT）

## 專案定位
- **名稱**：StillRead / 清淨閱讀器（Clean Reader v1.0）
- **目標**：$0 無伺服器行動與桌面淨化閱讀器，一鍵移除廣告與雜訊、支援三種閱讀主題（深色 / 米白 / 亮白）、字體縮放、本機離線稍後閱讀清單、PWA 分享目標與 iOS 捷徑。
- **GitHub 儲存庫**：`https://github.com/qw181112/stillread`
- **正式公開前端網址（Cloudflare）**：`https://stillread.stillread.workers.dev`（不顯示個人帳號，由 `wrangler.jsonc` 託管 `web/`）
- **備用前端網址（GitHub Pages）**：`https://qw181112.github.io/stillread/`
- **Cloudflare Worker 後端 API 網址**：`https://clean-reader-worker.stillread.workers.dev`

## 核心架構
- **後端 (`worker/`)**：Cloudflare Worker（`clean-reader-worker`）
  - 網址清洗：展開 Facebook `l.php` 轉址、移除常見追蹤參數（`fbclid`、`utm_*` 等）。
  - 主力解析：`linkedom` + `@mozilla/readability`，修正懶載入圖片、相對路徑與常見廣告節點。
  - 備援解析：當 Readability 擷取失敗或正文不足時，自動降級至 `https://r.jina.ai/<url>`（免 API Key）。
- **前端 (`web/`)**：純原生 HTML / CSS / JS + PWA `manifest.json`，零前端建置依賴，`localStorage` 儲存偏好與最多 50 篇離線收藏。
- **部署 (`/.github/workflows/pages.yml`)**：透過 GitHub Actions 自動只將 `web/` 發佈至 GitHub Pages。

## 版本演進
- **v1.0（2026-12-22）**：專案初始化，建立前後端與 GitHub Pages 自動部署工作流，修正兩處原始草稿貼上語法錯誤（Jina URL 與 `||` 運算子）。
