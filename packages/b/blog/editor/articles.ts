import { globSync, lstatSync, realpathSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

export function listArticles(content: string) {
  const articles = new Map<string, { path: string; draft: boolean }>();
  const drafts = globSync('draft/*.mdx', { cwd: content }).sort().reverse();
  const posts = globSync('posts/????/??/??/*/index.mdx', { cwd: content }).sort().reverse();

  // Keep drafts first, but prefer the dated post on a slug collision, just like Astro.
  for (const file of [...drafts, ...posts]) {
    const draft = dirname(file) === 'draft';
    const slug = draft ? basename(file, '.mdx') : basename(dirname(file));
    if (!/^[a-z0-9][a-z0-9_-]*$/.test(slug)) continue;
    const path = join(content, file);
    if (!lstatSync(path).isFile() || realpathSync(path) !== path) continue;
    articles.set(slug, { path, draft });
  }
  return articles;
}
