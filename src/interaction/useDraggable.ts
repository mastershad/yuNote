import { Gesture } from 'react-native-gesture-handler';
import type { Rect } from './dropTargetRegistry';

export interface DraggableCallbacks {
  onPickUp(id: string, origin: Rect): void;
  // `point` is window-absolute (for hit-testing against dropTargetRegistry's
  // window-absolute rects); `translation` is RNGH's own gesture-start-
  // relative delta (event.translationX/Y) -- the value a transform-based
  // drag needs, since translateX/Y offsets a view from its OWN layout
  // position, not from the window origin. Passing the absolute point where
  // a translation was needed made the dragged card jump toward the
  // window's top-left by roughly the card's own on-screen offset -- found
  // via on-device testing (the card visibly flew away from the finger).
  onMove(id: string, point: { x: number; y: number }, translation: { x: number; y: number }): void;
  onDrop(id: string, point: { x: number; y: number }, translation: { x: number; y: number }): void;
  onCancel(id: string): void;
}

const LONG_PRESS_MIN_DURATION_MS = 400;

export function useDraggable(id: string, measureOrigin: () => Rect, callbacks: DraggableCallbacks) {
  const longPress = Gesture.LongPress()
    .minDuration(LONG_PRESS_MIN_DURATION_MS)
    .onStart(() => {
      callbacks.onPickUp(id, measureOrigin());
    });

  // activateAfterLongPress keeps the pan from activating on an ordinary
  // scroll: until the long-press has elapsed the pan can't claim the touch,
  // so the parent list keeps scrolling. useNoteDrag's pickup gate is the
  // second line of defence if a pan event arrives without a pickup anyway.
  const pan = Gesture.Pan()
    .activateAfterLongPress(LONG_PRESS_MIN_DURATION_MS)
    .onUpdate((event) => {
      callbacks.onMove(
        id,
        { x: event.absoluteX, y: event.absoluteY },
        { x: event.translationX, y: event.translationY },
      );
    })
    .onEnd((event, success) => {
      if (success) {
        callbacks.onDrop(
          id,
          { x: event.absoluteX, y: event.absoluteY },
          { x: event.translationX, y: event.translationY },
        );
      }
    })
    .onFinalize((_event, success) => {
      if (!success) callbacks.onCancel(id);
    });

  // Simultaneous lets the long-press (pickup) and the pan (move/drop) share
  // one touch stream; the pan itself can't activate before the long-press
  // duration (see activateAfterLongPress above).
  return Gesture.Simultaneous(longPress, pan);
}
