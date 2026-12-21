export interface ShortcutKeyEventLike {
  altKey: boolean;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  repeat?: boolean;
  code?: string;
  key?: string;
  target?: EventTarget | null;
}

/**
 * Returns true when the event target is an editable form control or contentEditable region,
 * where global keyboard shortcuts must be suppressed so normal typing is never interrupted.
 */
export function isEditableKeyboardTarget(target: EventTarget | null | undefined): boolean {
  if (!target || typeof target !== 'object') {
    return false;
  }
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };
  if (el.isContentEditable) {
    return true;
  }
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  if (typeof el.getAttribute === 'function') {
    const ce = el.getAttribute('contenteditable');
    if (ce === '' || ce === 'true' || ce === 'plaintext-only') {
      return true;
    }
  }
  if (typeof el.closest === 'function') {
    if (el.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) {
      return true;
    }
  }
  return false;
}

/**
 * Matches strictly Alt + Shift + A (without Ctrl/Meta, not held-down repeat,
 * and never while typing inside an input, textarea, select, or contentEditable element).
 */
export function isAdminStudioShortcut(event: ShortcutKeyEventLike): boolean {
  if (!event || event.repeat) return false;
  if (!event.altKey || !event.shiftKey) return false;
  if (event.ctrlKey || event.metaKey) return false;
  if (isEditableKeyboardTarget(event.target)) return false;

  const matchesCode = event.code === 'KeyA';
  const matchesKey = typeof event.key === 'string' && event.key.toLowerCase() === 'a';
  return matchesCode || matchesKey;
}

export const ADMIN_STUDIO_SHORTCUT_LABEL = 'Alt + Shift + A';
