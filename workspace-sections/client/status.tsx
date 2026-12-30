import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing, View } from "react-native";
import type { PluginAgentSnapshot, PluginTheme, WorkspaceIndicator } from "@getpaseo/plugin";

export const MARKER_SIZE = 12;
/** Space between a marker and the label that follows it (session rows). */
const MARKER_SPACING = 7;

export type Attention = "running" | "finished" | "problem" | "read" | "read-problem";

/** Accessible name of each marker state; also what the harness checks project markers by. */
const ATTENTION_LABEL: Record<Attention, string> = {
  running: "Running",
  finished: "Unread answer",
  problem: "Needs attention",
  "read-problem": "Read, had an error",
  read: "Read",
};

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

/**
 * Project marker: the most demanding state among its sessions. An unread problem outranks live
 * activity (an alert must not be hidden behind progress); running outranks an unread answer (a
 * sticky unread result must not mask agents working right now — its row still pulses green).
 */
const RANK: Record<Attention, number> = { problem: 0, running: 1, finished: 2, "read-problem": 3, read: 4 };

export function projectAttention(states: readonly Attention[]): Attention {
  let best: Attention = "read";
  for (const state of states) if (RANK[state] < RANK[best]) best = state;
  return best;
}

/** Fixed hues. The theme exposes no blue; its success/danger tokens are too dim for unread markers. */
export const RUNNING_COLOR = "#4fa3ff";
/** Saturated green for an unread finished answer; clearly above the theme's surface colours. */
export const UNREAD_SUCCESS_COLOR = "#35e07a";
/** Read-but-problem: danger hue, dimmed so it never competes with unread alerts. */
export const READ_PROBLEM_COLOR = "#8a3a3a";
/** Read: a grey just one step above the dark sidebar surface. */
export const READ_COLOR = "#3a3a3a";

interface MarkerProps {
  color: string;
  size?: number;
  /** Right margin: the gap to the label that follows. */
  spacing?: number;
}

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
export function ChaseSquares({ color, size = MARKER_SIZE, spacing = MARKER_SPACING }: MarkerProps) {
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
    <View style={{ width: size, height: size, marginRight: spacing }} accessibilityLabel={ATTENTION_LABEL.running}>
      {rings}
    </View>
  );
}

/** Unread-answer breathing: slow sine between bright and medium, never near-invisible. */
const pulseLoop = (value: Animated.Value) =>
  Animated.loop(
    Animated.sequence([
      Animated.timing(value, { toValue: 0.55, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
      Animated.timing(value, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
    ]),
  );
/** Opacity wrapper for any glyph that should breathe like the unread-answer square. */
function Pulsing({ children }: { children: ReactNode }) {
  const opacity = useLoop(pulseLoop, 1800);
  return <Animated.View style={{ opacity }}>{children}</Animated.View>;
}

/** Hard blink: snaps between bright and dim, no easing. Never fully invisible, so a screenshot
 *  caught mid-blink (or a glance) still shows a red marker. Demands attention until the session is opened. */
const blinkLoop = (value: Animated.Value) =>
  Animated.loop(
    Animated.sequence([
      Animated.timing(value, { toValue: 0.3, duration: 260, easing: Easing.step0, useNativeDriver: false }),
      Animated.timing(value, { toValue: 1, duration: 260, easing: Easing.step0, useNativeDriver: false }),
    ]),
  );
/** Opacity wrapper for any glyph that should blink like the unread-problem square. */
function Blinking({ children }: { children: ReactNode }) {
  const opacity = useLoop(blinkLoop, 520);
  return <Animated.View style={{ opacity }}>{children}</Animated.View>;
}

/** Unread finished answer: a breathing square. */
export function Pulse({ color, size = MARKER_SIZE, spacing = MARKER_SPACING }: MarkerProps) {
  const opacity = useLoop(pulseLoop, 1800);
  const inset = size / 6;
  return (
    <View
      style={{ width: size, height: size, marginRight: spacing, justifyContent: "center", alignItems: "center" }}
      accessibilityLabel={ATTENTION_LABEL.finished}
    >
      <Animated.View
        style={{ width: size - inset * 2, height: size - inset * 2, borderRadius: 1.5, backgroundColor: color, opacity }}
      />
    </View>
  );
}

/** Hard blink: snaps between bright and dim, no easing. Never fully invisible, so a screenshot
 *  caught mid-blink (or a glance) still shows a red marker. Demands attention until the session is opened. */
export function Blink({ color, size = MARKER_SIZE, spacing = MARKER_SPACING }: MarkerProps) {
  const opacity = useLoop(blinkLoop, 520);
  const inset = size / 6;
  return (
    <View
      style={{ width: size, height: size, marginRight: spacing, justifyContent: "center", alignItems: "center" }}
      accessibilityLabel={ATTENTION_LABEL.problem}
    >
      <Animated.View
        style={{ width: size - inset * 2, height: size - inset * 2, borderRadius: 1.5, backgroundColor: color, opacity }}
      />
    </View>
  );
}

/** Static marker: a filled square the size of the chase indicator's inner square. */
export function Dot({ color, size = MARKER_SIZE, spacing = MARKER_SPACING, label = ATTENTION_LABEL.read }: MarkerProps & { label?: string }) {
  const inset = size / 6;
  return (
    <View
      style={{ width: size, height: size, marginRight: spacing, justifyContent: "center", alignItems: "center" }}
      accessibilityLabel={label}
    >
      <View style={{ width: size - inset * 2, height: size - inset * 2, borderRadius: 1.5, backgroundColor: color }} />
    </View>
  );
}

/** Any marker, by state: the same five visuals for a session row and a project header. */
export function AttentionDot({ attention, theme, spacing }: { attention: Attention; theme: PluginTheme; spacing?: number }) {
  switch (attention) {
    case "running":
      return <ChaseSquares color={RUNNING_COLOR} spacing={spacing} />;
    case "finished":
      return <Pulse color={UNREAD_SUCCESS_COLOR} spacing={spacing} />;
    case "problem":
      return <Blink color={theme.colors.statusDanger} spacing={spacing} />;
    case "read-problem":
      return <Dot color={READ_PROBLEM_COLOR} spacing={spacing} label={ATTENTION_LABEL["read-problem"]} />;
    default:
      return <Dot color={READ_COLOR} spacing={spacing} />;
  }
}

export const TRIANGLE_SIZE = 14;

/** Solid triangle drawn with the CSS border trick; the glyph is `width` wide and `height` tall, pointing up. */
export function FilledTriangle({ color, width, height }: { color: string; width: number; height: number }) {
  return (
    <View
      style={{
        width: 0,
        height: 0,
        borderStyle: "solid",
        borderLeftWidth: width / 2,
        borderRightWidth: width / 2,
        borderBottomWidth: height,
        borderLeftColor: "transparent",
        borderRightColor: "transparent",
        borderBottomColor: color,
      }}
    />
  );
}

const TRIANGLE_WIDTH = TRIANGLE_SIZE - 2;
const TRIANGLE_HEIGHT = 10;

/** A filled triangle in the session squares' own colours and animations; the caller rotates it. */
function TriangleGlyph({ attention, theme }: { attention: Attention; theme: PluginTheme }) {
  switch (attention) {
    case "running":
      return <ChaseTriangles color={RUNNING_COLOR} />;
    case "finished":
      return (
        <Pulsing>
          <FilledTriangle color={UNREAD_SUCCESS_COLOR} width={TRIANGLE_WIDTH} height={TRIANGLE_HEIGHT} />
        </Pulsing>
      );
    case "problem":
      return (
        <Blinking>
          <FilledTriangle color={theme.colors.statusDanger} width={TRIANGLE_WIDTH} height={TRIANGLE_HEIGHT} />
        </Blinking>
      );
    case "read-problem":
      return <FilledTriangle color={READ_PROBLEM_COLOR} width={TRIANGLE_WIDTH} height={TRIANGLE_HEIGHT} />;
    default:
      return <FilledTriangle color={READ_COLOR} width={TRIANGLE_WIDTH} height={TRIANGLE_HEIGHT} />;
  }
}

/** Two stacked filled triangles handing brightness between rim and core: the "agents at work" chase. */
export function ChaseTriangles({ color, size = TRIANGLE_SIZE }: { color: string; size?: number }) {
  const phase = useLoop(
    (value) => Animated.loop(Animated.timing(value, { toValue: 2, duration: 1000, easing: Easing.linear, useNativeDriver: false })),
    1000,
  );
  const rim = phase.interpolate({ inputRange: [0, 1, 2], outputRange: [1, 0.3, 1] });
  const core = phase.interpolate({ inputRange: [0, 1, 2], outputRange: [0.3, 1, 0.3] });
  const coreWidth = Math.round(TRIANGLE_WIDTH * 0.55);
  const coreHeight = Math.round(TRIANGLE_HEIGHT * 0.55);
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={{ position: "absolute", opacity: rim }}>
        <FilledTriangle color={color} width={TRIANGLE_WIDTH} height={TRIANGLE_HEIGHT} />
      </Animated.View>
      {/* Centred bounding boxes do not share a centroid: the core sits (H - h) / 6 lower to nest exactly. */}
      <Animated.View style={{ opacity: core, transform: [{ translateY: (TRIANGLE_HEIGHT - coreHeight) / 6 }] }}>
        <FilledTriangle color={color} width={coreWidth} height={coreHeight} />
      </Animated.View>
    </View>
  );
}

/**
 * The project's disclosure control and its status in one glyph: a filled triangle in the session
 * squares' style that points up when the project is collapsed and down when expanded (animated),
 * tinted and animated by state. The status stays visible while collapsed.
 */
export function StatusTriangle({ attention, collapsed, theme }: { attention: Attention; collapsed: boolean; theme: PluginTheme }) {
  const rotation = useRef(new Animated.Value(collapsed ? 0 : 180)).current;
  useEffect(() => {
    const animation = Animated.timing(rotation, { toValue: collapsed ? 0 : 180, duration: 160, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    animation.start();
    return () => animation.stop();
  }, [collapsed, rotation]);
  const rotate = rotation.interpolate({ inputRange: [0, 180], outputRange: ["0deg", "180deg"] });
  return (
    <Animated.View
      style={{ width: TRIANGLE_SIZE, height: TRIANGLE_SIZE, alignItems: "center", justifyContent: "center", transform: [{ rotate }] }}
      accessibilityLabel={ATTENTION_LABEL[attention]}
    >
      <TriangleGlyph attention={attention} theme={theme} />
    </Animated.View>
  );
}

/** Agent session marker: running / unread finished / unread problem / read / read problem. */
export function AgentStatusDot({ agent, theme }: { agent: PluginAgentSnapshot; theme: PluginTheme }) {
  return <AttentionDot attention={attentionOf(agent)} theme={theme} />;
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
