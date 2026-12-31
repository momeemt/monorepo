import assert from 'node:assert/strict';
import test from 'node:test';
import { closeHistory, history, redo, undo } from 'prosemirror-history';
import { EditorState, type Transaction } from 'prosemirror-state';
import { readDocument, writeDocument } from './document.ts';
import { moveSection, sectionTree } from './sections.ts';

const intro = '---\ntitle: Test\n---\n\nIntroduction.';
const first = [
  '## First', 'Text[^one]', '### Subsection', '#### Detail',
  '![Photo](./assets/test/image.webp)', '*Caption*',
  '<details>\n<summary>More</summary>\n\n## Nested\n\nInside.\n\n</details>',
  'https://example.org/', '```js\nconst x = 1;\n```'
].join('\n\n');
const second = '## Second\n\n> ## Quote\n\n### Child\n\nText[^two]';
const last = '## Last';
const notes = '[^one]: First note\n\n[^two]: Second note\n';
const source = (...sections: string[]) => [intro, ...sections, notes].join('\n\n');

test('moving a chapter keeps its subtree intact and the intro and footnote definitions in place', () => {
  const draft = readDocument(source(first, second, last));
  const tr = EditorState.create({ doc: draft.doc }).tr;
  const roots = sectionTree(tr.doc);
  assert.deepEqual(roots.map(section => section.label), ['First', 'Second', 'Last']);
  assert.equal(moveSection(tr, roots, 0, 2), true);
  assert.equal(tr.selection.$from.parent.textContent, 'First');
  const edits = { title: draft.title, description: draft.description, doc: tr.doc.toJSON() };
  const saved = writeDocument(draft, edits, 'test');
  assert.equal(saved, source(second, last, first));
  assert.ok(readDocument(saved).doc.eq(tr.doc));
  assert.ok(moveSection(tr, sectionTree(tr.doc), 2, 0));
  assert.ok(tr.doc.eq(draft.doc));
});

test('moves are scoped to sibling headings, even with duplicate titles and skipped levels', () => {
  const a = '### Same\n\nA\n\n##### Detail\n\nText';
  const b = '### Same\n\nB';
  const chapter = (x: string, y: string) => ['## Parent', x, y].join('\n\n');
  const { doc } = readDocument(source(chapter(a, b), second));
  const tr = EditorState.create({ doc }).tr;
  const { children } = sectionTree(doc)[0];
  assert.equal(moveSection(tr, children, 0, -1), false);
  assert.equal(moveSection(tr, children, 1, 2), false);
  assert.equal(moveSection(tr, children, 1, 1), false);
  assert.equal(tr.docChanged, false);
  assert.ok(moveSection(tr, children, 1, 0));
  assert.ok(tr.doc.eq(readDocument(source(chapter(b, a), second)).doc));
});

test('heading labels omit footnote identifiers and a move cannot change heading level', () => {
  const { doc } = readDocument(source('### Intro[^one]', first));
  const tr = EditorState.create({ doc }).tr;
  const roots = sectionTree(doc);
  assert.equal(roots[0].label, 'Intro');
  assert.equal(moveSection(tr, roots, 0, 1), false);
  assert.equal(tr.docChanged, false);
});

test('multiple staged moves commit as one undo step separate from typing', () => {
  const { doc } = readDocument(source(first, second, last));
  let state = EditorState.create({ doc, plugins: [history()] });
  const dispatch = (tr: Transaction) => { state = state.apply(tr); };
  dispatch(state.tr.insertText('!', sectionTree(doc)[0].from + 1));
  const typed = state.doc;
  const tr = closeHistory(state.tr);
  assert.ok(moveSection(tr, sectionTree(tr.doc), 0, 1));
  assert.ok(moveSection(tr, sectionTree(tr.doc), 1, 2));
  assert.ok(state.doc.eq(typed));
  dispatch(tr);
  assert.ok(undo(state, dispatch));
  assert.ok(state.doc.eq(typed));
  assert.ok(redo(state, dispatch));
  assert.ok(state.doc.eq(tr.doc));
});
