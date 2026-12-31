import type { Nodes, Root, RootContent } from 'mdast';
import type { MdxJsxFlowElement } from 'mdast-util-mdx-jsx';
import type { VFile } from 'vfile';
import { parseBody } from './document.ts';

export default function remarkRenderedBlocks() {
  return (tree: Root, file: VFile) => {
    if (!/\/src\/content\/(draft|posts)\//.test(file.path ?? '')) return;

    const source = String(file.value);
    const { preserved } = parseBody(source);
    const ids = new Map(Object.entries(preserved).map(([id, value]) => [value, id]));

    function mark(parent: Nodes) {
      if (!('children' in parent)) return;
      const siblings: RootContent[] = parent.children;
      for (let index = 0; index < parent.children.length; index++) {
        const node = parent.children[index];
        const start = node.position?.start.offset;
        const end = node.position?.end.offset;
        if (start == null || end == null) continue;
        const nextEnd = parent.children[index + 1]?.position?.end.offset;
        const pair = nextEnd != null && ids.get(source.slice(start, nextEnd));
        const id = pair || ids.get(source.slice(start, end));
        if (!id) {
          mark(node);
          continue;
        }
        const wrapper: MdxJsxFlowElement = {
          type: 'mdxJsxFlowElement', name: 'div',
          attributes: [{ type: 'mdxJsxAttribute', name: 'data-editor-block', value: id }],
          children: []
        };
        if (node.type === 'mdxjsEsm') {
          siblings.splice(++index, 0, wrapper);
        } else {
          const wrapped = siblings.slice(index, index + (pair ? 2 : 1));
          if (!wrapped.every((child): child is MdxJsxFlowElement['children'][number] =>
            child.type !== 'listItem' && child.type !== 'tableCell' && child.type !== 'tableRow')) continue;
          wrapper.children = wrapped;
          siblings.splice(index, wrapped.length, wrapper);
        }
      }
    }

    mark(tree);
  };
}
