import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  readlinkSync,
  realpathSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

const source = fileURLToPath(new URL("../../scripts/", import.meta.url));
const old = "1".repeat(40),
  next = "2".repeat(40);
function rehearsal(failure = "", initial = false, promptInput?: string) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "oclr-update-test-")));
  const repo = join(root, "repository"),
    install = join(root, "install"),
    bin = join(root, "bin");
  const previous = join(install, "releases/previous"),
    archive = join(root, "archive"),
    media = join(root, "media");
  for (const path of [
    bin,
    join(repo, "scripts"),
    previous,
    join(archive, "scripts"),
  ])
    mkdirSync(path, { recursive: true });
  for (const file of [
    "update.sh",
    "migration-credentials.sh",
    "production.sh",
    "backup-deployment-media.sh",
    "backup-release-access.sh",
    "archive-website-release.sh",
  ])
    copyFileSync(join(source, file), join(repo, "scripts", file));
  copyFileSync(
    join(source, "production.sh"),
    join(archive, "scripts/production.sh"),
  );
  copyFileSync(
    join(source, "retain-next-static.mjs"),
    join(archive, "scripts/retain-next-static.mjs"),
  );
  writeFileSync(
    join(archive, "scripts/deployment-db.ts"),
    "// mocked database transport in this orchestration test\n",
  );
  if (failure !== "legacy")
    copyFileSync(
      join(source, "backup-deployment-media.sh"),
      join(archive, "scripts/backup-deployment-media.sh"),
    );
  if (failure !== "legacy") writeFileSync(join(previous, ".oclr-release"), old);
  if (failure === "media") {
    mkdirSync(media);
    writeFileSync(join(media, "fixture.webp"), "isolated media fixture");
  }
  writeFileSync(join(previous, "retained"), old);
  mkdirSync(join(previous, ".next/static/chunks"), { recursive: true });
  writeFileSync(join(previous, ".next/static/chunks/previous.js"), "old asset");
  if (!initial) symlinkSync(previous, join(install, "current"));
  writeFileSync(join(root, "active"), initial ? "no" : "yes");
  writeFileSync(join(root, "commands"), "");
  // Commands replace external systems only. The actual Bash updater owns sequencing,
  // activation and failure cleanup, including real temporary directories/symlinks.
  const mock = `#!${process.execPath}
const fs = require('fs'), cp = require('child_process');
const path = require('path');
const name = path.basename(process.argv[1]), a = process.argv.slice(2), env = process.env;
const root = env.REHEARSAL_ROOT, fail = env.REHEARSAL_FAILURE;
const log = line => fs.appendFileSync(root+'/commands', line+'\\n');
if (name === 'git') {
 const args = a.slice(2), op = args[0];
 if (op === 'status') { if (fail === 'dirty') console.log(' M user-file'); }
 else if (op === 'archive') { const r=cp.spawnSync('/usr/bin/tar',['-c','-C',root+'/archive','.']); process.stdout.write(r.stdout); process.exit(r.status); }
 else if (op === 'diff') process.exit(0);
 else if (op === 'rev-parse') console.log('1111111111111111111111111111111111111111');
 else log('git '+args.join(' '));
} else if (name === 'node') {
 if (a[0] === '--version') console.log(process.version);
 else if (a[0] === '--input-type=module') {
  const r=cp.spawnSync(process.execPath,a,{stdio:'inherit'});
  process.exit(r.status);
 }
 else if (a[0] === 'scripts/retain-next-static.mjs') {
  log('retain static assets active='+fs.readFileSync(root+'/active','utf8'));
  const r=cp.spawnSync(process.execPath,a,{stdio:'inherit'});
  process.exit(r.status);
 }
 else if (a[2] === 'scripts/check-schema-migration.ts') {
  log('schema check migration='+Boolean(env.MIGRATION_DATABASE_URL));
  if (fail === 'schema') process.exit(7);
 }
 else {
  const mode = a[3];
  log('db '+mode+' migration='+Boolean(env.MIGRATION_DATABASE_URL));
  if (mode === 'inspect-runtime' && fail === 'pending') process.exit(10);
  if (mode === 'inspect-runtime' && fail === 'denied') process.exit(7);
  if (mode === 'verify-runtime' && fail === 'changed') process.exit(1);
  if (fail === 'pending' && (mode === 'inspect' || mode === 'apply')) {
   const url = new URL(env.MIGRATION_DATABASE_URL);
   if (url.username !== 'custom_migrator' || decodeURIComponent(url.password) !== ' synthetic@raw:?#/ % ' || url.hostname !== 'db.invalid' || url.pathname !== '/oclr_test' || url.search !== '?sslmode=disable' || env.OCLR_PROMPT_PASSWORD) process.exit(9);
  }
  if (mode === 'apply') log('db backup policy='+String(a[5] || 'always'));
  if (mode === 'apply' && fs.existsSync(a[4]+'/team-media.tar.sha256')) {
   const result = cp.spawnSync('/usr/bin/tar', ['-tf', a[4]+'/team-media.tar'], {encoding:'utf8'});
   if (result.status === 0 && result.stdout.includes('fixture.webp')) log('verified media present at apply');
  }
  if (mode === 'apply' && fail !== 'backup') fs.writeFileSync(a[4]+'/migration.started','test-migration');
  if (mode === 'apply' && fail === 'interrupt') { process.kill(process.ppid, 'SIGTERM'); setInterval(() => {}, 1000); }
  if ((mode === 'inspect' && fail === 'inspect') || (mode === 'apply' && ['backup','migration'].includes(fail)) || (mode === 'health' && fail === 'health')) process.exit(7);
 }
} else if (name === 'npm') {
 log('npm '+a.join(' ')+' migration='+Boolean(env.MIGRATION_DATABASE_URL));
 if ((a.join(' ') === 'run build' && fail === 'build') || (a.join(' ') === 'run release:check' && fail === 'preflight')) process.exit(7);
 if (a.join(' ') === 'run build') {
  fs.mkdirSync('.next/static/chunks',{recursive:true});
  fs.writeFileSync('.next/static/chunks/current.js','new asset');
  if (fail === 'asset collision') fs.writeFileSync('.next/static/chunks/previous.js','different bytes');
 }
} else if (name === 'systemctl') {
 if (a[0] === 'show') console.log(a[1].includes('User') ? cp.execFileSync('/usr/bin/id',['-un'],{encoding:'utf8'}).trim() : root+'/install/current');
 else if (a[0] === 'is-active') process.exit(fs.readFileSync(root+'/active','utf8') === 'yes' ? 0 : 3);
 else { log('service '+a[0]); fs.writeFileSync(root+'/active',a[0]==='start'?'yes':'no'); if (a[0] === 'start' && fail === 'start') process.exit(7); }
} else if (name === 'sudo') {
 if (a.includes('-l')) process.exit(0);
 const r=cp.spawnSync(a[1],a.slice(2),{stdio:'inherit',env}); process.exit(r.status);
} else if (name === 'id') {
 if (a.join(' ') === '-u oclr-backup') { if (env.REHEARSAL_BACKUP === '1') console.log('99998'); else process.exit(1); }
 else { const r=cp.spawnSync('/usr/bin/id',a,{stdio:'inherit'}); process.exit(r.status); }
} else if (name === 'setfacl') {
 log('acl '+(a.at(-1).endsWith('/.oclr-release') ? 'marker' : 'directories')+' active='+fs.readFileSync(root+'/active','utf8'));
 if (fail === 'acl') process.exit(7);
} else if (name === 'stat') console.log(process.getuid());
else if (name === 'readlink') console.log(fs.realpathSync(a.at(-1)));
else if (name === 'mv') fs.renameSync(a.at(-2),a.at(-1));
else if (name === 'chmod') fs.chmodSync(a.at(-1), 0o700);
else if (name === 'ln') fs.symlinkSync(a.at(-2), a.at(-1));
else if (name === 'flock') process.exit(fail === 'lock' ? 1 : 0);
else throw new Error('Unexpected external backup command');
`;
  for (const name of [
    "git",
    "id",
    "setfacl",
    "node",
    "npm",
    "systemctl",
    "sudo",
    "stat",
    "readlink",
    "mv",
    "flock",
    "pg_dump",
    "pg_restore",
    "chmod",
    "ln",
  ])
    writeFileSync(join(bin, name), mock, { mode: 0o700 });
  try {
    const result = spawnSync(
      "/bin/bash",
      [
        join(repo, "scripts/update.sh"),
        "--ref",
        ["same", "legacy"].includes(failure) ? old : next,
        "--apply",
        ...(initial ? ["--initial"] : []),
        ...(promptInput !== undefined ? ["--prompt-if-needed"] : []),
      ],
      {
        encoding: "utf8",
        timeout: 10000,
        input: promptInput,
        env: {
          ...process.env,
          PATH: `${bin}:/usr/bin:/bin:/sbin`,
          REHEARSAL_ROOT: root,
          REHEARSAL_FAILURE: failure,
          REHEARSAL_BACKUP: ["operator", "acl", "same"].includes(failure)
            ? "1"
            : "0",
          OCLR_INSTALL_DIR: install,
          OCLR_BACKUP_DIR: join(root, "backups"),
          OCLR_ENVIRONMENT: "staging",
          OCLR_EXPECTED_DB_HOST: "db.invalid",
          OCLR_EXPECTED_DB_NAME: "oclr_test",
          OCLR_MEDIA_DIR: failure === "media" ? media : "",
          DATABASE_URL:
            "postgres://runtime@db.invalid/oclr_test?sslmode=disable",
          MIGRATION_DATABASE_URL:
            promptInput === undefined
              ? "postgres://must-not-be-logged@db.invalid/oclr_test"
              : undefined,
          APP_URL: "https://oclr.example.test",
        },
      },
    );
    const activeRelease = join(install, "current");
    const activeAssets = join(activeRelease, ".next/static/chunks");
    return {
      result,
      updateLogs: existsSync(join(root, "backups"))
        ? readdirSync(join(root, "backups"))
            .map((name) =>
              readFileSync(join(root, "backups", name, "update.log"), "utf8"),
            )
            .join("")
        : "",
      calls: readFileSync(join(root, "commands"), "utf8").trim().split("\n"),
      active: readFileSync(join(root, "active"), "utf8"),
      switched:
        existsSync(join(install, "current")) &&
        readlinkSync(join(install, "current")) !== previous,
      previousLink: existsSync(join(install, "previous")),
      oldPreserved: readFileSync(join(previous, "retained"), "utf8") === old,
      retainedAssets: existsSync(activeAssets)
        ? readdirSync(activeAssets).sort()
        : [],
      deploymentMarker: existsSync(join(activeRelease, ".oclr-deployment-id"))
        ? readFileSync(
            join(activeRelease, ".oclr-deployment-id"),
            "utf8",
          ).trim()
        : null,
    };
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
}
describe("Bash site updates", () => {
  it("packages each selected commit using its own inclusion and exclusion rules", () => {
    const repo = mkdtempSync(join(tmpdir(), "oclr-release-archive-"));
    const git = (...args: string[]) =>
      execFileSync("git", [
        "-c",
        "core.hooksPath=/dev/null",
        "-C",
        repo,
        ...args,
      ]);
    const write = (file: string, content: string) => {
      const path = join(repo, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    };
    const commit = () => {
      git("add", ".");
      git(
        "-c",
        "user.name=OCLR Test",
        "-c",
        "user.email=test@example.invalid",
        "-c",
        "commit.gpgsign=false",
        "commit",
        "-qm",
        "Release fixture",
      );
      return git("rev-parse", "HEAD").toString().trim();
    };
    const excludes = "scripts/website-release-excludes.txt";
    const includes = "scripts/website-release-paths.txt";
    const evidence = "docs/verification/issue-969/preview.png";
    const beatmap = "docs/imports/beatmaps/source.osz";
    const guide = "docs/development.md";
    const attachments = [
      "design/preview.svg",
      "docs/design/mockup.webp",
      evidence,
      beatmap,
      guide,
      "output/imagegen/source.png",
    ];
    const required = [
      "docs/historical-season.v1.schema.json",
      "docs/imports/reviewed.json",
      "docs/read-api.openapi.json",
      "tests/fixtures/player-reaction-selection.json",
      "drizzle/migration.sql",
      "public/fonts/example.woff2",
      "public/fonts/OFL.txt",
      "vendor/replayviewer-js.tgz",
    ];
    try {
      git("init", "-q");
      for (const file of [...attachments, ...required]) write(file, "fixture");
      const script = "archive-website-release.sh";
      write(`scripts/${script}`, readFileSync(join(source, script), "utf8"));
      const legacy = commit();
      write(excludes, "design\ndocs/design\noutput/imagegen\n");
      const designOnly = commit();
      write(
        excludes,
        "design\ndocs/design\ndocs/verification\noutput/imagegen\n",
      );
      const evidenceExcluded = commit();
      write(
        excludes,
        readFileSync(join(source, "website-release-excludes.txt"), "utf8"),
      );
      const fixturePaths = [...attachments, ...required, `scripts/${script}`];
      const releasePaths = readFileSync(
        join(source, "website-release-paths.txt"),
        "utf8",
      )
        .trim()
        .split("\n")
        .filter((path) =>
          fixturePaths.some(
            (file) => file === path || file.startsWith(`${path}/`),
          ),
        );
      write(includes, `${releasePaths.join("\n")}\n`);
      const selected = commit();
      // A different policy in the operator checkout must never change this archive.
      write(excludes, "public\n");
      write(includes, "docs\n");
      const archive = (sha: string) =>
        execFileSync("/bin/bash", [join(repo, "scripts", script), sha]);
      const listPaths = (input: Buffer) =>
        execFileSync("tar", ["-tf", "-"], { input }).toString().split("\n");
      const paths = listPaths(archive(selected));
      for (const file of required) expect(paths).toContain(file);
      for (const file of attachments) expect(paths).not.toContain(file);
      expect(listPaths(archive(designOnly))).toContain(evidence);
      expect(listPaths(archive(evidenceExcluded))).toEqual(
        expect.arrayContaining([guide, beatmap]),
      );
      expect(archive(legacy)).toEqual(git("archive", legacy));
      const fullPaths = listPaths(git("archive", selected));
      for (const file of attachments) expect(fullPaths).toContain(file);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it("previews a pinned update without commands, dependencies or credentials", () => {
    const result = spawnSync(
      "/bin/bash",
      [join(source, "update.sh"), "--ref", next, "--dry-run"],
      {
        encoding: "utf8",
        env: {
          NODE_ENV: "test",
          PATH: "/nonexistent",
          MIGRATION_DATABASE_URL: "secret-url",
        },
      },
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(next);
    expect(result.stdout).toContain(
      "For pending migrations or initial installation",
    );
    expect(result.stdout).not.toContain("secret-url");
    expect(
      spawnSync("/bin/bash", [
        join(source, "update.sh"),
        "--ref",
        "main",
        "--apply",
      ]).status,
    ).toBe(1);
  });
  it("builds separately, stops writes before backup/migration, activates and checks health", () => {
    const run = rehearsal();
    expect(run.result.status, run.result.stderr).toBe(0);
    expect(run.active).toBe("yes");
    expect(run.switched).toBe(true);
    expect(run.oldPreserved).toBe(true);
    expect(run.retainedAssets).toEqual(["current.js", "previous.js"]);
    expect(run.deploymentMarker).toMatch(/-222222222222-[A-Za-z0-9]+$/);
    const calls = run.calls;
    expect(calls.indexOf("npm run build migration=false")).toBeLessThan(
      calls.indexOf("retain static assets active=yes"),
    );
    expect(calls.indexOf("retain static assets active=yes")).toBeLessThan(
      calls.indexOf("schema check migration=false"),
    );
    expect(calls.indexOf("schema check migration=false")).toBeLessThan(
      calls.indexOf("db inspect migration=true"),
    );
    expect(calls.indexOf("schema check migration=false")).toBeLessThan(
      calls.indexOf("service stop"),
    );
    expect(calls.indexOf("service stop")).toBeLessThan(
      calls.indexOf("db apply migration=true"),
    );
    expect(calls).toContain("db backup policy=--backup-if-pending");
    expect(calls.indexOf("npm run release:check migration=false")).toBeLessThan(
      calls.indexOf("service start"),
    );
    expect(calls.at(-1)).toBe("db health migration=false");
    expect(run.result.stdout + run.result.stderr).not.toContain(
      "must-not-be-logged",
    );
  });
  it("updates with closed stdin and rechecks the ledger after stopping without a migration URL", () => {
    const run = rehearsal("", false, "");
    expect(run.result.status, run.result.stderr).toBe(0);
    expect(run.switched).toBe(true);
    expect(run.calls.filter((line) => /^(db|service) /.test(line))).toEqual([
      "db inspect-runtime migration=false",
      "service stop",
      "db verify-runtime migration=false",
      "service start",
      "db health migration=false",
    ]);
  });
  it("prompts only for pending migrations and checks credentials before stopping", () => {
    const run = rehearsal(
      "pending",
      false,
      "custom_migrator\n synthetic@raw:?#/ % \n",
    );
    expect(run.result.status, run.result.stderr).toBe(0);
    expect(run.calls.filter((line) => /^(db|service) /.test(line))).toEqual([
      "db inspect-runtime migration=false",
      "db inspect migration=true",
      "service stop",
      "db apply migration=true",
      "db backup policy=--backup-if-pending",
      "service start",
      "db health migration=false",
    ]);
    expect(
      run.result.stdout + run.result.stderr + run.updateLogs,
    ).not.toContain("synthetic");
    expect(run.calls).toContain("npm run release:check migration=false");
  });
  it.each(["denied", "pending"])(
    "keeps the old service online on %s without credentials",
    (failure) => {
      const run = rehearsal(failure, false, "");
      expect(run.result.status).toBe(failure === "denied" ? 7 : 1);
      expect(run.calls).not.toContain("service stop");
      expect(run.switched).toBe(false);
      expect(run.active).toBe("yes");
    },
  );
  it("restores the previous service if a migration appears during maintenance", () => {
    const run = rehearsal("changed", false, "");
    expect(run.result.status).toBe(1);
    expect(run.calls).toContain("db verify-runtime migration=false");
    expect(run.calls.at(-1)).toBe("service start");
    expect(run.switched).toBe(false);
    expect(run.active).toBe("yes");
  });
  it("installs a first release through the same backup/migration/health pipeline", () => {
    const run = rehearsal("", true);
    expect(run.result.status, run.result.stderr).toBe(0);
    expect(run.active).toBe("yes");
    expect(run.switched).toBe(true);
    expect(run.previousLink).toBe(false);
    expect(run.calls).not.toContain("schema check migration=false");
    expect(run.calls).toContain("db apply migration=true");
    expect(run.calls).toContain("db backup policy=always");
    expect(run.calls.at(-1)).toBe("db health migration=false");
  });
  it("saves configured media with writes stopped before the initial database backup", () => {
    const run = rehearsal("media", true);
    expect(run.result.status, run.result.stderr).toBe(0);
    expect(run.calls).toContain("verified media present at apply");
    expect(run.calls.indexOf("service stop")).toBeLessThan(
      run.calls.indexOf("verified media present at apply"),
    );
  });
  it("grants operator marker access on each new release before maintenance", () => {
    const run = rehearsal("operator");
    expect(run.result.status, run.result.stderr).toBe(0);
    expect(run.calls).toContain("acl directories active=yes");
    expect(run.calls).toContain("acl marker active=yes");
    expect(run.calls.indexOf("acl marker active=yes")).toBeLessThan(
      run.calls.indexOf("service stop"),
    );
  });
  it("keeps the current website online if operator access cannot be granted", () => {
    const run = rehearsal("acl");
    expect(run.result.status).not.toBe(0);
    expect(run.active).toBe("yes");
    expect(run.switched).toBe(false);
    expect(run.calls).not.toContain("service stop");
  });
  it.each(["build", "backup", "migration", "health"])(
    "leaves an initial installation stopped after %s failure",
    (failure) => {
      const run = rehearsal(failure, true);
      expect(run.result.status).not.toBe(0);
      expect(run.active).toBe("no");
      expect(run.previousLink).toBe(false);
      if (["build", "backup"].includes(failure))
        expect(run.switched).toBe(false);
      if (failure === "backup")
        expect(run.calls).not.toContain("service start");
    },
  );
  it("converts a manually installed same-SHA release into a verified release without mutating its files", () => {
    const run = rehearsal("legacy");
    expect(run.result.status, run.result.stderr).toBe(0);
    expect(run.switched).toBe(true);
    expect(run.oldPreserved).toBe(true);
    expect(run.calls).toContain("npm run build migration=false");
    expect(run.calls).toContain("db backup policy=always");
  });
  it("retries an already active SHA by checking health without migration or service changes", () => {
    const run = rehearsal("same");
    expect(run.result.status, run.result.stderr).toBe(0);
    expect(run.active).toBe("yes");
    expect(run.switched).toBe(false);
    expect(run.calls).toContain("acl marker active=yes");
    expect(run.calls.filter((call) => call.startsWith("db "))).toEqual([
      "db health migration=false",
    ]);
    expect(
      run.calls.some(
        (call) => call.startsWith("npm ") || call.startsWith("service "),
      ),
    ).toBe(false);
  });
  it.each(["build", "asset collision", "schema", "inspect", "lock", "dirty"])(
    "leaves the existing release online when %s fails before maintenance",
    (failure) => {
      const run = rehearsal(failure);
      expect(run.result.status).not.toBe(0);
      expect(run.active).toBe("yes");
      expect(run.switched).toBe(false);
      expect(run.calls).not.toContain("service stop");
      if (failure === "schema") {
        expect(run.calls).not.toContain("db inspect migration=true");
        expect(run.calls).not.toContain("db apply migration=true");
        expect(run.result.stdout).toContain(
          "checking schema changes against committed migrations (exit 7)",
        );
      }
    },
  );
  it("retains only the previous build's native assets on update and also supports rollback", () => {
    const root = mkdtempSync(join(tmpdir(), "oclr-retain-test-"));
    try {
      const [a, b, c] = ["first", "second", "third"].map((release) => {
        const target = join(root, release);
        const assets = join(target, ".next/static/chunks");
        mkdirSync(assets, { recursive: true });
        writeFileSync(join(assets, release + ".js"), release);
        return target;
      });
      const retain = (target: string, previous: string) =>
        execFileSync(process.execPath, [
          join(source, "retain-next-static.mjs"),
          target,
          previous,
        ]);
      const assets = (release: string) =>
        readdirSync(join(release, ".next/static/chunks")).sort();
      retain(b, a);
      retain(c, b);
      expect(assets(a)).toEqual(["first.js"]);
      expect(assets(b)).toEqual(["first.js", "second.js"]);
      expect(assets(c)).toEqual(["second.js", "third.js"]);
      retain(b, c);
      retain(b, c);
      expect(assets(b)).toEqual(["first.js", "second.js", "third.js"]);
      expect(assets(c)).toEqual(["second.js", "third.js"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
  it("restarts the unchanged release if backup fails before any migration", () => {
    const run = rehearsal("backup");
    expect(run.result.status).toBe(7);
    expect(run.active).toBe("yes");
    expect(run.switched).toBe(false);
    expect(run.calls).toContain("service start");
  });
  it.each(["migration", "preflight", "start", "health", "interrupt"])(
    "keeps service stopped and preserves the previous release after uncertain %s failure",
    (failure) => {
      const run = rehearsal(failure);
      expect(run.result.status).toBe(failure === "interrupt" ? 143 : 7);
      expect(run.active).toBe("no");
      expect(run.oldPreserved).toBe(true);
      expect(run.result.stdout).toContain("Service kept stopped");
      expect(run.result.stdout).toContain("Update failed during");
      expect(run.result.stdout).toContain("sudo journalctl -u oclr.service");
      if (failure === "health")
        expect(run.result.stdout).toContain(
          "verifying local and public release health (exit 7)",
        );
    },
  );
});
