export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Re-measures a target on demand (e.g. via measureInWindow) and reports its
 * current window-absolute rect through `done`. */
export type TargetMeasurer = (done: (rect: Rect) => void) => void;

export interface DropTargetRegistry {
  register(id: string, rect: Rect): void;
  /** Registers a target by how to measure it, measuring it right away. Unlike
   * a plain rect, a tracked target can be refreshed with remeasureAll(). */
  track(id: string, measure: TargetMeasurer): void;
  /** Re-measures every tracked target. Needed because onLayout doesn't fire
   * on scroll, so rects taken at layout time go stale once the list scrolls
   * and a drop would silently resolve against the wrong card. */
  remeasureAll(): void;
  unregister(id: string): void;
  hitTest(point: { x: number; y: number }): string | null;
}

function contains(rect: Rect, point: { x: number; y: number }): boolean {
  return point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height;
}

export function createDropTargetRegistry(): DropTargetRegistry {
  const order: string[] = [];
  const rects = new Map<string, Rect>();
  const measurers = new Map<string, TargetMeasurer>();

  const measureInto = (id: string, measure: TargetMeasurer) => {
    measure(rect => {
      // A measurement can land after the target was unregistered or re-tracked.
      if (measurers.get(id) === measure) registry.register(id, rect);
    });
  };

  const registry: DropTargetRegistry = {
    register(id, rect) {
      if (!rects.has(id)) order.push(id);
      rects.set(id, rect);
    },
    track(id, measure) {
      measurers.set(id, measure);
      measureInto(id, measure);
    },
    remeasureAll() {
      for (const [id, measure] of measurers) measureInto(id, measure);
    },
    unregister(id) {
      measurers.delete(id);
      rects.delete(id);
      const index = order.indexOf(id);
      if (index !== -1) order.splice(index, 1);
    },
    hitTest(point) {
      for (let i = order.length - 1; i >= 0; i--) {
        const rect = rects.get(order[i]);
        if (rect && contains(rect, point)) return order[i];
      }
      return null;
    },
  };
  return registry;
}
