import { Fragment, Slice } from 'prosemirror-model';
import { NodeSelection, TextSelection, type Selection, type SelectionBookmark } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { parentOfType } from './commands.ts';
import { replaceStandaloneLink } from './components/LinkDialog.ts';
import { byId, required } from './dom.ts';
import { schema, previewUrl } from './schema.ts';
import type { Photo, Upload } from './types.ts';

const { marks, nodes } = schema;

function insertPhotos(view: EditorView, selection: Selection, photos: Photo[]) {
  const { $from, from, to } = selection;
  const { parent } = $from;
  const blockDepth = parentOfType(selection, nodes.details) + 1;
  const tr = view.state.tr;
  const previousPhoto = selection instanceof NodeSelection && selection.node.type === nodes.figure;
  let caption = '';
  let replaceListItem = false;
  if (previousPhoto) {
    caption = selection.node.textContent;
    tr.setSelection(selection);
  } else if (photos.length === 1 && parent.type === nodes.paragraph && $from.sameParent(selection.$to)) {
    const selectedLine = from === $from.start() && to === $from.end();
    const isCaption = parent.childCount === 1 && marks.em.isInSet(parent.child(0).marks);
    replaceListItem = $from.depth === blockDepth + 2 && $from.node(blockDepth).type === nodes.bullet_list &&
      $from.node(blockDepth + 1).childCount === 1 && parent.childCount === 1 &&
      parent.child(0).isText && !parent.child(0).marks.length && parent.textContent.length < 100;
    if (selectedLine || isCaption || replaceListItem) {
      caption = parent.textContent;
      tr.setSelection(TextSelection.create(tr.doc, $from.start(), $from.end()));
    } else {
      tr.setSelection(TextSelection.create(tr.doc, to));
    }
  } else {
    tr.setSelection(TextSelection.near(tr.doc.resolve(to)));
  }
  const figures = photos.map(({ src }, index) => {
    const label = index === 0 ? caption : '';
    const content = index === 0 && previousPhoto ? selection.node.content :
      label ? schema.text(label) : null;
    return nodes.figure.create({ src, alt: label }, content);
  });
  if (replaceListItem) {
    // Split a list of photo captions around the uploaded figure.
    const list = $from.node(blockDepth);
    const index = $from.index(blockDepth);
    const replacement = [];
    if (index > 0) replacement.push(list.copy(Fragment.fromArray(list.content.content.slice(0, index))));
    replacement.push(...figures);
    if (index + 1 < list.childCount) {
      replacement.push(list.copy(Fragment.fromArray(list.content.content.slice(index + 1, list.childCount))));
    }
    tr.replaceWith($from.before(blockDepth), $from.after(blockDepth), replacement);
  } else if (parent.type === nodes.figure) {
    tr.insert($from.after(), figures);
  } else if ($from.depth > blockDepth) {
    tr.insert($from.after(blockDepth), figures);
  } else {
    tr.replaceSelection(new Slice(Fragment.fromArray(figures), 0, 0));
  }
  tr.doc.descendants((node, pos) => {
    if (node === figures.at(-1)) {
      tr.setSelection(TextSelection.create(tr.doc, pos + 1 + node.content.size));
    }
  });
  view.dispatch(tr.scrollIntoView());
}

export function setUpPhotos(view: EditorView, upload: Upload) {
  const picker = byId('images', 'input');
  let bookmark: SelectionBookmark;
  byId('remove-photo', 'button').onclick = () => {
    if (!(view.state.selection instanceof NodeSelection) || view.state.selection.node.type !== nodes.figure) return;
    view.dispatch(view.state.tr.deleteSelection());
    view.focus();
  };
  byId('photo', 'button').onclick = () => {
    bookmark = view.state.selection.getBookmark();
    picker.click();
  };
  picker.onchange = () => {
    if (picker.files?.length) uploadFiles([...picker.files], bookmark.resolve(view.state.doc));
    picker.value = '';
  };

  async function uploadFiles(files: File[], selection: Selection) {
    const toolbar = required(document, '.format');
    toolbar.inert = true;
    view.setProps({ editable: () => false });
    try {
      const photos = await upload(files);
      if (photos) insertPhotos(view, selection, photos);
    } finally {
      toolbar.inert = false;
      view.setProps({ editable: () => true });
    }
  }

  function handleFiles(_: EditorView, event: DragEvent | ClipboardEvent) {
    const data = 'clipboardData' in event ? event.clipboardData : event.dataTransfer;
    if (!data) return false;
    const files = Array.from(data.files).filter(file => file.type.startsWith('image/'));
    if (!files.length) return false;
    const point = event instanceof DragEvent && view.posAtCoords({ left: event.clientX, top: event.clientY });
    const selection = point ? TextSelection.near(view.state.doc.resolve(point.pos)) : view.state.selection;
    uploadFiles(files, selection);
    return true;
  }
  view.setProps({
    handleDrop: handleFiles,
    handlePaste(view, event) {
      const data = event.clipboardData;
      if (!data) return false;
      const { from, to, $from, $to } = view.state.selection;
      const href = (data.getData('text/uri-list') || data.getData('text/plain')).trim();
      if (!previewUrl(href)) return handleFiles(view, event);
      if (replaceStandaloneLink(view, from, to, href)) return true;
      if ($from.sameParent($to) && $from.parent.type.allowsMarkType(marks.link)) {
        const link = schema.text(href, [marks.link.create({ href })]);
        view.dispatch(view.state.tr.replaceSelectionWith(link, false).scrollIntoView());
        return true;
      }
      return false;
    }
  });
}
