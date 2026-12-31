declare global {
  interface Window {
    YT?: typeof YT;
    onYouTubeIframeAPIReady?: () => void;
  }
}

type PlayerConstructor = typeof YT.Player;
let playerApi: Promise<PlayerConstructor | undefined> | undefined;

function loadYouTubePlayer() {
  if (typeof window.YT?.Player === 'function') return Promise.resolve(window.YT.Player);
  playerApi ??= new Promise<PlayerConstructor | undefined>(resolve => {
    const script = document.createElement('script');
    const previous = window.onYouTubeIframeAPIReady;
    const timeout = window.setTimeout(() => finish(), 8000);

    function finish(Player?: PlayerConstructor) {
      window.clearTimeout(timeout);
      if (window.onYouTubeIframeAPIReady === ready) window.onYouTubeIframeAPIReady = previous;
      resolve(Player);
    }

    function ready() {
      finish(window.YT?.Player);
      previous?.();
    }

    window.onYouTubeIframeAPIReady = ready;
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = () => finish();
    document.head.append(script);
  });
  return playerApi;
}

export function watchYouTubeEmbed(embed: Element) {
  const iframe = embed.querySelector('iframe');
  const fallback = embed.querySelector<HTMLAnchorElement>('[hidden] > .linkPreview');
  if (!iframe || !fallback) return;

  let active = true;
  let player: YT.Player | undefined;
  const observer = new IntersectionObserver(async entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    const Player = await loadYouTubePlayer();
    if (!Player || !active || !iframe.isConnected) return;

    const src = new URL(iframe.src);
    src.searchParams.set('enablejsapi', '1');
    src.searchParams.set('origin', window.location.origin);
    iframe.src = src.href;
    player = new Player(iframe, {
      events: {
        onError({ target }) {
          if (!active || !embed.isConnected) return;
          const focused = document.activeElement === iframe;
          const card = fallback.cloneNode(true);
          if (!(card instanceof HTMLAnchorElement)) return;
          const image = card.querySelector('img');
          image?.addEventListener('error', () => image.remove(), { once: true });
          embed.replaceWith(card);
          if (focused) card.focus({ preventScroll: true });
          target.destroy();
          player = undefined;
        }
      }
    });
  }, { rootMargin: '600px' });
  observer.observe(embed);

  return () => {
    active = false;
    observer.disconnect();
    player?.destroy();
  };
}
