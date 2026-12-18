/**
 * Calls `changed` when the panel is hidden or shown. A kept page is hidden with `display: none` on an ancestor of its
 * frame: `visibilityState` stays visible and no resize is sent, so only an IntersectionObserver notices.
 */
export const watchShown = (changed: (shown: boolean) => void): void => {
  let shown = true;
  new IntersectionObserver((entries) => {
    const now = entries.at(-1)?.isIntersecting ?? shown;
    if (now === shown) return;
    shown = now;
    changed(now);
  }).observe(document.documentElement);
};
