import type { Parents, RootContent } from 'mdast';
import type {} from 'mdast-util-mdx-jsx';
import { renderPreview } from '../components/LinkPreview.ts';
import { webUrl } from './link-preview.ts';
import { getPreview } from './preview-cache.ts';

function standaloneLink(node: RootContent) {
  if (node.type !== 'paragraph' || node.children.length !== 1 ||
    node.position?.start.line !== node.position?.end.line) return;

  const [child] = node.children;
  if (child.type === 'link') {
    const [label] = child.children;
    return { url: webUrl(child.url), label: label?.type === 'text' ? label.value : undefined };
  }
  if (child.type === 'text' && /^https?:\/\/\S+$/i.test(child.value.trim())) {
    return { url: webUrl(child.value.trim()) };
  }
}

export default function remarkLinkPreviews() {
  async function transform(tree: Pick<Parents, 'children'>): Promise<void> {
    await Promise.all(tree.children.map(async (node) => {
      if (node.type === 'mdxJsxFlowElement' && node.name === 'details') return transform(node);
      const link = standaloneLink(node);
      if (!link?.url) return;
      const preview = await getPreview(link.url);
      const block = renderPreview(link.url, preview, link.label);
      node.data = { hName: block.tagName, hProperties: block.properties, hChildren: block.children };
    }));
  }
  return transform;
}
