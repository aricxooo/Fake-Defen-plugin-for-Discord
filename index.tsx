/*
 * FakeDeafen - Equicord & Vencord User Plugin
 * Author & Maintainer: aricxoo
 * Copyright (c) 2026 aricxoo
 * Based on Vencord/Equicord & adapted from hyyven/Vencord-FakeDeafen
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { UserAreaButton, UserAreaRenderProps } from "@api/UserArea";
import { Logger } from "@utils/Logger";
import definePlugin from "@utils/types";
import { find, findByProps, findStore } from "@webpack";
import { ChannelStore, MediaEngineStore, SelectedChannelStore, showToast, useStateFromStores } from "@webpack/common";

import { settings } from "./settings";

const logger = new Logger("FakeDeafen");

type GatewaySend = (op: number, data?: any, ...args: any[]) => any;
type VoiceStateUpdateFn = (opts: any) => any;
type RefreshResult = "sent" | "no_vc" | "no_socket" | "error";

interface GatewaySocketLike {
    send: GatewaySend;
    voiceStateUpdate?: VoiceStateUpdateFn;
    isConnected?: () => boolean;
    isSessionEstablished?: () => boolean;
}

let originalSend: GatewaySend | null = null;
let originalVoiceStateUpdate: VoiceStateUpdateFn | null = null;
let wrappedSocket: GatewaySocketLike | null = null;
let cachedSocketGetter: (() => any) | null = null;
let lastVoiceFlags = 0;

function isGatewaySocketLike(obj: any): obj is GatewaySocketLike {
    return obj != null && typeof obj.send === "function" && (
        typeof obj.voiceStateUpdate === "function" ||
        typeof obj.isConnected === "function" ||
        typeof obj.isSessionEstablished === "function"
    );
}

function resolveGatewaySocket(): GatewaySocketLike | null {
    if (cachedSocketGetter) {
        try {
            const s = cachedSocketGetter();
            if (isGatewaySocketLike(s)) return s;
        } catch {
            cachedSocketGetter = null;
        }
    }

    try {
        const store = findStore("GatewayConnectionStore") as any;
        const s = store?.getSocket?.();
        if (isGatewaySocketLike(s)) {
            cachedSocketGetter = () => store.getSocket();
            logger.info("Resolved GatewaySocket via GatewayConnectionStore");
            return s;
        }
    } catch { }

    try {
        const mod = findByProps("getSocket", "isConnected") as any;
        const s = mod?.getSocket?.();
        if (isGatewaySocketLike(s)) {
            cachedSocketGetter = () => mod.getSocket();
            logger.info("Resolved GatewaySocket via getSocket+isConnected");
            return s;
        }
    } catch { }

    try {
        const mod = find(m => typeof m?.getSocket === "function" && isGatewaySocketLike(m.getSocket())) as any;
        const s = mod?.getSocket?.();
        if (isGatewaySocketLike(s)) {
            cachedSocketGetter = () => mod.getSocket();
            logger.info("Resolved GatewaySocket via webpack scan (getSocket)");
            return s;
        }
    } catch { }

    try {
        const s = find(m => typeof m?.voiceStateUpdate === "function" && typeof m?.send === "function") as any;
        if (isGatewaySocketLike(s)) {
            cachedSocketGetter = () => s;
            logger.info("Resolved GatewaySocket directly");
            return s;
        }
    } catch { }

    return null;
}

function hookedSend(this: unknown, op: number, data?: any, ...args: any[]) {
    if (op === 4 && data && typeof data === "object") {
        if (typeof data.flags === "number") lastVoiceFlags = data.flags;
        if (settings.store.currentlyEnabled) {
            if (settings.store.fakeMute) data.self_mute = true;
            if (settings.store.fakeDeafen) data.self_deaf = true;
        }
    }
    return originalSend!.apply(this, [op, data, ...args]);
}

function hookedVoiceStateUpdate(this: unknown, opts: any) {
    if (opts && typeof opts === "object") {
        if (typeof opts.flags === "number") lastVoiceFlags = opts.flags;
        if (settings.store.currentlyEnabled) {
            if (settings.store.fakeMute) opts.selfMute = true;
            if (settings.store.fakeDeafen) opts.selfDeaf = true;
        }
    }
    return originalVoiceStateUpdate!.apply(this, [opts]);
}

function wrapSocket(): GatewaySocketLike | null {
    const socket = resolveGatewaySocket();
    if (!socket) return null;

    if (wrappedSocket === socket && socket.send === hookedSend) return socket;

    if (wrappedSocket && wrappedSocket !== socket) unwrapSocket();

    originalSend = socket.send.bind(socket);
    socket.send = hookedSend;

    if (typeof socket.voiceStateUpdate === "function") {
        originalVoiceStateUpdate = socket.voiceStateUpdate.bind(socket);
        socket.voiceStateUpdate = hookedVoiceStateUpdate;
    } else {
        originalVoiceStateUpdate = null;
    }

    wrappedSocket = socket;
    return socket;
}

function unwrapSocket() {
    const socket = wrappedSocket ?? resolveGatewaySocket();
    if (socket && originalSend && socket.send === hookedSend)
        socket.send = originalSend;
    if (socket && originalVoiceStateUpdate && socket.voiceStateUpdate === hookedVoiceStateUpdate)
        socket.voiceStateUpdate = originalVoiceStateUpdate;
    originalSend = null;
    originalVoiceStateUpdate = null;
    wrappedSocket = null;
}

function refreshVoiceState(enabled: boolean): RefreshResult {
    const socket = wrapSocket();
    if (!socket) {
        logger.warn("Cannot refresh voice state: GatewaySocket not found");
        return "no_socket";
    }

    const channelId = SelectedChannelStore.getVoiceChannelId();
    if (!channelId) {
        logger.info("No active voice channel; will apply when joining VC");
        return "no_vc";
    }

    const channel = ChannelStore.getChannel(channelId);
    const guildId = channel?.guild_id ?? null;
    const selfMute = MediaEngineStore?.isSelfMute?.() ?? MediaEngineStore?.isMute?.() ?? false;
    const selfDeaf = MediaEngineStore?.isSelfDeaf?.() ?? MediaEngineStore?.isDeaf?.() ?? false;
    const selfVideo = MediaEngineStore?.isVideoEnabled?.() ?? false;
    const nextMute = (enabled && settings.store.fakeMute) || selfMute;
    const nextDeaf = (enabled && settings.store.fakeDeafen) || selfDeaf;

    try {
        if (typeof socket.voiceStateUpdate === "function") {
            socket.voiceStateUpdate({
                guildId,
                channelId,
                selfMute: nextMute,
                selfDeaf: nextDeaf,
                selfVideo,
                flags: lastVoiceFlags,
            });
        } else {
            socket.send(4, {
                guild_id: guildId,
                channel_id: channelId,
                self_mute: nextMute,
                self_deaf: nextDeaf,
                self_video: selfVideo,
                flags: lastVoiceFlags,
            });
        }
        logger.info(`Sent voice state (enabled=${enabled}, mute=${nextMute}, deaf=${nextDeaf}, channel=${channelId})`);
        return "sent";
    } catch (e) {
        logger.error("Failed to refresh voice state", e);
        return "error";
    }
}

settings.def.fakeMute.onChange = () => {
    if (settings.store.currentlyEnabled) refreshVoiceState(true);
};
settings.def.fakeDeafen.onChange = () => {
    if (settings.store.currentlyEnabled) refreshVoiceState(true);
};

function notify(text: string, variant: "default" | "success" | "critical" = "default") {
    try {
        showToast({ text, variant });
    } catch {
        logger.info(text);
    }
}

function setEnabled(next: boolean) {
    settings.store.currentlyEnabled = next;
    const result = refreshVoiceState(next);
    if (result === "no_socket") {
        notify("FakeDeafen: Gateway socket not found (check DevTools console)", "critical");
    } else if (result === "error") {
        notify("FakeDeafen: Failed to send voice state (check DevTools console)", "critical");
    } else if (result === "no_vc") {
        notify(next ? "Fake deafen on (join a VC to apply)" : "Fake deafen off", "default");
    } else {
        notify(next ? "Fake deafen on" : "Fake deafen off", next ? "success" : "default");
    }
}

function toggleEnabled() {
    setEnabled(!settings.store.currentlyEnabled);
}

function handleKeyDown(event: KeyboardEvent) {
    if (event.repeat || !settings.store.enableKeybind) return;
    if (!(event.ctrlKey && event.shiftKey && event.code === "KeyQ")) return;
    event.preventDefault();
    toggleEnabled();
}

function HeadphonesIcon({ className, color }: { className?: string; color?: string; }) {
    const enabled = settings.use(["currentlyEnabled"]).currentlyEnabled;
    const iconColor = color ?? (enabled ? "var(--status-danger)" : "currentColor");
    return (
        <svg width="20" height="20" viewBox="0 0 32 32" fill="none" className={className}>
            <rect x="6" y="8" width="20" height="4" rx="2" fill={iconColor} />
            <rect x="11" y="3" width="10" height="8" rx="3" fill={iconColor} />
            {enabled ? (
                <>
                    <line x1="7" y1="18" x2="13" y2="24" stroke={iconColor} strokeWidth="2" />
                    <line x1="13" y1="18" x2="7" y2="24" stroke={iconColor} strokeWidth="2" />
                    <line x1="19" y1="18" x2="25" y2="24" stroke={iconColor} strokeWidth="2" />
                    <line x1="25" y1="18" x2="19" y2="24" stroke={iconColor} strokeWidth="2" />
                </>
            ) : (
                <>
                    <circle cx="10" cy="21" r="4" stroke={iconColor} strokeWidth="2" fill="none" />
                    <circle cx="22" cy="21" r="4" stroke={iconColor} strokeWidth="2" fill="none" />
                </>
            )}
        </svg>
    );
}

function FakeDeafenButton(props: UserAreaRenderProps) {
    const enabled = settings.use(["currentlyEnabled"]).currentlyEnabled;
    useStateFromStores([SelectedChannelStore], () => SelectedChannelStore.getVoiceChannelId());
    return (
        <UserAreaButton
            tooltipText={enabled ? "Disable fake deafen" : "Enable fake deafen"}
            icon={<HeadphonesIcon />}
            role="switch"
            aria-checked={enabled}
            redGlow={enabled}
            plated={props?.nameplate != null}
            onClick={toggleEnabled}
        />
    );
}

export default definePlugin({
    name: "FakeDeafen",
    description: "Appear deafened and/or muted in voice channels while you can still hear and speak. Toggle from the user area or Ctrl+Shift+Q. Maintained by aricxoo.",
    authors: [
        { name: "aricxoo", id: 0n },
    ],
    tags: ["Voice"],
    dependencies: ["UserAreaAPI"],
    settings,
    userAreaButton: {
        icon: HeadphonesIcon,
        render: FakeDeafenButton,
    },
    flux: {
        CONNECTION_OPEN() {
            wrapSocket();
            if (settings.store.currentlyEnabled) refreshVoiceState(true);
        },
        VOICE_CHANNEL_SELECT(event: { channelId?: string | null; }) {
            wrapSocket();
            if (event?.channelId && settings.store.currentlyEnabled) {
                setTimeout(() => {
                    if (settings.store.currentlyEnabled) refreshVoiceState(true);
                }, 150);
            }
        },
    },
    start() {
        settings.store.currentlyEnabled = false;
        wrapSocket();
        window.addEventListener("keydown", handleKeyDown);
    },
    stop() {
        if (settings.store.currentlyEnabled) {
            settings.store.currentlyEnabled = false;
            refreshVoiceState(false);
        }
        unwrapSocket();
        cachedSocketGetter = null;
        window.removeEventListener("keydown", handleKeyDown);
    },
});
