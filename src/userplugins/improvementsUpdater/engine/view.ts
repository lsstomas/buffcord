/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What the window says: one sentence and one next step, whatever state things are in. No Discord imports, so
// tests/testImprovementsUpdater.mjs covers every state.
import type { Status } from "./updater";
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
}

export type Action = "check" | "copy" | "install" | "restart";
export type Tone = "idle" | "pending" | "busy" | "alert";

export interface View {
    tone: Tone;
    title: string;
    text: string;
    /** What the list under the text is about, and its lines. */
    list?: { label: string; items: string[]; };
    /** The one button. Without an action it shows progress or waits. */
    button: { label: string; action?: Action; primary?: boolean; };
    /** 0 to 1 while the button is a progress bar. */
    progress?: number;
    /** What failed, in the tools' own words. */
    details?: string;
    canSkip?: boolean;
    /** A failed update can be left behind, to see what else there is. */
    canDismiss?: boolean;
}

/** Equicord's versions end in a fourth number that is almost always 0. */
const shortVersion = (version: string) => version.replace(/^v/, "").replace(/^(\d+\.\d+\.\d+)\.0$/, "$1");

const STEP_LABEL: Record<string, string> = {
    fetch: "Downloading",
    prepare: "Getting ready",
    install: "Downloading",
    apply: "Adding the plugins",
    typecheck: "Checking the code",
    build: "Building",
    switch: "Finishing"
};

/** Names what `to` brings over `from`, such as "Equicord 1.15.23". Null when it's the same version with other commits. */
const newer = (name: string, from: VersionRef | null, to: VersionRef | null) =>
    to?.version && to.version !== from?.version ? `${name} ${shortVersion(to.version)}` : null;

/** The upstreams waiting for a port. Each project is skipped on its own, so one that didn't answer changes nothing. */
function portsOf(overview: Overview, skipped: Skipped = {}): Ports {
    const needs = needsOf(overview);
    return {
        equicord: needs.equicord && overview.equicord.upstream!.commit !== skipped.equicord,
        goLiveBypass: needs.goLiveBypass && overview.goLiveBypass.upstream!.version !== skipped.goLiveBypass
    };
}

/** The skips after the maintainer skips everything that waits now. */
export function skipOf(overview: Overview, skipped: Skipped = {}): Skipped {
    const needs = needsOf(overview);
    return {
        equicord: needs.equicord ? overview.equicord.upstream!.commit! : skipped.equicord,
        goLiveBypass: needs.goLiveBypass ? overview.goLiveBypass.upstream!.version! : skipped.goLiveBypass
    };
}

function upstreamTitle(overview: Overview, needs: Ports) {
    if (needs.equicord && needs.goLiveBypass) return "Equicord and GoLiveBypass have updates";
    if (needs.goLiveBypass) return `${newer("GoLiveBypass", overview.goLiveBypass.main, overview.goLiveBypass.upstream)} is out`;
    const name = newer("Equicord", overview.equicord.main, overview.equicord.upstream);
    return name ? `${name} is out` : "Equicord has new fixes";
}

/** What a port of the waiting upstream has to look at first. */
function mayBreak(overview: Overview, needs: Ports): string[] {
    const { touched } = overview.equicord;
    const items: string[] = [];
    if (needs.equicord) {
        if (!touched) items.push("Couldn't tell which plugins changed");
        else if (touched.length) items.push(...touched.map(plugin => `${plugin}: Equicord changed it too`));
        else items.push("Equicord didn't change any plugin that buffcord replaces");
    }
    if (needs.goLiveBypass) items.push("GoLiveBypass: buffcord's version needs merging");
    return items;
}

/** The request the maintainer pastes into an AI agent. */
export function portRequest(overview: Overview, repository: string, skipped?: Skipped): string {
    const needs = portsOf(overview, skipped), { equicord, goLiveBypass } = overview;
    const targets = [
        needs.equicord && `Equicord ${equicord.upstream!.version ?? ""} (${equicord.upstream!.commit})`.replace("  ", " "),
        needs.goLiveBypass && `GoLiveBypass ${goLiveBypass.upstream!.version}`
    ].filter(Boolean);
    return `In ${repository}, port ${targets.join(" and ")} by following docs/porting.md. Work on a branch, then stop and show me the result. Don't push to main until I approve it.`;
}

export function viewOf({ supported, overview, status, checking, checkError, maintainer, skipped, dismissedJob }: ViewInput): View {
    const job = status?.job;
    const checkAgain = { label: checking ? "Checking…" : "Check again", action: checking ? undefined : "check" as const };

    if (job?.state === "running") {
        const step = job.steps.find(candidate => candidate.state === "running");
        const done = job.steps.filter(candidate => candidate.state === "passed" || candidate.state === "skipped").length;
        return {
            tone: "busy",
            title: "Installing the update",
            text: "Keep using Discord. This takes a few minutes.",
            button: { label: !step ? "Getting ready" : step.id.startsWith("test:") ? "Testing" : STEP_LABEL[step.id] ?? step.label },
            progress: done / job.steps.length
        };
    }
    if (status?.active && status.active.name !== status.running.name) {
        return { tone: "pending", title: "Restart to finish", text: "Restarting closes Discord and leaves any call.", button: { label: "Restart Discord", action: "restart", primary: true } };
    }
    if (job?.state === "failed" && job.startedAt !== dismissedJob) {
        return {
            tone: "alert",
            title: "The update didn't install",
            text: `It stopped at "${job.failure?.step ?? "an unknown step"}". Your Discord hasn't changed.`,
            button: { label: "Try again", action: "install", primary: true },
            details: job.failure?.output,
            canDismiss: true
        };
    }
    const failedCheck: View | null = checkError ? { tone: "idle", title: "Couldn't check for updates", text: "GitHub didn't answer, or this PC is offline.", button: checkAgain, details: checkError } : null;
    if (!overview) return failedCheck ?? { tone: "idle", title: checking ? "Checking for updates" : "Not checked yet", text: "This takes a few seconds.", button: checkAgain };

    const needs = needsOf(overview);
    if (needs.update) {
        const { equicord, goLiveBypass } = overview;
        const name = newer("Equicord", equicord.running, equicord.main) ?? newer("GoLiveBypass", goLiveBypass.running, goLiveBypass.main);
        return {
            tone: "pending",
            title: `${name ?? "An update"} is ready to install`,
            text: supported ? "Discord stays usable while it installs." : "Installing from here works on Windows only.",
            list: { label: "What changes for you", items: whatsNew(overview.commits) },
            button: supported ? { label: "Install", action: "install", primary: true } : checkAgain
        };
    }

    if (needs.equicord || needs.goLiveBypass) {
        const title = upstreamTitle(overview, needs);
        if (!maintainer) return { tone: "idle", title, text: "buffcord isn't adjusted to it yet. The icon gets a dot when you can install it.", button: checkAgain };
        const ports = portsOf(overview, skipped);
        if (ports.equicord || ports.goLiveBypass) {
            return {
                tone: "pending",
                title: upstreamTitle(overview, ports),
                text: "buffcord needs adjusting first. Paste the request into your AI agent.",
                list: { label: "What it may break", items: mayBreak(overview, ports) },
                button: { label: "Copy request", action: "copy", primary: true },
                canSkip: true
            };
        }
        return { tone: "idle", title: "You're up to date", text: `You skipped this one: ${title}.`, button: checkAgain };
    }

    // An older check that found something still holds; "up to date" needs one that answered.
    if (failedCheck) return failedCheck;
    const unreachable = [!overview.equicord.upstream && "Equicord", !overview.goLiveBypass.upstream && "GoLiveBypass"].filter(Boolean);
    return {
        tone: "idle",
        title: "You're up to date",
        text: unreachable.length ? `buffcord has nothing new. ${unreachable.join(" and ")} didn't answer.` : "buffcord, Equicord and GoLiveBypass have nothing new.",
        button: checkAgain
    };
}
