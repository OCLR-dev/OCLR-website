import { execFile } from "node:child_process";
import { HttpError } from "./http-error";
import {
  REPLAY_ARCHIVE_MAX_ENTRIES,
  REPLAY_ARCHIVE_MAX_EXPANDED_BYTES,
  REPLAY_BEATMAP_MAX_BYTES,
} from "./replay-model";

// Read and check ZIP members in a bounded subprocess. No archive paths are
// ever written to disk. Python's zipfile checks the CRC and local headers.
const inspect = String.raw`import hashlib, io, posixpath, re, stat, sys, zipfile
bid, expected, expected_set = sys.argv[1:]
try:
    data = sys.stdin.buffer.read(${REPLAY_BEATMAP_MAX_BYTES + 1})
    if not data.startswith(b"PK\x03\x04") or len(data) > ${REPLAY_BEATMAP_MAX_BYTES}:
        raise ValueError()
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entries = archive.infolist()
        if not entries or len(entries) > ${REPLAY_ARCHIVE_MAX_ENTRIES}:
            raise ValueError()
        if sum(max(e.file_size, e.compress_size) for e in entries) > ${REPLAY_ARCHIVE_MAX_EXPANDED_BYTES}:
            raise ValueError()
        files, matches = {}, []
        for entry in entries:
            name = entry.orig_filename
            normalized = name.rstrip("/").lower()
            kind = stat.S_IFMT(entry.external_attr >> 16)
            if (not normalized or name.startswith("/") or re.search(r"[\\:\x00-\x1f]", name)
                or any(part in ("", ".", "..") for part in name.rstrip("/").split("/"))
                or normalized in files or kind not in (0, stat.S_IFREG, stat.S_IFDIR)
                or entry.flag_bits & 1 or entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)):
                raise ValueError()
            files[normalized] = entry
            with archive.open(entry) as member:
                if not entry.is_dir() and name.lower().endswith(".osu"):
                    if entry.file_size > 4 * 1024 * 1024:
                        raise ValueError()
                    raw = member.read()
                    text = raw.decode("utf-8-sig", errors="replace")
                    checksum = hashlib.md5(raw, usedforsecurity=False).hexdigest()
                    if not re.match(r"^osu file format v[0-9]+\s*$", text, re.M):
                        continue
                    if bid == "index":
                        fields, section, duplicate = {}, "", False
                        for line in text.splitlines():
                            line = line.strip()
                            if line.startswith("[") and line.endswith("]"):
                                section = line
                            key, sep, value = line.partition(":")
                            if sep and (section, key.strip()) in (("[Metadata]", "BeatmapID"), ("[Metadata]", "BeatmapSetID"), ("[General]", "Mode"), ("[General]", "AudioFilename")):
                                duplicate |= key.strip() in fields
                                fields[key.strip()] = value.strip()
                        if expected_set and fields.get("BeatmapSetID", expected_set) != expected_set:
                            continue
                        map_id = fields.get("BeatmapID", "")
                        if duplicate or fields.get("Mode", "0") != "0" or not re.fullmatch(r"[1-9][0-9]{0,9}", map_id):
                            continue
                        if not re.search(r"^\[HitObjects\]\s*\d+,\d+,\d+,", text, re.M):
                            continue
                        matches.append((checksum, name, fields.get("AudioFilename", ""), map_id))
                    else:
                        parsed_id = re.search(r"^BeatmapID[ \t]*:[ \t]*([0-9]+)[ \t]*\r?$", text, re.M)
                        if (expected and checksum == expected) or (not expected and parsed_id and parsed_id[1] == bid):
                            song = re.search(r"^AudioFilename[ \t]*:[ \t]*([^\r\n]+)", text, re.M)
                            matches.append((checksum, name, song[1].strip() if song else "", bid))
                else:
                    while member.read(65536):
                        pass
        if bid != "index" and len(matches) != 1:
            sys.exit(4)
        for checksum, name, song, map_id in matches:
            audio = files.get(posixpath.join(posixpath.dirname(name), song).lower())
            if not audio or not audio.file_size or not re.search(r"\.(mp3|ogg|wav)$", song, re.I):
                if bid == "index":
                    continue
                sys.exit(5)
            print(map_id + " " + checksum if bid == "index" else checksum)
except Exception:
    sys.exit(2)
`;

async function inspectArchive(
  bytes: Uint8Array,
  beatmapId: number | "index",
  officialChecksum: string | null | undefined,
  signal?: AbortSignal,
  expectedSet?: number,
) {
  if (!bytes.length || bytes.length > REPLAY_BEATMAP_MAX_BYTES)
    throw new HttpError(413, "Choose an .osz beatmap package up to 64 MiB.");

  return new Promise<string>((resolve, reject) => {
    const child = execFile(
      "python3",
      [
        "-I",
        "-c",
        inspect,
        String(beatmapId),
        officialChecksum?.toLowerCase() ?? "",
        String(expectedSet ?? ""),
      ],
      {
        timeout: 6000,
        killSignal: "SIGKILL",
        maxBuffer: beatmapId === "index" ? 128 * 1024 : 1024,
        signal,
      },
      (error, stdout) => {
        if (
          !error &&
          (beatmapId === "index" || /^[a-f0-9]{32}$/.test(stdout.trim()))
        ) {
          resolve(stdout.trim());
        } else if (signal?.aborted) {
          reject(
            new HttpError(
              504,
              "The beatmap package operation was interrupted.",
            ),
          );
        } else if (error?.code === "ENOENT") {
          reject(
            new HttpError(
              503,
              "Beatmap package validation requires Python 3 on the app host.",
            ),
          );
        } else if (error?.code === 4) {
          reject(
            new HttpError(
              422,
              "The package has no unique difficulty matching this map.",
            ),
          );
        } else if (error?.code === 5) {
          reject(
            new HttpError(
              422,
              "The matching difficulty has no supported audio file.",
            ),
          );
        } else {
          reject(
            new HttpError(
              422,
              "This beatmap package is corrupt or exceeds archive limits.",
            ),
          );
        }
      },
    );
    child.stdin?.on("error", () => {});
    child.stdin?.end(bytes);
  });
}

export function inspectBeatmapPackage(
  bytes: Buffer,
  beatmapId: number,
  officialChecksum: string | null | undefined,
  signal?: AbortSignal,
) {
  return inspectArchive(bytes, beatmapId, officialChecksum, signal);
}

export async function indexBeatmapDifficulties(
  bytes: Uint8Array,
  expectedSet?: number,
  signal?: AbortSignal,
) {
  const output = await inspectArchive(
    bytes,
    "index",
    undefined,
    signal,
    expectedSet,
  );
  return output.split("\n").flatMap((line) => {
    const match = /^([1-9]\d{0,9}) ([a-f0-9]{32})$/.exec(line);
    return match && Number(match[1]) <= 2147483647
      ? [{ beatmapId: Number(match[1]), md5: match[2] }]
      : [];
  });
}
