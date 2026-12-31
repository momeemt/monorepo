import type { Properties, Text } from 'hast';
import {
  mediaAllow, spotifyEmbed, tweetUrl, webUrl, youtubeEmbed,
  type EmbedSource, type LinkPreview
} from '../lib/link-preview.ts';

// Both MDX and the editor render the same tree. Only the editor converts it to live DOM nodes.
export interface PreviewElement {
  type: 'element';
  tagName: keyof HTMLElementTagNameMap;
  properties: Properties;
  children: (PreviewElement | Text)[];
}

function element(tagName: PreviewElement['tagName'], properties: Properties,
  ...children: (string | PreviewElement)[]): PreviewElement {
  return {
    type: 'element', tagName, properties,
    children: children.map(child => typeof child === 'string' ? { type: 'text', value: child } : child)
  };
}

export function renderTweet(href: string) {
  return element('div', { className: ['twitterEmbed'] },
    element('blockquote', { className: ['twitter-tweet'], dataDnt: 'true' },
      element('a', { href }, href)));
}

function renderLinkCard(url: URL, preview?: LinkPreview | null, label?: string) {
  const hostname = url.hostname.replace(/^www\./, '');
  const { image, title, description } = preview ?? {};
  const displayLabel = webUrl(label)?.href === url.href ? undefined : label;
  const text = [element('span', { className: ['linkPreviewTitle'] }, (image && title) || displayLabel || title || url.href)];
  if (description) text.push(element('span', { className: ['linkPreviewDescription'] }, description));
  text.push(element('span', { className: ['linkPreviewDomain'] }, hostname));
  const parts = [element('span', { className: ['linkPreviewBody'] }, ...text)];
  if (image) {
    parts.push(element('img', {
      src: image, alt: '', loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer'
    }));
  }
  return element('a', { className: ['linkPreview'], href: url.href }, ...parts);
}

function frameProperties(player: EmbedSource, title: string) {
  return { ...player, width: '100%', title, loading: 'lazy', allow: mediaAllow, allowFullscreen: true };
}

export function renderPreview(url: URL, preview?: LinkPreview | null, label?: string) {
  const tweet = tweetUrl(url.href);
  if (tweet && (!label || label === url.href)) return renderTweet(tweet);
  const video = youtubeEmbed(url);
  if (video) {
    const player = new URL(video.src);
    const id = player.pathname.slice('/embed/'.length);
    let watchUrl = url;
    if (url.pathname.startsWith('/embed/')) {
      watchUrl = new URL('https://www.youtube.com/watch?v=' + id);
      const start = player.searchParams.get('start');
      if (start) watchUrl.searchParams.set('t', start);
    }
    const title = webUrl(label)?.href === url.href ? undefined : label;
    const fallback = renderLinkCard(watchUrl, {
      image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      title: title || 'YouTube で見る',
      description: title ? 'YouTube で見る' : undefined
    });

    return element('div', { className: ['embedFrame', 'youtubeEmbed'] },
      element('iframe', {
        ...frameProperties(video, 'YouTube 動画'), referrerPolicy: 'strict-origin-when-cross-origin'
      }),
      element('div', { hidden: true }, fallback));
  }

  const music = spotifyEmbed(url) ?? spotifyEmbed(webUrl(preview?.spotify));
  if (music) {
    return element('div', { className: ['embedFrame', 'spotifyEmbed'] },
      element('iframe', frameProperties(music, 'Spotify')));
  }
  return renderLinkCard(url, preview, label);
}
