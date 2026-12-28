import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, View } from "react-native";

/** Smooth height + fade collapse. Children stay mounted so layout measurement keeps working. */
export function Collapsible({ collapsed, children }: { collapsed: boolean; children: ReactNode }) {
  const progress = useRef(new Animated.Value(collapsed ? 0 : 1)).current;
  const [measured, setMeasured] = useState<number | null>(null);
  useEffect(() => {
    Animated.timing(progress, {
      toValue: collapsed ? 0 : 1,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [collapsed, progress]);
  const height = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, Math.max(measured ?? 0, 1)],
  });
  return (
    <Animated.View style={{ height, opacity: progress, overflow: "hidden" }}>
      <View
        onLayout={(event) => {
          const h = Math.ceil(event.nativeEvent.layout.height);
          if (h > 0 && h !== measured) setMeasured(h);
        }}
      >
        {children}
      </View>
    </Animated.View>
  );
}
