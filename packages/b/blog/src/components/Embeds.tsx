import { mediaAllow, spotifyEmbed, webUrl } from '../lib/link-preview.ts';

type EmbedFrameProps = {
  allow?: string;
  children?: never;
  className?: string;
  height?: number | string;
  src: string;
  title: string;
};

type SpotifyEmbedType = 'album' | 'artist' | 'episode' | 'playlist' | 'show' | 'track';

type SpotifyEmbedProps = {
  height?: number;
  id?: string;
  title?: string;
  type?: SpotifyEmbedType;
  url?: string;
};

function classNames(...values: Array<string | undefined>) {
  return values.filter(Boolean).join(' ');
}

export function EmbedFrame({
  allow = mediaAllow,
  className,
  height = 152,
  src,
  title
}: EmbedFrameProps) {
  return (
    <div className={classNames('embedFrame', className)}>
      <iframe
        allow={allow}
        allowFullScreen
        height={height}
        loading="lazy"
        src={src}
        title={title}
        width="100%"
      />
    </div>
  );
}

export function SpotifyEmbed({
  height,
  id,
  title = 'Spotify embed',
  type = 'track',
  url
}: SpotifyEmbedProps) {
  const embed = spotifyEmbed(webUrl(id ? 'https://open.spotify.com/' + type + '/' + encodeURIComponent(id) : url));
  if (!embed) throw new Error('SpotifyEmbed requires a supported Spotify URL or ID');

  return (
    <EmbedFrame
      className="spotifyEmbed"
      height={height ?? embed.height}
      src={embed.src}
      title={title}
    />
  );
}

export function SpotifyTrack(props: Omit<SpotifyEmbedProps, 'type'>) {
  return <SpotifyEmbed title="Spotify track" {...props} type="track" />;
}

export function SpotifyAlbum(props: Omit<SpotifyEmbedProps, 'type'>) {
  return <SpotifyEmbed title="Spotify album" {...props} type="album" />;
}

export function SpotifyPlaylist(props: Omit<SpotifyEmbedProps, 'type'>) {
  return <SpotifyEmbed title="Spotify playlist" {...props} type="playlist" />;
}
