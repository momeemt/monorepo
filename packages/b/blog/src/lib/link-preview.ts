export interface LinkPreview {
  title?: string;
  description?: string;
  image?: string;
  spotify?: string;
}

export interface EmbedSource {
  src: string;
  height?: number;
}

export const mediaAllow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';

const youtubeHosts = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com']);
const youtubeEmbedHosts = new Set(['youtube-nocookie.com', 'www.youtube-nocookie.com']);

export function webUrl(value?: string, base?: URL) {
  if (!value || !URL.canParse(value, base)) return;
  const url = new URL(value, base);
  if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.port) {
    return url;
  }
}

export function spotifyEmbed(url?: URL) {
  if (url?.hostname !== 'open.spotify.com') return;
  const match = /^\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/)?(?:embed\/)?(track|album|playlist|artist|show|episode)\/([a-zA-Z0-9]+)\/?$/i.exec(url.pathname);
  if (!match) return;
  const type = match[1].toLowerCase();
  const id = match[2];
  return {
    src: 'https://open.spotify.com/embed/' + type + '/' + id,
    height: type === 'track' || type === 'episode' ? 152 : 352
  };
}

export function youtubeEmbed(url?: URL) {
  if (!url) return;
  const { hostname, pathname, searchParams } = url;
  let id;

  if (hostname === 'youtu.be') {
    id = /^\/([^/]+)\/?$/.exec(pathname)?.[1];
  } else if (youtubeHosts.has(hostname)) {
    id = pathname === '/watch' || pathname === '/watch/' ? searchParams.get('v') :
      /^\/(?:embed|shorts|live)\/([^/]+)\/?$/.exec(pathname)?.[1];
  } else if (youtubeEmbedHosts.has(hostname)) {
    id = /^\/embed\/([^/]+)\/?$/.exec(pathname)?.[1];
  }

  if (/^[A-Za-z0-9_-]{11}$/.test(id ?? '')) {
    const start = searchParams.get('start');
    const offset = start && /^\d+$/.test(start) ? '?start=' + start : '';
    return { src: 'https://www.youtube-nocookie.com/embed/' + id + offset };
  }
}

const tweetHosts = new Set(['x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com']);

export function tweetUrl(value: string) {
  let url;

  try {
    url = new URL(value);
  } catch {
    return undefined;
  }

  if (!tweetHosts.has(url.hostname.toLowerCase())) {
    return undefined;
  }

  const parts = url.pathname.split('/').filter(Boolean);
  const [user, status, id] = parts;

  if (!user || !['status', 'statuses'].includes(status) || !/^[0-9]+$/.test(id ?? '')) {
    return undefined;
  }

  return `https://x.com/${encodeURIComponent(user)}/status/${id}`;
}
