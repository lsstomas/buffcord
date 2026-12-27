/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What the window says: how buffcord is, the state of its two parts, one sentence and one next step. No Discord
// imports, so tests/testImprovementsUpdater.mjs covers every state.
import type { BuildInfo, Status, Step } from "./updater";
import { whatsNew } from "./updates";
import { Needs, needsOf, Overview, VersionRef } from "./versions";

/** The upstream versions the maintainer chose to skip, each until the next one. */
export interface Skipped {
    equicord?: string;
    goLiveBypass?: string;
}

type Ports = Pick<Needs, "equicord" | "goLiveBypass">;

export interface ViewInput {
    /** This Discord can build: Windows. */
    supported: boolean;
    overview: Overview | null;
    status: Status | null;
    checking: boolean;
    checkError: string | null;
    /** The user ports updates into main, so the next step for a new upstream is theirs. */
    maintainer: boolean;
    skipped?: Skipped;
    /** The failed update the user moved on from (Job.startedAt). */
    dismissedJob?: string | null;
    now: number;
}

export type Action = "check" | "copy" | "install" | "restart";
/** What the icon in the top bar shows. */
export type Tone = "idle" | "pending" | "busy" | "alert";
/** Green, lilac, grey and red: fine, it moves or needs you, nothing you can do, failed. */
export type Mood = "good" | "active" | "quiet" | "bad";

/** Equicord or GoLiveBypass: its version, the one it would move to, and its state in a word or two. */
export interface Part {
    from: string | null;
    to: string | null;
    word: string;
    mood: Mood;
}

export interface View {
    tone: Tone;
    /** The icon's tooltip. */
    hint: string;
    /** How the buffcord that runs now is. */
    state: { word: string; mood: Mood; };
    equicord: Part;
    goLiveBypass: Part;
    text: string;
    /** More about the update, behind a link. */
    list?: { label: string; items: string[]; };
    /** The one button. Without an action it waits. */
    button: { label: string; action?: Action; primary?: boolean; };
    /** While an update runs, its progress takes the button's place. */
    progress?: { done: number; step: string; };
    /** What failed, in the tools' own words. */
    details?: string;
    canSkip?: boolean;
    /** A failed update can be left behind, to see what else there is. */
    canDismiss?: boolean;
}

/** Equicord's versions end in a fourth number that is almost always 0. */
const shortVersion = (version: string) => version.replace(/^v/, "").replace(/^(\d+\.\d+\.\d+)\.0$/, "$1");
const shown = (ref: VersionRef | null | undefined) => ref?.version ? shortVersion(ref.version) : null;

const STEP_LABEL: Record<string, string> = {
    fetch: "Downloading",
    prepare: "Getting ready",
    install: "Downloading",
    apply: "Adding the plugins",
    typecheck: "Checking the code",
    build: "Building",
    switch: "Finishing"
};

const stepLabel = (id: string) => id.startsWith("test:") ? "Testing" : STEP_LABEL[id];

export function ago(iso: string, now: number) {
    const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
    const unit = (count: number, name: string) => `${count} ${name}${count === 1 ? "" : "s"} ago`;
    if (!(minutes >= 1)) return "just now";
    if (minutes < 60) return unit(minutes, "minute");
    if (minutes < 24 * 60) return unit(Math.floor(minutes / 60), "hour");
    return unit(Math.floor(minutes / (24 * 60)), "day");
}

// ── Ports ───────────────────────────────────────────────────────────────────

/** What a skip remembers of Equicord. Its commits move every day, so a skip holds for the whole version. */
const equicordKey = ({ version, commit }: VersionRef) => version ?? commit!;

/** A version GitHub didn't tell this time may be the skipped one, so the skip holds until it's known. */
const skips = (skipped: string | undefined, { version, commit }: VersionRef) =>
    !!skipped && (skipped === commit || (version ? skipped === version : skipped.includes(".")));

/** The upstreams waiting for a port. Each project is skipped on its own, so one that didn't answer changes nothing. */
function portsOf(overview: Overview, skipped: Skipped = {}): Ports {
    const needs = needsOf(overview);
    return {
        equicord: needs.equicord && !skips(skipped.equicord, overview.equicord.upstream!),
        goLiveBypass: needs.goLiveBypass && overview.goLiveBypass.upstream!.version !== skipped.goLiveBypass
    };
}

/** The skips after the maintainer skips everything that waits now. */
export function skipOf(overview: Overview, skipped: Skipped = {}): Skipped {
    const needs = needsOf(overview);
    return {
        equicord: needs.equicord ? equicordKey(overview.equicord.upstream!) : skipped.equicord,
        goLiveBypass: needs.goLiveBypass ? overview.goLiveBypass.upstream!.version! : skipped.goLiveBypass
    };
}

/** What a port of the waiting upstream has to look at first. */
function mayBreak(overview: Overview, ports: Ports): string[] {
    const { touched, failed, verdict } = overview.equicord;
    const items: string[] = [];
    if (ports.equicord) {
        const step = failed && stepLabel(failed);
        if (step) items.push(`Equicord: the test stopped at "${step}"`);
        if (touched?.length) items.push(...touched.map(plugin => `${plugin}: Equicord changed it too`));
        else if (!step) items.push(touched && verdict === "unknown" ? "Equicord: nobody tested it with buffcord yet" : "Equicord: couldn't tell what changed");
    }
    if (ports.goLiveBypass) items.push("GoLiveBypass: buffcord's version needs merging");
    return items;
}

/** 0 to 1. The suites count as one step: they join the list after the download, and the bar never goes back. */
function progressOf(steps: Step[]) {
    const share = (some: Step[]) => some.length ? some.filter(({ state }) => state === "passed" || state === "skipped").length / some.length : 0;
    const suites = steps.filter(({ id }) => id.startsWith("test:")), others = steps.filter(step => !suites.includes(step));
    return (share(others) * others.length + share(suites)) / (others.length + 1);
}

/** The request the maintainer pastes into an AI agent. */
export function portRequest(overview: Overview, repository: string, skipped?: Skipped): string {
    const ports = portsOf(overview, skipped), { equicord, goLiveBypass } = overview;
    const targets = [
        ports.equicord && `Equicord ${equicord.upstream!.version ?? ""} (${equicord.upstream!.commit})`.replace("  ", " "),
        ports.goLiveBypass && `GoLiveBypass ${goLiveBypass.upstream!.version}`
    ].filter(Boolean);
    return `In ${repository}, port ${targets.join(" and ")} by following docs/porting.md. Work on a branch, then stop and show me the result. Don't push to main until I approve it.`;
}

// ── Parts ───────────────────────────────────────────────────────────────────

interface Refs {
    equicord: VersionRef | null;
    goLiveBypass: VersionRef | null;
}

const refsOf = (build: BuildInfo | null | undefined): Refs => ({
    equicord: build?.record ? { version: build.record.equicordVersion, commit: build.record.equicordCommit } : null,
    goLiveBypass: build?.record ? { version: build.record.goLiveBypassRelease, commit: null } : null
});

/** Another version, or other commits of the same one. A build installed by hand is known by a short commit. */
function differs(from: VersionRef | null, to: VersionRef | null) {
    if (!to) return false;
    if (from?.commit && to.commit) return !to.commit.startsWith(from.commit);
    return from?.version !== to.version;
}

/** A part on its way to `target`, or null when it stays where it is. */
function moving(from: VersionRef | null, target: VersionRef | null, word: string, mood: Mood): Part | null {
    if (!differs(from, target)) return null;
    const before = shown(from), after = shown(target);
    return before === after ? { from: before, to: null, word, mood } : { from: before, to: after, word, mood };
}

const names = { equicord: "Equicord", goLiveBypass: "GoLiveBypass" };
type Name = keyof typeof names;
const NAMES = Object.keys(names) as Name[];

/** "Equicord 1.15.23", or "Equicord" when only its commits are new. */
const called = (name: Name, version: string | null) => version ? `${names[name]} ${version}` : names[name];

// ── View ────────────────────────────────────────────────────────────────────

export function viewOf({ supported, overview, status, checking, checkError, maintainer, skipped, dismissedJob, now }: ViewInput): View {
    const record = refsOf(status?.running);
    const running: Refs = {
        equicord: overview?.equicord.running ?? record.equicord,
        goLiveBypass: overview?.goLiveBypass.running ?? record.goLiveBypass
    };
    const main: Refs = { equicord: overview?.equicord.main ?? null, goLiveBypass: overview?.goLiveBypass.main ?? null };
    const checkAgain = { label: checking ? "Checking…" : "Check again", action: checking ? undefined : "check" as const };

    const needs = overview && needsOf(overview), ports = overview && portsOf(overview, skipped);

    /** A part as it stands: something to install, something that waits upstream, or nothing new. */
    const standing = (name: Name): Part => {
        const from = shown(running[name]);
        if (!overview || !needs || !ports) return { from, to: null, word: checking ? "Checking" : "Not checked", mood: "quiet" };
        const update = moving(running[name], main[name], "New", "active");
        if (update) return update;
        const { upstream } = overview[name];
        if (!upstream) return { from, to: null, word: "Didn't answer", mood: "quiet" };
        const to = shown(upstream) === from ? null : shown(upstream);
        if (name === "equicord" && needs.broken) return { from, to, word: "Waiting for a fix", mood: "quiet" };
        if (!needs[name]) return { from, to: null, word: "Up to date", mood: "good" };
        if (maintainer && !ports[name]) return { from, to, word: "Skipped", mood: "quiet" };
        return { from, to, word: "Needs adjusting", mood: maintainer ? "active" : "quiet" };
    };
    /** Both parts while the build moves to `target`: the ones that change say so, the others stand as they are. */
    const partsTo = (target: Refs, word: string, mood: Mood) => ({
        equicord: moving(running.equicord, target.equicord, word, mood) ?? standing("equicord"),
        goLiveBypass: moving(running.goLiveBypass, target.goLiveBypass, word, mood) ?? standing("goLiveBypass")
    });

    const job = status?.job;
    if (job?.state === "running") {
        const step = job.steps.find(candidate => candidate.state === "running");
        const label = step ? stepLabel(step.id) ?? step.label : "Getting ready";
        return {
            tone: "busy", hint: "installing", state: { word: "Works, updating", mood: "active" }, ...partsTo(main, "Installing", "active"),
            text: "Keep using Discord. This takes a few minutes.",
            button: { label },
            progress: { done: progressOf(job.steps), step: label }
        };
    }

    if (status?.active && status.active.name !== status.running.name) {
        return {
            tone: "pending", hint: "restart to update", state: { word: "Restart to update", mood: "active" }, ...partsTo(refsOf(status.active), "Installed", "active"),
            text: "Restart to use it. You leave any call.",
            button: { label: "Restart Discord", action: "restart", primary: true }
        };
    }

    if (job?.state === "failed" && job.startedAt !== dismissedJob) {
        return {
            tone: "alert", hint: "the update didn't install", state: { word: "Works", mood: "good" }, ...partsTo(main, "Didn't install", "bad"),
            text: "The update didn't install. Your buffcord still works as before.",
            button: { label: "Try again", action: "install", primary: true },
            details: `Stopped at: ${job.failure?.step ?? "an unknown step"}\n${job.failure?.output ?? ""}`.trim(),
            canDismiss: true
        };
    }

    const idle = { tone: "idle" as const, hint: "nothing to do", button: checkAgain };
    const works = { word: "Works", mood: "good" as const };
    const offline = checkError ? { text: "Couldn't check for updates. GitHub didn't answer, or this PC is offline.", details: checkError } : null;

    const parts = { equicord: standing("equicord"), goLiveBypass: standing("goLiveBypass") };
    if (!overview || !needs || !ports) return { ...idle, state: works, ...parts, ...offline ?? { text: "This takes a few seconds." } };

    if (needs.update) {
        const changed = NAMES.filter(name => differs(running[name], main[name]));
        const label = changed.length === 2 ? "Install both" : changed.length ? `Install ${called(changed[0], parts[changed[0]].to)}` : "Install the update";
        const items = whatsNew(overview.commits);
        return {
            tone: "pending", hint: "update ready", state: { word: "Works, update ready", mood: "active" }, ...parts,
            text: !supported ? "Installing from here works on Windows only."
                : changed.length === 2 ? "Your buffcord works. Install to add both."
                    : changed.length ? "Your buffcord works. Install to add it." : "buffcord itself got better. Install to get it.",
            list: items.length ? { label: "What changes", items } : undefined,
            button: supported ? { label, action: "install", primary: true } : checkAgain
        };
    }

    const waiting = NAMES.filter(name => needs[name]).map(name => called(name, parts[name].to));
    if (maintainer && (ports.equicord || ports.goLiveBypass)) {
        return {
            tone: "pending", hint: "needs adjusting", state: works, ...parts,
            text: `buffcord needs adjusting before you can install ${ports.equicord && ports.goLiveBypass ? "them" : "it"}.`,
            list: { label: "What it may break", items: mayBreak(overview, ports) },
            button: { label: "Copy request", action: "copy", primary: true },
            canSkip: true
        };
    }

    const latest = { word: "Up to date", mood: "good" as const };
    if (needs.broken) return { ...idle, state: latest, ...parts, text: `${called("equicord", parts.equicord.to)} is broken on their side.` };
    if (waiting.length) {
        return maintainer
            ? { ...idle, state: latest, ...parts, text: `You skipped ${waiting.join(" and ")}.` }
            : { ...idle, state: latest, ...parts, text: "buffcord needs adjusting first. The icon gets a dot when you can install it." };
    }

    // An older check that found something still holds; "up to date" needs one that answered.
    if (offline) return { ...idle, state: works, ...parts, ...offline };
    const silent = NAMES.filter(name => !overview[name].upstream).map(name => names[name]);
    return silent.length
        ? { ...idle, state: works, ...parts, text: `${silent.join(" and ")} didn't answer. Check again later.` }
        : { ...idle, state: latest, ...parts, text: `Checked ${ago(overview.checkedAt, now)}` };
}
