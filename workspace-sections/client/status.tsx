import { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginAgentSnapshot, WorkspaceIndicator } from "@getpaseo/plugin";

const token: Record<WorkspaceIndicator, keyof PluginTheme["colors"]> = {
  running: "accent",
  waiting: "accent",
  needs_input: "statusWarning",
  attention: "statusWarning",
  failed: "statusDanger",
  done: "statusSuccess",
};

export function Spinner({ color, size = 11 }: { color: string; size?: number }) {
  const rotate = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const animation = Animated.loop(
      Animated.timing(rotate, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
        useNativeDriver: false,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [rotate]);
  const track = `${color}55`; // same hue at ~33% alpha: a visible ring the arc runs along
  return (
    <View
      accessibilityLabel="Running"
      style={{ width: size, height: size, marginRight: 7, borderRadius: size / 2, borderColor: track, borderWidth: 1.5, justifyContent: "center", alignItems: "center" }}
    >
      <Animated.View
        style={{
          position: "absolute",
          left: -1.5,
          top: -1.5,
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 1.5,
          borderColor: "transparent",
          borderTopColor: color,
          borderRightColor: color,
          transform: [
            { rotate: rotate.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) },
          ],
        }}
      />
    </View>
  );
}

export function Pulse({ color, size = 7 }: { color: string; size?: number }) {
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.3, duration: 500, useNativeDriver: false }),
        Animated.timing(opacity, { toValue: 1, duration: 500, useNativeDriver: false }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [opacity]);
  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        marginRight: 7,
        borderRadius: size / 2,
        backgroundColor: color,
        opacity,
      }}
    />
  );
}

export function Dot({ color, size = 7 }: { color: string; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        marginRight: 7,
        borderRadius: size / 2,
        backgroundColor: color,
      }}
    />
  );
}

/** Status marker for a workspace: spinner while running, pulse on needs input, dot otherwise. */
export function StatusDot({ indicator, theme }: { indicator: WorkspaceIndicator; theme: PluginTheme }) {
  const color = theme.colors[token[indicator]];
  if (indicator === "running" || indicator === "waiting") return <Spinner color={color} />;
  if (indicator === "needs_input" || indicator === "attention") return <Pulse color={color} />;
  return <Dot color={color} />;
}

/** Status marker for an agent session (agents have `status` + `requiresAttention`, no indicator). */
export function AgentStatusDot({ agent, theme }: { agent: PluginAgentSnapshot; theme: PluginTheme }) {
  if (agent.status === "running" || agent.status === "initializing") {
    return <Spinner color={theme.colors.accent} size={9} />;
  }
  if (agent.requiresAttention) return <Pulse color={theme.colors.statusWarning} size={7} />;
  if (agent.status === "error") return <Dot color={theme.colors.statusDanger} size={7} />;
  if (agent.status === "idle") return <Dot color={theme.colors.statusSuccess} size={7} />;
  return <Dot color={theme.colors.border} size={7} />;
}
