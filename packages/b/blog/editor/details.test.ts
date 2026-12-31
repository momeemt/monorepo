import assert from 'node:assert/strict';
import test from 'node:test';
import { digest, readDocument, writeDocument } from './document.ts';
import { restoreEditableBlocks } from './schema.ts';

const frontmatter = '---\ntitle: Test\n---\n\n';
const details = [
  '<details>', '<summary>本文を読む</summary>', '',
  '編集前の文章。', '', '```text', 'Keep this block verbatim.', '```', '', '</details>'
].join('\n');
const source = frontmatter + '## 浮き沈み\n\n' + details + '\n\n## カメラ\n';

test('editing a paragraph inside details preserves the closed wrapper and unedited MDX', () => {
  const draft = readDocument(source);
  const doc = draft.doc.toJSON();
  const accordion = doc.content[1];
  assert.equal(accordion.type, 'details');
  assert.equal(accordion.attrs.summary, '本文を読む');
  assert.equal(accordion.content[0].type, 'paragraph');

  const edits = { title: draft.title, description: draft.description, doc };
  assert.equal(writeDocument(draft, edits, 'test'), source);

  accordion.content[0].content[0].text = '編集後の文章。 <details> と {文字}';
  const saved = writeDocument(draft, edits, 'test');
  assert.match(saved, /<details>\n<summary>本文を読む<\/summary>/);
  assert.ok(saved.includes('```text\nKeep this block verbatim.\n```'));
  assert.deepEqual(readDocument(saved).doc.toJSON(), doc);
});

test('cached edits from older versions load with editable details', () => {
  const draft = readDocument(source);
  const doc = draft.doc.toJSON();
  doc.content[0].content[0].text = '別の見出し';
  doc.content[1] = { type: 'preserved', attrs: { id: digest(details) } };

  const restored = restoreEditableBlocks(doc, draft.editableById);
  assert.equal(restored.content?.[1].type, 'details');
  const saved = writeDocument(draft, { title: draft.title, description: draft.description, doc }, 'test');
  assert.ok(saved.includes(details));
  assert.deepEqual(readDocument(saved).doc.toJSON(), restored);
});
