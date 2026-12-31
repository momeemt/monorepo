import { baseKeymap, chainCommands } from 'prosemirror-commands';
import { history, redo, undo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { gapCursor } from 'prosemirror-gapcursor';
import { dropCursor } from 'prosemirror-dropcursor';
import { liftListItem, sinkListItem, splitListItem } from 'prosemirror-schema-list';
import { EditorState, NodeSelection, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { loadTweetWidgets } from '../src/lib/tweet-widgets.ts';
import { bindToolbar, commands, exitFigure, updateTools } from './commands.ts';
import { articleNodeViews } from './components/ArticleNodes.ts';
import { setUpLinkDialog } from './components/LinkDialog.ts';
import { footnoteNumbering, setUpFootnoteDialog } from './footnotes.ts';
import { setUpPhotos } from './photos.ts';
import { schema } from './schema.ts';
import type { EditorDocument, FetchPreview, Upload } from './types.ts';

const { nodes } = schema;

export function createEditor(element: HTMLElement, draft: EditorDocument, rendered: HTMLElement,
  onChange: () => void, upload: Upload, fetchPreview: FetchPreview): EditorView {
  let openLink: () => boolean;
  let openFootnote: (pos?: number) => boolean;
  const view = new EditorView(element, {
    state: EditorState.create({
      doc: schema.nodeFromJSON(draft.doc),
      plugins: [
        history(), dropCursor({ color: '#333', width: 2 }), gapCursor(), footnoteNumbering,
        keymap({
          'Mod-z': undo, 'Shift-Mod-z': redo, 'Mod-y': redo,
          'Mod-b': commands.strong, 'Mod-i': commands.em, 'Mod-k': () => openLink(),
          Enter: chainCommands(exitFigure, splitListItem(nodes.list_item)),
          'Shift-Enter': (state, dispatch) => {
            dispatch?.(state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView());
            return true;
          },
          Tab: sinkListItem(nodes.list_item), 'Shift-Tab': liftListItem(nodes.list_item)
        }),
        keymap(baseKeymap)
      ]
    }),
    attributes: { lang: 'ja', 'aria-label': '本文', role: 'textbox', 'aria-multiline': 'true' },
    scrollMargin: { top: 135, bottom: 56, left: 8, right: 8 },
    scrollThreshold: { top: 118, bottom: 32, left: 0, right: 0 },
    nodeViews: articleNodeViews(draft, rendered, fetchPreview, () => openLink(), pos => openFootnote(pos)),
    handleClick(view, pos, event) {
      if (!(event.target instanceof Element)) return false;
      const img = event.target.closest('figure img');
      if (img) {
        const caption = img.closest('figure')?.querySelector('figcaption');
        if (!caption) return false;
        const start = view.posAtDOM(caption, 0) - 1;
        view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, start)));
        return true;
      }
      if (event.target.closest('a')) {
        event.preventDefault();
        view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(pos))));
        return openLink();
      }
      return false;
    },
    dispatchTransaction(tr) {
      view.updateState(view.state.apply(tr));
      updateTools(view.state);
      if (tr.docChanged) onChange();
    }
  });
  openLink = setUpLinkDialog(view);
  openFootnote = setUpFootnoteDialog(view);
  setUpPhotos(view, upload);
  bindToolbar(view);
  updateTools(view.state);
  loadTweetWidgets(view.dom);
  return view;
}
