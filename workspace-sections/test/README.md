# Тестовый стенд

СТАТУС: работает. Стенд собран и гонялся в браузере Paseo (tab via browser_new_tab),
регрессионные проверки drag&drop/рендера пройдены 2026-12-28; DOM-прогон `test/e2e.mjs` — 2026-12-30.
Кнопка `→ Manage sections` вверху сайдбара переключает стенд на экран менеджера, `compact: on/off` — компактный (телефонный) layout. Перезапуск:

    node test/build.mjs
    node test/e2e.mjs                     # DOM-регрессия в jsdom: 63 проверки, без браузера и системных библиотек
    python3 -m http.server 8123 -d test   # http://127.0.0.1:8123/ — только для просмотра руками

`test/e2e.mjs` рендерит `dist/bundle.js` в jsdom (devDependency) и гоняет его DOM-событиями
(правое меню, скрытие проекта, менеджер, маркеры проектов, арбитраж нажатий: тап / долгое
нажатие / клик / клавиатура в обоих layout — TouchEvent полиfilled, касания идут на узел под пальцем).
Проверяет структуру, состояние и
поведение — но не layout. Для layout есть `test/e2e.browser.mjs` (playwright-core + headless
chromium; путь к playwright-core — в PLAYWRIGHT_CORE, по умолчанию ../../CogmindTheme/node_modules);
он нужен только когда браузер в системе есть.

Симуляция драга — MouseEvent (mousedown на строке / mousemove на document / mouseup),
НЕ PointerEvent: RNW 0.22 ResponderSystem слушает только mouse/touch.
window.__dragDebug = true в index.html включает трейс колбэков (window.__dbg).

Цель: браузерный стенд, где SectionsView рендерится с моками и фикстурами (копия данных
демона), чтобы проверять рендер (вложенные сессии агентов) и drag&drop мышью без
приложения Paseo.

## Что уже сделано

- devDeps: esbuild, react-dom@19.1.0, react-native-web (--legacy-peer-deps)
- tsconfig excludes `test/`
- `test/mock-core.ts` — мок "@getpaseo/plugin" (defineSettings)
- `test/query.ts` — движок where/orderBy/groupBy как в Paseo
- `test/mock-client.tsx` — мок "@getpaseo/plugin/client": useSettings/usePaseo/useWorkspaces/
  useAgents/useAgent/useWorkspace/useProjects/useProject + фикстуры (2 секции, 10 воркспейсов,
  10 агентов, лог действий на экране)
- `test/mock-ui.tsx` — мок "@getpaseo/plugin/client/ui" (Icon, ProjectIcon, ScrollView и т.д.)

## Осталось сделать (по порядку)

1. `test/harness.tsx` — точка входа: собрать props для SectionsView
   ({theme, layout:{compact:false,platform:"web"}, active:{workspace:null,agent:null},
   navigation: log-заглушки, dismiss}), отрендерить + панель лога `__log`.
2. `test/index.html` — div#root + script bundle.js.
3. `test/build.mjs` — esbuild: entry test/harness.tsx → test/dist/bundle.js,
   alias: "@getpaseo/plugin/client"→mock-client, "@getpaseo/plugin/client/ui"→mock-ui,
   "@getpaseo/plugin"→mock-core, "react-native"→react-native-web.
4. Поднять `python3 -m http.server 8123 -d test`, открыть в браузере Paseo
   (browser_new_tab http://127.0.0.1:8123/), сделать snapshot.
5. Проверить рендер: вложенные агенты под воркспейсами, группировка Unsorted по проектам.
6. Проверить drag синтетическими PointerEvent (pointerdown на строке → несколько
   pointermove >4px → pointerup над секцией) через browser_evaluate; ассерт: лог
   "metadata ... → workspaceSection" и строка сместилась в DOM.
7. По результатам чинить воркспейс-драг в `client/rows.tsx` (ownHandles) и агентов
   (`useAgents` join по `agent.workspace.key === reference.key`).
8. Добавить вProduction-компоненты testID (divider/ws/agent) — упростит поиск элементов.
9. В конце: обновить версию-маркер вью (маленькая подпись "sections vN" внизу) чтобы
   видеть в приложении, какой бандл загружен (подозрение на стейл бандла в приложении).

## Контекст багов (от пользователя)

- Drag секций работает, drag воркспейсов — нет (проверено на c5f1c07 + предыдущих).
- Вложенные сессии агентов не отображаются (данные на демоне есть: 16 ws, 16 агентов,
  связка workspaceId — проверено через `paseo ls --json` и `paseo workspace ls --json`).
- Подозрение: часть правок не долетала до приложения (стейл бандла) — маркер версии из
  п.9 это однозначно покажет.
