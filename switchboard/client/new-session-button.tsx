import { Pressable, Text, View } from "react-native";
import { useEffect, useMemo, useState } from "react";
import { useRpc, type PluginNewWorkspaceItemProps } from "@getpaseo/plugin/client";
import { SwitchboardPopover } from "./popover";
import { statsRpc } from "../shared/rpc";
import { measurePanelAnchor, renderDomPortal, usePanelDismiss } from "./web";

/** Жёлтый warn-акцент: выделяется на зелёном терминальном фоне Cogmind. */
const YELLOW = "#d4d43a";

/** RN-web рендерит testID как data-testid — по ним панель ищет якорь и чужие клики. */
const ANCHOR_TEST_ID = "switchboard-anchor";
const PANEL_TEST_ID = "switchboard-panel";

/**
 * Экран «Новое рабочее пространство»: warn-кнопка «Настроить инструменты».
 * Панель рендерится порталом в body — иначе stacking-контексты формы
 * перекрывают fixed-панель. Оверлей при этом полностью прозрачен для указателя
 * (pointerEvents: 'none'), интерактивна только сама панель: форма за поповером
 * не блокируется, тоглы не могут «съесть» чужие прессы. Закрытие — клик мимо
 * панели, Escape или повторный клик по кнопке (слушатели в web.ts не глотают
 * события). Панель прибита к кнопке, а не к магическим отступам от краёв окна.
 */
export function NewSessionSwitchboardItem(props: PluginNewWorkspaceItemProps) {
  const { theme, layout } = props;
  const fetchStats = useRpc(statsRpc);
  const [counts, setCounts] = useState<{ active: number; mcpOn: number } | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const s = await fetchStats({});
        setCounts({ active: s.active, mcpOn: s.mcpOn });
      } catch {
        // кнопка работает и без цифр
      }
    })();
  }, [fetchStats]);

  usePanelDismiss(open, PANEL_TEST_ID, ANCHOR_TEST_ID, () => setOpen(false));

  // Считается в момент открытия — синхронно к первому рендеру портала, без мигания.
  const pos = useMemo(() => (open ? measurePanelAnchor(ANCHOR_TEST_ID) : null), [open]);

  return (
    <View>
      <Pressable
        testID={ANCHOR_TEST_ID}
        accessibilityRole="button"
        accessibilityLabel="Настроить инструменты"
        onPress={() => setOpen((v) => !v)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          borderWidth: 1,
          borderColor: YELLOW,
          backgroundColor: "rgba(212, 212, 58, 0.07)",
          borderRadius: 4,
          paddingVertical: 10,
          paddingHorizontal: 14,
          alignSelf: "flex-start",
        }}
      >
        <Text style={{ color: YELLOW, fontSize: 15 }}>⚠️</Text>
        <Text style={{ color: YELLOW, fontSize: 13, fontWeight: "700", letterSpacing: 0.3 }}>
          Настроить инструменты
        </Text>
        {counts && (
          <Text style={{ color: "rgba(212, 212, 58, 0.55)", fontSize: 12 }}>
            {counts.active} инстр · {counts.mcpOn} MCP
          </Text>
        )}
      </Pressable>

      {open &&
        pos &&
        renderDomPortal(
          // Прозрачный для указателя слой: клики проходят сквозь него к форме.
          <View
            style={
              {
                position: "fixed",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                zIndex: 9998,
                pointerEvents: "none",
              } as any
            }
          >
            <View
              testID={PANEL_TEST_ID}
              style={
                {
                  position: "fixed",
                  top: pos.y,
                  left: pos.x,
                  zIndex: 9999,
                  pointerEvents: "auto",
                  backgroundColor: theme.colors.surface0 ?? "#141414",
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.1)",
                  borderRadius: 16,
                  overflow: "hidden",
                  boxShadow: "0 20px 60px rgba(0,0,0,0.6)",
                } as any
              }
            >
              <SwitchboardPopover
                theme={theme}
                layout={layout}
                fallback
                onStats={(s) => setCounts({ active: s.active, mcpOn: s.mcpOn })}
              />
            </View>
          </View>,
        )}
    </View>
  );
}
