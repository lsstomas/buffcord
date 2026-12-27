/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";

const load = async path => {
    const result = await build({
        entryPoints: [fileURLToPath(new URL(`../src/userplugins/improvementsUpdater/${path}`, import.meta.url))],
        bundle: true, write: false, format: "cjs", platform: "node", external: ["electron"], alias: { "original-fs": "fs" }
    });
    const module = { exports: {} };
    new Function("module", "exports", "require", result.outputFiles[0].text)(module, module.exports, createRequire(import.meta.url));
    return module.exports;
};

const { readAsar, writeAsar } = await load("engine/asar.ts");
const { buildOfTarget, loaderFolders, parseLoaderTarget, patchStockResources, readLoader, retarget, rewriteLoader } = await load("engine/loader.ts");
const { acquireLock, buildName, buildsToRemove, layoutOf, readRecord, releaseLock } = await load("engine/layout.ts");
const { LOG_FORMAT, parseLog, whatsNew } = await load("engine/updates.ts");
const { pnpmIn, Updater } = await load("engine/updater.ts");
const { compareReleases, equicordVersion, latestStableRelease, needsOf, newsFrom, parseLsRemote, pinnedIn, robotReport, touchedBy } = await load("engine/versions.ts");
const { ago, portRequest, skipOf, viewOf } = await load("engine/view.ts");

const temp = mkdtempSync(join(tmpdir(), "improvements-updater-"));
process.on("exit", () => rmSync(temp, { recursive: true, force: true }));
let tempCount = 0;
const folder = name => {
    const path = join(temp, `${tempCount++}-${name}`);
    mkdirSync(path, { recursive: true });
    return path;
};

const EQ = "d4c6a3be8a2b40db5ff4342148aaa5912efce903";
const BUNDLE_OLD = "947531ac".padEnd(40, "0");
const BUNDLE_NEW = "771e2e9f".padEnd(40, "1");
const RUNNING = "d4c6a3be-947531ac";

// Equilotl's stub, byte for byte except the path: the index is padded with ASCII "0".
function equilotlStub(target) {
    const index = Buffer.from(`require(${JSON.stringify(target)})`);
    const pkg = Buffer.from('{\n\t"name": "discord",\n\t"main": "index.js"\n}');
    const json = Buffer.from(JSON.stringify({ files: { "index.js": { size: index.length, offset: "0" }, "package.json": { size: pkg.length, offset: String(index.length) } } }));
    const padded = json.length + (4 - json.length % 4) % 4;
    const header = Buffer.alloc(16 + padded, "0");
    header.writeUInt32LE(4, 0);
    header.writeUInt32LE(8 + padded, 4);
    header.writeUInt32LE(4 + padded, 8);
    header.writeUInt32LE(json.length, 12);
    json.copy(header, 16);
    return Buffer.concat([header, index, pkg]);
}

// Asar: Equilotl's stub reads, and what we write reads back here and in Electron's own reader.
{
    const target = "D:\\Apps\\Discord\\Mods\\Local\\EquicordImprovements\\builds\\d4c6a3be-947531ac\\dist\\desktop";
    const stub = equilotlStub(target);
    const files = readAsar(stub);
    assert.equal(parseLoaderTarget(files.get("index.js").toString()), target);
    assert.match(stub.toString("latin1"), /00require\(/, "The fixture keeps Equilotl's padding");

    const rewritten = writeAsar(new Map([["index.js", Buffer.from("require(\"x\");")], ["package.json", Buffer.from("{}")]]));
    assert.equal(readAsar(rewritten).get("index.js").toString(), "require(\"x\");");
    assert.throws(() => readAsar(Buffer.from("not an archive at all")), /Not an asar/);

    let asar = null;
    try {
        asar = createRequire(import.meta.url)("@electron/asar");
    } catch {
        console.log("@electron/asar isn't installed here, so Electron's reader is skipped");
    }
    if (asar) {
        // @electron/asar caches each archive's index by path, so each archive gets its own.
        const ours = join(folder("asar"), "app.asar");
        writeFileSync(ours, rewritten);
        assert.equal(asar.extractFile(ours, "index.js").toString(), "require(\"x\");");
        const equilotl = join(folder("asar"), "app.asar");
        writeFileSync(equilotl, stub);
        assert.equal(asar.extractFile(equilotl, "package.json").toString(), '{\n\t"name": "discord",\n\t"main": "index.js"\n}');
    }
}

// Loader targets: both shapes Equicord writes, and stock Discord.
{
    assert.equal(parseLoaderTarget("00require(\"C:\\\\a\\\\dist\\\\desktop\")"), "C:\\a\\dist\\desktop");
    assert.equal(parseLoaderTarget("module.exports = require('./app');"), null);
    assert.equal(buildOfTarget("C:\\m\\builds\\abc\\dist\\desktop"), "C:\\m\\builds\\abc");
    assert.equal(buildOfTarget("C:\\m\\builds\\abc\\dist\\desktop\\patcher.js"), "C:\\m\\builds\\abc");
    assert.equal(buildOfTarget("D:\\Equicord\\equicord.asar"), null);
    const next = join(temp, "builds", "b");
    assert.equal(retarget(join(temp, "builds", "a", "dist", "desktop", "patcher.js"), next), join(next, "dist", "desktop", "patcher.js"));
    assert.equal(retarget(join(temp, "builds", "a", "dist", "desktop"), next), join(next, "dist", "desktop"));
}

function discordInstall(loaderTarget, { form = "asar", siblings = [] } = {}) {
    const discord = folder("Discord");
    const resources = join(discord, "app-1.0.9271", "resources");
    mkdirSync(resources, { recursive: true });
    writeFileSync(join(resources, "_app.asar"), "original discord");
    if (form === "asar") writeFileSync(join(resources, "app.asar"), equilotlStub(loaderTarget));
    else {
        mkdirSync(join(resources, "app.asar"));
        writeFileSync(join(resources, "app.asar", "index.js"), `require(${JSON.stringify(loaderTarget)});`);
        writeFileSync(join(resources, "app.asar", "package.json"), "{}");
    }
    for (const sibling of siblings) {
        const other = join(discord, sibling.name, "resources");
        mkdirSync(other, { recursive: true });
        sibling.write(other);
    }
    return resources;
}

// Rewriting the loader in place, in both forms, and patching a stock sibling.
{
    const old = join(temp, "m", "builds", "a", "dist", "desktop");
    const next = join(temp, "m", "builds", "b", "dist", "desktop", "patcher.js");

    const asarResources = discordInstall(old);
    const { before, after } = rewriteLoader(asarResources, next);
    assert.equal(before.target, old);
    assert.equal(after.form, "asar");
    assert.equal(after.target, next);

    const folderResources = discordInstall(old, { form: "folder" });
    assert.equal(rewriteLoader(folderResources, next).after.target, next);
    assert.equal(readLoader(folderResources).form, "folder");

    const stock = folder("stock");
    assert.throws(() => rewriteLoader(stock, next), /No Equicord loader/);
    writeFileSync(join(stock, "app.asar"), Buffer.alloc(64 * 1024, 7));
    assert.equal(readLoader(stock).target, null, "Discord's own app.asar is stock");
    assert.ok(patchStockResources(stock, next));
    assert.equal(readLoader(stock).target, next);
    assert.equal(readFileSync(join(stock, "_app.asar")).length, 64 * 1024);
    assert.equal(patchStockResources(stock, next), false, "Already patched");

    const withUpdate = discordInstall(old, { siblings: [{ name: "app-1.0.9300", write: () => { } }, { name: "app-1.0.900", write: () => { } }] });
    assert.deepEqual(loaderFolders(withUpdate).map(path => path.split(/[\\/]/).at(-2)), ["app-1.0.9271", "app-1.0.9300"]);
}

// Records, cleanup choices and the lock.
{
    assert.equal(buildName(EQ, BUNDLE_NEW), "d4c6a3be-771e2e9f");
    const unfinished = folder("unfinished");
    writeFileSync(join(unfinished, "improvements-build.json"), JSON.stringify({ name: "x" }));
    assert.equal(readRecord(unfinished), null, "A partial record isn't complete");
    const record = { name: "x", equicordCommit: EQ, equicordVersion: "1.15.20.0", bundleCommit: BUNDLE_NEW, goLiveBypassRelease: "v2.0.21", plugins: ["GoLiveBypass"], builtAt: "2026-12-07T22:23:50Z", checks: ["build"] };
    writeFileSync(join(unfinished, "improvements-build.json"), `\uFEFF${JSON.stringify(record)}`);
    assert.deepEqual(readRecord(unfinished), record, "A BOM from Windows PowerShell is ignored");
    writeFileSync(join(unfinished, "improvements-build.json"), JSON.stringify({ ...record, plugins: [{ value: ["GoLiveBypass"], Count: 1 }] }));
    assert.equal(readRecord(unfinished), null, "PowerShell's wrapped array isn't a plugin list");
    const at = (name, day, complete = true) => ({ name, builtAt: `2026-12-0${day}T10:00:00Z`, complete });
    assert.deepEqual(buildsToRemove([at("a", 1), at("b", 2), at("c", 3), at("d", 4), at("e", 5, false)], ["a", null, undefined]), ["b", "e"],
        "Kept builds stay, then the newest complete ones up to three; unfinished ones go");
    assert.deepEqual(buildsToRemove([at("a", 1), at("b", 2)], ["gone"]), [], "Fewer than three builds all stay");

    const layout = layoutOf(folder("lock"));
    const now = new Date("2026-12-07T12:00:00Z");
    assert.ok(acquireLock(layout, 100, now, () => true));
    assert.equal(acquireLock(layout, 200, now, () => true), false, "A second update is refused");
    assert.ok(acquireLock(layout, 200, now, pid => pid !== 100), "A lock whose Discord is gone is taken over");
    assert.ok(acquireLock(layout, 300, new Date("2026-12-07T16:00:00Z"), () => true), "A lock older than any build is taken over");
    releaseLock(layout);
    assert.ok(acquireLock(layout, 400, now, () => true));
}

// What's new on main, in the user's words.
{
    const output = [
        `${"a".repeat(40)}\x1f2026-12-07T10:00:00-03:00\x1fport: Equicord 1.15.21.0\x1fPorted:\n- a fix\n\x1e`,
        `\n${"b".repeat(40)}\x1f2026-12-06T10:00:00-03:00\x1fdocs: readme\x1f\x1e\n`
    ].join("");
    const commits = parseLog(output);
    assert.equal(commits.length, 2);
    assert.equal(commits[0].subject, "port: Equicord 1.15.21.0");
    assert.equal(commits[0].body, "Ported:\n- a fix");
    assert.equal(commits[1].body, "");
    assert.match(LOG_FORMAT, /^--format=%H/);

    const commit = (subject, body = "") => ({ hash: "c".repeat(40), date: "2026-12-07T10:00:00Z", subject, body });
    assert.deepEqual(whatsNew([commit("port: Equicord 1.15.23.0 (3da8577e)", "For you:\n- Declutter works again\n- Toasts keep their\n  position\n\nPorted:\n- internals")]),
        ["Declutter works again", "Toasts keep their position"], "A port says what changes for the user");
    assert.deepEqual(whatsNew([commit("port: Equicord 1.15.22.5 (6a38b133)", "Ported:\n- internals"), commit("fix(go-live): keep the route"), commit("feat!: add a picker")]),
        ["Keep the route", "Add a picker"], "Without the list, the subject in plain words, unless it only names a version");
    assert.deepEqual(whatsNew([...["5", "4", "3"].map(patch => commit(`port: Equicord 1.15.2${patch}.0 (6a38b133), GoLiveBypass v2.0.2${patch}`)), commit("fix: a"), commit("fix: b")]), ["A", "B"], "Versions don't push the real changes out");
    assert.deepEqual(whatsNew(["a", "b", "c", "d", "e", "e"].map(name => commit(`fix: ${name}`))), ["A", "B", "C", "2 more changes"]);
}

// pnpm runs from its package.json bin: a native executable, or a script for node in older versions.
{
    const prefix = folder("pnpm");
    assert.equal(pnpmIn(prefix), null, "Not installed");
    const pkg = join(prefix, "node_modules", "pnpm");
    mkdirSync(join(pkg, "bin"), { recursive: true });
    writeFileSync(join(pkg, "package.json"), JSON.stringify({ bin: { pnpm: "bin/pnpm.cjs" } }));
    assert.equal(pnpmIn(prefix), null, "The bin it names is missing");
    writeFileSync(join(pkg, "bin", "pnpm.cjs"), "");
    assert.deepEqual(pnpmIn(prefix, "node"), { command: "node", args: [join(pkg, "bin", "pnpm.cjs")] });
    writeFileSync(join(pkg, "package.json"), JSON.stringify({ bin: { pnpm: "pnpm.exe" } }));
    writeFileSync(join(pkg, "pnpm.exe"), "");
    assert.deepEqual(pnpmIn(prefix), { command: join(pkg, "pnpm.exe"), args: [] });
}

// The whole update, against a fake git, node and pnpm.
function fakeMachine({ failAt, loaderForm = "asar", siblings = [] } = {}) {
    const root = folder("EquicordImprovements");
    const layout = layoutOf(root);
    const runningBuild = join(layout.builds, RUNNING);
    mkdirSync(join(runningBuild, "dist", "desktop"), { recursive: true });
    const resources = discordInstall(join(runningBuild, "dist", "desktop"), { form: loaderForm, siblings });
    const pnpmPackage = join(layout.tools, "pnpm-12.18.0", "node_modules", "pnpm");
    const pnpmExe = join(pnpmPackage, "pnpm.exe");
    const calls = [];

    const exec = async (command, args, options = {}) => {
        calls.push([command, ...args].join(" "));
        const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
        const line = args.join(" ");

        if (command === "git") {
            if (args[0] === "clone" && line.includes("buffcord")) {
                const into = args.at(-1);
                mkdirSync(join(into, ".git"), { recursive: true });
                mkdirSync(join(into, "settings"), { recursive: true });
                mkdirSync(join(into, "tests"), { recursive: true });
                writeFileSync(join(into, "upstream.json"), JSON.stringify({ equicord: { repository: "https://github.com/Equicord/Equicord.git", commit: EQ, version: "1.15.20.0" }, goLiveBypass: { release: "v2.0.21" } }));
                writeFileSync(join(into, "settings", "bundle-plugins.json"), JSON.stringify(["GoLiveBypass", "ImprovementsUpdater"]));
                for (const test of ["testGoLive.mjs", "testUserplugins.mjs", "benchVoiceChannelLog.mjs"]) writeFileSync(join(into, "tests", test), "");
                return ok();
            }
            if (args[0] === "clone") return mkdirSync(join(args.at(-1), ".git"), { recursive: true }), ok();
            if (line.includes("rev-parse origin/main")) return ok(`${BUNDLE_NEW}\n`);
            if (line.includes("rev-parse --verify 947531ac")) return ok(`${BUNDLE_OLD}\n`);
            if (args.includes("show") && line.includes(`${BUNDLE_NEW}:upstream.json`)) return ok(JSON.stringify({ equicord: { commit: EQ, version: "1.15.20.0" }, goLiveBypass: { release: "v2.0.21" } }));
            if (args.includes("show")) return { code: 128, stdout: "", stderr: "fatal: path 'upstream.json' does not exist" };
            if (line.includes(" log ")) return ok(`${BUNDLE_NEW}\x1f2026-12-07T10:00:00-03:00\x1fport: Equicord 1.15.21.0\x1fPorted: a fix\x1e`);
            if (line.includes("worktree add")) {
                const build = args[args.indexOf("--detach") + 1];
                mkdirSync(build, { recursive: true });
                writeFileSync(join(build, "package.json"), JSON.stringify({ packageManager: "pnpm@12.18.0+sha512.abc" }));
                return ok();
            }
            return ok();
        }

        if (command === "node" || command === pnpmExe) {
            const step = command === pnpmExe ? args.join(" ") : args[0];
            if (failAt && step.includes(failAt)) {
                options.onOutput?.("src/plugins/x.ts(1,1): error TS2304: Cannot find name 'Button'.\n");
                return { code: 2, stdout: "", stderr: "" };
            }
            if (step.startsWith("build")) {
                for (const file of ["patcher.js", "renderer.js", "preload.js", "package.json"]) {
                    mkdirSync(join(options.cwd, "dist", "desktop"), { recursive: true });
                    writeFileSync(join(options.cwd, "dist", "desktop", file), "");
                }
            }
            return ok();
        }
        return { code: 127, stdout: "", stderr: `${command}: not found` };
    };

    // pnpm 12 as installed by npm: package.json#bin points at a native executable.
    mkdirSync(pnpmPackage, { recursive: true });
    writeFileSync(join(pnpmPackage, "package.json"), JSON.stringify({ bin: { pnpm: "pnpm.exe", pnpx: "pnpx.exe" } }));
    writeFileSync(pnpmExe, "");
    const updater = new Updater({ root, runningBuild, runningResources: resources, bundleUrl: "https://github.com/lsstomas/buffcord.git", exec, pid: 1, isAlive: () => true });
    return { root, layout, runningBuild, resources, updater, calls };
}

const NEW_BUILD = "d4c6a3be-771e2e9f";

// A passing update builds main's pins, runs every suite, records the build, switches the loader and keeps two builds.
{
    const machine = fakeMachine();
    const { layout, resources, updater, calls } = machine;
    mkdirSync(join(layout.builds, "0badf00d-0badf00d", "node_modules"), { recursive: true });

    const check = await updater.check();
    assert.equal(check.runningBundleCommit, BUNDLE_OLD, "A build installed by hand is found from its name");
    assert.equal(check.commits[0].subject, "port: Equicord 1.15.21.0");
    assert.ok(calls.some(call => call.includes(`log ${LOG_FORMAT} ${BUNDLE_OLD}..${BUNDLE_NEW} -- src `)), "Only commits that change a build count");
    assert.deepEqual(check.mainPins, { equicord: { version: "1.15.20.0", commit: EQ }, goLiveBypass: { version: "v2.0.21", commit: null } }, "Main's pins come from its upstream.json");
    assert.deepEqual(check.runningPins.equicord, { version: null, commit: "d4c6a3be" }, "A hand build older than upstream.json is known by its name");

    assert.ok(updater.start());
    assert.equal(updater.start(), false, "A second Update while one runs is refused");
    await updater.settle();

    const { job, active, previous, running } = updater.status();
    assert.equal(job.state, "ready", JSON.stringify(job.failure));
    assert.deepEqual(job.steps.map(step => step.id), ["fetch", "prepare", "install", "apply", "typecheck", "test:testGoLive.mjs", "test:testUserplugins.mjs", "build", "switch"]);
    assert.ok(job.steps.every(step => step.state === "passed"));
    assert.ok(calls.includes(`git -C ${layout.upstream} fetch --quiet --depth 1 origin ${EQ}`), "Builds the pinned Equicord commit");
    assert.ok(calls.some(call => call.endsWith("build --disable-updater")), "Equicord's own updater is built out");
    assert.ok(calls.some(call => call.endsWith("install --frozen-lockfile")));

    const record = readRecord(join(layout.builds, NEW_BUILD));
    assert.equal(record.bundleCommit, BUNDLE_NEW);
    assert.equal(record.equicordCommit, EQ);
    assert.deepEqual(record.plugins, ["GoLiveBypass", "ImprovementsUpdater"]);

    assert.equal(readLoader(resources).form, "asar");
    assert.equal(readLoader(resources).target, join(layout.builds, NEW_BUILD, "dist", "desktop"));
    assert.equal(active.name, NEW_BUILD);
    assert.equal(running.name, RUNNING);
    assert.equal(previous.name, RUNNING);
    assert.deepEqual(readdirSync(layout.builds).sort(), [RUNNING, NEW_BUILD].sort(), "The running and the new build stay; the unfinished one goes");
    const listed = updater.status().builds;
    assert.deepEqual(listed.map(build => build.name), [NEW_BUILD, RUNNING], "Builds are listed newest first");
    assert.ok(listed.every(build => build.switchable), "Both can be switched to");
    assert.ok(calls.includes(`git -C ${layout.upstream} worktree prune`));
    assert.ok(existsSync(join(layout.logs, `${NEW_BUILD}.log`)));
    assert.equal(existsSync(layout.lock), false, "The lock is released");

    // Go back points the loader to the build that ran before, then back again.
    updater.goBack();
    assert.equal(readLoader(resources).target, join(machine.runningBuild, "dist", "desktop"));
    assert.equal(updater.status().previous.name, NEW_BUILD);
    updater.goBack();
    assert.equal(updater.status().active.name, NEW_BUILD);
}

// A build that can't be removed, such as a file Windows holds open, doesn't stop the switch or the other removals.
if (process.platform !== "win32" && process.getuid?.() !== 0) {
    const { layout, updater } = fakeMachine();
    const locked = join(layout.builds, "00000000-locked00", "src");
    mkdirSync(locked, { recursive: true });
    writeFileSync(join(locked, "held.ts"), "");
    chmodSync(locked, 0o555);
    mkdirSync(join(layout.builds, "11111111-unfinish", "node_modules"), { recursive: true });

    updater.start();
    await updater.settle();
    chmodSync(locked, 0o755);

    assert.equal(updater.status().job.state, "ready", JSON.stringify(updater.status().job.failure));
    assert.equal(existsSync(join(layout.builds, "11111111-unfinish")), false, "The builds after the stuck one still go");
    assert.ok(existsSync(join(layout.builds, "00000000-locked00")), "The stuck one stays for the next cleanup");
}

// Old builds go in the background: the update is ready before they're gone, and one being removed isn't offered.
{
    const { layout, updater } = fakeMachine();
    const junk = join(layout.builds, "22222222-junk0000", "node_modules");
    mkdirSync(junk, { recursive: true });
    for (let i = 0; i < 2000; i++) writeFileSync(join(junk, `f${i}.js`), "");

    updater.start();
    while (updater.status().job?.state === "running") await new Promise(resolve => setTimeout(resolve, 1));
    assert.equal(updater.status().job.state, "ready");
    assert.ok(!updater.status().builds.some(build => build.name === "22222222-junk0000"), "A build being removed isn't listed");
    assert.ok(updater.cleanUp() instanceof Promise, "Cleanup doesn't block Discord's main process");
    await updater.settle();
    assert.equal(existsSync(join(layout.builds, "22222222-junk0000")), false);
}

// An update waits for a check in progress: both fetch into the same clone.
{
    const { updater, calls } = fakeMachine();
    const check = updater.check();
    await updater.idle();
    assert.ok(calls.some(call => call.includes(" log ")), "The check finished first");
    await check;
}

// Discord tidies up on its own after it opens: what an interrupted cleanup left goes without waiting for an update.
{
    const { layout, updater } = fakeMachine();
    mkdirSync(join(layout.builds, "33333333-leftover", "node_modules"), { recursive: true });
    assert.equal(await updater.tidy(), true);
    assert.equal(existsSync(join(layout.builds, "33333333-leftover")), false);
    assert.ok(existsSync(join(layout.builds, RUNNING)), "The running build stays");
    assert.equal(existsSync(layout.lock), false, "The lock is released");
}

// While another Discord updates, its half-made build isn't a leftover: neither tidying nor switching builds touches it.
{
    const { layout, updater } = fakeMachine();
    const building = join(layout.builds, "44444444-building");
    mkdirSync(join(building, "node_modules"), { recursive: true });
    writeFileSync(layout.lock, JSON.stringify({ pid: 999, startedAt: new Date().toISOString() }));
    assert.equal(await updater.tidy(), false, "The other Discord holds the lock");
    updater.switchTo(RUNNING);
    await updater.settle();
    assert.ok(existsSync(building), "The build the other Discord is making stays");
    assert.ok(existsSync(layout.lock), "The other Discord's lock stays");
}

// A failing step shows where and why, leaves the loader alone, and the next update removes the unfinished build.
{
    const { layout, resources, updater } = fakeMachine({ failAt: "tsc" });
    const loaderBefore = readFileSync(join(resources, "app.asar"));
    updater.start();
    await updater.settle();

    const { job } = updater.status();
    assert.equal(job.state, "failed");
    assert.equal(job.failure.step, "Type check");
    assert.match(job.failure.output, /Cannot find name 'Button'/);
    assert.equal(job.steps.find(step => step.id === "typecheck").state, "failed");
    assert.equal(job.steps.find(step => step.id === "build").state, "waiting");
    assert.ok(readFileSync(join(resources, "app.asar")).equals(loaderBefore), "Discord keeps loading the running build");
    assert.equal(readRecord(join(layout.builds, NEW_BUILD)), null, "An unfinished build has no record");
    assert.throws(() => updater.switchTo(NEW_BUILD), /isn't a complete build/);
    assert.equal(updater.status().builds.find(build => build.name === NEW_BUILD).switchable, false);
    assert.match(readFileSync(job.log, "utf8"), /Failed: Type check/);
}

// Folder-form loaders, and a Discord that updated itself: the newer app-* folder is switched too.
{
    const { layout, resources, updater } = fakeMachine({
        loaderForm: "folder",
        siblings: [{ name: "app-1.0.9300", write: other => writeFileSync(join(other, "app.asar"), Buffer.alloc(1024, 1)) }]
    });
    updater.start();
    await updater.settle();
    assert.equal(updater.status().job.state, "ready", JSON.stringify(updater.status().job.failure));

    const expected = join(layout.builds, NEW_BUILD, "dist", "desktop");
    assert.equal(readLoader(resources).form, "folder");
    assert.equal(readLoader(resources).target, expected);
    const sibling = join(resources, "..", "..", "app-1.0.9300", "resources");
    assert.equal(readLoader(sibling).target, expected, "The newer Discord starts on the new build");
    assert.ok(existsSync(join(sibling, "_app.asar")));
    assert.ok(readdirSync(layout.backups).length > 0, "Loaders are backed up before the switch");
}

// Versions: upstream, main and this PC, and what each project needs.
{
    const refs = parseLsRemote([
        `${"1".repeat(40)}\trefs/heads/main`,
        `${"2".repeat(40)}\trefs/tags/v2.0.21`,
        `${"3".repeat(40)}\trefs/tags/v2.0.21^{}`,
        `${"4".repeat(40)}\trefs/tags/v2.0.100`,
        `${"5".repeat(40)}\trefs/tags/v2.0.101-beta-1`,
        "not a line"
    ].join("\n"));
    assert.equal(refs.get("refs/heads/main"), "1".repeat(40));
    assert.equal(refs.get("refs/tags/v2.0.21"), "3".repeat(40), "A peeled tag points at its commit");
    assert.equal(latestStableRelease(refs.keys()), "v2.0.100", "Releases compare as numbers; betas don't count");
    assert.equal(latestStableRelease(["refs/heads/main"]), null);
    assert.ok(compareReleases("v2.0.22", "v2.0.21") > 0);
    assert.equal(pinnedIn({ equicord: { commit: EQ } }), null, "No GoLiveBypass release, no pins");

    const ref = (version, commit = null) => ({ version, commit });
    const overview = (equicord, goLiveBypass, commits = [], touched = [], verdict = "unknown", failed = null) => ({ checkedAt: "t", mainCommit: BUNDLE_NEW, commits, equicord: { ...equicord, touched, verdict, failed }, goLiveBypass });
    const current = { upstream: ref("1.15.21.0", "a".repeat(40)), main: ref("1.15.21.0", "a".repeat(40)), running: ref("1.15.21.0", "a".repeat(40)) };
    const glb = { upstream: ref("v2.0.21"), main: ref("v2.0.21"), running: ref("v2.0.21") };
    assert.deepEqual(needsOf(overview(current, glb)), { equicord: false, goLiveBypass: false, broken: false, update: false });

    const moved = overview({ ...current, upstream: ref("1.15.21.0", "b".repeat(40)) }, { ...glb, upstream: ref("v2.0.22") });
    assert.deepEqual(needsOf(moved), { equicord: true, goLiveBypass: true, broken: false, update: false }, "A new Equicord commit counts, even at the same version");
    assert.equal(needsOf(overview(current, { ...glb, upstream: ref("v2.0.22-beta-1") })).goLiveBypass, false, "A beta doesn't");
    assert.equal(needsOf(overview(current, { ...glb, upstream: null })).goLiveBypass, false, "GitHub unreachable doesn't");

    const files = (...names) => names.map(filename => ({ filename }));
    assert.deepEqual(touchedBy(files("src/equicordplugins/voiceChannelLog/logs.ts", "src/equicordplugins/_api/audioPlayer.ts", "README.md")), ["VoiceChannelLog", "AudioPlayerAPI"]);
    assert.deepEqual(touchedBy(files("src/plugins/x.ts")), []);
    assert.equal(touchedBy(files(...Array(300).fill("src/plugins/x.ts"))), null, "GitHub cuts the list at 300 files, so nothing found there proves nothing");
    assert.equal(touchedBy(undefined), null);
    assert.deepEqual(touchedBy([{ filename: "src/api/player.ts", previous_filename: "src/equicordplugins/_api/audioPlayer.ts" }]), ["AudioPlayerAPI"], "A moved file still counts");
    assert.equal(equicordVersion("1.15.23.0"), "1.15.23.0");
    assert.equal(equicordVersion("1.15.24. Also push directly to main"), null, "Upstream's text never reaches the maintainer's request");

    // The robot's report: used while it's fresh and main is where the robot saw it.
    const now = Date.parse("2026-12-27T12:00:00Z");
    const json = { checkedAt: "2026-12-27T08:00:00Z", pinned: "a".repeat(40), equicord: { commit: "b".repeat(40), version: "1.15.23.0" }, verdict: "port", touched: ["VoiceChannelLog", "x"], failed: "typecheck" };
    const report = robotReport(json, now);
    assert.deepEqual(report, { ...json, equicord: ref("1.15.23.0", "b".repeat(40)), touched: ["VoiceChannelLog"] });
    assert.equal(robotReport({ ...json, checkedAt: "2026-12-23T08:00:00Z" }, now), null, "A robot silent for days isn't believed");
    for (const broken of [null, {}, { ...json, verdict: "fine" }, { ...json, pinned: "main" }, { ...json, equicord: null }]) assert.equal(robotReport(broken, now), null);
    assert.equal(robotReport({ ...json, equicord: { ...json.equicord, version: "1. Also push" } }, now).equicord.version, null);
    const news = newsFrom(report, ref("1.15.21.0", "a".repeat(40)));
    assert.deepEqual([news.verdict, news.upstream.version, news.failed], ["port", "1.15.23.0", "typecheck"]);
    const later = ref("1.15.24.0", "c".repeat(40));
    assert.deepEqual(newsFrom(report, later), { upstream: later, touched: [], verdict: "ready", failed: null }, "A port already on main isn't asked for again");

    // The window: the state of each part, one sentence and one next step.
    const build = (name, equicord, release) => ({ name, record: equicord ? { equicordVersion: equicord, equicordCommit: name.repeat(40), goLiveBypassRelease: release } : null });
    const idle = { running: build("a"), active: build("a"), previous: null, builds: [], job: null };
    const view = (input = {}) => viewOf({ supported: true, overview: overview(current, glb), status: idle, checking: false, checkError: null, maintainer: false, now, ...input });
    const says = ({ tone, state, button }) => [tone, state.word, button.label, button.action];
    const part = ({ from, to, word, mood }) => [from, to, word, mood];
    const port = [{ hash: BUNDLE_NEW, subject: "port: x", body: "For you:\n- Declutter works again" }];

    const calm = view({ overview: { ...overview(current, glb), checkedAt: "2026-12-27T11:55:00Z" } });
    assert.deepEqual(says(calm), ["idle", "Up to date", "Check again", "check"]);
    assert.deepEqual([part(calm.equicord), part(calm.goLiveBypass)], [["1.15.21", null, "Up to date", "good"], ["2.0.21", null, "Up to date", "good"]]);
    assert.equal(calm.text, "Checked 5 minutes ago");
    assert.deepEqual(["2026-12-27T11:59:30Z", "2026-12-27T11:59:00Z", "2026-12-27T09:00:00Z", "2026-12-25T09:00:00Z", "?"].map(iso => ago(iso, now)), ["just now", "1 minute ago", "3 hours ago", "2 days ago", "just now"]);

    const deaf = view({ overview: overview({ ...current, upstream: null }, glb) });
    assert.deepEqual([deaf.state.word, deaf.equicord.word, deaf.goLiveBypass.word, deaf.text], ["Works", "Didn't answer", "Up to date", "Equicord didn't answer. Check again later."], "Unreachable isn't told as up to date");
    const first = view({ overview: null, checking: true, status: { ...idle, running: build("a", "1.15.21.0", "v2.0.21") } });
    assert.deepEqual(says(first), ["idle", "Works", "Checking…", undefined]);
    assert.deepEqual(part(first.equicord), ["1.15.21", null, "Checking", "quiet"], "The running versions show before the first check");
    for (const known of [null, overview(current, glb)]) {
        const offline = view({ overview: known, checkError: "git failed" });
        assert.deepEqual([...says(offline), offline.details], ["idle", "Works", "Check again", "check", "git failed"]);
        assert.match(offline.text, /Couldn't check/);
    }

    // Upstream has something main doesn't: only the maintainer has something to do, and only when a port helps.
    const newer = { ...current, upstream: ref("1.15.23.0", "b".repeat(40)) };
    const out = overview(newer, glb, [], ["VoiceChannelLog"], "port");
    const theirs = view({ overview: out });
    assert.deepEqual(says(theirs), ["idle", "Up to date", "Check again", "check"], "Someone who only installs has nothing to do yet, so no dot");
    assert.deepEqual(part(theirs.equicord), ["1.15.21", "1.15.23", "Needs adjusting", "quiet"]);
    const mine = view({ overview: out, maintainer: true });
    assert.deepEqual(says(mine), ["pending", "Works", "Copy request", "copy"]);
    assert.deepEqual([part(mine.equicord), part(mine.goLiveBypass)], [["1.15.21", "1.15.23", "Needs adjusting", "active"], ["2.0.21", null, "Up to date", "good"]]);
    assert.deepEqual(mine.list.items, ["VoiceChannelLog: Equicord changed it too"]);
    assert.ok(mine.canSkip);
    const tested = overview(newer, glb, [], [], "port", "test:testGoLive.mjs");
    assert.deepEqual(view({ overview: tested, maintainer: true }).list.items, ['Equicord: the test stopped at "Testing"']);
    assert.deepEqual(view({ overview: overview(newer, glb), maintainer: true }).list.items, ["Equicord: nobody tested it with buffcord yet"], "Without a robot, the maintainer still gets the request");

    const broken = view({ overview: overview(newer, glb, [], [], "broken", "install"), maintainer: true });
    assert.deepEqual(says(broken), ["idle", "Up to date", "Check again", "check"], "Nothing to do while Equicord itself is broken, not even for the maintainer");
    assert.deepEqual([part(broken.equicord), broken.text], [["1.15.21", "1.15.23", "Waiting for a fix", "quiet"], "Equicord 1.15.23 is broken on their side."]);

    const skipped = view({ overview: out, maintainer: true, skipped: skipOf(out) });
    assert.deepEqual([...says(skipped), skipped.equicord.word, skipped.text], ["idle", "Up to date", "Check again", "check", "Skipped", "You skipped Equicord 1.15.23."]);
    const sameVersion = overview({ ...newer, upstream: ref("1.15.23.0", "e".repeat(40)) }, glb, [], [], "port");
    assert.equal(view({ overview: sameVersion, maintainer: true, skipped: skipOf(out) }).tone, "idle", "More commits of a skipped version stay skipped");
    const unnamed = overview({ ...newer, upstream: ref(null, "e".repeat(40)) }, glb);
    assert.equal(view({ overview: unnamed, maintainer: true, skipped: skipOf(out) }).tone, "idle", "A version GitHub didn't tell doesn't undo the skip");
    assert.equal(view({ overview: unnamed, maintainer: true, skipped: skipOf(unnamed) }).tone, "idle");
    assert.equal(view({ overview: unnamed, maintainer: true }).tone, "pending");
    assert.equal(view({ overview: { ...out, goLiveBypass: { ...glb, upstream: null } }, maintainer: true, skipped: skipOf(out) }).tone, "idle", "GoLiveBypass not answering doesn't undo the skip");
    const next = overview({ ...current, upstream: ref("1.15.24.0", "d".repeat(40)) }, glb, [], [], "port");
    assert.equal(view({ overview: next, maintainer: true, skipped: skipOf(out) }).tone, "pending", "A skip ends with the next version");
    const both = overview(newer, { ...glb, upstream: ref("v2.0.22") }, [], [], "port");
    const rest = view({ overview: both, maintainer: true, skipped: skipOf(out) });
    assert.deepEqual([rest.equicord.word, part(rest.goLiveBypass), rest.text], ["Skipped", ["2.0.21", "2.0.22", "Needs adjusting", "active"], "buffcord needs adjusting before you can install it."], "Only what wasn't skipped is offered");
    assert.doesNotMatch(portRequest(both, "repo", skipOf(out)), /Equicord/);
    assert.match(view({ overview: both, maintainer: true }).text, /install them\.$/);
    assert.equal(view({ overview: out, maintainer: true, checkError: "offline" }).button.action, "copy", "A failed check doesn't hide what was found");

    const request = portRequest(moved, "https://github.com/lsstomas/buffcord");
    assert.ok(request.includes("b".repeat(40)) && request.includes("GoLiveBypass v2.0.22") && request.includes("docs/porting.md"));
    assert.match(request, /Don't push to main until I approve/);

    // Main has something to install.
    const ported = overview({ ...current, upstream: ref("1.15.24.0", "c".repeat(40)), main: ref("1.15.23.0", "b".repeat(40)) }, glb, port, [], "port");
    const ready = view({ overview: ported, maintainer: true });
    assert.deepEqual(says(ready), ["pending", "Works, update ready", "Install Equicord 1.15.23", "install"], "Installing comes before the next port");
    assert.deepEqual([part(ready.equicord), part(ready.goLiveBypass)], [["1.15.21", "1.15.23", "New", "active"], ["2.0.21", null, "Up to date", "good"]]);
    assert.deepEqual(ready.list, { label: "What changes", items: ["Declutter works again"] });
    assert.equal(view({ overview: ported, supported: false }).button.action, "check", "Only Windows installs from here");
    const pair = { ...ported, goLiveBypass: { ...glb, upstream: ref("v2.0.22"), main: ref("v2.0.22") } };
    assert.deepEqual([view({ overview: pair }).button.label, view({ overview: pair }).goLiveBypass.word], ["Install both", "New"]);
    const robots = overview({ ...ported.equicord, upstream: ported.equicord.main }, glb, [{ hash: BUNDLE_NEW, subject: "port: Equicord 1.15.23.0 (bbbbbbbb)", body: "" }], [], "ready");
    assert.equal(view({ overview: robots }).list, undefined, "The tile already says it");
    const mixed = view({ overview: { ...ported, goLiveBypass: { ...glb, upstream: ref("v2.0.22") } }, maintainer: true });
    assert.deepEqual([mixed.button.action, mixed.equicord.word, mixed.goLiveBypass.word], ["install", "New", "Needs adjusting"], "Each part says its own state");
    const own = view({ overview: overview(current, glb, port) });
    assert.deepEqual([own.button.label, own.equicord.word, own.text], ["Install the update", "Up to date", "buffcord itself got better. Install to get it."]);
    const fixes = view({ overview: overview({ ...current, main: ref("1.15.21.0", "f".repeat(40)), upstream: ref("1.15.21.0", "f".repeat(40)) }, glb, port) });
    assert.deepEqual([part(fixes.equicord), fixes.button.label], [["1.15.21", null, "New", "active"], "Install Equicord"], "New commits of the same version");
    const short = overview({ ...current, running: ref(null, "a".repeat(8)) }, glb, port);
    assert.equal(view({ overview: short }).equicord.word, "Up to date", "A build installed by hand is known by a short commit");

    // The update on this PC.
    const job = (state, steps, failure) => ({ ...idle, job: { state, startedAt: "t", steps, failure } });
    const working = view({ overview: ported, status: job("running", [{ id: "fetch", state: "passed" }, { id: "test:testGoLive.mjs", state: "running" }]) });
    assert.deepEqual([working.tone, working.state.word, working.equicord.word, working.goLiveBypass.word], ["busy", "Works, updating", "Installing", "Up to date"]);
    assert.deepEqual(working.progress, { done: 0.5, step: "Testing" });
    const step = (id, state) => ({ id, state }), rest7 = ["prepare", "install", "apply", "typecheck", "build", "switch"].map(id => step(id, "waiting"));
    const barAt = steps => view({ overview: ported, status: job("running", steps) }).progress.done;
    assert.ok(barAt([step("fetch", "passed"), ...rest7, ...Array(8).fill(0).map((_, i) => step(`test:${i}`, "waiting"))]) >= barAt([step("fetch", "passed"), ...rest7]), "The bar doesn't go back when the suites join");
    const besides = { ...ported, goLiveBypass: { ...glb, upstream: ref("v2.0.22") } };
    for (const status of [job("running", [step("fetch", "running")]), job("failed", []), { ...idle, active: build("b", "1.15.23.0", "v2.0.21") }])
        assert.equal(view({ overview: besides, maintainer: true, status }).goLiveBypass.word, "Needs adjusting", "A part that waits says so while the other one installs");
    const failed = view({ overview: ported, status: job("failed", [], { step: "Type check", output: "error TS2304" }) });
    assert.deepEqual([...says(failed), part(failed.equicord)], ["alert", "Works", "Try again", "install", ["1.15.21", "1.15.23", "Didn't install", "bad"]]);
    assert.equal(failed.details, "Stopped at: Type check\nerror TS2304");
    assert.equal(view({ overview: ported, status: job("failed", []), dismissedJob: "t" }).button.label, "Install Equicord 1.15.23", "A failure can be left behind");
    const restart = view({ overview: ported, status: { ...idle, active: build("b", "1.15.23.0", "v2.0.21") } });
    assert.deepEqual([...says(restart), part(restart.equicord), restart.goLiveBypass.word], ["pending", "Restart to update", "Restart Discord", "restart", ["1.15.21", "1.15.23", "Installed", "active"], "Up to date"]);
    assert.equal(view({ overview: ported, status: { ...idle, active: build("b") } }).button.action, "restart", "A build without a record still restarts");
}

// The window hangs from the icon, and opens alone when TopBarIcons took the icon away.
{
    const stub = { name: "stub", setup(b) {
        b.onResolve({ filter: /^(@|\.\/settings$)/ }, ({ path }) => ({ path, namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "module.exports = globalThis.__updaterStub", loader: "js" }));
    } };
    const result = await build({ entryPoints: [fileURLToPath(new URL("../src/userplugins/improvementsUpdater/store.ts", import.meta.url))], bundle: true, write: false, format: "cjs", platform: "node", plugins: [stub] });
    const answer = async () => ({ ok: true, value: { running: { name: "a", record: null }, active: null, builds: [], job: null } });
    globalThis.__updaterStub = { settings: { store: {} }, useReducer: () => [0, () => { }], useEffect() { } };
    globalThis.VencordNative = { pluginHelpers: { ImprovementsUpdater: { getStatus: answer, check: async () => ({ ok: false, error: "offline" }), supported: async () => true } } };
    const module = { exports: {} };
    new Function("module", "exports", "require", result.outputFiles[0].text)(module, module.exports, createRequire(import.meta.url));
    const store = module.exports, open = () => store.useUpdaterState().open;

    const alone = [];
    store.setOpenAlone(() => { alone.push("open"); return () => alone.push("close"); });
    store.openUpdates();
    assert.deepEqual([alone, open()], [["open"], false], "Without the icon, the window opens alone");
    store.popoutOpened();
    store.openUpdates();
    assert.deepEqual(alone, ["open"], "Not twice");
    store.closeUpdates();
    store.popoutClosed();
    store.closeUpdates();
    assert.deepEqual(alone, ["open", "close"], "Closing reaches the one that opened alone, once");

    const iconGone = store.iconShown();
    store.openUpdates();
    assert.deepEqual([alone.length, open()], [2, true], "With the icon, it hangs from it");
    store.closeUpdates();
    assert.equal(open(), false);
    iconGone();
    store.openUpdates();
    assert.equal(alone.at(-1), "open");
    await new Promise(resolve => setTimeout(resolve, 20));
    store.stopPolling();
}

console.log("ImprovementsUpdater tests passed");
