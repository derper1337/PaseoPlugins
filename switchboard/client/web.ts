import { Platform } from "react-native";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { ReactNode } from "react";

/**
 * Единственное место плагина с DOM-доступом (правило хоста: DOM-код — только
 * в client/web.ts). Портал рендерится в слой оверлеев хоста `#overlay-root` —
 * там же, где хост держит свои поповеры. Это критично в Electron: контент
 * портала прямо в body может оказаться под titlebar drag-region окна
 * (`-webkit-app-region: drag`) — мышь съедает ОС, тоглы не кликаются, а
 * даблклик разворачивает окно. Внутри overlay-root действует правило хоста
 * `app-region: no-drag !important` для интерактивных элементов, и z-порядок
 * совпадает с нативными поповерами. Fallback — body, если слоя нет.
 * На не-web платформах возвращает null — вызывающий код обязан иметь fallback.
 */
export function renderDomPortal(children: ReactNode): ReactNode {
  if (Platform.OS !== "web") return null;
  const doc = (globalThis as any).document;
  const host = (doc?.getElementById?.("overlay-root") as any) ?? doc?.body;
  return createPortal(children, host ?? doc.body);
}

/**
 * Помечает панель атрибутом `data-window-no-drag` — escape-hatch хоста:
 * `:is([data-window-no-drag], [data-window-no-drag] *) { app-region: no-drag !important }`.
 * Гарантирует, что ни одна часть панели (включая некликабельные тексты и фон)
 * не стала drag-зоной окна Electron, даже если панель пересекается с titlebar.
 */
export function markPanelNoDrag(panelTestId: string): void {
  if (Platform.OS !== "web") return;
  const doc = (globalThis as any).document;
  doc?.querySelector?.(`[data-testid="${panelTestId}"]`)?.setAttribute?.("data-window-no-drag", "");
}

/** Оценка габаритов панели для клампа во вьюпорт (чуть больше реальных). */
const PANEL_W = 380;
const PANEL_H = 440;

/**
 * Координата верхнего левого угла панели, прибитой к якорю (кнопке с
 * `data-testid` от RN-web) и зажатой во вьюпорт. Если якорь не найден —
 * прежнее дефолт-позиционирование у правого верхнего угла.
 */
export function measurePanelAnchor(anchorTestId: string): { x: number; y: number } {
  const doc = (globalThis as any).document;
  const vw = (globalThis as any).innerWidth ?? 1024;
  const vh = (globalThis as any).innerHeight ?? 768;
  const el = doc?.querySelector?.(`[data-testid="${anchorTestId}"]`);
  if (!el?.getBoundingClientRect) return { x: Math.max(8, vw - PANEL_W - 60), y: 130 };
  const r = el.getBoundingClientRect();
  let x = r.left;
  let y = r.bottom + 8;
  if (x + PANEL_W > vw - 8) x = Math.max(8, vw - PANEL_W - 8);
  if (y + PANEL_H > vh - 8) y = Math.max(8, r.top - PANEL_H - 8);
  return { x: Math.round(x), y: Math.round(y) };
}

/**
 * Raw-DOM фолбэк для тоглов/вкладок панели: прямые pointer-слушатели на корне
 * панели в обход RN-web responder-системы. Зачем: в некоторых клиентах (наблюдалось
 * в Electron) прессы RN-web до содержимого DOM-портала не доходят, хотя вкладки
 * и кнопки вне портала работают. Слушатель НЕ прерывает события — RN-web пресс
 * при этом тоже срабатывает, дубли снимает дедуп по data-testid на стороне
 * вызывающего (shouldHandlePress).
 */
export function useSwitchPointerFallback(
  active: boolean,
  rootTestId: string,
  onSwitch: (testId: string) => void,
): void {
  useEffect(() => {
    if (!active || Platform.OS !== "web") return;
    const doc = (globalThis as any).document;
    const root = doc?.querySelector?.(`[data-testid="${rootTestId}"]`);
    if (!root?.addEventListener) return;
    const switchFor = (t: unknown): any => {
      const el = t as any;
      if (!el?.closest) return null;
      return el.closest('[role="switch"], [data-sw-fallback="true"]') ?? null;
    };
    let pressed: any = null;
    const down = (e: Event) => {
      pressed = switchFor(e.target);
    };
    const up = (e: Event) => {
      const el = switchFor(e.target);
      if (!el || el !== pressed) {
        pressed = null;
        return;
      }
      pressed = null;
      const tid = el.getAttribute("data-testid");
      if (tid) onSwitch(tid);
    };
    root.addEventListener("pointerdown", down, true);
    root.addEventListener("pointerup", up, true);
    return () => {
      root.removeEventListener("pointerdown", down, true);
      root.removeEventListener("pointerup", up, true);
    };
  }, [active, rootTestId, onSwitch]);
}

/**
 * Закрытие панели по событию СНАРУЖИ (клик мимо, Escape, resize окна).
 * Ключевое отличие от фуллскрин-подложки: слушатели НЕ прерывают событие —
 * клик мимо панели одновременно закрывает её и доходит до своей цели, поэтому
 * форма под поповером остаётся полностью рабочей (ничего не блокируется).
 */
export function usePanelDismiss(
  active: boolean,
  panelTestId: string,
  anchorTestId: string,
  close: () => void,
): void {
  useEffect(() => {
    if (!active || Platform.OS !== "web") return;
    const doc = (globalThis as any).document;
    if (!doc?.addEventListener) return;
    const inside = (testId: string, t: unknown) =>
      doc.querySelector(`[data-testid="${testId}"]`)?.contains(t) ?? false;
    const onPointerDown = (e: { target: unknown }) => {
      const t = e.target;
      if (inside(panelTestId, t) || inside(anchorTestId, t)) return;
      close();
    };
    const onKeyDown = (e: { key: string }) => {
      if (e.key === "Escape") close();
    };
    // Панель прибита к кнопке; при ресайзе окна проще закрыть, чем пере-мерить.
    const onResize = () => close();
    doc.addEventListener("pointerdown", onPointerDown, true);
    doc.addEventListener("keydown", onKeyDown, true);
    (globalThis as any).addEventListener?.("resize", onResize);
    return () => {
      doc.removeEventListener("pointerdown", onPointerDown, true);
      doc.removeEventListener("keydown", onKeyDown, true);
      (globalThis as any).removeEventListener?.("resize", onResize);
    };
  }, [active, panelTestId, anchorTestId, close]);
}
