import type { Image, ImageReference, Nodes, Paragraph, Parent, PhrasingContent, RootContent } from 'mdast';

interface Figure extends Parent {
  type: 'figure';
  children: [Image | ImageReference, Paragraph];
}

declare module 'mdast' {
  interface RootContentMap {
    figure: Figure;
  }
  interface BlockContentMap {
    figure: Figure;
  }
}

function afterLineBreak(children: PhrasingContent[]): PhrasingContent[] | undefined {
  const [first, ...rest] = children;
  if (first?.type === 'break') {
    return rest;
  }
  if (first?.type !== 'text') {
    return undefined;
  }

  const value = first.value.replace(/^[ \t]*\r?\n[ \t]*/, '');
  if (value === first.value) {
    return undefined;
  }

  return value ? [{ type: 'text', value }, ...rest] : rest;
}

function splitCaption(children: PhrasingContent[]) {
  const [caption, ...afterCaption] = children;
  if (caption?.type !== 'emphasis') {
    return undefined;
  }

  const rest = afterCaption.length === 0 ? [] : afterLineBreak(afterCaption);
  return rest && { caption: caption.children, rest };
}

function transformChildren(parent: Nodes) {
  if (!('children' in parent)) {
    return;
  }

  for (let index = 0; index < parent.children.length; index += 1) {
    const paragraph = parent.children[index];
    if (paragraph.type !== 'paragraph') {
      transformChildren(paragraph);
      continue;
    }

    const [image, ...afterImage] = paragraph.children;
    if (image?.type !== 'image' && image?.type !== 'imageReference') {
      continue;
    }

    const separate = afterImage.length === 0;
    const captionParagraph = separate ? parent.children[index + 1] : paragraph;
    if (captionParagraph?.type !== 'paragraph') {
      continue;
    }

    const children = separate ? captionParagraph.children : afterLineBreak(afterImage);
    const match = children && splitCaption(children);
    if (!match) {
      continue;
    }

    const replacement: RootContent[] = [{
      type: 'figure',
      data: { hName: 'figure', hProperties: { className: ['articleFigure'] } },
      children: [
        image,
        { type: 'paragraph', data: { hName: 'figcaption' }, children: match.caption }
      ]
    }];

    if (match.rest.length > 0) {
      replacement.push({ type: 'paragraph', children: match.rest });
    }

    const siblings: RootContent[] = parent.children;
    siblings.splice(index, separate ? 2 : 1, ...replacement);
  }
}

export default function remarkImageCaptions() {
  return transformChildren;
}
