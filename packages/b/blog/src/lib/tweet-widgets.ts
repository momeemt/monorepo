declare global {
  interface Window {
    twttr?: { widgets?: { load(root: Document | HTMLElement): void } };
  }
}

export function loadTweetWidgets(root: Document | HTMLElement) {
  if (!root.querySelector('.twitter-tweet')) return;
  if (window.twttr?.widgets) {
    window.twttr.widgets.load(root);
  } else if (!document.querySelector('script[data-twitter-widgets]')) {
    const script = document.createElement('script');
    script.async = true;
    script.dataset.twitterWidgets = 'true';
    script.src = 'https://platform.x.com/widgets.js';
    document.head.append(script);
  }
}
