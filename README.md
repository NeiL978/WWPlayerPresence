# WWPlayerPresence

在 Discord 活動卡片顯示 WWPlayer 正在觀看的片名，以及透過 TMDB 配對的海報、年份與電影／影集類型。

這是 **Windows 桌面版 Vencord 自訂外掛**，不是官方收錄外掛，也不能直接從一般版 Vencord 的外掛清單下載。使用者需要建置並安裝自訂 Vencord。原生偵測工具由附帶原始碼在本機編譯，隨外掛呼叫；不需要 Python、手動執行 CMD 或額外常駐橋接程式。

## 功能

- 隨 Discord 載入，每 15 秒讀取 WWPlayer 影片視窗的片名。
- 簡短活動狀態直接顯示片名；完整活動卡片保留 WWPlayer 名稱與海報。
- TMDB 精確名稱配對、海報、年份及類型；同名結果不明確或服務失敗時保留片名。
- 在外掛設定輸入 API Key，可獨立測試、驗證後儲存或移除。
- 金鑰透過 Electron safeStorage 在本機加密，不加入 Vencord 一般設定或雲端同步。
- 無需 Emby 管理員權限，不讀取 Emby 帳號、密碼或伺服器金鑰。

## 需求

- Windows 10/11 桌面版 Discord、WWPlayer（已實測 1.3.28）。
- [Git](https://git-scm.com/)、[Node.js](https://nodejs.org/)（依 Vencord 要求，目前至少 22）及 [pnpm](https://pnpm.io/installation)。
- Vencord 原始碼及 Windows .NET Framework 4 C# compiler，通常已內建於 Windows。
- 想顯示海報時，需準備自己的 [TMDB API Key](https://www.themoviedb.org/settings/api)。目前接受 32 位 API Key，不接受 API Read Access Token。

## 安裝

先下載／解壓本專案，或使用 Git：

```powershell
git clone https://github.com/NeiL978/WWPlayerPresence.git
git clone https://github.com/Vendicated/Vencord.git
```

在這兩個資料夾的上層執行：

```powershell
& .\WWPlayerPresence\scripts\build.ps1 -VencordPath .\Vencord
```

腳本會將外掛加入 `src/userplugins/wwplayerPresence`、從 C# 原始碼編譯 `wwplayer-probe.exe` 至 Vencord 的 `dist`，並使用 Vencord 指定的 pnpm 版本安裝依賴、執行型別檢查及建置。既有同名外掛會先備份；不會改動其他外掛或讀取你的金鑰。它不會自行關閉 Discord。

如果 Windows 因下載來源標記而阻擋執行，請先審閱腳本；也可依照下面的手動安裝步驟操作，不需要變更全域執行原則。

建置完成後，**執行腳本印出的 `pnpm ... inject` 指令**，在 Vencord 官方安裝器內選擇你的 Discord，完成後完整退出 Discord（包含系統匣），再啟動。

接著到 **Discord → 使用者設定 → Vencord → Plugins**，搜尋 `WWPlayerPresence` 並開啟，點齒輪：

1. 貼上你自己的 TMDB API Key。輸入欄會遮蔽內容。
2. 按 **測試 API**，確認認證成功；此按鈕不會儲存輸入。
3. 按 **儲存並驗證**。認證成功後才加密儲存；失敗不覆蓋舊金鑰。
4. 播放 WWPlayer 影片，約 15 秒後到 Discord 個人資料的「動態」查看卡片。

輸入欄留白時，「測試 API」會測試本機已儲存金鑰，不會將它回填到輸入欄。移除金鑰後仍可顯示片名。

### 手動建置

1. 將 `src/wwplayerPresence` 整個資料夾放到 Vencord 的 `src/userplugins/wwplayerPresence`。
2. 使用 .NET Framework 的 `csc.exe` 編譯 `native/WWPlayerProbe.cs`，參照 `System.Web.Extensions.dll`，輸出 `wwplayer-probe.exe` 至 Vencord 的 `dist`。
3. 依 [Vencord 自訂安裝文件](https://docs.vencord.dev/installing/)安裝依賴並建置：`pnpm build --disable-updater`，再執行 `pnpm inject`。
4. 保留 `wwplayer-probe.exe` 與 `patcher.js` 在同一個 `dist` 資料夾，完整重啟 Discord。

請勿將偵測工具放到 Discord.exe 旁；它應與 **Vencord 的 patcher.js** 放在一起。

## Application ID

預設使用共用 WWPlayer Application ID；它是公開識別碼，不是憑證。想自訂名稱或圖示，可以在 [Discord Developer Portal](https://discord.com/developers/applications) 建立自己的應用程式，修改外掛內 Application ID，並上傳名為 `wwplayer-icon` 的 Rich Presence 圖片。使用自己的應用程式時，卡片名稱文字目前仍是 WWPlayer。

## 資料與隱私

- 原生工具只列舉 `WWPlayer.exe` 的影片子視窗標題；不讀取影片檔案、Emby 登入資訊或網路封包。
- 啟用 TMDB 時，片名會送到 TMDB 搜尋，API Key 只用於 TMDB 認證。
- Discord 會收到片名、海報網址及作品資訊；分享對象依你的 Discord 活動分享設定。
- 憑證儲存於 Vencord 資料目錄的 `wwplayer-presence.json`（一般為 `%APPDATA%\Vencord`）。不要提交／分享這個檔案，**即使內容已加密**。
- Windows 加密保護不防禦同一登入使用者身分下的惡意程式。換電腦或重灌後應重新填入金鑰。
- 此 repository 不包含任何使用者金鑰、個人設定、帳號檔案或加密憑證。

## 限制與維護

- 只支援 Windows 桌面版，瀏覽器版 Discord 不適用。
- 目前只有片名／海報／年份／類型；沒有集數、播放進度或暫停偵測。暫停時影片視窗仍在，會保留片名。
- 同時偵測到多個不同片名時不顯示，避免猜錯；若未來 WWPlayer 改變視窗結構，需要調整偵測器。
- TMDB 繁簡譯名或同名作品可能無法配對；此時會退回片名卡片，不猜測第一筆搜尋結果。
- Vencord／Discord 更新可能改變內部 API，需要重新建置或修正外掛。腳本停用 Vencord 自動更新器以免官方版本覆蓋自訂外掛；請定期手動更新、重新建置及驗證。
- 完整關閉影片、快速切片與多視窗情境尚未全面實測。
- 已於 WWPlayer 1.3.28、Discord 1.0.9275、Vencord commit `39263b0` 驗證片名、TMDB 海報、金鑰加密遷移及 UI API 認證測試。這不代表所有未來版本都相容。

## 開發測試

安裝 Vencord 開發依賴後，在本專案資料夾執行：

```powershell
node .\tests\credentials.mjs ..\Vencord
```

此測試只使用假金鑰、假儲存提供者及模擬網路，不會讀取正式憑證。Electron 真實加密與 Discord 活動顯示須在安裝後實測。

## 授權與來源

[GPL-3.0-or-later](LICENSE)。此專案使用 Codex 協助開發與測試，未經 Vencord、WWPlayer、Discord 或 TMDB 官方背書。

資料及圖片來源 TMDB。This product uses the TMDB API but is not endorsed or certified by TMDB.

