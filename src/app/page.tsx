import { seasonCommunity } from "@/lib/season-community";
import { featuredEdition } from "@/lib/featured-edition";
import {
  editionBrand,
  nebulaBackground,
  nebulaWordmark,
} from "@/lib/edition-brand";
import { seasonNumber } from "@/lib/player-timeline";
import { QqIcon } from "@/components/qq-icon";
import { DiscordIcon } from "@/components/discord-icon";
import { getAppTranslations } from "@/i18n/server";
import Link from "next/link";
import Image from "next/image";
import { EditionCard } from "@/components/edition-card";
import { frontendTournament, frontendTournaments } from "@/lib/frontend-data";
import { remoteMode } from "@/lib/data-source";
import { RemoteDataError } from "@/lib/remote-errors";
import { remotePage } from "@/lib/remote-page";

import { formatDate } from "@/lib/editions";
import {
  focusedTournamentStage,
  tournamentStageView,
} from "@/lib/tournament-stages";
import { tournamentTimeline } from "@/lib/tournament-timeline";
import { RefreshAt } from "@/components/refresh-at";
import type { CSSProperties } from "react";
import "./home.css";
import entryStyles from "./home-entry-links.module.css";

export const dynamic = "force-dynamic";

// Stars over the hero: [x %, y %, twinkle delay s, period s, size px].
const HERO_STARS: [number, number, number, number, number][] = [
  [4, 22, 0, 5, 2],
  [12, 64, 1.2, 6.5, 2],
  [21, 10, 2.8, 4.5, 3],
  [33, 80, 4.5, 6, 2],
  [44, 18, 0.6, 7, 2],
  [53, 58, 3.6, 5.5, 3],
  [60, 8, 5.4, 4, 2],
  [66, 72, 2, 6.5, 2],
  [74, 30, 0.3, 5, 2],
  [83, 12, 4, 6, 3],
  [91, 52, 1.8, 4.5, 2],
  [97, 26, 3.2, 7, 2],
];

// Faint stars around the logo, mostly on its upper right (Liru's lit side):
// [x %, y %, twinkle delay s] of the logo box.
const LOGO_STARS: [number, number, number][] = [
  [34, 5, 0.8],
  [58, 7, 3.1],
  [93, 16, 1.9],
  [101, 42, 4.6],
  [95, 90, 2.5],
];

function LiruBubble({ label, action }: { label: string; action: string }) {
  return (
    <span className="home-liru-bubble">
      <svg className="home-liru-tail" viewBox="0 0 19 14" aria-hidden="true">
        <path className="home-liru-tail-fill" d="M0 0.4 18.2 7 0 13.6Z" />
        <path
          className="home-liru-tail-edge"
          d="M0.15 1.35 17.1 7 0.15 12.65"
          fill="none"
        />
      </svg>
      <span>{label}</span>
      <span className="home-liru-go">{action}</span>
    </span>
  );
}

function EntryIcon({ kind }: { kind: "discord" | "qq" | "calendar" }) {
  if (kind === "qq") return <QqIcon className={entryStyles.icon} />;
  if (kind === "discord") return <DiscordIcon className={entryStyles.icon} />;
  return (
    <svg
      className={entryStyles.icon}
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M7 3v4M17 3v4M3 10h18m-13 5 3 3 5-5" />
    </svg>
  );
}

async function HomeContent() {
  const tr = await getAppTranslations();
  const editions = await frontendTournaments();
  const current = editions.filter((edition) => edition.status !== "completed");
  const featured = featuredEdition(current);
  const community = seasonCommunity(featured?.slug, featured?.community);
  const brand = editionBrand(featured ?? { slug: "" });
  // The built-in backdrop already includes Liru. Let CSS supply the
  // responsive sky behind the interactive portrait instead.
  const background = featured?.branding.background;
  const number = seasonNumber(featured?.season);
  const badge = number ? `S${number}` : null;
  const detail = featured
    ? await frontendTournament(featured.slug).catch((error: unknown) => {
        if (error instanceof RemoteDataError && error.code === "NOT_FOUND")
          return null;
        throw error;
      })
    : null;
  const archives = editions
    .filter((e) => e.status === "completed")
    .sort((a, b) =>
      (b.season ?? b.slug).localeCompare(a.season ?? a.slug, "en", {
        numeric: true,
      }),
    );
  const previewArchive =
    !remoteMode() && process.env.NODE_ENV !== "production"
      ? archives.find((edition) => edition.slug === "dev-archive")
      : undefined;
  const archiveCards = previewArchive
    ? [10, 9, 8, 7].map((season) => ({
        edition: {
          ...previewArchive,
          name: `OCLR S${season}`,
          season: String(season),
          summary: "",
          branding: {
            ...previewArchive.branding,
            logo:
              (
                {
                  10: "/archive/s10/thumbnail.webp",
                  9: "/archive/s9/thumbnail.webp",
                  8: "/archive/s8/thumbnail.webp",
                } as const
              )[season as 10 | 9 | 8] ?? null,
          },
        },
        href:
          season === 10
            ? `/tournaments/${previewArchive.slug}`
            : "/tournaments",
      }))
    : archives.map((edition) => ({
        edition,
        href: `/tournaments/${edition.slug}`,
      }));
  const base = featured ? `/tournaments/${featured.slug}` : "/tournaments";
  const planned = detail
    ? tournamentTimeline(detail, tr, tr.locale).stages
    : [];
  const registration = detail?.registration;
  const registrationOpen = registration?.state === "open";
  const draftState =
    detail?.overview.kind === "database"
      ? detail.overview.draft?.state
      : undefined;
  const draftStage = planned.find((stage) => stage.href === `${base}/draft`);
  const active = registrationOpen
    ? {
        phaseId: "registration",
        label: tr("Registration phase"),
        href: `${base}/register`,
        action: tr("View registration"),
      }
    : draftState === "live" || draftState === "paused"
      ? {
          phaseId: draftStage?.id,
          label: draftStage?.label ?? tr("Draft ceremony"),
          href: `${base}/draft`,
          action: tr("Live draft"),
        }
      : null;
  const { stages, nextStageChangeAt } = tournamentStageView(
    planned.filter(
      (stage) =>
        stage.id !== "registration" ||
        registrationOpen ||
        registration?.state === "upcoming",
    ),
    active,
  );
  const focused = stages[focusedTournamentStage(stages)];
  const milestone =
    focused?.state === "current" || focused?.state === "upcoming"
      ? focused
      : null;
  const isRegistration =
    milestone?.id === "registration" && registration && detail;
  const milestoneLabel =
    milestone?.label ??
    (featured
      ? tr("Tournament schedule")
      : tr("The next edition has not been announced yet."));
  const milestoneDate = isRegistration
    ? registrationOpen
      ? tr("Deadline {date}", {
          date: formatDate(registration.closesAt, detail.timeZone, tr.locale),
        })
      : tr("Registration opens {value0}", {
          value0: formatDate(registration.opensAt, detail.timeZone, tr.locale),
        })
    : milestone?.detail;
  const milestoneHref =
    isRegistration && !registrationOpen
      ? base
      : (milestone?.href ?? (featured ? `${base}/schedule` : base));
  return (
    <div className="home-redesign">
      <section
        className="home-feature home-layered-hero"
        data-brand={brand.nebula ? "nebula" : "standard"}
        aria-labelledby="hero-title"
      >
        {/* Layers: base colour (CSS), nebula, ink mist and stars, then the
         * logo, entries and Liru in the page container. Each artwork file
         * can be swapped without touching the layout. */}
        <div className="home-hero-backdrop" aria-hidden="true">
          <div
            className="home-hero-sky"
            style={
              background && background !== nebulaBackground
                ? { backgroundImage: `url("${background}")` }
                : undefined
            }
          />
          <Image
            src="/branding/home-hero/ink-mist.webp"
            alt=""
            width={1536}
            height={640}
            unoptimized
            className="home-hero-ink"
          />
          <div className="home-hero-stars">
            {HERO_STARS.map(([x, y, delay, period, size], i) => (
              <span
                key={i}
                style={
                  {
                    "--x": `${x}%`,
                    "--y": `${y}%`,
                    "--delay": `${delay}s`,
                    "--period": `${period}s`,
                    "--size": `${size}px`,
                  } as CSSProperties
                }
              />
            ))}
          </div>
        </div>
        <div className="container home-feature-inner">
          <div className="home-feature-left">
            <h1 id="hero-title" className="home-hero-logo">
              <span className="sr-only">
                <span>osu! Chinese League Rookie</span>
                {featured && ` — ${brand.numbered ? "S11" : featured.name}`}
              </span>
              <Image
                src={brand.wordmark ?? nebulaWordmark}
                alt=""
                width={1200}
                height={490}
                unoptimized
                className="home-hero-logo-layer home-hero-logo-oclr"
              />
              {/* CSS-only accents over the unchanged SVGs: a breathing
               * top-right sheen inside OCLR, and S11 recoloured through its
               * own shape as a mask. */}
              <span
                className="home-hero-logo-layer home-hero-logo-sheen"
                aria-hidden="true"
              />
              {brand.numbered ? (
                <span
                  className="home-hero-logo-layer home-hero-logo-season"
                  aria-hidden="true"
                >
                  <span />
                </span>
              ) : (
                badge && (
                  <span className="home-season-number" aria-hidden="true">
                    {badge}
                  </span>
                )
              )}
              <span className="home-hero-logo-sparkle" aria-hidden="true" />
              <Image
                src="/branding/home-s11/katu-cropped.svg"
                alt=""
                width={100}
                height={100}
                unoptimized
                className="home-hero-logo-katu"
              />
              <span className="home-hero-logo-stars" aria-hidden="true">
                {LOGO_STARS.map(([x, y, delay], i) => (
                  <span
                    key={i}
                    style={
                      {
                        "--x": `${x}%`,
                        "--y": `${y}%`,
                        "--delay": `${delay}s`,
                      } as CSSProperties
                    }
                  />
                ))}
              </span>
            </h1>
            <div className={`home-entry-links ${entryStyles.entries}`}>
              {(community.qq || community.discord) && (
                <div
                  className={entryStyles.socials}
                  role="group"
                  aria-label={tr("Contact")}
                >
                  {community.discord && (
                    <a href={community.discord} className={entryStyles.contact}>
                      <span className={entryStyles.iconCell}>
                        <EntryIcon kind="discord" />
                      </span>
                      <span>{"Discord"}</span>
                      <span className={entryStyles.arrow} aria-hidden="true">
                        →
                      </span>
                    </a>
                  )}
                  {community.qq && (
                    <a href={community.qq.href} className={entryStyles.contact}>
                      <span className={entryStyles.iconCell}>
                        <EntryIcon kind="qq" />
                      </span>
                      <span>{tr("QQ group")}</span>
                      <span className={entryStyles.arrow} aria-hidden="true">
                        →
                      </span>
                    </a>
                  )}
                </div>
              )}
              <Link
                className={`home-registration-link ${entryStyles.registration}`}
                href={milestoneHref}
              >
                <span className={entryStyles.iconCell}>
                  <EntryIcon kind="calendar" />
                </span>
                <span
                  className={`home-registration-label ${entryStyles.registrationText}`}
                >
                  <span className={entryStyles.phase}>{milestoneLabel}</span>
                  {milestone && (
                    <span
                      className={entryStyles.status}
                      data-current={milestone.state === "current"}
                    >
                      {milestone.state === "current"
                        ? tr("In progress")
                        : tr("Upcoming")}
                    </span>
                  )}
                  {milestone?.dateLines && !isRegistration ? (
                    <span
                      className={`${entryStyles.deadline} ${entryStyles.dateRange}`}
                    >
                      {milestone.dateLines[0]}
                      <br />
                      {milestone.dateLines[1]}
                    </span>
                  ) : (
                    milestoneDate && (
                      <span className={entryStyles.deadline}>
                        {milestoneDate}
                      </span>
                    )
                  )}
                </span>
              </Link>
              {nextStageChangeAt !== undefined && (
                <RefreshAt time={nextStageChangeAt} />
              )}
            </div>
          </div>
          {/* Liru and her character-sheet card (#638). The wrapper has no box
           * (display: contents), so hovering or focusing either the hit area
           * or the card keeps the card open. */}
          <div className="home-liru">
            {/* The WebP crop follows the original hero framing. The box
             * crops it further per breakpoint (home.css). */}
            <div className="home-hero-character">
              <div className="home-liru-art">
                <picture>
                  <source
                    type="image/webp"
                    srcSet="/branding/home-hero/liru-jade-fan-480.webp 480w, /branding/home-hero/liru-jade-fan-610.webp 610w"
                    sizes="(max-width: 760px) 86vw, 390px"
                  />
                  <Image
                    src="/branding/home-hero/liru-jade-fan-610.webp"
                    unoptimized
                    alt={tr(
                      "Liru, the OCLR mascot, in her Chinese-style outfit holding a folding fan",
                    )}
                    width={610}
                    height={1090}
                    loading="eager"
                  />
                </picture>
                {/* Hit area over her head and body only, not the fan or the
                 * empty sky: a link with a mouse, a button that asks first on
                 * touch screens. */}
                <Link
                  className="home-liru-hit home-liru-link"
                  href="/amusement/liru"
                  aria-label={tr("View Liru's character sheet")}
                />
                <button
                  type="button"
                  className="home-liru-hit home-liru-tap"
                  popoverTarget="home-liru-ask"
                  aria-label={tr("View Liru's character sheet")}
                />
              </div>
            </div>
            <Link
              className="home-liru-card"
              href="/amusement/liru"
              tabIndex={-1}
              aria-hidden="true"
            >
              <LiruBubble
                label={tr("View Liru's character sheet")}
                action="→"
              />
              <Image
                src="/branding/home-hero/liru-chibi-wave-400.webp"
                unoptimized
                alt=""
                width={282}
                height={400}
                className="home-liru-chibi"
              />
            </Link>
          </div>
        </div>
        <div id="home-liru-ask" popover="auto" className="home-liru-ask">
          <Link href="/amusement/liru" className="home-liru-ask-card">
            <LiruBubble
              label={tr("Go to Liru's character page?")}
              action={`${tr("Go")} →`}
            />
            <Image
              src="/branding/home-hero/liru-chibi-wave-400.webp"
              unoptimized
              alt=""
              width={282}
              height={400}
              className="home-liru-chibi"
            />
          </Link>
        </div>
      </section>
      <div className="container home-season-sections">
        {current.length > 0 && (
          <section aria-labelledby="current-tournaments-title">
            <h2 className="home-season-heading" id="current-tournaments-title">
              {tr("Current tournaments")}
            </h2>
            <div className="home-season-cards">
              {current.map((edition) => (
                <EditionCard key={edition.slug} edition={edition} />
              ))}
            </div>
          </section>
        )}
        <section id="past-seasons" aria-labelledby="archive-title">
          <h2 className="home-season-heading" id="archive-title">
            {tr("Past tournament")}
          </h2>
          <div className="home-season-cards">
            {archiveCards.map(({ edition, href }) => (
              <EditionCard
                key={`${edition.slug}-${edition.season}`}
                edition={edition}
                href={href}
              />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export default function Home() {
  return remotePage(HomeContent);
}
