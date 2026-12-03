"use client";

import {
  type RefObject,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useAppTranslations } from "@/i18n/shared";
import { slotCategory } from "@/lib/mappool-model";
import { MappoolActionIcon } from "./mappool-action-icon";
import { SignedMessageBoard } from "./player-message-board";

export type MappoolReviewViewer = { id?: number };

export function MappoolReviewButton({
  endpoint,
  slot,
  title,
  difficulty,
  viewer,
  summary,
  portalHost,
  showAverage = false,
}: {
  endpoint: string;
  slot: string;
  title: string;
  difficulty: string;
  viewer: MappoolReviewViewer;
  summary?: { average: number; count: number };
  portalHost: RefObject<HTMLDivElement | null>;
  showAverage?: boolean;
}) {
  const tr = useAppTranslations();
  const router = useRouter();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const open = host !== null;
  const category = slotCategory(slot) ?? undefined;
  const average = summary?.average.toLocaleString(tr.locale, {
    maximumFractionDigits: 2,
  });
  const averageLabel =
    average === undefined
      ? tr("No ratings yet")
      : tr("Average rating: {score} out of 5", { score: average });

  useLayoutEffect(() => {
    if (host && dialog.current && !dialog.current.open)
      dialog.current.showModal();
  }, [host]);

  return (
    <>
      {showAverage && average !== undefined && (
        <span className="map-card-review-rating" title={averageLabel}>
          <span className="sr-only">{averageLabel}</span>
          <span aria-hidden="true">★ {average} / 5</span>
        </span>
      )}
      <button
        ref={trigger}
        className="secondary mappool-icon-action"
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={tr("Review map {value0}", { value0: slot })}
        title={tr("Map reviews")}
        onClick={(event) => {
          // Touch activation may leave focus on the details header. Give the
          // native dialog a return target without scrolling the map details.
          event.currentTarget.focus({ preventScroll: true });
          setHost(portalHost.current);
        }}
      >
        <MappoolActionIcon kind="review" />
      </button>
      {host &&
        createPortal(
          <dialog
            ref={dialog}
            id={id}
            className="map-review-dialog"
            aria-labelledby={`${id}-title`}
            aria-describedby={`${id}-map`}
            onCancel={(event) => event.stopPropagation()}
            onClose={() => {
              setHost(null);
              trigger.current?.focus({ preventScroll: true });
            }}
          >
            <header className="map-review-header">
              <div className="map-review-title-wrap">
                <span
                  className="map-review-slot-badge"
                  data-category={category}
                  aria-hidden="true"
                >
                  {slot}
                </span>
                <div className="map-review-title-stack">
                  <p className="map-review-kicker">
                    {tr("Review map {value0}", { value0: slot })}
                  </p>
                  <h2 id={`${id}-title`} title={title}>
                    {title}
                  </h2>
                  <p id={`${id}-map`} className="muted" title={difficulty}>
                    {difficulty}
                  </p>
                </div>
              </div>
              <button
                className="secondary map-review-close"
                type="button"
                aria-label={tr("Close")}
                onClick={() => dialog.current?.close()}
              >
                {"×"}
              </button>
            </header>
            <div className="map-review-content">
              <div className="map-review-summary">
                {summary && average !== undefined ? (
                  <>
                    <strong className="map-review-average">
                      <span className="sr-only">{averageLabel}</span>
                      <span
                        className="map-review-average-star"
                        aria-hidden="true"
                      >
                        ★
                      </span>
                      <span aria-hidden="true">
                        {average} <small>/ 5</small>
                      </span>
                    </strong>
                    <div className="map-review-summary-copy">
                      <span aria-hidden="true">{tr("Average rating")}</span>
                      <span className="muted">
                        {tr(
                          "{count, plural, one {# rating} other {# ratings}}",
                          {
                            count: summary.count,
                          },
                        )}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="map-review-summary-copy">
                    <span>{tr("Average rating")}</span>
                    <span className="muted">{averageLabel}</span>
                  </div>
                )}
              </div>
              <SignedMessageBoard
                endpoint={endpoint}
                name={title}
                signedIn={viewer.id !== undefined}
                viewerId={viewer.id}
                showAll
                review
                onChange={router.refresh}
              />
            </div>
          </dialog>,
          host,
        )}
    </>
  );
}
