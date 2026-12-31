import { useState, useSyncExternalStore } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { View, Text } from "react-native";
import { createSectionsView } from "../client/view";
import { SectionsManagerScreen } from "../client/manager";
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
const SectionsView = createSectionsView((id) => console.log("openSettings", id));
(globalThis as any).__addBareWorkspace = __addBareWorkspace;

function App() {
  const [screen, setScreen] = useState<"sidebar" | "manage">("sidebar");
  const [compact, setCompact] = useState(false);
  const viewProps: any = {
    theme,
    layout: { compact, platform: "web" },
    active: { workspace: null, agent: null },
    navigation,
    dismiss: () => {},
    params: {},
    host: { id: "local", label: "local (harness)" },
    openScreen: () => {},
  };
  return (
    <View style={{ flexDirection: "row", height: "100vh", backgroundColor: "#101010" }}>
      <View style={{ width: 360, borderRightWidth: 1, borderRightColor: "#333", backgroundColor: theme.colors.surface0 }}>
        <button id="toggle-screen" onClick={() => setScreen((s) => (s === "sidebar" ? "manage" : "sidebar"))} style={{ margin: 6, fontSize: 11 }}>
          {screen === "sidebar" ? "→ Manage sections" : "→ Sidebar"}
        </button>
        <button id="toggle-compact" onClick={() => setCompact((c) => !c)} style={{ margin: 6, fontSize: 11 }}>
          compact: {compact ? "on" : "off"}
        </button>
        {screen === "sidebar" ? <SectionsView {...viewProps} /> : <SectionsManagerScreen {...viewProps} />}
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
  );
}

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <App />
  </QueryClientProvider>,
);
