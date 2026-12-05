import { element } from "./dom.js";

/** Local navigation only. No account data is stored in the URL or storage. */
export function mountWorkspace() {
  const panels = Array.from(
    document.querySelectorAll<HTMLElement>("[data-workspace]"),
  );
  const links = Array.from(
    document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'),
  );
  function show(id: string, focus: boolean) {
    const active = panels.find((panel) => panel.dataset.workspace === id);
    if (!active) return;
    for (const panel of panels) panel.hidden = panel !== active;
    for (const link of links) {
      if (!link.closest("nav")) continue;
      if (link.hash === `#${id}`) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    if (focus) {
      element(id).focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }
  for (const link of links) {
    if (!panels.some((panel) => link.hash === `#${panel.dataset.workspace}`))
      continue;
    link.addEventListener("click", (event) => {
      event.preventDefault();
      history.replaceState(null, "", link.hash);
      show(link.hash.slice(1), true);
    });
  }
  window.addEventListener("hashchange", () =>
    show(location.hash.slice(1), true),
  );
  show(location.hash.slice(1) || "wallet-title", false);
}
