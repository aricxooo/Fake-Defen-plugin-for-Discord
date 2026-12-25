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
        description: "Mirror the server-confirmed deafen/mute icon onto your own voice call tile and VC member list row so both sides look identical.",
        onChange: () => { },
    },
    showServerStateOverlay: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Show live server-verified mute/deafen mirror icons next to the FakeDeafen button while active in VC.",
    },
    alertOnMismatch: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Show a critical warning toast if Discord's server does not confirm your fake state (or resets it).",
    },
    currentlyEnabled: {
        type: OptionType.BOOLEAN,
        default: false,
        hidden: true,
        description: "Internal toggle state.",
    },
});
