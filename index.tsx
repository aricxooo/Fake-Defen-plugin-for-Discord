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
const WATCHDOG_INTERVAL_MS = 15000;
const MAX_AUTO_RETRIES = 2;
const MIRROR_ATTR = "data-fd-mirror-icon";
const HIDDEN_ATTR = "data-fd-hidden";
const ORIG_DISPLAY_ATTR = "data-fd-orig-display";
const SVG_NS = "http://www.w3.org/2000/svg";

// Exact native Discord icon paths (24x24 viewBox)
const DISCORD_DEAF_PATH = "M22.7 2.7a1 1 0 0 0-1.4-1.4l-20 20a1 1 0 1 0 1.4 1.4l20-20ZM17.06 2.94a.48.48 0 0 0-.11-.77A11 11 0 0 0 2.18 16.94c.14.3.53.35.76.12l3.2-3.2c.25-.25.15-.68-.2-.76a5 5 0 0 0-1.02-.1H3.05a9 9 0 0 1 12.66-9.2c.2.09.44.05.59-.1l.76-.76ZM20.2 8.28a.52.52 0 0 1 .1-.58l.76-.76a.48.48 0 0 1 .77.11 11 11 0 0 1-4.5 14.57c-1.27.71-2.73.23-3.55-.74a3.1 3.1 0 0 1-.17-3.78l1.38-1.97a5 5 0 0 1 4.1-2.13h1.86a9.1 9.1 0 0 0-.75-4.72ZM10.1 17.9c.25-.25.65-.18.74.14a3.1 3.1 0 0 1-.62 2.84 2.85 2.85 0 0 1-3.55.74.16.16 0 0 1-.04-.25l3.48-3.48Z";
const DISCORD_MUTE_PATH = "m2.7 22.7 20-20a1 1 0 0 0-1.4-1.4l-20 20a1 1 0 1 0 1.4 1.4ZM10.8 17.32c-.21.21-.1.58.2.62V20H9a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2h-2v-2.06A8 8 0 0 0 20 10a1 1 0 0 0-2 0c0 1.45-.52 2.79-1.38 3.83l-.02.02A5.99 5.99 0 0 1 12.32 16a.52.52 0 0 0-.34.15l-1.18 1.18ZM15.36 4.52c.15-.15.19-.38.08-.56A4 4 0 0 0 8 6v4c0 .3.03.58.1.86.07.34.49.43.74.18l6.52-6.52ZM5.06 13.98c.16.28.53.31.75.09l.75-.75c.16-.16.19-.4.08-.61A5.97 5.97 0 0 1 6 10a1 1 0 0 0-2 0c0 1.45.39 2.81 1.06 3.98Z";

let domObserver: MutationObserver | null = null;
let mirrorRafId: number | null = null;
let isApplyingMirror = false;
let watchdogTimer: ReturnType<typeof setInterval> | null = null;
let autoRetryCount = 0;
let lastMirrorLogKey = "";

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
    scheduleDomMirror();
    uiListeners.forEach(fn => {
        try {
            fn();
        } catch { }
    });
}

function getDesiredMirrorKind(): "deaf" | "mute" | null {
    if (!settings.store.currentlyEnabled) return null;
    if (!settings.store.mirrorOnCallTile) return null;
    if (verifyStatus !== "confirmed") return null;
    if (!serverSnapshot.confirmedFromGateway || !serverSnapshot.channelId) return null;

    if (serverSnapshot.selfDeaf || serverSnapshot.serverDeaf) return "deaf";
    if (serverSnapshot.selfMute || serverSnapshot.serverMute) return "mute";
    return null;
}

function createMirrorSvg(kind: "deaf" | "mute", size: number, color: string, marginRight: string, refClassName?: string): SVGSVGElement {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute(MIRROR_ATTR, kind);
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("aria-hidden", "true");
    if (refClassName) svg.setAttribute("class", refClassName);
    svg.style.color = color;
    svg.style.fill = color;
    svg.style.flexShrink = "0";
    svg.style.display = "block";
    if (marginRight) svg.style.marginRight = marginRight;

    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("fill", "currentColor");
    path.setAttribute("d", kind === "deaf" ? DISCORD_DEAF_PATH : DISCORD_MUTE_PATH);
    svg.appendChild(path);
    return svg;
}

function restoreElementVisibility(el: HTMLElement) {
    if (!el.hasAttribute(HIDDEN_ATTR)) return;
    const orig = el.getAttribute(ORIG_DISPLAY_ATTR) ?? "";
    if (orig) el.style.setProperty("display", orig);
    else el.style.removeProperty("display");
    el.removeAttribute(HIDDEN_ATTR);
    el.removeAttribute(ORIG_DISPLAY_ATTR);
}

function hideElementTemporarily(el: HTMLElement) {
    if (el.hasAttribute(HIDDEN_ATTR)) return;
    el.setAttribute(ORIG_DISPLAY_ATTR, el.style.display);
    el.setAttribute(HIDDEN_ATTR, "1");
    el.style.setProperty("display", "none", "important");
}

function restoreAllMirroredIcons() {
    if (typeof document === "undefined") return;
    const prev = isApplyingMirror;
    isApplyingMirror = true;
    try {
        document.querySelectorAll(`[${MIRROR_ATTR}]`).forEach(el => el.remove());
        document.querySelectorAll<HTMLElement>(`[${HIDDEN_ATTR}]`).forEach(restoreElementVisibility);
    } finally {
        isApplyingMirror = prev;
    }
}

function elementBelongsToUser(root: Element, myId: string): boolean {
    const imgs = root.querySelectorAll("img[src]");
    for (const img of imgs) {
        const src = img.getAttribute("src") ?? "";
        if (src.includes(`/${myId}/`)) return true;
    }
    const styled = root.querySelectorAll<HTMLElement>("[style*='background-image']");
    for (const el of styled) {
        if ((el.style.backgroundImage ?? "").includes(`/${myId}/`)) return true;
    }
    return false;
}

function containerHasOtherAvatar(root: Element, myId: string): boolean {
    const imgs = root.querySelectorAll("img[src]");
    for (const img of imgs) {
        const src = img.getAttribute("src") ?? "";
        const m = src.match(/\/(?:avatars|users)\/(\d{15,22})\//);
        if (m && m[1] !== myId) return true;
    }
    return false;
}

function isVoiceStatusSvg(svg: SVGElement, isOverlayPill: boolean): boolean {
    if (svg.hasAttribute(MIRROR_ATTR)) return false;
    if (isOverlayPill) {
        if (svg.closest("button")) return false;
        const rect = svg.getBoundingClientRect();
        if (rect.width > 28 || rect.height > 28) return false;
        return true;
    }
    const paths = svg.querySelectorAll("path");
    for (const p of paths) {
        const d = p.getAttribute("d") ?? "";
        if (
            d.includes("17.06 2.94") || // DeafIcon
            d.includes("10.8 17.32") || // MutedIcon
            d.includes("15.36 4.52") || // MutedIcon alt
            d.includes("22.7 2.7") ||   // Slashed status icon
            d.includes("2.7 22.7") ||   // Slashed status icon
            d.includes("12 2a4 4") ||   // Mic icon
            d.includes("12 2c.33") ||   // MuteIconOther
            d.includes("21.76.83")      // DeafenIconOther
        ) {
            return true;
        }
    }
    return false;
}

function findUsernameAnchor(container: HTMLElement): HTMLElement | null {
    // Prefer direct child that holds the username text (e.g. overlayTitleText) so we insert beside it in the flex row, not inside it
    for (const child of Array.from(container.children)) {
        if (!(child instanceof HTMLElement)) continue;
        if (child.hasAttribute(MIRROR_ATTR) || child.hasAttribute(HIDDEN_ATTR)) continue;
        if ((child.textContent ?? "").trim().length > 0) {
            return child;
        }
    }
    return null;
}

function patchIconContainer(container: HTMLElement, kind: "deaf" | "mute", fallbackSize: number, fallbackColor: string, marginRight: string, isOverlayPill: boolean) {
    // Remove stale mirror if kind changed
    const existingMirror = container.querySelector<SVGSVGElement>(`[${MIRROR_ATTR}]`);
    if (existingMirror && existingMirror.getAttribute(MIRROR_ATTR) !== kind) {
        existingMirror.remove();
    }

    // Match size, color, className & exact inline DOM slot of any native Discord icon inside this container
    let size = fallbackSize;
    let color = fallbackColor;
    let refClassName: string | undefined;
    let insertAnchor: HTMLElement | null = null;
    let refMarginRight: string | null = null;

    const svgs = container.querySelectorAll("svg");
    for (const svg of svgs) {
        if (!isVoiceStatusSvg(svg, isOverlayPill)) continue;
        const rect = svg.getBoundingClientRect();
        if (rect.width >= 12 && rect.width <= 24) {
            size = Math.round(rect.width);
        }
        const cls = svg.getAttribute("class");
        if (cls && !refClassName) refClassName = cls;
        try {
            const computed = window.getComputedStyle(svg);
            if (computed?.color && computed.color !== "rgba(0, 0, 0, 0)") {
                color = computed.color;
            }
            if (computed?.marginRight && computed.marginRight !== "0px" && !refMarginRight) {
                refMarginRight = computed.marginRight;
            }
        } catch { }

        const parent = svg.parentElement;
        const host = (parent && parent !== container && !(parent.textContent ?? "").trim() && parent.children.length === 1)
            ? parent as HTMLElement
            : svg as unknown as HTMLElement;
        if (!insertAnchor) insertAnchor = host;
        hideElementTemporarily(host);
    }

    // Insert our server-confirmed icon once at the exact inline slot (never stacked on top!)
    if (!container.querySelector(`[${MIRROR_ATTR}="${kind}"]`)) {
        const textAnchor = !insertAnchor ? findUsernameAnchor(container) : null;
        const targetParent = insertAnchor?.parentElement ?? textAnchor?.parentElement ?? container;

        let needsGapMargin = marginRight;
        if (refMarginRight) {
            needsGapMargin = refMarginRight;
        } else {
            try {
                const parentStyle = window.getComputedStyle(targetParent);
                const gap = parentStyle?.columnGap || parentStyle?.gap || "";
                if (gap && gap !== "normal" && gap !== "0px") {
                    needsGapMargin = "0px";
                }
            } catch { }
        }

        const mirror = createMirrorSvg(kind, size, color, needsGapMargin, refClassName);
        if (insertAnchor && insertAnchor.parentElement) {
            insertAnchor.parentElement.insertBefore(mirror, insertAnchor);
        } else if (textAnchor && textAnchor.parentElement) {
            textAnchor.parentElement.insertBefore(mirror, textAnchor);
        } else {
            container.insertBefore(mirror, container.firstChild);
        }
    }
}

function deduplicateNested(elements: HTMLElement[]): HTMLElement[] {
    return elements.filter(el => !elements.some(other => other !== el && other.contains(el)));
}

function promoteToOuterPill(el: HTMLElement): HTMLElement {
    const cls = typeof el.className === "string" ? el.className : "";
    const parent = el.parentElement;
    if (!parent) return el;

    // If we matched an inner text wrapper (e.g. overlayTitleText) or our element has no SVG while its flex-row parent does, use the outer pill!
    const isInnerText = cls.includes("Text") || cls.includes("text") || cls.includes("Name") || cls.includes("name");
    const hasSvg = el.querySelector("svg") !== null;
    const parentHasSvg = parent.querySelector("svg") !== null;

    if (isInnerText || (!hasSvg && parentHasSvg)) {
        try {
            const style = window.getComputedStyle(parent);
            if (style.display.includes("flex") && !style.flexDirection.startsWith("column")) {
                return parent;
            }
        } catch {
            return parent;
        }
    }
    return el;
}

function findSelfCallTilePills(myId: string, displayNames: string[]): HTMLElement[] {
    const raw = new Set<HTMLElement>();
    const candidates = document.querySelectorAll<HTMLElement>(
        '[class*="overlayTitle"], [class*="tile"] [class*="title"], [class*="Tile"] [class*="title"]'
    );

    for (const candidate of candidates) {
        const pill = promoteToOuterPill(candidate);
        let node: HTMLElement | null = pill.parentElement;
        let matched = false;
        let steps = 0;

        // Walk up safely — stop ONLY if we hit a multi-user container with someone else's avatar
        while (node && steps < 9) {
            if (containerHasOtherAvatar(node, myId)) break;
            if (elementBelongsToUser(node, myId)) {
                matched = true;
                break;
            }
            node = node.parentElement;
            steps++;
        }

        // Default-avatar fallback: exact display name inside a container with no other user's avatar
        if (!matched) {
            const text = (pill.textContent ?? "").trim();
            if (text && displayNames.some(n => text === n)) {
                const parent = pill.parentElement?.parentElement;
                if (parent && !containerHasOtherAvatar(parent, myId)) {
                    matched = true;
                }
            }
        }

        if (matched) raw.add(pill);
    }

    return deduplicateNested(Array.from(raw));
}

function findSelfVoiceSidebarRows(myId: string): HTMLElement[] {
    const results = new Set<HTMLElement>();
    const rows = document.querySelectorAll<HTMLElement>('[class*="voiceUser"]');

    for (const row of rows) {
        if (containerHasOtherAvatar(row, myId)) continue;
        if (elementBelongsToUser(row, myId)) {
            results.add(row);
        }
    }

    return deduplicateNested(Array.from(results));
}

function applyDomMirror() {
    if (typeof document === "undefined") return;
    if (isApplyingMirror) return;

    const kind = getDesiredMirrorKind();
    const myId = UserStore?.getCurrentUser?.()?.id;

    if (!kind || !myId) {
        if (lastMirrorLogKey) {
            lastMirrorLogKey = "";
        }
        restoreAllMirroredIcons();
        return;
    }

    const user = UserStore.getCurrentUser();
    const displayNames = [user?.globalName, user?.username].filter((v): v is string => Boolean(v));

    isApplyingMirror = true;
    try {
        const activePills = new Set<HTMLElement>();
        const activeRowContainers = new Set<HTMLElement>();

        // 1. Voice call / stream tile overlay pills (e.g. [🎧 aricxoo])
        const pills = findSelfCallTilePills(myId, displayNames);
        for (const pill of pills) {
            activePills.add(pill);
            patchIconContainer(pill, kind, 16, "currentColor", "4px", true);
        }

        // 2. VC member list sidebar row (right-side status icons)
        const rows = findSelfVoiceSidebarRows(myId);
        for (const row of rows) {
            let icons = row.querySelector<HTMLElement>('[class*="icons"]');
            if (!icons) {
                const content = row.querySelector<HTMLElement>('[class*="content"]') ?? row;
                icons = document.createElement("div");
                icons.setAttribute(MIRROR_ATTR, "icons-wrap");
                icons.style.display = "inline-flex";
                icons.style.alignItems = "center";
                icons.style.marginLeft = "auto";
                icons.style.paddingRight = "4px";
                content.appendChild(icons);
            }
            activeRowContainers.add(icons);
            patchIconContainer(icons, kind, 16, "var(--channels-default, #949ba4)", "0px", false);
        }

        const logKey = `${kind}:${pills.length}:${rows.length}`;
        if (logKey !== lastMirrorLogKey) {
            lastMirrorLogKey = logKey;
            logger.info(`DOM mirror (${kind}): matched ${pills.length} call tile(s), ${rows.length} sidebar row(s)`);
        }

        // Clean up any mirrors that no longer match active self tiles/rows
        document.querySelectorAll(`[${MIRROR_ATTR}]`).forEach(el => {
            if (el.getAttribute(MIRROR_ATTR) === "icons-wrap") {
                if (!activeRowContainers.has(el as HTMLElement)) el.remove();
                return;
            }
            const insideActive = Array.from(activePills).some(p => p.contains(el))
                || Array.from(activeRowContainers).some(c => c.contains(el));
            if (!insideActive) {
                el.remove();
            }
        });
        document.querySelectorAll<HTMLElement>(`[${HIDDEN_ATTR}]`).forEach(el => {
            const insideActive = Array.from(activePills).some(p => p.contains(el))
                || Array.from(activeRowContainers).some(c => c.contains(el));
            if (!insideActive) restoreElementVisibility(el);
        });
    } finally {
        isApplyingMirror = false;
    }
}

function scheduleDomMirror() {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    if (mirrorRafId !== null) return;
    mirrorRafId = window.requestAnimationFrame(() => {
        mirrorRafId = null;
        applyDomMirror();
    });
}

function ensureDomObserver() {
    if (typeof document === "undefined" || domObserver) return;
    domObserver = new MutationObserver(() => {
        if (isApplyingMirror) return;
        if (!getDesiredMirrorKind()) return;
        scheduleDomMirror();
    });
    domObserver.observe(document.body, { childList: true, subtree: true });
}

function teardownDomObserver() {
    if (mirrorRafId !== null && typeof window !== "undefined") {
        window.cancelAnimationFrame(mirrorRafId);
        mirrorRafId = null;
    }
    if (domObserver) {
        domObserver.disconnect();
        domObserver = null;
    }
    restoreAllMirroredIcons();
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
            autoRetryCount = 0;
            setVerifyStatus("confirmed");
            return;
        }

        // Silent background auto-retry before alerting the user
        if (autoRetryCount < MAX_AUTO_RETRIES) {
            autoRetryCount++;
            logger.info(`Silent background auto-retry (${autoRetryCount}/${MAX_AUTO_RETRIES})…`);
            refreshVoiceState(true);
            return;
        }

        logger.warn("Verification failed after auto-retries: Discord server did not confirm fake voice state", serverSnapshot);
        setVerifyStatus("mismatch");
        if (settings.store.alertOnMismatch) {
            notify(`FakeDeafen error: Server did NOT confirm! Others see: ${formatServerVisibility(serverSnapshot)}`, "critical");
        }
    }, VERIFY_TIMEOUT_MS);
}

function startWatchdog() {
    if (watchdogTimer !== null) return;
    watchdogTimer = setInterval(() => {
        if (!settings.store.currentlyEnabled) return;

        // Re-wrap socket automatically in case Discord rotated/reconnected the gateway socket
        wrapSocket();

        const channelId = SelectedChannelStore?.getVoiceChannelId?.();
        if (!channelId) {
            if (verifyStatus !== "armed") setVerifyStatus("armed");
            return;
        }

        // Keep DOM mirror synced if Discord re-rendered a tile
        scheduleDomMirror();

        // Only re-send silently if state genuinely drifted while not already waiting on a send
        if (verifyTimer === null && serverSnapshot.channelId === channelId && !matchesDesiredState(serverSnapshot)) {
            logger.info("Watchdog detected drift — silently re-applying fake voice state");
            autoRetryCount = 0;
            refreshVoiceState(true);
        }
    }, WATCHDOG_INTERVAL_MS);
}

function stopWatchdog() {
    if (watchdogTimer !== null) {
        clearInterval(watchdogTimer);
        watchdogTimer = null;
    }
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
settings.def.mirrorOnCallTile.onChange = () => {
    scheduleDomMirror();
};

function setEnabled(next: boolean) {
    settings.store.currentlyEnabled = next;
    autoRetryCount = 0;
    const result = refreshVoiceState(next);
    if (result === "no_socket") {
        notify("FakeDeafen error: Gateway socket not found", "critical");
    } else if (result === "error") {
        notify("FakeDeafen error: Failed to send voice state", "critical");
    }
    // Otherwise stay silent — background auto-verification handles everything and only alerts on error!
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
        autoRetryCount = 0;
        clearVerifyTimer();
        setVerifyStatus("confirmed");
        // Silent background verification — no toast spam on normal success!
    } else if (Date.now() - lastSendAt > STALE_PACKET_GRACE_MS) {
        clearVerifyTimer();
        if (autoRetryCount < MAX_AUTO_RETRIES) {
            autoRetryCount++;
            logger.info(`Server state drifted — silent auto-retry (${autoRetryCount}/${MAX_AUTO_RETRIES})`);
            refreshVoiceState(true);
        } else {
            const wasMismatch = verifyStatus === "mismatch";
            setVerifyStatus("mismatch");
            if (!wasMismatch && settings.store.alertOnMismatch) {
                notify(`FakeDeafen error: Server reset/rejected fake state! Others see: ${formatServerVisibility(serverSnapshot)}`, "critical");
            }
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
    // Clean UI: only show a corner badge when there is an actual warning/error!
    switch (status) {
        case "mismatch": return "#da373c";  // red alert when auto-verify failed
        case "armed": return "#5865f2";     // subtle blurple dot when armed outside VC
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
        if (status === "confirmed" || status === "pending") iconColor = "var(--status-danger, #f23f42)";
        else if (status === "mismatch") iconColor = "var(--status-warning, #f0b232)";
        else if (status === "armed") iconColor = "#949cf7";
    }

    const badgeColor = getBadgeColor(status);

    return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" className={className} style={{ overflow: "visible" }}>
            <path
                d="M4 13a8 8 0 0 1 16 0v3.5a2 2 0 0 1-2 2h-1.5a1.5 1.5 0 0 1-1.5-1.5v-4A1.5 1.5 0 0 1 16.5 11.5H18A6 6 0 0 0 6 11.5h1.5A1.5 1.5 0 0 1 9 13v4A1.5 1.5 0 0 1 7.5 18.5H6a2 2 0 0 1-2-2V13Z"
                fill={iconColor}
            />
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
            {badgeColor && (
                <g transform="translate(15.5, 15.5)">
                    <circle cx="4" cy="4" r="5.2" fill="var(--background-base-lower, #1e1f22)" />
                    <circle cx="4" cy="4" r="4.1" fill={badgeColor} />
                    {status === "mismatch" && (
                        <>
                            <line x1="4" y1="1.9" x2="4" y2="4.4" stroke="#ffffff" strokeWidth="1.4" strokeLinecap="round" />
                            <circle cx="4" cy="6" r="0.7" fill="#ffffff" />
                        </>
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
            {muted ? (
                <path fill={color} d={DISCORD_MUTE_PATH} />
            ) : (
                <>
                    <rect x="9" y="3" width="6" height="11" rx="3" fill={color} />
                    <path d="M6 11a6 6 0 0 0 12 0" stroke={color} strokeWidth="2" strokeLinecap="round" />
                    <line x1="12" y1="17" x2="12" y2="21" stroke={color} strokeWidth="2" strokeLinecap="round" />
                </>
            )}
        </svg>
    );
}

function MiniDeafIcon({ deafened }: { deafened: boolean; }) {
    const color = deafened ? "var(--status-danger, #f23f42)" : "#23a55a";
    return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
            {deafened ? (
                <path fill={color} d={DISCORD_DEAF_PATH} />
            ) : (
                <path
                    d="M4 13a8 8 0 0 1 16 0v3.5a2 2 0 0 1-2 2h-1.5a1.5 1.5 0 0 1-1.5-1.5v-4A1.5 1.5 0 0 1 16.5 11.5H18A6 6 0 0 0 6 11.5h1.5A1.5 1.5 0 0 1 9 13v4A1.5 1.5 0 0 1 7.5 18.5H6a2 2 0 0 1-2-2V13Z"
                    fill={color}
                />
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
            redGlow={status === "confirmed" || status === "pending"}
            orangeGlow={status === "mismatch"}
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
        autoRetryCount = 0;
        clearVerifyTimer();
        verifyStatus = "off";
        wrapSocket();
        syncSnapshotFromStore();
        ensureDomObserver();
        startWatchdog();
        window.addEventListener("keydown", handleKeyDown);
    },
    stop() {
        clearVerifyTimer();
        stopWatchdog();
        if (settings.store.currentlyEnabled) {
            settings.store.currentlyEnabled = false;
            refreshVoiceState(false);
        }
        verifyStatus = "off";
        teardownDomObserver();
        unwrapSocket();
        cachedSocketGetter = null;
        window.removeEventListener("keydown", handleKeyDown);
    },
});
