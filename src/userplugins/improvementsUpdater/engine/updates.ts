/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What's new on this repository's main, in the words the window shows.

export interface Commit {
    hash: string;
    date: string;
    subject: string;
    body: string;
}

const FIELD = "\x1f";
const RECORD = "\x1e";

/** Format for `git log`, parsed by parseLog. */
export const LOG_FORMAT = `--format=%H${FIELD}%cI${FIELD}%s${FIELD}%b${RECORD}`;

export function parseLog(output: string): Commit[] {
    return output.split(RECORD)
        .map(entry => entry.replace(/^\s+/, ""))
        .filter(Boolean)
        .map(entry => {
            const [hash, date, subject, body = ""] = entry.split(FIELD);
            return { hash, date, subject, body: body.trim() };
        })
        .filter(commit => /^[0-9a-f]{40}$/.test(commit.hash));
}

/** What reaches a build. A commit that only changes docs or tests isn't an update. */
export const BUILD_PATHS = ["src", "patches", "install.mjs", "upstream.json", "settings/bundle-plugins.json"];

const FOR_YOU = /^For you:[ \t]*\n((?:[ \t]*-[^\n]*(?:\n|$)|[ \t]+[^\n]*(?:\n|$))+)/m;

/** A commit in the user's words: the "For you" list of a port (docs/porting.md), else its subject without the type. */
function linesOf({ subject, body }: Commit): string[] {
    const list = FOR_YOU.exec(body)?.[1];
    if (list) return list.split(/^[ \t]*-[ \t]*/m).map(item => item.replace(/\s+/g, " ").trim()).filter(Boolean);
    const text = subject.replace(/^[a-z]+(\([^)]*\))?!?:\s*/, "").replace(/ \([0-9a-f]{8}\)/g, "");
    return [text.charAt(0).toUpperCase() + text.slice(1)];
}

/** Only names versions, such as "Equicord 1.15.23.0": the window already shows them. */
const VERSIONS_ONLY = /^((Equicord|GoLiveBypass) v?[\d.]+(, |$))+$/;

export function whatsNew(commits: Commit[], max = 4): string[] {
    const lines = [...new Set(commits.flatMap(linesOf))].filter(line => !VERSIONS_ONLY.test(line));
    return lines.length > max ? [...lines.slice(0, max - 1), `${lines.length - max + 1} more changes`] : lines;
}
