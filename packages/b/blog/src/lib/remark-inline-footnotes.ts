import type { FootnoteDefinition, FootnoteReference, Nodes, Parents, PhrasingContent, Root, Text } from 'mdast';

const marker = /\[\^\s+/;

function textNode(value: string): Text {
  return { type: 'text', value };
}

function splitLinkAtClose(node: PhrasingContent) {
  if (node.type !== 'link' || !Array.isArray(node.children) || node.children.length !== 1) {
    return undefined;
  }

  const child = node.children[0];

  if (child.type !== 'text') {
    return undefined;
  }

  const closeIndex = child.value.indexOf(']');

  if (closeIndex === -1) {
    return undefined;
  }

  const before = child.value.slice(0, closeIndex);
  const after = child.value.slice(closeIndex + 1);

  if (!before) {
    return { after };
  }

  const beforeNode = structuredClone(node);
  beforeNode.url = beforeNode.url.split(']')[0];
  beforeNode.children = [textNode(before)];

  return { after, beforeNode };
}

function trimNoteChildren(children: PhrasingContent[]) {
  while (children.length > 0 && children[0].type === 'text') {
    children[0].value = children[0].value.trimStart();

    if (children[0].value.length > 0) {
      break;
    }

    children.shift();
  }

  for (let last = children.at(-1); last?.type === 'text'; last = children.at(-1)) {
    last.value = last.value.trimEnd();
    if (last.value) break;
    children.pop();
  }

  return children;
}

function findInlineFootnote(children: PhrasingContent[], startIndex: number, startOffset: number) {
  const noteChildren: PhrasingContent[] = [];

  for (let index = startIndex; index < children.length; index += 1) {
    const child = children[index];

    if (child.type !== 'text') {
      const split = splitLinkAtClose(child);

      if (split) {
        if (split.beforeNode) {
          noteChildren.push(split.beforeNode);
        }

        return {
          after: split.after,
          endIndex: index,
          noteChildren: trimNoteChildren(noteChildren)
        };
      }

      noteChildren.push(structuredClone(child));
      continue;
    }

    const value = index === startIndex ? child.value.slice(startOffset) : child.value;
    const closeIndex = value.indexOf(']');

    if (closeIndex === -1) {
      if (value) {
        noteChildren.push(textNode(value));
      }

      continue;
    }

    const noteText = value.slice(0, closeIndex);
    const after = value.slice(closeIndex + 1);

    if (noteText) {
      noteChildren.push(textNode(noteText));
    }

    return {
      after,
      endIndex: index,
      noteChildren: trimNoteChildren(noteChildren)
    };
  }

  return undefined;
}

function addFootnote(definitions: FootnoteDefinition[], children: PhrasingContent[]): FootnoteReference {
  const count = definitions.length + 1;

  const identifier = `inline-${count}`;
  const label = String(count);

  definitions.push({
    type: 'footnoteDefinition',
    identifier,
    label,
    children: [
      {
        type: 'paragraph',
        children
      }
    ]
  });

  return { type: 'footnoteReference', identifier, label };
}

function containsText(node: Parents): node is Extract<Parents, { children: PhrasingContent[] }> {
  return node.children.some(child => child.type === 'text');
}

function transformChildren(node: Nodes, definitions: FootnoteDefinition[]) {
  if (!('children' in node) || node.type === 'footnoteDefinition') return;

  // Only phrasing containers can have text children. Keep mixed block containers intact.
  if (!containsText(node)) {
    for (const child of node.children) transformChildren(child, definitions);
    return;
  }

  const { children } = node;
  for (let index = 0; index < children.length;) {
    const child = children[index];
    if (child.type !== 'text') {
      transformChildren(child, definitions);
      index++;
      continue;
    }

    const match = marker.exec(child.value);

    if (!match) {
      index += 1;
      continue;
    }

    const found = findInlineFootnote(children, index, match.index + match[0].length);

    if (!found || found.noteChildren.length === 0) {
      index += 1;
      continue;
    }

    const before = child.value.slice(0, match.index);
    const replacement: PhrasingContent[] = [];

    if (before) {
      replacement.push(textNode(before));
    }

    replacement.push(addFootnote(definitions, found.noteChildren));

    if (found.after) {
      replacement.push(textNode(found.after));
    }

    children.splice(index, found.endIndex - index + 1, ...replacement);
    index += (before ? 2 : 1);
  }
}

export default function remarkInlineFootnotes() {
  return (tree: Root) => {
    const definitions: FootnoteDefinition[] = [];

    transformChildren(tree, definitions);
    tree.children.push(...definitions);
  };
}
