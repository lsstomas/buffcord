/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Where each project stands in three places: upstream, this repository's main (its upstream.json) and the
// build Discord runs. A port brings upstream into main (docs/porting.md); an update builds main on this PC.
import type { Commit } from "./updates";

export interface VersionRef {
    /** Equicord's package.json version, or GoLiveBypass's release tag. Null when unknown. */
    version: string | null;
    /** The Equicord commit. Null for GoLiveBypass, whose releases are tags. */
    commit: string | null;
}

export interface Project {
    upstream: VersionRef | null;
    main: VersionRef | null;
    running: VersionRef | null;
}

/**
 * What the robot (tools/robot.mjs) found when it tested this Equicord with the bundle: it's on main, it needs a port,
 * or Equicord itself doesn't build. "unknown" when no robot tested it, so a port has to find out.
 */
export type Verdict = "ready" | "port" | "broken" | "unknown";

export interface Overview {
    checkedAt: string;
    equicord: Project & {
        /** The bundle's plugins that replace files changed upstream since the pinned commit. Null when GitHub didn't say. */
        touched: string[] | null;
        verdict: Verdict;
        /** The check that failed in the robot's test, by its id. */
        failed: string | null;
    };
    goLiveBypass: Project;
    mainCommit: string;
    /** Commits on main that the running build doesn't have. */
    commits: Commit[];
}

/** The versions a bundle commit pins in its upstream.json. */
export interface Pinned {
    equicord: VersionRef;
    goLiveBypass: VersionRef;
}

const RELEASE = /^v(\d+)\.(\d+)\.(\d+)$/;

export const isStableRelease = (tag: string | null | undefined): tag is string => !!tag && RELEASE.test(tag);

/** Compares two stable release tags: negative, zero or positive. */
export function compareReleases(a: string, b: string) {
    const left = RELEASE.exec(a), right = RELEASE.exec(b);
    if (!left || !right) throw new Error(`Not a stable release tag: ${left ? b : a}`);
    for (let i = 1; i <= 3; i++) {
        const difference = Number(left[i]) - Number(right[i]);
        if (difference) return difference;
    }
    return 0;
}

/**
 * Equicord's version from its package.json, or null for anything but numbers: it goes into the request the
 * maintainer gives an AI agent, where other text from upstream would read as the maintainer's own words.
 */
export const equicordVersion = (value: unknown) => typeof value === "string" && /^\d{1,6}(\.\d{1,6}){2,3}$/.test(value) ? value : null;

/** `git ls-remote` output as ref → commit. Peeled tags (`^{}`) win over the tag object. */
export function parseLsRemote(output: string): Map<string, string> {
    const refs = new Map<string, string>();
    for (const line of output.split(/\r?\n/)) {
        const [commit, ref] = line.trim().split(/\s+/);
        if (!/^[0-9a-f]{40}$/.test(commit ?? "") || !ref) continue;
        if (ref.endsWith("^{}")) refs.set(ref.slice(0, -3), commit);
        else if (!refs.has(ref)) refs.set(ref, commit);
    }
    return refs;
}

/** The newest stable release among `refs/tags/...` refs: betas and other tags don't count. */
export function latestStableRelease(refs: Iterable<string>): string | null {
    let latest: string | null = null;
    for (const ref of refs) {
        const tag = ref.replace(/^refs\/tags\//, "");
        if (isStableRelease(tag) && (!latest || compareReleases(tag, latest) > 0)) latest = tag;
    }
    return latest;
}

/** The versions in an upstream.json, or null when it isn't one. */
export function pinnedIn(upstreamJson: unknown): Pinned | null {
    const pins = upstreamJson as any;
    const commit = pins?.equicord?.commit, version = pins?.equicord?.version, release = pins?.goLiveBypass?.release;
    if (typeof commit !== "string" || typeof release !== "string") return null;
    return {
        equicord: { version: typeof version === "string" ? version : null, commit },
        goLiveBypass: { version: release, commit: null }
    };
}

/** The Equicord paths install.mjs replaces, by plugin: an upstream fix there is lost until it's ported. */
const REPLACED: Array<[plugin: string, path: string]> = [
    ["VoiceChannelLog", "src/equicordplugins/voiceChannelLog/"],
    ["ToastNotifications", "src/equicordplugins/toastNotifications/"],
    ["AudioPlayerAPI", "src/equicordplugins/_api/audioPlayer.ts"]
];

/** GitHub's compare lists at most this many files, so a full list may be missing some. */
const COMPARE_MAX_FILES = 300;

export function touchedBy(files: unknown): string[] | null {
    if (!Array.isArray(files)) return null;
    // A moved file has its old path, the one install.mjs replaces, in previous_filename.
    const names = files.flatMap(file => [String(file?.filename ?? ""), String(file?.previous_filename ?? "")]);
    const touched = REPLACED.filter(([, path]) => names.some(name => name.startsWith(path))).map(([plugin]) => plugin);
    return touched.length < REPLACED.length && files.length >= COMPARE_MAX_FILES ? null : touched;
}

/** The robot's last test, from status.json on the upstream-status branch. */
export interface RobotReport {
    checkedAt: string;
    /** The Equicord commit main pinned when the robot ran. */
    pinned: string;
    equicord: VersionRef;
    verdict: Verdict;
    touched: string[];
    failed: string | null;
}

/** The robot runs every day. After this long without a word it's off, and the plugin looks at Equicord by itself. */
const ROBOT_SILENT_MS = 3 * 24 * 60 * 60 * 1000;

const COMMIT = /^[0-9a-f]{40}$/;

export function robotReport(json: unknown, now: number): RobotReport | null {
    const report = json as any, equicord = report?.equicord;
    const checked = Date.parse(report?.checkedAt);
    if (!(now - checked < ROBOT_SILENT_MS)) return null;
    if (!COMMIT.test(report.pinned) || !COMMIT.test(equicord?.commit) || !["ready", "port", "broken"].includes(report.verdict)) return null;
    return {
        checkedAt: report.checkedAt,
        pinned: report.pinned,
        equicord: { version: equicordVersion(equicord.version), commit: equicord.commit },
        verdict: report.verdict,
        touched: REPLACED.map(([plugin]) => plugin).filter(plugin => Array.isArray(report.touched) && report.touched.includes(plugin)),
        failed: typeof report.failed === "string" ? report.failed : null
    };
}

type EquicordNews = Pick<Overview["equicord"], "upstream" | "touched" | "verdict" | "failed">;

/** What the robot's report says about Equicord. Once main moved past what the robot tested against, the report is old news. */
export function newsFrom(report: RobotReport, main: VersionRef | null): EquicordNews {
    if (report.pinned !== main?.commit) return { upstream: main, touched: [], verdict: "ready", failed: null };
    return { upstream: report.equicord, touched: report.touched, verdict: report.verdict, failed: report.failed };
}

export interface Needs {
    /** Upstream has an Equicord that main doesn't, and bringing it takes a port. */
    equicord: boolean;
    /** Upstream has a GoLiveBypass release that main doesn't. */
    goLiveBypass: boolean;
    /** Upstream has an Equicord that doesn't build even without the bundle: only Equicord can fix it. */
    broken: boolean;
    /** Main has something the running build doesn't: an update builds it. */
    update: boolean;
}

export function needsOf({ equicord, goLiveBypass, commits }: Overview): Needs {
    const latest = goLiveBypass.upstream?.version, pinned = goLiveBypass.main?.version;
    const ahead = !!equicord.upstream?.commit && !!equicord.main?.commit && equicord.upstream.commit !== equicord.main.commit;
    return {
        equicord: ahead && (equicord.verdict === "port" || equicord.verdict === "unknown"),
        broken: ahead && equicord.verdict === "broken",
        goLiveBypass: isStableRelease(latest) && isStableRelease(pinned) && compareReleases(latest, pinned) > 0,
        update: commits.length > 0
    };
}
