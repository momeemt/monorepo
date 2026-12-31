import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const postSchema = z.object({
  category: z.enum(['Life', 'Tech', 'CS']),
  title: z.string(),
  description: z.string().optional(),
  pubDate: z.coerce.date(),
  author: z.string().default('momeemt'),
  tags: z.array(z.string()).optional(),
  thumbnail: z.string().optional()
});

const posts = defineCollection({
  loader: glob({ base: './src/content/posts', pattern: '**/*.{md,mdx}' }),
  schema: postSchema
});

const draft = defineCollection({
  loader: glob({ base: './src/content/draft', pattern: '**/*.{md,mdx}' }),
  schema: postSchema
});

export const collections = { posts, draft };
