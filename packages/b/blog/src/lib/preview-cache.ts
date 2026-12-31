import { rename, rm, writeFile } from 'node:fs/promises';
import savedPreviews from './link-previews.json' with { type: 'json' };
import { fetchLinkPreview } from './link-preview-metadata.ts';
import type { AstroIntegration } from 'astro';
import { spotifyEmbed, youtubeEmbed, type LinkPreview } from './link-preview.ts';

const previews = new Map<string, LinkPreview | null>(Object.entries(savedPreviews));
const requests = new Map<string, Promise<LinkPreview | null>>();
const queue: Promise<void | LinkPreview | null>[] = Array.from({ length: 8 }, () => Promise.resolve());
let nextSlot = 0;

export async function getPreview(url: URL) {
  if (spotifyEmbed(url) || youtubeEmbed(url)) return;
  const key = url.href.split('#')[0];
  const saved = previews.get(key);
  if (process.env.BLOG_LINK_PREVIEWS_OFFLINE === '1' ||
    (previews.has(key) && process.env.BLOG_REFRESH_LINK_PREVIEWS !== '1')) {
    return saved;
  }

  if (!requests.has(key)) {
    const slot = nextSlot % queue.length;
    nextSlot += 1;
    const request = queue[slot].then(async () => {
      const preview = await fetchLinkPreview(new URL(key)) ?? saved ?? null;
      previews.set(key, preview);
      return preview;
    });
    queue[slot] = request;
    requests.set(key, request);
  }
  return requests.get(key);
}

export function saveLinkPreviews(): AstroIntegration {
  return {
    name: 'save-link-previews',
    hooks: {
      'astro:build:done': async () => {
        const path = 'src/lib/link-previews.json';
        const temporary = `${path}.${crypto.randomUUID()}.tmp`;
        const sorted = [...previews].sort(([left], [right]) => left.localeCompare(right));
        try {
          await writeFile(temporary, JSON.stringify(Object.fromEntries(sorted), null, 2) + '\n');
          await rename(temporary, path);
        } finally {
          await rm(temporary, { force: true });
        }
      }
    }
  };
}
