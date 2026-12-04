export function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error("Missing interface element");
  return node as T;
}

export function setText(id: string, text: string) {
  element(id).textContent = text;
}

export function descriptionList(
  list: HTMLElement,
  entries: readonly (readonly [string, string])[],
) {
  list.replaceChildren(
    ...entries.map(([label, value]) => {
      const row = document.createElement("div");
      const term = document.createElement("dt");
      const description = document.createElement("dd");
      term.textContent = label;
      description.textContent = value;
      row.append(term, description);
      return row;
    }),
  );
}
