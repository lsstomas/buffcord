import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { judge, message, pinned, readCandidate, REPLACED, statusOf, touchedBy } from "./robot.mjs";
import { readUpstream } from "./upstream.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OLD = "a".repeat(40), NEW = "b".repeat(40);
const candidate = { commit: NEW, version: "1.15.23.0", pinned: OLD, touched: [], test: true };

// Everything the bundle replaces is watched, in the plugin too.
{
    const versions = readFileSync(join(ROOT, "src/userplugins/improvementsUpdater/engine/versions.ts"), "utf8");
    for (const [plugin, path] of REPLACED) assert.ok(versions.includes(`["${plugin}", "${path}"]`), `${plugin} isn't in engine/versions.ts`);
    const bundled = readdirSync(join(ROOT, "src"), { recursive: true, withFileTypes: true }).filter(entry => entry.isFile())
        .map(entry => join(entry.parentPath, entry.name).slice(ROOT.length + 1).replaceAll("\\", "/"));
    assert.deepEqual(bundled.filter(file => !file.startsWith("src/userplugins/") && !touchedBy([file]).length), [], "A file replaces something in Equicord that nobody watches");
    assert.deepEqual(touchedBy(["src/plugins/x.ts", "src/equicordplugins/_api/audioPlayer.ts"]), ["AudioPlayerAPI"]);
}

// The verdict: Equicord by itself first, so its own failures aren't blamed on the bundle.
{
    const failing = (...bad) => { const ran = []; return [ran, id => { ran.push(id); return !bad.includes(`${id}#${ran.filter(other => other === id).length}`); }]; };
    const [all, passes] = failing();
    assert.deepEqual(judge([], ["testA.mjs"], passes), { verdict: "ready", failed: null });
    assert.deepEqual(all, ["install", "typecheck", "build", "apply", "typecheck", "test:testA.mjs", "build"]);
    assert.deepEqual(judge([], [], failing("install#1")[1]), { verdict: "broken", failed: "install" });
    assert.deepEqual(judge(["AudioPlayerAPI"], [], failing("build#1")[1]), { verdict: "broken", failed: "build" }, "Nothing to port while Equicord doesn't build");
    assert.deepEqual(judge([], [], failing("typecheck#2")[1]), { verdict: "port", failed: "typecheck" });
    assert.deepEqual(judge([], ["testA.mjs"], failing("test:testA.mjs#1")[1]), { verdict: "port", failed: "test:testA.mjs" });
    assert.deepEqual(judge(["AudioPlayerAPI"], [], passes), { verdict: "port", failed: null }, "A lost fix fails no test, so a replaced part always takes a port");
}

// What crosses from the job that runs Equicord's code is checked again.
{
    assert.deepEqual(readCandidate(JSON.stringify({ ...candidate, touched: ["AudioPlayerAPI", "x\ny"], extra: 1 })), { ...candidate, touched: ["AudioPlayerAPI"] });
    assert.throws(() => readCandidate(JSON.stringify({ ...candidate, commit: "main" })));
    assert.throws(() => readCandidate(JSON.stringify({ ...candidate, version: "1.15.23\nCo-Authored-By: x" })));
    assert.throws(() => statusOf(candidate, { verdict: "fine" }));
    assert.equal(statusOf({ ...candidate, touched: ["AudioPlayerAPI"] }, { verdict: "ready", failed: null }).verdict, "port");
    assert.equal(statusOf(candidate, { verdict: "port", failed: "rm -rf /" }).failed, null);
    assert.equal(statusOf(candidate, { verdict: "port", failed: "test:testGoLive.mjs" }).pinned, OLD);
    assert.equal(statusOf(candidate, { verdict: "ready", failed: null }).pinned, NEW);

    const pins = readUpstream(ROOT);
    const next = JSON.parse(pinned(pins, candidate));
    assert.deepEqual([next.equicord.commit, next.equicord.version, next.goLiveBypass], [NEW, "1.15.23.0", pins.goLiveBypass]);
    assert.equal(pinned(pins, pins.equicord), readFileSync(join(ROOT, "upstream.json"), "utf8"), "Only the pin changes in the file");
    assert.match(message(candidate), /^port: Equicord 1\.15\.23\.0 \(b{8}\)\n\n/);
}

// Publishing, against a repository on this PC.
{
    const folder = mkdtempSync(join(tmpdir(), "robot-"));
    try {
        const origin = join(folder, "origin.git"), work = join(folder, "work");
        const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
        git(folder, "init", "--quiet", "--bare", "--initial-branch=main", origin);
        git(folder, "clone", "--quiet", origin, work);
        mkdirSync(join(work, "tools"));
        for (const file of ["robot.mjs", "upstream.mjs", "check.mjs", "privacy.mjs"]) cpSync(join(ROOT, "tools", file), join(work, "tools", file));
        cpSync(join(ROOT, "upstream.json"), join(work, "upstream.json"));
        git(work, "add", "-A");
        git(work, "commit", "--quiet", "-m", "start");
        git(work, "push", "--quiet", "origin", "HEAD:refs/heads/main");

        const { equicord: pin } = readUpstream(ROOT);
        const publish = (change, result) => JSON.parse(execFileSync(process.execPath, [join(work, "tools", "robot.mjs"), "publish"], {
            cwd: folder, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
            env: { ...process.env, GITHUB_OUTPUT: "", CANDIDATE: JSON.stringify({ ...candidate, pinned: pin.commit, ...change }), RESULT: JSON.stringify(result) }
        }));
        const status = () => JSON.parse(git(origin, "show", "upstream-status:status.json"));
        const main = () => JSON.parse(git(origin, "show", "main:upstream.json")).equicord.commit;

        publish({}, { verdict: "port", failed: "typecheck" });
        assert.equal(main(), pin.commit, "A port leaves main alone");
        assert.deepEqual([status().verdict, status().failed, status().pinned], ["port", "typecheck", pin.commit]);

        publish({}, { verdict: "ready", failed: null });
        assert.equal(main(), NEW);
        assert.deepEqual([status().verdict, status().pinned], ["ready", NEW]);
        assert.equal(git(origin, "log", "-1", "--format=%s|%an", "main"), "port: Equicord 1.15.23.0 (bbbbbbbb)|github-actions[bot]");
        assert.equal(git(origin, "rev-list", "--count", "upstream-status"), "2", "The answers keep their history");

        // Main moved after the test: nothing is published over it.
        git(work, "reset", "--quiet", "--hard", "HEAD~1");
        assert.throws(() => publish({ commit: "c".repeat(40) }, { verdict: "ready", failed: null }));
        assert.equal(main(), NEW);
        assert.equal(status().equicord.commit, NEW);
    } finally {
        rmSync(folder, { recursive: true, force: true });
    }
}

console.log("Robot tests passed");
