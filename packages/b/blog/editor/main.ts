import { createIcons, Feather, ListTree, Eye, Pencil, Undo2, Redo2, ChevronDown,
  Bold, Italic, Link2, Superscript, Code, Strikethrough, List, ListOrdered, Quote, ImagePlus, Trash2, X } from 'lucide';
import { createEditor } from './editing.ts';
import { mountArticle, prepareHeader, setUpContents } from './components/EditorPage.ts';
import { byId } from './dom.ts';
import { createArticleApi } from './api.ts';
import { isArticleSnapshot, type ArticleSnapshot, type Photo, type Revision } from './types.ts';
import { restoreEditableBlocks } from './schema.ts';
import './style.css';

const slug = location.pathname.split('/')[2];
const api = createArticleApi(slug);
const cacheKey = 'draft:' + slug;
const paper = byId('paper', 'main');
const reader = byId('reader', 'iframe');
const status = byId('status', 'span');
const saveButton = byId('save', 'button');
const previewButton = byId('preview', 'button');
const notice = byId('notice', 'div');

createIcons({ icons: { Feather, ListTree, Eye, Pencil, Undo2, Redo2, ChevronDown,
  Bold, Italic, Link2, Superscript, Code, Strikethrough, List, ListOrdered, Quote, ImagePlus, Trash2, X } });
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-close]')) {
  button.onclick = () => button.closest('dialog')?.close();
}

function message(text: string) {
  notice.textContent = text;
  notice.hidden = !text;
}

async function start() {
  const draft = await api.load();
  const publication = draft.isDraft ? '下書き' : '公開対象';
  const postUrl = '/posts/' + draft.post + '/';
  const page = await mountArticle(paper, postUrl);
  const { header, sidebar, body, renderedBody } = page;
  let { footnotes } = page;
  let revision = draft.version;
  let dirty = false;
  let saving: Promise<Revision> | undefined;
  let uploading = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  let previewAfter = 0;
  let notesRevision: string | undefined;
  let composing = false;
  let cached: unknown;
  try {
    cached = JSON.parse(localStorage.getItem(cacheKey) ?? 'null');
  } catch { /* The editor also works with storage disabled. */ }
  if (isArticleSnapshot(cached) && cached.version === revision) {
    draft.title = cached.title;
    draft.description = cached.description;
    draft.doc = restoreEditableBlocks(cached.doc, draft.editableById);
    dirty = true;
  }
  const title = prepareHeader(header, 'h1', 'タイトル', draft.title, changed);
  const description = prepareHeader(header, '.articleDescription', '概要', draft.description, changed);
  const editor = createEditor(body, draft, renderedBody, changed, upload,
    api.preview);
  const refreshContents = setUpContents(editor, sidebar);
  const select = byId('draft', 'select');
  for (const name of draft.available) select.add(new Option(name, name));
  select.hidden = draft.available.length <= 1;
  select.value = slug;
  select.onchange = async () => {
    if (await save()) location.assign('/edit/' + select.value + '/');
    else select.value = slug;
  };

  function snapshot(): ArticleSnapshot {
    return {
      version: revision, title: title.textContent.trim(), description: description.textContent.trim(),
      doc: editor.state.doc.toJSON()
    };
  }

  function cache() {
    try {
      if (dirty) localStorage.setItem(cacheKey, JSON.stringify(snapshot()));
      else localStorage.removeItem(cacheKey);
    } catch { /* Network saving is independent of browser storage. */ }
  }

  function refresh() {
    saveButton.disabled = !dirty || !!saving || uploading;
    byId('reorder', 'button').disabled = uploading;
    previewButton.disabled = !!saving || uploading;
    select.disabled = uploading;
    if (!uploading) status.textContent = saving ? '保存中…' : dirty ? '未保存' : '保存済み';
  }

  function changed() {
    generation++;
    dirty = true;
    refreshContents();
    refresh();
    clearTimeout(timer);
    if (!composing) {
      cache();
      timer = setTimeout(save, 2400);
    }
  }

  async function refreshFootnotes(version: string) {
    await new Promise(resolve => setTimeout(resolve, 650));
    if (notesRevision !== version) return;
    const response = await fetch(postUrl, { cache: 'no-store' });
    if (!response.ok || notesRevision !== version) return;
    const html = new DOMParser().parseFromString(await response.text(), 'text/html');
    if (notesRevision !== version) return;
    const section = html.querySelector('.articleContent > .footnotes');
    footnotes?.remove();
    footnotes = section;
    if (section) body.after(section);
  }

  async function save() {
    if (saving) return false;
    if (!dirty) return true;
    if (uploading || composing) return false;
    clearTimeout(timer);
    const pending = generation;
    const payload = snapshot();
    saving = api.save(payload);
    refresh();
    try {
      const result = await saving;
      revision = result.version;
      // Astro debounces content updates for 500 ms. Avoid loading the previous
      // version when Preview itself triggered this save.
      previewAfter = performance.now() + 650;
      notesRevision = revision;
      refreshFootnotes(revision).catch(console.warn);
      dirty = generation !== pending;
      cache();
      message('');
      document.title = title.textContent + ' | ' + publication;
      return !dirty;
    } catch (error) {
      message(error instanceof Error ? error.message : '保存できませんでした。通信状態を確認してください。');
      return false;
    } finally {
      saving = undefined;
      refresh();
      if (generation !== pending) {
        clearTimeout(timer);
        timer = setTimeout(save, 2400);
      }
    }
  }

  async function upload(files: File[]) {
    uploading = true;
    byId('photo', 'button').disabled = true;
    refresh();
    const photos: Photo[] = [];
    try {
      for (const file of files) {
        status.textContent = '画像 ' + (photos.length + 1) + '/' + files.length;
        photos.push(await api.upload(file));
      }
      message('');
      return photos;
    } catch (error) {
      message(error instanceof Error ? error.message : '画像を追加できませんでした。');
    } finally {
      uploading = false;
      byId('photo', 'button').disabled = false;
      refresh();
      if (dirty) timer = setTimeout(save, 2400);
    }
  }

  paper.addEventListener('compositionstart', () => {
    composing = true;
    clearTimeout(timer);
  });
  paper.addEventListener('compositionend', () => {
    composing = false;
    if (dirty) changed();
  });
  window.addEventListener('beforeunload', event => {
    if (dirty || uploading) {
      cache();
      event.preventDefault();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && dirty) {
      cache();
      save();
    }
  });
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      save();
    }
    if (event.key === 'Escape' && !reader.hidden) byId('back', 'button').click();
  });

  saveButton.onclick = save;
  previewButton.onclick = async () => {
    if (!await save()) return;
    const wait = previewAfter - performance.now();
    if (wait > 0) {
      previewButton.disabled = true;
      await new Promise(resolve => setTimeout(resolve, wait));
      refresh();
      if (dirty || saving || uploading) return;
    }
    const headings = [...editor.dom.querySelectorAll('h1,h2,h3,h4,h5,h6')];
    const current = headings.findLastIndex(el => el.getBoundingClientRect().top < 165);
    reader.onload = () => {
      const preview = reader.contentDocument;
      const heading = preview?.querySelectorAll('.articleContent :is(h1,h2,h3,h4,h5,h6)')[current];
      heading?.scrollIntoView();
    };
    reader.src = postUrl;
    reader.hidden = false;
    paper.inert = true;
    byId('back', 'button').hidden = false;
    document.body.classList.add('reading');
  };
  byId('back', 'button').onclick = () => {
    reader.hidden = true;
    reader.removeAttribute('src');
    paper.inert = false;
    byId('back', 'button').hidden = true;
    document.body.classList.remove('reading');
  };

  byId('publication', 'span').textContent = publication;
  document.title = draft.title + ' | ' + publication;
  paper.hidden = false;
  refresh();
  if (dirty) message('この端末に残っていた未保存の編集を復元しました。');
}

start().catch(error => {
  status.textContent = '読み込み失敗';
  message(error.message);
});
