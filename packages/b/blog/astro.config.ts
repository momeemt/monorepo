import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkGraphviz from './src/lib/remark-graphviz.ts';
import remarkImageCaptions from './src/lib/remark-image-captions.ts';
import remarkInlineFootnotes from './src/lib/remark-inline-footnotes.ts';
import remarkMath from 'remark-math';
import remarkTweetEmbeds from './src/lib/remark-tweet-embeds.mjs';

const site = process.env.BLOG_SITE ?? 'https://blog.momee.mt';
// https://astro.build/config
export default defineConfig({
  site,
  integrations: [mdx(), react()],
  markdown: {
    syntaxHighlight: 'shiki',
    shikiConfig: {
      theme: 'github-light'
    },
    remarkPlugins: [
      remarkMath,
      remarkGfm,
      remarkTweetEmbeds,
      remarkInlineFootnotes,
      remarkImageCaptions,
      remarkGraphviz
    ],
    rehypePlugins: [rehypeKatex]
  }
});
