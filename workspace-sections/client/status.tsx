import { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";
import type { PluginAgentSnapshot, PluginTheme, WorkspaceIndicator } from "@getpaseo/plugin";

export const MARKER_SIZE = 12;

export type Attention = "running" | "finished" | "problem" | "read" | "read-problem";

/**
 * Map an agent to an attention state. `requiresAttention` clears once the user opens the session,
 * but `attentionReason` keeps the kind of the last result, so a read problem stays distinguishable.
 */
export function attentionOf(agent: PluginAgentSnapshot): Attention {
  if (agent.status === "running" || agent.status === "initializing") return "running";
  const problem = agent.status === "error" || (agent.attentionReason !== null && agent.attentionReason !== "finished");
  if (agent.requiresAttention) return problem ? "problem" : "finished";
  return problem ? "read-problem" : "read";
}

/** Fixed hues. The theme exposes no blue; its success/danger tokens are too dim for unread markers. */
export const RUNNING_COLOR = "#4fa3ff";
/** Saturated green for an unread finished answer; clearly above the theme's surface colours. */
export const UNREAD_SUCCESS_COLOR = "#35e07a";
/** Read-but-problem: danger hue, dimmed so it never competes with unread alerts. */
export const READ_PROBLEM_COLOR = "#8a3a3a";
/** Read: a grey just one step above the dark sidebar surface. */
export const READ_COLOR = "#3a3a3a";

/**
 * Run one looping animation for the lifetime of the component. The build function is read
 * through a ref so re-renders never restart the loop (a new inline closure each render would
 * otherwise churn the effect and call stop()/start() on every parent update).
 */
function useLoop(build: (value: Animated.Value) => Animated.CompositeAnimation, _duration: number) {
  const value = useRef(new Animated.Value(0)).current;
  const buildRef = useRef(build);
  buildRef.current = build;
  useEffect(() => {
    const animation = buildRef.current(value);
    animation.start();
    return () => animation.stop();
  }, [value]);
  return value;
}

/** Three concentric squares; exactly one is bright at a time, inner -> middle -> outer. */
export function ChaseSquares({ color, size = MARKER_SIZE }: { color: string; size?: number }) {
  const step = 1000 / 3;
  const tick = useLoop(
    (value) =>
      Animated.loop(
        Animated.timing(value, { toValue: 3, duration: 1000, easing: Easing.linear, useNativeDriver: false }),
      ),
    step,
  );
  const inset = size / 6;
  const border = Math.max(1.25, size / 8);
  const rings = [0, 1, 2].map((ring) => {
    const opacity = tick.interpolate({
      inputRange: [ring, ring + 1, ring + 2, ring + 3],
      outputRange: [1, 0.15, 0.15, 0.15],
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const pad = inset * (2 - ring);
    return (
      <Animated.View
        key={ring}
        style={{
          position: "absolute",
          top: pad,
          left: pad,
          right: pad,
          bottom: pad,
          borderWidth: border,
          borderColor: color,
          opacity,
        }}
      />
    );
  });
  return (
    <View style={{ width: size, height: size, marginRight: 7 }} accessibilityLabel="Running">
      {rings}
    </View>
  );
}

/** Gentle breathing: slow sine between bright and medium, never near-invisible. */
export function Pulse({ color, size = MARKER_SIZE }: { color: string; size?: number }) {
  const opacity = useLoop(
    (value) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(value, { toValue: 0.55, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
          Animated.timing(value, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
        ]),
      ),
    1800,
  );
  const inset = size / 6;
  return (
    <View style={{ width: size, height: size, marginRight: 7, justifyContent: "center", alignItems: "center" }}>
      <Animated.View
        style={{ width: size - inset * 2, height: size - inset * 2, borderRadius: 1.5, backgroundColor: color, opacity }}
      />
    </View>
  );
}

/** Hard blink: snaps between bright and dim, no easing. Never fully invisible, so a screenshot
 *  caught mid-blink (or a glance) still shows a red marker. Demands attention until the session is opened. */
export function Blink({ color, size = MARKER_SIZE }: { color: string; size?: number }) {
  const opacity = useLoop(
    (value) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(value, { toValue: 0.3, duration: 260, easing: Easing.step0, useNativeDriver: false }),
          Animated.timing(value, { toValue: 1, duration: 260, easing: Easing.step0, useNativeDriver: false }),
        ]),
      ),
    520,
  );
  const inset = size / 6;
  return (
    <View style={{ width: size, height: size, marginRight: 7, justifyContent: "center", alignItems: "center" }}>
      <Animated.View
        style={{ width: size - inset * 2, height: size - inset * 2, borderRadius: 1.5, backgroundColor: color, opacity }}
      />
    </View>
  );
}

/** Static marker: a filled square the size of the chase indicator's inner square. */
export function Dot({ color, size = MARKER_SIZE }: { color: string; size?: number }) {
  const inset = size / 6;
  return (
    <View style={{ width: size, height: size, marginRight: 7, justifyContent: "center", alignItems: "center" }}>
      <View style={{ width: size - inset * 2, height: size - inset * 2, borderRadius: 1.5, backgroundColor: color }} />
    </View>
  );
}

/** Agent session marker: running / unread finished / unread problem / read / read problem. */
export function AgentStatusDot({ agent, theme }: { agent: PluginAgentSnapshot; theme: PluginTheme }) {
  switch (attentionOf(agent)) {
    case "running":
      return <ChaseSquares color={RUNNING_COLOR} />;
    case "finished":
      return <Pulse color={UNREAD_SUCCESS_COLOR} />;
    case "problem":
      return <Blink color={theme.colors.statusDanger} />;
    case "read-problem":
      return <Dot color={READ_PROBLEM_COLOR} />;
    default:
      return <Dot color={READ_COLOR} />;
  }
}

const workspaceColor: Record<WorkspaceIndicator, keyof PluginTheme["colors"]> = {
  running: "accent",
  waiting: "accent",
  needs_input: "statusWarning",
  attention: "statusWarning",
  failed: "statusDanger",
  done: "statusSuccess",
};

/** Fallback for a workspace with no agent snapshot: static dot by workspace indicator. */
export function StatusDot({ indicator, theme }: { indicator: WorkspaceIndicator; theme: PluginTheme }) {
  return <Dot color={theme.colors[workspaceColor[indicator]]} />;
}
