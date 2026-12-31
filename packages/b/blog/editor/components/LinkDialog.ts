import type { Node as ProseNode } from 'prosemirror-model';
import { NodeSelection, TextSelection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { byId, required } from '../dom.ts';
import { schema, previewUrl, validLink } from '../schema.ts';

const { marks, nodes } = schema;

export function replaceStandaloneLink(view: EditorView, from: number, to: number, href: string, label = '') {
  if (!previewUrl(href)) return false;
  const { doc, tr } = view.state;
  const $from = doc.resolve(from);
  const attrs = { href, label: label === href ? '' : label };
  if ($from.depth === 0 && $from.nodeAfter?.type === nodes.link_block) {
    tr.setNodeMarkup(from, nodes.link_block, attrs);
    tr.setSelection(NodeSelection.create(tr.doc, from));
  } else {
    if ($from.depth !== 1 || $from.parent.type !== nodes.paragraph ||
      from !== $from.start() || to !== $from.end()) return false;
    const start = $from.before();
    tr.replaceWith(start, $from.after(), [nodes.link_block.create(attrs), nodes.paragraph.create()]);
    tr.setSelection(TextSelection.create(tr.doc, start + 2));
  }
  view.dispatch(tr.scrollIntoView());
  return true;
}

export function setUpLinkDialog(view: EditorView) {
  const dialog = byId('hyperlink', 'dialog');
  const label = byId('label', 'input');
  const input = byId('url', 'input');
  const unlink = byId('unlink', 'button');
  let from: number, to: number;
  let block: ProseNode | null;

  function openLink() {
    const { doc, selection } = view.state;
    block = selection instanceof NodeSelection && selection.node.type === nodes.link_block ? selection.node : null;
    if (!block && (!selection.$from.sameParent(selection.$to) || !selection.$from.parent.type.allowsMarkType(marks.link))) {
      return false;
    }
    from = selection.from;
    to = selection.to;
    const { $from } = selection;
    const link = marks.link.isInSet($from.nodeAfter?.marks ?? []) ||
      marks.link.isInSet($from.nodeBefore?.marks ?? []);
    if (link && selection.empty) {
      while (from > $from.start() && link.isInSet(doc.resolve(from).nodeBefore?.marks ?? [])) from--;
      while (to < $from.end() && link.isInSet(doc.resolve(to).nodeAfter?.marks ?? [])) to++;
    }
    const field = label.closest('label');
    if (field) field.hidden = !!block;
    label.value = block ? block.attrs.label : doc.textBetween(from, to);
    input.value = block?.attrs.href ?? link?.attrs.href ?? '';
    input.setCustomValidity('');
    unlink.textContent = block ? '削除' : 'リンクを解除';
    unlink.hidden = !block && !link;
    dialog.showModal();
    input.focus();
    return true;
  }

  byId('link', 'button').onclick = openLink;
  dialog.onclose = () => view.focus();
  input.oninput = () => input.setCustomValidity('');
  unlink.onclick = () => {
    view.dispatch(block ? view.state.tr.delete(from, to) : view.state.tr.removeMark(from, to, marks.link));
    dialog.close();
  };
  required<HTMLFormElement>(dialog, 'form').onsubmit = event => {
    event.preventDefault();
    const href = input.value.trim();
    if (!validLink(href) || (block && !previewUrl(href))) {
      input.setCustomValidity('URL を確認してください。');
      input.reportValidity();
      return;
    }
    if (replaceStandaloneLink(view, from, to, href, label.value)) {
      dialog.close();
      return;
    }
    const tr = view.state.tr;
    const text = label.value || href;
    if (tr.doc.textBetween(from, to) !== text) tr.insertText(text, from, to);
    tr.addMark(from, from + text.length, marks.link.create({ href }));
    view.dispatch(tr.setSelection(TextSelection.create(tr.doc, from + text.length)));
    dialog.close();
  };
  return openLink;
}
