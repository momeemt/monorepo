import type { EditorNode } from './types.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { digest, readDocument, writeDocument } from './document.ts';
import { restoreEditableBlocks, schema } from './schema.ts';

const frontmatter = '---\ntitle: Test\n---\n\n';

function save(draft: ReturnType<typeof readDocument>, doc: EditorNode) {
  return writeDocument(draft, { title: draft.title, description: draft.description, doc }, 'test');
}

test('a new editor footnote writes a GFM reference and definition', () => {
  const draft = readDocument(frontmatter + '本文。\n\n補足付きの文 [^ 既存のインライン脚注]。\n');
  const doc = draft.doc.toJSON();
  const attrs = { identifier: 'note-example', label: 'note-example' };
  doc.content[0].content.push({ type: 'footnote_reference', attrs });
  doc.content.push({ type: 'footnote_definition', attrs: { ...attrs, body:
    '補足です。 **強調**と [リンク](https://example.test/)。\n\n二つ目の段落と {括弧}。' } });

  const saved = save(draft, doc);
  assert.match(saved, /本文。\[\^note-example\]/);
  assert.match(saved, /\[\^note-example\]: 補足です。 \*\*強調\*\*と \[リンク\]\(https:\/\/example\.test\/\)。/);
  assert.ok(saved.includes('補足付きの文 [^ 既存のインライン脚注]。'));
  assert.ok(readDocument(saved).doc.eq(schema.nodeFromJSON(doc)));
});

test('existing GFM references sharing a definition recover from older editor caches', () => {
  const paragraph = 'First[^Example] and second[^Example].';
  const definition = '[^Example]: Original text.';
  const source = frontmatter + paragraph + '\n\n' + definition + '\n';
  const draft = readDocument(source);
  const doc = draft.doc.toJSON();
  const references = doc.content[0].content.filter((child: EditorNode) => child.type === 'footnote_reference');
  assert.equal(references.length, 2);
  assert.equal(references[0].attrs.identifier, references[1].attrs.identifier);
  assert.equal(save(draft, doc), source);

  const legacy = { type: 'doc', content: [paragraph, definition].map(block => ({
    type: 'preserved', attrs: { id: digest(block) }
  })) };
  assert.deepEqual(restoreEditableBlocks(legacy, draft.editableById), doc);
  assert.equal(save(draft, legacy), source);

  doc.content[1].attrs = { ...doc.content[1].attrs, body: 'Edited text with `code`.' };
  const saved = save(draft, doc);
  assert.ok(saved.includes(paragraph));
  assert.match(saved, /\[\^Example\]: Edited text with `code`\./);
  assert.ok(readDocument(saved).doc.eq(schema.nodeFromJSON(doc)));
});
