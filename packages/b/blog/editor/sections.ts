import type { Node } from 'prosemirror-model';
import { TextSelection, type Transaction } from 'prosemirror-state';
import { schema } from './schema.ts';

export interface Section {
  from: number;
  to: number;
  level: number;
  label: string;
  children: Section[];
}

export function sectionTree(doc: Node) {
  const roots: Section[] = [];
  const stack: Section[] = [];
  let end = 0;
  // Only document-level headings start sections. Quotes and details move intact.
  doc.forEach((node, from) => {
    if (node.type !== schema.nodes.footnote_definition) end = from + node.nodeSize;
    if (node.type !== schema.nodes.heading) return;
    const level: number = node.attrs.level;
    while (stack.length && stack[stack.length - 1].level >= level) {
      stack[stack.length - 1].to = from;
      stack.pop();
    }
    const label = node.textBetween(0, node.content.size, '', () => '').trim() || '無題の見出し';
    const section: Section = { from, to: end, level, label, children: [] };
    (stack.at(-1)?.children ?? roots).push(section);
    stack.push(section);
  });
  // Keep the trailing footnote definitions at the end of the document.
  for (const section of stack) section.to = end;
  return roots;
}

export function moveSection(tr: Transaction, siblings: Section[], index: number, destination: number) {
  const source = siblings[index];
  const target = siblings[destination];
  if (!source || !target || source === target || source.level !== target.level) return false;
  const { from, to } = source;
  const position = index < destination ? target.to - (to - from) : target.from;
  const content = tr.doc.slice(from, to).content;
  tr.delete(from, to).insert(position, content);
  tr.setSelection(TextSelection.create(tr.doc, position + 1));
  return true;
}
