/** 焦点在输入控件或地图里时，不响应全局快捷键。 */
export const isEditing = (event: KeyboardEvent) =>
  event.target instanceof Element &&
  event.target.closest('input, select, textarea, .maplibregl-map') !== null;

export const hasModifier = (event: KeyboardEvent) => event.ctrlKey || event.metaKey || event.altKey;
