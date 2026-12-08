/** True when keystrokes on this element are text entry, so global shortcuts must stay quiet. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  if (target instanceof HTMLInputElement) {
    return !["button", "checkbox", "radio", "submit", "reset", "range", "color"].includes(
      target.type,
    );
  }
  return false;
}

export function isQuickLogShortcut(e: KeyboardEvent): boolean {
  return (
    (e.key === "l" || e.key === "L") &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey &&
    !e.repeat &&
    !isTypingTarget(e.target)
  );
}
