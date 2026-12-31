import type { Author } from '../lib/authors';

export function ArticleAuthor({ author, inFooter = false }: { author: Author; inFooter?: boolean }) {
  const bio = author.bio && <p className="articleAuthorBio">{author.bio}</p>;

  return (
    <div className="articleAuthor">
      <img className="articleAuthorIcon" alt="" src={author.icon} />
      <div className="articleAuthorIdentity">
        <strong>{author.name}</strong>
        {inFooter && bio}
        <span className="articleAuthorLinks">
          {author.github_id && (
            <a
              href={`https://github.com/${author.github_id}`}
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub"
            >
              <i className="fa-brands fa-github" aria-hidden="true" />
            </a>
          )}
          {author.x_id && (
            <a
              href={`https://x.com/${author.x_id}`}
              target="_blank"
              rel="noreferrer"
              aria-label="X"
            >
              <i className="fa-brands fa-x-twitter" aria-hidden="true" />
            </a>
          )}
          {author.website && (
            <a href={author.website} target="_blank" rel="noreferrer" aria-label="Website">
              <i className="fa-solid fa-link" aria-hidden="true" />
            </a>
          )}
        </span>
      </div>
      {!inFooter && bio}
    </div>
  );
}
