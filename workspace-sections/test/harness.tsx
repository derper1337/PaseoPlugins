import { useSyncExternalStore } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { View, Text } from "react-native";
import { SectionsView } from "../client/view";
import { suppressNativeContextMenuOnRows } from "../client/web";
import { __addBareWorkspace, __getStore, __log, __setDemo, __subscribe } from "./mock-client";

const theme = {
  colors: {
    surface0: "#141414",
    surface1: "#1f1f1f",
    surface2: "#2b2b2b",
    border: "#3a3a3a",
    foreground: "#eaeaea",
    foregroundMuted: "#9a9a9a",
    accent: "#4fa3ff",
    accentForeground: "#ffffff",
    statusSuccess: "#3fbf6f",
    statusWarning: "#e8b13f",
    statusDanger: "#e05252",
  },
  fontSize: { sm: 11 },
};

const navigation = {
  openWorkspace: (r: any) => __log(`openWorkspace ${r.id}`),
  openAgent: (r: any) => __log(`openAgent ${r.id}`),
  openTerminal: (r: any) => __log(`openTerminal ${r.id}`),
  openProject: (r: any) => __log(`openProject ${r.id}`),
};

const viewProps: any = {
  theme,
  layout: { compact: false, platform: "web" },
  active: { workspace: null, agent: null },
  navigation,
  dismiss: () => {},
};

function Log() {
  const store = useSyncExternalStore(__subscribe, __getStore, __getStore);
  return (
    <View style={{ padding: 10 }}>
      <Text style={{ color: "#ffffff", fontSize: 13, fontWeight: "700" }}>Event log</Text>
      {store.log.length === 0 ? (
        <Text style={{ color: "#777", fontSize: 11 }}>— empty —</Text>
      ) : (
        store.log.map((entry, index) => (
          <Text key={`${index}-${entry}`} style={{ color: "#9fdc9f", fontSize: 11, paddingVertical: 1 }}>
            {entry}
          </Text>
        ))
      )}
    </View>
  );
}

const queryClient = new QueryClient();
suppressNativeContextMenuOnRows();
(globalThis as any).__addBareWorkspace = __addBareWorkspace;

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
  <View style={{ flexDirection: "row", height: "100vh", backgroundColor: "#101010" }}>
    <View style={{ width: 360, borderRightWidth: 1, borderRightColor: "#333", backgroundColor: theme.colors.surface0 }}>
      <SectionsView {...viewProps} />
    </View>
    <View style={{ flex: 1, padding: 12 }}>
      <Log />
      <Text style={{ color: "#ffffff", fontSize: 13, fontWeight: "700", marginTop: 16 }}>Demo: states of "Add collapsible workspace sidebar dividers"</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
        {(["running", "finished", "problem", "read-problem", "read"] as const).map((s) => (
          <button key={s} id={`demo-${s}`} onClick={() => __setDemo(s)} style={{ padding: "6px 10px", fontSize: 12, cursor: "pointer" }}>
            {s}
          </button>
        ))}
      </View>
    </View>
  </View>
  </QueryClientProvider>,
);
