import { getCollection, type CollectionEntry } from 'astro:content';
import { findAuthor } from './authors';
import { thumbnailPath } from './thumbnails';

export type Post = CollectionEntry<'posts' | 'draft'>;
export type PostSummary = ReturnType<typeof postSummary>;

export function isLookBackPost(id: string) {
  return /^look-back-\d{4}$/.test(id);
}

export function postSummary({ collection, id, data }: Post) {
  return {
    category: data.category,
    href: `/posts/${id}/`,
    title: data.title,
    description: data.description,
    pubDate: data.pubDate.toISOString(),
    thumbnail: thumbnailPath(data.thumbnail, id),
    author: findAuthor(data.author),
    draft: collection === 'draft'
  };
}

export async function getVisiblePosts() {
  const posts = await getCollection('posts');
  if (!import.meta.env.DEV) {
    return posts;
  }

  const publishedIds = new Set(posts.map((post) => post.id));
  const drafts = await getCollection('draft', (post) => !publishedIds.has(post.id));
  return [...posts, ...drafts];
}
