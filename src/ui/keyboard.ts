/** Less than this is left of a phone's screen when its keyboard is open. */
const LOW = 500;

/**
 * Makes room while the keyboard of a phone is open. Most phones lay it over the page, and with it the bar that holds
 * Check and the hint. This puts the bar on top of the keyboard (`--keyboard`) and hides what is not needed to type
 * (`.typing`, in base.css).
 */
export function makeRoomForKeyboard(win: Window = window): () => void {
  const view = win.visualViewport;
  const root = win.document.documentElement;
  if (!view || !win.matchMedia?.('(pointer: coarse)').matches) return () => {};
  const look = () => {
    const el = win.document.activeElement;
    const writes = el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && /^(text|search|email|password|url)$/.test(el.type));
    const on = writes && view.height < LOW && view.scale < 1.1;
    root.classList.toggle('typing', on);
    root.style.setProperty('--keyboard', on ? `${Math.max(0, Math.round(win.innerHeight - view.height - view.offsetTop))}px` : '0px');
    if (on) el?.scrollIntoView?.({ block: 'nearest' });
  };
  // A moment later the field that gets the focus next has it.
  const later = () => win.setTimeout(look, 50);
  view.addEventListener('resize', look);
  view.addEventListener('scroll', later);
  win.document.addEventListener('focusin', later);
  win.document.addEventListener('focusout', later);
  return () => {
    view.removeEventListener('resize', look);
    view.removeEventListener('scroll', later);
    win.document.removeEventListener('focusin', later);
    win.document.removeEventListener('focusout', later);
  };
}
