/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./updater.css";

import { Button } from "@components/Button";
import type { RenderModalProps } from "@vencord/discord-types";
import { Modal, openModal, useEffect, useState } from "@webpack/common";
import type { ReactNode } from "react";

import type { BuildEntry } from "./engine/updater";
import type { Project, VersionRef } from "./engine/versions";
import { isVpsJobRunning } from "./engine/vps";
import { settings } from "./settings";
import { check, dismissVpsJob, implement, modalClosed, modalOpened, needsOfState, openLog, pendingRestart, restartInto, switchBuild, toneOf, update, UpdaterState, useUpdaterState } from "./store";

type Tab = "updates" | "builds";

const short = (commit?: string | null) => commit ? commit.slice(0, 8) : null;
const versionOf = (ref: VersionRef | null) => ref?.version ?? short(ref?.commit) ?? "Unknown";

function ago(iso?: string) {
    if (!iso) return "";
    const minutes = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    return hours < 24 ? `${hours} h ago` : new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// ── Updates: upstream → your bundle → this Discord ──────────────────────────

type Tone = "plain" | "warn" | "brand" | "good";

function Version({ value, sub, tone, faded }: { value: string; sub: string | null; tone: Tone; faded?: boolean; }) {
    return (
        <div className={`vc-iu-cell vc-iu-cell-${tone}${faded ? " vc-iu-cell-faded" : ""}`}>
            <span className="vc-iu-cell-version">{value}</span>
            <span className="vc-iu-cell-sub">{sub ?? " "}</span>
        </div>
    );
}

/** Amber where the left side is newer, green where both sides match, grey where there's nothing to compare. */
const Arrow = ({ gap, label, none }: { gap: boolean; label: string; none?: boolean; }) => (
    <div className={`vc-iu-arrow vc-iu-arrow-${none ? "none" : gap ? "gap" : "same"}`} role="img" aria-label={label}>
        <svg width="34" height="16" viewBox="0 0 36 16" fill="none"><path d="M2 8h30M26 2l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </div>
);

interface Row {
    name: string;
    upstream: { value: string; sub: string | null; } | null;
    bundle: { value: string; sub: string | null; };
    running: { value: string; sub: string | null; };
    toBundle: boolean;
    toRunning: boolean;
}

function rowsOf(state: UpdaterState): Row[] | null {
    const { overview, status } = state;
    const needs = needsOfState(state);
    if (!overview || !needs) return null;
    const restart = !!pendingRestart(status);
    const { equicord, goLiveBypass } = overview;
    const ahead = equicord.upstreamAhead ? `+${equicord.upstreamAhead} commit${equicord.upstreamAhead === 1 ? "" : "s"}` : null;
    const ref = (project: Project, at: "upstream" | "main" | "running", sub: string | null) => ({ value: versionOf(project[at]), sub });
    const runningBundle = status?.running.record?.bundleCommit ?? null;
    return [
        {
            name: "Equicord",
            upstream: equicord.upstream ? ref(equicord, "upstream", [short(equicord.upstream.commit), needs.equicord.implement ? ahead : null].filter(Boolean).join(" · ")) : { value: "Unreachable", sub: "GitHub didn't answer" },
            bundle: ref(equicord, "main", short(equicord.main?.commit)),
            running: ref(equicord, "running", short(equicord.running?.commit)),
            toBundle: needs.equicord.implement,
            toRunning: needs.equicord.behind || restart
        },
        {
            name: "GoLiveBypass",
            upstream: goLiveBypass.upstream ? ref(goLiveBypass, "upstream", "latest stable") : { value: "Unreachable", sub: "GitHub didn't answer" },
            bundle: ref(goLiveBypass, "main", "pinned"),
            running: ref(goLiveBypass, "running", "running now"),
            toBundle: needs.goLiveBypass.implement,
            toRunning: needs.goLiveBypass.behind || restart
        },
        {
            name: "Equicord Improvements",
            upstream: null,
            bundle: { value: "main", sub: short(overview.mainCommit) },
            running: { value: "build", sub: short(runningBundle) ?? "installed by hand" },
            toBundle: false,
            toRunning: needs.update || restart
        }
    ];
}

function Pipeline({ rows }: { rows: Row[]; }) {
    return (
        <div className="vc-iu-pipeline">
            <span />
            <div className="vc-iu-col"><span>Upstream</span><span className="vc-iu-muted">Newest from the authors</span></div>
            <span />
            <div className="vc-iu-col"><span>Your bundle</span><span className="vc-iu-muted">main on GitHub</span></div>
            <span />
            <div className="vc-iu-col"><span>This Discord</span><span className="vc-iu-muted">The build it runs</span></div>
            {rows.map(row => [
                <div key={`${row.name}-name`} className="vc-iu-row-name">{row.name}</div>,
                row.upstream
                    ? <Version key={`${row.name}-up`} {...row.upstream} tone={row.toBundle ? "warn" : "plain"} />
                    : <Version key={`${row.name}-up`} value="Ours" sub="no upstream" tone="plain" faded />,
                <Arrow key={`${row.name}-a1`} gap={row.toBundle} none={!row.upstream} label={row.upstream ? row.toBundle ? "Upstream is newer than your bundle" : "Your bundle has the newest upstream" : "Your own project"} />,
                <Version key={`${row.name}-main`} {...row.bundle} tone={row.toRunning ? "brand" : "plain"} />,
                <Arrow key={`${row.name}-a2`} gap={row.toRunning} label={row.toRunning ? "Your bundle is newer than this Discord" : "This Discord runs your bundle"} />,
                <Version key={`${row.name}-run`} {...row.running} tone={row.toBundle || row.toRunning ? "plain" : "good"} />
            ])}
        </div>
    );
}

type StepState = "waiting" | "running" | "passed" | "failed" | "skipped";

function Steps({ steps }: { steps: Array<{ label: string; state: StepState; }>; }) {
    return (
        <ol className="vc-iu-steps" role="status" aria-live="polite">
            {steps.map((step, index) => <li key={`${index}-${step.label}`} className={`vc-iu-step vc-iu-step-${step.state}`}><span className="vc-iu-step-dot" />{step.label}</li>)}
        </ol>
    );
}

interface StageProps {
    title: string;
    tone: "idle" | "action" | "busy" | "warn" | "good";
    children?: ReactNode;
    action?: { text: string; onClick?: () => void; disabled?: boolean; };
}

function Stage({ title, tone, children, action }: StageProps) {
    return (
        <div className={`vc-iu-stage vc-iu-stage-${tone}`}>
            <div className="vc-iu-stage-title">{title}</div>
            <div className="vc-iu-stage-body">{children}</div>
            {action && <Button size="small" variant={tone === "action" ? "primary" : "secondary"} disabled={action.disabled || !action.onClick} onClick={action.onClick}>{action.text}</Button>}
        </div>
    );
}

/** Upstream → your bundle: the port on the VPS. */
function PortStage({ state }: { state: UpdaterState; }) {
    const { status, overview } = state;
    const vps = status?.vps, needs = needsOfState(state);
    const host = settings.store.vpsHost;
    const title = "Upstream → your bundle";
    const port = { text: `Port on ${host}`, onClick: () => void implement() };

    if (vps && isVpsJobRunning(vps)) return <Stage title={title} tone="busy" action={{ text: "Porting…", disabled: true }}><p>{vps.detail ?? `Neon ports on ${host}; every check runs before it publishes.`}</p><Steps steps={vps.phases} /></Stage>;
    if (vps && (vps.state === "blocked" || vps.state === "failed" || vps.state === "stopped")) {
        return (
            <Stage title={title} tone="warn" action={{ text: "Dismiss", onClick: () => void dismissVpsJob() }}>
                <p>{vps.state === "blocked" ? `The port was blocked${vps.step ? ` at ${vps.step}` : ""}.` : "The port didn't finish."} Your bundle stayed as it was.</p>
                {(vps.summary || vps.error) && <pre className="vc-iu-pre">{vps.error ?? vps.summary}</pre>}
            </Stage>
        );
    }
    if (vps?.state === "published") return <Stage title={title} tone="good" action={{ text: "OK", onClick: () => void dismissVpsJob() }}><p>Ported and published to main.</p>{vps.summary && <p className="vc-iu-summary">{vps.summary}</p>}</Stage>;
    if (vps?.state === "nothing-new") return <Stage title={title} tone="good" action={{ text: "OK", onClick: () => void dismissVpsJob() }}><p>{host} found nothing new to port.</p></Stage>;
    if (!overview || !needs) return <Stage title={title} tone="idle"><p>{state.checking ? "Checking GitHub…" : state.checkError ?? "Not checked yet."}</p></Stage>;

    const pending = [needs.equicord.implement && `Equicord ${versionOf(overview.equicord.upstream)}`, needs.goLiveBypass.implement && `GoLiveBypass ${versionOf(overview.goLiveBypass.upstream)}`].filter(Boolean);
    if (pending.length) return <Stage title={title} tone="action" action={port}><p>{pending.join(" and ")} {pending.length === 1 ? "isn't" : "aren't"} in your bundle yet. Neon adapts {pending.length === 1 ? "it" : "them"} on {host}, runs every check and publishes to main, in about 10 minutes.</p></Stage>;
    const blocked = overview.lastRun?.outcome === "blocked" ? overview.lastRun : null;
    if (blocked) {
        return (
            <Stage title={title} tone="warn" action={{ ...port, text: "Try again" }}>
                <p>The last port was blocked{blocked.step ? ` at ${blocked.step}` : ""}, {when(blocked.ranAt)}.</p>
                {blocked.summary && <pre className="vc-iu-pre">{blocked.summary}</pre>}
            </Stage>
        );
    }
    return <Stage title={title} tone="good" action={{ ...port, text: "Port anyway" }}><p>Your bundle has the newest Equicord and GoLiveBypass.</p></Stage>;
}

/** Your bundle → this Discord: the build on this PC. */
function InstallStage({ state }: { state: UpdaterState; }) {
    const { status, overview } = state;
    const job = status?.job, needs = needsOfState(state), restart = pendingRestart(status);
    const title = "Your bundle → this Discord";

    if (job?.state === "running") return <Stage title={title} tone="busy" action={{ text: "Building…", disabled: true }}><p>Discord stays usable while it builds.</p><Steps steps={job.steps} /></Stage>;
    if (job?.state === "failed") {
        return (
            <Stage title={title} tone="warn" action={job.log ? { text: "Show the log", onClick: openLog } : undefined}>
                <p>The build stopped at {job.failure?.step ?? "a step"}. Discord still runs the build it had.</p>
                {job.failure?.output && <pre className="vc-iu-pre">{job.failure.output}</pre>}
            </Stage>
        );
    }
    if (restart) return <Stage title={title} tone="action" action={{ text: "Restart Discord", onClick: () => restartInto(restart) }}><p>Built. Restart Discord to load bundle <code>{short(restart.record?.bundleCommit) ?? restart.name}</code>. It warns you first if you're in a call.</p></Stage>;
    if (!overview || !needs) return <Stage title={title} tone="idle"><p>Waiting for the check.</p></Stage>;
    if (needs.update) {
        const { lastRun, mainCommit, commits } = overview;
        const fromJob = lastRun?.outcome === "published" && lastRun.commit === mainCommit && lastRun.summary;
        return (
            <Stage title={title} tone="action" action={{ text: "Build and install", onClick: () => void update(), disabled: !state.supported }}>
                <p>main has {commits.length} new commit{commits.length === 1 ? "" : "s"}. Build it here; Discord stays usable meanwhile.</p>
                {fromJob
                    ? <p className="vc-iu-summary">{fromJob}</p>
                    : <ul className="vc-iu-commits">{commits.slice(0, 4).map(commit => <li key={commit.hash}><code>{commit.hash.slice(0, 7)}</code> {commit.subject}</li>)}</ul>}
            </Stage>
        );
    }
    return <Stage title={title} tone="good"><p>Discord runs the newest build of your bundle.</p></Stage>;
}

function headlineOf(state: UpdaterState) {
    const { status } = state;
    const needs = needsOfState(state), tone = toneOf(state);
    if (status?.job?.state === "running") return { text: "Building on this PC…", tone: "busy" };
    if (status?.vps && isVpsJobRunning(status.vps)) return { text: `Porting on ${settings.store.vpsHost}…`, tone: "busy" };
    if (tone === "alert") return { text: "Something stopped. See below.", tone: "warn" };
    if (pendingRestart(status)) return { text: "Restart Discord to finish.", tone: "action" };
    if (needs?.equicord.implement || needs?.goLiveBypass.implement) return { text: "Upstream has new versions for your bundle.", tone: "action" };
    if (needs?.update) return { text: "Your bundle has a new version to install.", tone: "action" };
    if (!needs) return { text: state.checking ? "Checking…" : "Not checked yet.", tone: "idle" };
    return { text: "Everything is up to date.", tone: "good" };
}

function Updates({ state }: { state: UpdaterState; }) {
    const { overview, status } = state;
    const rows = rowsOf(state);
    const headline = headlineOf(state);
    return (
        <div className="vc-iu-updates">
            <div className={`vc-iu-status vc-iu-status-${headline.tone}`} role="status">
                <span className="vc-iu-status-dot" />
                <div className="vc-iu-status-text">
                    <span>{headline.text}</span>
                    <span className="vc-iu-muted">{state.checking ? "Asking GitHub…" : state.checkError ? `Check failed: ${state.checkError}` : overview ? `Checked ${ago(overview.checkedAt)}` : ""}</span>
                </div>
                <Button size="small" variant="secondary" disabled={state.checking || status?.job?.state === "running"} onClick={() => void check()}>{state.checking ? "Checking…" : "Check now"}</Button>
            </div>
            {rows && <Pipeline rows={rows} />}
            <div className="vc-iu-stages">
                <PortStage state={state} />
                <InstallStage state={state} />
            </div>
        </div>
    );
}

// ── Builds: a timeline, newest first ────────────────────────────────────────

type BuildTone = "run" | "next" | "back" | "old" | "bad";
const BUILD_LABEL: Record<BuildTone, string> = { run: "Running now", next: "After restart", back: "Go-back build", old: "Older", bad: "Unfinished" };

function Builds({ state }: { state: UpdaterState; }) {
    const [confirm, setConfirm] = useState<string | null>(null);
    const { status } = state;
    if (!status) return null;
    const loads = (status.active ?? status.running).name;
    const busy = status.job?.state === "running";
    const toneOfBuild = (build: BuildEntry): BuildTone =>
        build.name === status.running.name ? "run"
            : build.name === loads ? "next"
                : !build.switchable ? "bad"
                    : build.name === status.previous?.name ? "back" : "old";

    return (
        <div className="vc-iu-builds">
            <p className="vc-iu-muted">Your bundle, built on this PC, newest first. Each build carries its own Equicord and GoLiveBypass; switching between them never changes upstream.</p>
            <ol className="vc-iu-timeline">
                {status.builds.map((build, index) => {
                    const tone = toneOfBuild(build), { record } = build;
                    const canSwitch = build.switchable && build.name !== loads && !busy;
                    return (
                        <li key={build.name} className={`vc-iu-tl vc-iu-tl-${tone}`}>
                            <div className="vc-iu-tl-rail" aria-hidden="true">
                                <span className={index ? "" : "vc-iu-tl-none"} />
                                <i />
                                <span className={index < status.builds.length - 1 ? "" : "vc-iu-tl-none"} />
                            </div>
                            <div className="vc-iu-tl-card">
                                <div className="vc-iu-tl-head">
                                    <span className="vc-iu-tl-title">{when(record?.builtAt ?? build.builtAt)}</span>
                                    <span className={`vc-iu-tag vc-iu-tag-${tone}`}>{BUILD_LABEL[tone]}</span>
                                    <span className="vc-iu-grow" />
                                    {canSwitch && <Button size="small" variant="secondary" onClick={() => setConfirm(build.name)}>{build.name === status.running.name ? "Keep this build" : "Switch to this"}</Button>}
                                </div>
                                <span className="vc-iu-muted">
                                    {record
                                        ? <>Bundle <code>{short(record.bundleCommit)}</code> with Equicord {record.equicordVersion} and GoLiveBypass {record.goLiveBypassRelease}.</>
                                        : tone === "bad" ? <>An update that didn't finish. The next update removes it.</> : <>Installed by hand: <code>{build.name}</code>.</>}
                                </span>
                            </div>
                        </li>
                    );
                })}
            </ol>
            {confirm && (
                <div className="vc-iu-confirm vc-iu-enter">
                    <span>{confirm === status.running.name ? <>Discord keeps <code>{confirm}</code> after the next restart.</> : <>Discord restarts on <code>{confirm}</code>. Leave any call first.</>}</span>
                    <Button size="small" variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button>
                    <Button size="small" onClick={() => { const name = confirm; setConfirm(null); void switchBuild(name); }}>{confirm === status.running.name ? "Keep" : "Switch and restart"}</Button>
                </div>
            )}
        </div>
    );
}

// ── The modal ───────────────────────────────────────────────────────────────

function UpdatesModal({ modalProps }: { modalProps: RenderModalProps; }) {
    const state = useUpdaterState();
    const [tab, setTab] = useState<Tab>("updates");
    useEffect(() => {
        modalOpened();
        return modalClosed;
    }, []);

    const { status, overview } = state;
    const running = status?.running.record;
    const subtitle = running
        ? `Running Equicord ${running.equicordVersion} with GoLiveBypass ${running.goLiveBypassRelease}`
        : overview ? `Running Equicord ${versionOf(overview.equicord.running)}` : "Equicord Improvements";
    const attention = toneOf(state);
    const job = status?.job, vps = status?.vps;
    const progress = job?.state === "running"
        ? job.steps.filter(step => step.state === "passed" || step.state === "skipped").length / job.steps.length
        : vps && isVpsJobRunning(vps) ? vps.phases.filter(phase => phase.state === "passed").length / vps.phases.length : 0;

    return (
        <Modal {...modalProps} size="lg" title="Updates" subtitle={subtitle}>
            <div className="vc-iu-panel">
                <div className="vc-iu-progress" aria-hidden="true"><div style={{ width: `${Math.round(progress * 100)}%` }} /></div>
                <div className="vc-iu-tabs" role="tablist" aria-label="Updates">
                    {([["updates", "Updates"], ["builds", "Builds"]] as const).map(([id, label]) => (
                        <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
                            {label}{id === "updates" && (attention === "pending" || attention === "alert") && <span className={`vc-iu-tab-dot vc-iu-tab-dot-${attention}`} aria-label="needs attention" />}
                        </button>
                    ))}
                </div>
                {state.actionError && <div className="vc-iu-error" role="alert">{state.actionError}</div>}
                {!state.supported && <div className="vc-iu-error">Builds run on Windows only. This Discord can still check and port.</div>}
                <div key={tab} className="vc-iu-content">
                    {tab === "builds" ? <Builds state={state} /> : <Updates state={state} />}
                </div>
            </div>
        </Modal>
    );
}

export function openUpdates() {
    openModal(props => <UpdatesModal modalProps={props} />);
}
