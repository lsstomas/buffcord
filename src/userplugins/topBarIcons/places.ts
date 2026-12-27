/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Where each icon of the top bar goes. No Discord imports, so tests/testTopBarIcons.mjs covers it.

export type Place = "bar" | "toolbox" | "hidden";
export type Places = Record<string, Place | undefined>;

export const TOOLBOX = "EquicordToolbox";
export const HELP = "discord-help";
export const INBOX = "discord-inbox";

/** Until someone chooses: Discord's Help only opens its support site, and the message log fits in the Toolbox. */
const DEFAULTS: Places = { [HELP]: "hidden", MessageLoggerEnhanced: "toolbox" };

const isPlace = (value: unknown): value is Place => value === "bar" || value === "toolbox" || value === "hidden";

export interface Ability {
    /** The icon does something the Toolbox can do in its place. */
    canMove: boolean;
    /** The Toolbox plugin is on. */
    toolboxOn: boolean;
}

/** Where people put an icon. An icon that can't be in the Toolbox now stays in the bar, so it's never lost. */
export function placeOf(id: string, places: Places | undefined, { canMove, toolboxOn }: Ability): Place {
    const chosen = [places?.[id], DEFAULTS[id]].find(isPlace) ?? "bar";
    if (chosen !== "toolbox") return chosen;
    return canMove && hasToolbox(places, toolboxOn) ? "toolbox" : "bar";
}

/** The Toolbox takes icons only while its own icon shows. */
export const hasToolbox = (places: Places | undefined, toolboxOn: boolean) => toolboxOn && places?.[TOOLBOX] !== "hidden";
