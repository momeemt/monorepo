import { DOMSerializer, type Node as ProseNode } from 'prosemirror-model';
import { NodeSelection } from 'prosemirror-state';
import type { NodeViewConstructor } from 'prosemirror-view';
import { renderPreview, type PreviewElement } from '../../src/components/LinkPreview.ts';
import type { LinkPreview } from '../../src/lib/link-preview.ts';
import { watchYouTubeEmbed } from '../../src/lib/youtube-embed.ts';
import { loadTweetWidgets } from '../../src/lib/tweet-widgets.ts';
import { byId, required } from '../dom.ts';
import { previewUrl } from '../schema.ts';
import type { EditorDocument, FetchPreview } from '../types.ts';

function previewElement({ tagName, properties, children }: PreviewElement): HTMLElement {
  const { dataDnt, className, ...attributes } = properties;
  const dom = document.createElement(tagName);
  Object.assign(dom, attributes);
  if (className) dom.className = className.join(' ');
  if (dataDnt) dom.dataset.dnt = String(dataDnt);
  dom.append(...children.map(child => child.type === 'text' ? child.value : previewElement(child)));
  return dom;
}

function renderNode(node: ProseNode) {
  if (!node.type.spec.toDOM) throw new Error('Missing renderer for ' + node.type.name);
  const { dom, contentDOM } = DOMSerializer.renderSpec(document, node.type.spec.toDOM(node));
  if (!(dom instanceof HTMLElement)) throw new Error('Invalid node view');
  return { dom, contentDOM };
}

export function articleNodeViews(
  draft: EditorDocument,
  rendered: HTMLElement,
  fetchPreview: FetchPreview,
  openLink: () => boolean,
  openFootnote: (pos?: number) => boolean
): Record<string, NodeViewConstructor> {
  const cards = new Map([...rendered.querySelectorAll<HTMLAnchorElement>('.linkPreview:not(.youtubeEmbed *)')]
    .map(card => [card.href, card]));
  const renderedBlocks = new Map([...rendered.querySelectorAll<HTMLElement>('[data-editor-block]')]
    .map(block => [block.dataset.editorBlock, block]));
  return {
    footnote_reference(node, _, getPos) {
      const { dom } = renderNode(node);
      dom.onclick = event => {
        event.preventDefault();
        openFootnote(getPos());
      };
      return { dom, stopEvent: () => true };
    },
    details(node) {
      const { dom, contentDOM } = renderNode(node);
      const summary = required(dom, 'summary');
      return {
        dom, contentDOM,
        stopEvent: event => event.target instanceof Node && summary.contains(event.target),
        ignoreMutation: mutation => mutation.type === 'attributes' &&
          mutation.target === dom && mutation.attributeName === 'open'
      };
    },
    preserved(node) {
      const rendered = renderedBlocks.get(node.attrs.id);
      if (rendered) {
        const dom = rendered.cloneNode(true);
        if (!(dom instanceof HTMLElement)) throw new Error('Invalid rendered block');
        dom.contentEditable = 'false';
        return { dom, stopEvent: () => true, ignoreMutation: () => true };
      }
      const dom = document.createElement('pre');
      dom.className = 'preserved';
      dom.textContent = draft.preserved[node.attrs.id];
      return { dom };
    },
    link_block(node, view, getPos) {
      const { href, label } = node.attrs;
      const url = previewUrl(href);
      if (!url) throw new Error('Invalid preview URL');
      const dom = document.createElement('div');
      dom.className = 'previewBlock';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.title = 'リンクを編集';
      edit.append(required<SVGElement>(byId('link', 'button'), 'svg').cloneNode(true));
      let destroyed = false;
      let stopWatching: (() => void) | undefined;
      const show = (preview?: LinkPreview | null) => {
        if (destroyed) return;
        stopWatching?.();
        const content = previewElement(renderPreview(url, preview, label));
        dom.replaceChildren(content);
        const embedded = content.matches('.embedFrame, .twitterEmbed');
        if (embedded) dom.append(edit);
        stopWatching = watchYouTubeEmbed(content);
        if (content.matches('.twitterEmbed')) queueMicrotask(() => {
          if (dom.isConnected) loadTweetWidgets(dom);
        });
        return embedded;
      };
      const card = cards.get(url.href);
      if (card) {
        dom.append(card.cloneNode(true));
      } else if (!show()) {
        fetchPreview(href).then(show).catch(() => {});
      }
      dom.addEventListener('error', event => {
        if (event.target instanceof HTMLImageElement) event.target.remove();
      }, true);
      dom.onclick = event => {
        event.preventDefault();
        const pos = getPos();
        if (pos === undefined) return;
        view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
        openLink();
      };
      return {
        dom, stopEvent: () => true, ignoreMutation: () => true,
        destroy() {
          destroyed = true;
          stopWatching?.();
        }
      };
    }
  };
}
