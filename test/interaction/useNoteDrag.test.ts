import { createNoteDragCallbacks, resolveDrop } from '../../src/interaction/useNoteDrag';
import { createDropTargetRegistry } from '../../src/interaction/dropTargetRegistry';

describe('createNoteDragCallbacks (pickup gate)', () => {
  function setup() {
    const registry = createDropTargetRegistry();
    registry.register('n2', { x: 0, y: 0, width: 100, height: 100 });
    const feedback = { pickup: jest.fn(), targetEntered: jest.fn(), dropSuccess: jest.fn(), deleteSuccess: jest.fn() };
    const animation = {
      playPickUp: jest.fn(), playMove: jest.fn(), playDropSuccess: jest.fn(async () => {}),
      playCancel: jest.fn(async () => {}), reset: jest.fn(),
    };
    const onDrop = jest.fn(async () => {});
    const session = { pickedUpId: null as string | null, lastHoveredId: null as string | null };
    const callbacks = createNoteDragCallbacks({
      noteId: 'n1', registry, feedback, animation, session,
      resolveTargetType: id => (id === 'n2' ? 'note' : null),
      onDrop, setDragging: jest.fn(), setHovered: jest.fn(),
    });
    return { registry, feedback, animation, onDrop, session, callbacks };
  }

  it('a pan that never picked the note up (an ordinary scroll) cannot move, drop, or mutate anything', async () => {
    const { feedback, animation, onDrop, callbacks } = setup();

    callbacks.onMove('n1', { x: 50, y: 50 }, { x: 10, y: 10 });
    await callbacks.onDrop('n1', { x: 50, y: 50 }, { x: 10, y: 10 });

    expect(onDrop).not.toHaveBeenCalled();
    expect(feedback.targetEntered).not.toHaveBeenCalled();
    expect(feedback.dropSuccess).not.toHaveBeenCalled();
    expect(animation.playMove).not.toHaveBeenCalled();
    expect(animation.playDropSuccess).not.toHaveBeenCalled();
  });

  it('after a long-press pickup, a drop on a target resolves it, and the gate closes again afterwards', async () => {
    const { onDrop, session, callbacks } = setup();

    callbacks.onPickUp('n1', { x: 0, y: 0, width: 0, height: 0 });
    await callbacks.onDrop('n1', { x: 50, y: 50 }, { x: 10, y: 10 });

    expect(onDrop).toHaveBeenCalledWith('n2', 'note');
    expect(session.pickedUpId).toBeNull();
  });

  it('picking a note up re-measures every tracked drop target first', () => {
    const { registry, callbacks } = setup();
    const remeasure = jest.spyOn(registry, 'remeasureAll');

    callbacks.onPickUp('n1', { x: 0, y: 0, width: 0, height: 0 });

    expect(remeasure).toHaveBeenCalledTimes(1);
  });

  it('a note can never be dropped onto itself', async () => {
    const { registry, onDrop, callbacks } = setup();
    registry.register('n1', { x: 200, y: 0, width: 100, height: 100 });

    callbacks.onPickUp('n1', { x: 0, y: 0, width: 0, height: 0 });
    await callbacks.onDrop('n1', { x: 250, y: 50 }, { x: 0, y: 0 });

    expect(onDrop).not.toHaveBeenCalled();
  });
});

describe('resolveDrop (spec §6 drop-target -> mutation mapping)', () => {
  const calls = () => {
    const createClassFromNotes = jest.fn();
    const addNoteToClass = jest.fn();
    const removeNoteFromClass = jest.fn();
    const deleteNote = jest.fn();
    return { createClassFromNotes, addNoteToClass, removeNoteFromClass, deleteNote };
  };

  it('root: dropping a note on another note creates a class', async () => {
    const fns = calls();
    await resolveDrop({ screen: { view: 'root' }, draggedId: 'n1', targetId: 'n2', targetType: 'note' }, fns);
    expect(fns.createClassFromNotes).toHaveBeenCalledWith({ noteAId: 'n1', noteBId: 'n2' });
  });

  it('root: dropping a note on a class adds it', async () => {
    const fns = calls();
    await resolveDrop({ screen: { view: 'root' }, draggedId: 'n1', targetId: 'c1', targetType: 'class' }, fns);
    expect(fns.addNoteToClass).toHaveBeenCalledWith({ noteId: 'n1', classId: 'c1' });
  });

  it('root: dropping a note on the delete zone deletes it', async () => {
    const fns = calls();
    await resolveDrop({ screen: { view: 'root' }, draggedId: 'n1', targetId: 'delete-zone', targetType: 'delete' }, fns);
    expect(fns.deleteNote).toHaveBeenCalledWith('n1');
  });

  it('root: dropping on nothing (targetId null) does nothing', async () => {
    const fns = calls();
    await resolveDrop({ screen: { view: 'root' }, draggedId: 'n1', targetId: null, targetType: null }, fns);
    expect(fns.createClassFromNotes).not.toHaveBeenCalled();
    expect(fns.addNoteToClass).not.toHaveBeenCalled();
    expect(fns.deleteNote).not.toHaveBeenCalled();
  });

  it('class view: dropping on the delete zone deletes the note', async () => {
    const fns = calls();
    await resolveDrop({ screen: { view: 'class', classId: 'c1' }, draggedId: 'n1', targetId: 'delete-zone', targetType: 'delete' }, fns);
    expect(fns.deleteNote).toHaveBeenCalledWith('n1');
  });

  it('class view: dropping on the "All Notes" zone removes the note from the class', async () => {
    const fns = calls();
    await resolveDrop({ screen: { view: 'class', classId: 'c1' }, draggedId: 'n1', targetId: 'all-notes-zone', targetType: 'all-notes' }, fns);
    expect(fns.removeNoteFromClass).toHaveBeenCalledWith('n1');
  });

  it('class view: dropping on another note in the same class is invalid -- no mutation', async () => {
    const fns = calls();
    await resolveDrop({ screen: { view: 'class', classId: 'c1' }, draggedId: 'n1', targetId: 'n2', targetType: 'note' }, fns);
    expect(fns.createClassFromNotes).not.toHaveBeenCalled();
    expect(fns.addNoteToClass).not.toHaveBeenCalled();
  });

  it('a rejected mutation (e.g. stale assumption) does not throw out of resolveDrop -- caller treats it as a cancelled drop', async () => {
    const fns = calls();
    fns.createClassFromNotes.mockRejectedValue(new Error('One or both notes already belongs to a class'));

    await expect(
      resolveDrop({ screen: { view: 'root' }, draggedId: 'n1', targetId: 'n2', targetType: 'note' }, fns),
    ).resolves.toBeUndefined();
  });
});
