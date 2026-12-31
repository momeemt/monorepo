import type { EditorView } from 'prosemirror-view';
import { trackArticleContents, type ContentsEntry } from '../../src/lib/article-contents.ts';
import { byId, required } from '../dom.ts';
import { setUpSectionOrder } from './SectionOrder.ts';

export function prepareHeader(header: HTMLElement, selector: string, placeholder: string, value: string, onChange: () => void) {
  const field = required(header, selector);
  field.contentEditable = 'plaintext-only';
  field.setAttribute('aria-label', placeholder);
  field.dataset.placeholder = placeholder;
  field.textContent = value;
  field.oninput = onChange;
  field.onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      field.blur();
    }
  };
  return field;
}

export function setUpContents(editor: EditorView, sidebar: HTMLElement) {
  const toggle = byId('outline', 'button');
  const template = byId('contents', 'template');
  const nav = required(document.importNode(template.content, true), 'nav');
  const details = required<HTMLDetailsElement>(nav, 'details');
  const list = required<HTMLUListElement>(nav, 'ul');
  const desktop = matchMedia('(width > 1024px)');
  let entries: (ContentsEntry & { label: string; item: HTMLLIElement })[] = [];
  const updateCurrent = trackArticleContents(list, () => entries);

  function mount() {
    details.open = desktop.matches;
    toggle.hidden = desktop.matches || nav.hidden;
    updateCurrent();
  }

  function refresh() {
    const headings = editor.dom.querySelectorAll<HTMLHeadingElement>('h2,h3');
    const outline = [...headings].map(heading => ({
      heading,
      label: heading.textContent.trim()
    })).filter(({ label }) => label);
    nav.hidden = outline.length < 2;
    toggle.hidden = desktop.matches || nav.hidden;
    if (outline.length === entries.length && outline.every(({ heading, label }, index) =>
      heading === entries[index].heading && label === entries[index].label
    )) return;

    entries = outline.map(({ heading, label }) => {
      const item = document.createElement('li');
      const control = document.createElement('a');
      item.toggleAttribute('data-subsection', heading.matches('h3'));
      control.href = '#';
      control.className = 'articleContentsLink';
      control.textContent = label;
      control.onclick = event => {
        event.preventDefault();
        heading.scrollIntoView({ block: 'start' });
      };
      item.append(control);
      return { heading, label, control, item };
    });
    list.replaceChildren(...entries.map(({ item }) => item));
    updateCurrent();
  }

  toggle.onclick = () => {
    details.open = true;
    nav.scrollIntoView({ block: 'start' });
    updateCurrent();
  };
  details.ontoggle = updateCurrent;
  sidebar.append(nav);
  setUpSectionOrder(editor, () => entries.find(({ control }) => control.hasAttribute('aria-current'))?.heading);
  desktop.addEventListener('change', mount);
  mount();
  refresh();
  return refresh;
}

export async function mountArticle(paper: HTMLElement, postUrl: string) {
  const response = await fetch(postUrl);
  if (!response.ok) throw new Error('ブログのプレビューを読み込めませんでした。');
  // Reuse the blog's rendered layout without loading Astro's live reload client in the editor.
  const rendered = new DOMParser().parseFromString(await response.text(), 'text/html');
  const page = rendered.querySelector('.articlePage');
  if (!page) throw new Error('記事のレイアウトが見つかりません。');
  // Insert the styles together so the responsive rules keep their position in the cascade.
  const styles = rendered.querySelectorAll('head style, head link[rel="stylesheet"], link[rel="icon"]');
  document.head.prepend(...Array.from(styles, style => style.cloneNode(true)));
  const header = required(page, '.articleHeader');
  const sidebar = required(page, '.articleSidebar');
  const article = required(page, 'article');
  const tags = article.querySelector('.articleTags');
  const footer = article.querySelector(':scope > .articleFooter');
  const footnotes = article.querySelector(':scope > .footnotes');
  const body = document.createElement('div');
  const renderedBody = article.cloneNode(true);
  if (!(renderedBody instanceof HTMLElement)) throw new Error('Invalid article body');
  article.replaceChildren(...(tags ? [tags] : []), body);
  if (footnotes) article.append(footnotes);
  if (footer) article.append(footer);
  sidebar.querySelector('[data-article-contents]')?.remove();
  paper.append(page);
  if (!header.querySelector('.articleDescription')) {
    const description = document.createElement('p');
    description.className = 'articleDescription';
    required(header, 'h1').after(description);
  }

  return { header, sidebar, body, renderedBody, footnotes };
}
