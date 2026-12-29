import { Pressable, View } from "react-native";

/** Компактный переключатель в стиле хоста (SettingsSwitch в 0.22.4 нет). */
export function Toggle(props: {
  on: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  size?: "md" | "sm";
  /** RN-web рендерит его как data-testid — по нему raw-DOM фолбэк различает тоглы. */
  testID?: string;
}) {
  const { on, onChange, disabled, size = "md", testID } = props;
  const w = size === "sm" ? 30 : 38;
  const h = size === "sm" ? 17 : 21;
  const knob = h - 4;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      disabled={disabled}
      testID={testID}
      onPress={() => onChange(!on)}
      style={{
        width: w,
        height: h,
        borderRadius: h,
        backgroundColor: on ? "#1e9e55" : "#3a3a3a",
        justifyContent: "center",
        paddingHorizontal: 2,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <View
        style={{
          width: knob,
          height: knob,
          borderRadius: knob,
          backgroundColor: "#e8e8e8",
          transform: [{ translateX: on ? w - knob - 4 : 0 }],
        }}
      />
    </Pressable>
  );
}
