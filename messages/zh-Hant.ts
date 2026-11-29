import account from "./zh-Hant/account.json" with { type: "json" };
import admin from "./zh-Hant/admin.json" with { type: "json" };
import archive from "./zh-Hant/archive.json" with { type: "json" };
import awards from "./zh-Hant/awards.json" with { type: "json" };
import developer from "./zh-Hant/developer.json" with { type: "json" };
import draft from "./zh-Hant/draft.json" with { type: "json" };
import fixtures from "./zh-Hant/fixtures.json" with { type: "json" };
import legacy from "./zh-Hant/legacy.json" with { type: "json" };
import liru from "./zh-Hant/liru.json" with { type: "json" };
import mappool from "./zh-Hant/mappool.json" with { type: "json" };
import news from "./zh-Hant/news.json" with { type: "json" };
import oclChess from "./zh-Hant/ocl-chess.json" with { type: "json" };
import pickem from "./zh-Hant/pickem.json" with { type: "json" };
import players from "./zh-Hant/players.json" with { type: "json" };
import practice from "./zh-Hant/practice.json" with { type: "json" };
import ratings from "./zh-Hant/ratings.json" with { type: "json" };
import referee from "./zh-Hant/referee.json" with { type: "json" };
import registration from "./zh-Hant/registration.json" with { type: "json" };
import results from "./zh-Hant/results.json" with { type: "json" };
import schedule from "./zh-Hant/schedule.json" with { type: "json" };
import shared from "./zh-Hant/shared.json" with { type: "json" };
import site from "./zh-Hant/site.json" with { type: "json" };
import staff from "./zh-Hant/staff.json" with { type: "json" };
import statistics from "./zh-Hant/statistics.json" with { type: "json" };
import streaming from "./zh-Hant/streaming.json" with { type: "json" };
import teams from "./zh-Hant/teams.json" with { type: "json" };
import tournaments from "./zh-Hant/tournaments.json" with { type: "json" };
import wiki from "./zh-Hant/wiki.json" with { type: "json" };

const messages: { ui: Record<string, string> } = {
  ui: {
    ...account,
    ...admin,
    ...archive,
    ...awards,
    ...developer,
    ...draft,
    ...fixtures,
    ...legacy,
    ...liru,
    ...mappool,
    ...news,
    ...oclChess,
    ...pickem,
    ...players,
    ...practice,
    ...ratings,
    ...referee,
    ...registration,
    ...results,
    ...schedule,
    ...shared,
    ...site,
    ...staff,
    ...statistics,
    ...streaming,
    ...teams,
    ...tournaments,
    ...wiki,
  },
};

export default messages;
