import { Platform } from "react-native";
import { createPortal } from "react-dom";
import type { ReactNode } from "react";

/**
 * Единственное место плагина с DOM-доступом (правило хоста: DOM-код — только
 * в client/web.ts). Портал вырывает оверлей из stacking-контекстов формы,
 * иначе `position: fixed` + `zIndex` перекрываются соседями с `zIndex: 0`.
 * На не-web платформах возвращает null — вызывающий код обязан иметь fallback.
 */
export function renderDomPortal(children: ReactNode): ReactNode {
  if (Platform.OS !== "web") return null;
  return createPortal(children, (globalThis as any).document.body);
}
