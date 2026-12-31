import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { listArticles } from './articles.ts';
import { readDocument, writeDocument } from './document.ts';
import { saveArticle } from './storage.ts';
import { isArticleSnapshot } from './types.ts';

function snapshot(current: ReturnType<typeof readDocument>) {
  const { title, description, version, doc } = current;
  const payload: unknown = JSON.parse(JSON.stringify({ title, description, version, doc }));
  assert.ok(isArticleSnapshot(payload));
  return payload;
}

test('published articles survive an editor round trip byte for byte', () => {
  const articles = listArticles(realpathSync('src/content'));
  const posts = [...articles].filter(([, entry]) => !entry.draft);
  assert.ok(posts.length > 0);
  for (const [slug, { path }] of posts) {
    const source = readFileSync(path, 'utf8');
    const current = readDocument(source);
    assert.ok(writeDocument(current, snapshot(current)) === source, slug);
  }
});

test('a stale editor cannot overwrite a newer revision', t => {
  const dir = mkdtempSync(join(tmpdir(), 'blog-save-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'post.mdx');
  const source = '---\ntitle: Original\n---\n\nText.\n';
  writeFileSync(path, source);
  const edits = snapshot(readDocument(source));
  const { version } = saveArticle(path, undefined, { ...edits, title: 'Revised' });
  assert.notEqual(version, edits.version);
  assert.throws(() => saveArticle(path, undefined, edits), { status: 409 });
  const saved = readDocument(readFileSync(path, 'utf8'));
  assert.equal(saved.title, 'Revised');
  assert.equal(saved.version, version);
});

test('malformed recovery data and save requests are rejected', () => {
  const edits = snapshot(readDocument('---\ntitle: Example\n---\n\nText.\n'));
  for (const doc of [
    null,
    { type: 'text' },
    { type: 'doc', content: [{}] },
    { type: 'doc', content: [{ type: 'text', marks: [{ type: 'link', attrs: [] }] }] }
  ]) {
    assert.equal(isArticleSnapshot({ ...edits, doc }), false);
  }
});
