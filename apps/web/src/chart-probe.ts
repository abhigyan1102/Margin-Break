/** Map pointer and keyboard input to existing sample indices. */
export function bindChartProbe(
  plot: HTMLElement,
  count: number,
  bounds: (width: number) => readonly [number, number],
  current: () => number,
  select: (index: number) => void,
) {
  const clamp = (index: number) => Math.max(0, Math.min(count - 1, index));
  plot.setAttribute("aria-valuemin", "0");
  plot.setAttribute("aria-valuemax", String(count - 1));

  function point(event: MouseEvent) {
    const rect = plot.getBoundingClientRect();
    const [left, right] = bounds(rect.width);
    if (right <= left) return;
    const index = clamp(
      Math.round(
        ((event.clientX - rect.left - left) / (right - left)) * (count - 1),
      ),
    );
    if (index !== current()) select(index);
  }
  plot.onpointermove = (event) => {
    if (event.pointerType === "mouse") point(event);
  };
  // Select touch on release via click so a vertical scroll does not move the probe.
  plot.onclick = (event) => {
    point(event);
    plot.focus({ preventScroll: true });
  };
  plot.onkeydown = (event) => {
    let index: number;
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowDown":
        index = current() - 1;
        break;
      case "ArrowRight":
      case "ArrowUp":
        index = current() + 1;
        break;
      case "Home":
        index = 0;
        break;
      case "End":
        index = count - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    select(clamp(index));
  };
}
