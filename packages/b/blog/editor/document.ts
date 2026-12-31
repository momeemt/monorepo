import type { BlockContent, DefinitionContent, ListItem, PhrasingContent, RootContent } from 'mdast';
import type { Mark, Node as ProseNode } from 'prosemirror-model';
import type { ArticleEdits, EditorNode } from './types.ts';
import { createHash } from 'node:crypto';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkStringify from 'remark-stringify';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkMdx from 'remark-mdx';
import { parseDocument } from 'yaml';
import { previewUrl, restoreEditableBlocks, schema, validLink } from './schema.ts';

const markdown = unified().use(remarkParse).use(remarkGfm).use(remarkMath)
  .use(remarkStringify, { bullet: '-', emphasis: '*', strong: '*' });
const mdx = markdown().use(remarkMdx);
const inlineMarks = { strong: 'strong', emphasis: 'em', delete: 'strike', link: 'link' };

interface ParseContext {
  body: string;
  originals: Map<string, string>;
  preserved: Record<string, string>;
  editableById: Record<string, EditorNode>;
}
type MarkdownBlock = BlockContent | DefinitionContent;

export function digest(value: string | Buffer) {
  return createHash('sha256').update(value).digest('hex');
}

export function isAsset(src: string, assetSlug?: string) {
  return /^\.\/assets\/(?:[\w-]+\/)*[\w.-]+\.(?:webp|png|jpe?g|gif|avif)$/i.test(src) &&
    (!assetSlug || src.startsWith('./assets/' + assetSlug + '/'));
}

function footnoteAttrs({ identifier, label }: { identifier?: unknown; label?: unknown }) {
  if (typeof identifier !== 'string') throw new Error('Missing footnote identifier');
  return { identifier, label: typeof label === 'string' ? label : identifier };
}

function inline(children: PhrasingContent[], marks: Mark[] = [], allowFootnotes = true): ProseNode[] {
  return children.flatMap(node => {
    if (node.type === 'text') {
      // A soft line break collapses in the article's normal HTML whitespace.
      const text = node.value.replace(/(?<=[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}。！？、」])\r?\n(?=[^\x00-\x7f])/gu, '')
        .replace(/\r?\n/g, ' ');
      return text ? [schema.text(text, marks)] : [];
    }
    if (node.type === 'break') return [schema.node('hard_break', null, undefined, marks)];
    if (node.type === 'inlineCode') return [schema.text(node.value, [...marks, schema.mark('code')])];
    if (node.type === 'footnoteReference' && allowFootnotes) {
      return [schema.node('footnote_reference', footnoteAttrs(node), undefined, marks)];
    }
    if (node.type !== 'strong' && node.type !== 'emphasis' && node.type !== 'delete' && node.type !== 'link') {
      throw new Error('Unsupported inline');
    }
    const name = inlineMarks[node.type];
    if (node.type === 'link' && !validLink(node.url)) throw new Error('Invalid link');
    const attrs = node.type === 'link' ? { href: node.url, title: node.title ?? null } : null;
    return inline(node.children, [...marks, schema.mark(name, attrs)], allowFootnotes);
  });
}

function footnoteChildren(children: RootContent[]): MarkdownBlock[] {
  if (!children.length) throw new Error('Empty footnote');
  return children.map(child => markdownBlock(block(child, false)));
}

function block(node: RootContent, allowFootnotes = true): ProseNode {
  switch (node.type) {
    case 'paragraph':
      return schema.node('paragraph', null, inline(node.children, [], allowFootnotes));
    case 'heading':
      return schema.node('heading', { level: node.depth }, inline(node.children, [], allowFootnotes));
    case 'blockquote':
      return schema.node('blockquote', null, node.children.map(child => block(child, allowFootnotes)));
    case 'list':
      return schema.node(node.ordered ? 'ordered_list' : 'bullet_list',
        node.ordered ? { order: node.start } : null, node.children.map(child => block(child, allowFootnotes)));
    case 'listItem':
      if (node.checked != null) throw new Error('Task list');
      return schema.node('list_item', null, node.children.map(child => block(child, allowFootnotes)));
    case 'thematicBreak':
      return schema.node('rule');
    case 'footnoteDefinition': {
      if (!allowFootnotes) break;
      const body = markdown.stringify({ type: 'root', children: footnoteChildren(node.children) }).trimEnd();
      return schema.node('footnote_definition', { ...footnoteAttrs(node), body });
    }
  }
  throw new Error('Unsupported block');
}

function onlyChild<K extends PhrasingContent['type']>(node: RootContent | undefined, type: K) {
  if (node?.type !== 'paragraph' || node.children.length !== 1) return;
  return node.children.find((child): child is Extract<PhrasingContent, { type: K }> => child.type === type);
}

function blockSource(body: string, first: RootContent, last: RootContent) {
  const start = first.position?.start.offset;
  const end = last.position?.end.offset;
  if (start == null || end == null) throw new Error('Missing MDX source position');
  return body.slice(start, end);
}

function detailsContent(node: RootContent) {
  if (node.type !== 'mdxJsxFlowElement' || node.name !== 'details' || node.attributes.length) return;
  const [first, ...children] = node.children;
  const summary = onlyChild(first, 'mdxJsxTextElement') ?? first;
  if ((summary?.type !== 'mdxJsxTextElement' && summary?.type !== 'mdxJsxFlowElement') ||
    summary.name !== 'summary' || summary.attributes.length || summary.children.length !== 1) return;
  const [content] = summary.children;
  const title = (content.type === 'text' ? content : onlyChild(content, 'text'))?.value.trim();
  if (title && !/[\r\n]/.test(title)) return { title, children };
}

function parseBlocks(children: RootContent[], context: ParseContext): ProseNode[] {
  const { body, originals, preserved, editableById } = context;
  const blocks = [];
  for (let index = 0; index < children.length; index++) {
    const current = children[index];
    const details = detailsContent(current);
    const image = onlyChild(current, 'image');
    const caption = image && onlyChild(children[index + 1], 'emphasis');
    const link = onlyChild(current, 'link');
    const href = link?.url ?? onlyChild(current, 'text')?.value.trim();
    let node;
    if (details) {
      const content = parseBlocks(details.children, context);
      node = schema.nodes.details.createAndFill({ summary: details.title }, content);
      if (!node) throw new Error('Invalid details block');
    } else if (previewUrl(href) && (!link || (link.children.length === 1 && link.children[0].type === 'text'))) {
      const first = link?.children[0];
      const label = first?.type === 'text' ? first.value : undefined;
      node = schema.node('link_block', {
        href, label: label && label !== href ? label : '', title: link?.title ?? null
      });
    } else {
      try {
        if (image && !image.title && isAsset(image.url)) {
          node = schema.node('figure', { src: image.url, alt: image.alt ?? '' },
            caption ? inline(caption.children) : []);
          if (caption) index++;
        } else {
          node = block(current);
        }
      } catch {
        if (caption) index++;
        // Rich MDX is an indivisible block whose HTML comes from Astro.
        const source = blockSource(body, current, children[index]);
        const id = digest(source);
        preserved[id] = source;
        node = schema.node('preserved', { id });
      }
    }
    const source = blockSource(body, current, children[index]);
    const json = node.toJSON();
    const key = JSON.stringify(json);
    originals.set(key, source);
    // Restore blocks that older editor tabs stored as read-only source.
    if (details || node.type === schema.nodes.footnote_definition ||
      key.includes('"type":"footnote_reference"')) {
      editableById[digest(source)] = json;
    }
    blocks.push(node);
  }
  return blocks;
}

export function parseBody(body: string) {
  const originals = new Map<string, string>();
  const preserved: Record<string, string> = {};
  const editableById: Record<string, EditorNode> = {};
  const blocks = parseBlocks(mdx.parse(body).children, { body, originals, preserved, editableById });
  const doc = schema.node('doc', null, blocks.length ? blocks : [schema.node('paragraph')]);
  return { doc, originals, preserved, editableById };
}

export function readDocument(source: string) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n/.exec(source);
  if (!match) throw new Error('Missing frontmatter');
  const metadata = parseDocument(match[1]);
  if (metadata.errors.length) throw metadata.errors[0];
  const body = source.slice(match[0].length);
  const title = metadata.get('title');
  const description = metadata.get('description') ?? '';
  if (typeof title !== 'string' || typeof description !== 'string') throw new Error('Invalid article header');
  return {
    source, metadata, frontmatter: match[0], version: digest(source),
    title, description,
    ...parseBody(body)
  };
}

function markdownMark(mark: Mark) {
  const children: PhrasingContent[] = [];
  switch (mark.type.name) {
    case 'strong': return { type: 'strong' as const, children };
    case 'em': return { type: 'emphasis' as const, children };
    case 'strike': return { type: 'delete' as const, children };
    case 'link':
      if (!validLink(mark.attrs.href)) throw new Error('Invalid link');
      return { type: 'link' as const, children, url: mark.attrs.href, title: mark.attrs.title };
    default: throw new Error('Unsupported mark');
  }
}

function markdownInline(node: ProseNode): PhrasingContent[] {
  const children: PhrasingContent[] = [];
  const active: { mark: Mark; children: PhrasingContent[] }[] = [];
  node.forEach(child => {
    const marks = child.marks.filter(mark => mark.type.name !== 'code');
    let common = 0;
    while (common < marks.length && active[common]?.mark.eq(marks[common])) common++;
    active.length = common;
    let target = active.at(-1)?.children ?? children;
    for (const mark of marks.slice(common)) {
      const wrapper = markdownMark(mark);
      target.push(wrapper);
      target = wrapper.children;
      active.push({ mark, children: target });
    }
    if (child.type.name === 'hard_break') {
      target.push({ type: 'break' });
    } else if (child.type.name === 'footnote_reference') {
      target.push({ type: 'footnoteReference', ...footnoteAttrs(child.attrs) });
    } else {
      const type = schema.marks.code.isInSet(child.marks) ? 'inlineCode' : 'text';
      target.push({ type, value: child.text ?? '' });
    }
  });
  return children;
}

function markdownListItem(node: ProseNode): ListItem {
  if (node.type !== schema.nodes.list_item) throw new Error('Invalid list item');
  return { type: 'listItem', spread: false, children: node.content.content.map(markdownBlock) };
}

function markdownBlock(node: ProseNode): MarkdownBlock {
  const name = node.type.name;
  switch (name) {
    case 'footnote_definition':
      return {
        type: 'footnoteDefinition', ...footnoteAttrs(node.attrs),
        children: footnoteChildren(markdown.parse(node.attrs.body).children)
      };
    case 'link_block': {
      const { href, label, title } = node.attrs;
      return { type: 'paragraph', children: [{
        type: 'link', url: href, title, children: [{ type: 'text', value: label || href }]
      }] };
    }
    case 'heading':
      return { type: 'heading', depth: node.attrs.level, children: markdownInline(node) };
    case 'paragraph':
      return { type: 'paragraph', children: markdownInline(node) };
    case 'rule':
      return { type: 'thematicBreak' };
    case 'blockquote':
      return { type: 'blockquote', children: node.content.content.map(markdownBlock) };
    case 'bullet_list':
    case 'ordered_list':
      return {
        type: 'list', ordered: name === 'ordered_list', start: node.attrs.order,
        spread: false, children: node.content.content.map(markdownListItem)
      };
    default:
      throw new Error('Unsupported block');
  }
}

function serializeBlock(node: ProseNode, slug: string | undefined, originals: Map<string, string>): string {
  const original = originals.get(JSON.stringify(node.toJSON()));
  if (original !== undefined) return original;

  if (node.type.name === 'details') {
    const summary = mdx.stringify({ type: 'root', children: [{ type: 'paragraph', children: [{
      type: 'mdxJsxTextElement', name: 'summary', attributes: [],
      children: [{ type: 'text', value: node.attrs.summary }]
    }] }] }).trimEnd();
    const content = node.content.content.map(child => serializeBlock(child, slug, originals)).filter(Boolean);
    return '<details>\n' + [summary, ...content].join('\n\n') + '\n\n</details>';
  }

  const children: MarkdownBlock[] = [];
  if (node.type.name === 'figure') {
    if (!isAsset(node.attrs.src, slug)) {
      throw new Error('Invalid image path');
    }
    children.push({ type: 'paragraph', children: [
      { type: 'image', url: node.attrs.src, alt: node.attrs.alt }
    ] });
    if (node.textContent.trim()) {
      children.push({ type: 'paragraph', children: [
        { type: 'emphasis', children: markdownInline(node) }
      ] });
    }
  } else {
    children.push(markdownBlock(node));
  }
  // A line beginning with import/export would otherwise start an MDX module.
  return mdx.stringify({ type: 'root', children }).trimEnd()
    .replace(/^(?:import|export)(?=\s)/gm, word => '&#' + word.charCodeAt(0) + ';' + word.slice(1));
}

export function writeDocument(current: ReturnType<typeof readDocument>, edits: ArticleEdits, slug?: string) {
  const { title, description } = edits;
  if (typeof title !== 'string' || !title.trim() || typeof description !== 'string' ||
      /[\r\n]/.test(title + description)) throw new Error('Invalid metadata');
  let header = current.frontmatter;
  if (title !== current.title || description !== current.description) {
    current.metadata.set('title', title);
    current.metadata.set('description', description);
    header = '---\n' + current.metadata.toString({ lineWidth: 0 }) + '---\n';
  }

  const doc = schema.nodeFromJSON(restoreEditableBlocks(edits.doc, current.editableById));
  doc.check();
  if (doc.type !== schema.nodes.doc) throw new Error('Expected document');
  if (doc.eq(current.doc)) return header + current.source.slice(current.frontmatter.length);

  const blocks: string[] = [];
  doc.forEach(node => {
    if (node.type.name === 'paragraph' && !node.content.size) return;
    blocks.push(serializeBlock(node, slug, current.originals));
  });
  const body = blocks.join('\n\n') + '\n';
  // Only unchanged, previously known source may contain executable MDX.
  const result = parseBody(body);
  for (const id of Object.keys(result.preserved)) {
    if (!Object.hasOwn(current.preserved, id)) throw new Error('Unexpected MDX');
  }
  return header + '\n' + body;
}
