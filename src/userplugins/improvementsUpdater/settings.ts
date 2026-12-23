/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { OptionType } from "@utils/types";

import type { Skipped } from "./engine/view";

export const settings = definePluginSettings({
    maintainer: {
        type: OptionType.BOOLEAN,
        description: "I maintain buffcord or a fork of it: when Equicord or GoLiveBypass has something new, offer the request to give my AI agent.",
        default: false
    }
}).withPrivateSettings<{
    /** The upstream versions the maintainer chose to skip. */
    skipped?: Skipped;
}>();
