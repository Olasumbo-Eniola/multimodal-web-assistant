/**
 * Gives page elements ids that stay the same across snapshots for as long as
 * the element exists, and resolves an id back to the live element.
 *
 * Ids are the primary locator; the recorded role and name are a fingerprint
 * used to detect that an element was re-rendered into something else, so an
 * action never runs against a stale or different element.
 */

export type ElementCheck =
  | { status: 'present'; element: Element }
  | { status: 'changed'; element: Element; role: string; name: string }
  | { status: 'removed' };

interface Entry {
  ref: WeakRef<Element>;
  role: string;
  name: string;
}

export class ElementRegistry {
  private readonly ids = new WeakMap<Element, string>();
  private readonly entries = new Map<string, Entry>();
  private nextId = 1;

  /** Returns the element's id, assigning one the first time it is seen. */
  register(element: Element, role: string, name: string): string {
    let id = this.ids.get(element);

    if (!id) {
      id = `e${this.nextId++}`;
      this.ids.set(element, id);
    }

    this.entries.set(id, { ref: new WeakRef(element), role, name });
    return id;
  }

  idOf(element: Element): string | undefined {
    return this.ids.get(element);
  }

  /** The live element for an id, or null if it was removed from the page. */
  resolve(id: string): Element | null {
    const element = this.entries.get(id)?.ref.deref();

    return element?.isConnected ? element : null;
  }

  /**
   * Re-checks an element against what the user was told about it.
   * `describe` recomputes the current role and name.
   */
  check(
    id: string,
    describe: (element: Element) => { role: string; name: string },
  ): ElementCheck {
    const entry = this.entries.get(id);
    const element = this.resolve(id);

    if (!entry || !element) return { status: 'removed' };

    const current = describe(element);

    if (current.role !== entry.role || current.name !== entry.name) {
      return { status: 'changed', element, ...current };
    }

    return { status: 'present', element };
  }

  /** Drops entries for elements that no longer exist. */
  prune(): void {
    for (const [id, entry] of this.entries) {
      const element = entry.ref.deref();
      if (!element || !element.isConnected) this.entries.delete(id);
    }
  }

  get size(): number {
    return this.entries.size;
  }
}
