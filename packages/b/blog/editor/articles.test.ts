import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { listArticles } from './articles.ts';
import { isAsset, readDocument, writeDocument } from './document.ts';

test('the editor lists drafts and dated posts, preferring the post for a shared slug', t => {
  const content = realpathSync(mkdtempSync(join(tmpdir(), 'blog-articles-')));
  t.after(() => rmSync(content, { recursive: true, force: true }));
  function add(name: string) {
    const path = join(content, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, '');
    return path;
  }
  const post = add('posts/2026/12/31/review/index.mdx');
  add('posts/2026/05/29/older/index.mdx');
  assert.deepEqual([...listArticles(content).keys()], ['review', 'older']);
  const draft = add('draft/next.mdx');
  add('draft/review.mdx');
  add('draft/.archive/private/index.mdx');
  const articles = listArticles(content);
  assert.deepEqual(articles.get('review'), { path: post, draft: false });
  assert.deepEqual(articles.get('next'), { path: draft, draft: true });
  assert.equal(articles.has('private'), false);
});

test('a caption edit keeps post images beside the article and draft images under their slug', () => {
  for (const [assetSlug, src] of [[undefined, './assets/photo.webp'], ['next', './assets/next/photo.webp']]) {
    const source = `---\ntitle: Example\n---\n\n![](${src})\n\n*Caption*\n`;
    const current = readDocument(source);
    const doc = current.doc.toJSON();
    doc.content[0].content[0].text = 'Updated';
    const result = writeDocument(current, { title: 'Example', description: '', doc }, assetSlug);
    assert.equal(result, source.replace('Caption', 'Updated'));
  }
  assert.equal(isAsset('./assets/other/photo.webp', 'next'), false);
  assert.equal(isAsset('./assets/../photo.webp'), false);
});
