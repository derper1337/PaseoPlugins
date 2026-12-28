# Switchboard — дизайн плагина

Управление инструментами агентов и внешними MCP-серверами с тумблерами в стиле opencode.
Один плагин, два демо-модуля. Репо: `~/projects/PaseoPlugins/switchboard/`.

## 0. Проверка реализуемости (все точки подтверждены в коде/доках 0.22.4)

| Механизм | API | Статус |
|---|---|---|
| Группы инструментов демона (live) | `paseo.config.patch({ daemon.tools.groups })`; `daemon.tools` — live-reloadable | ✅ |
| Чтение конфига демона | `paseo.config.get()` | ✅ |
| Per-tool отключение | `agents.providers.<id>.paseoTools.disabledTools[]`, `disallowedTools[]` | ✅ |
| Реоткрытие живого агента | `paseo.agents.ref(id).reload()` | ✅ |
| Внешние MCP-серверы | хук `agent.open.before` → `request.mcpServers` (stdio/http/sse), гейт `capabilities.mcpServers` | ✅ |
| Хранилище настроек плагина | `defineSettings` (host) + `registerSettings` + `useSettings`, атомарные записи, revision | ✅ |
| UI | `addSettingsScreen` (+`SettingsSwitch/Row/Card`), `addWorkspacePanel`, `addSlashCommand` | ✅ |

Версия: `requirements.paseo: ">=0.22.4"` (как у fs-tree).

---

## 1. Демо 1 — «Tool Switchboard» (тумблеры инструментов)

### UI: вкладка Settings → Plugins → Switchboard

```
┌ Switchboard ────────────────────────────────────────────────┐
│ ГРУППЫ ДЕМОНА (config.patch, live)          база ≈15.5k tok │
│ ┌─────────────────────────────────────────────────────────┐ │
│ │ Orchestration (45 инстр.)         [██ ON ]  −7 823 tok  │ │
│ │ Schedules + heartbeats (11)       [██ ON ]  −1 436 tok  │ │
│ │ Change requests (2)               [██ ON ]    −237 tok  │ │
│ │ Browser (23)                      [██ ON ]  −4 613 tok  │ │
│ └─────────────────────────────────────────────────────────┘ │
│ ИНСТРУМЕНТЫ (per-tool → paseoTools.disabledTools, pi)       │
│ ┌ Поиск… ─────────────────────────────────────────────────┐ │
│ │ create_agent            [██ ON ]   ⚠ дорогой (707 tok)  │ │
│ │ browser_evaluate        [░░ OFF]                        │ │
│ │ run_schedule_once       [██ ON ]                        │ │
│ │ … (74 строки, поиск, бейджи групп)                      │ │
│ └─────────────────────────────────────────────────────────┘ │
│ ПРИМЕНЕНИЕ                                                  │
│  Эффект для новых агентов: мгновенно                        │
│  Открытые агенты: 2 → [Reload agents]                       │
│  Оценка промпта после выключений: ≈9 200 tok (−41%)         │
└─────────────────────────────────────────────────────────────┘
```

- Группы: переключатель → `usePaseo().config.patch()` — применяется живьём ко **всем новым** сессиям агентов.
- Per-tool: запись в persisted-config провайдера `pi` (`paseoTools.disabledTools`), читается при создании каталога инструментов.
- Оценка экономии: статический каталог из нашего анализа (`shared/catalog.ts`: имя, группа, GLM-токены), суммируем на лету.
- Кнопка Reload agents: `agents.ref(id).reload()` для открытых агентов текущего воркспейса.

### Поток

```
UI switch → draft → Save → config.patch({daemon.tools.groups|agents.providers…})
          → daemon валидирует+сохраняет+live-apply
          → новый agent.open → createToolCatalog без группы/тула
          → системный промпт легче; кэш провайдера перестроится один раз
```

---

## 2. Демо 2 — «MCP Hub» (внешние MCP-серверы, декларативно)

### Хранилище: settings-документ плагина (host scope)

```ts
// shared/settings.ts
defineSettings({
  id: "switchboard", scope: "host", version: 1,
  schema: z.object({
    servers: z.array(z.object({
      id: z.string(),
      name: z.string(),
      enabled: z.boolean().default(true),
      spec: z.union([
        z.object({ type: z.literal("stdio"), command: z.string(),
                   args: z.array(z.string()).default([]),
                   env: z.record(z.string()).default([]) }),   // ключи env, значения ${VAR}
        z.object({ type: z.enum(["http", "sse"]), url: z.string() }),
      ]),
      scope: z.enum(["all", "workspaces"]).default("all"),
      workspaces: z.array(z.string()).default([]),            // id воркспейсов
      preapprove: z.array(z.string()).default([]),            // "server/tool"
    })).default([]),
    appendUsageHint: z.boolean().default(true),
  }),
})
```

### Инъекция: серверный хук

```
agent.open.before:
  settings.read() → enabled ∧ scope∋workspace
  env-плейсхолдеры ${VAR} → resolv из окружения демона (секреты не храним в JSON!)
  если request.capabilities.mcpServers:
    request.mcpServers += { name: spec }        (launch-only)
  если appendUsageHint ∧ capabilities.appendSystemPrompt:
    request.appendSystemPrompt += "Подключены MCP-серверы: <имена> — используй их тулы…"
```

Смена тумблера → сохранение settings → плагин перезагружает хук → **открытые агенты переоткроются перед следующим промптом сами** (гарантия платформы), running turn не прерывается.

### UI: вторая секция того же Settings-экрана + панель

```
┌ MCP-СЕРВЕРЫ ────────────────────────────────────────────────┐
│ github        https://api.githubcopilot.com/mcp  [██ ON ]  │
│   scope: all · tools: 12 · ● healthy                      ↑ │
│ filesystem    npx @modelcontextprotocol/server-fs ~/proj    │
│   scope: 2 ws · tools: 11 · ● healthy · preapprove: 3       │
│ [+ Add server]  (диалог: name, type, command/url, env)      │
│ ⚠ env-значения: только ${VAR}-ссылки, секреты в ~/.secrets.env│
└─────────────────────────────────────────────────────────────┘
```

- Health/tools-count: серверный RPC — минимальный MCP-клиент (`@modelcontextprotocol/sdk`, server-доп зависимость): initialize → tools/list, кэш 60с.
- Workspace panel «Control Deck»: сводка (инструменты × статус групп × MCP-серверы × оценка токенов) + reload-кнопка.
- Slash `/mcp` и `/tools`: быстрые тумблеры из чата.

---

## 3. Структура проекта

```
switchboard/
  paseo-plugin.json        # id: switchboard, >=0.22.4
  OVERVIEW.md
  index.client.tsx         # addSettingsScreen, addWorkspacePanel, addSlashCommand×2, CommandCenter
  index.server.ts          # registerSettings, addHook(agent.open.before), handle(rpc×3)
  shared/
    catalog.ts             # 74 инструмента {name, group, tokensGlm, summary} — из анализа
    settings.ts            # defineSettings (см. выше)
    rpc.ts                 # inventory, mcpHealth, agentReload
  server/
    hook.ts                # merge mcpServers + appendSystemPrompt
    mcp-probe.ts           # health/tools/list через MCP-клиент, TTL-кэш
    config-bridge.ts       # config.get/patch обёртки, расчёт эффекта
  client/
    settings-screen.tsx    # главный экран (две секции)
    deck-panel.tsx         # панель воркспейса
    tool-list.tsx          # поиск/тумблеры per-tool
```

## 4. Ограничения и решения

| Риск | Решение в дизайне |
|---|---|
| Per-tool/группы не влияют на уже открытую сессию | Честный статус в UI + кнопка Reload agents (`reload()`) |
| Секреты в settings-JSON (обычный файл, не vault) | Только `${VAR}`-плейсхолдеры, резолв на инъекции; правило станции соблюдено |
| Провайдер без `capabilities.mcpServers` | Гейт по capabilities, в UI бейдж совместимости (pi — принимает) |
| Хук >30с / падение | Health-проба вне хука (по запросу RPC); в хуке только merge — быстро |
| Конфликт ревизий settings | Стандартный контракт `save(values, revision)` — draft + revision |
| Кэш промпта перестроится после изменений | Одноразово, показываем в UI примечание |

## 5. Порядок реализации

1. **Демо 1** (Switchboard): каталог + config-bridge + settings-screen с группами и per-tool → показывает эффект сразу, минимальный серверный код.
2. **Демо 2** (MCP Hub): settings-документ + хук + probe + UI секции.
3. Панель Control Deck и slash-команды — объединение обоих.
