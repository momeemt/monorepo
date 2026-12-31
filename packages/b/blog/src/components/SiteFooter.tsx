const sourceUrl = 'https://github.com/momeemt/monorepo/tree/develop/packages/b/blog';
const rssUrl = '/rss.xml';

export function SiteFooter({
  article = false,
  homeLink = article
}: {
  article?: boolean;
  homeLink?: boolean;
}) {
  return (
    <footer className="siteFooter">
      {homeLink ? (
        <>
          <a href="/">記事一覧に戻る</a>
          <span className="footerSeparator">|</span>
        </>
      ) : null}
      <a href={rssUrl}>RSS</a>
      <span className="footerSeparator">|</span>
      <a href={sourceUrl} target="_blank" rel="noreferrer">
        Source
      </a>
      <br />
      <br />
      <span>© 2022-2026 Mutsuha Asada</span>
    </footer>
  );
}
