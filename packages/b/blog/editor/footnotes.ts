import type { Node as ProseNode, NodeType } from 'prosemirror-model';
import type { EditorView } from 'prosemirror-view';
import { byId, required } from './dom.ts';
import { Plugin, TextSelection } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { schema } from './schema.ts';

const { footnote_reference: referenceType, footnote_definition: definitionType } = schema.nodes;

function numberReferences(doc: ProseNode) {
  const numbers = new Map<string, number>();
  const references = new Map<string, number>();
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type !== referenceType) return;
    const { identifier } = node.attrs;
    if (!numbers.has(identifier)) numbers.set(identifier, numbers.size + 1);
    const number = numbers.get(identifier);
    const count = (references.get(identifier) ?? 0) + 1;
    references.set(identifier, count);
    decorations.push(Decoration.node(pos, pos + node.nodeSize, {
      id: 'user-content-fnref-' + encodeURIComponent(identifier) + (count > 1 ? '-' + count : ''),
      style: `--editor-footnote-number: '${number}'`,
      'data-footnote-number': String(number), 'aria-label': `脚注 ${number} を編集`
    }));
  });
  return DecorationSet.create(doc, decorations);
}

export const footnoteNumbering = new Plugin<DecorationSet>({
  state: {
    init: (_, state) => numberReferences(state.doc),
    apply: (tr, previous) => tr.docChanged ? numberReferences(tr.doc) : previous
  },
  props: {
    decorations(state) { return this.getState(state); }
  }
});

function findFootnote(doc: ProseNode, type: NodeType, identifier: string) {
  let found: { node: ProseNode; pos: number } | undefined;
  doc.descendants((node, pos) => {
    if (found) return false;
    if (node.type === type && node.attrs.identifier === identifier) found = { node, pos };
  });
  return found;
}

export function setUpFootnoteDialog(view: EditorView) {
  const dialog = byId('footnote-dialog', 'dialog');
  const input = byId('footnote-body', 'textarea');
  const remove = byId('remove-footnote', 'button');
  const apply = byId('apply-footnote', 'button');
  let position: number;
  let reference: ProseNode | null;

  function open(referencePosition?: number) {
    const { doc, selection } = view.state;
    position = referencePosition ?? selection.to;
    reference = referencePosition === undefined ? null : doc.nodeAt(referencePosition);
    const $position = doc.resolve(position);
    const index = $position.index();
    if (!reference && !$position.parent.canReplaceWith(index, index, referenceType)) return false;

    const definition = reference && findFootnote(doc, definitionType, reference.attrs.identifier);
    input.value = definition?.node.attrs.body ?? '';
    input.disabled = !!reference && !definition;
    input.placeholder = input.disabled ? 'この脚注はMDXから編集できます' : '';
    input.setCustomValidity('');
    remove.hidden = !reference;
    apply.hidden = input.disabled;
    dialog.showModal();
    if (!input.disabled) input.focus();
    return true;
  }

  byId('footnote', 'button').onclick = () => open();
  dialog.onclose = () => view.focus();
  input.oninput = () => input.setCustomValidity('');
  required<HTMLFormElement>(dialog, 'form').onsubmit = event => {
    event.preventDefault();
    const body = input.value.trim();
    if (!body) {
      input.setCustomValidity('脚注の本文を入力してください。');
      input.reportValidity();
      return;
    }

    const { doc, tr } = view.state;
    if (reference) {
      const definition = findFootnote(doc, definitionType, reference.attrs.identifier);
      if (!definition) return;
      tr.setNodeMarkup(definition.pos, undefined, { ...definition.node.attrs, body });
    } else {
      const identifier = 'note-' + crypto.randomUUID();
      const attrs = { identifier, label: identifier };
      tr.insert(position, referenceType.create(attrs));
      tr.insert(tr.doc.content.size, definitionType.create({ ...attrs, body }));
      tr.setSelection(TextSelection.create(tr.doc, position + 1));
    }
    view.dispatch(tr.scrollIntoView());
    dialog.close();
  };

  remove.onclick = () => {
    if (!reference) return;
    const identifier: string = reference.attrs.identifier;
    const tr = view.state.tr.delete(position, position + reference.nodeSize);
    const definition = findFootnote(tr.doc, definitionType, identifier);
    if (definition && identifier.startsWith('note-') && !findFootnote(tr.doc, referenceType, identifier)) {
      tr.delete(definition.pos, definition.pos + definition.node.nodeSize);
    }
    view.dispatch(tr);
    dialog.close();
  };
  return open;
}
