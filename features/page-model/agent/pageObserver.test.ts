// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPageObserver, type PageChange, type PageObserver } from './pageObserver';

let changes: PageChange[];
let observer: PageObserver;

/** Lets MutationObserver callbacks run, then advances fake time. */
async function settle(ms = 500) {
  await Promise.resolve();
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await vi.advanceTimersByTimeAsync(ms);
}

beforeEach(() => {
  vi.useFakeTimers();
  document.title = 'Start';
  document.body.innerHTML = `
    <main>
      <p id="text">Hello</p>
      <div role="status" id="status"></div>
      <label for="email">Email</label>
      <input id="email" aria-describedby="email-err">
      <p id="email-err">Enter a valid email address.</p>
    </main>`;
  changes = [];
  observer = createPageObserver({ onChange: (change) => changes.push(change), debounceMs: 100, maxWaitMs: 1000 });
});

afterEach(() => {
  observer.stop();
  vi.useRealTimers();
});

describe('createPageObserver', () => {
  it('batches many mutations into one debounced change', async () => {
    for (let i = 0; i < 20; i += 1) {
      document.getElementById('text')!.textContent = `Hello ${i}`;
    }
    await settle();

    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ revision: 1, reasons: ['content'], announcements: [] });
  });

  it('reports at most once per max wait while the page keeps changing', async () => {
    for (let i = 0; i < 30; i += 1) {
      document.getElementById('text')!.textContent = `Tick ${i}`;
      await settle(50);
    }

    expect(changes.length).toBeGreaterThanOrEqual(1);
    expect(changes.length).toBeLessThanOrEqual(2);
  });

  it('announces a status message that follows a user action, once', async () => {
    observer.noteInteraction();
    document.getElementById('status')!.textContent = 'Saved successfully';
    await settle();
    document.getElementById('text')!.textContent = 'unrelated';
    await settle();

    expect(changes[0]?.reasons).toContain('alert');
    expect(changes[0]?.announcements).toEqual(['Saved successfully']);
    expect(changes[1]?.announcements).toEqual([]);
  });

  it('ignores polite status changes nobody asked for', async () => {
    document.getElementById('status')!.textContent = 'Now playing: track 2';
    await settle();

    expect(changes[0]?.announcements ?? []).toEqual([]);
  });

  it('always announces alerts', async () => {
    const alert = document.createElement('div');
    alert.setAttribute('role', 'alert');
    alert.textContent = 'Your session will expire in 2 minutes';
    document.body.append(alert);
    await settle();

    expect(changes[0]?.announcements).toEqual(['Your session will expire in 2 minutes']);
  });

  it('ignores toggled control labels such as Play/Pause inside a live region', async () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div aria-live="polite" id="player"><button id="toggle">Play</button></div>',
    );
    await settle();
    changes.length = 0;
    observer.noteInteraction();

    document.getElementById('toggle')!.textContent = 'Pause';
    await settle();

    expect(changes.flatMap((c) => c.announcements)).toEqual([]);
  });

  it('ignores carousel slide changes', async () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<section aria-roledescription="carousel"><div aria-live="polite" id="slide">Slide 1</div></section>',
    );
    await settle();
    changes.length = 0;
    observer.noteInteraction();

    document.getElementById('slide')!.textContent = 'Slide 2 of 5: Summer sale';
    await settle();

    expect(changes.flatMap((c) => c.announcements)).toEqual([]);
  });

  it('mutes a region that keeps announcing', async () => {
    const alert = document.createElement('div');
    alert.setAttribute('role', 'alert');
    document.body.append(alert);

    for (let i = 1; i <= 6; i += 1) {
      alert.textContent = `Ticker ${i}`;
      await settle();
    }

    expect(changes.flatMap((c) => c.announcements)).toHaveLength(3);
  });

  it('announces field errors with the field name', async () => {
    document.getElementById('email')!.setAttribute('aria-invalid', 'true');
    await settle();

    expect(changes[0]?.reasons).toContain('form-error');
    expect(changes[0]?.announcements[0]).toBe(
      'Email has an error: Enter a valid email address.',
    );
  });

  it('notices dialogs opening and closing', async () => {
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    document.body.append(dialog);
    await settle();
    expect(changes.at(-1)?.reasons).toContain('dialog-opened');

    dialog.remove();
    await settle();
    expect(changes.at(-1)?.reasons).toContain('dialog-closed');
  });

  it('notices title changes', async () => {
    document.title = 'Results';
    await settle();

    expect(changes.at(-1)?.reasons).toContain('title');
    expect(changes.at(-1)?.title).toBe('Results');
  });

  it('stops reporting after stop()', async () => {
    observer.stop();
    document.getElementById('text')!.textContent = 'Changed';
    await settle();

    expect(changes).toHaveLength(0);
  });
});
