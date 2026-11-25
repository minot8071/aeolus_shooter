# 狂風特攻隊 (Aeolus) — 2D Top-Down Tactical Shooter

採用 **Client-Server 分離權威模擬架構 (Authoritative Simulation)** 的 2D 鳥瞰戰術射擊遊戲，支援單人戰役、**多人合作戰役闖關 (Co-op Campaign)**、無盡波次生存與 PvP 對戰。包含 **全武器距離傷害衰減**、**手榴彈牆面物理反彈** 與 **三段式警戒視野 AI**。

## 多人連線 / 合作闖關 (Co-op Campaign) 開啟方式
1. 安裝 Node.js 22+ 後於專案目錄執行：`npm start`（監聽 `http://localhost:3000` 與 `ws://localhost:3000/ws`）。
2. 同區網或透過 Cloudflare Tunnel / Render 等平台開放給朋友連線，各自在網頁大廳選擇「多人連線 / 競技場」→ 模式選「合作戰役闖關 (Co-op Campaign)」、連線選「WebSocket 多人連線伺服器」、輸入相同房號（如 `room-1`）即可組隊共闖戰役關卡！

## 快速開始

### 方式 A：啟動多人伺服器（同時提供網頁版 + WebSocket）
```bash
npm start
# 預設監聽 http://localhost:3000 與 ws://localhost:3000/ws
# 開兩個瀏覽器分頁，進入「多人連線 / 競技場」選擇 WebSocket 模式即可雙人即時對戰
```

### 方式 B：免安裝伺服器，直接單檔開玩
直接用瀏覽器打開 `dist/standalone.html` 即可進行單機戰役與 AI 競技模擬。

### 測試與打包指令
```bash
# 執行自動化驗證（測試全部 7 張地圖、18 把武器與雙客戶端 WebSocket 即時房間同步）
npm test

# 將 src/ 與 styles/ 重新打包成單檔 dist/standalone.html 並以 Node VM 檢查語法
npm run build:artifact
```

---

## 專案目錄結構（Vibe Coding 交接指南）

```text
endless-war/
├── index.html                  # 主頁面（戰前整備選單、戰鬥 Canvas、底部 HUD 與彈窗）
├── package.json                # 專案設定與腳本（零外部依賴，純 ESM）
├── styles/
│   └── main.css                # 復古軍綠戰術介面樣式（Vanilla CSS）
├── src/
│   ├── shared/                 # 【前後端共用】無 DOM 依賴的權威遊戲邏輯
│   │   ├── constants.js        # TICK_RATE(60Hz)、隊伍、模式、掩體類型、軍階表
│   │   ├── weapons.js          # 18 把武器數值定義（1 主武 / 2 副武 / 3 投擲 / 4 重武）
│   │   ├── maps.js             # 三大戰役 6 關 + 多人對稱競技場地圖配置
│   │   └── simulation.js       # GameWorld 核心引擎（碰撞、彈道、爆炸破壞、AI、快照）
│   └── client/                 # 【瀏覽器前端】畫面、音效、輸入與傳輸
│       ├── main.js             # 主迴圈、IME-safe 鍵盤/滑鼠輸入收集、模式啟動
│       ├── transport.js        # 統一傳輸介面：LocalTransport & WebSocketTransport
│       ├── renderer.js         # 2D Canvas 繪製、永久血跡/焦痕圖層、動態準星、武器側視圖
│       ├── ui.js               # 選單切換、裝備庫操作、戰鬥 HUD 與結算視窗
│       ├── audio.js            # 純 Web Audio API 程序化槍聲/爆炸/電擊音效
│       └── storage.js          # localStorage 存檔（支援沙盒環境記憶體降級）
├── server/
│   └── index.js                # 零依賴 Node.js HTTP + RFC-6455 WebSocket 多人房間伺服器
├── scripts/
│   ├── build-artifact.mjs      # 打包單檔 dist/standalone.html 腳本
│   └── test-multiplayer.mjs    # 自動化模擬與雙人 WebSocket 測試
└── dist/
    └── standalone.html         # 已打包好的單檔免伺服器可玩版本
```

---

## 操作說明
- `W A S D`（或方向鍵）：八方向平面移動（使用 `event.code`，中文注音輸入法下不卡鍵）
- `滑鼠移動 + 左鍵`：360° 瞄準與射擊（游標旁顯示即時彈藥與換彈進度）
- `1 / 2 / 3 / 4`（或滾輪）：切換 主武器 / 副武器 / 投擲物 / 重武特戰
- `R`：裝填彈匣
- `滑鼠右鍵` 或 `G`：免切槍快速越牆投擲手榴彈
- `Space`：戰術翻滾閃避

## 後續擴充方向建議
- **多人連線進階**：加入公開房間列表大廳（`/api/rooms`）、房間密碼、客戶端移動預測與伺服器回滾（Client-side Prediction & Reconciliation）。
- **玩法擴充**：可駕駛載具／機槍塔、更多武器配件或自訂地圖編輯器（直接輸出 `src/shared/maps.js` 格式）。
- **雲端部署**：`server/index.js` 直接監聽 `process.env.PORT`，可直接部署到 Railway、Render、Fly.io 等支援 WebSocket 的 Node.js 平台。
