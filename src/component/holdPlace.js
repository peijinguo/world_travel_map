// Remembers where on the screen an element is, and returns a function that
// scrolls the page to put it back there. Used around money entry: a phone's
// keyboard moves the page and does not always move it back. It tries again as
// the keyboard finishes closing, and stops as soon as the traveller scrolls.
export function holdPlace(selector) {
  const top = document.querySelector(selector)?.getBoundingClientRect().top;
  return () => {
    if (top === undefined) return;
    document.activeElement?.blur?.();
    const timers = [];
    const stop = () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("wheel", stop);
    };
    const putBack = () => {
      const element = document.querySelector(selector);
      if (!element) return;
      const root = document.documentElement;
      const behavior = root.style.scrollBehavior;
      root.style.scrollBehavior = "auto";
      window.scrollBy(0, element.getBoundingClientRect().top - top);
      root.style.scrollBehavior = behavior;
    };
    window.addEventListener("touchstart", stop, { passive: true });
    window.addEventListener("wheel", stop, { passive: true });
    [30, 350, 700].forEach((delay) => timers.push(setTimeout(putBack, delay)));
    timers.push(setTimeout(stop, 750));
  };
}
