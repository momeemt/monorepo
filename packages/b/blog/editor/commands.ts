import { lift, setBlockType, toggleMark, wrapIn } from 'prosemirror-commands';
import { redo, undo } from 'prosemirror-history';
import type { MarkType, NodeType } from 'prosemirror-model';
import { liftListItem, wrapInList } from 'prosemirror-schema-list';
import { NodeSelection, TextSelection, type Command, type EditorState, type Selection, type Transaction } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { byId, required } from './dom.ts';
import { schema } from './schema.ts';

const { marks, nodes } = schema;
const toolbarMarks = new Map<string, MarkType>(Object.entries(marks));
const toolbarNodes = new Map<string, NodeType>(Object.entries(nodes));

export function parentOfType(selection: Selection, type: NodeType) {
  const { $from } = selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type === type) return depth;
  }
  return 0;
}

function toggleList(type: NodeType): Command {
  return (state, dispatch) => {
    const { selection } = state;
    const depth = parentOfType(selection, nodes.bullet_list) || parentOfType(selection, nodes.ordered_list);
    if (!depth) return wrapInList(type)(state, dispatch);
    if (selection.$from.node(depth).type === type) return liftListItem(nodes.list_item)(state, dispatch);
    dispatch?.(state.tr.setNodeMarkup(selection.$from.before(depth), type));
    return true;
  };
}

export const commands: Record<string, Command> = {
  undo, redo,
  strong: toggleMark(marks.strong),
  em: toggleMark(marks.em),
  strike: toggleMark(marks.strike),
  code: toggleMark(marks.code),
  bullet_list: toggleList(nodes.bullet_list),
  ordered_list: toggleList(nodes.ordered_list),
  blockquote(state, dispatch) {
    const command = parentOfType(state.selection, nodes.blockquote) ? lift : wrapIn(nodes.blockquote);
    return command(state, dispatch);
  }
};

export function exitFigure(state: EditorState, dispatch?: (tr: Transaction) => void) {
  const { $from } = state.selection;
  if ($from.parent.type !== nodes.figure) return false;
  const pos = $from.after();
  const tr = state.tr.insert(pos, nodes.paragraph.create());
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView());
  return true;
}

export function updateTools(state: EditorState) {
  const { selection, storedMarks } = state;
  const { $from, $to, from, to, empty } = selection;
  const active = storedMarks ?? $from.marks();
  const hasMark = (type: MarkType) => empty ? !!type.isInSet(active) : state.doc.rangeHasMark(from, to, type);
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-command]')) {
    const name = button.dataset.command;
    if (!name) continue;
    if (name === 'undo' || name === 'redo') {
      button.disabled = !commands[name](state);
    } else {
      const mark = toolbarMarks.get(name);
      const node = toolbarNodes.get(name);
      button.setAttribute('aria-pressed', String(mark ? hasMark(mark) : !!node && !!parentOfType(selection, node)));
    }
  }
  byId('link', 'button').setAttribute('aria-pressed', String(hasMark(marks.link)));
  byId('footnote', 'button').disabled = !$to.parent.canReplaceWith($to.index(), $to.index(), nodes.footnote_reference);
  byId('block', 'select').value = String($from.parent.attrs.level ?? 0);
  byId('remove-photo', 'button').hidden = !(selection instanceof NodeSelection && selection.node.type === nodes.figure);
}

export function bindToolbar(view: EditorView) {
  const format = required(document, '.format');
  format.onmousedown = event => {
    if (event.target instanceof Element && event.target.closest('button')) event.preventDefault();
  };
  for (const button of format.querySelectorAll<HTMLButtonElement>('[data-command]')) {
    button.onclick = () => {
      const command = button.dataset.command;
      if (command) commands[command]?.(view.state, view.dispatch);
      view.focus();
    };
  }
  const selector = byId('block', 'select');
  selector.onchange = () => {
    const level = Number(selector.value);
    setBlockType(level ? nodes.heading : nodes.paragraph, level ? { level } : null)(view.state, view.dispatch);
    view.focus();
  };
}
