/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./updater.css";

import { HeaderBarButton } from "@api/HeaderBar";
import ErrorBoundary from "@components/ErrorBoundary";
import type { PopoutProps } from "@vencord/discord-types";
import { Alerts, closeModal, Modal, openModal, Popout, useEffect, useRef, useState } from "@webpack/common";
import type { ReactNode } from "react";

import type { BuildEntry, Status } from "./engine/updater";
import type { Action, Mood, Part, View } from "./engine/view";
import { ArrowIcon, BuffcordMark, EquicordIcon, GoLiveIcon, UpdatesIcon } from "./icons";
import { settings } from "./settings";
import { check, closeUpdates, copyRequest, dismissFailure, iconShown, openLog, popoutClosed, popoutOpened, restartInto, setOpenAlone, skipUpstream, switchBuild, toggleUpdates, update, useUpdaterState, viewOfState } from "./store";

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function Word({ mood, children }: { mood: Mood; children: ReactNode; }) {
    return <span className={`vc-iu-word vc-iu-${mood}`}>{children}</span>;
}

/** Equicord or GoLiveBypass. Its border lights up when it's the one that moves. */
function Tile({ name, icon, part }: { name: string; icon: ReactNode; part: Part; }) {
    const { from, to, word, mood } = part;
    return (
        <li className={`vc-iu-tile vc-iu-tile-${mood}`}>
            {icon}
            <span className="vc-iu-name">{name}</span>
            <span className="vc-iu-version">
                {from && <span className={to ? "vc-iu-old" : undefined}>{from}</span>}
                {from && to && <ArrowIcon />}
                {to && <strong>{to}</strong>}
                {!from && !to && "Unknown version"}
            </span>
            <Word mood={mood}>{word}</Word>
        </li>
    );
}

/** The one button. While an update runs, its progress takes the button's place. */
function MainButton({ view, status }: { view: View; status: Status | null; }) {
    if (view.progress) {
        const percent = Math.round(view.progress.done * 100);
        return (
            <div className="vc-iu-progress">
                <div className="vc-iu-bar" role="progressbar" aria-label="Update" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-valuetext={view.progress.step}>
                    <i style={{ width: `${percent}%` }} />
                </div>
                <div className="vc-iu-step"><span>{view.progress.step}</span><span>{percent}%</span></div>
            </div>
        );
    }
    const { label, action, primary } = view.button;
    const run: Record<Action, () => void> = {
        check: () => void check(),
        copy: copyRequest,
        install: () => void update(),
        restart: () => restartInto(status?.active ?? null)
    };
    return <button type="button" className={`vc-iu-main${primary ? " vc-iu-main-primary" : ""}`} disabled={!action} onClick={action && run[action]}>{label}</button>;
}

function confirmSwitch(build: BuildEntry) {
    closeUpdates();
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

type Panel = "list" | "details" | "earlier";

const Updates = ErrorBoundary.wrap(function Updates({ setPopoutRef }: Partial<Pick<PopoutProps, "setPopoutRef">>) {
    const hangs = !!setPopoutRef;
    settings.use(["maintainer", "skipped"]);
    const state = useUpdaterState();
    const [open, setOpen] = useState<Panel | null>(null);
    const panel = useRef<HTMLElement | null>(null);
    useEffect(() => {
        popoutOpened();
        panel.current?.focus();
        return popoutClosed;
    }, []);

    const { status } = state;
    const view = viewOfState(state);
    const link = (name: Panel, label: string) => (
        <button type="button" className="vc-iu-link" aria-expanded={open === name} onClick={() => setOpen(open === name ? null : name)}>{label}</button>
    );

    return (
        <section
            className={`vc-iu-panel${hangs ? " vc-iu-hangs" : ""}`}
            {...hangs && { role: "dialog", "aria-label": "Updates" }}
            tabIndex={-1}
            ref={element => { panel.current = element; setPopoutRef?.(element); }}
            onKeyDown={event => { if (hangs && event.key === "Escape") { event.stopPropagation(); closeUpdates(); } }}
        >
            <header className="vc-iu-head">
                <BuffcordMark />
                <div>
                    <h2>Your buffcord</h2>
                    <Word mood={view.state.mood}>{view.state.word}</Word>
                </div>
            </header>
            <ul className="vc-iu-tiles">
                <Tile name="Equicord" icon={<EquicordIcon />} part={view.equicord} />
                <Tile name="GoLiveBypass" icon={<GoLiveIcon />} part={view.goLiveBypass} />
            </ul>
            <p className="vc-iu-text" role="status">{view.text}</p>
            {state.actionError && <div className="vc-iu-error" role="alert">{state.actionError}</div>}
            <MainButton view={view} status={status} />
            <div className="vc-iu-links">
                {view.list && link("list", view.list.label)}
                {view.details && link("details", "What happened")}
                {view.canSkip && <button type="button" className="vc-iu-link" onClick={skipUpstream}>Skip this one</button>}
                {view.canDismiss && <button type="button" className="vc-iu-link" onClick={dismissFailure}>Check again</button>}
                {status && link("earlier", "Earlier versions")}
            </div>
            {open === "list" && view.list && <ul className="vc-iu-list">{view.list.items.map(item => <li key={item}>{item}</li>)}</ul>}
            {open === "details" && view.details && (
                <div className="vc-iu-details">
                    <pre>{view.details}</pre>
                    {status?.job?.log && <button type="button" className="vc-iu-small" onClick={openLog}>Show the log</button>}
                </div>
            )}
            {open === "earlier" && status && <Earlier status={status} />}
        </section>
    );
}, { noop: true });

setOpenAlone(() => {
    const key = openModal(props => <Modal {...props} size="sm" title="Updates"><Updates /></Modal>);
    return () => closeModal(key);
});

/** The icon in the top bar, and the window under it. */
export function UpdatesButton() {
    const ref = useRef<HTMLDivElement>(null);
    const state = useUpdaterState();
    settings.use(["maintainer", "skipped"]);
    const { hint } = viewOfState(state);
    useEffect(iconShown, []);
    return (
        <Popout
            targetElementRef={ref}
            position="bottom"
            align="right"
            spacing={8}
            nudgeAlignIntoViewport
            animation={Popout.Animation.NONE}
            shouldShow={state.open}
            onRequestClose={closeUpdates}
            renderPopout={({ setPopoutRef }) => <Updates setPopoutRef={setPopoutRef} />}
        >
            {(_, { isShown }) => (
                <HeaderBarButton
                    ref={ref}
                    className="vc-iu-button"
                    onClick={toggleUpdates}
                    tooltip={isShown ? null : `Updates: ${hint}`}
                    aria-label={`Updates, ${hint}`}
                    icon={LiveIcon}
                    selected={isShown}
                />
            )}
        </Popout>
    );
}

function LiveIcon({ width }: { width?: number; }) {
    const { tone, progress } = viewOfState(useUpdaterState());
    return <UpdatesIcon size={width} tone={tone} progress={progress?.done} />;
}
