# blog.momee.mt

Astro blog with MDX posts, Shiki code blocks, KaTeX math, and a card layout
based on the previous `blog.momee.mt`.

## Commands

Use the Node.js version from the Nix development shell (Node.js 22.12 or later).
The editor and tests run TypeScript directly using Node's built-in type
stripping. Install both sets of dependencies for development.

```sh
npm ci
npm ci --prefix editor
npm run check
npm test
npm run dev
npm run build
npm run preview
```

The public build only needs the root dependencies. `npm run check` checks the
Astro templates, React components and editor with strict TypeScript. `npm test`
also checks that loading and saving an unchanged post preserves its MDX byte for
byte.

## Link previews

Paste a web URL in its own paragraph to create a preview card. Cards show the
title, description, domain, and image when available. Standalone Spotify and
YouTube video URLs automatically display a player. Inline links stay inline. Tap
a card or the link icon beside a player to change or remove its URL. Run
`BLOG_REFRESH_LINK_PREVIEWS=1 npm run build` to refresh the metadata used by the
offline Nix build, including resolved spotify.link URLs.

## Local editor

Run this from the blog directory after installing the dependencies.

```sh
npm run edit
```

Open <http://127.0.0.1:4323/edit/> to edit a draft or a dated post. Both use
`/edit/<slug>/`. The editor autosaves to the selected MDX file. It stores WebP
photos in `src/content/draft/assets/<slug>/` for drafts and in the post's own
`assets/` directory for dated posts. Select a short bullet or italic caption
before adding a photo to reuse the text as its caption. Custom MDX blocks are
read-only. Use the preview button for the full Astro render.

Choose **並べ替え** in the table of contents to reorder sibling sections. Drag a
heading or use the arrow buttons to move it with its text, images and
subheadings. Choose **適用** to apply all moves as one undoable edit, or **キャンセル**
to discard them.

For phone access, set `BLOG_EDITOR_HOST` to the Mac's full Tailscale DNS name
and `BLOG_EDITOR_USER` to its Tailscale login when running `npm run edit`. Point
Tailscale Serve at port 4323. The editor checks the identity header provided by
Serve and binds to the loopback interface.

## Code layout

- `src/components/` contains the article, list and navigation components.
  `LinkPreview.ts` builds the same preview tree for MDX and the editor.
- `src/layouts/Layout.astro` composes the page and loads `src/styles/` in
  cascade order. `src/lib/` contains Markdown plugins and browser helpers.
- `editor/components/` contains the ProseMirror views and editor controls.
  `editor/types.ts` defines the shared document format. `editor/document.ts`
  handles MDX conversion and `editor/storage.ts` handles files and revisions.

## Posts

Keep drafts in `src/content/draft/<slug>.mdx`. The development server marks
drafts as **下書き** and posts included in the public build as **公開対象**. These
labels are only visible in development. Drafts are excluded from RSS and the
production build.

To publish, move the MDX file to `src/content/posts/YYYY/MM/DD/<slug>/index.mdx`
and move referenced images into `assets/` beside it. Update image paths from
`./assets/<slug>/photo.webp` to `./assets/photo.webp`. Set `slug` to the
directory name to keep the URL at `/posts/<slug>/`.

```md
---
title: Post title
category: Tech
description: Optional summary.
pubDate: 2026/05/28
slug: example-post
tags:
  - Astro
thumbnail: smoking-girl
---
```
