import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkGraphviz from './src/lib/remark-graphviz.ts';
import remarkImageCaptions from './src/lib/remark-image-captions.ts';
import remarkInlineFootnotes from './src/lib/remark-inline-footnotes.ts';
import { saveLinkPreviews } from './src/lib/preview-cache.ts';
import remarkLinkPreviews from './src/lib/remark-link-previews.ts';
import remarkMath from 'remark-math';
import remarkTweetEmbeds from './src/lib/remark-tweet-embeds.ts';

const site = process.env.BLOG_SITE ?? 'https://blog.momee.mt';
const editorPlugins = process.env.BLOG_DRAFT_EDITOR === '1'
  ? [(await import('./editor/remark-rendered-blocks.ts')).default] : [];

// https://astro.build/config
export default defineConfig({
  site,
  integrations: [
    mdx(),
    react(),
    ...(process.env.BLOG_REFRESH_LINK_PREVIEWS === '1' ? [saveLinkPreviews()] : [])
  ],
  markdown: {
    syntaxHighlight: 'shiki',
    shikiConfig: {
      theme: 'github-light'
    },
    remarkPlugins: [
      remarkMath,
      remarkGfm,
      ...editorPlugins,
      remarkTweetEmbeds,
      remarkInlineFootnotes,
      remarkImageCaptions,
      remarkLinkPreviews,
      remarkGraphviz
    ],
    rehypePlugins: [rehypeKatex]
  }
});
