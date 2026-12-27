/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import type { ReactNode } from "react";

import type { Tone } from "./engine/view";

const RING = 2 * Math.PI * 10;

/** An arrow into a circle. A dot says there's something to do, and the circle fills while an update installs. */
export function UpdatesIcon({ size = 24, tone = "idle", progress }: { size?: number; tone?: Tone; progress?: number; }) {
    return (
        <svg className={`vc-iu-icon vc-iu-icon-${tone}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" overflow="visible" aria-hidden="true">
            <path d="M12 7.5v8M8.7 12.4 12 15.7l3.3-3.3" />
            <circle className="vc-iu-icon-track" cx="12" cy="12" r="10" />
            {progress !== undefined && <circle className="vc-iu-icon-ring" cx="12" cy="12" r="10" strokeLinecap="butt" strokeDasharray={`${Math.max(progress, 0.04) * RING} ${RING}`} transform="rotate(-90 12 12)" />}
            {(tone === "pending" || tone === "alert") && <circle className="vc-iu-icon-dot" cx="20.5" cy="3.5" r="4.5" stroke="none" />}
        </svg>
    );
}

/** For the plugin's page in the settings. */
export const IconIdle = ({ width }: { width?: number; }) => <UpdatesIcon size={width} />;

function Glyph({ size, children }: { size: number; children: ReactNode; }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {children}
        </svg>
    );
}

export const EquicordIcon = () => <Glyph size={28}><path d="M9 3.5v3M15 3.5v3M6 8h12v4a6 6 0 0 1-12 0zM12 18v3" /></Glyph>;
export const GoLiveIcon = () => <Glyph size={28}><rect x="3" y="5" width="18" height="12" rx="2" /><path d="M8 21h8M10.5 8.5v5l4-2.5z" /></Glyph>;
export const ArrowIcon = () => <Glyph size={14}><path d="M5 12h14M13 6l6 6-6 6" /></Glyph>;

/** docs/icon.svg. */
export function BuffcordMark() {
    return (
        <svg width="36" height="36" viewBox="0 0 512 512" aria-hidden="true">
            <rect width="512" height="512" rx="114" fill="#465AE6" />
            <path fill="none" stroke="#fff" strokeWidth="40" strokeLinecap="round" d="M100 228V284M161 171V341M351 171V341M412 228V284" />
            <path fill="#fff" transform="translate(256 256) scale(0.63 0.945)" d="M-10-91Q0-116 10-91C25-37 37-25 91-10Q116 0 91 10C37 25 25 37 10 91Q0 116-10 91C-25 37-37 25-91 10Q-116 0-91-10C-37-25-25-37-10-91Z" />
        </svg>
    );
}
