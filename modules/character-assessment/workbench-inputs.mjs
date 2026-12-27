export const inputSelection = (node) =>
  typeof node?.selectionStart === "number"
    ? {
        start: node.selectionStart,
        end: node.selectionEnd,
        direction: node.selectionDirection ?? "none",
        scrollLeft: node.scrollLeft ?? 0,
      }
    : null;
export function restoreInputFocus(node, selection) {
  if (!node) return;
  node.focus({ preventScroll: true });
  if (selection && typeof node.setSelectionRange === "function") {
    node.setSelectionRange(selection.start, selection.end, selection.direction);
    node.scrollLeft = selection.scrollLeft;
  }
}

export function refreshFilteredRegions(root, html, selectors) {
  const targets = selectors.map((selector) => root.querySelector(selector));
  if (targets.some((node) => !node)) return false;
  const next = document.createElement("div");
  next.innerHTML = html;
  const sources = selectors.map((selector) => next.querySelector(selector));
  if (sources.some((node) => !node)) return false;
  for (let i = 0; i < targets.length; i++)
    targets[i].innerHTML = sources[i].innerHTML;
  return true;
}

// 输入法组合期间保留原输入节点，提交文字后再筛选或重绘。
export function createCompositionInputHandler(onInput) {
  const composing = new WeakSet();
  return {
    isComposing: (node) => composing.has(node),
    start: (event) => composing.add(event.target),
    end: (event) => {
      composing.delete(event.target);
      return onInput(event);
    },
    input: (event) => {
      if (!event.isComposing && !composing.has(event.target))
        return onInput(event);
    },
  };
}
