/**
 * Каталог paseo-инструментов: группа, стоимость в GLM-токенах (калибровка по реальному
 * замеру из `DESIGN.md`), краткое описание. Используется поповером для списка и оценки.
 */

export type ToolGroupId = "orchestration" | "schedules" | "changeRequests" | "browser";

export const GROUPS: { id: ToolGroupId; name: string; tok: number }[] = [
  { id: "orchestration", name: "Orchestration", tok: 6150 },
  { id: "schedules", name: "Schedules", tok: 1436 },
  { id: "changeRequests", name: "Change requests", tok: 237 },
  { id: "browser", name: "Browser", tok: 4613 },
];

export type CatalogTool = { name: string; g: ToolGroupId; tok: number; ds: string };

const T = (name: string, g: ToolGroupId, tok: number, ds: string): CatalogTool => ({ name, g, tok, ds });

export const TOOLS: CatalogTool[] = [
  T("create_agent", "orchestration", 707, "создать агента: провайдер, воркспейс, first prompt"),
  T("create_workspace", "orchestration", 555, "воркспейс из чекаута/worktree/standalone"),
  T("update_schedule", "schedules", 416, "правка cron-расписания"),
  T("list_agents", "orchestration", 386, "список агентов с фильтрами"),
  T("send_agent_prompt", "orchestration", 382, "сообщение агенту: steer/queue/interrupt"),
  T("update_workspace", "orchestration", 301, "заголовок и метаданные воркспейса"),
  T("update_agent", "orchestration", 278, "имя, лейблы, модель/режим агента"),
  T("list_workspaces", "orchestration", 277, "активные воркспейсы"),
  T("create_schedule", "schedules", 277, "cron-расписание запуска агентов"),
  T("respond_to_permission", "orchestration", 271, "одобрить/отклонить запрос разрешений"),
  T("browser_click", "browser", 265, "клик по элементу"),
  T("inspect_provider", "orchestration", 252, "возможности провайдера"),
  T("browser_upload", "browser", 246, "залить файлы в file input"),
  T("browser_drag", "browser", 239, "drag&drop элементов"),
  T("browser_scroll", "browser", 239, "скролл вкладки"),
  T("browser_keypress", "browser", 234, "нажатие клавиш"),
  T("browser_evaluate", "browser", 233, "выполнить JS на странице"),
  T("browser_wait", "browser", 230, "ждать текст/URL"),
  T("browser_type", "browser", 226, "ввод текста"),
  T("browser_select", "browser", 226, "выбор в select"),
  T("browser_resize", "browser", 224, "размер viewport"),
  T("browser_fill", "browser", 224, "заполнить input"),
  T("browser_hover", "browser", 212, "наведение"),
  T("browser_navigate", "browser", 204, "переход по URL"),
  T("browser_logs", "browser", 204, "консоль + network"),
  T("browser_screenshot", "browser", 200, "PNG-скриншот"),
  T("browser_snapshot", "browser", 194, "model-readable снапшот"),
  T("browser_close_tab", "browser", 186, "закрыть вкладку"),
  T("send_terminal_keys", "orchestration", 185, "текст/спец-клавиши в терминал"),
  T("subscribe_agent", "orchestration", 175, "подписка на завершение агента"),
  T("browser_back", "browser", 171, "назад"),
  T("browser_forward", "browser", 171, "вперёд"),
  T("browser_reload", "browser", 168, "перезагрузить вкладку"),
  T("create_heartbeat", "schedules", 167, "cron-пульс себе"),
  T("get_agent_activity", "orchestration", 158, "таймлайн агента"),
  T("inspect_workspace", "orchestration", 154, "полный дамп воркспейса"),
  T("unsubscribe_agent", "orchestration", 149, "снять подписку"),
  T("browser_new_tab", "browser", 145, "новая фоновая вкладка"),
  T("get_agent_status", "orchestration", 142, "снапшот агента"),
  T("archive_workspace", "orchestration", 132, "архивация воркспейса"),
  T("rename_workspace", "orchestration", 132, "переименование"),
  T("set_agent_mode", "orchestration", 126, "режим сессии агента"),
  T("start_workspace_script", "orchestration", 123, "запустить скрипт paseo.json"),
  T("stop_workspace_script", "orchestration", 119, "остановить скрипт"),
  T("capture_terminal", "orchestration", 116, "снять вывод терминала"),
  T("archive_agent", "orchestration", 113, "soft-delete агента"),
  T("cancel_agent", "orchestration", 107, "прервать запуск"),
  T("list_terminals", "orchestration", 105, "список терминалов"),
  T("list_workspace_scripts", "orchestration", 101, "скрипты воркспейса"),
  T("kill_agent", "orchestration", 97, "убить сессию навсегда"),
  T("create_terminal", "orchestration", 97, "новый терминал"),
  T("run_schedule_once", "schedules", 81, "внеплановый запуск"),
  T("delete_heartbeat", "schedules", 78, "удалить пульс"),
  T("schedule_logs", "schedules", 76, "логи расписания"),
  T("kill_terminal", "orchestration", 72, "убить терминал"),
  T("inspect_schedule", "schedules", 72, "расписание + история"),
  T("list_models", "orchestration", 71, "модели провайдера"),
  T("list_agent_subscriptions", "orchestration", 70, "мои подписки"),
  T("pause_schedule", "schedules", 69, "пауза расписания"),
  T("resume_schedule", "schedules", 69, "продолжить расписание"),
  T("delete_schedule", "schedules", 69, "удалить расписание"),
  T("list_pending_permissions", "orchestration", 69, "ожидающие разрешения"),
  T("list_providers", "orchestration", 66, "провайдеры демона"),
  T("list_hosts", "orchestration", 65, "хосты fleet"),
  T("list_schedules", "schedules", 62, "все расписания"),
  T("subscribe_change_request", "changeRequests", 162, "следить за PR/MR"),
  T("unsubscribe_change_request", "changeRequests", 75, "перестать следить за PR"),
  T("browser_list_hosts", "browser", 86, "браузерные хосты"),
  T("browser_list_tabs", "browser", 85, "открытые табы"),
];

/** Провайдер, чью per-tool политику (`paseoTools.disabledTools`) правит плагин. */
export const PROVIDER_ID = "pi";

/** Системный промпт + ядро pi + сообщение (константы из замера). */
export const FIXED_TOKENS = 3088;
/** Базовый промпт при всё включённом состоянии. */
export const BASE_TOKENS = 15524;
