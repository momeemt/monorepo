export function required<E extends Element = HTMLElement>(root: ParentNode, selector: string): E {
  const element = root.querySelector<E>(selector);
  if (!element) throw new Error('Missing editor element: ' + selector);
  return element;
}

export function byId<K extends keyof HTMLElementTagNameMap>(id: string, tag: K): HTMLElementTagNameMap[K] {
  return required<HTMLElementTagNameMap[K]>(document, tag + '#' + id);
}
