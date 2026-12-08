import type { AppTranslator } from "./translate";

/** Localize saved diagnostics without changing provider snapshots or review proofs. */
export function matchReviewMessage(tr: AppTranslator, message: string): string {
  const game = /^Game (\d+): (.+)$/.exec(message);
  if (game) {
    const detail = game[2]
      .split(/(?<=\.) (?=[A-Z])/)
      .map((reason) => matchReviewMessage(tr, reason))
      .join(" ");
    return tr("Game {value0}: {value1}", { value0: game[1], value1: detail });
  }
  const unattributed =
    /^Player (\d+|unknown) has no verified fixture-team attribution\.$/.exec(
      message,
    );
  if (unattributed)
    return tr("Player {value0} has no verified fixture-team attribution.", {
      value0: unattributed[1] === "unknown" ? tr("Unknown") : unattributed[1],
    });
  const substitute =
    /^Player (\d+) is explicitly attributed as a substitute; Admin approval is required\.$/.exec(
      message,
    );
  if (substitute)
    return tr(
      "Player {value0} is explicitly attributed as a substitute; Admin approval is required.",
      {
        value0: substitute[1],
      },
    );
  const expectedSlotMods =
    /^Expected ([A-Z]+) mods; (\d+) player record\(s\) differ\.$/.exec(message);
  if (expectedSlotMods)
    return tr("Expected {value0} mods; {value1} player record(s) differ.", {
      value0: expectedSlotMods[1],
      value1: expectedSlotMods[2],
    });
  const exCount = /^EX mode expects (\d+v\d+), but recorded (\d+v\d+)\.$/.exec(
    message,
  );
  if (exCount)
    return tr("EX mode expects {value0}, but recorded {value1}.", {
      value0: exCount[1],
      value1: exCount[2],
    });
  const exCaptain =
    /^EX mode check: team captain \((.+)\) played in this EX game\.$/.exec(
      message,
    );
  if (exCaptain)
    return tr(
      "EX mode check: team captain ({value0}) played in this EX game.",
      {
        value0: exCaptain[1],
      },
    );
  const exTierOne =
    /^EX mode check: T1 player \((.+)\) played in this EX game\.$/.exec(message);
  if (exTierOne)
    return tr("EX mode check: T1 player ({value0}) played in this EX game.", {
      value0: exTierOne[1],
    });
  const missingExTier =
    /^EX mode check: no published Tier for player \((.+)\)\.$/.exec(message);
  if (missingExTier)
    return tr("EX mode check: no published Tier for player ({value0}).", {
      value0: missingExTier[1],
    });
  const undeclaredEx =
    /^Recorded (\d+v\d+) matches EX mode \((\d+v\d+)\) without an EX declaration; verify EX mode and lineup eligibility\.$/.exec(
      message,
    );
  if (undeclaredEx)
    return tr(
      "Recorded {value0} matches EX mode ({value1}) without an EX declaration; verify EX mode and lineup eligibility.",
      {
        value0: undeclaredEx[1],
        value1: undeclaredEx[2],
      },
    );
  const normalCount = /^Expected (\d+v\d+), but recorded (\d+v\d+)\.$/.exec(
    message,
  );
  if (normalCount)
    return tr("Expected {value0}, but recorded {value1}.", {
      value0: normalCount[1],
      value1: normalCount[2],
    });
  return tr(message);
}
