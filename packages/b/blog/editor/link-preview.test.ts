import type { Element, ElementContent } from 'hast';
import type { Link, Paragraph } from 'mdast';
import { renderPreview } from '../src/components/LinkPreview.ts';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';
import { readDocument, writeDocument } from './document.ts';
import { previewUrl } from './schema.ts';
import { spotifyEmbed, webUrl, youtubeEmbed } from '../src/lib/link-preview.ts';
import remarkLinkPreviews from '../src/lib/remark-link-previews.ts';
import { fetchLinkPreview, readHtmlHead } from '../src/lib/link-preview-metadata.ts';

function elements(nodes?: ElementContent[]): Element[] {
  assert.ok(nodes?.length);
  return nodes.map(node => {
    assert.equal(node.type, 'element');
    return node;
  });
}

function textOf(element: Element) {
  const [node] = element.children;
  assert.equal(node.type, 'text');
  return node.value;
}

const id = '6ylP166aTcPrcdgW3Ws1DD';
const share = 'https://open.spotify.com/intl-ja/track/' + id + '?si=abc';
const source = '---\ntitle: Test\n---\n\n';

test('Spotify share and embed links use the same player without tracking parameters', () => {
  for (const type of ['track', 'episode', 'show', 'playlist', 'album', 'artist']) {
    const src = 'https://open.spotify.com/embed/' + type + '/' + id;
    const expected = { src, height: ['track', 'episode'].includes(type) ? 152 : 352 };
    for (const href of [share.replace('track', type), src, src.replace('/embed', '') + '/?si=abc']) {
      assert.deepEqual(spotifyEmbed(webUrl(href)), expected);
    }
  }
  for (const href of ['https://open.spotify.com.evil.example/track/' + id,
    'https://open.spotify.com/track/', 'https://open.spotify.com/user/me', 'javascript:alert(1)']) {
    assert.equal(spotifyEmbed(webUrl(href)), undefined);
  }
});

test('a standalone X link renders the same widget markup in the editor and article', async () => {
  const href = 'https://x.com/example/status/1234';
  const url = previewUrl(href);
  assert.ok(url);
  const widget = renderPreview(url);
  const node: Paragraph = { type: 'paragraph', children: [{ type: 'text', value: href }] };
  const { default: remarkTweetEmbeds } = await import('../src/lib/remark-tweet-embeds.ts');
  remarkTweetEmbeds()({ type: 'root', children: [node] });
  assert.deepEqual(node.data?.hProperties, widget.properties);
  assert.deepEqual(node.data?.hChildren, widget.children);
  assert.equal(elements(node.data?.hChildren)[0].properties.dataDnt, 'true');
  assert.equal(elements(elements(widget.children)[0].children)[0].properties.href, href);
});

test('standalone YouTube video URLs embed a player and inline links remain links', async () => {
  const video = 'U6YqSfRKIRs';
  const watch = 'https://www.youtube.com/watch?v=' + video;
  const embed = 'https://www.youtube-nocookie.com/embed/' + video;
  for (const href of [watch, 'https://youtu.be/' + video + '?si=share',
    'https://m.youtube.com/shorts/' + video, 'https://youtube.com/live/' + video, embed]) {
    assert.deepEqual(youtubeEmbed(webUrl(href)), { src: embed });
  }
  assert.equal(youtubeEmbed(webUrl('https://www.youtube.com.invalid/watch?v=' + video)), undefined);
  assert.equal(youtubeEmbed(webUrl('https://www.youtube.com/watch?list=example')), undefined);

  const link: Link = { type: 'link', url: watch, children: [{ type: 'text', value: watch }] };
  const standalone: Paragraph = { type: 'paragraph', children: [link] };
  const inline: Paragraph = { type: 'paragraph', children: [{ type: 'text', value: 'Archive: ' }, link] };
  await remarkLinkPreviews()({ children: [standalone, inline] });
  assert.equal(inline.data, undefined);
  assert.deepEqual(standalone.data?.hProperties?.className, ['embedFrame', 'youtubeEmbed']);
  const [frame, fallback] = elements(standalone.data?.hChildren);
  assert.equal(frame.tagName, 'iframe');
  assert.equal(frame.properties.src, embed);
  assert.equal(frame.properties.referrerPolicy, 'strict-origin-when-cross-origin');
  assert.equal(fallback.tagName, 'div');
  assert.equal(fallback.properties.hidden, true);
  const [card] = elements(fallback.children);
  assert.equal(card.properties.href, watch);
  assert.equal(elements(card.children)[1].properties.src, `https://i.ytimg.com/vi/${video}/hqdefault.jpg`);
});

test('YouTube embeds preserve the start time in the player and fallback link', async () => {
  const video = 'rdBw2vHQ3Qw';
  const embed = 'https://www.youtube.com/embed/' + video;
  const node: Paragraph = { type: 'paragraph', children: [{ type: 'text', value: embed + '?start=413&si=share' }] };
  await remarkLinkPreviews()({ children: [node] });
  const [frame, fallback] = elements(node.data?.hChildren);
  assert.equal(frame.properties.src, 'https://www.youtube-nocookie.com/embed/' + video + '?start=413');
  const [card] = elements(fallback.children);
  assert.equal(card.properties.href, 'https://www.youtube.com/watch?v=' + video + '&t=413');
  assert.equal(elements(card.children)[1].properties.src, `https://i.ytimg.com/vi/${video}/hqdefault.jpg`);
  assert.equal(youtubeEmbed(webUrl(embed + '?start=invalid'))?.src, 'https://www.youtube-nocookie.com/embed/' + video);
});

test('YouTube fallback cards use the linked video without manual metadata', async () => {
  for (const id of ['eBTO6TJv-io', '-P_f5sTcAgk', 'Y4b8pAq37io']) {
    const url = 'https://youtu.be/' + id + '?t=60';
    const node: Paragraph = { type: 'paragraph', children: [{ type: 'text', value: url }] };
    await remarkLinkPreviews()({ children: [node] });
    const [frame, fallback] = elements(node.data?.hChildren);
    assert.equal(frame.properties.src, 'https://www.youtube-nocookie.com/embed/' + id);
    const [card] = elements(fallback.children);
    const [body, image] = elements(card.children);
    assert.equal(card.properties.href, url);
    assert.equal(textOf(elements(body.children)[0]), 'YouTube で見る');
    assert.equal(image.properties.src, `https://i.ytimg.com/vi/${id}/hqdefault.jpg`);
  }
});

test('escaped URLs and saved blocks round-trip without changing inline links', () => {
  const body = 'https\\://open.spotify.com/track/' + id + '\n\nSee [this song](' + share + ').\n';
  const current = readDocument(source + body);
  const doc = current.doc.toJSON();
  assert.equal(doc.content[0].type, 'link_block');
  assert.equal(doc.content[1].type, 'paragraph');
  doc.content.push({ type: 'link_block', attrs: { href: share } });
  const saved = writeDocument(current, { title: 'Test', description: '', doc }, 'test');
  assert.ok(saved.startsWith(source + body));
  assert.equal(readDocument(saved).doc.lastChild?.attrs.href, share);
  doc.content[2].attrs.href = 'javascript:alert(1)';
  assert.throws(() => writeDocument(current, { title: 'Test', description: '', doc }, 'test'));
});

test('only top-level standalone links are replaced by the article renderer', async () => {
  const link: Link = { type: 'link', url: share, children: [{ type: 'text', value: 'song' }] };
  const standalone: Paragraph = { type: 'paragraph', children: [link] };
  const inline: Paragraph = { type: 'paragraph', children: [{ type: 'text', value: 'listen to ' }, link] };
  const card: Paragraph = { type: 'paragraph', children: [{
    type: 'text', value: 'https://careers.playstation.com/ja/locations/tokyo/new-grads/internship'
  }] };
  await remarkLinkPreviews()({ children: [standalone, inline, card] });
  assert.equal(inline.data, undefined);
  const frame = elements(standalone.data?.hChildren)[0];
  assert.equal(frame.tagName, 'iframe');
  assert.equal(frame.properties.src, 'https://open.spotify.com/embed/track/' + id);
  const [body, image] = elements(card.data?.hChildren);
  assert.equal(image.tagName, 'img');
  assert.deepEqual(elements(body.children).map(child => child.properties.className?.join(' ')),
    ['linkPreviewTitle', 'linkPreviewDescription', 'linkPreviewDomain']);
  assert.equal(textOf(elements(body.children)[2]), 'careers.playstation.com');
});

test('HTML preview heads respect declared Shift_JIS across chunk boundaries', async () => {
  const cases = [
    ['text/html', '<meta charset="Shift_JIS">'],
    ['text/html', '<meta content="text/html; charset=Shift_JIS" http-equiv="Content-Type">'],
    ['text/html; charset="Shift_JIS"', '<meta charset="utf-8">']
  ];
  for (const [contentType, meta] of cases) {
    const prefix = Buffer.from(`<head>${meta}${' '.repeat(1024)}<title>`);
    // Price.com's Japanese name, encoded in Shift_JIS. The first character spans chunks.
    const first = Buffer.concat([prefix, Buffer.from([0x89])]);
    const last = Buffer.concat([Buffer.from([0xbf, 0x8a, 0x69]), Buffer.from('.com</title></head><body>')]);
    const html = await readHtmlHead(Readable.from([first, last]), contentType);
    assert.match(html, /<title>価格\.com<\/title>$/);
  }
});

test('HTML preview heads use UTF-8 by default and prefer a BOM to a conflicting declaration', async () => {
  const utf8 = Buffer.from('<head><title>価格.com</title></head>');
  assert.equal(await readHtmlHead(Readable.from([utf8]), 'text/html'), '<head><title>価格.com</title>');
  const bom = Buffer.from([0xef, 0xbb, 0xbf]);
  assert.equal(await readHtmlHead(Readable.from([bom, utf8]), 'text/html; charset=shift_jis'),
    '<head><title>価格.com</title>');
});

test('URL-only labels give way to preview titles while custom labels remain visible', () => {
  const url = new URL('https://example.test/');
  const preview = { title: '商品名' };
  function title(label: string) {
    const [body] = elements(renderPreview(url, preview, label).children);
    return textOf(elements(body.children)[0]);
  }
  assert.equal(title('https://example.test'), '商品名');
  assert.equal(title('自分のラベル'), '自分のラベル');
});

test('short links use only validated Spotify iframe sources from oEmbed', async t => {
  const short = new URL('https://spotify.link/example');
  const src = 'https://open.spotify.com/embed/track/' + id;
  const request = t.mock.method(globalThis, 'fetch', async (endpoint: URL) => {
    assert.equal(endpoint.origin, 'https://open.spotify.com');
    assert.equal(endpoint.searchParams.get('url'), short.href);
    return Response.json({ html: '<iframe src="' + src + '?utm_source=oembed"></iframe>' });
  });
  assert.deepEqual(await fetchLinkPreview(short), { spotify: src });
  request.mock.mockImplementation(async () => Response.json({
    html: '<iframe src="https://example.net/embed/track/' + id + '"></iframe>'
  }));
  assert.equal(await fetchLinkPreview(short), undefined);
});
