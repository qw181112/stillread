# StillRead（清淨閱讀器 Clean Reader v1.1）

零伺服器、100% 免費的網頁淨化閱讀器（Cloudflare Workers + Static Assets PWA）。

- **線上體驗**：https://stillread.stillread.workers.dev

## 功能特色
- **雙層正文擷取**：主力採用 Mozilla Readability + LinkeDOM 解析，失敗時自動降級至 `r.jina.ai` 備援。
- **追蹤參數淨化**：自動移除 `utm_*`、`fbclid`、`gclid` 等追蹤參數並還原 Facebook 轉址。
- **AI 懶人包（免費＋額度保護）**：支援一次性輸入通關密語解鎖 Cloudflare Workers AI 免費站內摘要（內建 24 小時快取），一般訪客可一鍵複製指令前往 Gemini / ChatGPT 提問，不消耗站主額度。
- **舒適閱讀體驗**：支援深色 / 米白 / 亮白三種主題、字體大小調整、首頁一鍵貼上並淨化、貼上即淨化與自動展開 AI 懶人包開關。
- **行動端整合**：支援 PWA Share Target、iOS 捷徑與桌面瀏覽器書籤小工具。

## 3 行快速啟動（自行部署）
```bash
cd worker && npm install && npx wrangler deploy
# 將輸出的 *.workers.dev 網址填入 web/index.html 的 WORKER_URL
# 將專案推至 GitHub 並於 Settings -> Pages 選擇 GitHub Actions 即可上線
```
