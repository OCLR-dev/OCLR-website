import { createRoot } from "react-dom/client";
import "../../src/app/globals.css";
import "../../src/app/public-tournament.css";
import "../../src/app/workspace.css";
import "../../src/app/tournaments/[edition]/event-pages.css";
import "../../src/app/tournaments/[edition]/information.css";
import matchDetailsStyles from "../../src/components/match-details.module.css";
import teamWorkspaceStyles from "../../src/components/team-workspace.module.css";
import registrationStyles from "../../src/components/registration-list.module.css";
import dashboardStyles from "../../src/app/dashboard/dashboard.module.css";

const params = new URLSearchParams(location.search);
document.title = "Narrow-width shared layout boundaries";
document.documentElement.lang = params.get("locale") ?? "zh-Hans";
document.documentElement.dataset.theme = params.get("theme") ?? "light";
document.documentElement.dataset.appearance =
  params.get("appearance") ?? "default";

createRoot(document.getElementById("root")!).render(
  <main className="themed-site private-site">
    <div className="page">
      <section className="panel" data-boundary="event-matches">
        <h2>赛程表</h2>
        <div className="event-matches-wrap">
          <table className="event-matches">
            <thead>
              <tr>
                <th>时间</th>
                <th>对阵</th>
                <th>比分</th>
                <th>裁判</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>12/14 20:00</td>
                <td>红队 vs 蓝队</td>
                <td>5 - 3</td>
                <td>SyntheticRef</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel info-section" data-boundary="info-table">
        <h2>规则表</h2>
        <table>
          <thead>
            <tr>
              <th>轮次</th>
              <th>赛制</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>小组赛</td>
              <td>BO9 · 4v4 · 1 Ban</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section
        className={`panel ${matchDetailsStyles.details}`}
        data-boundary="match-scores"
      >
        <h2>对局成绩表</h2>
        <div className="table-scroll">
          <table className={matchDetailsStyles.scores}>
            <thead>
              <tr>
                <th scope="col">选手</th>
                <th scope="col">分数</th>
                <th scope="col">准度</th>
                <th scope="col">最大连击</th>
                <th scope="col">Mod</th>
                <th scope="col">评级</th>
              </tr>
            </thead>
            <tbody>
              <tr data-lobby-team="red">
                <th scope="row">Synthetic Player LongName</th>
                <td data-col="score">912,450</td>
                <td>98.45%</td>
                <td>1,234x</td>
                <td>HD</td>
                <td>S</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel" data-boundary="admin-teams">
        <h2>队伍管理</h2>
        <div className={teamWorkspaceStyles.table}>
          <div className={teamWorkspaceStyles.teamRow}>
            <div style={{ gridArea: "team" }}>Synthetic Alpha</div>
            <div style={{ gridArea: "group" }}>Group A</div>
            <div
              className={teamWorkspaceStyles.person}
              style={{ gridArea: "captain" }}
            >
              <span>VeryLongCaptainUsernameForNarrowCheck</span>
            </div>
            <div
              className={teamWorkspaceStyles.roster}
              style={{ gridArea: "roster" }}
            >
              6 / 6
            </div>
            <div
              className={teamWorkspaceStyles.rowActions}
              style={{ gridArea: "actions" }}
            >
              <div className={teamWorkspaceStyles.actions}>
                <button type="button" className="secondary">
                  编辑
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section
        className={`panel ${registrationStyles.root}`}
        data-boundary="admin-registrations"
      >
        <h2>报名审核</h2>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>玩家</th>
                <th>osu! ID</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className={registrationStyles.tdPlayer}>
                  Synthetic Applicant
                </td>
                <td>#12345678</td>
                <td>待审核</td>
                <td>
                  <div className="registration-review-actions">
                    <button type="button" className="secondary">
                      审核
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel" data-boundary="profile-bws">
        <h2>选手指标卡</h2>
        <div className="bws-card">
          <div>
            <span>当前排名</span>
            <strong>#12,345</strong>
          </div>
          <div>
            <span>PP</span>
            <strong>5,432</strong>
          </div>
          <div>
            <span>BWS</span>
            <strong>#10,200</strong>
          </div>
          <div>
            <span>徽章</span>
            <strong>1</strong>
          </div>
        </div>
      </section>

      <section className="panel" data-boundary="bracket-and-empty">
        <div className="bracket-toolbar">
          <div className="bracket-toolbar-group" />
          <label className="bracket-team-tracker">
            <span>追踪队伍</span>
            <select defaultValue="">
              <option value="">全部队伍</option>
              <option value="alpha">Synthetic Alpha</option>
            </select>
          </label>
        </div>
        <div className="empty-state">暂无对局记录</div>
        <div data-boundary="dashboard-meta">
          <span>S11</span>
          <span className={dashboardStyles.metaDot} aria-hidden="true">
            ·
          </span>
          <span>小组赛</span>
        </div>
      </section>
    </div>
  </main>,
);
