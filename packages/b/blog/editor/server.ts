import { dev } from 'astro';
import { build } from 'esbuild';
import { readFileSync, realpathSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { basename, dirname, extname, resolve } from 'node:path';
import { isArticleSnapshot, type ArticleSnapshot, type EditorDocument } from './types.ts';
import { saveArticle, saveImage } from './storage.ts';
import { EditorError, fail } from './errors.ts';
import { listArticles } from './articles.ts';
import { isAsset, readDocument } from './document.ts';
import { getPreview } from '../src/lib/preview-cache.ts';
import { previewUrl } from './schema.ts';

const content = realpathSync('src/content');
const port = Number(process.env.BLOG_EDITOR_PORT ?? 4323);
const tailHost = process.env.BLOG_EDITOR_HOST;
const tailUser = process.env.BLOG_EDITOR_USER;
const localHosts = new Set(['127.0.0.1:' + port, 'localhost:' + port]);
const bundle = await build({
  entryPoints: ['editor/main.ts'], bundle: true, write: false,
  format: 'esm', outdir: 'editor/dist', minify: true
});
const files = new Map(bundle.outputFiles.map(file => [basename(file.path), file.contents]));
files.set('index.html', readFileSync('editor/index.html'));

function authorize(req: IncomingMessage) {
  const host = req.headers.host;
  const local = host && localHosts.has(host);
  const remote = tailHost && tailUser && host === tailHost &&
    req.headers['tailscale-user-login'] === tailUser;
  if (!local && !remote) fail(403, 'この端末からは編集できません。');
  if (req.method !== 'GET') {
    const origin = (local ? 'http://' : 'https://') + host;
    if (req.headers.origin !== origin || req.headers['x-blog-editor'] !== '1') {
      fail(403, '編集画面から保存してください。');
    }
  }
}

async function readBody(req: IncomingMessage, limit: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) fail(413, 'ファイルが大きすぎます。');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function parseEdits(body: Buffer): ArticleSnapshot {
  try {
    const data: unknown = JSON.parse(body.toString());
    if (isArticleSnapshot(data)) return data;
  } catch {
    // Invalid JSON and invalid document fields are both malformed requests.
  }
  fail(400, '記事データの形式が正しくありません。');
}

async function handleEditor(req: IncomingMessage, res: ServerResponse) {
  authorize(req);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const route = new URL(req.url ?? '/', 'http://localhost').pathname.slice('/edit/'.length);
  if (req.method === 'GET' && ['main.js', 'main.css'].includes(route)) {
    res.setHeader('Content-Type', route === 'main.js' ? 'text/javascript' : 'text/css');
    return res.end(files.get(route));
  }
  const articles = listArticles(content);
  const available = [...articles.keys()];
  if (req.method === 'GET' && !route && available.length) {
    res.writeHead(302, { Location: '/edit/' + available[0] + '/' });
    return res.end();
  }
  const [slug, action, ...rest] = route.split('/');
  const article = articles.get(slug);
  if (!article) fail(404, '記事が見つかりません。');
  const { path, draft } = article;
  const assetSlug = draft ? slug : undefined;
  if (req.method === 'GET' && action === undefined) {
    res.writeHead(302, { Location: '/edit/' + slug + '/' });
    return res.end();
  }
  if (req.method === 'GET' && action === '') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(files.get('index.html'));
  }
  if (action === 'assets' && req.method === 'GET') {
    const src = './assets/' + rest.join('/');
    if (!isAsset(src, assetSlug)) fail(404, '画像が見つかりません。');
    const file = resolve(dirname(path), src);
    if (realpathSync(file) !== file) fail(404, '画像が見つかりません。');
    const ext = extname(file).slice(1).toLowerCase();
    res.setHeader('Content-Type', 'image/' + (ext === 'jpg' ? 'jpeg' : ext));
    return res.end(readFileSync(file));
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (action === 'preview' && req.method === 'POST') {
    const url = previewUrl((await readBody(req, 8192)).toString());
    if (!url) fail(400, 'URL を確認してください。');
    return res.end(JSON.stringify(await getPreview(url) ?? null));
  }
  if (action === 'document' && req.method === 'GET') {
    const { version, title, description, doc, preserved, editableById, metadata } = readDocument(readFileSync(path, 'utf8'));
    const post = metadata.get('slug') ?? slug;
    if (typeof post !== 'string') fail(422, '記事の slug が不正です。');
    return res.end(JSON.stringify({
      version, title, description, doc: doc.toJSON(), preserved, editableById, available,
      isDraft: draft, post
    } satisfies EditorDocument));
  }
  if (action === 'document' && req.method === 'PUT') {
    const body = await readBody(req, 2 * 1024 * 1024);
    return res.end(JSON.stringify(saveArticle(path, assetSlug, parseEdits(body))));
  }
  if (action === 'image' && req.method === 'POST') {
    const body = await readBody(req, 32 * 1024 * 1024);
    return res.end(JSON.stringify(await saveImage(body, dirname(path), assetSlug)));
  }
  fail(404, 'ページが見つかりません。');
}

process.env.BLOG_DRAFT_EDITOR = '1';
await dev({
  server: { host: '127.0.0.1', port, allowedHosts: tailHost ? [tailHost] : [] },
  vite: { server: { strictPort: true } },
  integrations: [{
    name: 'local-draft-editor',
    hooks: {
      'astro:server:setup': ({ server }) => {
        server.middlewares.use((req, res, next) => {
          if (!req.url?.startsWith('/edit/')) return next();
          handleEditor(req, res).catch((error: unknown) => {
            const expected = error instanceof EditorError;
            if (!expected) console.error(error);
            res.writeHead(expected ? error.status : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end(expected ? error.message : '記事を処理できませんでした。');
          });
        });
      }
    }
  }]
});
console.log('Editor: http://127.0.0.1:' + port + '/edit/');
