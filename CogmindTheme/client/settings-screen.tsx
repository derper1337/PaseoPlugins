import { useState } from "react";
import { Platform, Text } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsAction, SettingsCard, SettingsSection, SettingsSwitch } from "@getpaseo/plugin/client/ui";
import {
  applyCogmindStyles,
  COGMIND_DEFAULTS,
  isCogmindWeb,
  loadCogmindSettings,
  saveCogmindSettings,
  type CogmindSettings,
} from "./web";

export function CogmindSettingsScreen({ theme }: PluginSurfaceProps) {
  const [settings, setSettings] = useState<CogmindSettings>(loadCogmindSettings);
  const web = isCogmindWeb();

  const update = (patch: Partial<CogmindSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveCogmindSettings(next);
    applyCogmindStyles(next);
  };

  const styles = {
    note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize?.base ?? 14, paddingVertical: 8 },
    hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize?.sm ?? 12 },
  } as const;

  return (
    <>
      {!web && (
        <SettingsSection title="CRT overlay">
          <SettingsCard>
            <Text style={styles.note}>
              CRT effects and the angular font are web/desktop-only. The Cogmind color theme itself
              applies on every platform, including phones.
            </Text>
          </SettingsCard>
        </SettingsSection>
      )}

      <SettingsSection
        title="CRT display"
        info="Scanlines, aperture grille, vignette and phosphor shimmer over the whole interface."
      >
        <SettingsCard>
          <SettingsSwitch
            label="CRT overlay"
            hint={web ? "Scanlines, RGB grille and vignette" : "Web/desktop only"}
            value={settings.crt}
            disabled={!web}
            onValueChange={(crt) => update({ crt })}
          />
          <SettingsSwitch
            label="Phosphor shimmer"
            hint="A barely visible green flicker"
            value={settings.flicker}
            disabled={!web || !settings.crt}
            onValueChange={(flicker) => update({ flicker })}
          />
          <SettingsSwitch
            label="Rolling scan band"
            hint="A dim sweep of light passing behind the panels"
            value={settings.rollBand}
            disabled={!web || !settings.crt}
            onValueChange={(rollBand) => update({ rollBand })}
          />
          <SettingsSwitch
            label="Phosphor glow"
            hint="Faint bloom around text. Turn off on low-end GPUs."
            value={settings.glow}
            disabled={!web || !settings.crt}
            onValueChange={(glow) => update({ glow })}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Type and shape">
        <SettingsCard>
          <SettingsSwitch
            label="Angular monospace font"
            hint="JetBrains Mono with full Cyrillic, inlined in the plugin (no network)"
            value={settings.font}
            disabled={!web}
            onValueChange={(font) => update({ font })}
          />
          <SettingsSwitch
            label="Square corners"
            hint="Zero border radius everywhere, like Cogmind's hard-edged panels"
            value={settings.squareCorners}
            disabled={!web}
            onValueChange={(squareCorners) => update({ squareCorners })}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection
        title="Message navigation"
        info="Sequential jumps across your own messages in the chat transcript."
      >
        <SettingsCard>
          <SettingsSwitch
            label="Jump widget (▲▼)"
            hint={web ? "▲▼ pad docked above the input box, flush with its left edge: jump to your previous / next message. Hotkeys: Mod+Alt+Up / Mod+Alt+Down." : "Web/desktop only"}
            value={settings.jumpWidget}
            disabled={!web}
            onValueChange={(jumpWidget) => update({ jumpWidget })}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Reset">
        <SettingsCard>
          <SettingsAction
            label="Restore defaults"
            hint="Scanlines, shimmer, roll band, glow, angular font, square corners"
            actionLabel="Reset"
            disabled={!web}
            onPress={() => update(COGMIND_DEFAULTS)}
          />
          <Text style={styles.hint}>
            Also available anywhere: Ctrl+K → "Cogmind: …", or Mod+Alt+C (CRT) and Mod+Alt+B
            (roll band). Settings are stored per device.
          </Text>
        </SettingsCard>
      </SettingsSection>
    </>
  );
}
