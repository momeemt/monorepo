import type { IncomingMessage } from 'node:http';
import type { LinkPreview } from './link-preview.ts';
import { lookup } from 'node:dns/promises';
import { get as httpGet } from 'node:http';
import { get as httpsGet } from 'node:https';
import { isIP } from 'node:net';
import { spotifyEmbed, webUrl } from './link-preview.ts';

const maxHeadSize = 256 * 1024;
const charsetPrescanSize = 1024;
const redirects = new Set([301, 302, 303, 307, 308]);
const entities: Record<string, string> = { amp: '&', apos: "'", gt: '>', lt: '<', nbsp: ' ', quot: '"' };

function isPublicAddress(address: string) {
  if (isIP(address) === 6) {
    const prefix = Number.parseInt(address.split(':')[0], 16);
    return prefix >= 0x2000 && prefix < 0x4000 && prefix !== 0x2002 &&
      !address.toLowerCase().startsWith('2001:db8:');
  }

  const [first, second, third] = address.split('.').map(Number);
  return first > 0 && first < 224 && first !== 10 && first !== 127 &&
    !(first === 100 && second >= 64 && second <= 127) &&
    !(first === 169 && second === 254) &&
    !(first === 172 && second >= 16 && second <= 31) &&
    !(first === 192 && (second === 0 || second === 168)) &&
    !(first === 198 && (second === 18 || second === 19 || (second === 51 && third === 100))) &&
    !(first === 203 && second === 0 && third === 113);
}

async function publicAddress(hostname: string) {
  const addresses = await lookup(hostname, { all: true, order: 'ipv4first' });
  return addresses.find(({ address }) => isPublicAddress(address));
}

async function openPage(url: URL, signal: AbortSignal) {
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const destination = await publicAddress(hostname);
  if (!destination) {
    return undefined;
  }

  const get = url.protocol === 'https:' ? httpsGet : httpGet;
  return new Promise<IncomingMessage>((resolve, reject) => {
    const request = get(url, {
      family: destination.family,
      headers: { accept: 'text/html,application/xhtml+xml', 'user-agent': 'blog.momee.mt link previews' },
      lookup: (_hostname, _options, callback) => callback(null, destination.address, destination.family),
      signal
    }, resolve);
    request.on('error', reject);
  });
}

function contentTypeCharset(contentType?: string) {
  const match = /(?:^|;)\s*charset\s*=\s*(?:"([^"]*)"|'([^']*)'|([^;\s]+))/i.exec(contentType ?? '');
  return match?.[1] ?? match?.[2] ?? match?.[3];
}

function htmlDecoder(bytes: Buffer, contentType?: string) {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder();
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le');
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be');

  // Charset declarations are ASCII even on pages encoded in Shift_JIS or EUC-JP.
  const prefix = bytes.subarray(0, charsetPrescanSize).toString('latin1').replace(/<!--[\s\S]*?(?:-->|$)/g, '');
  const charsets = [contentTypeCharset(contentType)];
  for (const attributes of metaAttributes(prefix)) {
    const httpEquiv = attributes.get('http-equiv')?.trim().toLowerCase();
    charsets.push(attributes.get('charset') ?? (
      httpEquiv === 'content-type' ? contentTypeCharset(attributes.get('content')) : undefined
    ));
  }
  for (const charset of charsets) {
    if (!charset) continue;
    try {
      return new TextDecoder(charset);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }
  return new TextDecoder();
}

export async function readHtmlHead(stream: AsyncIterable<Buffer>, contentType?: string) {
  let prefix = Buffer.alloc(0);
  let size = 0;
  let decoder: TextDecoder | undefined;
  let html = '';
  const headEnd = /<\/head\s*>|<body\b/i;

  for await (const chunk of stream) {
    const bytes = chunk.subarray(0, maxHeadSize - size);
    size += bytes.length;
    if (decoder) {
      html += decoder.decode(bytes, { stream: true });
    } else {
      prefix = Buffer.concat([prefix, bytes]);
      if (size < charsetPrescanSize && !headEnd.test(prefix.toString('latin1'))) continue;
      decoder = htmlDecoder(prefix, contentType);
      html = decoder.decode(prefix, { stream: true });
    }

    const end = html.search(headEnd);
    if (end !== -1) return html.slice(0, end);
    if (size >= maxHeadSize) break;
  }

  html += decoder ? decoder.decode() : htmlDecoder(prefix, contentType).decode(prefix);
  const end = html.search(headEnd);
  return end === -1 ? html : html.slice(0, end);
}

async function fetchHead(url: URL) {
  const signal = AbortSignal.timeout(4000);
  for (let hop = 0; hop <= 4; hop += 1) {
    const response = await openPage(url, signal);
    if (!response) {
      return undefined;
    }

    if (response.statusCode && redirects.has(response.statusCode)) {
      response.destroy();
      const next = webUrl(response.headers.location, url);
      if (!next) return;
      url = next;
      continue;
    }

    if (response.statusCode !== 200 || !/(?:text\/html|application\/xhtml\+xml)/i.test(
      response.headers['content-type'] ?? ''
    )) {
      response.destroy();
      return undefined;
    }

    return { url, html: await readHtmlHead(response, response.headers['content-type']) };
  }
}

function decodeHtml(value: string) {
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity: string, code: string) => {
    if (!code.startsWith('#')) {
      const name = code.toLowerCase();
      return Object.hasOwn(entities, name) ? entities[name] : entity;
    }
    const hex = code[1].toLowerCase() === 'x';
    const point = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
  });
}

function* metaAttributes(html: string) {
  for (const [tag] of html.matchAll(/<meta\b(?:[^'">]|"[^"]*"|'[^']*')*>/gi)) {
    const attributes = new Map<string, string>();
    for (const [, key, quoted, single, bare] of tag.matchAll(
      /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g
    )) {
      attributes.set(key.toLowerCase(), decodeHtml(quoted ?? single ?? bare));
    }
    yield attributes;
  }
}

function readMetadata(html: string) {
  const metadata = new Map<string, string>();
  for (const attributes of metaAttributes(html)) {
    const name = (attributes.get('property') ?? attributes.get('name'))?.toLowerCase();
    const content = attributes.get('content')?.trim();
    if (name && content && !metadata.has(name)) {
      metadata.set(name, content);
    }
  }
  return metadata;
}

export async function fetchLinkPreview(url: URL): Promise<LinkPreview | undefined> {
  try {
    if (url.hostname === 'spotify.link') {
      // Only use the validated Spotify URL from oEmbed, never the returned HTML.
      const endpoint = new URL('https://open.spotify.com/oembed');
      endpoint.searchParams.set('url', url.href);
      const response = await fetch(endpoint, { redirect: 'error', signal: AbortSignal.timeout(4000) });
      if (response.ok) {
        const data: unknown = await response.json();
        if (!data || typeof data !== 'object' || !('html' in data) || typeof data.html !== 'string') return;
        const { html } = data;
        const player = spotifyEmbed(webUrl(html?.match(/\bsrc=["']([^"']+)/)?.[1]));
        if (player) return { spotify: player.src };
      }
      return;
    }
    const page = await fetchHead(url);
    if (!page) {
      return undefined;
    }

    const metadata = readMetadata(page.html);
    const image = ['og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image']
      .map((key) => webUrl(metadata.get(key), page.url))
      .find((candidate) => candidate?.protocol === 'https:');
    const title = metadata.get('og:title') ?? metadata.get('twitter:title') ??
      decodeHtml(page.html.match(/<title>([^<]*)<\/title>/i)?.[1] ?? '');
    const description = metadata.get('og:description') ?? metadata.get('twitter:description') ??
      metadata.get('description') ?? '';
    return {
      image: image && await publicAddress(image.hostname.replace(/^\[|\]$/g, '')) ? image.href : undefined,
      title: title.replace(/\s+/g, ' ').trim().slice(0, 180),
      description: description.replace(/\s+/g, ' ').trim().slice(0, 320)
    };
  } catch {
    return undefined;
  }
}
