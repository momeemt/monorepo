import { ArrowUpDown, ChevronDown, ChevronUp, GripVertical, createElement } from 'lucide';
import { closeHistory } from 'prosemirror-history';
import type { Transaction } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { byId } from '../dom.ts';
import { moveSection, sectionTree, type Section } from '../sections.ts';

type MoveSection = (siblings: Section[], index: number, destination: number) => void;
type Direction = 'up' | 'down';

function sectionRow(siblings: Section[], index: number, move: MoveSection) {
  const section = siblings[index];
  const row = document.createElement('div');
  row.className = 'sectionRow';
  const label = document.createElement('span');
  label.textContent = section.label;
  label.prepend(createElement(GripVertical));
  row.append(label);

  const canMove = (offset: number) => siblings[index + offset]?.level === section.level;
  label.draggable = canMove(-1) || canMove(1);
  if (label.draggable) {
    for (const [offset, icon, name] of [[-1, ChevronUp, '上へ'], [1, ChevronDown, '下へ']] as const) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.direction = offset < 0 ? 'up' : 'down';
      button.setAttribute('aria-label', section.label + 'を' + name + '移動');
      button.disabled = !canMove(offset);
      button.append(createElement(icon));
      button.onclick = () => move(siblings, index, index + offset);
      row.append(button);
    }
  }
  return { row, label };
}

export function setUpSectionOrder(view: EditorView, currentHeading: () => Element | undefined) {
  const open = byId('reorder', 'button');
  const dialog = byId('reorder-dialog', 'dialog');
  const list = byId('sections', 'ol');
  const apply = byId('apply-order', 'button');
  let tr: Transaction | undefined;
  let drag: { siblings: Section[]; index: number } | null;
  let marker: HTMLLIElement | null;

  function clearMarker() {
    marker?.removeAttribute('data-drop');
    marker = null;
  }

  function move(siblings: Section[], index: number, destination: number) {
    if (!tr || !moveSection(tr, siblings, index, destination)) return;
    render(tr.selection.from - 1, destination < index ? 'up' : 'down');
  }

  function enableDrag(item: HTMLLIElement, label: HTMLSpanElement, siblings: Section[], index: number) {
    label.ondragstart = event => {
      if (!event.dataTransfer) return;
      drag = { siblings, index };
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', label.textContent ?? '');
      item.classList.add('dragging');
    };
    label.ondragend = () => {
      drag = null;
      clearMarker();
      item.classList.remove('dragging');
    };
    // Events on a subheading bubble to the containing section when moving a chapter.
    item.ondragover = event => {
      if (drag?.siblings !== siblings || siblings[drag.index].level !== siblings[index].level) return;
      event.preventDefault();
      clearMarker();
      if (index === drag.index) return;
      marker = item;
      item.dataset.drop = index < drag.index ? 'before' : 'after';
    };
    item.ondrop = event => {
      if (!drag || marker !== item) return;
      event.preventDefault();
      const source = drag.index;
      drag = null;
      clearMarker();
      move(siblings, source, index);
    };
  }

  function render(selected?: number, direction?: Direction) {
    if (!tr) return;
    let active: HTMLDivElement | undefined;
    function build(siblings: Section[], parent: HTMLOListElement) {
      siblings.forEach((section, index) => {
        const item = document.createElement('li');
        const { row, label } = sectionRow(siblings, index, move);
        if (label.draggable) enableDrag(item, label, siblings, index);
        if (section.from === selected) {
          active = row;
          row.setAttribute('aria-current', 'true');
        }
        item.append(row);
        if (section.children.length) {
          const children = document.createElement('ol');
          build(section.children, children);
          item.append(children);
        }
        parent.append(item);
      });
    }
    list.replaceChildren();
    build(sectionTree(tr.doc), list);
    apply.disabled = tr.doc.eq(tr.before);
    if (!active) return;
    if (direction) {
      const next = active.querySelector<HTMLButtonElement>('[data-direction="' + direction + '"]:enabled');
      (next ?? active.querySelector<HTMLButtonElement>('button:enabled'))?.focus({ preventScroll: true });
    }
    active.scrollIntoView({ block: direction ? 'nearest' : 'center' });
  }

  open.prepend(createElement(ArrowUpDown));
  open.onclick = () => {
    const heading = currentHeading();
    const selected = heading && view.posAtDOM(heading, 0) - 1;
    // Stage every move in one transaction. Closing the dialog discards it.
    tr = closeHistory(view.state.tr);
    dialog.showModal();
    render(selected);
  };
  list.ondragleave = event => {
    if (!(event.relatedTarget instanceof Node) || !marker?.contains(event.relatedTarget)) clearMarker();
  };
  dialog.onclose = () => {
    tr = undefined;
    drag = null;
    clearMarker();
    list.replaceChildren();
  };
  apply.onclick = () => {
    if (!tr) return;
    const applied = tr.scrollIntoView();
    dialog.close();
    view.dispatch(applied);
    view.dispatch(closeHistory(view.state.tr));
    view.focus();
  };
}
