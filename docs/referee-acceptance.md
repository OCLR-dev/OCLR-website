# Referee match and recovery acceptance (#525, #526)

This is an explicitly invoked cross-process rehearsal. It uses a production
website build, PostgreSQL, Chromium desktop/mobile, and the **actual pinned
OCLR IRC Main classes** (`OclrSession`, `OclrRelay`, `IrcSession` and the SQLite
creation journal) in a separate Node process. HTTP authorization/consent,
loopback callback, Bearer reads, relay requests and TCP IRC messages cross real
process boundaries. Only identities, provider responses and the IRC server are
synthetic. No live osu! consent, real Bancho room, Electron renderer or native
Windows/Linux lifecycle acceptance is implied.

## Reproduce

Use Node 24, `npm ci` in both checkouts, an explicitly isolated database with a
`test` name segment, and an installed Playwright Chromium or Chrome channel.
Migrate that database and build the website first. Do not use the persistent
preview database. The suite truncates **only its explicitly supplied test DB**
before each scenario; run it without other tests sharing that database.

```sh
export TEST_DATABASE_URL='postgresql://test-user@127.0.0.1:55481/oclr_acceptance_test'
DATABASE_URL="$TEST_DATABASE_URL" npm run db:migrate
npm run build
export OCLR_IRC_CHECKOUT='/absolute/path/to/OCLR-IRC'
export OCLR_IRC_EXPECTED_SHA='4e5afac132b3ad70ab70acb926664227c7d57bd5'
PLAYWRIGHT_CHANNEL=chrome npm run test:referee:acceptance
```

The runner rejects a different desktop SHA or modified Main/shared sources.
The suite owns `127.0.0.1:31475`, checks for port occupancy and refuses to reuse
an existing server. It starts/stops only its own website and desktop processes.
IRC and authorization callback ports are allocated by the OS on loopback.
The worker advances its test-only monotonic clock to exercise unsupported-command
acknowledgement timeouts without a 15-second wait for every invitation. It then
uses the real explicit operation-review entry point. Database timestamps are
backdated only for the expiry fault cases. Neither control exists in production.
Temporary SQLite/provider/server-log files are removed at teardown. Browser
traces and automatic screenshots are disabled so callback codes, tokens and cookies cannot
enter those artifacts. An explicit synthetic workspace screenshot is taken only
after authorization, never on a callback/consent page. Attachments contain scenario/commit/score/status evidence,
never credentials or authorization responses. Production host settings are not
changed. This suite is not added to ordinary push/PR CI.

## Match matrix (#525)

Both desktop and mobile run the same scenarios, using two teams of six saved
English identities, three active players per game, BO9 and
NM5 / HD2 / HR2 / DT3 / FM2 / TB1.

| Step                             | Assertion                                                                                                                                             |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser consent and desktop read | Actual PKCE, one-time exchange, loopback callback and strict desktop response schemas; assigned fixture selected                                      |
| Website room creation            | One `!mp make` TCP write, verified room History and referee list, binding recovered after creation                                                    |
| Preparation                      | All twelve saved username invitations and saved rule command cross HTTP/TCP once each; unsupported replies remain unknown until explicit review       |
| Order                            | Same team may independently hold first Ban and first Pick; explicit Apply persists                                                                    |
| Ban/undo                         | Two Bans, reverse undo restores availability, original event retained, re-record succeeds                                                             |
| Pick and IRC                     | One saved selection per click; notice/map/Mods sequence has exact scoped receipts and never adds a second selection                                   |
| Replay and correction            | Aborted attempt, tied replay, valid second replay; third replay rejected without revision change; manual winner correction recomputes score           |
| Normal game                      | Bound MP polling updates the next completed game; provider read uses the real parser/scorer; FM/TB and replay remain manual                           |
| Early finish                     | 5:1, no more selections after completion                                                                                                              |
| Tiebreaker                       | 4:4 reaches the reserved TB, final 5:4                                                                                                                |
| Reload                           | Score and attempts restored without another TCP command                                                                                               |
| Saved MP review                  | Tied attempt in the first MP; completed series in a second MP; exact import/game/fingerprint links, no beatmap-only pairing                           |
| Publication                      | Referee submission remains private, Referee approval denied, Admin UI approve/publish required; public score and downstream winner resolve afterwards |

Multiple MP evidence here means the first tied attempt belongs to one room and
the full valid series after that replay belongs to the next room. It does not
claim that the existing single-source official-result submission can combine a
winning series split across separate MP rooms.

## Fault and handoff matrix (#526)

| Injection                                    | Expected recovery                                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Browser queue response lost after commit     | Retry same key returns one command; changed payload conflicts; exactly one socket write                 |
| Command claim response lost after commit     | Desktop never receives command, no socket write; `sending` becomes `unknown`; no automatic replay       |
| Sent without Bancho response                 | Terminal `unknown` after deadline; unresolved local operation requires explicit review                  |
| Confirmation HTTP response lost after commit | Website preserves `confirmed`; reconnect cannot send the command again                                  |
| Queued command never claimed                 | `failed` after deadline even if desktop stops polling; saved-only GET does not write                    |
| Heartbeat expiry                             | Website reports disconnected and preserves saved ledger                                                 |
| Website unavailable and process restart      | Real HTTP fails while down; same database ledger and terminal statuses recover after restart            |
| Competing browsers                           | One in-flight command; one success and one revision conflict, no duplicate selection                    |
| Legacy intent changed after send             | Exact Bancho response yields `record_failed`, saved revision/score unchanged                            |
| Assignment/role/session revocation           | Subsequent control/read denied; old desktop clears private panel                                        |
| Successor                                    | New browser consent and explicit binding restore the saved ledger; old connection cannot regain control |
| Cross-edition / fixture switch               | Wrong edition denied; choosing another assigned fixture stops the previous relay                        |

## Defect found

Previously a saved-only IRC read exposed raw `queued`/`sending`/`sent` rows even
after their deadlines. If the desktop stopped polling, the UI could stay busy
forever. Receipt processing also preceded expiry, allowing an overdue receipt
to revive a command before the timeout check. Reads now derive expired status
without mutating storage; relay transactions persist expiry **before** handling
receipts. They do not retry IRC commands or overwrite a human BP decision.

The mobile rehearsal also reproduced the fixed IRC console intercepting the
Apply order button. Below 700px the console is now an ordinary grid row before
the workflow, with its existing bounded message scroll area. It no longer covers
workflow controls; desktop positioning stays fixed. The browser scenarios use
normal clicks, never forced clicks or script activation to bypass an overlay.

The rehearsal result and exact tested website commit are recorded in the PR and
issues; current CI status is separate. The parent #312/#317 retain their remaining
real-provider, platform and complete appearance/review gates.

## Recorded local rehearsal — 2026-11-01 (Asia/Taipei)

- Desktop source: `4e5afac132b3ad70ab70acb926664227c7d57bd5`, clean Main/shared.
- Website feature commits: `9ccacd36` (harness/mobile fix) and `ed2caf5d`
  (expiry fix/regressions), integrated with main's independent #642 update.
  The PR/issue evidence records the final full website SHA.
- Node 24, PostgreSQL 17, macOS; real local HTTP/TCP and SQLite.
- Cross-process Chromium desktop/mobile: **14 passed** in 7.5 minutes,
  including all twelve invitations exactly once in each match scenario.
- Full unit/isolated-DB suite: **252 files, 2133 passed, 2 skipped**.
- New read-only expiry/late legacy receipt regressions are included in that suite.
- The explicit mobile workspace screenshot was inspected: Apply order is visible,
  pointer clicks succeed and there is no horizontal page overflow.
- No live osu! consent/Bancho room, native Electron UI, Windows/Linux recovery,
  complete appearance matrix or production deployment was performed.

These results are agent-performed controlled rehearsals. They do not replace
the separate organizer/live-provider acceptance still tracked by #498 and IRC
#2/#3, or the remaining #312/#317 review gates.

## 配置依賴一鍵核對（#766）

當圖池、規則或隊伍依賴與已保存的執裁配置不同時，執裁面板在賽前準備上方提供「重新確認對局配置」。入口亦接受固定 `#referee-dependencies` 錨點，供 OCLR IRC 導頁並將焦點移到核對區；載入或跳轉本身不寫入。

點擊後先以 no-store 取得目前工作區，再使用最新 revision／dependencyFingerprint 呼叫既有 `reconfirm_dependencies`。依賴已相符時只更新畫面，不新增核對事件。已有生效的選禁步驟時保留記錄並提示先撤銷，沒有批次撤銷或覆寫。只讀／模擬／不確定儲存結果時停用；未知結果沿用同一 requestKey 重試，版本衝突仍由伺服器拒絕。

已有核准賽果的對局顯示已核准狀態，並可查看保存的 Ban／Pick 與逐圖紀錄。裁判頁只對仍需核對配置的對局提示撤回。

沿用現有三語訊息及 MainSheet 明暗外觀。合成互動、隔離資料庫及畫面證據見 [#766 驗證](verification/issue-766/README.md)。真實網站部署／桌面瀏覽器聯調另行驗收。

## 復原撤回的選禁（#1281）

在「裁判暫記比分」旁按「復原撤回的 Ban / Pick」，可找回原本的選禁、EX 宣告、開賽與重賽記錄、勝方及暫記比分。連續撤回多步時，每按一次會復原最近撤回的一步。重新載入頁面後仍可復原，新的 BP 決定、順序或規則變更、重新確認配置則會結束這次復原機會。

對局改為「已結束」後仍可復原誤撤的步驟。裁判台依原來保存的配置還原，修正歷史會列出撤回及復原。配置核對與正式賽果審核仍需各自完成。
