import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Animated, View, type GestureResponderEvent } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import type { WorkspaceRef } from "@getpaseo/plugin/client";

export type DragPayload =
  | { kind: "workspace"; ref: WorkspaceRef; label: string }
  | { kind: "section"; sectionId: string; label: string };

export type PayloadKind = DragPayload["kind"];

export interface DropTargetInfo {
  kind: "section" | "unsorted";
  sectionId?: string;
  index?: number;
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

interface HandleProps {
  onStartShouldSetResponderCapture: (event: GestureResponderEvent) => boolean;
  onTouchStart: (event: GestureResponderEvent) => void;
  onMoveShouldSetResponder: (event: GestureResponderEvent) => boolean;
  onResponderGrant: (event: GestureResponderEvent) => void;
  onResponderMove: (event: GestureResponderEvent) => void;
  onResponderRelease: (event: GestureResponderEvent) => void;
  onResponderTerminate: (event: GestureResponderEvent) => void;
  onResponderTerminationRequest: () => boolean;
}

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
  handles(payload: DragPayload, opts?: { disabled?: boolean }): HandleProps;
}

/** Pixels of pointer travel before a press turns into a drag. */
const CLAIM_DISTANCE = 4;

export function useDragController(onDrop: DropDropHandler): DragController {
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
      node.measureInWindow((_x, y, _width, h) => rectsRef.current.set(key, { y, h }));
    }
  }, []);

  const hitTest = useCallback((): ActiveDrop | null => {
    const kind = dragRef.current?.payload.kind;
    if (!kind) return null;
    let best: ActiveDrop | null = null;
    let bestPriority = Number.POSITIVE_INFINITY;
    for (const [key, rect] of rectsRef.current) {
      const zone = zonesRef.current.get(key);
      if (!zone) continue;
      if (zone.accepts !== "any" && zone.accepts !== kind) continue;
      const pointer = pointerRef.current;
      if (pointer < rect.y || pointer > rect.y + rect.h) continue;
      if (zone.priority < bestPriority) {
        bestPriority = zone.priority;
        best = { key, half: pointer < rect.y + rect.h / 2 ? "before" : "after" };
      }
    }
    return best;
  }, []);

  const reset = useCallback(() => {
    dragRef.current = null;
    startRef.current = null;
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
    let grant: { x: number; y: number; t: number } | null = null;
    return {
      onStartShouldSetResponderCapture: () => !opts?.disabled,
      onResponderGrant: (event) => {
        grant = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY, t: Date.now() };
        pointerRef.current = event.nativeEvent.pageY;
        pointerY.setValue(event.nativeEvent.pageY);
      },
      onResponderMove: (event) => {
        pointerRef.current = event.nativeEvent.pageY;
        pointerY.setValue(event.nativeEvent.pageY);
        if (opts?.disabled) return;
        const start = grant;
        if (!start) return;
        if (!dragRef.current) {
          const dist = Math.hypot(event.nativeEvent.pageX - start.x, event.nativeEvent.pageY - start.y);
          if (dist > CLAIM_DISTANCE) {
            dragRef.current = { payload, active: true };
            setDrag({ payload, active: true });
            measureAll();
          }
        }
        if (dragRef.current) {
          const next = hitTest();
          setActiveDrop((prev) =>
            prev?.key === next?.key && prev?.half === next?.half ? prev : next,
          );
        }
      },
      onResponderRelease: (event) => {
        const current = dragRef.current;
        const start = grant;
        const target = current?.active ? hitTest() : null;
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
          const dist = Math.hypot(event.nativeEvent.pageX - start.x, event.nativeEvent.pageY - start.y);
          if (dist <= CLAIM_DISTANCE && Date.now() - start.t < 600) opts.onTap();
        }
      },
      onResponderTerminate: reset,
      // Give the gesture up while not dragging (e.g. ScrollView wants to scroll); keep it while dragging.
      onResponderTerminationRequest: () => !dragRef.current?.active,
    };
  }, [hitTest, measureAll, pointerY, reset]);

  const handles = useCallback<DragController["handles"]>((payload, opts) => {
    let lastMove = { x: 0, y: 0 };
    return {
      onStartShouldSetResponderCapture: (event) => {
        startRef.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
        return false;
      },
      onTouchStart: (event) => {
        startRef.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
      },
      onMoveShouldSetResponder: (event) => {
        if (opts?.disabled || dragRef.current) return false;
        lastMove = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
        const start = startRef.current;
        if (!start) return false;
        return Math.hypot(lastMove.x - start.x, lastMove.y - start.y) > CLAIM_DISTANCE;
      },
      onResponderGrant: (event) => {
        if (dragRef.current) return;
        pointerRef.current = event.nativeEvent.pageY;
        pointerY.setValue(event.nativeEvent.pageY);
        dragRef.current = { payload, active: true };
        setDrag({ payload, active: true });
        measureAll();
      },
      onResponderMove: (event) => {
        if (!dragRef.current) return;
        pointerRef.current = event.nativeEvent.pageY;
        pointerY.setValue(event.nativeEvent.pageY);
        const next = hitTest();
        setActiveDrop((prev) =>
          prev?.key === next?.key && prev?.half === next?.half ? prev : next,
        );
      },
      onResponderRelease: () => {
        const current = dragRef.current;
        const target = current?.active ? hitTest() : null;
        const zone = target ? zonesRef.current.get(target.key) : undefined;
        reset();
        if (current?.active && target && zone) {
          onDropRef.current(current.payload, {
            key: target.key,
            info: zone.getInfo(),
            half: target.half,
          });
        }
      },
      onResponderTerminate: reset,
      onResponderTerminationRequest: () => false,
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
    handles,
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
        <View
          pointerEvents="none"
          style={{ position: "absolute", left: 4, right: 4, top: 0, bottom: 0, backgroundColor: tint }}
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
