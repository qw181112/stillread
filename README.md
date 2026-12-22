# StillRead（清淨閱讀器 Clean Reader v1.0）

零伺服器、100% 免費的網頁淨化閱讀器（Cloudflare Workers + Static Assets PWA）。

- **線上體驗**：https://stillread.stillread.workers.dev

## 功能特色
- **雙層正文擷取**：主力採用 Mozilla Readability + LinkeDOM 解析，失敗時自動降級至 `r.jina.ai` 備援。
- **追蹤參數淨化**：自動移除 `utm_*`、`fbclid`、`gclid` 等追蹤參數並還原 Facebook 轉址。
- **舒適閱讀體驗**：支援深色 / 米白 / 亮白三種主題、字體大小調整、本機離線稍後閱讀清單（最多 50 篇）。
- **行動端整合**：支援 PWA Share Target、iOS 捷徑與桌面瀏覽器書籤小工具。

## 3 行快速啟動（自行部署）
```bash
cd worker && npm install && npx wrangler deploy
# 將輸出的 *.workers.dev 網址填入 web/index.html 的 WORKER_URL
# 將專案推至 GitHub 並於 Settings -> Pages 選擇 GitHub Actions 即可上線
```
