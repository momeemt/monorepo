import type { Nodes } from 'mdast';
import { renderTweet } from '../components/LinkPreview.ts';
import { tweetUrl } from './link-preview.ts';

function paragraphTweetUrl(node: Nodes) {
  if (node.type !== 'paragraph' || !Array.isArray(node.children) || node.children.length !== 1) {
    return undefined;
  }

  const [child] = node.children;

  if (child.type === 'link' && Array.isArray(child.children) && child.children.length === 1) {
    const [label] = child.children;

    if (label.type !== 'text' || label.value.trim() !== child.url) {
      return undefined;
    }

    return tweetUrl(child.url);
  }

  if (child.type === 'text') {
    return tweetUrl(child.value.trim());
  }

  return undefined;
}

function transformChildren(parent: Nodes) {
  if (!('children' in parent)) {
    return;
  }

  for (let index = 0; index < parent.children.length; index += 1) {
    const child = parent.children[index];
    const url = paragraphTweetUrl(child);

    if (url && child.type === 'paragraph') {
      const { tagName, properties, children } = renderTweet(url);
      child.data = { hName: tagName, hProperties: properties, hChildren: children };
      child.children = [];
      continue;
    }

    transformChildren(child);
  }
}

export default function remarkTweetEmbeds() {
  return (tree: Nodes) => {
    transformChildren(tree);
  };
}
