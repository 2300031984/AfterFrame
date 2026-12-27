import type { EditorView } from "@codemirror/view";

export function exportDimensions(frame: HTMLElement, view: EditorView) {
  const { scrollDOM } = view;
  return {
    width: frame.offsetWidth + Math.max(0, scrollDOM.scrollWidth - scrollDOM.clientWidth),
    height: frame.offsetHeight + Math.max(0, scrollDOM.scrollHeight - scrollDOM.clientHeight),
  };
}
