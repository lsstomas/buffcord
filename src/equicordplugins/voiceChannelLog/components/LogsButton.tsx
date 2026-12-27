/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { HeaderBarButton } from "@api/HeaderBar";
import { ChannelStore, SelectedChannelStore, useStateFromStores } from "@webpack/common";

import { cl } from "../utils";
import { openVoiceChannelLog } from "./VoiceChannelLogModal";

function LogIcon({ height = 24, width = 24 }: { height?: number; width?: number; }) {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" width={width} height={height} viewBox="0 0 24 24" fill="none">
            <path d="M2 9h3l5-5v16l-5-5H2ZM14 4a8 8 0 0 1 0 16M14 9v4l3 1.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

export function OpenLogsButton() {
    const voiceChannelId = useStateFromStores([SelectedChannelStore], () => SelectedChannelStore.getVoiceChannelId());
    const channel = voiceChannelId ? ChannelStore.getChannel(voiceChannelId) : undefined;

    return (
        <HeaderBarButton
            className={cl("toolbar-btn")}
            onClick={() => openVoiceChannelLog(channel)}
            tooltip="Voice Channel Logs"
            icon={LogIcon}
        />
    );
}

export { LogIcon };
