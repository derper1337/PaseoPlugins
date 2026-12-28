/**
 * Иконка «замкнутый спидометр» для клиентских поверхностей (инлайн-SVG).
 * Должна оставаться визуально идентичной assets/gauge.svg, которую демон
 * читает для usage-источника: у lucide Gauge дуга разомкнута снизу и на
 * маленьком размере выглядит «обрезанной», поэтому рисуем полный круг.
 */
export const ZAI_GAUGE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(2.64 2.64) scale(0.78)"><circle cx="12" cy="12" r="10"/><path d="m12 13 4-4"/><circle cx="12" cy="13" r="1" fill="currentColor" stroke="none"/></g></svg>`;
