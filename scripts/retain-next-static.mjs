import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

const [target, previous] = process.argv.slice(2);
if (!target) throw new Error("Provide the target release directory.");

function listAssets(directory, prefix = "") {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = prefix + entry.name;
    if (entry.isDirectory())
      return listAssets(join(directory, entry.name), path + "/");
    if (entry.isFile()) return [path];
    throw new Error(
      `Unexpected non-file entry in Next.js static assets: ${path}`,
    );
  });
}

function nativeAssets(release, record = false) {
  const build = join(release, ".next");
  const manifest = join(build, "oclr-native-static.json");
  if (existsSync(manifest)) {
    const files = JSON.parse(readFileSync(manifest, "utf8"));
    if (
      !Array.isArray(files) ||
      !files.every(
        (path) =>
          typeof path === "string" &&
          path
            .split("/")
            .every(
              (segment) =>
                /^[\w.-]+$/.test(segment) &&
                segment !== "." &&
                segment !== "..",
            ),
      )
    )
      throw new Error("Invalid Next.js static asset manifest.");
    return files;
  }
  // Releases built before asset retention have only their own build output.
  const files = listAssets(join(build, "static")).sort();
  if (record) writeFileSync(manifest, JSON.stringify(files), { flag: "wx" });
  return files;
}

nativeAssets(target, true);
if (previous) {
  for (const path of nativeAssets(previous)) {
    const source = join(previous, ".next/static", path);
    const destination = join(target, ".next/static", path);
    if (existsSync(destination)) {
      if (!readFileSync(source).equals(readFileSync(destination)))
        throw new Error(`Next.js releases use different bytes for ${path}.`);
    } else {
      mkdirSync(dirname(destination), { recursive: true });
      copyFileSync(source, destination, constants.COPYFILE_EXCL);
    }
  }
}
