import { useCallback, useRef, useState } from 'react';
import type { OpSqliteDb } from '../db/connection';
import { createDropTargetRegistry, type DropTargetRegistry, type Rect, type TargetMeasurer } from './dropTargetRegistry';
import { useDraggable, type DraggableCallbacks } from './useDraggable';
import { useDragAnimation } from './useDragAnimation';
import { createClassFromNotesAndReload, addNoteToClassAndReload, removeNoteFromClassAndReload } from '../state/classInteractions';
import type { createNotesStore } from '../state/notesStore';
import type { createClassesStore } from '../state/classesStore';
import { androidDragFeedback, type DragFeedback } from './dragHaptics';

type Screen = { view: 'root' } | { view: 'class'; classId: string };
type TargetType = 'note' | 'class' | 'delete' | 'all-notes' | null;

interface DropResolutionFns {
  createClassFromNotes(input: { noteAId: string; noteBId: string }): Promise<unknown>;
  addNoteToClass(input: { noteId: string; classId: string }): Promise<unknown>;
  removeNoteFromClass(noteId: string): Promise<unknown>;
  deleteNote(noteId: string): Promise<unknown>;
}

// Spec §6's drop-target -> mutation table, as a pure function. Exported
// separately from the hook so it's testable without React or a gesture
// library -- this is the actual decision logic; everything else in this
// file is plumbing that calls it.
export async function resolveDrop(
  drop: { screen: Screen; draggedId: string; targetId: string | null; targetType: TargetType },
  fns: DropResolutionFns,
): Promise<void> {
  if (drop.targetId === null || drop.targetType === null) return; // cancel -- nothing to do

  try {
    if (drop.screen.view === 'root') {
      if (drop.targetType === 'note') { await fns.createClassFromNotes({ noteAId: drop.draggedId, noteBId: drop.targetId }); return; }
      if (drop.targetType === 'class') { await fns.addNoteToClass({ noteId: drop.draggedId, classId: drop.targetId }); return; }
      if (drop.targetType === 'delete') { await fns.deleteNote(drop.draggedId); return; }
      return; // any other targetType at root is invalid -- cancel
    }
    // class view
    if (drop.targetType === 'delete') { await fns.deleteNote(drop.draggedId); return; }
    if (drop.targetType === 'all-notes') { await fns.removeNoteFromClass(drop.draggedId); return; }
    return; // note-on-note-in-same-class, or anything else -- invalid, cancel
  } catch {
    // A rejected mutation (stale assumption, concurrent change -- spec §9
    // #5/#11) degrades to exactly the same outcome as an invalid drop: the
    // object snaps back, nothing changes, no error surfaces to the user.
    return;
  }
}

/** Per-drag state that must survive re-renders: the gesture callbacks are
 * rebuilt every render, so a closure-local flag would reset mid-drag. */
export interface DragSession {
  pickedUpId: string | null;
  lastHoveredId: string | null;
}

type DragAnimationControls = Pick<ReturnType<typeof useDragAnimation>, 'playPickUp' | 'playMove' | 'playDropSuccess' | 'playCancel' | 'reset'>;

/**
 * The gesture callbacks for one note card, with a pickup gate: onMove/onDrop
 * do nothing unless this note was actually picked up by the long-press. RNGH
 * can deliver pan events without a prior pickup (an ordinary scroll), and
 * without this gate such a pan could hit-test and fire a real mutation.
 */
export function createNoteDragCallbacks(deps: {
  noteId: string;
  registry: DropTargetRegistry;
  feedback: DragFeedback;
  animation: DragAnimationControls;
  session: DragSession;
  resolveTargetType(targetId: string): TargetType;
  onDrop(targetId: string, targetType: Exclude<TargetType, null>): Promise<void>;
  setDragging(id: string | null): void;
  setHovered(id: string | null): void;
}): DraggableCallbacks {
  const { noteId, registry, feedback, animation, session } = deps;
  const isPickedUp = () => session.pickedUpId === noteId;
  // The dragged card is itself a registered target (other notes can land on
  // it), so it must never count as a hit for its own drag.
  const hitTest = (point: { x: number; y: number }) => {
    const hit = registry.hitTest(point);
    return hit === noteId ? null : hit;
  };
  const end = () => {
    animation.reset();
    session.pickedUpId = null;
    session.lastHoveredId = null;
    deps.setDragging(null);
    deps.setHovered(null);
  };

  return {
    onPickUp: () => {
      registry.remeasureAll();
      session.pickedUpId = noteId;
      session.lastHoveredId = null;
      deps.setDragging(noteId);
      feedback.pickup();
      animation.playPickUp();
    },
    onMove: (_id, point, translation) => {
      if (!isPickedUp()) return;
      // point (window-absolute) drives hit-testing against the registry's
      // window-absolute rects; translation (gesture-start-relative) drives
      // the card's own transform.
      animation.playMove(translation);
      const hit = hitTest(point);
      if (hit !== null && hit !== session.lastHoveredId) feedback.targetEntered();
      session.lastHoveredId = hit;
      deps.setHovered(hit);
    },
    onDrop: async (_id, point, translation) => {
      if (!isPickedUp()) return;
      const targetId = hitTest(point);
      const targetType = targetId ? deps.resolveTargetType(targetId) : null;
      if (targetId && targetType) {
        if (targetType === 'delete') feedback.deleteSuccess(); else feedback.dropSuccess();
        await animation.playDropSuccess(translation);
        await deps.onDrop(targetId, targetType);
      } else {
        await animation.playCancel();
      }
      end();
    },
    onCancel: async () => {
      if (!isPickedUp()) return;
      await animation.playCancel();
      end();
    },
  };
}

export function useNoteDrag(context: {
  db: OpSqliteDb;
  notesStore: ReturnType<typeof createNotesStore>;
  classesStore: ReturnType<typeof createClassesStore>;
  screen: Screen;
  /** Localized default name for a class created by dropping a note on a note. */
  newClassName: string;
  feedback?: DragFeedback;
}) {
  const feedback = context.feedback ?? androidDragFeedback;
  const registry = useRef(createDropTargetRegistry()).current;
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [hoveredTargetId, setHoveredTargetId] = useState<string | null>(null);
  const session = useRef<DragSession>({ pickedUpId: null, lastHoveredId: null }).current;
  const animation = useDragAnimation();

  const fns: DropResolutionFns = {
    createClassFromNotes: (input) =>
      createClassFromNotesAndReload(context.db, context.notesStore, context.classesStore, { ...input, name: context.newClassName }),
    addNoteToClass: (input) => addNoteToClassAndReload(context.db, context.notesStore, context.classesStore, input),
    removeNoteFromClass: (noteId) => removeNoteFromClassAndReload(context.db, context.notesStore, context.classesStore, noteId),
    deleteNote: (noteId) => context.notesStore.getState().deleteNote(noteId),
  };

  // Stable identity across renders matters here, not just as a
  // micro-optimization: useNoteDrag returns a fresh object every render
  // (it has no reason not to -- draggingId/hoveredTargetId are real state),
  // so a caller's cleanup effect that depends on the WHOLE returned object
  // (or on a fresh-every-render function pulled off it) re-fires its
  // cleanup on every unrelated re-render, not just on real unmount/id
  // changes. That silently unregistered every drop target the moment any
  // drag-related state changed (e.g. onPickUp's setDraggingId), and
  // registerTarget never re-ran to fix it (onLayout only fires on a real
  // layout change) -- found via on-device testing: hitTest kept returning
  // null for a point that was mathematically inside a target's rect logged
  // moments earlier. registry itself never changes (useRef), so these have
  // no real dependencies -- useCallback(_, []) gives them permanent
  // identity, which is what callers must depend on instead of the whole
  // hook return value.
  const registerTarget = useCallback((id: string, rect: Rect) => { registry.register(id, rect); }, [registry]);
  const unregisterTarget = useCallback((id: string) => { registry.unregister(id); }, [registry]);
  const trackTarget = useCallback((id: string, measure: TargetMeasurer) => { registry.track(id, measure); }, [registry]);

  function targetTypeFor(id: string): TargetType {
    if (id === 'delete-zone') return 'delete';
    if (id === 'all-notes-zone') return 'all-notes';
    // Root-level note vs. class ids are disambiguated by the caller when
    // registering (NotesScreen knows which id belongs to which card type),
    // so a plain id lookup here would need that map too -- Task 10 passes
    // the resolved type in explicitly via a small id->type map alongside
    // the registry rather than re-deriving it here.
    return null;
  }

  function useDragForNote(noteId: string, measureOrigin: () => Rect, idToType: (id: string) => TargetType) {
    return useDraggable(noteId, measureOrigin, createNoteDragCallbacks({
      noteId, registry, feedback, animation, session,
      resolveTargetType: (id) => idToType(id) ?? targetTypeFor(id),
      onDrop: (targetId, targetType) =>
        resolveDrop({ screen: context.screen, draggedId: noteId, targetId, targetType }, fns),
      setDragging: setDraggingId,
      setHovered: setHoveredTargetId,
    }));
  }

  return { draggingId, hoveredTargetId, animation, registerTarget, trackTarget, unregisterTarget, useDragForNote };
}
