import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Animated, View, type GestureResponderEvent } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import type { WorkspaceRef } from "@getpaseo/plugin/client";

export type DragPayload =
  | { kind: "workspace"; ref: WorkspaceRef; label: string }
  | { kind: "section"; sectionId: string; label: string }
  /** A whole project (all its sessions in one place) moves as one unit. */
  | { kind: "project"; projectKey: string; label: string };

export type PayloadKind = DragPayload["kind"];

export interface DropTargetInfo {
  kind: "section" | "unsorted" | "row" | "project";
  sectionId?: string;
  /** For "row": the workspace being dropped onto (insert before/after it by `half`). */
  rowKey?: string;
  /** For "row": all workspace keys of the same project group, in displayed order. */
  siblings?: readonly string[];
  /** For "project": the project being dropped onto (insert before/after it by `half`). */
  projectKey?: string;
  /** For "project": project keys of the same container, in displayed order. */
  projectSiblings?: readonly string[];
  /** For "project": height of the header row inside the zone. before/after is decided against it,
   *  not against the whole (tall) project block, so "drop below the header" means "after". */
  headerHeight?: number;
}

export interface ActiveDrop {
  key: string;
  half: "before" | "after";
}

export interface Measurable {
  measureInWindow(callback: (x: number, y: number, width: number, height: number) => void): void;
}

export type DropDropHandler = (
  payload: DragPayload,
  target: { key: string; info: DropTargetInfo; half: "before" | "after" },
) => void;

export interface OwnHandleProps {
  onStartShouldSetResponderCapture: (event: GestureResponderEvent) => boolean;
  onResponderGrant: (event: GestureResponderEvent) => void;
  onResponderMove: (event: GestureResponderEvent) => void;
  onResponderRelease: (event: GestureResponderEvent) => void;
  onResponderTerminate: (event: GestureResponderEvent) => void;
  onResponderTerminationRequest: () => boolean;
}

export interface DragController {
  /**
   * Own-claim handles: the element claims the responder on press (capture), so no inner
   * Pressable can win the negotiation. Tap is detected manually via `onTap`; a move past
   * the claim distance starts the drag.
   */
  ownHandles(payload: DragPayload, opts?: { disabled?: boolean; onTap?: () => void }): OwnHandleProps;
  register(
    key: string,
    getRef: () => Measurable | null,
    getInfo: () => DropTargetInfo,
    accepts: PayloadKind | "any",
    priority: number,
  ): void;
  unregister(key: string): void;
  remeasure(): void;
  drag: { payload: DragPayload; active: boolean } | null;
  activeDrop: ActiveDrop | null;
  /** Absolute page Y of the pointer, updated while a drag is in progress. */
  pointerY: Animated.Value;
}

/** Pixels of pointer travel before a press turns into a drag. */
const CLAIM_DISTANCE = 4;

/**
 * Pointer position in window (viewport) coordinates. Drop zones are measured with
 * getBoundingClientRect, which is also viewport-relative, so both sides must use the
 * same space. `pageX/pageY` include document scroll and would miss when the app shell
 * is scrolled; `clientX/clientY` are always viewport-relative.
 */
interface TouchLike {
  clientX?: number;
  clientY?: number;
  pageX?: number;
  pageY?: number;
}
/** First touch of a native touch event; null for mouse, pen and keyboard events. */
export function firstTouch(nativeEvent: unknown): TouchLike | null {
  const raw = nativeEvent as { changedTouches?: ArrayLike<TouchLike>; touches?: ArrayLike<TouchLike> } | null;
  return raw?.changedTouches?.[0] ?? raw?.touches?.[0] ?? null;
}

/** Window coordinates of a pointer, as RNW delivers it: directly on mouse/pen events, on the touch for touch events. */
export function pointerPosition(nativeEvent: unknown): { x: number; y: number } {
  const raw = (nativeEvent ?? {}) as TouchLike;
  const touch = firstTouch(nativeEvent);
  return {
    x: touch?.clientX ?? raw.clientX ?? touch?.pageX ?? raw.pageX ?? 0,
    y: touch?.clientY ?? raw.clientY ?? touch?.pageY ?? raw.pageY ?? 0,
  };
}

function pointerOf(event: GestureResponderEvent): { x: number; y: number } {
  return pointerPosition(event.nativeEvent);
}

export function useDragController(onDrop: DropDropHandler): DragController {
  const dbg = (tag: string, extra?: unknown) => {
    const host = globalThis as { __dragDebug?: boolean; __dbg?: string[] };
    if (host.__dragDebug) {
      const line = extra === undefined ? tag : `${tag} ${JSON.stringify(extra)}`;
      host.__dbg = (host.__dbg || []).slice(-200).concat(line);
    }
  };
  const zonesRef = useRef(
    new Map<
      string,
      {
        getRef: () => Measurable | null;
        getInfo: () => DropTargetInfo;
        accepts: PayloadKind | "any";
        priority: number;
      }
    >(),
  );
  const rectsRef = useRef(new Map<string, { y: number; h: number }>());
  const startRef = useRef<{ x: number; y: number } | null>(null);
  /** Start of the current press; in a ref because handle props are rebuilt on every render. */
  const grantRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const pointerRef = useRef(0);
  const dragRef = useRef<{ payload: DragPayload; active: boolean } | null>(null);
  const [drag, setDrag] = useState<{ payload: DragPayload; active: boolean } | null>(null);
  const [activeDrop, setActiveDrop] = useState<ActiveDrop | null>(null);
  const pointerY = useRef(new Animated.Value(0)).current;
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;

  const measureAll = useCallback(() => {
    rectsRef.current.clear();
    for (const [key, zone] of zonesRef.current) {
      const node = zone.getRef();
      if (!node) continue;
      // On web the host node exposes getBoundingClientRect and RNW's measureInWindow is
      // async (setTimeout 0), which would leave the cache empty for the whole drag.
      const syncNode = node as unknown as {
        getBoundingClientRect?: () => { top: number; height: number };
      };
      if (typeof syncNode.getBoundingClientRect === "function") {
        const rect = syncNode.getBoundingClientRect();
        rectsRef.current.set(key, { y: rect.top, h: rect.height });
        dbg("zone", { key, top: Math.round(rect.top), h: Math.round(rect.height) });
      } else {
        node.measureInWindow((_x, y, _width, h) => rectsRef.current.set(key, { y, h }));
      }
    }
  }, []);

  const hitTest = useCallback((): ActiveDrop | null => {
    const kind = dragRef.current?.payload.kind;
    if (!kind) return null;
    const draggedKey =
      dragRef.current?.payload.kind === "workspace" ? dragRef.current.payload.ref.key : null;
    const pointer = pointerRef.current;
    dbg("hit", { y: Math.round(pointer), zones: rectsRef.current.size });
    let best: ActiveDrop | null = null;
    let bestPriority = Number.POSITIVE_INFINITY;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const [key, rect] of rectsRef.current) {
      const zone = zonesRef.current.get(key);
      if (!zone) continue;
      if (zone.accepts !== "any" && zone.accepts !== kind) continue;
      const info = zone.getInfo();
      // The dragged row is never its own target; otherwise the insertion line freezes on it at grab time.
      if (info.kind === "row" && info.rowKey === draggedKey) continue;
      // Rows are fine targets: snap when the pointer is within the row or close to it, so the
      // line tracks the pointer continuously across gaps between rows.
      const near = info.kind === "row" ? 8 : 0;
      if (pointer < rect.y - near || pointer > rect.y + rect.h + near) continue;
      const distance = info.kind === "row"
        ? pointer < rect.y ? rect.y - pointer : pointer > rect.y + rect.h ? pointer - (rect.y + rect.h) : 0
        : 0;
      if (zone.priority < bestPriority || (zone.priority === bestPriority && distance < bestDistance)) {
        bestPriority = zone.priority;
        bestDistance = distance;
        const split = zone.getInfo().kind === "project" && zone.getInfo().headerHeight
          ? rect.y + Math.min(zone.getInfo().headerHeight!, rect.h) / 2
          : rect.y + rect.h / 2;
        best = { key, half: pointer < split ? "before" : "after" };
      }
    }
    return best;
  }, []);

  const reset = useCallback(() => {
    dragRef.current = null;
    startRef.current = null;
    grantRef.current = null;
    setDrag(null);
    setActiveDrop(null);
  }, []);

  const register = useCallback<DragController["register"]>((key, getRef, getInfo, accepts, priority) => {
    zonesRef.current.set(key, { getRef, getInfo, accepts, priority });
  }, []);
  const unregister = useCallback<DragController["unregister"]>((key) => {
    zonesRef.current.delete(key);
    rectsRef.current.delete(key);
  }, []);

  const ownHandles = useCallback<DragController["ownHandles"]>((payload, opts) => {
    return {
      onStartShouldSetResponderCapture: () => {
        const want = !opts?.disabled;
        dbg(`ownCapture:${payload.kind}:${want}`);
        return want;
      },
      onResponderGrant: (event) => {
        const p = pointerOf(event);
        dbg("ownGrant", p);
        grantRef.current = { x: p.x, y: p.y, t: Date.now() };
        pointerRef.current = p.y;
        pointerY.setValue(p.y);
      },
      onResponderMove: (event) => {
        const p = pointerOf(event);
        const start = grantRef.current;
        dbg("ownMove", { hasGrant: !!start, active: !!dragRef.current });
        pointerRef.current = p.y;
        pointerY.setValue(p.y);
        if (opts?.disabled) return;
        if (!start) return;
        if (!dragRef.current) {
          const dist = Math.hypot(p.x - start.x, p.y - start.y);
          if (dist > CLAIM_DISTANCE) {
            dragRef.current = { payload, active: true };
            setDrag({ payload, active: true });
            measureAll();
          }
        }
        if (dragRef.current) {
          if (rectsRef.current.size === 0) measureAll();
          const next = hitTest();
          setActiveDrop((prev) =>
            prev?.key === next?.key && prev?.half === next?.half ? prev : next,
          );
        }
      },
      onResponderRelease: (event) => {
        dbg(`ownRelease:active=${!!dragRef.current?.active}`, { y: Math.round(pointerRef.current) });
        const current = dragRef.current;
        const start = grantRef.current;
        // Zones may have scrolled or re-laid out during the drag: re-measure right before resolving.
        if (current?.active) measureAll();
        const target = current?.active ? hitTest() : null;
        dbg("dropTarget", target ? { key: target.key, half: target.half } : null);
        const zone = target ? zonesRef.current.get(target.key) : undefined;
        reset();
        if (current?.active && target && zone) {
          onDropRef.current(current.payload, {
            key: target.key,
            info: zone.getInfo(),
            half: target.half,
          });
          return;
        }
        if (opts?.onTap && start) {
          const p = pointerOf(event);
          const dist = Math.hypot(p.x - start.x, p.y - start.y);
          if (dist <= CLAIM_DISTANCE && Date.now() - start.t < 600) opts.onTap();
        }
      },
      onResponderTerminate: reset,
      // Give the gesture up while not dragging (e.g. ScrollView wants to scroll); keep it while dragging.
      onResponderTerminationRequest: () => !dragRef.current?.active,
    };
  }, [hitTest, measureAll, pointerY, reset]);

  return {
    ownHandles,
    register,
    unregister,
    remeasure: measureAll,
    drag,
    activeDrop,
    pointerY,
  };
}

export function samePayload(a: DragPayload, b: DragPayload): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "workspace" && b.kind === "workspace") return a.ref.key === b.ref.key;
  if (a.kind === "section" && b.kind === "section") return a.sectionId === b.sectionId;
  return false;
}

export type DropIndicator = "none" | "tint" | "top" | "bottom";

export function DropZone({
  controller,
  zoneKey,
  info,
  accepts = "any",
  priority = 1,
  indicator,
  accent,
  tint,
  style,
  children,
}: {
  controller: DragController;
  zoneKey: string;
  info: DropTargetInfo;
  accepts?: PayloadKind | "any";
  /** Lower wins when several zones contain the pointer. Headers use 0, whole areas 1. */
  priority?: number;
  indicator: DropIndicator;
  accent: string;
  tint: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const ref = useRef<ComponentRef<typeof View> | null>(null);
  const infoRef = useRef(info);
  infoRef.current = info;
  const acceptsRef = useRef(accepts);
  acceptsRef.current = accepts;
  const priorityRef = useRef(priority);
  priorityRef.current = priority;
  useEffect(() => {
    controller.register(
      zoneKey,
      () => ref.current,
      () => infoRef.current,
      acceptsRef.current,
      priorityRef.current,
    );
    return () => controller.unregister(zoneKey);
  }, [controller, zoneKey]);
  return (
    <View style={style} ref={ref}>
      {children}
      {indicator === "tint" ? (
        // Outline, not a fill: a filled overlay would cover the rows inside a tall zone.
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 2,
            right: 2,
            top: 0,
            bottom: 0,
            borderRadius: 6,
            borderWidth: 1.5,
            borderColor: accent,
            backgroundColor: `${tint}66`,
          }}
        />
      ) : null}
      {indicator === "top" || indicator === "bottom" ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 8,
            right: 8,
            height: 2,
            borderRadius: 1,
            backgroundColor: accent,
            ...(indicator === "top" ? { top: 0 } : { bottom: 0 }),
          }}
        />
      ) : null}
    </View>
  );
}
