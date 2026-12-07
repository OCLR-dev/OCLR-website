# 繁體中文（台灣）用語檢視與修改方案

產出時間：2026-12-07（Asia/Taipei）。範圍：`messages/en`、`messages/zh-Hans`、`messages/zh-Hant` 全部 6,469 個訊息鍵。

## 執行狀態（2026-12-07）

- 已套用：P1 #1–#38、#44、#45、#47，追加 #48（工作台 → 工作臺）；P2 #39、#40、#42、#43，以及「不只是換詞」的句子級修正；本次變更 729 個值（工作樹另含上一輪 grade → 評價 1 處，合計 730）。
- 未套用：P2 #41（當前 → 目前）與 P1 #46（已禁用／禁用 FM → 停用）。僅涉及這些項目的欄位保持原樣；同時涉及其他問題的欄位只套用其他項目。
- 維持：#718 的「審核」、Replayer 角色名「打圖錄像」、Ban 義「禁用圖譜」（只把「譜面」改「圖譜」，保留「禁用」）、功能停用義的「已禁用／禁用 FM」。
- 工作臺：全站統一為「工作臺」（原「工作台」4 處已改）。

## 方法與限制

- 以英文原文與簡體中文確認語意，逐詞比對繁體中文；再以 osu-web `resources/lang/zh-tw`、教育部標準字形與站內既有用法（例如已使用「載入」「儲存」「工作階段」「唯讀」）作為依據。
- 這是用語與一致性檢視，不是逐句重寫。表中每一列都是可直接套用的字串替換；替換不會改動 ICU 參數（`{value0}`、`{count}` 等）。
- 原始方案涵蓋 769 個欄位；連同追加的 #48，本次套用 729 個（未套用 #41、#46）。同一欄位若同時涉及多個問題，只列一次，並在「問題」欄標出所有編號。
- 未逐一改寫語氣、敬稱（你／您）與句法；這些不屬於詞彙語意錯誤。

## 既有主辦方決定與衝突

- **#718（2026-11-02）**：主辦方選定 review 與 audit 一律用「審核」。因此本表把「審計」與殘留的「稽核」統一改為「審核」，不採用資安圈更常見的「稽核」。若要以「稽核」區分審核與稽核，需先覆蓋 #718 並更新 `docs/localization.md`。
- **#761（2026-11-03）**：主辦方選定「核對」與「審核」，本表不動這些字串。
- **2026-10-29 角色名稱**：`Replayer → 打圖錄像` 已由主辦方確認，本表保留這 2 個角色名稱；其餘 VOD／recording 的「錄像」才改為「錄影」。若角色名稱也要改，需同步更新 `docs/localization.md`。
- **術語表**：`Mappool → 圖池`、`Mappooler → 選圖`、`Player pool → 選手池` 不動。

## 摘要

| 編號 | 級別 | 現譯 | 建議 | 受影響欄位 | 依據 |
|---:|:---:|---|---|---:|---|
| 1 | P1 | 回放 | 重播 | 71 | osu-web zh-TW：replay = 重播 |
| 2 | P1 | 保存 | 儲存 | 70 | osu-web zh-TW：save = 儲存 |
| 3 | P1 | 批准 | 核准 | 90 | osu-web zh-TW：approve = 核准 |
| 4 | P1 | 審計／稽核 | 審核 | 17 | #718：主辦方選定 review 與 audit 一律用「審核」 |
| 5 | P1 | 數據 | 資料 | 7 | osu-web zh-TW：data = 資料 |
| 6 | P1 | 用戶／用戶名 | 使用者／使用者名稱 | 3 | osu-web zh-TW：user = 使用者 |
| 7 | P1 | 窗口 | 視窗 | 2 | osu-web zh-TW：window = 視窗 |
| 8 | P1 | 令牌 | 權杖 | 1 | OAuth：access token = 存取權杖；refresh token = 更新權杖 |
| 9 | P1 | 加載 | 載入 | 3 | osu-web zh-TW：load = 載入 |
| 10 | P1 | 創建 | 建立 | 4 | osu-web zh-TW：create = 建立 |
| 11 | P1 | 添加 | 新增 | 4 | osu-web zh-TW：add = 新增 |
| 12 | P1 | 自定義 | 自訂 | 2 | osu-web zh-TW：custom = 自訂 |
| 13 | P1 | 發送 | 傳送 | 12 | osu-web zh-TW：send = 傳送 |
| 14 | P1 | 主頁 | 首頁／個人頁面／賽事資訊頁 | 6 | osu-web zh-TW：home = 首頁；profile = 個人頁面 |
| 15 | P1 | 點擊 | 點選 | 12 | osu-web zh-TW：click = 點選（Tapping 保留點擊） |
| 16 | P1 | 選中 | 選取 | 5 | 台灣 UI 慣用「選取」 |
| 17 | P1 | 滾動 | 捲動 | 5 | 台灣 UI 慣用「捲動」 |
| 18 | P1 | 剪貼板 | 剪貼簿 | 1 | osu-web zh-TW：clipboard = 剪貼簿 |
| 19 | P1 | 刷新 | 重新整理 | 7 | osu-web zh-TW：refresh = 重新整理 |
| 20 | P1 | 重置 | 重設 | 7 | osu-web zh-TW：reset = 重設 |
| 21 | P1 | 設置 | 設定 | 15 | osu-web zh-TW：settings = 設定 |
| 22 | P1 | 許可權 | 權限 | 14 | osu-web zh-TW：permission = 權限 |
| 23 | P1 | 錄像 | 錄影 | 17 | 台灣慣用 recording = 錄影（Replayer 角色名除外） |
| 24 | P1 | 訪問 | 存取／查看／查閱 | 8 | osu-web zh-TW：access = 存取 |
| 25 | P1 | 會話 | 工作階段 | 10 | osu-web zh-TW：session = 工作階段 |
| 26 | P1 | 實時 | 即時 | 6 | 台灣慣用 real-time = 即時 |
| 27 | P1 | 舉報 | 檢舉 | 1 | osu-web zh-TW：report = 檢舉 |
| 28 | P1 | 標籤頁 | 分頁 | 2 | osu-web zh-TW：tab = 分頁 |
| 29 | P1 | 控制檯 | 控制台 | 9 | osu-web zh-TW：dashboard = 控制台 |
| 30 | P1 | 賬戶 | 帳號 | 9 | osu-web zh-TW：account = 帳號 |
| 31 | P1 | 只讀 | 唯讀 | 1 | 台灣慣用 read-only = 唯讀 |
| 32 | P1 | 響應 | 回應 | 5 | 台灣慣用 response = 回應 |
| 33 | P1 | 獲取 | 取得 | 8 | 台灣慣用 get = 取得 |
| 34 | P1 | 批准併發布 | 批准並發布 | 4 | 錯字：並列、並且 |
| 35 | P1 | 爲 | 為 | 6 | 台灣標準字形 |
| 36 | P1 | 啓 | 啟 | 1 | 台灣標準字形 |
| 37 | P1 | 占用／占比 | 佔用／佔比 | 3 | 台灣標準字形（占星不動） |
| 38 | P1 | 發佈 | 發布 | 2 | 站內一致性；台灣標準為發布 |
| 39 | P2 | 身份 | 身分 | 34 | osu-web zh-TW：身分 11 次、身份 1 次 |
| 40 | P2 | 公佈 | 公布 | 12 | 教育部標準 |
| 41 | P2 | 當前 | 目前 | 49（未套用） | 站內目前 114 次，統一較自然 |
| 42 | P2 | 譜面 | 圖譜 | 307 | osu-web zh-TW：beatmap = 圖譜 |
| 43 | P2 | 平均水平 | 平均水準 | 1 | 水平捲動／水平翻轉保留 |
| 44 | P1 | 運營 | 營運 | 1 | 台灣慣用 operate = 營運 |
| 45 | P1 | 手把 | 把手 | 1 | 台灣 UI 慣用 drag handle = 拖曳把手 |
| 46 | P1 | 已禁用／禁用 FM | 已停用／停用 FM | 3（未套用） | osu-web zh-TW：disabled = 停用 |
| 47 | P1 | 組委會 | 主辦方 | 1 | 站內已用「主辦方」20 次 |
| 48 | P1 | 工作台 | 工作臺 | 4 | 站內以「工作臺」為主（20 對 4） |

## 逐欄位修改清單

編號為連續流水號；「問題」欄對應上方摘要編號。本次已套用除 #41、#46 以外的項目；僅涉及 #41 或 #46 的列未套用。工作台 → 工作臺的 4 列見文末追加表。

### account.json（13）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 1 | `m27f9749e197e` | Sign in securely with your existing osu! account. | 使用現有 osu! 賬戶安全登入。 | 使用現有 osu! 帳號安全登入。 | 30 |
| 2 | `m367a1b00695e` | Player dashboard | 選手控制檯 | 選手控制台 | 29 |
| 3 | `m3d05b9d8ca46` | Essential sign-in sessions expire after seven days. Language and appearance preferences last up to one year. Avatars and beatmap covers load from osu! image services. We use no advertising or analytics cookies. | 登入所需的工作階段在七天後到期，語言及外觀偏好最多保存一年。頭像和圖譜封面由 osu! 圖片服務提供。我們不使用廣告或分析 Cookie。 | 登入所需的工作階段在七天後到期，語言及外觀偏好最多保留一年。頭像和圖譜封面由 osu! 圖片服務提供。我們不使用廣告或分析 Cookie。 | 2 |
| 4 | `m84390e5c0bd7` | You can publish a QQ number and link your Discord account from the dashboard. Anyone who can view your OCLR profile can see these contacts. Clear QQ or unlink Discord in the dashboard to remove them. Contact details from applications stay private. | 你可以在選手控制檯公開 QQ 號碼並綁定 Discord 帳號。能查看你 OCLR 個人頁的人都能看到這些聯絡方式。要移除它們，請在控制檯清空並儲存 QQ，或解除 Discord 綁定。報名表中的聯絡方式仍然保密。 | 你可以在選手控制台公開 QQ 號碼並綁定 Discord 帳號。能查看你 OCLR 個人頁的人都能看到這些聯絡方式。要移除它們，請在控制台清空並儲存 QQ，或解除 Discord 綁定。報名表中的聯絡方式仍然保密。 | 29 |
| 5 | `m90171ace38bb` | Your identity and tournament applications, in one place. | 在此檢視你的身份和賽事報名。 | 在此檢視你的身分和賽事報名。 | 39 |
| 6 | `m95385e2e2b67` | One account. Your stage. | 一個賬戶，你的舞臺。 | 一個帳號，你的舞臺。 | 30 |
| 7 | `mb82b7b2f1815` | We store your osu! ID, display name, a login session and tournament applications (answers, acknowledgments, status and dates). We never receive your osu! password or keep OAuth tokens. | 我們保存你的 osu! ID、顯示名稱、登入工作階段及賽事報名資料（回答、確認紀錄、狀態和日期）。我們不會取得你的 osu! 密碼，也不會保留 OAuth 權杖。 | 我們儲存你的 osu! ID、顯示名稱、登入工作階段及賽事報名資料（回答、確認紀錄、狀態和日期）。我們不會取得你的 osu! 密碼，也不會保留 OAuth 權杖。 | 2 |
| 8 | `mf31b5ef6ae63` | osu! identity | osu! 身份 | osu! 身分 | 39 |
| 9 | `mf5544d4f984d` | Public contact details have not been announced. | 尚未公佈公開聯絡方式。 | 尚未公布公開聯絡方式。 | 40 |
| 10 | `mf8f9b70c49df` | OSU! IDENTITY | osu! 身份 | osu! 身分 | 39 |
| 11 | `mfbe8030a7c0a` | You have no applications yet. Browse the tournaments and apply individually when registration is open. | 你尚未報名。請瀏覽賽事，並在報名開放時以個人身份申請。 | 你尚未報名。請瀏覽賽事，並在報名開放時以個人身分申請。 | 39 |
| 12 | `mfc0e295981a1` | YOUR OCLR IDENTITY | 你的 OCLR 身份 | 你的 OCLR 身分 | 39 |
| 13 | `mfd43efa1a8b4` | osu! identity could not be retrieved. | 無法獲取 osu! 身份。 | 無法取得 osu! 身分。 | 33, 39 |

### admin.json（15）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 14 | `m10afa98480f2` | Reset filters | 重置篩選 | 重設篩選 | 20 |
| 15 | `m1d3bbe0c68f6` | Removed account | 已移除賬戶 | 已移除帳號 | 30 |
| 16 | `m2b1cc805d8a2` | Beatmap backgrounds | 譜面背景 | 圖譜背景 | 42 |
| 17 | `m3baa805abe3c` | All backgrounds will refresh on their next view. | 所有譜面背景將在下次顯示時更新。 | 所有圖譜背景將在下次顯示時更新。 | 42 |
| 18 | `m6777dd46d2f2` | This tournament is outside your audit scope. | 此賽事不在你的審計許可權範圍內。 | 此賽事不在你的審核權限範圍內。 | 4, 22 |
| 19 | `m6b0fa02ae3c5` | System / removed account | 系統 / 已移除賬戶 | 系統 / 已移除帳號 | 30 |
| 20 | `m6b22f029f036` | No matching audit events. | 沒有符合條件的審計事件。 | 沒有符合條件的審核事件。 | 4 |
| 21 | `m84394472a244` | Essential cookies secure sign-in and sessions, which expire after seven days. Avatars and beatmap covers load from osu! image services. We use no advertising or analytics cookies. | 必要 Cookie 用於保護登入和會話，會話在七天後到期。頭像和譜面封面從 osu! 圖片服務載入。我們不使用廣告或分析 Cookie。 | 必要 Cookie 用於保護登入和工作階段，工作階段在七天後到期。頭像和圖譜封面從 osu! 圖片服務載入。我們不使用廣告或分析 Cookie。 | 25, 42 |
| 22 | `ma17e001b5784` | Audit modules | 審計模組 | 審核模組 | 4 |
| 23 | `mcb3ae0cb1f5c` | Accessible tournaments | 可訪問的賽事 | 可查看的賽事 | 24 |
| 24 | `mcc672a8a17a0` | Audit events | 審計事件 | 審核事件 | 4 |
| 25 | `md2bc03dfa0ad` | Reset audit filters | 重置審計篩選 | 重設審核篩選 | 4, 20 |
| 26 | `md757f486882d` | Audit pages | 審計日誌分頁 | 審核日誌分頁 | 4 |
| 27 | `me4d36f9a4e22` | Audit log | 審計日誌 | 審核日誌 | 4 |
| 28 | `mf2df544c3611` | Check the audit filters and UTC date range. | 請檢查審計篩選和 UTC 日期範圍。 | 請檢查審核篩選和 UTC 日期範圍。 | 4 |

### archive.json（11）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 29 | `m119e66d117ae` | Maps | 譜面 | 圖譜 | 42 |
| 30 | `m38c714db904e` | No maps match these filters. | 沒有符合篩選條件的譜面。 | 沒有符合篩選條件的圖譜。 | 42 |
| 31 | `m3ccef73dd534` | Approve these saved historical match scores. Published editions show the approved results immediately; source games are preserved. | 核准這些已保存的歷史對局比分。已公開賽事會立即顯示核准賽果，原始逐局資料予以保留。 | 核准這些已儲存的歷史對局比分。已公開賽事會立即顯示核准賽果，原始逐局資料予以保留。 | 2 |
| 32 | `m544ca0af50de` | Click a column header to sort | 點擊欄位標題可直接切換排序 | 點選欄位標題可直接切換排序 | 15 |
| 33 | `m71be0a0bc2a5` | Beatmap is outside the selected mappool. | 譜面不在所選圖池中。 | 圖譜不在所選圖池中。 | 42 |
| 34 | `ma3ac819f75cb` | Tied maps require review. | 平分譜面需要審核。 | 平分圖譜需要審核。 | 42 |
| 35 | `ma9a95e3e7586` | Save this confirmed exchange. Published statistics are retained only when every published play is revalidated unchanged. Other games still require review. | 保存這次已確認的交換。僅在逐筆重新驗證已發布成績且內容未變後保留現有統計發布。其他遊戲仍需審核。 | 儲存這次已確認的交換。僅在逐筆重新驗證已發布成績且內容未變後保留現有統計發布。其他遊戲仍需審核。 | 2 |
| 36 | `mbbcebb29b9ce` | {shown} / {total} maps | {shown} / {total} 張譜面 | {shown} / {total} 張圖譜 | 42 |
| 37 | `mc5f2c583c867` | Title, mapper, slot or beatmap ID | 標題、譜師、槽位或譜面 ID | 標題、譜師、槽位或圖譜 ID | 42 |
| 38 | `md27a32ab4c46` | Record only an organizer-confirmed legal substitute. Draft Tier and replaced player remain unknown; no account or permission is created. | 僅記錄主辦方已確認的合法替補。選秀 Tier 及被替換選手保持未知；不會建立賬戶或授予權限。 | 僅記錄主辦方已確認的合法替補。選秀 Tier 及被替換選手保持未知；不會建立帳號或授予權限。 | 30 |
| 39 | `med7ab2d137c1` | Historical username | 歷史用戶名 | 歷史使用者名稱 | 6 |

### awards.json（7）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 40 | `m1c06c0997ac5` | This award week still has fixtures awaiting approved published game data. | 本週仍有比賽等待批准並發布有效計分資料。 | 本週仍有比賽等待核准並發布有效計分資料。 | 3 |
| 41 | `m5b2caea06fb5` | One approved scored game is one appearance. Weekly performance is YumuRating MRA recomputed from all approved games in the configured week, without star weighting. The fixture belongs to its scheduled week. | 一張已批准的計分譜面計為一次出場。每週表現採用該週全部已批准成績重新計算的 YumuRating MRA，不加入星數權重；整場比賽按預定時間歸入對應週。 | 一張已核准的計分圖譜計為一次出場。每週表現採用該週全部已核准成績重新計算的 YumuRating MRA，不加入星數權重；整場比賽按預定時間歸入對應週。 | 3, 42 |
| 42 | `ma093b9ca3035` | Resolve the blocking issues above before approving and publishing. | 請先解決上方阻斷問題，再批准並公開。 | 請先解決上方阻斷問題，再核准並公開。 | 3 |
| 43 | `ma40e2f67ddae` | Approve & publish | 批准並公開 | 核准並公開 | 3 |
| 44 | `ma7ff67e418ac` | One approved scored game is one appearance. Weekly performance is the mean of each player score divided by the highest eligible score in that game. The entire fixture belongs to the week containing its scheduled time. | 每場已批准的計分遊戲計為一次出場。每週表現為選手每場得分除以該場最高有效得分後取平均值。整場比賽按排定時間歸入對應週次。 | 每場已核准的計分遊戲計為一次出場。每週表現為選手每場得分除以該場最高有效得分後取平均值。整場比賽按排定時間歸入對應週次。 | 3 |
| 45 | `mc0ea6d3a0aad` | Review the winner preview and candidate standings before publishing to the public results page. | 確認獲獎預覽與候選排名無誤後，即可批准並公開至公開賽果頁。 | 確認獲獎預覽與候選排名無誤後，即可核准並公開至公開賽果頁。 | 3 |
| 46 | `me993a7aa708b` | Approve and publish this weekly award calculation? | 批准並公開本週獎項計算結果？ | 核准並公開本週獎項計算結果？ | 3 |

### developer.json（2）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 47 | `m86ce574ee90a` | Create short-lived access on the backend with identity:read and the required read scopes. Paste it here once; the local server keeps it only in memory. | 請在後端建立包含 identity:read 與所需讀取範圍的短效授權，並在此貼上一次。本地伺服器只會在記憶體中保存。 | 請在後端建立包含 identity:read 與所需讀取範圍的短效授權，並在此貼上一次。本地伺服器只會在記憶體中儲存。 | 2 |
| 48 | `m9dff215089e0` | Saved osu! profiles | 已保存的 osu! 個人資料 | 已儲存的 osu! 個人資料 | 2 |

### draft.json（36）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 49 | `m015ab63fd3b2` | It is another captain’s turn. | 當前輪到另一位隊長。 | 目前輪到另一位隊長。 | 41 |
| 50 | `m03bca2eb3002` | No beatmaps in this mappool yet. | 這個圖池目前沒有譜面。 | 這個圖池目前沒有圖譜。 | 42 |
| 51 | `m0b0d9f7a33a1` | This can change draft eligibility or release player identities publicly. Review the selected players and approval before confirming. | 此操作可能更改選秀資格或公開選手身份。確認前請核對所選選手和公開許可。 | 此操作可能更改選秀資格或公開選手身分。確認前請核對所選選手和公開許可。 | 39 |
| 52 | `m0dd211c3c3db` | Approve public display of remaining eligible player identities | 批准公開剩餘可選選手身份 | 核准公開剩餘可選選手身分 | 3, 39 |
| 53 | `m1f0aff143b4a` | Current draft turn | 當前選秀輪次 | 目前選秀輪次 | 41 |
| 54 | `m2397c45b93b9` | Captain access for this edition is required. | 需要本屆賽事的隊長許可權。 | 需要本屆賽事的隊長權限。 | 22 |
| 55 | `m39c7f70722e4` | Release this approved draft and start the captain turns. Confirmed picks and turn changes will appear live. Only the active captain can pick. | 公開已批准的選秀並開始隊長選擇。確認的選擇和輪次更改將實時公開。僅當前隊長可以選擇。 | 公開已核准的選秀並開始隊長選擇。確認的選擇和輪次更改將即時公開。僅目前隊長可以選擇。 | 3, 26, 41 |
| 56 | `m494ca78f7374` | Custom | 自定義 | 自訂 | 12 |
| 57 | `m49908f22da0c` | The recording changed. Refresh before saving. | 錄像連結已變更。請重新整理後再儲存。 | 錄影連結已變更。請重新整理後再儲存。 | 23 |
| 58 | `m4d1f2c1cbe90` | No eligible players in this snapshot. | 當前快照沒有可選選手。 | 目前快照沒有可選選手。 | 41 |
| 59 | `m52bf518f2da5` | The turn sequence exceeds an approved team capacity (including the captain). | 選擇順序超過已批准的隊伍人數上限（包含隊長）。 | 選擇順序超過已核准的隊伍人數上限（包含隊長）。 | 3 |
| 60 | `m5cc0506c630c` | Release the current approved captain/team state and committed picks. Remaining pool is shown only when separately approved. This does not create a pick. | 公開當前已批准的隊長、隊伍和已確認的選擇。剩餘選手池須另外批准公開。此操作不會新增選擇。 | 公開目前已核准的隊長、隊伍和已確認的選擇。剩餘選手池須另外核准公開。此操作不會新增選擇。 | 3, 41 |
| 61 | `m695ee29bb938` | Approve and publish all captain/team identities before publishing the draft. | 公開選秀前，請批准並公開所有隊長和隊伍身份。 | 公開選秀前，請核准並公開所有隊長和隊伍身分。 | 3, 39 |
| 62 | `m6bc88ca7b0a4` | No safe last-pick correction is available. | 當前沒有可安全撤銷的最近選擇。 | 目前沒有可安全撤銷的最近選擇。 | 41 |
| 63 | `m6cc14ec638fb` | Send a valid pick with the current turn and revision. | 請提交有效選擇，並使用當前輪次和版本。 | 請提交有效選擇，並使用目前輪次和版本。 | 41 |
| 64 | `m7bd8bf8a7fda` | Draft session is not available. | 選秀會話暫不可用。 | 選秀工作階段暫不可用。 | 25 |
| 65 | `m8091d3c3604a` | Picking is unavailable in the current published state. | 當前公開狀態不可進行選擇。 | 目前公開狀態不可進行選擇。 | 41 |
| 66 | `m85f157a5f3cd` | Watch draft recording | 觀看選秀大會錄像 | 觀看選秀大會錄影 | 23 |
| 67 | `m8c476ea50eaf` | Current eligible players. | 當前可選選手。 | 目前可選選手。 | 41 |
| 68 | `m96e8d259d76a` | Save or reset the captain order before appointing another captain. | 任命另一位隊長前，請先儲存或重置隊長順序。 | 任命另一位隊長前，請先儲存或重設隊長順序。 | 20 |
| 69 | `m97cf7ce375a7` | Return to setup and void confirmed picks. Draft assignments and roster finalization are cleared, and the draft board and team rosters are unpublished. Saved order, registration status, fixtures, match evidence, and audit history are preserved. | 返回設定並作廢已確認的選人。選秀分配及陣容定稿狀態將清除，選秀看板及隊伍陣容將撤回發布。保留已儲存的順序、報名狀態、賽程、對局證據及稽核紀錄。 | 返回設定並作廢已確認的選人。選秀分配及陣容定稿狀態將清除，選秀看板及隊伍陣容將撤回發布。保留已儲存的順序、報名狀態、賽程、對局證據及審核紀錄。 | 4 |
| 70 | `ma15299fd2477` | Sign-in or captain access changed. | 登入狀態或隊長許可權已改變。 | 登入狀態或隊長權限已改變。 | 22 |
| 71 | `ma9bffcbcc485` | CURRENT TURN | 當前輪次 | 目前輪次 | 41 |
| 72 | `mab673bb93157` | Draft revision changed. Refresh the current snapshot. | 選秀狀態已更新。請重新整理當前快照。 | 選秀狀態已更新。請重新整理目前快照。 | 41 |
| 73 | `mb235e51afc89` | This earlier pick was corrected. Follow the current snapshot. | 此先前選擇已更正，請以當前快照為準。 | 此先前選擇已更正，請以目前快照為準。 | 41 |
| 74 | `mb6e9ba945d88` | Finalize and release the draft before saving its recording. | 請先確定陣容並公開選秀，再儲存錄像。 | 請先確定陣容並公開選秀，再儲存錄影。 | 23 |
| 75 | `mc1280b995ea3` | OCLR / LIVE DRAFT | OCLR / 實時選秀 | OCLR / 即時選秀 | 26 |
| 76 | `mc502e05d1c25` | The pick was not accepted. Wait for the current snapshot. | 此選擇未被接受，請等待當前快照。 | 此選擇未被接受，請等待目前快照。 | 41 |
| 77 | `mc5d53b2be75b` | Publish approved captain identities and order | 公開已批准的隊長身份和順序 | 公開已核准的隊長身分和順序 | 3, 39 |
| 78 | `mcb4395eb8a88` | Captain order reset. | 隊長順序已重置。 | 隊長順序已重設。 | 20 |
| 79 | `mcfc98cd42ec6` | Release the approved captain and team identities before starting or resuming the public draft. | 開始或繼續公開選秀前，請先公開已批准的隊長和隊伍身份。 | 開始或繼續公開選秀前，請先公開已核准的隊長和隊伍身分。 | 3, 39 |
| 80 | `md168ab367f8e` | Your session may have expired. Sign in again; captain appointments are managed by the organizer. | 會話可能已過期。請重新登入；隊長任命由主辦方管理。 | 工作階段可能已過期。請重新登入；隊長任命由主辦方管理。 | 25 |
| 81 | `mdb0942a88cc2` | Map note | 譜面筆記 | 圖譜筆記 | 42 |
| 82 | `mdb39d4d0c98d` | Draft recording settings | 選秀大會錄像設定 | 選秀大會錄影設定 | 23 |
| 83 | `me32095779224` | Draft identity integrity requires staff recovery. | 選秀身份資料需要工作人員恢復。 | 選秀身分資料需要工作人員恢復。 | 39 |
| 84 | `mf70610942605` | Current published captain turn | 當前公開的隊長輪次 | 目前公開的隊長輪次 | 41 |

### fixtures.json（11）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 85 | `m274870da8509` | Withdraw the active proposal before amending teams, round, pool or progression. Use result review for score corrections. | 更改隊伍、輪次、圖池或晉級關係前，請撤回當前提案。比分更正請使用結果審核。 | 更改隊伍、輪次、圖池或晉級關係前，請撤回目前提案。比分更正請使用結果審核。 | 41 |
| 86 | `m36fce272cdaa` | First-to series require tied maps to be replayed. | 搶先達到指定勝場的賽制要求平手譜面重賽。 | 搶先達到指定勝場的賽制要求平手圖譜重賽。 | 42 |
| 87 | `m4a8a23cc2695` | Fixture access is required. | 需要此對局的訪問許可權。 | 需要此對局的存取權限。 | 22, 24 |
| 88 | `m77d40f2ee269` | Website IRC bindings and pending commands will be removed. Commands already sent to IRC cannot be recalled. | 將移除網站 IRC 配對與待發指令。已發送到 IRC 的指令無法撤回。 | 將移除網站 IRC 配對與待發指令。已傳送到 IRC 的指令無法撤回。 | 13 |
| 89 | `m7e88776c31b0` | Approved result history protects this fixture's participants, round, pool and progression. Create a replacement fixture; use result review for score corrections. | 已批准的結果歷史保護此對局的參賽隊伍、輪次、圖池和晉級關係。請建立替代對局；比分更正請使用結果審核。 | 已核准的結果歷史保護此對局的參賽隊伍、輪次、圖池和晉級關係。請建立替代對局；比分更正請使用結果審核。 | 3 |
| 90 | `mad3f0c803afd` | This controls fixture visibility. Scores still require a separately approved and published result. | 此項控制對局可見性。比分仍須另外批准並公開結果。 | 此項控制對局可見性。比分仍須另外核准並公開結果。 | 3 |
| 91 | `mb7b6fdee35a6` | Configure approved groups before publication. | 公開前請配置已批准的分組。 | 公開前請配置已核准的分組。 | 3 |
| 92 | `md856df25d11b` | Withdraw the active result through result review before cancelling this fixture. | 取消此對局前，請透過結果審核撤回當前結果。 | 取消此對局前，請透過結果審核撤回目前結果。 | 41 |
| 93 | `mda2b682fff63` | Choose a valid list of referees and the current assignment revision. | 請選擇有效裁判列表，並使用當前分配版本。 | 請選擇有效裁判列表，並使用目前分配版本。 | 41 |
| 94 | `mdbcc6b71123b` | A changed scoring policy needs a new release. Approved result snapshots remain unchanged until a fresh result is reviewed and published. | 計分規則更改須使用新版本。已批准結果的快照將保留，直到新的結果審核併發布。 | 計分規則更改須使用新版本。已核准結果的快照將保留，直到新的結果審核並發布。 | 3, 34 |
| 95 | `mfe843d8c4a99` | Referee assignments changed. Refresh and review the current assignments. | 裁判分配已更改。請重新整理並核對當前分配。 | 裁判分配已更改。請重新整理並核對目前分配。 | 41 |

### legacy.json（29）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 96 | `m02998ec9902a` | We store your osu! ID, display name and a secure login session. We never receive your osu! password or retain your OAuth access and refresh tokens. | 我們儲存你的 osu! ID、顯示名稱和安全登入會話。我們不會獲得你的 osu! 密碼，也不保留 OAuth 訪問令牌或重新整理令牌。 | 我們儲存你的 osu! ID、顯示名稱和安全登入工作階段。我們不會獲得你的 osu! 密碼，也不保留 OAuth 存取權杖或更新權杖。 | 8, 24, 25 |
| 97 | `m0cab7abdedb4` | BO uses the round's first-to scoring. Review the Pick count and tied-score condition before saving a changed BO. | BO 使用本輪的先勝局數。修改後請在保存前核對 Pick 數量與 TB 平分條件。 | BO 使用本輪的先勝局數。修改後請在儲存前核對 Pick 數量與 TB 平分條件。 | 2 |
| 98 | `m14b168804ca5` | Accepted registrations automatically appear in the published tournament’s Players directory with your osu! username, osu! ID and participation status. Pending, rejected and withdrawn applications are not listed. Application answers, contact details and staff review notes stay private. Captain appointments, team identities and finalized rosters require their separate release. Released mappools and approved, published results, scores and multiplayer source links are visible without signing in. | 通過審核的報名會自動顯示在已公開賽事的選手目錄中，包含 osu! 使用者名稱、ID 和參賽狀態。待審核、被拒絕和已退出的報名不會列出。報名答案、聯絡方式和內部審核備註保持非公開。隊長任命、隊伍身份和最終陣容須另外公開。已釋出圖池，以及已批准並公開的結果、分數和多人比賽來源連結，無需登入即可檢視。 | 通過審核的報名會自動顯示在已公開賽事的選手目錄中，包含 osu! 使用者名稱、ID 和參賽狀態。待審核、被拒絕和已退出的報名不會列出。報名答案、聯絡方式和內部審核備註保持非公開。隊長任命、隊伍身分和最終陣容須另外公開。已釋出圖池，以及已核准並公開的結果、分數和多人比賽來源連結，無需登入即可檢視。 | 3, 39 |
| 99 | `m1e826b5a0c88` | Admin — full access within scope | 管理員 — 授權範圍內完整許可權 | 管理員 — 授權範圍內完整權限 | 22 |
| 100 | `m1fcbb0692093` | Released beatmaps, organized by competition stage and round. | 按比賽階段和輪次排列的已釋出譜面。 | 按比賽階段和輪次排列的已釋出圖譜。 | 42 |
| 101 | `m286d59b3d14d` | Public tournament lists, overview, rules, complete players and saved profiles; scope-gated internal tournament configuration. Writes, messages, round ratings and other pages are not supported yet. | 支援公開賽事列表、概覽、規則、完整選手名單及已保存的個人資料，以及讀取範圍允許的內部賽事設定。目前尚未支援寫入、留言、單輪評分及其他頁面。 | 支援公開賽事列表、概覽、規則、完整選手名單及已儲存的個人資料，以及讀取範圍允許的內部賽事設定。目前尚未支援寫入、留言、單輪評分及其他頁面。 | 2 |
| 102 | `m2924a0618196` | Internal staff only. Lock map selection to open replay uploads. Uploads and deletions close at the Showcase deadline; downloads remain available. | 僅工作人員可見。鎖定選圖後開放回放上傳；到 Showcase 截止時間後禁止上傳和刪除，仍可下載。 | 僅工作人員可見。鎖定選圖後開放重播上傳；到 Showcase 截止時間後禁止上傳和刪除，仍可下載。 | 1 |
| 103 | `m3212753e1341` | . Captain appointments and team rosters appear here only when released. Application answers and staff review notes remain private; see the | 。隊長任命和隊伍陣容僅在釋出後顯示。報名答案和內部審核備註保持非公開；如需訪問、更正或刪除資料，請參閱 | 。隊長任命和隊伍陣容僅在釋出後顯示。報名答案和內部審核備註保持非公開；如需查閱、更正或刪除資料，請參閱 | 24 |
| 104 | `m39d5dca294a0` | Bot account | 機器人賬戶 | 機器人帳號 | 30 |
| 105 | `m3a9dd4b3318d` | Approved match details are unavailable or need review. No player scores or rating are inferred from the series score. | 已批准的對局詳情尚不可用或需要審核。不會由系列比分推算選手成績或評分。 | 已核准的對局詳情尚不可用或需要審核。不會由系列比分推算選手成績或評分。 | 3 |
| 106 | `m4242221e6c21` | Picking is available during a released live turn. | 已公開的實時輪次中可進行選擇。 | 已公開的即時輪次中可進行選擇。 | 26 |
| 107 | `m4601c2106ec5` |  maps |  張譜面 |  張圖譜 | 42 |
| 108 | `m5493a362bd09` | Remove this map slot from the draft pool. The previous map remains in the audit history. | 從草稿圖池移除此圖位。舊譜面仍保留於審計歷史。 | 從草稿圖池移除此圖位。舊圖譜仍保留於審核歷史。 | 4, 42 |
| 109 | `m55113ebafc8f` | Schedule to be announced | 賽程待公佈 | 賽程待公布 | 40 |
| 110 | `m5641e82c7aef` | FM disabled | FM 已禁用 | FM 已停用 | 46 |
| 111 | `m5665a2ffadb9` | : approved competition rules | ：已批准的比賽規則 | ：已核准的比賽規則 | 3 |
| 112 | `m58b660626bc9` | Approved captains and finalized team rosters. | 已批准的隊長和最終隊伍陣容。 | 已核准的隊長和最終隊伍陣容。 | 3 |
| 113 | `m6aafe710bc41` | Loading audit events… | 正在載入審計記錄… | 正在載入審核記錄… | 4 |
| 114 | `m6e1b40e354cb` | Beatmap  | 譜面  | 圖譜  | 42 |
| 115 | `m7b9b13c7a798` | Staff access and services | 工作人員許可權與服務 | 工作人員權限與服務 | 22 |
| 116 | `m941a3d0eed28` | Scope: this fixture only, across its approved MP sources and retained games. | 範圍：僅此對局，包含已批准 MP 來源中的有效 game。 | 範圍：僅此對局，包含已核准 MP 來源中的有效 game。 | 3 |
| 117 | `maf032ea2de66` | No active turn | 當前沒有選擇輪次 | 目前沒有選擇輪次 | 41 |
| 118 | `mbdf61af577a2` | This releases only the finalized players’ osu! IDs and display names. Verify organizer approval. | 僅公開最終陣容選手的 osu! ID 和顯示名稱。請核實主辦方批准。 | 僅公開最終陣容選手的 osu! ID 和顯示名稱。請核實主辦方核准。 | 3 |
| 119 | `mbe619dfe4064` | Published team identities and finalized rosters. | 已公開隊伍身份和最終陣容。 | 已公開隊伍身分和最終陣容。 | 39 |
| 120 | `mc27e118ca74b` | Replay upload window | 回放上傳窗口 | 重播上傳視窗 | 1, 7 |
| 121 | `mc9820711e13d` | To request access, correction or deletion of your information, contact the OCLR Admin on osu!. | 如需訪問、更正或刪除你的資訊，請在 osu! 聯絡 OCLR 管理員。 | 如需查閱、更正或刪除你的資料，請在 osu! 聯絡 OCLR 管理員。 | 24 |
| 122 | `md405d0ad66f3` | Your account and applications | 賬戶與報名 | 帳號與報名 | 30 |
| 123 | `mdf7bf5130e2a` | Exclude duplicate games and replayed beatmaps. | 請排除重複遊戲及被重打替代的譜面。 | 請排除重複遊戲及被重打替代的圖譜。 | 42 |
| 124 | `me81db6c41c1d` | Approved captains and team identities will appear here when organizers release them. | 主辦方釋出後，已批准的隊長和隊伍身份將顯示於此。 | 主辦方釋出後，已核准的隊長和隊伍身分將顯示於此。 | 3, 39 |

### liru.json（26）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 125 | `m04a7a1172b39` | There are too few comparable published plays to identify strengths or recommend practice beatmaps for this UID. | 這個 UID 可比較的公開成績太少，目前無法判斷技術強弱或推薦練習譜面。 | 這個 UID 可比較的公開成績太少，目前無法判斷技術強弱或推薦練習圖譜。 | 42 |
| 126 | `m0ec6c0b503eb` | The vector includes aim and speed difficulty alongside the basic beatmap attributes. | 向量同時比較瞄準、速度難度與譜面基本數值。 | 向量同時比較瞄準、速度難度與圖譜基本數值。 | 42 |
| 127 | `m14420c390bc6` | I found no published practice beatmap matching the supported mod, feature and star rating ranges. | 目前找不到同時符合 MOD、特徵門檻和星級範圍的已發布練習譜面。 | 目前找不到同時符合 MOD、特徵門檻和星級範圍的已發布練習圖譜。 | 42 |
| 128 | `m1c6207bca78a` | Resets in {time} (UTC+8) | 距離重置 {time} (UTC+8) | 距離重設 {time} (UTC+8) | 20 |
| 129 | `m22d964a4aa90` | To find similar beatmaps, give one beatmap ID (BID) and a specific mod combination. For example, BID 3786810, MOD NM. | 要找相似譜面，請提供一個譜面 ID（BID）及確定的 MOD 組合。例如 BID 3786810、MOD NM。 | 要找相似圖譜，請提供一個圖譜 ID（BID）及確定的 MOD 組合。例如 BID 3786810、MOD NM。 | 42 |
| 130 | `m2734b5854b79` | {step} · BID {bid} with {mod} · {feature} {value} meets the {cutoff} target. Star rating {stars} vs {referenceStars} for the published reference beatmap. | {step} · BID {bid} 搭配 {mod} · {feature}為 {value}，達到 {cutoff} 的練習門檻。星級 {stars}★，公開參考譜面為 {referenceStars}★。 | {step} · BID {bid} 搭配 {mod} · {feature}為 {value}，達到 {cutoff} 的練習門檻。星級 {stars}★，公開參考圖譜為 {referenceStars}★。 | 42 |
| 131 | `m2d391055001d` | I could not verify enough published S9 and S10 beatmap data for BID {bid} with {mod}. Try a BID and mod combination from those mappools. | S9 和 S10 的公開資料不足以核對 BID {bid} 搭配 {mod} 的譜面特徵。可以改用這兩屆圖池中已發布的 BID 和 MOD 組合。 | S9 和 S10 的公開資料不足以核對 BID {bid} 搭配 {mod} 的圖譜特徵。可以改用這兩屆圖池中已發布的 BID 和 MOD 組合。 | 42 |
| 132 | `m3b7bf1f40a68` | Starter beatmap | 起步譜面 | 起步圖譜 | 42 |
| 133 | `m468632bf7180` | {edition} · {games, number} of {published, number} published plays are comparable, on {maps, number} beatmaps. | {edition} · {published, number} 筆已發布成績中有 {games, number} 筆可比較，涵蓋 {maps, number} 張譜面。 | {edition} · {published, number} 筆已發布成績中有 {games, number} 筆可比較，涵蓋 {maps, number} 張圖譜。 | 42 |
| 134 | `m4a3deed87de1` | BID {bid} · {mod}. Showing {shown, number} of {candidates, number} comparable beatmaps from the published S9 and S10 mappools. | BID {bid} · {mod}。S9、S10 的已發布圖池中，有 {candidates, number} 張可比較譜面，以下列出前 {shown, number} 張。 | BID {bid} · {mod}。S9、S10 的已發布圖池中，有 {candidates, number} 張可比較圖譜，以下列出前 {shown, number} 張。 | 42 |
| 135 | `m6aa7b410f4e4` | Click any card to enlarge or download. | 點擊任意卡牌可放大檢視或下載。 | 點選任意卡牌可放大檢視或下載。 | 15 |
| 136 | `m6ae4e2c359a5` | Published mappools contain {count, plural, one {# map slot} other {# map slots}}. A beatmap in multiple slots counts once per slot. | 公開圖池共列出 {count, number} 個譜面欄位，同一譜面出現在不同欄位時分別計算。 | 公開圖池共列出 {count, number} 個圖譜欄位，同一圖譜出現在不同欄位時分別計算。 | 42 |
| 137 | `m8503801744aa` | How many unique beatmaps are there? | 有幾張不重複的譜面？ | 有幾張不重複的圖譜？ | 42 |
| 138 | `m96a99ec6e6af` | Recommended practice beatmaps | 推薦練習譜面 | 推薦練習圖譜 | 42 |
| 139 | `macec5edae264` | {edition} · {maps, number} comparable beatmap difficulties. | {edition} · 有 {maps, number} 張可比較的譜面。 | {edition} · 有 {maps, number} 張可比較的圖譜。 | 42 |
| 140 | `mbe4a8898d973` | {games, number} of {published, number} published plays are comparable, covering {maps, number} beatmaps across {fixtures, number} matches. | {published, number} 筆已發布的單圖成績中有 {games, number} 筆可比較，涵蓋 {maps, number} 張譜面及 {fixtures, number} 個場次。 | {published, number} 筆已發布的單圖成績中有 {games, number} 筆可比較，涵蓋 {maps, number} 張圖譜及 {fixtures, number} 個場次。 | 42 |
| 141 | `mbf35c1d581f9` | The star rating and BPM baseline has {overlap, number} beatmaps in common with this list. | 與只按星級和 BPM 排序的結果相比，這份清單有 {overlap, number} 張譜面重疊。 | 與只按星級和 BPM 排序的結果相比，這份清單有 {overlap, number} 張圖譜重疊。 | 42 |
| 142 | `mc42ef6989365` | Check in for one ten-pull to use that day. Resets daily at 00:00 (UTC+8). | 簽到可獲得一次十連抽，限當日使用。每日 UTC+8 00:00 重置。 | 簽到可獲得一次十連抽，限當日使用。每日 UTC+8 00:00 重設。 | 20 |
| 143 | `mc6b2528aa56f` | A relative score of 1.00 matches the median of other players in the same game, beatmap, complete mod combination and scoring mode. | 相對分數 1.00 表示等於同一局、同譜面、同完整 MOD 及同計分方式的其他選手中位數。 | 相對分數 1.00 表示等於同一局、同圖譜、同完整 MOD 及同計分方式的其他選手中位數。 | 42 |
| 144 | `mcbca81eda3e9` | Published mappools list {count, plural, one {# distinct identifiable beatmap} other {# distinct identifiable beatmaps}} by difficulty ID. | 依譜面 ID 去重後，公開圖池共列出 {count, number} 張可識別的譜面。 | 依圖譜 ID 去重後，公開圖池共列出 {count, number} 張可識別的圖譜。 | 42 |
| 145 | `md856f82e883c` | I could not verify enough published beatmap data for BID {bid} with {mod} in this scope. | 指定範圍內的公開資料不足以核對 BID {bid} 搭配 {mod} 的譜面特徵。 | 指定範圍內的公開資料不足以核對 BID {bid} 搭配 {mod} 的圖譜特徵。 | 42 |
| 146 | `mdc6588645053` | {mod} · {feature} ≥ {cutoff}. {highGames, number} plays on {highMaps, number} beatmaps vs {otherGames, number} plays on {otherMaps, number} beatmaps. Relative medians {high} vs {other}. | {mod} · {feature} ≥ {cutoff}。較高需求組有 {highGames, number} 局、{highMaps, number} 張譜面，其餘組有 {otherGames, number} 局、{otherMaps, number} 張譜面。相對分數中位數分別為 {high} 和 {other}。 | {mod} · {feature} ≥ {cutoff}。較高需求組有 {highGames, number} 局、{highMaps, number} 張圖譜，其餘組有 {otherGames, number} 局、{otherMaps, number} 張圖譜。相對分數中位數分別為 {high} 和 {other}。 | 42 |
| 147 | `me94a4ec41686` | I found BID {bid} with {mod}, but no other comparable published beatmaps in this scope. | 已找到 BID {bid} 搭配 {mod} 的譜面，但這個範圍沒有其他可比較的公開譜面。 | 已找到 BID {bid} 搭配 {mod} 的圖譜，但這個範圍沒有其他可比較的公開圖譜。 | 42 |
| 148 | `mea0500dbd3dd` | S9 and S10 sample. {games, number} of {published, number} published plays are comparable, covering {maps, number} beatmaps across {fixtures, number} matches. | S9、S10 共 {published, number} 筆已發布的單圖成績，其中 {games, number} 筆可比較，涵蓋 {maps, number} 張譜面及 {fixtures, number} 個場次。 | S9、S10 共 {published, number} 筆已發布的單圖成績，其中 {games, number} 筆可比較，涵蓋 {maps, number} 張圖譜及 {fixtures, number} 個場次。 | 42 |
| 149 | `meb79628accf3` | BID {bid} · {mod}. Showing {shown, number} of {candidates, number} comparable published beatmaps. | BID {bid} · {mod}。共有 {candidates, number} 張可比較的公開譜面，以下列出前 {shown, number} 張。 | BID {bid} · {mod}。共有 {candidates, number} 張可比較的公開圖譜，以下列出前 {shown, number} 張。 | 42 |
| 150 | `mf6cbf8cd279c` | BID {bid} with {mod} has a verified beatmap, but there are no other comparable published beatmaps in S9 and S10. | BID {bid} 搭配 {mod} 的譜面已核對，S9 和 S10 的公開圖池中沒有其他可比較譜面。 | BID {bid} 搭配 {mod} 的圖譜已核對，S9 和 S10 的公開圖池中沒有其他可比較圖譜。 | 42 |

### mappool.json（265）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 151 | `m00f0b8fbfa8d` | Remove {value0} selected map slots? This cannot be undone in the editor. Historical audit records are retained. | 移除所選的 {value0} 個圖位？編輯器內無法撤銷此操作。歷史審計記錄會保留。 | 移除所選的 {value0} 個圖位？編輯器內無法撤銷此操作。歷史審核記錄會保留。 | 4 |
| 152 | `m0235d4892eb7` | The beatmap mirror download timed out or was interrupted. | 譜面鏡像下載逾時或已中斷。 | 圖譜鏡像下載逾時或已中斷。 | 42 |
| 153 | `m043ad1a1d8d2` | Replay validation requires Python 3 with LZMA support on the app host. | 應用主機需安裝支援 LZMA 的 Python 3 才能驗證回放。 | 應用主機需安裝支援 LZMA 的 Python 3 才能驗證重播。 | 1 |
| 154 | `m0510bc086666` |  · Fetched |  · 獲取時間 |  · 取得時間 | 33 |
| 155 | `m0787454d8733` | Replay not found. | 找不到回放。 | 找不到重播。 | 1 |
| 156 | `m09260e298321` | Beatmap cache | 譜面快取 | 圖譜快取 | 42 |
| 157 | `m0b82bdb5889c` | Replay deleted. | 回放已刪除。 | 重播已刪除。 | 1 |
| 158 | `m0d1f0ecbc0f3` | {value0} map order | {value0} 譜面順序 | {value0} 圖譜順序 | 42 |
| 159 | `m0d3ef77dc3b6` | Import multiple beatmaps | 匯入多張譜面 | 匯入多張圖譜 | 42 |
| 160 | `m0e6c450b7b9e` | Share your notes below. Mention #BID (e.g. #4512389) for a clickable beatmap preview. | 在下方輸入對此譜面的評價，輸入 #BID（如 #4512389）可產生可點擊的譜面預覽卡。 | 在下方輸入對此圖譜的評價，輸入 #BID（如 #4512389）可產生可點選的圖譜預覽卡。 | 15, 42 |
| 161 | `m122a067d4095` | The replay playback asset could not be read. | 無法讀取回放素材。 | 無法讀取重播素材。 | 1 |
| 162 | `m129664db2224` | Online playback supports only osu!standard. Download {filename} from Saved replays. | 線上播放僅支援 osu!standard。可在「已有回放」下載 {filename}。 | 線上播放僅支援 osu!standard。可在「已有重播」下載 {filename}。 | 1 |
| 163 | `m12d868ae4bb5` | Organizers will release the approved maps here. | 主辦方將在此釋出已批准的譜面。 | 主辦方將在此釋出已核准的圖譜。 | 3, 42 |
| 164 | `m13d5ea957b07` | Preferred replay updated. | 已更新首選回放。 | 已更新首選重播。 | 1 |
| 165 | `m16291203cd1a` | Beatmap ruleset does not match the configured round. No maps were saved. | 譜面模式與輪次配置不符。未儲存任何譜面。 | 圖譜模式與輪次配置不符。未儲存任何圖譜。 | 42 |
| 166 | `m178657fde139` | Replays | 回放 | 重播 | 1 |
| 167 | `m180d6d7a7d3f` | The beatmap mirror or redirect is not approved. | 譜面鏡像或轉址目的地未獲核准。 | 圖譜鏡像或轉址目的地未獲核准。 | 42 |
| 168 | `m1914ab71f072` | A pool used by an approved fixture is immutable; create a new pool instead. | 已批准對局使用的圖池不可更改，請建立新圖池。 | 已核准對局使用的圖池不可更改，請建立新圖池。 | 3 |
| 169 | `m1a04257eafd4` | Replay uploaded. | 回放已上傳。 | 重播已上傳。 | 1 |
| 170 | `m1ab0570b645f` | Picks and bans count the map's appearances in published fixtures. Plays count every counted score on the map, and the averages only include scores that recorded that value. | 選取次數與禁用次數統計該譜面在已發布比賽中的出現情況；遊玩次數統計該譜面上的所有計分成績，平均值僅包含記錄了該項的成績。 | 選取次數與禁用次數統計該圖譜在已發布比賽中的出現情況；遊玩次數統計該圖譜上的所有計分成績，平均值僅包含記錄了該項的成績。 | 42 |
| 171 | `m1bd532a5c54a` | Only unpublished pools outside approved fixtures can change selection lock. | 僅未公開且未被已批准對局使用的圖池可變更選圖鎖定狀態。 | 僅未公開且未被已核准對局使用的圖池可變更選圖鎖定狀態。 | 3 |
| 172 | `m1bd6419aa407` | Beatmap ID | 譜面 ID | 圖譜 ID | 42 |
| 173 | `m1d29a84b49da` | This freezes map selection and the Showcase deadline, and opens replay uploads until that deadline. To change maps later, create a new pool. | 此操作會固定選圖和 Showcase 截止時間，並開放回放上傳直到截止。之後如需修改譜面，請建立新圖池。 | 此操作會固定選圖和 Showcase 截止時間，並開放重播上傳直到截止。之後如需修改圖譜，請建立新圖池。 | 1, 42 |
| 174 | `m200ec6d76a0a` | Configure durable private replay storage outside application releases. | 請在應用發佈目錄外設定持久化私有回放儲存。 | 請在應用發布目錄外設定持久化私有重播儲存。 | 1, 38 |
| 175 | `m21bef55f202e` | Map selection is locked. Create a new pool to change maps. | 選圖已鎖定。如需修改譜面，請建立新圖池。 | 選圖已鎖定。如需修改圖譜，請建立新圖池。 | 42 |
| 176 | `m2498e06adce4` | You already reviewed this map or used this request. Reload messages before trying again. | 你已評價過這張譜面，或這次請求已使用。請重新載入留言後再試。 | 你已評價過這張圖譜，或這次請求已使用。請重新載入留言後再試。 | 42 |
| 177 | `m24a834345abc` | No replays attached. | 尚未關聯回放。 | 尚未關聯重播。 | 1 |
| 178 | `m25cb2160fd4e` | Add selected candidates ({count}) | 新增所選候選譜面（{count}） | 新增所選候選圖譜（{count}） | 42 |
| 179 | `m2724bd8cbbb8` | Invalid slot. Use NM1–NM999 (or TB), followed by one BID or difficulty URL. | 圖位無效。請使用 NM1 至 NM999（或 TB），後接一個譜面 ID 或難度連結。 | 圖位無效。請使用 NM1 至 NM999（或 TB），後接一個圖譜 ID 或難度連結。 | 42 |
| 180 | `m27a8a659b4b6` | Delete replay? | 刪除此回放？ | 刪除此重播？ | 1 |
| 181 | `m2b0c7baa965c` | Choose each beatmap only once per category. | 同一分類內不能重複選擇相同譜面。 | 同一分類內不能重複選擇相同圖譜。 | 42 |
| 182 | `m2b673f8b344e` | No beatmaps have been released for this pool. | 此圖池尚未釋出譜面。 | 此圖池尚未釋出圖譜。 | 42 |
| 183 | `m2b7dafc49475` | Historical maps added. | 已加入歷屆譜面。 | 已加入歷屆圖譜。 | 42 |
| 184 | `m2c3062520291` | This pool is public. Added maps will be visible immediately. | 此圖池已公開，新增譜面會立即對外顯示。 | 此圖池已公開，新增圖譜會立即對外顯示。 | 42 |
| 185 | `m2cb4b217a9d7` | Open original map on osu! | 在 osu! 開啟原譜面 | 在 osu! 開啟原圖譜 | 42 |
| 186 | `m2ce2d44b1a15` | Confirm the current pool version before changing replays. | 請確認目前圖池版本後再操作回放。 | 請確認目前圖池版本後再操作重播。 | 1 |
| 187 | `m2fe87436b83d` | Replay storage is unavailable. | 回放儲存不可用。 | 重播儲存不可用。 | 1 |
| 188 | `m3270015859c6` | Publish the pool before saving its Showcase recording. | 請先公開圖池，再儲存 Showcase 錄像。 | 請先公開圖池，再儲存 Showcase 錄影。 | 23 |
| 189 | `m3289bbbc28bf` | Insert the selected maps and renumber the destination category. | 插入所選譜面，並重新編號目標類別。 | 插入所選圖譜，並重新編號目標類別。 | 42 |
| 190 | `m32f8b4f18a25` | Set as preferred replay | 設為首選回放 | 設為首選重播 | 1 |
| 191 | `m35246102edde` | This pool is referenced by a completed fixture. Map changes are locked; create a new pool for later matches. | 此圖池已被已完成對局引用。譜面編輯已鎖定；後續比賽請建立新圖池。 | 此圖池已被已完成對局引用。圖譜編輯已鎖定；後續比賽請建立新圖池。 | 42 |
| 192 | `m36b5cdb0393c` | {value0}: map categories | {value0}：譜面類別 | {value0}：圖譜類別 | 42 |
| 193 | `m37b6d5f5c08c` | Replay upload failed. Retry the file. | 回放上傳失敗，請重試。 | 重播上傳失敗，請重試。 | 1 |
| 194 | `m37dcd88efb12` | NM uses Base SR and unmodified map stats. | NM 使用基礎星數和未經模組調整的譜面屬性。 | NM 使用基礎星數和未經模組調整的圖譜屬性。 | 42 |
| 195 | `m3904c431761d` | Added {count} maps; skipped {skipped} existing maps. | 已新增 {count} 張譜面，略過 {skipped} 張已有譜面。 | 已新增 {count} 張圖譜，略過 {skipped} 張已有圖譜。 | 42 |
| 196 | `m39627c4696f5` | Retrieve official metadata for every selected map; any failure leaves all saved maps unchanged. | 獲取每張所選譜面的官方後設資料；任何一張失敗時，所有已儲存譜面保持不變。 | 取得每張所選圖譜的官方後設資料；任何一張失敗時，所有已儲存圖譜保持不變。 | 33, 42 |
| 197 | `m3add4a1e6527` | The beatmap ranking appears after a season publishes its mappools and match statistics. | 賽季發布圖池與比賽統計後，譜面榜單會顯示在這裡。 | 賽季發布圖池與比賽統計後，圖譜榜單會顯示在這裡。 | 42 |
| 198 | `m3b1af2419cbd` | Beatmap preview | 譜面預覽 | 圖譜預覽 | 42 |
| 199 | `m3fabe9d0ac91` | Beatmap lookup failed. | 譜面查詢失敗。 | 圖譜查詢失敗。 | 42 |
| 200 | `m40d5a10f75ac` | Replay progress | 回放進度 | 重播進度 | 1 |
| 201 | `m40fd56416867` | Invalid beatmap ID. | 譜面 ID 無效。 | 圖譜 ID 無效。 | 42 |
| 202 | `m42171b1a657c` | osu! returned incomplete beatmap metadata. Saved records were preserved. | osu! 返回的譜面後設資料不完整。已儲存記錄保留不變。 | osu! 返回的圖譜後設資料不完整。已儲存記錄保留不變。 | 42 |
| 203 | `m44137fdcd45e` | Official osu! API · Beatmap  | osu! 官方 API · 譜面  | osu! 官方 API · 圖譜  | 42 |
| 204 | `m44e3276132cd` | Beatmap URL or ID | 譜面連結或 ID | 圖譜連結或 ID | 42 |
| 205 | `m452c06c83063` | Release this pool and its current maps publicly. Confirm that FM details and every map are approved. | 公開此圖池及當前譜面。請確認 FM 說明和每張譜面均已批准。 | 公開此圖池及目前圖譜。請確認 FM 說明和每張圖譜均已核准。 | 3, 41, 42 |
| 206 | `m45a5c09098ec` | Map reviews | 譜面評價 | 圖譜評價 | 42 |
| 207 | `m461a574f15a3` | The beatmap response did not match your input. Please retry. | 譜面響應與你的輸入不一致，請重試。 | 圖譜回應與你的輸入不一致，請重試。 | 32, 42 |
| 208 | `m471c462f8d0b` | The mirror did not return a beatmap package. | 鏡像未傳回譜面包。 | 鏡像未傳回圖譜包。 | 42 |
| 209 | `m47538522b293` | Beatmap cache update failed. Retry the operation. | 譜面快取更新失敗，請重試。 | 圖譜快取更新失敗，請重試。 | 42 |
| 210 | `m47d0e8d8ddb6` | Beatmap difficulty, picks, bans, plays and score averages built from published mappools and match statistics. | 依已發布圖池與比賽統計計算的譜面難度、選取次數、禁用次數、遊玩次數與成績平均值。 | 依已發布圖池與比賽統計計算的圖譜難度、選取次數、禁用次數、遊玩次數與成績平均值。 | 42 |
| 211 | `m499e6c25451a` | Beatmap difficulty | 譜面難度 | 圖譜難度 | 42 |
| 212 | `m4a24b6e29b91` | Beatmap checksum matched | 譜面校驗值一致 | 圖譜校驗值一致 | 42 |
| 213 | `m4a7f2c289cec` | This pool has {total} maps. Bulk selection keeps your current selection and adds maps from the top of the list until {limit} are selected. | 此圖池有 {total} 張譜面。批量選擇會保留已選譜面，再從清單頂端依序選取，最多選中 {limit} 張。 | 此圖池有 {total} 張圖譜。批量選擇會保留已選圖譜，再從清單頂端依序選取，最多選取 {limit} 張。 | 16, 42 |
| 214 | `m4b74b259110e` | Beatmap reused; verify the intended mod categories. | 譜面被重複使用，請核對預期模組類別。 | 圖譜被重複使用，請核對預期模組類別。 | 42 |
| 215 | `m4bff0b47286d` | Remove FM slots before disabling FM. | 禁用 FM 前，請移除 FM 圖位。 | 停用 FM 前，請移除 FM 圖位。 | 46 |
| 216 | `m4c36d953af04` | Choose maps from the selected historical mappool. | 請選擇來自所選歷屆圖池的譜面。 | 請選擇來自所選歷屆圖池的圖譜。 | 42 |
| 217 | `m4c6f3a3d99c7` | This candidate has reached its comment limit. | 此候選譜面已達評論數量上限。 | 此候選圖譜已達評論數量上限。 | 42 |
| 218 | `m50468af21e9f` | Choose up to 50 maps. Maps are appended in their original categories using current verified metadata; historical pools stay unchanged. | 最多選擇 50 張譜面。將按原分類追加，並取得目前已驗證的譜面資料；歷屆圖池保持原樣。 | 最多選擇 50 張圖譜。將按原分類追加，並取得目前已驗證的圖譜資料；歷屆圖池保持原樣。 | 42 |
| 219 | `m5088b65ee3d2` | Could not load this replay. Reload the list and try again. | 無法載入此回放。請重新載入清單後再試。 | 無法載入此重播。請重新載入清單後再試。 | 1 |
| 220 | `m50d81a9f683a` | Remove this map’s cached package? | 移除此譜面的快取包？ | 移除此圖譜的快取包？ | 42 |
| 221 | `m52aed7a53987` | osu!direct (original map) | osu!direct（原譜面） | osu!direct（原圖譜） | 42 |
| 222 | `m545a4b38ef46` | This removes the staff attachment. It does not change the beatmap or any result. | 此操作將移除內部附件，不會修改譜面或任何賽果。 | 此操作將移除內部附件，不會修改圖譜或任何賽果。 | 42 |
| 223 | `m54ffd4e1f0af` | Add a verified map before publishing. | 釋出前請新增至少一張經驗證的譜面。 | 釋出前請新增至少一張經驗證的圖譜。 | 42 |
| 224 | `m5518251882b9` | One BID or official difficulty URL per line, up to 50 maps. Blank lines are ignored; set-only URLs are not supported. | 每行一個 BID 或官方難度連結，最多 50 張譜面。忽略空行，不支援僅含譜面集的連結。 | 每行一個 BID 或官方難度連結，最多 50 張圖譜。忽略空行，不支援僅含圖譜集的連結。 | 42 |
| 225 | `m55b1dcc0b974` | Open replay player | 開啟回放播放器 | 開啟重播播放器 | 1 |
| 226 | `m55e6ff1ee7ee` | Remove selected maps | 移除所選譜面 | 移除所選圖譜 | 42 |
| 227 | `m566bb8bba588` | Select candidates above to preview assigned slots. | 勾選上方候選譜面以預覽自動分配圖位。 | 勾選上方候選圖譜以預覽自動分配圖位。 | 42 |
| 228 | `m58c9f82bf19a` | Official metadata changed. Submit the batch again. | osu! 官方譜面資料已更新，請重新提交這批候選譜面。 | osu! 官方圖譜資料已更新，請重新提交這批候選圖譜。 | 42 |
| 229 | `m590b52e8bd70` | osu! did not supply the map ruleset; adjusted attributes cannot be verified. | osu! 未提供譜面模式，無法驗證模組調整後的屬性。 | osu! 未提供圖譜模式，無法驗證模組調整後的屬性。 | 42 |
| 230 | `m5a05d17ffdad` | Remove this map slot. Published pools update immediately; history is retained. | 移除此譜面位置。已公開圖池將立即更新，歷史紀錄會保留。 | 移除此圖譜位置。已公開圖池將立即更新，歷史紀錄會保留。 | 42 |
| 231 | `m5afac45badfc` | This will remove the candidate from the workbench. | 這會從選圖工作臺移除此候選譜面。 | 這會從選圖工作臺移除此候選圖譜。 | 42 |
| 232 | `m5b2d4bd5b4f4` |  · BID  |  · 譜面 ID： |  · 圖譜 ID： | 42 |
| 233 | `m5b352abaadc1` | Could not load replays. Retry the list. | 無法載入回放，請重新載入列表。 | 無法載入重播，請重新載入列表。 | 1 |
| 234 | `m5b98e8f70779` | . Create a draft pool to add beatmaps. | 。建立草稿圖池以新增譜面。 | 。建立草稿圖池以新增圖譜。 | 42 |
| 235 | `m5bffc81c264f` | The beatmap mirror redirected too many times. | 譜面鏡像轉址次數過多。 | 圖譜鏡像轉址次數過多。 | 42 |
| 236 | `m5ca16cdbf87a` | Beatmap mirror | 譜面鏡像 | 圖譜鏡像 | 42 |
| 237 | `m5d7b63704b42` | Enter an osu! beatmap ID or canonical difficulty URL. | 請輸入 osu! 譜面 ID 或指定難度的官方連結。 | 請輸入 osu! 圖譜 ID 或指定難度的官方連結。 | 42 |
| 238 | `m5f66b6a57d5d` | Stable .osr only (version 20140721 or later; no lazer). Up to 8 MiB per file and 10 files per map. Upload one file at a time. | 僅支援 stable .osr（20140721 起的版本，不支援 lazer）。單檔案最多 8 MiB，每張譜面最多 10 份，每次上傳一份。 | 僅支援 stable .osr（20140721 起的版本，不支援 lazer）。單檔案最多 8 MiB，每張圖譜最多 10 份，每次上傳一份。 | 42 |
| 239 | `m5fcf502b5a0b` | Select all visible maps | 全選目前譜面 | 全選目前圖譜 | 42 |
| 240 | `m60be9861750f` | map | 張譜面 | 張圖譜 | 42 |
| 241 | `m60e1bc18c130` | Beatmap ID copied. | 譜面 ID 已複製。 | 圖譜 ID 已複製。 | 42 |
| 242 | `m61a6b596e520` | Paste up to 50 beatmap IDs or difficulty URLs. Rows with only a slot are skipped. | 貼上最多 50 個譜面 ID 或難度連結。只有圖位的列會跳過。 | 貼上最多 50 個圖譜 ID 或難度連結。只有圖位的列會跳過。 | 42 |
| 243 | `m61f1f7da2931` | Metadata snapshot | 譜面資料快照 | 圖譜資料快照 | 42 |
| 244 | `m62984c36e1c1` | Upload replay | 上傳回放 | 上傳重播 | 1 |
| 245 | `m62eb5cfa5669` | Official metadata changed after your preview. Look up the beatmap again before saving. | 預覽後官方後設資料已更改。儲存前請重新查詢譜面。 | 預覽後官方後設資料已更改。儲存前請重新查詢圖譜。 | 42 |
| 246 | `m64cb8a1cca99` | Use #BID (e.g. #4512389) for clickable beatmap previews. Up to {count} characters per comment; {limit} comments per map. | 輸入 #BID（如 #4512389）可產生可點擊的譜面預覽卡。單則評論最多 {count} 字，每張圖最多 {limit} 則評論。 | 輸入 #BID（如 #4512389）可產生可點選的圖譜預覽卡。單則評論最多 {count} 字，每張圖最多 {limit} 則評論。 | 15, 42 |
| 247 | `m6563aa16fe14` | The replay playback asset is missing. | 找不到回放素材。 | 找不到重播素材。 | 1 |
| 248 | `m665ce2fbac83` | A batch slot or beatmap already exists in this category. No maps were saved. | 此類別中已存在重複圖位或譜面。未儲存任何譜面。 | 此類別中已存在重複圖位或圖譜。未儲存任何圖譜。 | 42 |
| 249 | `m66773c5a2d80` | A public pool must retain at least one verified map. Unpublish it before removing every map. | 公開圖池必須保留至少一張經驗證的譜面。清空前請先取消公開。 | 公開圖池必須保留至少一張經驗證的圖譜。清空前請先取消公開。 | 42 |
| 250 | `m67da0d025ce1` | Saved replays ({value0}) | 已有回放（{value0}） | 已有重播（{value0}） | 1 |
| 251 | `m6ade49fcbd70` | {value0} maps · {value1} editions | {value0} 張譜面 · {value1} 個賽季 | {value0} 張圖譜 · {value1} 個賽季 | 42 |
| 252 | `m6b41d644f0f4` | Base ratings and any explicitly configured official attributes are labeled separately. BPM and duration describe the base map. | 基礎難度與明確配置的官方模組屬性會分別標註。BPM 和時長表示基礎譜面資料。 | 基礎難度與明確配置的官方模組屬性會分別標註。BPM 和時長表示基礎圖譜資料。 | 42 |
| 253 | `m6b79d4f4a9f6` | Could not load the beatmap package. Check the server beatmap cache for this map. | 無法載入譜面包。請檢查這張譜面的伺服器譜面快取。 | 無法載入圖譜包。請檢查這張圖譜的伺服器圖譜快取。 | 42 |
| 254 | `m6d3caadbe423` | Beatmap package validation requires Python 3 on the app host. | 應用伺服器需要 Python 3 才能驗證譜面包。 | 應用伺服器需要 Python 3 才能驗證圖譜包。 | 42 |
| 255 | `m711930ab0548` | Pause replay | 暫停回放 | 暫停重播 | 1 |
| 256 | `m73d226d4d367` | The historical mappool changed. Select its maps again. | 歷屆圖池已變更，請重新選擇譜面。 | 歷屆圖池已變更，請重新選擇圖譜。 | 42 |
| 257 | `m7484c991de25` | Map slot saved. | 譜面位置已儲存。 | 圖譜位置已儲存。 | 42 |
| 258 | `m74ea4c856b91` | Import beatmaps | 匯入譜面 | 匯入圖譜 | 42 |
| 259 | `m75081b593d15` | Disabled | 已禁用 | 已停用 | 46 |
| 260 | `m7610aa90b449` | Candidate maps ({count}) | 候選譜面（{count}） | 候選圖譜（{count}） | 42 |
| 261 | `m770cb2fd306f` | Beatmap IDs or difficulty URLs | 譜面 BID 或難度連結 | 圖譜 BID 或難度連結 | 42 |
| 262 | `m7911a34b5c02` | Replay target not found. | 找不到回放關聯的譜面。 | 找不到重播關聯的圖譜。 | 1, 42 |
| 263 | `m7968782b0bcc` | Map selection is locked. Create a new pool to change maps or the Showcase deadline. | 選圖已鎖定。如需修改譜面或 Showcase 截止時間，請建立新圖池。 | 選圖已鎖定。如需修改圖譜或 Showcase 截止時間，請建立新圖池。 | 42 |
| 264 | `m79b9c148f871` | Invalid beatmap ID or official difficulty URL. Include the difficulty in beatmapset URLs. | 譜面 ID 或官方難度連結無效。譜面集連結必須指定難度。 | 圖譜 ID 或官方難度連結無效。圖譜集連結必須指定難度。 | 42 |
| 265 | `m79fe964d62a2` | This workbench has reached its candidate limit. | 此工作臺已達候選譜面數量上限。 | 此工作臺已達候選圖譜數量上限。 | 42 |
| 266 | `m7a69c6d0cca9` | Confirm the current pool version and a valid beatmap cache operation. | 請確認目前圖池版本及有效的譜面快取操作。 | 請確認目前圖池版本及有效的圖譜快取操作。 | 42 |
| 267 | `m7b70e3179842` | Replay player for {value0} | {value0} 回放播放器 | {value0} 重播播放器 | 1 |
| 268 | `m7b89dc411d94` | A batch requires 1–50 valid beatmap IDs. | 批次需要 1 至 50 個有效譜面 ID。 | 批次需要 1 至 50 個有效圖譜 ID。 | 42 |
| 269 | `m7c22adca7b18` | Refresh selected metadata | 重新整理所選譜面後設資料 | 重新整理所選圖譜後設資料 | 42 |
| 270 | `m7cf1a1c49edc` | Copy beatmap ID: {id} | 複製譜面 ID: {id} | 複製圖譜 ID: {id} | 42 |
| 271 | `m7cff30b6a8ea` | Syncing beatmap package… | 正在同步譜面包… | 正在同步圖譜包… | 42 |
| 272 | `m7d4c923d9b11` | This direct beatmap mirror is no longer available. | 此譜面的鏡像直連已無法使用。 | 此圖譜的鏡像直連已無法使用。 | 42 |
| 273 | `m7f2c6954ad7b` | Map editing locked | 譜面編輯已鎖定 | 圖譜編輯已鎖定 | 42 |
| 274 | `m800cd5abb319` | Replays for {value0} | {value0} 的回放 | {value0} 的重播 | 1 |
| 275 | `m8032a3dfb0a7` | Move / renumber selected | 移動 / 重新編號所選譜面 | 移動 / 重新編號所選圖譜 | 42 |
| 276 | `m825bb6f9650c` | Replay details | 回放詳情 | 重播詳情 | 1 |
| 277 | `m84074c5d8e6d` | Replay skin is unavailable. Ask an Admin to check the installed skin. | 回放造型無法使用。請聯絡管理員檢查已安裝的造型。 | 重播造型無法使用。請聯絡管理員檢查已安裝的造型。 | 1 |
| 278 | `m84bdd403ffb5` |  / Set  |  / 譜面集  |  / 圖譜集  | 42 |
| 279 | `m84c5c6056a8c` | Duplicate beatmap in the same category. | 同一類別中譜面重復。 | 同一類別中圖譜重復。 | 42 |
| 280 | `m865890d683dd` | Send the beatmap cache form. | 請使用譜面快取表單。 | 請使用圖譜快取表單。 | 42 |
| 281 | `m88740f3a7f09` | Retrieving official metadata… | 正在獲取官方後設資料… | 正在取得官方後設資料… | 33 |
| 282 | `m8a7b4ea17cd0` | No maps to select. Add beatmaps in Maps or Bulk import first. | 沒有可選譜面，請先在譜面或批次匯入中新增譜面。 | 沒有可選圖譜，請先在圖譜或批次匯入中新增圖譜。 | 42 |
| 283 | `m8c13f8cdd419` | Select up to {count} maps | 最多選擇 {count} 張譜面 | 最多選擇 {count} 張圖譜 | 42 |
| 284 | `m8d58284d03b5` | Selected maps no longer exist in this pool. | 所選譜面已不在此圖池中。 | 所選圖譜已不在此圖池中。 | 42 |
| 285 | `m8d833c4d95b7` | No beatmap statistics yet | 暫無譜面統計 | 暫無圖譜統計 | 42 |
| 286 | `m8f4636d8da35` | The matching difficulty has no supported audio file. | 匹配的譜面缺少支援的音訊檔案。 | 匹配的圖譜缺少支援的音訊檔案。 | 42 |
| 287 | `m8f697ba98d25` | Candidate not found. | 找不到候選譜面。 | 找不到候選圖譜。 | 42 |
| 288 | `m901ee8a99b0e` | Choose an .osz beatmap package up to 64 MiB. | 請選擇不超過 64 MiB 的 .osz 譜面包。 | 請選擇不超過 64 MiB 的 .osz 圖譜包。 | 42 |
| 289 | `m90d417b5ec42` |  beatmaps |  張譜面 |  張圖譜 | 42 |
| 290 | `m910b6da9de07` | Filter workbench candidates by Mod | 依 Mod 篩選工作臺候選譜面 | 依 Mod 篩選工作臺候選圖譜 | 42 |
| 291 | `m9172988ed6ae` | No workbench candidates match the current filters. | 目前篩選條件下沒有可匯入的工作臺候選譜面。 | 目前篩選條件下沒有可匯入的工作臺候選圖譜。 | 42 |
| 292 | `m91774082cf54` | Search workbench maps | 搜尋工作臺譜面 | 搜尋工作臺圖譜 | 42 |
| 293 | `m93eaf3574a8a` | Paste up to 50 IDs or difficulty URLs. Slots append automatically; existing maps stay unchanged. | 最多貼上 50 個 ID 或難度連結。圖位將自動追加，現有譜面保持不變。 | 最多貼上 50 個 ID 或難度連結。圖位將自動追加，現有圖譜保持不變。 | 42 |
| 294 | `m940784dc3436` | Historical map selection is available for exhibition pools only. | 只有表演賽圖池可以從歷屆圖池選擇譜面。 | 只有表演賽圖池可以從歷屆圖池選擇圖譜。 | 42 |
| 295 | `m952a15f9272f` | Beatmap package processing is busy. Retry shortly. | 正在處理其他譜面包，請稍後重試。 | 正在處理其他圖譜包，請稍後重試。 | 42 |
| 296 | `m96494000ee0c` | Watch Showcase recording | 觀看圖池 Showcase 錄像 | 觀看圖池 Showcase 錄影 | 23 |
| 297 | `m9700f7c42bb9` | Candidate added to the official pool. | 已將候選譜面加入正式圖池。 | 已將候選圖譜加入正式圖池。 | 42 |
| 298 | `m9731f107cd73` | Published map not found. | 找不到已發布的譜面。 | 找不到已發布的圖譜。 | 42 |
| 299 | `m97f32abda901` | Replay volume | 回放音量 | 重播音量 | 1 |
| 300 | `m99f7f6bbf4ca` | Retry beatmap lookup | 重試譜面查詢 | 重試圖譜查詢 | 42 |
| 301 | `m9a06f578aa1d` | Add selected maps | 加入所選譜面 | 加入所選圖譜 | 42 |
| 302 | `m9a9614137262` | Collect candidate maps and discuss test feedback. Candidates and comments remain private to authorized staff. | 收集候選譜面並討論測試回饋。候選清單和評論僅對獲授權工作人員開放。 | 收集候選圖譜並討論測試回饋。候選清單和評論僅對獲授權工作人員開放。 | 42 |
| 303 | `m9b8ee175dce1` | Enter a numeric beatmap ID or an official osu! difficulty URL. | 請輸入數字譜面 ID 或 osu! 官方難度連結。 | 請輸入數字圖譜 ID 或 osu! 官方難度連結。 | 42 |
| 304 | `m9b9360b49d15` | Enter between 1 and 50 map rows. | 請輸入 1 至 50 行譜面。 | 請輸入 1 至 50 行圖譜。 | 42 |
| 305 | `m9e375a1d933c` | Clear preferred replay | 取消首選回放 | 取消首選重播 | 1 |
| 306 | `m9ec950df3afa` | Beatmap · Rounds · Skillset | 譜面 · 輪次 · Skillset | 圖譜 · 輪次 · Skillset | 42 |
| 307 | `m9ee0bcc0cd48` | {value0}: {value1} beatmaps | {value0}：{value1} 譜面 | {value0}：{value1} 圖譜 | 42 |
| 308 | `m9f398119f823` | Map rows | 譜面行 | 圖譜行 | 42 |
| 309 | `ma0f793ca0b3e` | Uploading beatmap package… | 正在上傳譜面包… | 正在上傳圖譜包… | 42 |
| 310 | `ma1d4800142da` | This workbench suggestion is no longer available for this beatmap. | 此譜面的候選提名已無法使用。 | 此圖譜的候選提名已無法使用。 | 42 |
| 311 | `ma28d2cf2e2fb` | Replay does not match this beatmap checksum or ruleset. Choose the correct map. | 回放與此譜面的校驗值或模式不符，請選擇正確的譜面。 | 重播與此圖譜的校驗值或模式不符，請選擇正確的圖譜。 | 1, 42 |
| 312 | `ma34e67648166` | This beatmap package is corrupt or exceeds archive limits. | 譜面包已損壞或超過壓縮檔限制。 | 圖譜包已損壞或超過壓縮檔限制。 | 42 |
| 313 | `ma3894d9516e2` | Play replay | 播放回放 | 播放重播 | 1 |
| 314 | `ma513049e4c1b` | Preview candidates | 預覽候選譜面 | 預覽候選圖譜 | 42 |
| 315 | `ma515d4cb2388` | Map rating | 譜面評分 | 圖譜評分 | 42 |
| 316 | `ma5683fa480e7` | Each row groups one beatmap across the published editions that contained it. Difficulty uses the newest published star rating. | 每列彙總一個譜面在所有包含它的已發布賽季中的資料，難度採用最新賽季的星數。 | 每列彙總一個圖譜在所有包含它的已發布賽季中的資料，難度採用最新賽季的星數。 | 42 |
| 317 | `ma57f385e502a` | No matching maps. | 沒有符合條件的譜面。 | 沒有符合條件的圖譜。 | 42 |
| 318 | `ma5b06cb62b81` | Retry loading the beatmap cache | 重新載入譜面快取 | 重新載入圖譜快取 | 42 |
| 319 | `ma6850c5da4bc` |  beatmap |  譜面 |  圖譜 | 42 |
| 320 | `ma69245b24d32` |  released maps |  張已釋出譜面 |  張已釋出圖譜 | 42 |
| 321 | `ma7a5b44ede40` | Replay file | 回放檔案 | 重播檔案 | 1 |
| 322 | `ma7aa88c93321` | Choose up to 50 maps. | 最多選擇 50 張譜面。 | 最多選擇 50 張圖譜。 | 42 |
| 323 | `ma9b378cb1215` | Saved map selection | 已儲存譜面選擇 | 已儲存圖譜選擇 | 42 |
| 324 | `ma9f1a021e822` | Add candidate maps | 新增候選譜面 | 新增候選圖譜 | 42 |
| 325 | `maa92e1148444` | Beatmap lookup is unavailable. Please retry. | 譜面查詢暫不可用，請重試。 | 圖譜查詢暫不可用，請重試。 | 42 |
| 326 | `mace871221709` | Could not load beatmap metadata from osu! at this time. | 暫時無法從 osu! 取得該譜面資訊。 | 暫時無法從 osu! 取得該圖譜資訊。 | 42 |
| 327 | `mad5d93f2455a` | No beatmaps match these filters. | 沒有符合這些篩選條件的譜面。 | 沒有符合這些篩選條件的圖譜。 | 42 |
| 328 | `mae8fc3f97dd6` | This will remove the candidate and its comments from the workbench. | 這會從工作台移除候選譜面及其留言。 | 這會從工作台移除候選圖譜及其留言。 | 42 |
| 329 | `mb049ae49a2e3` | Beatmap batch imported. | 譜面批次已匯入。 | 圖譜批次已匯入。 | 42 |
| 330 | `mb14407ce6ec5` | Beatmapset ID | 譜面集 ID | 圖譜集 ID | 42 |
| 331 | `mb1866b6a1762` | Beatmap already exists in this category. | 此類別中已存在該譜面。 | 此類別中已存在該圖譜。 | 42 |
| 332 | `mb1b982c237af` | Include a slot on every beatmap row, for example NM1 4184799 or HD1 followed by a difficulty URL. | 每列譜面都需標註圖位，例如 NM1 4184799，或在難度連結前加上 HD1。 | 每列圖譜都需標註圖位，例如 NM1 4184799，或在難度連結前加上 HD1。 | 42 |
| 333 | `mb310058ac188` | Beatmap stats | 譜面數值 | 圖譜數值 | 42 |
| 334 | `mb3216e670c72` | Replay deletion failed. Reload and retry. | 回放刪除失敗，請重新載入後重試。 | 重播刪除失敗，請重新載入後重試。 | 1 |
| 335 | `mb41a5db90614` | Up to {count} characters per comment; {limit} comments per map. | 每則評論最多 {count} 字，每張譜面最多 {limit} 則評論。 | 每則評論最多 {count} 字，每張圖譜最多 {limit} 則評論。 | 42 |
| 336 | `mb453c44b0687` | Replay description (optional) | 回放說明（選填） | 重播說明（選填） | 1 |
| 337 | `mb83869d6134b` | Looking up beatmap  | 正在查詢譜面  | 正在查詢圖譜  | 42 |
| 338 | `mb9eee9822653` | Delete candidate | 刪除候選譜面 | 刪除候選圖譜 | 42 |
| 339 | `mba14258adf82` | The replay playback asset is invalid or too large. | 回放素材無效或超過大小上限。 | 重播素材無效或超過大小上限。 | 1 |
| 340 | `mba1db281897a` | Beatmap package (.osz) | 譜面包（.osz） | 圖譜包（.osz） | 42 |
| 341 | `mbb769b176dc0` | A selected beatmap already exists in this category. No maps were saved. | 所選譜面已存在於此分類，未儲存任何譜面。 | 所選圖譜已存在於此分類，未儲存任何圖譜。 | 42 |
| 342 | `mbc978cbf7343` | No playable osu!standard replays for this map. | 這張譜面沒有可播放的 osu!standard 回放。 | 這張圖譜沒有可播放的 osu!standard 重播。 | 1, 42 |
| 343 | `mbc99cd84bd31` | Choose a stable .osr replay up to 8 MiB. | 請選擇不超過 8 MiB 的 stable .osr 回放。 | 請選擇不超過 8 MiB 的 stable .osr 重播。 | 1 |
| 344 | `mbceec09c3330` | {value0}: beatmaps | {value0}：譜面 | {value0}：圖譜 | 42 |
| 345 | `mbe9192a3e222` | The beatmap package operation was interrupted. | 譜面包操作已中斷。 | 圖譜包操作已中斷。 | 42 |
| 346 | `mc0b3c18a70f2` | No beatmap package cached. | 尚未快取譜面包。 | 尚未快取圖譜包。 | 42 |
| 347 | `mc176efb93750` | Add a {category} beatmap | 新增 {category} 譜面 | 新增 {category} 圖譜 | 42 |
| 348 | `mc273af850dd5` | Candidate rounds changed. Refresh the list before trying again. | 候選譜面的輪次已變更，請重新整理列表後再試。 | 候選圖譜的輪次已變更，請重新整理列表後再試。 | 42 |
| 349 | `mc39061a2d6aa` | The beatmap package has no difficulty matching this replay. | 譜面包中沒有與此回放相符的難度。 | 圖譜包中沒有與此重播相符的難度。 | 1, 42 |
| 350 | `mc3fb4f47462e` | This category has no available map slots. | 此分類沒有可用的譜面位置。 | 此分類沒有可用的圖譜位置。 | 42 |
| 351 | `mc5d4a4674c3e` | Approved FM restrictions | 已批准的 FM 限制 | 已核准的 FM 限制 | 3 |
| 352 | `mc62a2db5ef23` | Switch map | 切換譜面 | 切換圖譜 | 42 |
| 353 | `mc684e18e41be` | Download replay | 下載回放 | 下載重播 | 1 |
| 354 | `mc8fe6b9ff5da` | Replay upload progress | 回放上傳進度 | 重播上傳進度 | 1 |
| 355 | `mcb7fe03920b6` | Review map {value0} | 評價 {value0} 譜面 | 評價 {value0} 圖譜 | 42 |
| 356 | `mcccdf97fdf46` | Removing beatmap package… | 正在移除譜面包… | 正在移除圖譜包… | 42 |
| 357 | `mcdd6e46cf370` | Upload beatmap package | 上傳譜面包 | 上傳圖譜包 | 42 |
| 358 | `mcdf7962ec846` | Replay player names are file contents, not verified account identities. Replays do not change registrations, Tiers or results. | 回放內的玩家名是檔案原文，未經帳號身分驗證。回放不會修改報名、Tier 或賽果。 | 重播內的玩家名是檔案原文，未經帳號身分驗證。重播不會修改報名、Tier 或賽果。 | 1 |
| 359 | `md0dbf073cdd7` | Updated beatmap checksum conflicts with an attached replay. Saved metadata was preserved. | 更新後的譜面校驗值與回放附件不符，已保留原譜面資訊。 | 更新後的圖譜校驗值與重播附件不符，已保留原圖譜資訊。 | 1, 42 |
| 360 | `md19a6568196a` | Beatmap leaderboard | 譜面排行榜 | 圖譜排行榜 | 42 |
| 361 | `md34f8de06457` | Could not play this replay. Try again. | 無法播放此回放。請再試一次。 | 無法播放此重播。請再試一次。 | 1 |
| 362 | `md3bd56f8b363` | Map selection locked. Maps and the Showcase deadline can no longer be changed. | 選圖已鎖定，譜面和 Showcase 截止時間不可再變更。 | 選圖已鎖定，圖譜和 Showcase 截止時間不可再變更。 | 42 |
| 363 | `md492453f11de` | This map already exists in that Mod category. | 此 Mod 分類已有該譜面。 | 此 Mod 分類已有該圖譜。 | 42 |
| 364 | `md574cb3de03f` | Delete replay | 刪除回放 | 刪除重播 | 1 |
| 365 | `md5e6792945c8` | Replay changes are allowed only after map selection is locked and before the Showcase deadline. | 僅在選圖鎖定後、Showcase 截止時間前允許上傳和刪除回放。 | 僅在選圖鎖定後、Showcase 截止時間前允許上傳和刪除重播。 | 1 |
| 366 | `md62d2014d9a3` | This candidate has changed. Refresh the list before trying again. | 此候選譜面已變更，請重新整理列表後再試。 | 此候選圖譜已變更，請重新整理列表後再試。 | 42 |
| 367 | `md6cfd646e46a` | Beatmap / Difficulty | 譜面 / 難度 | 圖譜 / 難度 | 42 |
| 368 | `md6e2fd174034` | Could not start replay audio. Check the beatmap package and try again. | 無法啟動回放音訊。請檢查譜面包後再試。 | 無法啟動重播音訊。請檢查圖譜包後再試。 | 1, 42 |
| 369 | `md7a5cb64714e` | Send a replay file using the upload form. | 請使用上傳表單提交回放檔案。 | 請使用上傳表單提交重播檔案。 | 1 |
| 370 | `md83d01db3f86` | Unverified: official beatmap checksum unavailable | 未驗證：無法取得官方譜面校驗值 | 未驗證：無法取得官方圖譜校驗值 | 42 |
| 371 | `md8ef3f70842c` | Beatmap cache storage is full. | 譜面快取儲存空間已滿。 | 圖譜快取儲存空間已滿。 | 42 |
| 372 | `mdbea3cd1eefa` | A selected beatmap already exists in the destination category. | 目標類別中已存在所選譜面。 | 目標類別中已存在所選圖譜。 | 42 |
| 373 | `mdcbbc50ac282` | Beatmap lookup failed. Please retry. | 譜面查詢失敗，請重試。 | 圖譜查詢失敗，請重試。 | 42 |
| 374 | `mdee5e9ffd429` | The cached beatmap package is damaged. Cache it again. | 快取的譜面包已損壞，請重新快取。 | 快取的圖譜包已損壞，請重新快取。 | 42 |
| 375 | `mdf5f8ba03f2d` | Candidate deleted. | 候選譜面已刪除。 | 候選圖譜已刪除。 | 42 |
| 376 | `mdfeb124231ce` | Only stable .osr versions from 20140721 are supported. Lazer replays are not supported. | 僅支援 20140721 起的 stable .osr 版本，不支援 lazer 回放。 | 僅支援 20140721 起的 stable .osr 版本，不支援 lazer 重播。 | 1 |
| 377 | `me000b46fedc1` | Choose a future Showcase deadline and add maps before locking selection. | 請先新增譜面並設定未來的 Showcase 截止時間，再鎖定選圖。 | 請先新增圖譜並設定未來的 Showcase 截止時間，再鎖定選圖。 | 42 |
| 378 | `me115ad418d13` | Replay playback is available for osu!standard. | 回放播放器支援 osu!standard。 | 重播播放器支援 osu!standard。 | 1 |
| 379 | `me26ef78abf39` | Invalid candidate. | 候選譜面識別碼無效。 | 候選圖譜識別碼無效。 | 42 |
| 380 | `me35a206939df` | Send one replay file per upload. | 每次請只上傳一份回放檔案。 | 每次請只上傳一份重播檔案。 | 1 |
| 381 | `me48d1e815bb0` | Checking beatmap cache… | 正在檢查譜面快取… | 正在檢查圖譜快取… | 42 |
| 382 | `me4d526a67af8` | {count} maps selected | 已選擇 {count} 張譜面 | 已選擇 {count} 張圖譜 | 42 |
| 383 | `me4e19de0dd8d` | Up to {count} candidates per edition. Adding candidates does not change or publish an official pool. | 每個賽季最多 {count} 張候選譜面。新增候選不會變更或發布正式圖池。 | 每個賽季最多 {count} 張候選圖譜。新增候選不會變更或發布正式圖池。 | 42 |
| 384 | `me68f2e870256` | Matching candidates: {count} | 符合條件：{count} 張候選譜面 | 符合條件：{count} 張候選圖譜 | 42 |
| 385 | `me6f2fcce7759` | The package has no unique difficulty matching this map. | 譜面包中沒有唯一匹配此譜面的難度。 | 圖譜包中沒有唯一匹配此圖譜的難度。 | 42 |
| 386 | `me7ca2960fabd` | Replay score analysis unavailable. | 無法分析此回放的成績。 | 無法分析此重播的成績。 | 1 |
| 387 | `me8e9b82407d3` | Reload replay list | 重新載入回放列表 | 重新載入重播列表 | 1 |
| 388 | `me9bf4ac92b3e` | The replay upload was interrupted or invalid. Retry the file. | 回放上傳已中斷或資料無效，請重試。 | 重播上傳已中斷或資料無效，請重試。 | 1 |
| 389 | `me9f52c850d6d` | Completed-fixture protection prevents configuring a new replay window. | 此圖池已受完賽保護，不能再設定新的回放窗口。 | 此圖池已受完賽保護，不能再設定新的重播視窗。 | 1, 7 |
| 390 | `mea26b7f3cb76` | Replay data is corrupt, unsupported or exceeds validation limits. | 回放資料損壞、格式不受支援或超出驗證限制。 | 重播資料損壞、格式不受支援或超出驗證限制。 | 1 |
| 391 | `mea9f1b732277` | Could not update the preferred replay. Try again. | 無法更新首選回放，請重試。 | 無法更新首選重播，請重試。 | 1 |
| 392 | `meac6705c6d14` | Select up to 50 maps. Insert them at a position in the destination category; remaining maps shift and that category is renumbered. | 最多選擇 50 張譜面，並插入目標類別的指定位置。其他譜面會順移，該類別將重新編號。 | 最多選擇 50 張圖譜，並插入目標類別的指定位置。其他圖譜會順移，該類別將重新編號。 | 42 |
| 393 | `meaf3e6322dd3` | Server beatmap cache | 伺服器譜面快取 | 伺服器圖譜快取 | 42 |
| 394 | `med1894e576b2` | Select each saved map exactly once. | 必須恰好選擇每張已儲存譜面一次。 | 必須恰好選擇每張已儲存圖譜一次。 | 42 |
| 395 | `med4578379690` | Map permalink | 譜面固定連結 | 圖譜固定連結 | 42 |
| 396 | `med5996eb063b` | Replay storage capacity reached. Ask an Admin to archive or clean up files. | 回放儲存已達容量上限，請聯絡 Admin 封存或清理檔案。 | 重播儲存已達容量上限，請聯絡 Admin 封存或清理檔案。 | 1 |
| 397 | `meeb429146886` | {count} replays | {count} 份回放 | {count} 份重播 | 1 |
| 398 | `mef2f55b34d6d` | Replay playback for {value0} | 播放回放 {value0} | 播放重播 {value0} | 1 |
| 399 | `mef783f615867` | Choose an .osz beatmap package. | 請選擇 .osz 譜面包。 | 請選擇 .osz 圖譜包。 | 42 |
| 400 | `mf03352198ca9` | Sign in with osu! to review this map | 使用 osu! 登入以評價這張譜面 | 使用 osu! 登入以評價這張圖譜 | 42 |
| 401 | `mf0354948dea1` | No candidate maps yet. | 尚無候選譜面。 | 尚無候選圖譜。 | 42 |
| 402 | `mf21721fa6c85` | Loading replay… | 正在載入回放… | 正在載入重播… | 1 |
| 403 | `mf3aa5fc1960b` | This map already has 10 replays. Remove one before uploading. | 此譜面已有 10 份回放，請先刪除一份再上傳。 | 此圖譜已有 10 份重播，請先刪除一份再上傳。 | 1, 42 |
| 404 | `mf3fc0f0d0dc7` | Looking up beatmaps… | 正在查詢譜面… | 正在查詢圖譜… | 42 |
| 405 | `mf40532820d13` | This beatmap is not in the workbench, and live lookup is unavailable in read-only mode. | 該譜面不在目前工作台內，且唯讀模式下無法即時查詢外部譜面。 | 該圖譜不在目前工作台內，且唯讀模式下無法即時查詢外部圖譜。 | 42 |
| 406 | `mf5d953fb0acb` | BID  | 譜面 ID： | 圖譜 ID： | 42 |
| 407 | `mf6469fc059da` | Upload replays | 上傳回放 | 上傳重播 | 1 |
| 408 | `mf84325775f51` | Preferred replay | 首選回放 | 首選重播 | 1 |
| 409 | `mfa5006ada05d` | Showcase recording settings | Showcase 錄像設定 | Showcase 錄影設定 | 23 |
| 410 | `mfa964febed7d` | Map actions for {value0} | {value0} 譜面操作 | {value0} 圖譜操作 | 42 |
| 411 | `mfb00cbeb437b` | Remove replay attachments before removing this map. | 移除此譜面前請先刪除其回放附件。 | 移除此圖譜前請先刪除其重播附件。 | 1, 42 |
| 412 | `mfc618ff60b45` | Replay file is missing or damaged. Ask an Admin to restore the matching backup. | 回放檔案缺失或損壞，請聯絡 Admin 還原對應備份。 | 重播檔案缺失或損壞，請聯絡 Admin 還原對應備份。 | 1 |
| 413 | `mfdf7170f53f6` | Replay validation is busy. Retry shortly. | 回放驗證忙碌，請稍後重試。 | 重播驗證忙碌，請稍後重試。 | 1 |
| 414 | `mff2203b5c981` | Remove replay attachments before replacing this beatmap. | 替換此譜面前請先刪除其回放附件。 | 替換此圖譜前請先刪除其重播附件。 | 1, 42 |
| 415 | `mff824a690566` | Add beatmap | 新增譜面 | 新增圖譜 | 42 |

### news.json（1）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 416 | `m29309553e2fb` | Match time is to be announced. | 比賽時間待公佈。 | 比賽時間待公布。 | 40 |

### ocl-chess.json（3）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 417 | `m1d56571c8ec4` | This removes saved pixels in the selected rectangle. | 這將移除指定矩形區域內已保存的像素。 | 這將移除指定矩形區域內已儲存的像素。 | 2 |
| 418 | `m6abf1acc379b` | Save could not be confirmed. Retry the same pixel. | 無法確認保存結果，請重試同一像素。 | 無法確認儲存結果，請重試同一像素。 | 2 |
| 419 | `m802cb129a796` | Canvas changed. Refresh before saving. | 畫布已變更，請重新整理後再保存。 | 畫布已變更，請重新整理後再儲存。 | 2 |

### pickem.json（1）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 420 | `m934363fbc2f8` | To be announced | 待公佈 | 待公布 | 40 |

### players.json（12）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 421 | `m0151f8900fbe` | You’re viewing this player’s match data for a single season. Click here to view all data. | 您現在查看的是該選手的單賽季比賽資料。查看全部資料，請點擊這裡。 | 您現在查看的是該選手的單賽季比賽資料。查看全部資料，請點選這裡。 | 15 |
| 422 | `m11eb9ea5cd4c` | Model accuracy share | 模型準確率占比 | 模型準確率佔比 | 37 |
| 423 | `m264726147092` | Join a team before voting on practice maps. | 加入隊伍後才能為練習譜面投票。 | 加入隊伍後才能為練習圖譜投票。 | 42 |
| 424 | `m3630897bd2de` | Select a node or use the player selector to inspect connections. | 點擊節點或使用選手選單查看連線。 | 點選節點或使用選手選單查看連線。 | 15 |
| 425 | `m3a7700b35151` | Accepted players and announced teams for this OCLR tournament. | 本屆 OCLR 賽事已通過的選手和已公佈的隊伍。 | 本屆 OCLR 賽事已通過的選手和已公布的隊伍。 | 40 |
| 426 | `m72eaae1e2603` | Select a node or search for a player to inspect connections. | 點擊節點或搜尋選手以查看連線。 | 點選節點或搜尋選手以查看連線。 | 15 |
| 427 | `m89ece576688d` | Published mappool entry not found. | 找不到已公開的圖池譜面。 | 找不到已公開的圖池圖譜。 | 42 |
| 428 | `mba3da3a4a02a` | Model combo share | 模型連擊占比 | 模型連擊佔比 | 37 |
| 429 | `mcbc330e16fde` | Active account | 正常賬戶 | 正常帳號 | 30 |
| 430 | `mdcb560b630f9` | The mappool entry changed. Reload before saving practice. | 圖池譜面已變更，請重新載入後再儲存練圖紀錄。 | 圖池圖譜已變更，請重新載入後再儲存練圖紀錄。 | 42 |
| 431 | `player_class_main_OR` | The absolute average. Their performance represents the average level of players in that match. | 絕對的平均值。這類玩家的表現代表了該場玩家的平均水平。 | 絕對的平均值。這類玩家的表現代表了該場玩家的平均水準。 | 43 |
| 432 | `player_class_main_WR` | Quietly contributes from the middle and back rows, taking on many tricky maps for the team. | 在隊伍的中後排默默付出，幫隊伍扛下了許多棘手譜面的玩家。 | 在隊伍的中後排默默付出，幫隊伍扛下了許多棘手圖譜的玩家。 | 42 |

### practice.json（7）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 433 | `m0957ba6302c2` | No new scores. Check that you played a beatmap in this pool with matching mods. | 沒有新成績。請確認你在這場對局中使用相符的 Mod 遊玩過此圖池的譜面。 | 沒有新成績。請確認你在這場對局中使用相符的 Mod 遊玩過此圖池的圖譜。 | 42 |
| 434 | `m9406482a86b2` | This map or its mod policy changed. Your previous record is shown below; enter a new record for the current map. | 此譜面或模組規則已變更。下方保留先前紀錄，請為目前譜面填寫新紀錄。 | 此圖譜或模組規則已變更。下方保留先前紀錄，請為目前圖譜填寫新紀錄。 | 42 |
| 435 | `m948107a8cac5` | Published mappool entries will appear here automatically. | 已公開圖池的譜面會自動顯示於此。 | 已公開圖池的圖譜會自動顯示於此。 | 42 |
| 436 | `m9711c7fdc5f2` | All beatmaps | 全部譜面 | 全部圖譜 | 42 |
| 437 | `ma0934851c9aa` | Previous map context | 先前譜面紀錄 | 先前圖譜紀錄 | 42 |
| 438 | `ma9917e2d22a0` | No practice maps yet | 尚無可練習譜面 | 尚無可練習圖譜 | 42 |
| 439 | `me8260ad34274` | Your highest score for each matching beatmap and mod is kept. Your feel and notes are preserved. | 依譜面與 Mod 匯入你的最高分，並保留手感與評論。 | 依圖譜與 Mod 匯入你的最高分，並保留手感與評論。 | 42 |

### ratings.json（5）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 440 | `m000757983b59` | Badge data is unavailable in this saved profile. | 此已保存的個人資料中沒有徽章資料。 | 此已儲存的個人資料中沒有徽章資料。 | 2 |
| 441 | `m0bb12eec78f1` | All fixtures in this scope have approved rating data. | 此範圍內所有比賽均有已批准的評分資料。 | 此範圍內所有比賽均有已核准的評分資料。 | 3 |
| 442 | `m0fc97a83edb7` | MRA v4 compares each score with a guidance score built from the map's average combo and accuracy plus its verified maximum combo. Score v2 maps use their average counted score instead. EZ scores use the edition EZ multiplier, defaulting to 1.5 when unset; no other mod bonus is applied. Maps without a maximum combo are excluded unless they are Score v2. | 木鬥力 V4 會以譜面的平均連擊、平均準確率與已驗證的最大連擊數建立指導分，再比較每筆成績。Score v2 對局則改用該圖已計入成績的平均分。EZ 成績使用 edition 的 EZ 倍率，未設定時預設 1.5；不額外套用其他 Mod 加成。沒有最大連擊數的譜面僅在非 Score v2 對局中排除。 | 木鬥力 V4 會以圖譜的平均連擊、平均準確率與已驗證的最大連擊數建立指導分，再比較每筆成績。Score v2 對局則改用該圖已計入成績的平均分。EZ 成績使用 edition 的 EZ 倍率，未設定時預設 1.5；不額外套用其他 Mod 加成。沒有最大連擊數的圖譜僅在非 Score v2 對局中排除。 | 42 |
| 443 | `m4452d4778885` | {value0} scored games · {value1} players | {value0} 張有效計分譜面 · {value1} 位選手 | {value0} 張有效計分圖譜 · {value1} 位選手 | 42 |
| 444 | `m56db31adb5de` | Beatmaps | 譜面 | 圖譜 | 42 |

### referee.json（130）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 445 | `m01d3f3e66546` | Lobby titles do not establish official team identity. Retrieved | 房間標題不能證明正式隊伍身份。獲取時間： | 房間標題不能證明正式隊伍身分。取得時間： | 33, 39 |
| 446 | `m05d5aa12f55c` | Saved MP game is missing | 未找到已保存的 MP game | 未找到已儲存的 MP game | 2 |
| 447 | `m0a3dd3b324de` | Discard unsaved order | 放棄未保存的順序 | 放棄未儲存的順序 | 2 |
| 448 | `m0d86364e9581` | Choose a saved BP event from your current fixture. | 請選擇本人目前對局中已保存的 BP 紀錄。 | 請選擇本人目前對局中已儲存的 BP 紀錄。 | 2 |
| 449 | `m114582e17c47` | S11 rule defaults are an editable draft. Confirm the BP order and missing settings, then save to apply them to this round. | S11 規則預設為可編輯草稿。請確認 BP 順序並補全設定，保存後才會套用至本輪。 | S11 規則預設為可編輯草稿。請確認 BP 順序並補全設定，儲存後才會套用至本輪。 | 2 |
| 450 | `m117e89b65f87` | Withdrawing retains the audit trail and source history. It does not award a forfeit or change team rosters. Publish the fixture before publishing its result. | 撤回會保留審計和來源歷史，不會判為棄權或更改隊伍陣容。公開結果前請先公開對局。 | 撤回會保留審核和來源歷史，不會判為棄權或更改隊伍陣容。公開結果前請先公開對局。 | 4 |
| 451 | `m1294fc677b53` | Copy commands into osu! yourself. Record actual play separately. Temporary scores do not publish results. | 請自行將命令複製到 osu! 執行，並另行記錄實際比賽過程。暫記比分不會發布爲正式賽果。 | 請自行將命令複製到 osu! 執行，並另行記錄實際比賽過程。暫記比分不會發布為正式賽果。 | 35 |
| 452 | `m15e949d0ba1d` | Choose a saved MP game for each attempt, then select the rows to save together. Choose replay games individually. | 為每次嘗試選擇已保存的 MP game，再勾選要一起保存的記錄。重賽請逐局選擇。 | 為每次嘗試選擇已儲存的 MP game，再勾選要一起儲存的記錄。重賽請逐局選擇。 | 2 |
| 453 | `m1759b471e7f1` | Choose the exact saved MP game | 選擇對應的已保存 MP game | 選擇對應的已儲存 MP game | 2 |
| 454 | `m1a3eaa05fb0f` | Saved custom Mod settings | 已保存的自訂 Mod 設定 | 已儲存的自訂 Mod 設定 | 2 |
| 455 | `m1ab7380ba13b` | Save selected links | 保存所選關聯 | 儲存所選關聯 | 2 |
| 456 | `m1ed60443f505` | No referee policy is saved for this round. S11 defaults require configured BO11 or BO13 scoring rules. | 本輪尚未保存執裁規則。使用 S11 預設前，請先配置 BO11 或 BO13 計分規則。 | 本輪尚未儲存執裁規則。使用 S11 預設前，請先配置 BO11 或 BO13 計分規則。 | 2 |
| 457 | `m20ecf928830d` | Only a pending attempt can be marked as started. | 只有待進行的嘗試可以標記爲已開始。 | 只有待進行的嘗試可以標記為已開始。 | 35 |
| 458 | `m242a25d0dac6` | Approve & publish result | 批准並公開結果 | 核准並公開結果 | 3 |
| 459 | `m2580c1343a6a` | Select all ready rows | 全選可保存的記錄 | 全選可儲存的記錄 | 2 |
| 460 | `m2634d5b50dc2` | Reloaded saved referee state. | 已重新加載保存的執裁狀態。 | 已重新載入儲存的執裁狀態。 | 2, 9 |
| 461 | `m26e4548dd4f0` | : I verified mods and the approved tournament rules | ：我已核實模組和經批准的賽事規則 | ：我已核實模組和經核准的賽事規則 | 3 |
| 462 | `m26f6d16355f3` | The previous save has an unknown outcome. Retry the same request before editing links. | 上次保存結果未知。請重試原請求，再編輯關聯。 | 上次儲存結果未知。請重試原請求，再編輯關聯。 | 2 |
| 463 | `m2e1e64f3abfd` | Save round referee policy | 保存本輪執裁規則 | 儲存本輪執裁規則 | 2 |
| 464 | `m2f2d2fe2593a` | Showing applied order | 當前顯示已應用的順序 | 目前顯示已應用的順序 | 41 |
| 465 | `m30282df49fab` | Saved result revision | 已保存的賽果版本 | 已儲存的賽果版本 | 2 |
| 466 | `m30abf96ab9bc` | Create room | 創建房間 | 建立房間 | 10 |
| 467 | `m32eb8770289d` | These settings apply to every fixture in this round. Changes take effect only after saving; existing referee records remain protected. | 這些設定適用於本輪所有對局。保存後才會生效；既有執裁紀錄仍受保護。 | 這些設定適用於本輪所有對局。儲存後才會生效；既有執裁紀錄仍受保護。 | 2 |
| 468 | `m368b8be97010` | Assignments could not be reloaded. Refresh the page to check your access. | 無法重新載入分配。請重新整理頁面以檢查許可權。 | 無法重新載入分配。請重新整理頁面以檢查權限。 | 22 |
| 469 | `m3748d84417a0` | Approved by osu! ID  | 批准者 osu! ID： | 核准者 osu! ID： | 3 |
| 470 | `m3763b81893d2` | Current commands | 當前命令 | 目前命令 | 41 |
| 471 | `m39f949cfefd0` | Configure the saved map and Mods rules before automatic BP sync. | 請先保存本輪圖譜及 Mods 規則，再自動同步 BP。 | 請先儲存本輪圖譜及 Mods 規則，再自動同步 BP。 | 2 |
| 472 | `m3a1908b59986` | Unsaved ban changes ready to save. | 有未儲存的禁用譜面修改。 | 有未儲存的禁用圖譜修改。 | 42 |
| 473 | `m3b0972c8d605` | Refresh reconciliation | 刷新核對數據 | 重新整理核對資料 | 5, 19 |
| 474 | `m3d4885929fcc` | The fixture needs a saved round mappool. | 本場需要已保存的本輪圖池。 | 本場需要已儲存的本輪圖池。 | 2 |
| 475 | `m46c91d02b6ab` | Withdrawing preserves the audit trail and source history. Review dependent fixtures before confirming. | 撤回會保留稽核與來源記錄。請核對受影響的對局後再確認。 | 撤回會保留審核與來源記錄。請核對受影響的對局後再確認。 | 4 |
| 476 | `m47730499a3d3` | Pre-filled from the referee session. Adjust any banned maps before submitting. | 已從裁判會話預填，提交前可調整本場禁用譜面。 | 已從裁判工作階段預填，提交前可調整本場禁用圖譜。 | 25, 42 |
| 477 | `m489a821c63c7` | Automatic BP sync stopped. Check the saved BP event and preceding IRC step. | BP 自動同步已停止，請核對保存的 BP 紀錄與上一步 IRC 操作。 | BP 自動同步已停止，請核對儲存的 BP 紀錄與上一步 IRC 操作。 | 2 |
| 478 | `m497921eda6bc` | Unable to send this command. Check its contents and try again. | 無法發送此指令，請檢查內容後重試。 | 無法傳送此指令，請檢查內容後重試。 | 13 |
| 479 | `m4a37b773cffe` | Require No Fail for every map | 所有圖譜啓用 No Fail | 所有圖譜啟用 No Fail | 36 |
| 480 | `m4af10776bf51` | Discard unsaved settings | 放棄未保存的設置 | 放棄未儲存的設定 | 2, 21 |
| 481 | `m4c328d199e16` | Unavailable beatmap | 譜面暫不可用 | 圖譜暫不可用 | 42 |
| 482 | `m4c7d05de1d73` | This fixture cannot record referee activity. | 此對局當前無法記錄執裁操作。 | 此對局目前無法記錄執裁操作。 | 41 |
| 483 | `m4fd3e984d5f8` | I verified the configured scoring rules against the approved OCLR rules | 我已對照經批准的 OCLR 規則核實計分配置 | 我已對照經核准的 OCLR 規則核實計分配置 | 3 |
| 484 | `m4fdd4f0f5ba0` | Click a rule to copy | 點擊任一規則即可複製 | 點選任一規則即可複製 | 15 |
| 485 | `m50090eef6c02` | The referee workspace changed. Refresh before saving. | 執裁工作臺已變化，請刷新後保存。 | 執裁工作臺已變化，請重新整理後儲存。 | 2, 19 |
| 486 | `m50e395101d23` | Awaiting approved scoring configuration. No winner will be assumed. | 等待已批准的計分配置，不會推定獲勝方。 | 等待已核准的計分配置，不會推定獲勝方。 | 3 |
| 487 | `m516adf94c0ae` | !mp make creates a new room. Send it to BanchoBot. To rename an existing room, use !mp name instead. | !mp make 用於創建新房間，請發送給 BanchoBot。已有房間改名請使用 !mp name。 | !mp make 用於建立新房間，請傳送給 BanchoBot。已有房間改名請使用 !mp name。 | 10, 13 |
| 488 | `m5224fe22e825` | Unable to save the referee action. | 無法保存執裁操作。 | 無法儲存執裁操作。 | 2 |
| 489 | `m554ea8351a1b` | Reload saved state | 重新加載已保存狀態 | 重新載入已儲存狀態 | 2, 9 |
| 490 | `m599e697b8934` | Enter a valid osu! username for the Streamer. | 請輸入直播員的有效 osu! 用戶名。 | 請輸入直播員的有效 osu! 使用者名稱。 | 6 |
| 491 | `m59b2dc093fc6` | Clipboard unavailable. Select the command and copy it manually. | 剪貼板不可用，請選中命令並手動複製。 | 剪貼簿不可用，請選取命令並手動複製。 | 16, 18 |
| 492 | `m5a1d522a301b` | Recorded game {value0} scores; scroll horizontally | 比賽 {value0} 的記錄分數，可橫向滾動 | 比賽 {value0} 的記錄分數，可橫向捲動 | 17 |
| 493 | `m5ee43e2f7499` | This updates the recorded banned beatmaps for the active or published result without changing game scores or standings. | 此操作僅更新目前或已發布結果的禁用譜面記錄，不會改動小局分數或積分榜。 | 此操作僅更新目前或已發布結果的禁用圖譜記錄，不會改動小局分數或積分榜。 | 42 |
| 494 | `m608a6732a76c` | This saved policy overrides NM. Saving will restore NM to No Mod; existing referee history remains unchanged. | 已保存規則含 NM 覆寫。保存後會將 NM 恢復為 No Mod；既有執裁歷史保持不變。 | 已儲存規則含 NM 覆寫。儲存後會將 NM 恢復為 No Mod；既有執裁歷史保持不變。 | 2 |
| 495 | `m635b2f2c840d` | Command settings saved | 已保存命令設置 | 已儲存命令設定 | 2, 21 |
| 496 | `m65d2a5b756ea` | Streaming & VOD | 直播與錄像 | 直播與錄影 | 23 |
| 497 | `m673214a4e3bb` | Edit recorded match bans | 編輯已記錄的本場禁用譜面 | 編輯已記錄的本場禁用圖譜 | 42 |
| 498 | `m684952bed9ee` | Saved game link | 已保存的比賽關聯 | 已儲存的比賽關聯 | 2 |
| 499 | `m6976e56b7cca` | This map category is not permitted for the current step. | 當前步驟不允許此圖譜分類。 | 目前步驟不允許此圖譜分類。 | 41 |
| 500 | `m6c8b7378dd63` | Current proposal:  | 當前提案： | 目前提案： | 41 |
| 501 | `m6d0434316e4d` | These settings apply to every fixture in this round. Enter the approved rules; no tournament defaults are assumed. | 這些設置適用於本輪所有對局。請填寫已批准的規則，系統不會預設賽事規則。 | 這些設定適用於本輪所有對局。請填寫已核准的規則，系統不會預設賽事規則。 | 3, 21 |
| 502 | `m6f4e03d4dcab` | Approved · Rev #{value0} | 已批准 · 修訂 #{value0} | 已核准 · 修訂 #{value0} | 3 |
| 503 | `m719c9ca04ed5` | This map is not permitted for the current step. | 當前步驟不允許選擇此圖譜。 | 目前步驟不允許選擇此圖譜。 | 41 |
| 504 | `m71fdfa790e50` | Retry save | 重試保存 | 重試儲存 | 2 |
| 505 | `m7219a5424983` | Choose the winning team for a completed attempt. | 請爲已完成的嘗試選擇勝方。 | 請為已完成的嘗試選擇勝方。 | 35 |
| 506 | `m72b5a6b1f02f` | Unpublishing hides the result immediately. Withdrawing returns the match to draft while preserving history. | 取消發布會立即隱藏公開賽果；撤回會退回草稿並保留審計記錄。 | 取消發布會立即隱藏公開賽果；撤回會退回草稿並保留審核記錄。 | 4 |
| 507 | `m75eba537272d` | Retrieve match data | 獲取比賽資料 | 取得比賽資料 | 33 |
| 508 | `m76a8bad3de3a` | BP saved. IRC sync is pending. Check the connection and retry safely. | BP 已保存，IRC 尚未同步。請核對下方原因後重試。 | BP 已儲存，IRC 尚未同步。請核對下方原因後重試。 | 2 |
| 509 | `m7b0ac481fddc` | Select a saved pool map and configure the ruleset first. | 請先選擇已保存的圖池條目並配置遊戲模式。 | 請先選擇已儲存的圖池條目並配置遊戲模式。 | 2 |
| 510 | `m7d8685999beb` | Imported from the saved referee session. Review or adjust before submitting. | 已從儲存的裁判會話匯入，提交前可核對或調整。 | 已從儲存的裁判工作階段匯入，提交前可核對或調整。 | 25 |
| 511 | `m7ea02d0e4f13` | Selecting a map only prepares commands. Save Ban / Pick separately. | 選中圖譜僅用於準備命令，Ban / Pick 需另行保存。 | 選取圖譜僅用於準備命令，Ban / Pick 需另行儲存。 | 2, 16 |
| 512 | `m818e5a03840e` | The start countdown is independent of the Ban, Pick and preparation timers. | 開賽倒數與 Ban、Pick 和準備計時分別設置。 | 開賽倒數與 Ban、Pick 和準備計時分別設定。 | 21 |
| 513 | `m8214a0eb196b` | Room settings inherit the saved round rules and streaming task. Reload the workspace. | 房間設定繼承已保存的輪次規則及直播任務，請重新載入工作臺。 | 房間設定繼承已儲存的輪次規則及直播任務，請重新載入工作臺。 | 2 |
| 514 | `m82a33c7a9aa5` | Room setup and invitations | 房間設置與邀請 | 房間設定與邀請 | 21 |
| 515 | `m8305353a5bc4` | Order preview — not saved | 順序預覽（尚未保存） | 順序預覽（尚未儲存） | 2 |
| 516 | `m834f91d1fdbe` | Fixture dependencies changed. Withdraw affected steps and recheck the saved configuration. | 對局依賴數據已變化，請撤回受影響的步驟並重新確認已保存的配置。 | 對局依賴資料已變化，請撤回受影響的步驟並重新確認已儲存的配置。 | 2, 5 |
| 517 | `m83580975d497` | S11 rules do not specify room size or the start countdown. The per-team disconnect replay allowance is not a per-map replay limit; leave it unset unless separately approved. | S11 規則未指定房間人數上限或開賽倒數。每隊掉線重賽額度不等於每圖重賽上限；未經另外批准，請保留未設定。 | S11 規則未指定房間人數上限或開賽倒數。每隊掉線重賽額度不等於每圖重賽上限；未經另外核准，請保留未設定。 | 3 |
| 518 | `m839bd5e01e3a` | Add step | 添加步驟 | 新增步驟 | 11 |
| 519 | `m853ad91592d2` | Restore NF and standard category Mods on save | 保存時恢復 NF 與標準分類 Mod | 儲存時恢復 NF 與標準分類 Mod | 2 |
| 520 | `m923873a67cf6` | Read-only access. Referee records cannot be changed. | 當前爲只讀訪問，無法修改執裁記錄。 | 目前為唯讀存取，無法修改執裁記錄。 | 24, 31, 35, 41 |
| 521 | `m9485a22f14b8` | Streamer osu! username | 直播員的 osu! 用戶名 | 直播員的 osu! 使用者名稱 | 6 |
| 522 | `m94ffb736f2bb` | This request key was already used with different reconciliation data. | 此請求標識已用於不同的核對數據。 | 此請求標識已用於不同的核對資料。 | 5 |
| 523 | `m954bd7b95f9d` | Withdraw recorded steps before confirming changed dependencies. | 請先撤回已記錄的步驟，再確認變化後的依賴數據。 | 請先撤回已記錄的步驟，再確認變化後的依賴資料。 | 5 |
| 524 | `m986ffee17738` | Room size (separate from players per team) | 房間人數上限（與每隊人數分別設置） | 房間人數上限（與每隊人數分別設定） | 21 |
| 525 | `m992b436106f7` | Fixture dependencies changed. Refresh before saving. | 對局依賴數據已變化，請刷新後保存。 | 對局依賴資料已變化，請重新整理後儲存。 | 2, 5, 19 |
| 526 | `m9c421032f229` | The referee record changed. Refresh and reconcile the current record. | 執裁記錄已變化，請刷新後核對當前記錄。 | 執裁記錄已變化，請重新整理後核對目前記錄。 | 19, 41 |
| 527 | `m9d871b3d0936` | Command settings could not be saved. Your changes are still here. | 命令設置未能保存，已保留你的修改。 | 命令設定未能儲存，已保留你的修改。 | 2, 21 |
| 528 | `m9ddba2a4d59f` | Saving confirmed match start… | 正在保存已確認的開賽紀錄… | 正在儲存已確認的開賽紀錄… | 2 |
| 529 | `m9df7ff3c3c96` | Save match bans | 儲存本場禁用譜面 | 儲存本場禁用圖譜 | 42 |
| 530 | `m9e6923744f72` | Syncing saved BP to IRC… | 正在同步已保存的 BP 到 IRC… | 正在同步已儲存的 BP 到 IRC… | 2 |
| 531 | `ma1ff42d753a8` | The MP source changed. Refresh and choose a current saved game. | MP 來源已變化，請刷新並選擇當前已保存的比賽。 | MP 來源已變化，請重新整理並選擇目前已儲存的比賽。 | 2, 19, 41 |
| 532 | `ma41b11fe9803` | Configure the independent start countdown first. | 請先單獨設置開賽倒數。 | 請先單獨設定開賽倒數。 | 21 |
| 533 | `ma64cc36f7835` | Dependencies rechecked | 已重新確認依賴數據 | 已重新確認依賴資料 | 5 |
| 534 | `ma6ebc01aa3ef` | Publish approved result | 公開已批准結果 | 公開已核准結果 | 3 |
| 535 | `ma8d63e1f5e81` | Resolve the current map or record a replay before continuing. | 請先記錄當前圖譜的結果或重賽，再繼續。 | 請先記錄目前圖譜的結果或重賽，再繼續。 | 41 |
| 536 | `mab4ad81425e8` | Record the current outcome before creating a replay. | 請先記錄本次結果，再創建重賽。 | 請先記錄本次結果，再建立重賽。 | 10 |
| 537 | `mabad9060e84c` | I reviewed the current source snapshot and all reported changes | 我已審核當前來源快照和所有報告的變更 | 我已審核目前來源快照和所有報告的變更 | 41 |
| 538 | `mac4f6f31df34` | EX declaration is ambiguous for this beatmap. Review the referee selections. | 此譜面的 EX 宣告存在衝突，請核對裁判選圖紀錄。 | 此圖譜的 EX 宣告存在衝突，請核對裁判選圖紀錄。 | 42 |
| 539 | `mae25c9b1d366` | Awaiting approval | 等待批准 | 等待核准 | 3 |
| 540 | `mb115ec05d488` | Record or adjust banned beatmaps on the active result revision. | 為目前結果修訂補錄或調整本場禁用譜面。 | 為目前結果修訂補錄或調整本場禁用圖譜。 | 42 |
| 541 | `mb125c415a7ed` | Choose valid referee settings and the current workspace revision. | 請填寫有效的執裁設置，並使用當前工作臺版本。 | 請填寫有效的執裁設定，並使用目前工作臺版本。 | 21, 41 |
| 542 | `mb59368755e54` | Import an osu! multiplayer link or review the saved referee session to submit the first result proposal. | 請先匯入 osu! 多人比賽連結或審核已儲存的裁判會話，以提交首個結果提案。 | 請先匯入 osu! 多人比賽連結或審核已儲存的裁判工作階段，以提交首個結果提案。 | 25 |
| 543 | `mb8e28946a380` | This attempt is no longer active. Refresh the referee record. | 此次嘗試已不再生效，請刷新執裁記錄。 | 此次嘗試已不再生效，請重新整理執裁記錄。 | 19 |
| 544 | `mbabc7328be06` | The previous save has an unknown outcome. Retry the same request before changing this link. | 上次保存結果未知，請重試同一請求後再修改此關聯。 | 上次儲存結果未知，請重試同一請求後再修改此關聯。 | 2 |
| 545 | `mbe81fff20ee9` | This team's saved captain UID is missing. | 缺少此隊已保存的隊長 UID。 | 缺少此隊已儲存的隊長 UID。 | 2 |
| 546 | `mbe8bbfef3943` | Set Mods | 設置 Mods | 設定 Mods | 21 |
| 547 | `mc09f632874c2` | Current: | 當前： | 目前： | 41 |
| 548 | `mc46e45084a1f` | Saved ban list matches the current revision. | 禁用譜面已與目前修訂同步。 | 禁用圖譜已與目前修訂同步。 | 42 |
| 549 | `mc4e370218a67` | Round referee policy saved. | 已保存本輪執裁規則。 | 已儲存本輪執裁規則。 | 2 |
| 550 | `mc4ff4a3fcf60` | Unable to reload the referee workspace. | 無法重新加載執裁工作臺。 | 無法重新載入執裁工作臺。 | 9 |
| 551 | `mc57d9ebab3ed` | Save game link | 保存比賽關聯 | 儲存比賽關聯 | 2 |
| 552 | `mc643b8ab380c` | Open beatmap ↗ | 開啟譜面 ↗ | 開啟圖譜 ↗ | 42 |
| 553 | `mc657001a2fbf` | Imports stay private until a result is approved and published. | 匯入內容將在結果審核通過併發布前保持非公開。 | 匯入內容將在結果審核通過並發布前保持非公開。 | 34 |
| 554 | `mc8cddf426389` | Room settings use the saved round rules. The Streamer comes from this fixture's streaming task. | 房間設定採用已保存的本輪執裁規則；直播員來自本場直播任務。 | 房間設定採用已儲存的本輪執裁規則；直播員來自本場直播任務。 | 2 |
| 555 | `mcc2e430830dc` | Round policy saved | 已保存本輪規則 | 已儲存本輪規則 | 2 |
| 556 | `mcc61badfd781` | Match each attempt to a saved MP game. Repeated plays need separate links. This does not submit or publish a result. | 請將每次嘗試關聯到已保存的 MP game，重賽需分別關聯。此操作不會提交或發佈賽果。 | 請將每次嘗試關聯到已儲存的 MP game，重賽需分別關聯。此操作不會提交或發布賽果。 | 2, 38 |
| 557 | `mcd0539d3689c` | The save outcome is unknown. Retry the same request before making another change. | 尚不確定此次保存是否成功，請先重試同一請求，再進行其他修改。 | 尚不確定此次儲存是否成功，請先重試同一請求，再進行其他修改。 | 2 |
| 558 | `md61b83083bd6` | Edit published match bans | 編輯已發布對局的禁用譜面 | 編輯已發布對局的禁用圖譜 | 42 |
| 559 | `md6be3a5dcbf8` | Action / Beatmap | 操作／譜面 | 操作／圖譜 | 42 |
| 560 | `mdec539b88371` | Round command settings | 本輪命令設置 | 本輪命令設定 | 21 |
| 561 | `me12655ca57bf` | Choose a saved MP game and the current reconciliation revision. | 請選擇已保存的 MP game，並使用當前核對版本。 | 請選擇已儲存的 MP game，並使用目前核對版本。 | 2, 41 |
| 562 | `me54799d054dd` | VOD saved | 錄像已填 | 錄影已填 | 23 |
| 563 | `me5818a061a35` | Apply both the first-ban and first-pick teams. | 請應用先 Ban 和先 Pick 的隊伍設置。 | 請應用先 Ban 和先 Pick 的隊伍設定。 | 21 |
| 564 | `me6b25655f1ff` | BP saves sync automatically: Ban announces; Pick announces, changes the map and applies saved Mods. | BP 保存後自動同步：Ban 發送通知；Pick 發送通知、切換圖譜並套用已保存的 Mods。 | BP 儲存後自動同步：Ban 傳送通知；Pick 傳送通知、切換圖譜並套用已儲存的 Mods。 | 2, 13 |
| 565 | `me90bd8265e2b` | MP sync is unavailable. Check the link or connection; saved results are retained. | MP 同步暫不可用，請檢查連結或連線；已保存的結果保留。 | MP 同步暫不可用，請檢查連結或連線；已儲存的結果保留。 | 2 |
| 566 | `mec2588e22c97` | Record or correct banned beatmaps on this published match without altering game scores or standings. | 在不改動既有分數與積分榜的前提下，補錄或更正本場已發布對局的禁用譜面。 | 在不改動既有分數與積分榜的前提下，補錄或更正本場已發布對局的禁用圖譜。 | 42 |
| 567 | `med121736b9d2` | Add Streamer to room | 添加直播員到房間 | 新增直播員到房間 | 11 |
| 568 | `mee4132e61dbe` | Save command settings | 保存命令設置 | 儲存命令設定 | 2, 21 |
| 569 | `mf0675d783e31` | Choose valid pool categories for the referee policy. | 請爲執裁規則選擇有效的圖池分類。 | 請為執裁規則選擇有效的圖池分類。 | 35 |
| 570 | `mf28d815ee137` | Use single-line names, a room size from 1 to 16 and positive whole seconds. | 名稱須爲單行，房間人數須爲 1–16，秒數須爲正整數。 | 名稱須為單行，房間人數須為 1–16，秒數須為正整數。 | 35 |
| 571 | `mf69c1df203a4` | An Admin must approve and publish submitted results. | 提交的結果須由管理員批准並公開。 | 提交的結果須由管理員核准並公開。 | 3 |
| 572 | `mf6e2773de0a9` | VOD | 錄像 | 錄影 | 23 |
| 573 | `mf96a29106309` | Only the room creator can execute !mp addref. It grants osu! room controls and does not change website roles. | 僅房間創建者可執行 !mp addref。此命令授予 osu! 房間操作權限，不改變網站角色。 | 僅房間建立者可執行 !mp addref。此命令授予 osu! 房間操作權限，不改變網站角色。 | 10 |
| 574 | `mff169794115d` | Unsaved command settings. Command previews use the values shown here. | 命令設置尚未保存，命令預覽使用當前顯示的值。 | 命令設定尚未儲存，命令預覽使用目前顯示的值。 | 2, 21, 41 |

### registration.json（16）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 575 | `m0cc9e949f932` | Published scores, verified match sources and group standings. Referee submissions remain private until approval and publication. | 已公開比分、經核實的比賽來源和小組積分榜。裁判提交內容在批准併發布前保持非公開。 | 已公開比分、經核實的比賽來源和小組積分榜。裁判提交內容在核准並發布前保持非公開。 | 3, 34 |
| 576 | `m0fed2326bac7` | Applying individually as  | 個人報名身份： | 個人報名身分： | 39 |
| 577 | `m1a1c08da307d` | Use your own osu! identity to register. | 使用你自己的 osu! 身份報名。 | 使用你自己的 osu! 身分報名。 | 39 |
| 578 | `m41c400605616` | Withdrawal is not available. Contact tournament staff for review. | 當前無法退出，請聯絡賽事工作人員審核。 | 目前無法退出，請聯絡賽事工作人員審核。 | 41 |
| 579 | `m44d764386203` | Registration table; scroll horizontally on small screens | 報名表格，在小螢幕上可橫向滾動 | 報名表格，在小螢幕上可橫向捲動 | 17 |
| 580 | `m7ca20f9a8859` | Apply as yourself. Teams are formed later through the captain draft. | 以個人身份報名，隊伍稍後透過隊長選秀組成。 | 以個人身分報名，隊伍稍後透過隊長選秀組成。 | 39 |
| 581 | `m8e6110f8174b` | You already have an application for this edition. View it in your dashboard. | 你已提交本屆賽事報名，請在控制檯檢視。 | 你已提交本屆賽事報名，請在控制台檢視。 | 29 |
| 582 | `m8ec328963e3e` | The player will see this decision and your explanation. The action is recorded in the staff audit trail. | 選手將看到此決定和你的說明。操作會記錄在工作人員審計日誌中。 | 選手將看到此決定和你的說明。操作會記錄在工作人員審核日誌中。 | 4 |
| 583 | `m9ae9e1503c52` | I approve a staff exception to the automatic eligibility limits. | 我批准由工作人員為該選手作出自動資格限制的例外處理。 | 我核准由工作人員為該選手作出自動資格限制的例外處理。 | 3 |
| 584 | `mb2b6652fb4c0` | Your connection was interrupted. Check your dashboard before trying again. | 連線中斷。重試前請檢查控制檯。 | 連線中斷。重試前請檢查控制台。 | 29 |
| 585 | `mbd9a5423d6f5` | I approve acceptance and publication of this player's basic identity in this tournament's public Players directory. No team or captain is assigned. | 我批准該選手通過審核，並在本賽事公開選手目錄中顯示其基本身分。此操作不會分配隊伍或隊長身分。 | 我核准該選手通過審核，並在本賽事公開選手目錄中顯示其基本身分。此操作不會分配隊伍或隊長身分。 | 3 |
| 586 | `mc18099b69712` | Current status:  | 當前狀態： | 目前狀態： | 41 |
| 587 | `md2f1ef642d8b` | I authorize this enrollment outside the public registration window. Public registration stays unchanged. | 我批准在公開報名時段以外新增此選手。公開報名設定保持不變。 | 我核准在公開報名時段以外新增此選手。公開報名設定保持不變。 | 3 |
| 588 | `me034c1247188` | published rules (opens a new tab) | 已公開規則（在新標籤頁開啟） | 已公開規則（在新分頁開啟） | 28 |
| 589 | `mee62d8b40f22` | The tournament application changed. Refresh and review the current questions and rules. | 賽事報名表已更改。請重新整理並審核當前問題和規則。 | 賽事報名表已更改。請重新整理並審核目前問題和規則。 | 41 |
| 590 | `mf637a41c5ff7` | . Your osu! identity comes from your signed-in session. | 。osu! 身份來自你的登入會話。 | 。osu! 身分來自你的登入工作階段。 | 25, 39 |

### results.json（50）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 591 | `m02c07ef0bd20` | Match banned beatmaps | 本場禁用譜面 | 本場禁用圖譜 | 42 |
| 592 | `m072013ff4516` | Sent successfully | 發送成功 | 傳送成功 | 13 |
| 593 | `m0ae0aa8f3ad5` | Only approved, published match results count. Equal ranks remain tied until the configured criteria resolve them. | 僅統計已批准並公開的結果。配置的排名條件無法區分時，名次保持並列。 | 僅統計已核准並公開的結果。配置的排名條件無法區分時，名次保持並列。 | 3 |
| 594 | `m0f6737f17a9b` | Only the current submitted proposal can be rejected. | 僅可拒絕當前已提交提案。 | 僅可拒絕目前已提交提案。 | 41 |
| 595 | `m22027353173e` | Match history exceeded the import time budget. No stored result was changed; retry when the provider is responsive. | 獲取比賽歷史超時。已儲存結果未改變；請在提供方恢復響應後重試。 | 取得比賽歷史超時。已儲存結果未改變；請在提供方恢復回應後重試。 | 32, 33 |
| 596 | `m2662178482b6` | Review the current submitted/approved revision before this action. | 操作前請審核當前已提交或已批准版本。 | 操作前請審核目前已提交或已核准版本。 | 3, 41 |
| 597 | `m2e7d5f9af7ea` | Beatmap unavailable | 譜面暫不可用 | 圖譜暫不可用 | 42 |
| 598 | `m38c47153c946` | Explicitly exclude extra games beyond the approved fixed-map series. | 請排除超出核准譜面數量的小局。 | 請排除超出核准圖譜數量的小局。 | 42 |
| 599 | `m39bc5f990a47` | Approved fixture history cannot be completed from an MP preview. | 已有批准歷史的對局不能透過 MP 預覽補全。 | 已有核准歷史的對局不能透過 MP 預覽補全。 | 3 |
| 600 | `m3b97e30343d8` | {value0} standings; scroll horizontally | {value0} 積分榜，可橫向滾動 | {value0} 積分榜，可橫向捲動 | 17 |
| 601 | `m4e1a1d2eb064` | Not recorded means the saved source has no value. Not applicable means the play is excluded. A recorded zero remains 0. | 未記錄表示已保存來源沒有該值；不適用表示該出場已被排除。已記錄的零分仍顯示為 0。 | 未記錄表示已儲存來源沒有該值；不適用表示該出場已被排除。已記錄的零分仍顯示為 0。 | 2 |
| 602 | `m4e1beaf0b986` | Save the Discord webhook URL before sending a test notification. | 請先儲存 Discord Webhook URL，再發送測試通知。 | 請先儲存 Discord Webhook URL，再傳送測試通知。 | 13 |
| 603 | `m4edd9d312975` | Discord result queued. | 賽果已加入 Discord 發送佇列。 | 賽果已加入 Discord 傳送佇列。 | 13 |
| 604 | `m4f034b95dfe1` | Sending test notification… | 正在發送測試通知… | 正在傳送測試通知… | 13 |
| 605 | `m597f504d199d` | No match history was returned. | 未獲取到比賽歷史。 | 未取得到比賽歷史。 | 33 |
| 606 | `m5f1147c286e0` | Review the current published or active result revision before updating bans. | 請先確認目前已發布或生效的結果修訂，再更新禁用譜面。 | 請先確認目前已發布或生效的結果修訂，再更新禁用圖譜。 | 42 |
| 607 | `m6063c7065889` | Banned beatmaps | 本場禁用譜面 | 本場禁用圖譜 | 42 |
| 608 | `m635bc10ea622` | Referee session recorded {value0} banned maps ({value1} / {value2}). Use the import button to pre-fill them. | 裁判會話已記錄 {value0} 張禁用譜面（{value1} / {value2}），可點擊匯入按鈕一鍵預填。 | 裁判工作階段已記錄 {value0} 張禁用圖譜（{value1} / {value2}），可點選匯入按鈕一鍵預填。 | 15, 25, 42 |
| 609 | `m6dee995caa40` | MP data is a completion preview only. Confirm teams, then submit for review and Admin approval before publication. | MP 資料僅供補全預覽；確認隊伍後仍須提交審核，由管理員批准發布。 | MP 資料僅供補全預覽；確認隊伍後仍須提交審核，由管理員核准發布。 | 3 |
| 610 | `m8bfbd59b2d89` | Banned beatmaps must belong to a match team. | 禁用譜面必須歸屬於本場參賽隊伍。 | 禁用圖譜必須歸屬於本場參賽隊伍。 | 42 |
| 611 | `m8e227ba03ce4` | MAP  | 譜面  | 圖譜  | 42 |
| 612 | `m8e3610b231fb` | Fixture or report changed while osu! was responding. Refresh before retrying. | osu! 響應期間對局或報告已更改。請重新整理後重試。 | osu! 回應期間對局或報告已更改。請重新整理後重試。 | 32 |
| 613 | `m94e92520d6f1` | The stored source needs a fresh import. | 請重新取得已保存的比賽來源。 | 請重新取得已儲存的比賽來源。 | 2 |
| 614 | `m9aebbcc111c1` | No result is currently published. | 當前沒有已公開結果。 | 目前沒有已公開結果。 | 41 |
| 615 | `m9f01a13fac1a` | This fixture awaits confirmation against published progression. No score or multiplayer source is shown until the teams agree with the approved record. | 此對局等待按已公開晉級關係確認。隊伍與批准記錄一致前，不顯示比分或多人比賽來源。 | 此對局等待按已公開晉級關係確認。隊伍與核准記錄一致前，不顯示比分或多人比賽來源。 | 3 |
| 616 | `ma0b164879276` | Scores and source links appear after separate review, approval and publication. | 比分和來源連結將在獨立審核、批准併發布後顯示。 | 比分和來源連結將在獨立審核、核准並發布後顯示。 | 3, 34 |
| 617 | `ma5d74db40298` | This beatmap is outside the associated pool. Explain any inclusion override. | 此譜面不在本場圖池中。如需納入，請說明原因。 | 此圖譜不在本場圖池中。如需納入，請說明原因。 | 42 |
| 618 | `maacbff4919e2` | Each beatmap can only be banned once. | 同一張譜面不能重複禁用。 | 同一張圖譜不能重複禁用。 | 42 |
| 619 | `mac7a61027a95` | No banned beatmaps | 無禁用譜面 | 無禁用圖譜 | 42 |
| 620 | `mb51ea19fb932` | Banned beatmaps must belong to the fixture mappool. | 禁用譜面必須屬於本場對局圖池。 | 禁用圖譜必須屬於本場對局圖池。 | 42 |
| 621 | `mb5d2a771a439` | Played maps | 已比賽譜面 | 已比賽圖譜 | 42 |
| 622 | `mbf59b4abaf79` | Filter pool maps | 篩選圖池譜面 | 篩選圖池圖譜 | 42 |
| 623 | `mce0681efb65e` | Approved draw | 經批准的平局 | 經核准的平局 | 3 |
| 624 | `md0ef86e220fc` | Send test notification | 發送測試通知 | 傳送測試通知 | 13 |
| 625 | `md6c903d409a8` | A beatmap counted as played cannot also be recorded as banned. | 已計入實賽的譜面不能同時記錄為禁用。 | 已計入實賽的圖譜不能同時記錄為禁用。 | 42 |
| 626 | `md7f2b2ba87d0` | Beatmap ID is unavailable. | 無法取得譜面 ID。 | 無法取得圖譜 ID。 | 42 |
| 627 | `mdd02e4847f0c` | Approved and published result | 已批准並公開的結果 | 已核准並公開的結果 | 3 |
| 628 | `mde17f433b73a` | A game is already claimed by another approved fixture, or this command was already confirmed. Refresh the authoritative state. | 某場比賽已被其他批准對局使用，或此操作已確認。請重新整理伺服器權威狀態。 | 某場比賽已被其他核准對局使用，或此操作已確認。請重新整理伺服器權威狀態。 | 3 |
| 629 | `me42cd0ce5262` | Approved order: | 已批准順序： | 已核准順序： | 3 |
| 630 | `me43796567e4e` | This beatmap occupies multiple pool slots. Document the played slot and verify its mod policy explicitly. | 此譜面占用多個圖池位置，請註明實際採用的位置並核對 Mod 規則。 | 此圖譜佔用多個圖池位置，請註明實際採用的位置並核對 Mod 規則。 | 37, 42 |
| 631 | `me6d2a2c88d1f` | Save changes before sending a test notification. | 請先儲存變更，再發送測試通知。 | 請先儲存變更，再傳送測試通知。 | 13 |
| 632 | `mec275a7db136` | This beatmap appears more than once. Review warmup, rematch and replay exclusions. | 此譜面出現多次，請檢查應排除的熱身和重賽。 | 此圖譜出現多次，請檢查應排除的熱身和重賽。 | 42 |
| 633 | `mecd818da406e` | Approved tied map | 經批准的單圖平局 | 經核准的單圖平局 | 3 |
| 634 | `meff14b0c4a2b` | Sending result… | 發送中… | 傳送中… | 13 |
| 635 | `mf8045a038c50` | Select banned maps from the round mappool for each team. Played maps and tiebreakers are locked. | 從本輪圖池為雙方選擇禁用譜面，已比賽譜面與決勝圖已鎖定。 | 從本輪圖池為雙方選擇禁用圖譜，已比賽圖譜與決勝圖已鎖定。 | 42 |
| 636 | `mf93e99aa0724` | Confirm a valid result operation, complete review and current versions. | 請確認有效結果操作、完整審核及當前版本。 | 請確認有效結果操作、完整審核及目前版本。 | 41 |
| 637 | `mf9ab1ca17983` | Beatmap metadata identifies another beatmap. | 譜面資料對應到另一張譜面。 | 圖譜資料對應到另一張圖譜。 | 42 |
| 638 | `mfc4f5c4a017f` | Confirm a valid MP link and current versions. | 請確認有效 MP 連結和當前版本。 | 請確認有效 MP 連結和目前版本。 | 41 |
| 639 | `mfcce4075b971` | Wait a moment before sending another Discord test notification. | 請稍候再發送 Discord 測試通知。 | 請稍候再傳送 Discord 測試通知。 | 13 |
| 640 | `mff25f7c1447f` | Publish the fixture and approve this revision before publishing its result. | 公開結果前，請先公開對局並批准此版本。 | 公開結果前，請先公開對局並核准此版本。 | 3 |

### schedule.json（6）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 641 | `m1cb4e9cf8dfc` | Only matches with schedule requests are listed here. Review captain proposals, confirm staffing, and approve or reject time changes. | 此處僅顯示有改期申請的對局。請核對雙方隊長提議、確認執裁與直播排班，並決定批准或拒絕。 | 此處僅顯示有改期申請的對局。請核對雙方隊長提議、確認執裁與直播排班，並決定核准或拒絕。 | 3 |
| 642 | `m452ac144e8b2` | Staff approved | 工作人員已批准 | 工作人員已核准 | 3 |
| 643 | `m4770103d7c59` | The official start stays unchanged until both captains agree and staff approves. | 雙方隊長同意並獲工作人員批准前，正式開賽時間保持不變。 | 雙方隊長同意並獲工作人員核准前，正式開賽時間保持不變。 | 3 |
| 644 | `mab00d041496c` | Click a time slot to propose it | 點擊時段可直接填入提議時間 | 點選時段可直接填入提議時間 | 15 |
| 645 | `md0271d6a3c89` | Required when rejecting; optional when approving. | 拒絕申請時必填，批准時選填。 | 拒絕申請時必填，核准時選填。 | 3 |
| 646 | `mf6e908a16564` | Approve schedule change | 批准改期 | 核准改期 | 3 |

### shared.json（44）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 647 | `m010ba54c338a` | Copy beatmap ID | 複製譜面 ID | 複製圖譜 ID | 42 |
| 648 | `m067056b9ff5c` | Beatmap preview #{id} | 譜面預覽 #{id} | 圖譜預覽 #{id} | 42 |
| 649 | `m0950681f62d4` | Beatmap | 譜面 | 圖譜 | 42 |
| 650 | `m19a01ce484a3` | opens osu! profile in a new tab | 在新標籤頁開啟 osu! 主頁 | 在新分頁開啟 osu! 個人頁面 | 14, 28 |
| 651 | `m1f88699e6094` | Previous map | 上一張譜面 | 上一張圖譜 | 42 |
| 652 | `m249d4e2f61dc` | Enter a numeric osu! ID or canonical HTTPS osu! profile URL. | 請輸入數字 osu! ID 或官方 HTTPS 使用者主頁連結。 | 請輸入數字 osu! ID 或官方 HTTPS 使用者個人頁面連結。 | 14 |
| 653 | `m24b274dda498` | Next map | 下一張譜面 | 下一張圖譜 | 42 |
| 654 | `m2687f86ed678` | approved | 已批准 | 已核准 | 3 |
| 655 | `m325392e8dd28` | maps | 張譜面 | 張圖譜 | 42 |
| 656 | `m3d87a7bb60ad` | osu! API authentication is unavailable. Try again later. | osu! API 身份驗證暫不可用，請稍後重試。 | osu! API 身分驗證暫不可用，請稍後重試。 | 39 |
| 657 | `m4a14c12aaaed` | Jump to map | 跳轉至譜面 | 跳轉至圖譜 | 42 |
| 658 | `m50f46e6a9cd1` | The round referee policy changed. Refresh before saving. | 本輪執裁規則已變化，請刷新後保存。 | 本輪執裁規則已變化，請重新整理後儲存。 | 2, 19 |
| 659 | `m5859f704ec58` | Staff access is unavailable. Sign in again or contact the organizer. | 工作人員許可權暫不可用。請重新登入或聯絡主辦方。 | 工作人員權限暫不可用。請重新登入或聯絡主辦方。 | 22 |
| 660 | `m596eeca69691` | unannounced | 尚未公佈 | 尚未公布 | 40 |
| 661 | `m695e098a9f0e` | Search maps | 搜尋譜面 | 搜尋圖譜 | 42 |
| 662 | `m6c858e17ef8e` | osu! beatmap | osu! 譜面 | osu! 圖譜 | 42 |
| 663 | `m6e2e48e161b2` | Watch match recording | 觀看比賽錄像 | 觀看比賽錄影 | 23 |
| 664 | `m78643863b6f8` | Reset order | 重置順序 | 重設順序 | 20 |
| 665 | `m7f1c0914d4e2` | Map cards | 譜面卡片 | 圖譜卡片 | 42 |
| 666 | `m804df89b5190` | No approved scored games available for rating. | 暫無已批准的計分成績可供評分。 | 暫無已核准的計分成績可供評分。 | 3 |
| 667 | `m8119143f7094` | Staff access is required. | 需要工作人員許可權。 | 需要工作人員權限。 | 22 |
| 668 | `m87b42e40c2a2` | Approved | 已批准 | 已核准 | 3 |
| 669 | `m89c358116f26` | Looking up beatmap #{id}… | 正在查詢譜面 #{id}… | 正在查詢圖譜 #{id}… | 42 |
| 670 | `m8f1b63b5fa97` | You do not have permission for this operation. | 你沒有執行此操作的許可權。 | 你沒有執行此操作的權限。 | 22 |
| 671 | `m8f657a3819b9` | Both teams must have finalized published identities and rosters before reporting. | 報告結果前，兩支隊伍必須擁有已確定並公開的身份和陣容。 | 報告結果前，兩支隊伍必須擁有已確定並公開的身分和陣容。 | 39 |
| 672 | `m9048729b5825` | External beatmap | 外部譜面 | 外部圖譜 | 42 |
| 673 | `m99e4bbb11472` | Saved data is temporarily unavailable. | 已保存的資料暫時無法取得。 | 已儲存的資料暫時無法取得。 | 2 |
| 674 | `m9a79ca102bac` | osu! returned an invalid API authentication response. | osu! 返回的 API 身份驗證響應無效。 | osu! 返回的 API 身分驗證回應無效。 | 32, 39 |
| 675 | `ma16a09e075e4` | Beatmap ID unresolved | 譜面 ID 待核對 | 圖譜 ID 待核對 | 42 |
| 676 | `ma312d060dcde` | Beatmap ID or difficulty URL | 譜面 ID 或難度連結 | 圖譜 ID 或難度連結 | 42 |
| 677 | `ma52e4295d01a` | osu! returned an empty response. | osu! 返回空響應。 | osu! 返回空回應。 | 32 |
| 678 | `ma656107e99c7` | Statistics | 數據統計 | 資料統計 | 5 |
| 679 | `mbdd48652688b` | {value0}: map view | {value0}：譜面檢視 | {value0}：圖譜檢視 | 42 |
| 680 | `mbf38b78eb0e1` | Could not copy the beatmap ID. | 無法複製譜面 ID。 | 無法複製圖譜 ID。 | 42 |
| 681 | `mc45f4d607677` | Close map details | 關閉譜面詳情 | 關閉圖譜詳情 | 42 |
| 682 | `mc9fc74486180` | Preview beatmap #{id} | 預覽譜面 #{id} | 預覽圖譜 #{id} | 42 |
| 683 | `md293f00044ed` | Signed in as  | 當前登入： | 目前登入： | 41 |
| 684 | `md343e7a9a6e2` | Live draft | 實時選秀 | 即時選秀 | 26 |
| 685 | `md6c1c028a4fe` | Review the step order, tiebreak conditions and command settings. | 請檢查步驟順序、加賽條件與命令設置。 | 請檢查步驟順序、加賽條件與命令設定。 | 21 |
| 686 | `md896e6e7fe0d` | Approved result | 已批准結果 | 已核准結果 | 3 |
| 687 | `md8ca74ce14e3` | Invalid beatmap attribute request. | 譜面屬性請求無效。 | 圖譜屬性請求無效。 | 42 |
| 688 | `me03e72ffc1ec` | Rating unavailable; approved score data needs review. | 暫無評分，已批准的成績資料需要複核。 | 暫無評分，已核准的成績資料需要複核。 | 3 |
| 689 | `me7ff1ff018e4` | Information page | 比賽主頁 | 賽事資訊頁 | 14 |
| 690 | `mf3ffcfafdc15` | Beatmap {value0} | 譜面 {value0} | 圖譜 {value0} | 42 |

### site.json（11）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 691 | `m1974fb911d5a` | Staff dashboard | 工作人員控制檯 | 工作人員控制台 | 29 |
| 692 | `m1d5e67eca0b0` | The next edition has not been announced yet. | 下一屆賽事尚未公佈。 | 下一屆賽事尚未公布。 | 40 |
| 693 | `m2ec069e75227` | Sign-in is temporarily unavailable. Public tournament information remains accessible. | 登入暫不可用，公開賽事資訊仍可訪問。 | 登入暫不可用，公開賽事資訊仍可查看。 | 24 |
| 694 | `m49fe0de327b9` | Registration not announced | 報名尚未公佈 | 報名尚未公布 | 40 |
| 695 | `m67b696468610` | Dashboard | 控制檯 | 控制台 | 29 |
| 696 | `m9eb9d46a6790` | Account actions | 賬戶操作 | 帳號操作 | 30 |
| 697 | `ma53bcafb67d9` | Dashboards | 控制檯選擇 | 控制台選擇 | 29 |
| 698 | `mb40572aafd15` | Not announced | 尚未公佈 | 尚未公布 | 40 |
| 699 | `mbd249ec742b9` | Priority order: visitor choice → current edition default → site default. | 顯示優先順序：訪客自選 → 當前屆次預設 → 全站預設。 | 顯示優先順序：訪客自選 → 目前屆次預設 → 全站預設。 | 41 |
| 700 | `mf26c0f083826` | OCLR is run by its community organizing team. Public staff profiles have not been announced. | OCLR 由社群主辦團隊運營。尚未公佈工作人員公開資料。 | OCLR 由社群主辦團隊營運。尚未公布工作人員公開資料。 | 40, 44 |
| 701 | `navigation_home` | Home | 主頁 | 首頁 | 14 |

### staff.json（6）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 702 | `m2232ace8ca3d` | Revoke staff access? | 撤銷工作人員許可權？ | 撤銷工作人員權限？ | 22 |
| 703 | `ma5eacc6c5dde` | Grant staff access? | 授予工作人員許可權？ | 授予工作人員權限？ | 22 |
| 704 | `maab7cd647f90` | Publish {value0}'s osu! username, avatar/profile link and {value1} role for {value2}. Edition-scoped roles appear only while that tournament is public. Other private grants stay hidden. | 公開 {value0} 的 osu! 使用者名稱、頭像、主頁連結和 {value1} 職務，範圍：{value2}。賽事範圍職務僅在賽事公開時顯示。其他非公開授權保持隱藏。 | 公開 {value0} 的 osu! 使用者名稱、頭像、個人頁面連結和 {value1} 職務，範圍：{value2}。賽事範圍職務僅在賽事公開時顯示。其他非公開授權保持隱藏。 | 14 |
| 705 | `mad9387260e80` | Remove {value0}'s {value1} role for {value2}. Other grants remain active. This applies to existing sessions on the next authorization check. | 撤銷 {value0} 的 {value1} 職務，範圍：{value2}。其他授權保留，下次許可權檢查即對現有會話生效。 | 撤銷 {value0} 的 {value1} 職務，範圍：{value2}。其他授權保留，下次權限檢查即對現有工作階段生效。 | 22, 25 |
| 706 | `mcc552ea09227` | ACCESS CONTROL | 許可權管理 | 權限管理 | 22 |
| 707 | `md932e8012305` | Retained for audit | 保留稽核軌跡 | 保留審核軌跡 | 4 |

### statistics.json（7）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 708 | `m3f19d55259df` | MP beatmaps; historical mappool unavailable | MP 譜面（歷史圖池未記錄） | MP 圖譜（歷史圖池未記錄） | 42 |
| 709 | `m4de30f335098` | I reviewed the MP beatmaps because the historical mappool is incomplete. | 歷史圖池不完整，我已核對 MP 中的正式比賽譜面。 | 歷史圖池不完整，我已核對 MP 中的正式比賽圖譜。 | 42 |
| 710 | `m4e35599bffc5` | Map ID | 譜面 ID | 圖譜 ID | 42 |
| 711 | `m540b369a6316` | Approve & publish statistics | 批准並公開統計 | 核准並公開統計 | 3 |
| 712 | `m5b8d47e8f657` | Each included game counts as one appearance, including failed plays with a recorded score. Relative score is the player's score divided by the highest player score in that game, then averaged. Accuracy is the arithmetic mean of recorded accuracy values; its coverage is shown. Different score systems and small samples should be compared with care. Forfeits without games are excluded. | 每張計入的譜面記作一次出場，包含有分數記錄的未通過成績。相對得分為選手得分除以該圖最高選手得分後取平均。準確率為有記錄值的算術平均，並顯示記錄涵蓋圖數。不同計分制及較少出場樣本應謹慎比較。沒有遊戲記錄的棄權不計入。 | 每張計入的圖譜記作一次出場，包含有分數記錄的未通過成績。相對得分為選手得分除以該圖最高選手得分後取平均。準確率為有記錄值的算術平均，並顯示記錄涵蓋圖數。不同計分制及較少出場樣本應謹慎比較。沒有遊戲記錄的棄權不計入。 | 42 |
| 713 | `m835611c5c727` | Approved public MP scores | 已批准的公開 MP 成績 | 已核准的公開 MP 成績 | 3 |
| 714 | `ma9a22b401461` | Import MP history into a private statistics draft, review scoring games, then approve and publish. Existing match results stay unchanged. | 匯入 MP 記錄至非公開統計草稿，審核計分遊戲後批准並公開。既有對局結果保持不變。 | 匯入 MP 記錄至非公開統計草稿，審核計分遊戲後核准並公開。既有對局結果保持不變。 | 3 |

### streaming.json（6）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 715 | `m1ceeb785cfab` | Edit match recording | 編輯比賽錄像 | 編輯比賽錄影 | 23 |
| 716 | `m79578142fd3b` | Saving will remove the recording link. | 儲存後將移除錄像連結。 | 儲存後將移除錄影連結。 | 23 |
| 717 | `m8e5a9b32c101` | Recording URL | 錄像連結 | 錄影連結 | 23 |
| 718 | `m968622102e54` | Enter a valid HTTPS recording URL. | 請輸入有效的 HTTPS 錄像連結。 | 請輸入有效的 HTTPS 錄影連結。 | 23 |
| 719 | `me90ae7e535c0` | Add match recording | 添加比賽錄像 | 新增比賽錄影 | 11, 23 |
| 720 | `mffbe1c32e6a9` | Cancelled fixtures cannot accept a recording. | 已取消的對局不能添加錄像。 | 已取消的對局不能新增錄影。 | 11, 23 |

### teams.json（17）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 721 | `m040f52c064aa` | Publish all team identities? | 公開所有隊伍身份？ | 公開所有隊伍身分？ | 39 |
| 722 | `m05029fd2ebb4` | Use approved team names. Roster capacity includes the captain; leave it blank when not confirmed. Public identities update on Save. | 使用已批准的隊名。人數上限包含隊長，未確認時請留空。儲存後會更新公開身份。 | 使用已核准的隊名。人數上限包含隊長，未確認時請留空。儲存後會更新公開身分。 | 3, 39 |
| 723 | `m11550e5bfcf1` | Publish approved group assignments | 公開已批准的分組 | 公開已核准的分組 | 3 |
| 724 | `m1a8d9e74fa8d` | Finalized team identity is immutable. | 已確定隊伍的身份不可更改。 | 已確定隊伍的身分不可更改。 | 39 |
| 725 | `m23de53849d0d` | Hide team identity | 隱藏隊伍身份 | 隱藏隊伍身分 | 39 |
| 726 | `m2a9bd32943d3` | Save these team identities? | 儲存這些隊伍身份？ | 儲存這些隊伍身分？ | 39 |
| 727 | `m2f7909e9ebb4` | Open live draft | 開啟實時選秀 | 開啟即時選秀 | 26 |
| 728 | `m447a77e43ddc` | Only publish identities approved by the organizers. Rosters remain hidden until finalized and approved separately. | 僅可公開經主辦方批准的身份。陣容在最終確定並另外批准前保持隱藏。 | 僅可公開經主辦方核准的身分。陣容在最終確定並另外核准前保持隱藏。 | 3, 39 |
| 729 | `m500019200590` | Save approved Group Stage configuration? | 儲存已批准的小組賽配置？ | 儲存已核准的小組賽配置？ | 3 |
| 730 | `m5c25d3faf47e` | This releases the finalized players’ and coaches’ osu! IDs and display names. Verify organizer approval. | 這將公開已確認選手和教練的 osu! ID 與顯示名稱。請確認主辦方已批准。 | 這將公開已確認選手和教練的 osu! ID 與顯示名稱。請確認主辦方已核准。 | 3 |
| 731 | `m62d3997b8ec8` | Publish the captain first. Rosters require finalized teams and published identity. | 請先公開隊長。陣容需要已確定隊伍和公開身份。 | 請先公開隊長。陣容需要已確定隊伍和公開身分。 | 39 |
| 732 | `m843166c5e6d6` | Approved team identities will appear here when released. | 已批准的隊伍身份將在釋出後顯示於此。 | 已核准的隊伍身分將在釋出後顯示於此。 | 3, 39 |
| 733 | `ma21c1b1112d7` | Select a team card, then choose where to move it. | 選中隊伍卡片後，選擇要移入的小組。 | 選取隊伍卡片後，選擇要移入的小組。 | 16 |
| 734 | `mbd6a19ac2b81` | Move selected team here | 將選中隊伍移至此處 | 將選取隊伍移至此處 | 16 |
| 735 | `mc472af96ee5c` | Approved team name | 已批准隊名 | 已核准隊名 | 3 |
| 736 | `mc763c59ecfa4` | Publish team identity | 公開隊伍身份 | 公開隊伍身分 | 39 |
| 737 | `mddfc75f2e0b1` | Publish all team identities | 公開所有隊伍身份 | 公開所有隊伍身分 | 39 |

### tournaments.json（27）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 738 | `m0b621b661928` | Approved criteria only | 僅使用已批准條件 | 僅使用已核准條件 | 3 |
| 739 | `m12985a0983ad` | Only save organizer-approved rules. Unconfigured scoring cannot produce an official result; unconfigured standings cannot produce a ranking. | 僅儲存經主辦方批准的規則。未配置計分規則時無法生成正式結果；未配置排名規則時無法生成排名。 | 僅儲存經主辦方核准的規則。未配置計分規則時無法生成正式結果；未配置排名規則時無法生成排名。 | 3 |
| 740 | `m181672ca29cc` | Tournament dashboard | 賽事控制檯 | 賽事控制台 | 29 |
| 741 | `m2f443935815d` | Configure approved group ranking rules | 配置已批准的小組排名規則 | 配置已核准的小組排名規則 | 3 |
| 742 | `m3384c9651328` | Publishing makes approved information public. Registration stays paused until explicitly enabled in Registration settings. | 公開將使已批准的資訊對外可見。報名仍須在報名設定中明確啟用。 | 公開將使已核准的資訊對外可見。報名仍須在報名設定中明確啟用。 | 3 |
| 743 | `m3e812471b9d0` | The format and results are not yet published, or finalized team rosters are awaiting approval. | 賽制與結果尚未釋出，或最終隊伍陣容仍待批准。 | 賽制與結果尚未釋出，或最終隊伍陣容仍待核准。 | 3 |
| 744 | `m5950812831dd` | Rules have not been published for this edition. Check the registration page for current availability. | 本屆賽事尚未釋出規則。請在報名頁面檢視當前開放情況。 | 本屆賽事尚未釋出規則。請在報名頁面檢視目前開放情況。 | 41 |
| 745 | `m59adcafd27fc` | Configure approved scoring rules | 配置已批准的計分規則 | 配置已核准的計分規則 | 3 |
| 746 | `m5a41868a6d4f` | Approved Group Stage assignments | 已批准的小組賽分組 | 已核准的小組賽分組 | 3 |
| 747 | `m6288fe03a534` | Save approved round rules | 儲存已批准的輪次規則 | 儲存已核准的輪次規則 | 3 |
| 748 | `m73d8340358a9` | Live tournament information is temporarily unavailable. Confirmed rules and dates remain accessible. | 實時賽事資訊暫不可用。已確認規則和日期仍可訪問。 | 即時賽事資訊暫不可用。已確認規則和日期仍可查看。 | 24, 26 |
| 749 | `m782311e44383` | Only unused blank drafts can be deleted. Current and earlier saved content must be empty. | 僅可刪除未使用的空白草稿。目前及過往保存內容均須為空。 | 僅可刪除未使用的空白草稿。目前及過往儲存內容均須為空。 | 2 |
| 750 | `m8951cea91b76` | Review tournament identity, public wording and the effect on visibility before confirming. | 確認前請核對賽事身份、公開文案和可見性變更。 | 確認前請核對賽事身分、公開文案和可見性變更。 | 39 |
| 751 | `m8d01e2ae3815` | Approved round label | 已批准的輪次名稱 | 已核准的輪次名稱 | 3 |
| 752 | `m94a6d673d9ee` | Scroll across rounds. Switch to Schedule for a chronological list. | 可橫向滾動檢視各輪次，或切換至賽程檢視按時間排列的對局。 | 可橫向捲動檢視各輪次，或切換至賽程檢視按時間排列的對局。 | 17 |
| 753 | `m9ee665cdc49d` | Customize URL | 自定義連結 | 自訂連結 | 12 |
| 754 | `mb440b57d5f9c` | Shown in the bottom-left key rules widget on the Referee Panel in this exact order. Drag the handle or use the arrow buttons to reorder. | 將依此順序顯示於執裁面板左下角的重點規則小窗。可拖曳手把或點擊上下按鈕調整順序。 | 將依此順序顯示於執裁面板左下角的重點規則小窗。可拖曳把手或點選上下按鈕調整順序。 | 15, 45 |
| 755 | `mb73ef646658b` | {value0} bracket; scroll horizontally | {value0} 對陣圖，可橫向滾動 | {value0} 對陣圖，可橫向捲動 | 17 |
| 756 | `mbb10f74940b7` | Rules to be announced | 規則待公佈 | 規則待公布 | 40 |
| 757 | `mc4c949ba644a` | No tournaments announced yet. | 暫無已公佈賽事。 | 暫無已公布賽事。 | 40 |
| 758 | `mc8eea82a6ed3` | Only pending saved match reviews with a score can be approved. | 只能核准已保存且有比分的待覆核對局。 | 只能核准已儲存且有比分的待覆核對局。 | 2 |
| 759 | `mca4442da33d2` | Main page | 主頁面 | 首頁 | 14 |
| 760 | `mdb3fe83315b8` | Add approved public copy before publishing. | 公開前請填寫已批准的介紹。 | 公開前請填寫已核准的介紹。 | 3 |
| 761 | `me6cb4ccdd76d` | TOURNAMENT DASHBOARD | 賽事控制檯 | 賽事控制台 | 29 |
| 762 | `mf2dde8dbbb9e` | Configure approved rules | 配置已批准的規則 | 配置已核准的規則 | 3 |
| 763 | `mfa7ea889103e` | Only blank drafts that have never been used can be deleted. Saved history is retained; the draft will disappear from tournament pages. | 僅可刪除從未使用的空白草稿。保存歷史會保留，草稿將從賽事頁面中移除。 | 僅可刪除從未使用的空白草稿。儲存紀錄會保留，草稿將從賽事頁面中移除。 | 2 |
| 764 | `mfd37655af0ed` | Approved artwork | 已批准圖片 | 已核准圖片 | 3 |

### wiki.json（5）

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 765 | `m3ddab86da3a0` | Read the current tournament's {informationPage} for registration dates, eligibility and the schedule. | 閱讀當前主賽的{informationPage}，了解報名時間、參賽條件與賽程。 | 閱讀目前主賽的{informationPage}，了解報名時間、參賽條件與賽程。 | 41 |
| 766 | `m50d5eac6519c` | . The community shares tournament announcements, team discussions and multiplayer sessions. Open {informationPage} in the header for this season's registration and stages. | 。社群用於賽事通知、隊伍交流和日常連線；當前賽季的報名入口與階段安排可從頂部{informationPage}進入。 | 。社群用於賽事通知、隊伍交流和日常連線；目前賽季的報名入口與階段安排可從頂部{informationPage}進入。 | 41 |
| 767 | `m74f1e5ea8157` | If a Captain deliberately keeps back-row players from playing to trigger this rule, report it to the organizing committee. | 若 Captain 故意不讓後排選手上場以觸發此條規則，可向組委會舉報。 | 若 Captain 故意不讓後排選手上場以觸發此條規則，可向主辦方檢舉。 | 27, 47 |
| 768 | `mac169cea45b5` | Click to enlarge | 點擊放大 | 點選放大 | 15 |
| 769 | `md7fc4861834c` | The community shares tournament announcements, team discussions and everyday chat. Open the {informationPage} at the top of the page for this season's registration and stages. | 社群用於賽事通知、隊伍交流和日常聊天；當前賽季的報名入口與階段安排可從頁面頂部的{informationPage}進入。 | 社群用於賽事通知、隊伍交流和日常聊天；目前賽季的報名入口與階段安排可從頁面頂部的{informationPage}進入。 | 41 |

## 追加：工作台 → 工作臺（4）

其中兩列已在主表出現（`mae8fc3f97dd6`、`mf40532820d13`），該處只補上工作臺；本表列出最終套用文字。

| # | key | English | 現譯 | 建議 | 問題 |
|---:|---|---|---|---|---|
| 770 | `m6407868ac62d` | In workbench · {category} | 已在工作台 · {category} | 已在工作臺 · {category} | 48 |
| 771 | `mae455a36dba8` | Read your referee workspace and records | 讀取你的執裁工作台和紀錄 | 讀取你的執裁工作臺和紀錄 | 48 |
| 772 | `mae8fc3f97dd6` | This will remove the candidate and its comments from the workbench. | 這會從工作台移除候選譜面及其留言。 | 這會從工作臺移除候選圖譜及其留言。 | 42, 48 |
| 773 | `mf40532820d13` | This beatmap is not in the workbench, and live lookup is unavailable in read-only mode. | 該譜面不在目前工作台內，且唯讀模式下無法即時查詢外部譜面。 | 該圖譜不在目前工作臺內，且唯讀模式下無法即時查詢外部圖譜。 | 42, 48 |

## 刻意不改

- 「工作臺」已統一：原「工作台」4 處改為「工作臺」，其餘 20 處不動。
- 「提交」52 處：台灣表單也用「提交」，與「送出」並存；未列入。
- 「你」97 處、「您」5 處：敬稱不一致，但不是語意錯誤。
- 「舞臺」「平台」等 `臺` 寫法：台灣標準字形，保留。
- `Mappooler → 選圖`、`Replayer → 打圖錄像`、`圖池` 等已確認術語：保留。
- 賽事 Ban 的「禁用圖譜」「禁用次數」保留「禁用」；功能停用義的「已禁用／禁用 FM」也保留，未改為「停用」。

## 後續

1. 本次已套用 P1（#46 除外）、P2 #39／#40／#42／#43、句子級修正與 #48；`messages/zh-Hant` 本次共 729 個值變更（工作樹合計 730），鍵集合與順序未變。
2. 依本機偏好未執行 `npm run i18n:extract`、`npm run test:i18n` 或其他 npm 檢查；已逐檔確認 JSON 可解析、三語鍵集合一致。需要時再於可接受的環境補跑 i18n 檢查。
3. #41（`當前 → 目前`，49 處）與 #46（功能停用義的「已禁用／禁用 FM」）保留未套用；若之後要處理，可單獨討論。
4. 這批中文用語變更仍屬主辦方審閱範圍；本表只記錄本次已套用的內容。
