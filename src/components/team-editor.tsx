"use client";

import { InfoNote } from "@/components/info-note";

import { ReadOnlyFields, MutationButton } from "./staff-read-only";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import Image from "next/image";
import { usePendingRefresh } from "./use-pending-refresh";
import { LoadingRegion } from "./loading-region";
import { PendingButtonLabel } from "./pending-button-label";
import { useAppTranslations } from "@/i18n/shared";
import type { staffTeams } from "@/lib/team-reads";
import { teamImageMimeTypes } from "@/lib/team-image-formats";
import { TeamAvatar } from "./team-avatar";
export function TeamEditor({
  slug,
  version,
  team,
  captainDiscordUid,
}: {
  slug: string;
  version: number;
  locked?: boolean;
  captainDiscordUid?: string;
  team: Awaited<ReturnType<typeof staffTeams>>["teams"][number];
}) {
  const tr = useAppTranslations(),
    { refreshing, refresh } = usePendingRefresh(),
    dialog = useRef<HTMLDialogElement>(null),
    nameInput = useRef<HTMLInputElement>(null),
    imageInput = useRef<HTMLInputElement>(null),
    refreshOnClose = useRef(false);
  const [image, setImage] = useState<File | null>(null),
    [preview, setPreview] = useState<string | null>(null),
    [remove, setRemove] = useState(false),
    [requestPending, setPending] = useState(false),
    [error, setError] = useState(""),
    [opened, setOpened] = useState(0);
  const pending = requestPending || refreshing;
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  function chooseImage(value: File | null) {
    if (!value && imageInput.current) imageInput.current.value = "";
    setImage(value);
    setPreview(value ? URL.createObjectURL(value) : null);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    const form = new FormData(event.currentTarget);
    form.set("expectedVersion", String(version));
    form.set("removeAvatar", String(remove));
    if (image) form.set("image", image);
    try {
      const r = await fetch(`/api/admin/tournaments/${slug}/teams/${team.id}`, {
        method: "PATCH",
        body: form,
      });
      const data = await r.json();
      if (!r.ok) {
        // A refresh can remount this editor. Keep the error and draft visible
        // until dismissed, then load current data before a new editing session.
        refreshOnClose.current = true;
        throw new Error(data.error);
      }
      dialog.current?.close();
      refresh();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "The action could not be completed.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <button
        disabled={pending}
        aria-busy={pending}
        type="button"
        className="secondary"
        onClick={() => {
          chooseImage(null);
          setRemove(false);
          setError("");
          flushSync(() => setOpened((n) => n + 1));
          dialog.current?.showModal();
          nameInput.current?.focus();
        }}
      >
        <PendingButtonLabel pending={pending}>
          {tr("Edit team")}
        </PendingButtonLabel>
      </button>
      <dialog
        ref={dialog}
        className="team-editor-dialog oclr-dialog oclr-dialog--md"
        aria-label={tr("Edit team")}
        onClose={() => {
          chooseImage(null);
          setRemove(false);
          if (refreshOnClose.current) {
            refreshOnClose.current = false;
            refresh();
          }
        }}
        onCancel={(e) => {
          if (pending) e.preventDefault();
        }}
      >
        {(requestPending || (refreshing && !!error)) && <LoadingRegion />}
        {/* Remount so inputs show the latest saved team, not earlier typing. */}
        <form
          key={`${opened}:${version}`}
          className="oclr-dialog-form"
          onSubmit={save}
        >
          <header className="oclr-dialog-header">
            <div className="oclr-dialog-title-stack">
              <h2>{tr("Edit team")}</h2>
            </div>
            <button
              type="button"
              className="secondary oclr-dialog-close"
              aria-label={tr("Close")}
              disabled={pending}
              onClick={() => dialog.current?.close()}
            >
              {"×"}
            </button>
          </header>
          <div className="oclr-dialog-body">
            <ReadOnlyFields>
              <div className="oclr-dialog-card">
                <label className="field">
                  <span>{tr("Team name")}</span>
                  <input
                    ref={nameInput}
                    required
                    disabled={pending}
                    name="name"
                    maxLength={80}
                    defaultValue={team.name}
                  />
                </label>
                {captainDiscordUid !== undefined && (
                  <label className="field">
                    <span>{tr("Captain Discord user ID")}</span>
                    <input
                      name="captainDiscordUid"
                      type="text"
                      inputMode="numeric"
                      pattern="[1-9][0-9]{16,19}"
                      maxLength={20}
                      autoComplete="off"
                      disabled={pending}
                      defaultValue={captainDiscordUid}
                    />
                    <small className="muted">
                      {tr(
                        "Used to mention this captain when the opposing team proposes a new time. Clear the field to unlink.",
                      )}
                    </small>
                  </label>
                )}
              </div>
              <div className="oclr-dialog-card">
                <div className="oclr-team-avatar-row">
                  <div className="team-image-preview oclr-team-avatar-box">
                    {preview ? (
                      <Image
                        width={96}
                        height={96}
                        src={preview}
                        unoptimized
                        alt={tr("Pending team image")}
                      />
                    ) : (
                      <TeamAvatar
                        team={{
                          ...team,
                          avatarKey: remove ? null : team.avatarKey,
                        }}
                      />
                    )}
                  </div>
                  <label className="field">
                    <span>{tr("Team avatar")}</span>
                    <input
                      disabled={pending}
                      ref={imageInput}
                      type="file"
                      accept={teamImageMimeTypes.join(",")}
                      onChange={(e) => {
                        chooseImage(e.target.files?.[0] ?? null);
                        setRemove(false);
                      }}
                    />
                  </label>
                </div>
                <InfoNote>
                  <p className="small muted">
                    {tr(
                      "JPEG, PNG, GIF or WebP up to 5 MB. GIF and WebP animations are preserved.",
                    )}
                  </p>
                </InfoNote>
              </div>
            </ReadOnlyFields>
            {error && (
              <p className="notice error-text" role="alert">
                {tr(error)}
              </p>
            )}
          </div>
          <footer className="actions oclr-dialog-footer oclr-dialog-footer--split">
            <MutationButton
              type="button"
              className="secondary"
              disabled={pending}
              onClick={() => {
                setRemove(true);
                chooseImage(null);
              }}
            >
              {tr("Remove avatar")}
            </MutationButton>
            <div className="oclr-dialog-footer-group">
              <button
                disabled={pending}
                type="button"
                className="secondary"
                onClick={() => dialog.current?.close()}
              >
                {tr("Cancel")}
              </button>
              <MutationButton
                disabled={pending}
                aria-busy={pending}
                type="submit"
              >
                {tr("Save team")}
              </MutationButton>
            </div>
          </footer>
        </form>
      </dialog>
    </>
  );
}
