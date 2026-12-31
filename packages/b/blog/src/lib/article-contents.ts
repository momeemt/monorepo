export type ContentsEntry = { control: HTMLElement; heading: Element };

export function trackArticleContents(list: Element, getEntries: () => ContentsEntry[]) {
  let current: HTMLElement | undefined;
  let frame = 0;

  function update() {
    frame = 0;
    if (!list.clientHeight) return;

    const scrollPadding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const entries = getEntries();
    const section = entries.findLast(({ heading }) =>
      heading.getBoundingClientRect().top <= scrollPadding + 64
    );
    const active = (section ?? entries[0])?.control;
    if (active === current) return;

    current?.removeAttribute('aria-current');
    current = active;
    if (!current) return;

    current.setAttribute('aria-current', 'location');
    const item = current.getBoundingClientRect();
    const bounds = list.getBoundingClientRect();
    if (item.top < bounds.top) {
      list.scrollTop += item.top - bounds.top;
    } else if (item.bottom > bounds.bottom) {
      list.scrollTop += item.bottom - bounds.bottom;
    }
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  window.addEventListener('pageshow', schedule);
  schedule();
  return schedule;
}
