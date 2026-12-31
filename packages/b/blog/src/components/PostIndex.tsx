import type { PostSummary } from '../lib/posts';
import { PostList } from './PostList';
import { SiteFooter } from './SiteFooter';

const siteName = 'blog.momee.mt';
const comments = [
  '計算機と羊文学が好きで、マヨネーズが苦手です',
  '人のブログを読むのが好きなので書いている',
  '精神状態が悪い時は散歩に出掛けてください',
  'スティックカフェオレのことをコーヒーと呼んでいる',
  '鍋料理を賞味期限内に食べ切ることができない',
];

function ViewSwitcher() {
  return (
    <div className="viewSwitcher" role="group" aria-label="表示切り替え">
      <button
        type="button"
        className="active"
        aria-pressed="true"
        data-view-option="card"
      >
        カード
      </button>
      <button
        type="button"
        aria-pressed="false"
        data-view-option="list"
      >
        リスト
      </button>
    </div>
  );
}

interface PostIndexProps {
  posts: PostSummary[];
  tag?: string;
}

export function PostIndex({ posts, tag }: PostIndexProps) {
  return (
    <div className="homePage" data-view="card">
      <h1 className="siteTitle">{tag ? <>#{tag}</> : siteName}</h1>
      {tag ? (
        <p className="siteDescription">タグ「{tag}」の記事</p>
      ) : (
        <p className="siteDescription" data-comments={JSON.stringify(comments)} data-comment-pending="true">
          {comments[0]}
        </p>
      )}
      <div className="sectionDivider">
        <span className="sectionDividerLabel">
          <i className={tag ? 'fa-solid fa-tag' : 'fa-solid fa-kiwi-bird'} aria-hidden="true" />
          {tag ? '該当記事' : '新しい記事'}
        </span>
      </div>
      <ViewSwitcher />
      <PostList posts={posts} />
      <SiteFooter homeLink={!!tag} />
    </div>
  );
}
