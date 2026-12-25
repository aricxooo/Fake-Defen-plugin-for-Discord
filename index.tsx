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
import {
    ChannelStore,
    MediaEngineStore,
    React,
    SelectedChannelStore,
    showToast,
    useEffect,
    UserStore,
    useState,
    useStateFromStores,
    VoiceStateStore,
} from "@webpack/common";

import { settings } from "./settings";

const logger = new Logger("FakeDeafen");

type GatewaySend = (op: number, data?: any, ...args: any[]) => any;
type VoiceStateUpdateFn = (opts: any) => any;
type RefreshResult = "sent" | "no_vc" | "no_socket" | "error";
type VerifyStatus = "off" | "armed" | "pending" | "confirmed" | "mismatch";

interface GatewaySocketLike {
    send: GatewaySend;
    voiceStateUpdate?: VoiceStateUpdateFn;
    isConnected?: () => boolean;
    isSessionEstablished?: () => boolean;
}

interface RawVoiceState {
    userId?: string;
    channelId?: string | null;
    guildId?: string | null;
    selfMute?: boolean;
    selfDeaf?: boolean;
    mute?: boolean;
    deaf?: boolean;
}

interface ServerVoiceSnapshot {
    channelId: string | null;
    selfMute: boolean;
    selfDeaf: boolean;
    serverMute: boolean;
    serverDeaf: boolean;
    confirmedFromGateway: boolean;
    updatedAt: number;
}

let originalSend: GatewaySend | null = null;
let originalVoiceStateUpdate: VoiceStateUpdateFn | null = null;
let wrappedSocket: GatewaySocketLike | null = null;
let cachedSocketGetter: (() => any) | null = null;
let lastVoiceFlags = 0;

const VERIFY_TIMEOUT_MS = 2500;
const STALE_PACKET_GRACE_MS = 350;

let verifyStatus: VerifyStatus = "off";
let verifyTimer: ReturnType<typeof setTimeout> | null = null;
let lastSendAt = 0;
let serverSnapshot: ServerVoiceSnapshot = {
    channelId: null,
    selfMute: false,
    selfDeaf: false,
    serverMute: false,
    serverDeaf: false,
    confirmedFromGateway: false,
    updatedAt: 0,
};

const uiListeners = new Set<() => void>();

function emitUiUpdate() {
    uiListeners.forEach(fn => {
        try {
            fn();
        } catch { }
    });
}

function clearVerifyTimer() {
    if (verifyTimer !== null) {
        clearTimeout(verifyTimer);
        verifyTimer = null;
    }
}

function notify(text: string, variant: "default" | "success" | "critical" = "default") {
    try {
        showToast({ text, variant });
    } catch {
        logger.info(text);
    }
}

function syncSnapshotFromStore() {
    try {
        const myId = UserStore?.getCurrentUser?.()?.id;
        if (!myId) return;
        const vs = VoiceStateStore?.getVoiceStateForUser?.(myId) as RawVoiceState | null;
        if (!vs) {
            serverSnapshot = {
                ...serverSnapshot,
                channelId: SelectedChannelStore?.getVoiceChannelId?.() ?? null,
            };
            return;
        }
        // Only seed from store when we don't yet have a fresher gateway echo for this channel
        const storeChannel = vs.channelId ?? null;
        if (!serverSnapshot.confirmedFromGateway || serverSnapshot.channelId !== storeChannel) {
            serverSnapshot = {
                channelId: storeChannel,
                selfMute: Boolean(vs.selfMute),
                selfDeaf: Boolean(vs.selfDeaf),
                serverMute: Boolean(vs.mute),
                serverDeaf: Boolean(vs.deaf),
                confirmedFromGateway: serverSnapshot.confirmedFromGateway && serverSnapshot.channelId === storeChannel,
                updatedAt: Date.now(),
            };
        }
    } catch { }
}

function matchesDesiredState(snap: ServerVoiceSnapshot): boolean {
    const wantMute = settings.store.fakeMute;
    const wantDeaf = settings.store.fakeDeafen;
    if (!wantMute && !wantDeaf) return true;
    const effectiveMute = snap.selfMute || snap.serverMute;
    const effectiveDeaf = snap.selfDeaf || snap.serverDeaf;
    return (!wantMute || effectiveMute) && (!wantDeaf || effectiveDeaf);
}

function formatServerVisibility(snap: ServerVoiceSnapshot): string {
    const isMuted = snap.selfMute || snap.serverMute;
    const isDeaf = snap.selfDeaf || snap.serverDeaf;
    if (isDeaf && isMuted) return "Deafened & Muted";
    if (isDeaf) return "Deafened";
    if (isMuted) return "Muted only";
    return "LIVE (Unmuted & Undeafened)";
}

function setVerifyStatus(next: VerifyStatus) {
    if (verifyStatus !== next) {
        verifyStatus = next;
        emitUiUpdate();
    }
}

function startVerifyTimer() {
    clearVerifyTimer();
    verifyTimer = setTimeout(() => {
        verifyTimer = null;
        if (!settings.store.currentlyEnabled) return;

        const channelId = SelectedChannelStore?.getVoiceChannelId?.();
        if (!channelId) {
            setVerifyStatus("armed");
            return;
        }

        if (serverSnapshot.confirmedFromGateway && serverSnapshot.channelId === channelId && matchesDesiredState(serverSnapshot)) {
            setVerifyStatus("confirmed");
            return;
        }

        logger.warn("Verification timeout: Discord server did not confirm fake voice state", serverSnapshot);
        setVerifyStatus("mismatch");
        if (settings.store.alertOnMismatch) {
            notify(`WARNING: Server did NOT confirm fake deafen! Others may see you: ${formatServerVisibility(serverSnapshot)}`, "critical");
        }
    }, VERIFY_TIMEOUT_MS);
}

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
        if (enabled) setVerifyStatus("mismatch");
        return "no_socket";
    }

    const channelId = SelectedChannelStore.getVoiceChannelId();
    if (!channelId) {
        logger.info("No active voice channel; will apply when joining VC");
        clearVerifyTimer();
        setVerifyStatus(enabled ? "armed" : "off");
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
        lastSendAt = Date.now();
        if (enabled) {
            setVerifyStatus("pending");
            startVerifyTimer();
        } else {
            clearVerifyTimer();
            setVerifyStatus("off");
        }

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
        if (enabled) {
            clearVerifyTimer();
            setVerifyStatus("mismatch");
        }
        return "error";
    }
}

settings.def.fakeMute.onChange = () => {
    if (settings.store.currentlyEnabled) refreshVoiceState(true);
};
settings.def.fakeDeafen.onChange = () => {
    if (settings.store.currentlyEnabled) refreshVoiceState(true);
};

function setEnabled(next: boolean) {
    settings.store.currentlyEnabled = next;
    const result = refreshVoiceState(next);
    if (result === "no_socket") {
        notify("FakeDeafen: Gateway socket not found (check DevTools console)", "critical");
    } else if (result === "error") {
        notify("FakeDeafen: Failed to send voice state (check DevTools console)", "critical");
    } else if (result === "no_vc") {
        notify(next ? "FakeDeafen armed (join a VC to apply)" : "FakeDeafen off", "default");
    } else if (!next) {
        notify("FakeDeafen off — restoring real state", "default");
    } else {
        notify("FakeDeafen sent — waiting for server confirmation…", "default");
    }
    emitUiUpdate();
}

function toggleEnabled() {
    setEnabled(!settings.store.currentlyEnabled);
}

function reverifyOrCheck(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    syncSnapshotFromStore();

    const channelId = SelectedChannelStore?.getVoiceChannelId?.();
    if (!channelId) {
        notify(settings.store.currentlyEnabled ? "FakeDeafen armed (not in a VC)" : "Not in a VC", "default");
        return;
    }

    if (settings.store.currentlyEnabled) {
        const res = refreshVoiceState(true);
        if (res === "sent") {
            notify(`Re-verifying… Last server state: ${formatServerVisibility(serverSnapshot)}`, "default");
        } else {
            notify(`FakeDeafen error (${res}) — Others may see: ${formatServerVisibility(serverSnapshot)}`, "critical");
        }
    } else {
        const tag = serverSnapshot.confirmedFromGateway ? " (server echo)" : " (local store)";
        notify(`Others currently see: ${formatServerVisibility(serverSnapshot)}${tag}`, "default");
    }
}

function handleKeyDown(event: KeyboardEvent) {
    if (event.repeat || !settings.store.enableKeybind) return;
    if (!(event.ctrlKey && event.shiftKey && event.code === "KeyQ")) return;
    event.preventDefault();
    toggleEnabled();
}

function handleVoiceStateUpdates(event: { voiceStates?: RawVoiceState[]; }) {
    const myId = UserStore?.getCurrentUser?.()?.id;
    if (!myId || !Array.isArray(event?.voiceStates)) return;

    const mine = event.voiceStates.find(vs => vs?.userId === myId);
    if (!mine) return;

    serverSnapshot = {
        channelId: mine.channelId ?? null,
        selfMute: Boolean(mine.selfMute),
        selfDeaf: Boolean(mine.selfDeaf),
        serverMute: Boolean(mine.mute),
        serverDeaf: Boolean(mine.deaf),
        confirmedFromGateway: true,
        updatedAt: Date.now(),
    };

    logger.info(`Server echoed voice state: channel=${serverSnapshot.channelId}, selfMute=${serverSnapshot.selfMute}, selfDeaf=${serverSnapshot.selfDeaf}`);

    if (!settings.store.currentlyEnabled) {
        setVerifyStatus("off");
        emitUiUpdate();
        return;
    }

    if (!serverSnapshot.channelId) {
        clearVerifyTimer();
        setVerifyStatus("armed");
        emitUiUpdate();
        return;
    }

    const ok = matchesDesiredState(serverSnapshot);
    if (ok) {
        const wasWaiting = verifyStatus === "pending" || verifyStatus === "mismatch";
        clearVerifyTimer();
        setVerifyStatus("confirmed");
        if (wasWaiting) {
            notify(`Verified ✓ Others see: ${formatServerVisibility(serverSnapshot)}`, "success");
        }
    } else if (Date.now() - lastSendAt > STALE_PACKET_GRACE_MS) {
        const wasMismatch = verifyStatus === "mismatch";
        clearVerifyTimer();
        setVerifyStatus("mismatch");
        if (!wasMismatch && settings.store.alertOnMismatch) {
            notify(`WARNING: Server reset/rejected fake state! Others see: ${formatServerVisibility(serverSnapshot)}`, "critical");
        }
    }

    emitUiUpdate();
}

function useFakeDeafenSnapshot() {
    const [, setTick] = useState(0);
    useEffect(() => {
        const listener = () => setTick(t => t + 1);
        uiListeners.add(listener);
        return () => {
            uiListeners.delete(listener);
        };
    }, []);
    const voiceChannelId = useStateFromStores([SelectedChannelStore], () => SelectedChannelStore.getVoiceChannelId());
    return { status: verifyStatus, snapshot: serverSnapshot, voiceChannelId };
}

function getBadgeColor(status: VerifyStatus): string | null {
    switch (status) {
        case "confirmed": return "#23a55a"; // green verified check
        case "pending": return "#f0b232";   // amber verifying
        case "mismatch": return "#da373c";  // red alert!
        case "armed": return "#5865f2";     // blurple armed
        default: return null;
    }
}

function HeadphonesIcon({ className, color }: { className?: string; color?: string; }) {
    const { currentlyEnabled, fakeMute, fakeDeafen } = settings.use(["currentlyEnabled", "fakeMute", "fakeDeafen"]);
    const { status, snapshot } = useFakeDeafenSnapshot();

    const serverDeaf = snapshot.selfDeaf || snapshot.serverDeaf;
    const serverMute = snapshot.selfMute || snapshot.serverMute;
    const showSlash = status === "confirmed"
        ? (serverDeaf || serverMute)
        : (currentlyEnabled && (fakeDeafen || fakeMute));

    let iconColor = color ?? "currentColor";
    if (!color) {
        if (status === "confirmed") iconColor = "var(--status-danger, #f23f42)";
        else if (status === "mismatch" || status === "pending") iconColor = "var(--status-warning, #f0b232)";
        else if (status === "armed") iconColor = "#949cf7";
    }

    const badgeColor = getBadgeColor(status);

    return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" className={className} style={{ overflow: "visible" }}>
            {/* Headphones arch */}
            <path
                d="M4 13a8 8 0 0 1 16 0v3.5a2 2 0 0 1-2 2h-1.5a1.5 1.5 0 0 1-1.5-1.5v-4A1.5 1.5 0 0 1 16.5 11.5H18A6 6 0 0 0 6 11.5h1.5A1.5 1.5 0 0 1 9 13v4A1.5 1.5 0 0 1 7.5 18.5H6a2 2 0 0 1-2-2V13Z"
                fill={iconColor}
            />
            {/* Red/warning diagonal slash when deafened/muted */}
            {showSlash && (
                <line
                    x1="3"
                    y1="20"
                    x2="21"
                    y2="4"
                    stroke={iconColor}
                    strokeWidth="2.4"
                    strokeLinecap="round"
                />
            )}
            {/* Server verification corner badge */}
            {badgeColor && (
                <g transform="translate(15.5, 15.5)">
                    <circle cx="4" cy="4" r="5.2" fill="var(--background-base-lower, #1e1f22)" />
                    <circle cx="4" cy="4" r="4.1" fill={badgeColor} />
                    {status === "confirmed" && (
                        <path
                            d="M2.2 4.1 3.5 5.4 5.9 2.8"
                            stroke="#ffffff"
                            strokeWidth="1.4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            fill="none"
                        />
                    )}
                    {status === "mismatch" && (
                        <>
                            <line x1="4" y1="1.9" x2="4" y2="4.4" stroke="#ffffff" strokeWidth="1.4" strokeLinecap="round" />
                            <circle cx="4" cy="6" r="0.7" fill="#ffffff" />
                        </>
                    )}
                    {status === "pending" && (
                        <circle cx="4" cy="4" r="1.4" fill="#ffffff" />
                    )}
                </g>
            )}
        </svg>
    );
}

function MiniMicIcon({ muted }: { muted: boolean; }) {
    const color = muted ? "var(--status-danger, #f23f42)" : "#23a55a";
    return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
            <rect x="9" y="3" width="6" height="11" rx="3" fill={color} />
            <path d="M6 11a6 6 0 0 0 12 0" stroke={color} strokeWidth="2" strokeLinecap="round" />
            <line x1="12" y1="17" x2="12" y2="21" stroke={color} strokeWidth="2" strokeLinecap="round" />
            {muted && (
                <line x1="3" y1="21" x2="21" y2="3" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
            )}
        </svg>
    );
}

function MiniDeafIcon({ deafened }: { deafened: boolean; }) {
    const color = deafened ? "var(--status-danger, #f23f42)" : "#23a55a";
    return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
            <path
                d="M4 13a8 8 0 0 1 16 0v3.5a2 2 0 0 1-2 2h-1.5a1.5 1.5 0 0 1-1.5-1.5v-4A1.5 1.5 0 0 1 16.5 11.5H18A6 6 0 0 0 6 11.5h1.5A1.5 1.5 0 0 1 9 13v4A1.5 1.5 0 0 1 7.5 18.5H6a2 2 0 0 1-2-2V13Z"
                fill={color}
            />
            {deafened && (
                <line x1="3" y1="21" x2="21" y2="3" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
            )}
        </svg>
    );
}

function buildTooltip(enabled: boolean, status: VerifyStatus, snap: ServerVoiceSnapshot, voiceChannelId: string | null | undefined): string {
    if (!enabled) {
        if (voiceChannelId) {
            return `FakeDeafen: OFF · Others see: ${formatServerVisibility(snap)} · Left-click: Enable · Right-click: Check state`;
        }
        return "Enable FakeDeafen (Ctrl+Shift+Q)";
    }

    switch (status) {
        case "confirmed":
            return `FakeDeafen: VERIFIED ✓ · Others see: ${formatServerVisibility(snap)} · Local mic/audio: ON · Right-click: Re-verify`;
        case "pending":
            return "FakeDeafen: Verifying with Discord server… (waiting for echo)";
        case "mismatch":
            return `⚠️ WARNING: NOT CONFIRMED! Others see: ${formatServerVisibility(snap)} · Right-click: Retry`;
        case "armed":
            return "FakeDeafen: ARMED (join a VC to apply)";
        default:
            return "Disable FakeDeafen (Ctrl+Shift+Q)";
    }
}

function FakeDeafenButton(props: UserAreaRenderProps) {
    const { currentlyEnabled, showServerStateOverlay } = settings.use(["currentlyEnabled", "showServerStateOverlay"]);
    const { status, snapshot, voiceChannelId } = useFakeDeafenSnapshot();

    const serverMuted = snapshot.selfMute || snapshot.serverMute;
    const serverDeaf = snapshot.selfDeaf || snapshot.serverDeaf;
    const showPill = currentlyEnabled && Boolean(voiceChannelId) && showServerStateOverlay;

    const pillBorder =
        status === "confirmed"
            ? "1px solid rgba(35, 165, 90, 0.75)"
            : status === "pending"
                ? "1px solid rgba(240, 178, 50, 0.75)"
                : "1px solid rgba(218, 55, 60, 0.9)";

    const pillBg =
        status === "confirmed"
            ? "rgba(35, 165, 90, 0.14)"
            : status === "pending"
                ? "rgba(240, 178, 50, 0.14)"
                : "rgba(218, 55, 60, 0.22)";

    const tooltip = buildTooltip(currentlyEnabled, status, snapshot, voiceChannelId);

    const button = (
        <UserAreaButton
            tooltipText={tooltip}
            icon={<HeadphonesIcon />}
            role="switch"
            aria-checked={currentlyEnabled}
            redGlow={status === "confirmed"}
            orangeGlow={status === "pending" || status === "mismatch"}
            plated={props?.nameplate != null}
            onClick={toggleEnabled}
            onContextMenu={reverifyOrCheck}
        />
    );

    if (!showPill) return button;

    return (
        <div style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
            <div
                onClick={reverifyOrCheck}
                onContextMenu={reverifyOrCheck}
                title={tooltip}
                style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 3,
                    padding: "3px 5px",
                    borderRadius: 6,
                    border: pillBorder,
                    background: pillBg,
                    cursor: "pointer",
                    height: 20,
                    boxSizing: "border-box",
                }}
            >
                <MiniMicIcon muted={serverMuted} />
                <MiniDeafIcon deafened={serverDeaf} />
            </div>
            {button}
        </div>
    );
}

export default definePlugin({
    name: "FakeDeafen",
    description: "Appear deafened and/or muted in voice channels while you can still hear and speak, with live server-verified mirror icons. Toggle from the user area or Ctrl+Shift+Q. Maintained by aricxoo.",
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
            syncSnapshotFromStore();
            if (settings.store.currentlyEnabled) refreshVoiceState(true);
        },
        VOICE_STATE_UPDATES(event: { voiceStates?: RawVoiceState[]; }) {
            handleVoiceStateUpdates(event);
        },
        VOICE_CHANNEL_SELECT(event: { channelId?: string | null; }) {
            wrapSocket();
            if (!event?.channelId) {
                clearVerifyTimer();
                serverSnapshot = {
                    ...serverSnapshot,
                    channelId: null,
                    selfMute: false,
                    selfDeaf: false,
                    serverMute: false,
                    serverDeaf: false,
                    confirmedFromGateway: false,
                };
                if (settings.store.currentlyEnabled) setVerifyStatus("armed");
                else setVerifyStatus("off");
                return;
            }
            if (settings.store.currentlyEnabled) {
                setVerifyStatus("pending");
                setTimeout(() => {
                    if (settings.store.currentlyEnabled) refreshVoiceState(true);
                }, 150);
            } else {
                syncSnapshotFromStore();
                emitUiUpdate();
            }
        },
    },
    start() {
        settings.store.currentlyEnabled = false;
        clearVerifyTimer();
        verifyStatus = "off";
        wrapSocket();
        syncSnapshotFromStore();
        window.addEventListener("keydown", handleKeyDown);
    },
    stop() {
        clearVerifyTimer();
        if (settings.store.currentlyEnabled) {
            settings.store.currentlyEnabled = false;
            refreshVoiceState(false);
        }
        verifyStatus = "off";
        unwrapSocket();
        cachedSocketGetter = null;
        window.removeEventListener("keydown", handleKeyDown);
    },
});
