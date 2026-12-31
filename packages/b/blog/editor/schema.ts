import type { EditorNode } from './types.ts';
import { Schema } from 'prosemirror-model';
import { bulletList, orderedList, listItem } from 'prosemirror-schema-list';
import { webUrl } from '../src/lib/link-preview.ts';

export function previewUrl(value: unknown) {
  if (typeof value === 'string' && /^https?:\/\/\S+$/i.test(value)) return webUrl(value);
}

export function validLink(href: unknown): href is string {
  if (typeof href !== 'string' || !href || /[\s\\]/.test(href)) return false;
  try {
    return ['https:', 'http:', 'mailto:'].includes(new URL(href, 'https://blog.local').protocol);
  } catch {
    return false;
  }
}

export function restoreEditableBlocks(doc: EditorNode, editableById: Record<string, EditorNode> = {}): EditorNode {
  if (doc.type === 'preserved' && typeof doc.attrs?.id === 'string' && Object.hasOwn(editableById, doc.attrs.id)) {
    return editableById[doc.attrs.id];
  }
  return doc.content ? {
    ...doc, content: doc.content.map(child => restoreEditableBlocks(child, editableById))
  } : doc;
}

const footnoteAttrs = { identifier: { validate: 'string' }, label: { validate: 'string' } };

export const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: {
      group: 'block', content: 'inline*',
      parseDOM: [{ tag: 'p' }],
      toDOM: () => ['p', 0]
    },
    heading: {
      group: 'block', content: 'inline*', defining: true,
      attrs: { level: { default: 2, validate: 'number' } },
      parseDOM: [1, 2, 3, 4, 5, 6].map(level => ({ tag: 'h' + level, attrs: { level } })),
      toDOM: node => ['h' + node.attrs.level, 0]
    },
    blockquote: {
      group: 'block', content: 'block+', defining: true,
      parseDOM: [{ tag: 'blockquote' }],
      toDOM: () => ['blockquote', 0]
    },
    bullet_list: { ...bulletList, group: 'block', content: 'list_item+' },
    ordered_list: { ...orderedList, group: 'block', content: 'list_item+' },
    list_item: { ...listItem, content: 'paragraph block*' },
    rule: {
      group: 'block',
      parseDOM: [{ tag: 'hr' }],
      toDOM: () => ['hr']
    },
    details: {
      group: 'block', content: 'block+', defining: true, isolating: true,
      attrs: {
        summary: { validate(value: unknown) {
          if (typeof value !== 'string' || !value.trim() || /[\r\n]/.test(value)) {
            throw new Error('Invalid details summary');
          }
        } }
      },
      parseDOM: [{
        tag: 'details[data-blog-editor-details]',
        getAttrs(element) {
          const summary = element.querySelector(':scope > summary')?.textContent.trim();
          return summary && element.querySelector(':scope > [data-details-content]') ? { summary } : false;
        },
        contentElement: ':scope > [data-details-content]'
      }],
      toDOM: node => ['details', { 'data-blog-editor-details': '' },
        ['summary', { contenteditable: 'false' }, node.attrs.summary],
        ['div', { 'data-details-content': '' }, 0]]
    },
    figure: {
      group: 'block', content: 'inline*', isolating: true, draggable: true,
      attrs: {
        src: { validate: 'string' },
        alt: { default: '', validate: 'string' }
      },
      toDOM: node => ['figure', { class: 'articleFigure' },
        ['img', { src: node.attrs.src, alt: node.attrs.alt, contenteditable: 'false' }],
        ['figcaption', { 'data-placeholder': 'キャプションを追加' }, 0]]
    },
    link_block: {
      group: 'block', atom: true,
      attrs: {
        href: { validate(value: unknown) { if (!previewUrl(value)) throw new Error('Invalid preview URL'); } },
        label: { default: '', validate: 'string' },
        title: { default: null, validate: 'string|null' }
      },
      leafText: node => node.attrs.href,
      toDOM: node => ['p', ['a', { href: node.attrs.href }, node.attrs.label || node.attrs.href]]
    },
    preserved: {
      group: 'block', atom: true,
      attrs: { id: { validate: 'string' } },
      toDOM: () => ['pre', 'MDX']
    },
    footnote_definition: {
      group: 'block', atom: true, selectable: false,
      attrs: { ...footnoteAttrs, body: { validate: 'string' } },
      toDOM: () => ['div', { hidden: '', contenteditable: 'false' }]
    },
    footnote_reference: {
      group: 'inline', inline: true, atom: true, marks: '', attrs: footnoteAttrs,
      leafText: node => `[^${node.attrs.label}]`,
      parseDOM: [{
        tag: '[data-footnote-reference]',
        getAttrs(element) {
          const identifier = element.getAttribute('data-footnote-reference');
          const label = element.getAttribute('data-footnote-label');
          return identifier && label ? { identifier, label } : false;
        }
      }],
      toDOM: node => ['sup', {
        contenteditable: 'false',
        'data-footnote-reference': node.attrs.identifier, 'data-footnote-label': node.attrs.label
      }, ['a', { href: '#user-content-fn-' + encodeURIComponent(node.attrs.identifier), 'aria-label': '脚注を編集' }]]
    },
    text: { group: 'inline' },
    hard_break: {
      inline: true, group: 'inline', selectable: false,
      parseDOM: [{ tag: 'br' }],
      toDOM: () => ['br']
    }
  },
  marks: {
    link: {
      attrs: { href: { validate: 'string' }, title: { default: null, validate: 'string|null' } },
      inclusive: false,
      parseDOM: [{ tag: 'a[href]', getAttrs: el => {
        const href = el.getAttribute('href');
        return validLink(href) ? { href, title: el.getAttribute('title') } : false;
      } }],
      toDOM: mark => ['a', { href: mark.attrs.href, title: mark.attrs.title }, 0]
    },
    strong: {
      parseDOM: [{ tag: 'strong' }, { tag: 'b' }, { style: 'font-weight=bold' }],
      toDOM: () => ['strong', 0]
    },
    em: {
      parseDOM: [{ tag: 'em' }, { tag: 'i' }, { style: 'font-style=italic' }],
      toDOM: () => ['em', 0]
    },
    strike: {
      parseDOM: [{ tag: 's' }, { tag: 'del' }],
      toDOM: () => ['del', 0]
    },
    code: {
      code: true,
      parseDOM: [{ tag: 'code' }],
      toDOM: () => ['code', 0]
    }
  }
});
