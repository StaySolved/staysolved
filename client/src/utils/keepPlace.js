// client/src/utils/keepPlace.js
// The demo site's public pages arrive drawn (prerender.js), so on a slow connection people
// read and scroll before the app's code is there. React then puts its own page in place of
// the drawn one, which would throw them back to the top. This gives the new page the place
// of the old one. Without a drawn page (a plant's own install) it does nothing.

/** Call it before React draws into this element */
export function keepPlace(root) {
  // (.App is what scrolls, not the window: App.css)
  const drawn = root.querySelector('.App');
  if (!drawn) return;
  // An element taken off the page has no scroll position, so it is noted as it changes
  let place = drawn.scrollTop;
  drawn.addEventListener('scroll', () => { place = drawn.scrollTop; }, { passive: true });
  const watch = new MutationObserver(() => {
    const page = root.querySelector('.App');
    if (!page || page === drawn) return;
    watch.disconnect();
    if (place) page.scrollTop = place;
  });
  watch.observe(root, { childList: true });
}
