# StillRead（清淨閱讀器）專案協作規範

## 1. 核心紀律
- **先討論再動手**：修改架構、UI、Worker 解析邏輯或部署設定前，先說明計畫與影響範圍，待使用者明確同意後再執行。
- **100% 免費與無伺服器原則**：維持 Cloudflare Workers 免費版 + GitHub Pages 靜態託管 + 免費備援（`r.jina.ai`），絕不引入付費或綁卡依賴。
- **單一真相來源（SSOT）**：任何架構變更、版本升級或踩坑紀錄須同步更新 `PROJECT_MEMORY.md` 與 `README.md`。

## 2. 開發與驗證清單
- 修改 `worker/worker.js` 後須通過語法檢查（`node --check worker/worker.js`）與實際端點測試。
- 修改 `web/index.html` 後須確認內嵌腳本無語法錯誤且 `WORKER_URL` 正確指向已部署端點。
- Windows 環境若 PowerShell 限制 `.ps1` 執行，改用 `npm.cmd` / `npx.cmd`。

## 3. 收工結案檢查
1. 語法與端點測試全綠燈。
2. `git status` 乾淨，確認無私密金鑰、`node_modules/` 或 `.wrangler/` 外洩。
3. `PROJECT_MEMORY.md` 與 `README.md` 已與最新狀態同步。
4. 確認是否透過 `conversations` 技能執行無縫換窗。
