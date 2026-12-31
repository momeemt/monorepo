import type { Author } from '../lib/authors';
import type { PostSummary } from '../lib/posts';
import { formatDate, PostStatus } from './PostMetadata';

type PostListProps = {
  posts: PostSummary[];
};

function CategoryBadge({ category }: { category: PostSummary['category'] }) {
  return <span className={`categoryBadge ${category.toLowerCase()}`}>{category}</span>;
}

function AuthorMark({ author }: { author: Author }) {
  return (
    <span className="postAuthor">
      <img alt="" src={author.icon} loading="lazy" decoding="async" />
      <span>{author.name}</span>
    </span>
  );
}

export function PostList({ posts }: PostListProps) {
  return (
    <section className="postList" aria-label="新しい記事">
      <div className="postGrid">
        {posts.map((post, index) => (
          <PostCard post={post} key={post.href} priority={index < 3} />
        ))}
      </div>
      <div className="postRows">
        {posts.map((post) => (
          <PostRow post={post} key={post.href} />
        ))}
      </div>
    </section>
  );
}

function PostThumbnail({ post, priority = false }: { post: PostSummary; priority?: boolean }) {
  return (
    <div className="postThumbnail">
      <CategoryBadge category={post.category} />
      <PostStatus draft={post.draft} />
      <img
        alt=""
        src={post.thumbnail}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        decoding="async"
        data-loaded="false"
      />
    </div>
  );
}

function PostCard({ post, priority }: { post: PostSummary; priority: boolean }) {
  return (
    <article className="postCard">
      <a href={post.href}>
        <PostThumbnail post={post} priority={priority} />
        <div className="postBody">
          <h2>{post.title}</h2>
          {post.description && <p className="postDescription">{post.description}</p>}
          <time className="postDate" dateTime={post.pubDate}>
            {formatDate(post.pubDate)}
          </time>
        </div>
        <AuthorMark author={post.author} />
      </a>
    </article>
  );
}

function PostRow({ post }: { post: PostSummary }) {
  return (
    <article className="postRow">
      <a href={post.href}>
        <p className="postRowMeta">
          <PostStatus draft={post.draft} />
          <span className={`postRowCategory ${post.category.toLowerCase()}`}>{post.category}</span>
          <time className="postDate" dateTime={post.pubDate}>
            {formatDate(post.pubDate)}
          </time>
          <span>{post.author.name}</span>
        </p>
        <h2>{post.title}</h2>
        {post.description && <p className="postDescription">{post.description}</p>}
      </a>
    </article>
  );
}
