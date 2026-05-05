# 植選 Plantology · AI 客服小知

電商 AI 客服 Prototype — Next.js 14 + Anthropic Claude + Vercel 部署

---

## 🚀 本地測試

```bash
# 1. 安裝依賴
npm install

# 2. 設定環境變數
cp .env.example .env.local
# 編輯 .env.local,填入你的 ANTHROPIC_API_KEY

# 3. 啟動開發伺服器
npm run dev
```

開啟 http://localhost:3000 即可看到聊天介面。

---

## 📦 部署到 GitHub + Vercel(完整 5 分鐘流程)

### 第一步:推上 GitHub

在這個資料夾下執行:

```bash
git init
git add .
git commit -m "feat: initial commit - plantology AI chatbot"
git branch -M main

# 到 https://github.com/new 建立一個新的 repo(不要勾 README)
# 然後執行(把 YOUR_USERNAME 與 YOUR_REPO 換成你的):
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

### 第二步:取得 Anthropic API Key

1. 到 https://console.anthropic.com 登入或註冊
2. 進入 **Settings → API Keys**
3. 點 **Create Key**,複製產生的 `sk-ant-xxx...`(只會顯示一次)
4. 確認帳號有 credits(新帳號通常會有試用額度)

### 第三步:部署到 Vercel

1. 到 https://vercel.com 用 GitHub 登入
2. 點 **Add New → Project**
3. 選擇剛剛推上去的 repo,點 **Import**
4. 在 **Environment Variables** 區塊加入:
   - **Name**: `ANTHROPIC_API_KEY`
   - **Value**: `sk-ant-xxx...`(剛剛複製的)
5. 其他設定保持預設,點 **Deploy**
6. 約 1–2 分鐘後會拿到正式網址,例如 `https://plantology-bot.vercel.app`

### 第四步:驗證

打開 Vercel 給的網址,試著傳訊息。如果回應正常,部署完成 ✅

---

## 🏗️ 專案架構

```
plantology-bot/
├── app/
│   ├── api/chat/route.ts    ← 後端 API(API key 在這裡,絕不外洩)
│   ├── page.tsx              ← 聊天主介面
│   ├── layout.tsx            ← Root layout
│   └── globals.css           ← Tailwind + 全域樣式
├── lib/
│   └── knowledge.ts          ← 商品資料庫 + FAQ
├── .env.example              ← 環境變數範本
├── package.json
├── tsconfig.json
├── tailwind.config.js
└── next.config.js
```

### 為什麼需要 `/api/chat/route.ts`?

原本的 prototype 直接在瀏覽器呼叫 `api.anthropic.com`,這在正式站會出問題:

1. **API key 暴露** — 任何人按 F12 看 network 都能偷你的金鑰,被刷爆 quota
2. **CORS 限制** — Anthropic API 不允許瀏覽器直接呼叫
3. **無法控管** — 沒辦法做 rate limit、log、審計

所以正式版改成:**瀏覽器 → 我們的 `/api/chat` → Anthropic**。
API key 存在 Vercel 的環境變數裡,只在伺服器端使用。

---

## 🔧 後續優化

| 優先 | 項目 | 說明 |
|---|---|---|
| 🔴 高 | Rate Limiting | 加 Upstash Redis 防止 API 被濫用 |
| 🔴 高 | 對話 log 持久化 | 接 Postgres / Vercel KV 儲存 ticket |
| 🟡 中 | Streaming 回應 | 改用 SSE 讓「首字延遲」< 1 秒 |
| 🟡 中 | 真實 RAG | 商品/FAQ 改存 vector DB(pgvector) |
| 🟢 低 | 多語系 | i18n(英文/日文買家) |
| 🟢 低 | 後台 dashboard | 給客服主管看標籤統計、轉接率 |

---

## 💰 成本參考

- Vercel Hobby plan:**免費**(個人專案、demo 完全夠用)
- Anthropic API:Claude Sonnet 約 **$3 / 百萬 input tokens**、**$15 / 百萬 output tokens**
- 每次對話約 1.5K tokens,1000 次對話約 **$4–6 美金**

正式上線前建議在 Anthropic console 設定 **monthly spend limit** 避免意外超支。
