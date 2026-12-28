import { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";
import type { PluginAgentSnapshot, PluginTheme, WorkspaceIndicator } from "@getpaseo/plugin";

export type Attention = "running" | "finished" | "problem" | "read";

/** Running colour. The theme has no blue token (accent follows the theme hue), so this is fixed. */
export const RUNNING_COLOR = "#4fa3ff";

/** Map an agent to one of the four attention states. `requiresAttention` clears once the user opens the session. */
export function attentionOf(agent: PluginAgentSnapshot): Attention {
  if (agent.status === "running" || agent.status === "initializing") return "running";
  if (agent.status === "error") return "problem";
  if (!agent.requiresAttention) return "read";
  return agent.attentionReason === "finished" ? "finished" : "problem";
}

function useLoop(build: (value: Animated.Value) => Animated.CompositeAnimation, duration: number) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const animation = build(value);
    animation.start();
    return () => animation.stop();
  }, [build, duration, value]);
  return value;
}

/** Three concentric squares; exactly one is bright at a time, inner -> middle -> outer. */
export function ChaseSquares({ color, size = 12 }: { color: string; size?: number }) {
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

/** Smooth pulse between fully bright and dim. */
export function Pulse({ color, size = 7 }: { color: string; size?: number }) {
  const opacity = useLoop(
    (value) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(value, { toValue: 0.35, duration: 600, useNativeDriver: false }),
          Animated.timing(value, { toValue: 1, duration: 600, useNativeDriver: false }),
        ]),
      ),
    1200,
  );
  return (
    <Animated.View
      style={{ width: size, height: size, marginRight: 7, borderRadius: size / 2, backgroundColor: color, opacity }}
    />
  );
}

/** Hard blink: on/off, no easing. Demands attention until the session is opened. */
export function Blink({ color, size = 7 }: { color: string; size?: number }) {
  const opacity = useLoop(
    (value) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(value, { toValue: 0, duration: 220, easing: Easing.step0, useNativeDriver: false }),
          Animated.timing(value, { toValue: 1, duration: 220, easing: Easing.step0, useNativeDriver: false }),
        ]),
      ),
    440,
  );
  return (
    <Animated.View
      style={{ width: size, height: size, marginRight: 7, borderRadius: size / 2, backgroundColor: color, opacity }}
    />
  );
}

export function Dot({ color, size = 7 }: { color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, marginRight: 7, borderRadius: size / 2, backgroundColor: color }} />
  );
}

/** Agent session marker: running / unread-finished / unread-problem / read. */
export function AgentStatusDot({ agent, theme }: { agent: PluginAgentSnapshot; theme: PluginTheme }) {
  switch (attentionOf(agent)) {
    case "running":
      return <ChaseSquares color={RUNNING_COLOR} size={12} />;
    case "finished":
      return <Pulse color={theme.colors.statusSuccess} size={7} />;
    case "problem":
      return <Blink color={theme.colors.statusDanger} size={7} />;
    default:
      return <Dot color={theme.colors.border} size={7} />;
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
  return <Dot color={theme.colors[workspaceColor[indicator]]} size={7} />;
}
