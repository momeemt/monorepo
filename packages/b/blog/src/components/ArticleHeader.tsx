import type { PostSummary } from '../lib/posts';
import { formatDate, PostStatus } from './PostMetadata';

type PostHeaderProps = Pick<PostSummary, 'title' | 'description' | 'pubDate' | 'draft'>;

export function ArticleTags({ tags }: { tags: string[] }) {
  if (tags.length === 0) {
    return null;
  }

  return (
    <nav className="articleTags" aria-label="タグ">
      <span className="articleTagsLabel">Tags</span>
      {tags.map((tag) => (
        <a className="articleTagLink" href={`/tags/${encodeURIComponent(tag)}/`} key={tag}>
          {tag}
        </a>
      ))}
    </nav>
  );
}

export function PostHeader({ title, description, pubDate, draft }: PostHeaderProps) {
  return (
    <header className="articleHeader">
      <h1>{title}</h1>
      {description && <p className="articleDescription">{description}</p>}
      <p className="articleDate">
        <time dateTime={pubDate}>{formatDate(pubDate)}</time>
        <PostStatus draft={draft} />
      </p>
    </header>
  );
}
