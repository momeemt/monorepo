import type { ArticleSnapshot, EditorDocument, FetchPreview, Photo, Revision } from './types.ts';
import type { LinkPreview } from '../src/lib/link-preview.ts';

export function createArticleApi(slug: string) {
  const base = '/edit/' + encodeURIComponent(slug) + '/';

  async function request<T>(path: string, method: 'GET' | 'PUT' | 'POST', body?: BodyInit): Promise<T> {
    const response = await fetch(base + path, {
      method, body, headers: { 'X-Blog-Editor': '1' },
      signal: AbortSignal.timeout(60000)
    });
    if (!response.ok) throw new Error(await response.text());
    return response.json();
  }

  const preview: FetchPreview = href => request<LinkPreview | null>('preview', 'POST', href);
  return {
    load: () => request<EditorDocument>('document', 'GET'),
    save: (snapshot: ArticleSnapshot) => request<Revision>('document', 'PUT', JSON.stringify(snapshot)),
    upload: (file: File) => request<Photo>('image', 'POST', file),
    preview
  };
}
