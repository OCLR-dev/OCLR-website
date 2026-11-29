import account from "./en/account.json" with { type: "json" };
import admin from "./en/admin.json" with { type: "json" };
import archive from "./en/archive.json" with { type: "json" };
import awards from "./en/awards.json" with { type: "json" };
import developer from "./en/developer.json" with { type: "json" };
import draft from "./en/draft.json" with { type: "json" };
import fixtures from "./en/fixtures.json" with { type: "json" };
import legacy from "./en/legacy.json" with { type: "json" };
import liru from "./en/liru.json" with { type: "json" };
import mappool from "./en/mappool.json" with { type: "json" };
import news from "./en/news.json" with { type: "json" };
import oclChess from "./en/ocl-chess.json" with { type: "json" };
import pickem from "./en/pickem.json" with { type: "json" };
import players from "./en/players.json" with { type: "json" };
import practice from "./en/practice.json" with { type: "json" };
import ratings from "./en/ratings.json" with { type: "json" };
import referee from "./en/referee.json" with { type: "json" };
import registration from "./en/registration.json" with { type: "json" };
import results from "./en/results.json" with { type: "json" };
import schedule from "./en/schedule.json" with { type: "json" };
import shared from "./en/shared.json" with { type: "json" };
import site from "./en/site.json" with { type: "json" };
import staff from "./en/staff.json" with { type: "json" };
import statistics from "./en/statistics.json" with { type: "json" };
import streaming from "./en/streaming.json" with { type: "json" };
import teams from "./en/teams.json" with { type: "json" };
import tournaments from "./en/tournaments.json" with { type: "json" };
import wiki from "./en/wiki.json" with { type: "json" };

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
