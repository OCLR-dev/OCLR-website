import { notFound } from "next/navigation";
import { getPublicEdition } from "@/lib/content";
import { currentUser } from "@/lib/auth/user";
import { chatConfiguration } from "@/lib/chat-config";
import { getAppTranslations } from "@/i18n/server";
import { pickLiruSuggestions } from "@/lib/liru-chat-suggestions";
import { LiruChat } from "@/components/liru-chat";
import { LiruChatIcon } from "@/components/liru-chat-icon";
import styles from "@/components/liru-chat.module.css";

export default async function ChatPage({
  params,
}: {
  params: Promise<{ edition: string }>;
}) {
  if (!chatConfiguration()) notFound();
  const { edition: slug } = await params;
  const edition = await getPublicEdition(slug);
  if (!edition) notFound();
  const tr = await getAppTranslations();
  const user = await currentUser();
  const label = tr("Ask Liru");
  return (
    <section className={styles.pageShell}>
      <header className={styles.popupHeader}>
        <h1 className={styles.popupTitle}>
          <span className={styles.mascotRing}>
            <span className={styles.mascotInner}>
              <LiruChatIcon size={28} />
            </span>
          </span>
          <span className={styles.titleRow}>
            <span>{label}</span>
            <span className="sr-only">{" · "}</span>
            <span className={styles.seasonPill}>{edition.name}</span>
          </span>
        </h1>
      </header>
      {user ? (
        <>
          <p className={styles.disclosure}>
            <svg
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 16v-4" />
              <path d="M12 8h.01" />
            </svg>
            <span>
              {tr(
                "This device keeps your last 20 completed turns. Your question, up to 3 recent question-and-answer pairs and relevant public tournament information are sent to the configured AI provider.",
              )}
            </span>
          </p>
          <LiruChat
            key={slug}
            edition={slug}
            editionName={edition.name}
            viewer={user}
            suggestions={pickLiruSuggestions(tr)}
          />
        </>
      ) : (
        <div className={styles.guestWrap}>
          <div className={styles.guestCard}>
            <div className={styles.welcomeAvatar} aria-hidden="true">
              <LiruChatIcon size={40} />
            </div>
            <p className={styles.guestBody}>
              {tr(
                "Liru can help with public information for this OCLR season. Try asking about the schedule, rules, mappools or results.",
              )}
            </p>
            <a
              className={`button ${styles.guestCta}`}
              href={`/auth/osu?chat_edition=${encodeURIComponent(slug)}`}
            >
              {tr("Sign in to ask Liru")}
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
