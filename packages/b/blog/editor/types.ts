import type { LinkPreview } from '../src/lib/link-preview.ts';

// Wire format shared by the editor, local recovery and the save endpoint.
// The ProseMirror schema validates the actual node types and attributes on save.
export interface EditorNode {
  type: string;
  attrs?: Record<string, unknown>;
  text?: string;
  content?: EditorNode[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}

export interface ArticleEdits {
  title: string;
  description: string;
  doc: EditorNode;
}

export interface Revision {
  version: string;
}

export type ArticleSnapshot = ArticleEdits & Revision;

export interface EditorDocument extends ArticleSnapshot {
  available: string[];
  isDraft: boolean;
  post: string;
  preserved: Record<string, string>;
  editableById: Record<string, EditorNode>;
}

export interface Photo { src: string }
export type Upload = (files: File[]) => Promise<Photo[] | undefined>;
export type FetchPreview = (href: string) => Promise<LinkPreview | null>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isEditorNode(value: unknown): value is EditorNode {
  if (!isRecord(value) || typeof value.type !== 'string') return false;
  if (value.text !== undefined && typeof value.text !== 'string') return false;
  if (value.attrs !== undefined && !isRecord(value.attrs)) return false;
  if (value.marks !== undefined && (!Array.isArray(value.marks) ||
    !value.marks.every(mark => isRecord(mark) && typeof mark.type === 'string' &&
      (mark.attrs === undefined || isRecord(mark.attrs))))) return false;
  return value.content === undefined || (Array.isArray(value.content) && value.content.every(isEditorNode));
}

export function isArticleSnapshot(value: unknown): value is ArticleSnapshot {
  return isRecord(value) && typeof value.version === 'string' && typeof value.title === 'string' &&
    typeof value.description === 'string' && isEditorNode(value.doc) && value.doc.type === 'doc';
}
