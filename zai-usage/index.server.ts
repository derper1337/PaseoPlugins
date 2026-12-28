import type { PluginServerContext } from "@getpaseo/plugin/server";
import { zaiConnection, connectionInput } from "./shared/connection";
import { fetchZaiQuota } from "./server/zai";

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(zaiConnection);

  const accountInput = async () => {
    const state = await settings.read();
    if (state.status !== "ready") return null;
    const values = state.values;
    return {
      baseUrl: values.baseUrl,
      secretMode: values.secretMode,
      authScheme: values.authScheme,
    };
  };

  server.registerUsageSource({
    id: "zai-glm",
    label: "Z.AI GLM Coding Plan",
    // Своя иконка вместо generic-gauge приложения: глиф нарисован с отступами
    // внутри viewBox и не обрезается в узкой строке сводки usage.
    icon: "assets/gauge.svg",
    // Ассоциация с провайдером pi — карточка по умолчанию видна в Usage у pi-сессий.
    providers: ["pi"],
    input: connectionInput,
    async discover(scope) {
      const input = await accountInput();
      if (!input) return [];

      if (scope.kind === "session") {
        // Заявляем только pi-сессии, работающие на GLM/Z.AI моделях.
        if (scope.provider !== "pi") return [];
        if (!/glm|zai/i.test(scope.model ?? "")) return [];
      }

      return [
        {
          // Стабильный ключ аккаунта: не секрет, не email, переживает ротацию токена.
          key: "zai-coding-plan",
          label: "GLM Coding Plan",
          harness: "Pi",
          provider: "pi",
          input,
        },
      ];
    },
    async fetch(raw) {
      const input = connectionInput.parse(raw);
      return fetchZaiQuota(input);
    },
  });

  return () => {};
}
