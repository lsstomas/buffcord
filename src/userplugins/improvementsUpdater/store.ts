/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What the icon and its window show, shared by both: the last check, the update on this PC and the builds.
// Status is polled while an update runs or the window is open.
import { plugins } from "@api/PluginManager";
import { Settings, SettingsStore } from "@api/Settings";
import { copyWithToast } from "@utils/discord";
import { relaunch } from "@utils/native";
import { PluginNative } from "@utils/types";
import { Alerts, SelectedChannelStore, useEffect, useReducer } from "@webpack/common";

import type { BuildInfo, Status } from "./engine/updater";
import type { Overview } from "./engine/versions";
import { portRequest, skipOf, View, viewOf } from "./engine/view";
import { settings } from "./settings";

export const Native = VencordNative.pluginHelpers.ImprovementsUpdater as PluginNative<typeof import("./native")>;

const REPOSITORY = "https://github.com/lsstomas/buffcord";

export interface UpdaterState {
    supported: boolean;
    overview: Overview | null;
    status: Status | null;
    checking: boolean;
    checkError: string | null;
    actionError: string | null;
    /** When the failed update the user moved on from started. */
    dismissedJob: string | null;
    /** The window under the icon is open. */
    open: boolean;
}

let state: UpdaterState = { supported: false, overview: null, status: null, checking: false, checkError: null, actionError: null, dismissedJob: null, open: false };
const listeners = new Set<() => void>();
let icons = 0, windows = 0;
let openAlone: (() => () => void) | null = null;
let closeAlone: (() => void) | null = null;
let poll: ReturnType<typeof setTimeout> | null = null;

function set(patch: Partial<UpdaterState>) {
    state = { ...state, ...patch };
    listeners.forEach(listener => listener());
}

export function useUpdaterState() {
    const [, update] = useReducer((count: number) => count + 1, 0);
    useEffect(() => {
        listeners.add(update);
        return () => void listeners.delete(update);
    }, []);
    return state;
}

export const viewOfState = (current: UpdaterState): View =>
    viewOf({ ...current, maintainer: settings.store.maintainer, skipped: settings.store.skipped, now: Date.now() });

function schedule() {
    if (poll) clearTimeout(poll);
    poll = null;
    const busy = state.status?.job?.state === "running";
    if (busy || windows) poll = setTimeout(refreshStatus, busy ? 1500 : 5000);
}

export async function refreshStatus() {
    const result = await Native.getStatus();
    if (result.ok) set({ status: result.value });
    schedule();
}

export async function check() {
    if (state.checking) return;
    set({ checking: true, checkError: null });
    const result = await Native.check();
    set(result.ok ? { checking: false, overview: result.value } : { checking: false, checkError: result.error });
    await refreshStatus();
}

async function act(work: () => Promise<{ ok: boolean; error?: string; }>) {
    set({ actionError: null });
    const result = await work();
    if (!result.ok) set({ actionError: result.error ?? "Something went wrong" });
    await refreshStatus();
    return result.ok;
}

export const update = () => act(() => Native.startUpdate());
export const openLog = () => Native.openLog();

export function copyRequest() {
    if (state.overview) void copyWithToast(portRequest(state.overview, REPOSITORY, settings.store.skipped), "Copied. Paste it into your AI agent.");
}

export function skipUpstream() {
    if (!state.overview) return;
    settings.store.skipped = skipOf(state.overview, settings.store.skipped);
    set({});
}

/** Leaves a failed update behind, to see what else there is. */
export function dismissFailure() {
    set({ dismissedJob: state.status?.job?.startedAt ?? null });
    void check();
}

export async function init() {
    set({ supported: await Native.supported() });
    await refreshStatus();
}

export const toggleUpdates = () => set({ open: !state.open });
export function closeUpdates() {
    closeAlone?.();
    closeAlone = null;
    set({ open: false });
}


/** Counts the icon in the top bar, which the window hangs from. TopBarIcons can take it away. */
export function iconShown() {
    icons++;
    return () => void icons--;
}

/** How to open the window without the icon. It returns how to close it. */
export const setOpenAlone = (open: () => () => void) => { openAlone = open; };

export function openUpdates() {
    if (icons) set({ open: true });
    else if (!windows) closeAlone = openAlone?.() ?? null;
}

export function popoutOpened() {
    windows++;
    const stale = !state.overview || Date.now() - Date.parse(state.overview.checkedAt) > 5 * 60 * 1000;
    if (stale && state.status?.job?.state !== "running") void check();
    else void refreshStatus();
}

export function popoutClosed() {
    windows--;
    set({ open: false });
    schedule();
}

export function stopPolling() {
    if (poll) clearTimeout(poll);
    poll = null;
}

/**
 * Turns on the bundle's plugins that the running Discord doesn't have yet, before the restart that loads them,
 * and waits for settings.json: a running Discord would overwrite a file written from outside.
 */
async function enableNewPlugins(build: BuildInfo | null) {
    for (const name of build?.record?.plugins ?? []) {
        if (name in plugins) continue;
        Settings.plugins[name] = { ...Settings.plugins[name], enabled: true };
    }
    Settings.autoUpdate = false;
    await VencordNative.settings.set(SettingsStore.plain, "plugins");
}

/** `asked` when the user already confirmed that Discord restarts. */
export function restartInto(build: BuildInfo | null, asked = false) {
    const restart = async () => {
        await enableNewPlugins(build);
        relaunch();
    };
    if (asked || !SelectedChannelStore.getVoiceChannelId()) return void restart();
    closeUpdates();
    Alerts.show({
        title: "Restart Discord?",
        body: "You're in a call. Restarting quits Discord completely and leaves the call.",
        confirmText: "Restart",
        cancelText: "Not now",
        onConfirm: restart
    });
}

/** Points Discord to another build and restarts into it; the running build needs no restart. */
export async function switchBuild(name: string) {
    let target: BuildInfo | null = null;
    const ok = await act(async () => {
        const result = await Native.switchTo(name);
        if (result.ok) target = result.value.builds.find(build => build.name === name) ?? null;
        return result;
    });
    // The window closed for the confirmation, and it's where the error shows.
    if (!ok) openUpdates();
    else if (state.status && name !== state.status.running.name) restartInto(target, true);
}
