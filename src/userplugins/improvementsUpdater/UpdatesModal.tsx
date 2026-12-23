/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./updater.css";

import type { RenderModalProps } from "@vencord/discord-types";
import { Alerts, Modal, openModal, useEffect, useState } from "@webpack/common";

import type { BuildEntry, Status } from "./engine/updater";
import type { Action, View } from "./engine/view";
import { settings } from "./settings";
import { check, copyRequest, dismissFailure, modalClosed, modalOpened, openLog, restartInto, skipUpstream, switchBuild, update, UpdaterState, useUpdaterState, viewOfState } from "./store";

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** The one button. While an update runs, the button is its progress bar. */
function MainButton({ view, status }: { view: View; status: Status | null; }) {
    const { label, action, primary } = view.button;
    if (view.progress !== undefined) {
        const percent = Math.round(view.progress * 100);
        return (
            <div className="vc-iu-main vc-iu-main-busy" role="progressbar" aria-label="Update" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-valuetext={label}>
                <i style={{ width: `${percent}%` }} />
                <span>{label}</span>
            </div>
        );
    }
    const run: Record<Action, () => void> = {
        check: () => void check(),
        copy: copyRequest,
        install: () => void update(),
        restart: () => restartInto(status?.active ?? null)
    };
    return <button type="button" className={`vc-iu-main${primary ? " vc-iu-main-primary" : ""}`} disabled={!action} onClick={action && run[action]}>{label}</button>;
}

function confirmSwitch(build: BuildEntry) {
    Alerts.show({
        title: "Go back to this version?",
        body: `Discord restarts on the version from ${when(build.builtAt)} and leaves any call.`,
        confirmText: "Go back",
        cancelText: "Cancel",
        onConfirm: () => switchBuild(build.name)
    });
}

function Earlier({ status }: { status: Status; }) {
    const loads = (status.active ?? status.running).name;
    const busy = status.job?.state === "running";
    return (
        <ul className="vc-iu-earlier">
            {status.builds.filter(build => build.switchable).map(build => {
                const running = build.name === status.running.name;
                return (
                    <li key={build.name}>
                        <span>
                            {when(build.builtAt)}
                            {(running || build.name === loads) && <span className="vc-iu-muted"> {running ? "In use" : "After the restart"}</span>}
                        </span>
                        {build.name !== loads && (
                            <button type="button" className="vc-iu-small" disabled={busy} onClick={() => running ? void switchBuild(build.name) : confirmSwitch(build)}>
                                {running ? "Keep this one" : "Go back"}
                            </button>
                        )}
                    </li>
                );
            })}
        </ul>
    );
}

function Updates({ state }: { state: UpdaterState; }) {
    settings.use(["maintainer", "skipped"]);
    const [open, setOpen] = useState<"details" | "earlier" | null>(null);
    const toggle = (panel: "details" | "earlier") => setOpen(open === panel ? null : panel);
    const { status } = state;
    const view = viewOfState(state);

    return (
        <div className="vc-iu-panel">
            <div role="status">
                <h2 className="vc-iu-title">{view.title}</h2>
                <p className="vc-iu-muted">{view.text}</p>
            </div>
            {view.list && (
                <section>
                    <h3 className="vc-iu-label">{view.list.label}</h3>
                    <ul className="vc-iu-list">{view.list.items.map(item => <li key={item}>{item}</li>)}</ul>
                </section>
            )}
            {state.actionError && <div className="vc-iu-error" role="alert">{state.actionError}</div>}
            <MainButton view={view} status={status} />
            <div className="vc-iu-foot">
                {view.canSkip && <button type="button" className="vc-iu-link" onClick={skipUpstream}>Skip this one</button>}
                {view.canDismiss && <button type="button" className="vc-iu-link" onClick={dismissFailure}>Check again</button>}
                {view.details && <button type="button" className="vc-iu-link" aria-expanded={open === "details"} onClick={() => toggle("details")}>What happened</button>}
                <span className="vc-iu-grow" />
                {status && <button type="button" className="vc-iu-link" aria-expanded={open === "earlier"} onClick={() => toggle("earlier")}>Earlier versions</button>}
            </div>
            {open === "details" && view.details && (
                <div className="vc-iu-details">
                    <pre>{view.details}</pre>
                    {status?.job?.log && <button type="button" className="vc-iu-small" onClick={openLog}>Show the log</button>}
                </div>
            )}
            {open === "earlier" && status && <Earlier status={status} />}
        </div>
    );
}

function UpdatesModal({ modalProps }: { modalProps: RenderModalProps; }) {
    const state = useUpdaterState();
    useEffect(() => {
        modalOpened();
        return modalClosed;
    }, []);
    return <Modal {...modalProps} size="md" title="Updates"><Updates state={state} /></Modal>;
}

export function openUpdates() {
    openModal(props => <UpdatesModal modalProps={props} />);
}
