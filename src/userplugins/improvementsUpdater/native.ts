/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ChildProcess, spawn } from "child_process";
import { app, IpcMainInvokeEvent, shell } from "electron";
import { basename, dirname, join, resolve } from "path";

import { Exec, Status, Updater } from "./engine/updater";
import { equicordVersion, latestStableRelease, newsFrom, Overview, parseLsRemote, robotReport, touchedBy, VersionRef } from "./engine/versions";

const BUNDLE_URL = "https://github.com/lsstomas/buffcord.git";
/** What the robot found on the newest Equicord (.github/workflows/equicord.yml). */
const ROBOT_STATUS_URL = "https://raw.githubusercontent.com/lsstomas/buffcord/upstream-status/status.json";
const EQUICORD_URL = "https://github.com/Equicord/Equicord.git";
const EQUICORD_REPO = "Equicord/Equicord";
const GO_LIVE_BYPASS_URL = "https://github.com/bezumiya/GoLiveBypass.git";
const GO_LIVE_BYPASS_REPO = "bezumiya/GoLiveBypass";
const GITHUB_HEADERS = { "User-Agent": "buffcord-updater", "Accept": "application/vnd.github+json" };

const children = new Set<ChildProcess>();

function killTree(pid: number | undefined) {
    if (!pid) return;
    if (process.platform === "win32") spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    else try { process.kill(pid); } catch { }
}

function childEnv() {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.NODE_OPTIONS;
    return env;
}

const exec: Exec = (command, args, options = {}) => new Promise(done => {
    let stdout = "", stderr = "";
    const child = spawn(command, args, { cwd: options.cwd, env: childEnv(), windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    children.add(child);

    const abort = () => killTree(child.pid);
    options.signal?.addEventListener("abort", abort, { once: true });

    child.stdout!.on("data", (chunk: Buffer) => { stdout += chunk; options.onOutput?.(chunk.toString()); });
    child.stderr!.on("data", (chunk: Buffer) => { stderr += chunk; options.onOutput?.(chunk.toString()); });
    child.on("error", error => { stderr += `${error.message}\n`; });
    child.on("close", code => {
        children.delete(child);
        options.signal?.removeEventListener("abort", abort);
        done({ code: code ?? 1, stdout, stderr });
    });
});

// Plugin natives are bundled into the build's dist\desktop\patcher.js, so the build is two folders up.
const runningBuild = resolve(__dirname, "..", "..");
const root = basename(dirname(runningBuild)) === "builds"
    ? dirname(dirname(runningBuild))
    : join(process.env.LOCALAPPDATA ?? app.getPath("userData"), "EquicordImprovements");

let updater: Updater | null = null;
const getUpdater = () => updater ??= new Updater({ root, runningBuild, runningResources: process.resourcesPath, bundleUrl: BUNDLE_URL, exec });

app.on("before-quit", () => {
    updater?.cancel();
    for (const child of children) killTree(child.pid);
});

const isSupported = () => process.platform === "win32";

type Result<T> = { ok: true; value: T; } | { ok: false; error: string; };

async function attempt<T>(work: () => T | Promise<T>): Promise<Result<T>> {
    try {
        return { ok: true, value: await work() };
    } catch (error: any) {
        return { ok: false, error: error?.message ?? String(error) };
    }
}

// ── Status and check ────────────────────────────────────────────────────────

export function getStatus(_: IpcMainInvokeEvent): Promise<Result<Status>> {
    return attempt(() => getUpdater().status());
}

async function fetchJson(url: string, headers: Record<string, string> = {}) {
    const response = await fetch(url, { headers });
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    return response.json();
}

async function lsRemote(url: string, ...refs: string[]) {
    const result = await exec("git", ["ls-remote", url, ...refs]);
    if (result.code !== 0) throw new Error(`git ls-remote ${url} failed: ${result.stderr.trim().split("\n").pop()}`);
    return parseLsRemote(result.stdout);
}

type EquicordNews = Omit<Overview["equicord"], "main" | "running">;

/** Equicord as the robot last tested it. Without a robot, its newest commit, which nobody tested. */
async function equicordUpstream(main: VersionRef | null): Promise<EquicordNews> {
    // Only a missing file means there's no robot. When GitHub just doesn't answer, neither does Equicord.
    const response = await fetch(ROBOT_STATUS_URL);
    if (!response.ok && response.status !== 404) throw new Error(`${ROBOT_STATUS_URL} answered ${response.status}`);
    const report = response.ok ? robotReport(await response.json(), Date.now()) : null;
    if (report) return newsFrom(report, main);

    const pinned = main?.commit ?? null;
    const commit = (await lsRemote(EQUICORD_URL, "refs/heads/main")).get("refs/heads/main");
    if (!commit) throw new Error("Equicord has no main branch");
    const [pkg, compare] = await Promise.all([
        fetchJson(`https://raw.githubusercontent.com/${EQUICORD_REPO}/${commit}/package.json`).catch(() => null),
        pinned && pinned !== commit ? fetchJson(`https://api.github.com/repos/${EQUICORD_REPO}/compare/${pinned}...${commit}`, GITHUB_HEADERS).catch(() => null) : null
    ]);
    return { upstream: { version: equicordVersion(pkg?.version), commit }, touched: pinned === commit ? [] : touchedBy(compare?.files), verdict: "unknown", failed: null };
}

/** GoLiveBypass's newest stable release: GitHub's "latest", else the highest release tag. */
async function goLiveBypassLatest(): Promise<string | null> {
    try {
        const latest = await fetchJson(`https://api.github.com/repos/${GO_LIVE_BYPASS_REPO}/releases/latest`, GITHUB_HEADERS);
        const fromApi = latestStableRelease([String(latest?.tag_name ?? "")]);
        if (fromApi) return fromApi;
    } catch { }
    return latestStableRelease((await lsRemote(GO_LIVE_BYPASS_URL, "--tags", "refs/tags/v*")).keys());
}

export function check(_: IpcMainInvokeEvent): Promise<Result<Overview>> {
    return attempt(async () => {
        const local = await getUpdater().check();
        const [equicord, goLiveBypass] = await Promise.all([
            equicordUpstream(local.mainPins?.equicord ?? null).catch((): EquicordNews => ({ upstream: null, touched: null, verdict: "unknown", failed: null })),
            goLiveBypassLatest().catch(() => null)
        ]);
        return {
            checkedAt: local.checkedAt,
            mainCommit: local.mainCommit,
            commits: local.commits,
            equicord: { ...equicord, main: local.mainPins?.equicord ?? null, running: local.runningPins?.equicord ?? null },
            goLiveBypass: { upstream: goLiveBypass ? { version: goLiveBypass, commit: null } : null, main: local.mainPins?.goLiveBypass ?? null, running: local.runningPins?.goLiveBypass ?? null }
        };
    });
}

// ── Update, switch ──────────────────────────────────────────────────────────

export function startUpdate(_: IpcMainInvokeEvent) {
    return attempt(async () => {
        if (!isSupported()) throw new Error("Updates run on Windows only");
        // A cleanup of this Discord holds the same lock for a moment, and a check fetches into the same clone: the update
        // waits for them instead of refusing or failing.
        await getUpdater().idle();
        if (!getUpdater().start()) throw new Error("An update is already running, in this or another Discord window");
        return true;
    });
}

/** Removes what an interrupted cleanup left, in the background. False when another Discord is updating. */
export function tidy(_: IpcMainInvokeEvent) {
    return attempt(async () => isSupported() && getUpdater().tidy());
}

export function switchTo(_: IpcMainInvokeEvent, name: string) {
    return attempt(() => {
        if (!isSupported()) throw new Error("Switching builds works on Windows only");
        if (getUpdater().status().job?.state === "running") throw new Error("An update is running");
        if (!/^[0-9a-f]{8}-[0-9a-f]{8}$/.test(name)) throw new Error(`${name} isn't a build name`);
        getUpdater().switchTo(name);
        return getUpdater().status();
    });
}

export function openLog(_: IpcMainInvokeEvent) {
    const log = updater?.status().job?.log;
    if (log) shell.showItemInFolder(log);
}

export const supported = (_: IpcMainInvokeEvent) => isSupported();
