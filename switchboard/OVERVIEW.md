# Switchboard

Тумблеры инструментов и MCP-серверов в шапке сессии Paseo.

- **Чип в хедере воркспейса**: `🎛 69 инстр. · ● 2 MCP` — живые счётчики.
- **Поповер (клик)**: две вкладки.
  - **Инструменты**: группы демона (`daemon.tools.groups`, live) + per-tool список с поиском
    (пишет `providers.pi.paseoTools.disabledTools`), стоимость каждого тулса в GLM-токенах
    и оценка промпта нового агента.
  - **MCP**: декларативные внешние MCP-серверы (settings-документ плагина), тумблеры,
    health-проба (RPC, кэш 60с). Инъекция в агентов — хук `agent.open.before` →
    `request.mcpServers`, только при `capabilities.mcpServers`.
- **Settings → Plugins → Switchboard**: добавление/удаление MCP-серверов
  (stdio: команда+args+env; http/sse: URL). В env — только `${VAR}`-ссылки,
  значения резолвятся из окружения демона при инъекции.

Дизайн и исследование: `DESIGN.md`, макеты: `mockups/`.
