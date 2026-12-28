import { useSettings, type SettingsState } from "@getpaseo/plugin/client";
import {
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
} from "@getpaseo/plugin/client/ui";
import { Text } from "react-native";
import { useState } from "react";
import { zaiConnection, type ConnectionValues } from "../shared/connection";

const SECRET_MODE_OPTIONS = [
  { label: "vk-secret key (VK_PROXY_KEY)", value: "key" },
  { label: "vk-secret token (VK_PROXY_TOKEN)", value: "token" },
];

const AUTH_SCHEME_OPTIONS = [
  { label: "Raw — Authorization: <key> (как в скрипте Z.AI)", value: "raw" },
  { label: "Bearer — Authorization: Bearer <key>", value: "bearer" },
];

type ConnSettings = SettingsState<typeof zaiConnection.schema>;

export function ZaiConnectionSettings() {
  const settings = useSettings(zaiConnection);

  if (settings.status !== "ready") {
    const label =
      settings.status === "loading"
        ? "Loading…"
        : settings.status === "invalid"
          ? `Stored settings are invalid: ${settings.error}`
          : `Settings unavailable: ${settings.error}`;
    return (
      <SettingsSection title="Z.AI connection">
        <SettingsCard>
          <SettingsRow label={label} />
        </SettingsCard>
      </SettingsSection>
    );
  }

  // key по revision: после каждого сохранения черновик URL заново сеется из сохранённого значения.
  return <ConnectionEditor key={settings.revision} settings={settings} />;
}

function ConnectionEditor({ settings }: { settings: ConnSettings }) {
  if (settings.status !== "ready") return null;
  const { values, revision, saving, saveError } = settings;
  return <Body values={values} revision={revision} saving={saving} saveError={saveError} save={settings.save} />;
}

function Body(props: {
  values: ConnectionValues;
  revision: string;
  saving: boolean;
  saveError: string | null;
  save: (values: ConnectionValues, revision: string) => Promise<boolean>;
}) {
  const { values, revision, saving, saveError, save } = props;
  const [draft, setDraft] = useState(values.baseUrl);

  const saveBaseUrl = async () => {
    const next = draft.trim();
    if (!next || next === values.baseUrl) return;
    await save({ ...values, baseUrl: next }, revision);
  };

  return (
    <SettingsSection
      title="Z.AI connection"
      info="Quota source for the Usage widget (GLM Coding Plan)"
    >
      <SettingsCard>
        <SettingsInput
          label="API base URL"
          hint="Quota endpoint: {base}/api/monitor/usage/quota/limit"
          initialValue={values.baseUrl}
          placeholder="https://api.z.ai"
          onChangeText={setDraft}
        />
        <SettingsAction
          label="Apply base URL"
          actionLabel={saving ? "Saving…" : "Save"}
          disabled={saving || !draft.trim() || draft.trim() === values.baseUrl}
          onPress={() => {
            void saveBaseUrl();
          }}
        />
        {saveError ? <SettingsRow label="Save failed" error={saveError} /> : null}
        <SettingsSelect
          label="API key secret"
          hint="Resolved at each refresh via: sudo -n /usr/local/bin/vk-secret <mode>"
          value={values.secretMode}
          options={SECRET_MODE_OPTIONS}
          onValueChange={(v) => {
            void save({ ...values, secretMode: v as ConnectionValues["secretMode"] }, revision);
          }}
        />
        <SettingsSelect
          label="Authorization header"
          value={values.authScheme}
          options={AUTH_SCHEME_OPTIONS}
          onValueChange={(v) => {
            void save({ ...values, authScheme: v as ConnectionValues["authScheme"] }, revision);
          }}
        />
      </SettingsCard>
      <SettingsCard>
        <SettingsRow label="Secrets">
          <Text style={{ fontSize: 13, opacity: 0.7 }}>
            The key is never stored by the plugin, shown on screen, or written to logs.
            It is resolved from ~/.secrets.env through vk-secret at every refresh and kept
            only in daemon memory for the duration of the request. Values refresh
            automatically about every 5 minutes while the Usage widget is open.
          </Text>
        </SettingsRow>
      </SettingsCard>
    </SettingsSection>
  );
}
