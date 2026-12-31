import type { APIRoute } from 'astro';
import { generateOgImage } from '../../lib/og';
import { getVisiblePosts, type Post } from '../../lib/posts';
import { thumbnailPath } from '../../lib/thumbnails';

export async function getStaticPaths() {
  const posts = await getVisiblePosts();

  return posts.map((post) => ({
    params: { slug: post.id },
    props: { post }
  }));
}

export const GET: APIRoute<{ post: Post }> = async ({ props }) => {
  const { post } = props;
  const image = await generateOgImage({
    category: post.data.category,
    title: post.data.title,
    description: post.data.description,
    thumbnail: thumbnailPath(post.data.thumbnail, post.id)
  });

  return new Response(new Uint8Array(image), {
    headers: {
      'Cache-Control': import.meta.env.DEV
        ? 'no-store'
        : 'public, max-age=3600, stale-while-revalidate=86400',
      'Content-Type': 'image/png'
    }
  });
};
