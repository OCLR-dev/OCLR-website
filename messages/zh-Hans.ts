import account from "./zh-Hans/account.json" with { type: "json" };
import admin from "./zh-Hans/admin.json" with { type: "json" };
import archive from "./zh-Hans/archive.json" with { type: "json" };
import awards from "./zh-Hans/awards.json" with { type: "json" };
import developer from "./zh-Hans/developer.json" with { type: "json" };
import draft from "./zh-Hans/draft.json" with { type: "json" };
import fixtures from "./zh-Hans/fixtures.json" with { type: "json" };
import legacy from "./zh-Hans/legacy.json" with { type: "json" };
import liru from "./zh-Hans/liru.json" with { type: "json" };
import mappool from "./zh-Hans/mappool.json" with { type: "json" };
import news from "./zh-Hans/news.json" with { type: "json" };
import oclChess from "./zh-Hans/ocl-chess.json" with { type: "json" };
import pickem from "./zh-Hans/pickem.json" with { type: "json" };
import players from "./zh-Hans/players.json" with { type: "json" };
import practice from "./zh-Hans/practice.json" with { type: "json" };
import ratings from "./zh-Hans/ratings.json" with { type: "json" };
import referee from "./zh-Hans/referee.json" with { type: "json" };
import registration from "./zh-Hans/registration.json" with { type: "json" };
import results from "./zh-Hans/results.json" with { type: "json" };
import schedule from "./zh-Hans/schedule.json" with { type: "json" };
import shared from "./zh-Hans/shared.json" with { type: "json" };
import site from "./zh-Hans/site.json" with { type: "json" };
import staff from "./zh-Hans/staff.json" with { type: "json" };
import statistics from "./zh-Hans/statistics.json" with { type: "json" };
import streaming from "./zh-Hans/streaming.json" with { type: "json" };
import teams from "./zh-Hans/teams.json" with { type: "json" };
import tournaments from "./zh-Hans/tournaments.json" with { type: "json" };
import wiki from "./zh-Hans/wiki.json" with { type: "json" };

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
