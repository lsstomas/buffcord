// The robot of .github/workflows/equicord.yml. Every day it tests Equicord's newest version with this bundle, the way
// ImprovementsUpdater builds it on a PC, and says one of three things:
//   ready    everything passed and Equicord changed nothing the bundle replaces: main moves to it, so users get Install
//   port     the bundle needs adjusting first (docs/porting.md): the maintainer gets Copy request
//   broken   Equicord doesn't build even without the bundle: only Equicord can fix it
// ImprovementsUpdater reads the answer from status.json on the upstream-status branch.
//
// Usage: node tools/robot.mjs look <Equicord clone>      prints the version to test, and what it touches
//        node tools/robot.mjs test <Equicord clone>      tests the version in $CANDIDATE and prints the result. The clone's
//                                                        src and scripts are reset, so give it one made for this
//        node tools/robot.mjs publish                    acts on $CANDIDATE and $RESULT; the only step that writes
//
// The three run in separate jobs, because testing runs Equicord's code: that job can't write to this repository, and the
// one that can runs nothing from Equicord.
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { readUpstream, validateUpstream } from "./upstream.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const STATUS_BRANCH = "upstream-status";
const COMMIT = /^[0-9a-f]{40}$/;
const VERSION = /^\d{1,6}(\.\d{1,6}){2,3}$/;

/** What install.mjs replaces in Equicord, as in ImprovementsUpdater's engine/versions.ts. */
export const REPLACED = [
    ["VoiceChannelLog", "src/equicordplugins/voiceChannelLog/"],
    ["ToastNotifications", "src/equicordplugins/toastNotifications/"],
    ["AudioPlayerAPI", "src/equicordplugins/_api/audioPlayer.ts"]
];

export const touchedBy = files => REPLACED.filter(([, path]) => files.some(file => file.startsWith(path))).map(([plugin]) => plugin);

/** A candidate from another job, checked again: only a commit, a version and known plugin names go on. */
export function readCandidate(text) {
    const { commit, version, pinned, touched, test } = JSON.parse(text);
    if (!COMMIT.test(commit) || !COMMIT.test(pinned)) throw new Error("The candidate names no full commit");
    if (!VERSION.test(version)) throw new Error("The candidate names no version");
    return { commit, version, pinned, touched: REPLACED.map(([plugin]) => plugin).filter(plugin => touched?.includes(plugin)), test: test === true };
}

/** Runs the checks in order. `run(id)` is true when the check passed; pristine checks run before the bundle goes in. */
export function judge(touched, tests, run) {
    for (const id of ["install", "typecheck", "build"]) if (!run(id)) return { verdict: "broken", failed: id };
    if (touched.length) return { verdict: "port", failed: null };
    for (const id of ["apply", "typecheck", ...tests.map(test => `test:${test}`), "build"]) if (!run(id)) return { verdict: "port", failed: id };
    return { verdict: "ready", failed: null };
}

/** The status the plugin reads. */
export function statusOf(candidate, { verdict, failed }, now = new Date()) {
    if (!["ready", "port", "broken"].includes(verdict)) throw new Error("The test ended without a verdict");
    // Touching what the bundle replaces takes a port, whatever the test said.
    const safe = verdict === "ready" && candidate.touched.length ? "port" : verdict;
    return {
        checkedAt: now.toISOString(),
        // Once main has it, the status compares main with itself.
        pinned: safe === "ready" ? candidate.commit : candidate.pinned,
        equicord: { commit: candidate.commit, version: candidate.version },
        verdict: safe,
        touched: candidate.touched,
        failed: /^(install|apply|typecheck|build|test:[\w.-]{1,80})$/.test(failed ?? "") ? failed : null
    };
}

export function pinned(pins, { commit, version }) {
    const next = { ...pins, equicord: { ...pins.equicord, commit, version } };
    const problems = validateUpstream(next);
    if (problems.length) throw new Error(problems.join("\n"));
    return `${JSON.stringify(next, null, 4)}\n`;
}

export const message = ({ commit, version }) => `port: Equicord ${version} (${commit.slice(0, 8)})

buffcord's robot tested this version and published it. Nobody read what changed in Equicord.

Ported: nothing. Equicord changed none of the parts buffcord replaces.
Checks: Equicord builds by itself; with buffcord, the type check, every suite and the build passed.
`;

// ── The three steps ─────────────────────────────────────────────────────────

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 1 << 28 }).trim();

function look(clone) {
    const { equicord: pin } = readUpstream(ROOT);
    if (!existsSync(join(clone, ".git"))) git(ROOT, "clone", "--quiet", "--filter=blob:none", "--no-checkout", pin.repository, clone);
    git(clone, "fetch", "--quiet", "origin", "main", pin.commit);
    const commit = git(clone, "rev-parse", "origin/main");
    const { version } = JSON.parse(git(clone, "show", `${commit}:package.json`));
    // Equicord commits every day and names a version about twice a week. Following versions keeps updates worth a build.
    if (version === pin.version) return { commit: pin.commit, version: pin.version, pinned: pin.commit, touched: [], test: false };
    const files = git(clone, "diff", "--name-only", "--no-renames", pin.commit, commit).split("\n");
    return { commit, version, pinned: pin.commit, touched: touchedBy(files), test: true };
}

/** pnpm at the exact version Equicord names, run the way ImprovementsUpdater does. */
function pnpmFor(clone) {
    const version = /^pnpm@(\d+\.\d+\.\d+[\w.-]*)/.exec(JSON.parse(readFileSync(join(clone, "package.json"), "utf8")).packageManager ?? "")?.[1];
    if (!version) return null;
    const prefix = mkdtempSync(join(tmpdir(), "pnpm-"));
    execFileSync("npm", ["install", "--prefix", prefix, "--no-save", "--no-package-lock", `pnpm@${version}`], { stdio: ["ignore", 2, 2] });
    const folder = join(prefix, "node_modules", "pnpm"), { bin } = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
    const path = join(folder, typeof bin === "string" ? bin : bin.pnpm);
    return /\.[cm]?js$/.test(path) ? [process.execPath, path] : [path];
}

function test(clone, candidate) {
    git(clone, "checkout", "--quiet", "--detach", "--force", candidate.commit);
    // Equicord ignores src/userplugins, so a bundle left by an earlier test stays there unless it's cleaned by name.
    git(clone, "clean", "-fdxq", "--", "src", "scripts");
    const pnpm = pnpmFor(clone);
    if (!pnpm) return { verdict: "broken", failed: "install" };

    const tests = readdirSync(join(ROOT, "tests")).filter(name => /^test.+\.mjs$/.test(name)).sort();
    const commands = {
        install: [...pnpm, "install", "--frozen-lockfile"],
        apply: [process.execPath, join(ROOT, "install.mjs"), clone],
        typecheck: [...pnpm, "exec", "tsc", "--noEmit"],
        build: [...pnpm, "build", "--disable-updater"],
        ...Object.fromEntries(tests.map(name => [`test:${name}`, [process.execPath, join("scripts", name)]]))
    };
    const run = id => {
        // The first two download things, so a lost connection gets a second chance.
        for (let left = id === "install" || id === "apply" ? 2 : 1; left > 0; left--) {
            console.error(`\n=== ${id} ===`);
            const [command, ...args] = commands[id];
            if (spawnSync(command, args, { cwd: clone, stdio: ["ignore", 2, 2] }).status === 0) return true;
        }
        return false;
    };
    return judge(candidate.touched, tests, run);
}

const AUTHOR = { name: "github-actions[bot]", email: "41898282+github-actions[bot]@users.noreply.github.com" };

function publish(candidate, result) {
    const status = statusOf(candidate, result);
    const env = { ...process.env, GIT_AUTHOR_NAME: AUTHOR.name, GIT_AUTHOR_EMAIL: AUTHOR.email, GIT_COMMITTER_NAME: AUTHOR.name, GIT_COMMITTER_EMAIL: AUTHOR.email };
    const write = (args, input) => execFileSync("git", args, { cwd: ROOT, env, encoding: "utf8", input }).trim();

    if (status.verdict === "ready" && candidate.commit !== candidate.pinned) {
        const pins = readUpstream(ROOT);
        if (pins.equicord.commit !== candidate.pinned) throw new Error("main moved to another Equicord since the test");
        writeFileSync(join(ROOT, "upstream.json"), pinned(pins, candidate));
        execFileSync(process.execPath, [join(ROOT, "tools", "check.mjs")], { stdio: "inherit" });
        write(["commit", "--quiet", "--file=-", "--", "upstream.json"], message(candidate));
        // Refused when main moved since the test, and the next run tests what's there then.
        write(["push", "--quiet", "origin", "HEAD:refs/heads/main"]);
        console.error(`main is on Equicord ${candidate.version}`);
    }

    const blob = write(["hash-object", "-w", "--stdin"], `${JSON.stringify(status, null, 4)}\n`);
    const tree = write(["mktree"], `100644 blob ${blob}\tstatus.json\n`);
    const known = write(["ls-remote", "origin", `refs/heads/${STATUS_BRANCH}`]).split(/\s/)[0];
    if (known) write(["fetch", "--quiet", "--depth=1", "origin", known]);
    const commit = write(["commit-tree", tree, ...known ? ["-p", known] : []], `Equicord ${candidate.version}: ${status.verdict}\n`);
    write(["push", "--quiet", "origin", `${commit}:refs/heads/${STATUS_BRANCH}`]);
    return status;
}

/** Prints a value and hands it to the workflow's next job. */
function give(name, value) {
    const line = JSON.stringify(value);
    console.log(line);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${line}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [, , step, folder] = process.argv;
    try {
        if (step === "look" && folder) give("candidate", look(resolve(folder)));
        else if (step === "test" && folder) give("result", test(resolve(folder), readCandidate(process.env.CANDIDATE)));
        else if (step === "publish") {
            const candidate = readCandidate(process.env.CANDIDATE);
            give("status", publish(candidate, candidate.test ? JSON.parse(process.env.RESULT) : { verdict: "ready", failed: null }));
        } else throw new Error("Usage: node tools/robot.mjs look|test <Equicord clone>, or node tools/robot.mjs publish");
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
}
