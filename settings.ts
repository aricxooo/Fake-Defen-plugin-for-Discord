/*
 * FakeDeafen - Equicord & Vencord User Plugin
 * Author & Maintainer: aricxoo
 * Copyright (c) 2026 aricxoo
 * Based on Vencord/Equicord & adapted from hyyven/Vencord-FakeDeafen
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { OptionType } from "@utils/types";

export const settings = definePluginSettings({
    fakeMute: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Appear muted to others while fake deafen is on.",
        onChange: () => { },
    },
    fakeDeafen: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Appear deafened to others while fake deafen is on.",
        onChange: () => { },
    },
    enableKeybind: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Toggle FakeDeafen with Ctrl+Shift+Q.",
    },
    mirrorOnCallTile: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Show Discord's exact native deafen/mute icon on your own call tile and VC member list row so both sides look identical.",
        onChange: () => { },
    },
    showServerStateOverlay: {
        type: OptionType.BOOLEAN,
        default: false,
        description: "Optional: Show an extra compact [Mic / Deafen] status pill next to the FakeDeafen button in the user area.",
    },
    alertOnMismatch: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Notify you if background auto-verification detects an error or Discord's server rejects/resets your fake state.",
    },
    currentlyEnabled: {
        type: OptionType.BOOLEAN,
        default: false,
        hidden: true,
        description: "Internal toggle state.",
    },
});
