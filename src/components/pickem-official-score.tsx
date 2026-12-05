import type { AppTranslator } from "@/i18n/translate";
import type { PickemFixture } from "@/lib/pickem-types";
import styles from "./pickem.module.css";

export function PickemOfficialScore({
  card: { home, away, result },
  tr,
}: {
  card: Pick<PickemFixture, "home" | "away" | "result">;
  tr: AppTranslator;
}) {
  if (!result) return "—";
  return (
    <dl className={styles.officialScore}>
      {(["home", "away"] as const).map((side) => {
        const winner = result.outcomeKey === side;
        return (
          <div key={side} data-side={side} data-winner={winner || undefined}>
            <dt>
              {side === "home" ? home.name : away.name}
              {winner && <span className={styles.sr}> ({tr("Winner")})</span>}
            </dt>
            <dd>{result.officialScore[`${side}Wins`]}</dd>
          </div>
        );
      })}
    </dl>
  );
}
