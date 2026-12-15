// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import type { PageInfo } from '@/shared/messaging/protocol';
import type { PageSnapshot, SnapshotElement } from '../types';
import { ElementRegistry } from './elementRegistry';
import { extractSnapshot, screenBox } from './extractSnapshot';

const page: PageInfo = {
  title: 'Fixture',
  url: 'https://example.com/course?id=7',
  origin: 'https://example.com',
  lang: 'en',
  readyState: 'complete',
};

const FIXTURE = `
  <header>
    <nav aria-label="Main">
      <a href="/">Home</a>
      <a href="/courses?session=abc123">Courses</a>
      <a href="#apply">Apply</a>
    </nav>
  </header>
  <main>
    <h1>Computer Science BSc</h1>
    <p>A three year programme in computing.</p>
    <span class="sr-only">Screen reader only note.</span>
    <h2 id="req">Entry requirements</h2>
    <p>Five credits including <a href="/maths">Mathematics</a>.</p>
    <div hidden><a href="/secret">Hidden link</a></div>
    <div aria-hidden="true"><button>Invisible</button></div>
    <figure>
      <img src="campus.jpg">
      <figcaption>The main campus at dusk</figcaption>
    </figure>
    <img src="divider.png" alt="">
    <img src="logo.png" alt="University logo">
    <h2 id="apply">Apply now</h2>
    <form aria-label="Application">
      <label for="name">Full name</label>
      <input id="name" name="name" required value="Ada Lovelace">
      <label>Email <input type="email" name="email" aria-describedby="email-hint"></label>
      <p id="email-hint">We will never share it.</p>
      <label for="pw">Password</label>
      <input id="pw" type="password" value="hunter2">
      <input name="otp" placeholder="One-time code" value="123456">
      <fieldset>
        <legend>Study mode</legend>
        <label><input type="radio" name="mode" checked> Full time</label>
        <label><input type="radio" name="mode"> Part time</label>
      </fieldset>
      <label for="country">Country</label>
      <select id="country"><option value="">Choose</option><option value="ng" selected>Nigeria</option></select>
      <input type="text" name="mystery">
      <input type="hidden" name="csrf" value="tok">
      <button type="submit">Submit</button>
      <button type="button">More</button>
      <button type="button">More</button>
    </form>
    <div tabindex="0">Fake button</div>
  </main>
  <footer><p>Copyright 2026</p></footer>
`;

let snapshot: PageSnapshot;

const byKind = (kind: SnapshotElement['kind']) =>
  snapshot.elements.filter((element) => element.kind === kind);
const byName = (name: string) =>
  snapshot.elements.find((element) => element.name === name);

beforeEach(() => {
  document.body.innerHTML = FIXTURE;
  snapshot = extractSnapshot(document, new ElementRegistry(), page, 1);
});

describe('extractSnapshot', () => {
  it('extracts the heading hierarchy in order', () => {
    expect(byKind('heading').map((h) => [h.level, h.name])).toEqual([
      [1, 'Computer Science BSc'],
      [2, 'Entry requirements'],
      [2, 'Apply now'],
    ]);
  });

  it('extracts landmarks with names and roles', () => {
    expect(byKind('landmark').map((l) => [l.role, l.name])).toEqual([
      ['banner', ''],
      ['navigation', 'Main'],
      ['main', ''],
      ['form', 'Application'],
      ['contentinfo', ''],
    ]);
  });

  it('extracts visible links and drops query strings', () => {
    const links = byKind('link');

    expect(links.map((l) => l.name)).toEqual(['Home', 'Courses', 'Apply', 'Mathematics']);
    expect(byName('Courses')?.href).toBe('https://example.com/courses');
    expect(byName('Apply')?.samePage).toBe(true);
    expect(JSON.stringify(snapshot)).not.toContain('abc123');
  });

  it('excludes hidden and aria-hidden content but keeps sr-only text', () => {
    expect(byName('Hidden link')).toBeUndefined();
    expect(byName('Invisible')).toBeUndefined();
    expect(snapshot.sections.map((s) => s.text).join(' ')).toContain(
      'Screen reader only note.',
    );
  });

  it('records which section and landmark an element belongs to', () => {
    const maths = byName('Mathematics');
    const requirements = byName('Entry requirements');

    expect(maths?.sectionId).toBe(requirements?.id);
    expect(maths?.landmarkId).toBe(byKind('landmark').find((l) => l.role === 'main')?.id);
  });

  it('groups body text under headings', () => {
    const requirements = byName('Entry requirements');
    const section = snapshot.sections.find((s) => s.headingId === requirements?.id);

    expect(section?.text).toContain('Five credits including Mathematics.');
  });

  it('describes form fields without ever including their values', () => {
    const name = byName('Full name');
    const email = byName('Email');

    expect(name?.field).toMatchObject({ inputType: 'text', required: true, hasValue: true });
    expect(email?.field).toMatchObject({
      inputType: 'email',
      required: false,
      hasValue: false,
      description: 'We will never share it.',
    });
    expect(name?.field?.formId).toBe(byName('Application')?.id);

    const json = JSON.stringify(snapshot);
    expect(json).not.toContain('Ada Lovelace');
    expect(json).not.toContain('hunter2');
    expect(json).not.toContain('123456');
    expect(json).not.toContain('csrf');
  });

  it('flags sensitive fields', () => {
    expect(byName('Password')?.field?.sensitive).toBe(true);
    expect(byName('One-time code')?.field?.sensitive).toBe(true);
    expect(byName('Full name')?.field?.sensitive).toBe(false);
  });

  it('reports radio groups, checked state and select options', () => {
    const fullTime = byName('Full time');

    expect(fullTime?.field).toMatchObject({ checked: true, group: 'Study mode' });
    expect(byName('Country')?.field).toMatchObject({
      options: ['Choose', 'Nigeria'],
      selectedOption: 'Nigeria',
      hasValue: true,
    });
  });

  it('flags missing, weak and duplicate names instead of guessing', () => {
    const mystery = byKind('field').find((f) => f.name === '');
    expect(mystery?.issues).toContain('missing-name');

    expect(byName('One-time code')?.issues).toContain('weak-name');

    const more = snapshot.elements.filter((e) => e.name === 'More');
    expect(more).toHaveLength(2);
    expect(more.every((e) => e.issues.includes('duplicate-name'))).toBe(true);

    const fake = byName('Fake button');
    expect(fake).toMatchObject({ kind: 'button', role: 'unknown' });
    expect(fake?.issues).toContain('missing-role');
  });

  it('describes images: alt, decorative, caption', () => {
    const images = byKind('image');

    expect(images).toHaveLength(3);
    expect(images[0]).toMatchObject({
      name: '',
      issues: ['missing-name'],
      image: { alt: null, decorative: false, caption: 'The main campus at dusk' },
    });
    expect(images[1]?.image?.decorative).toBe(true);
    expect(images[1]?.issues).toEqual([]);
    expect(images[2]).toMatchObject({ name: 'University logo', nameSource: 'alt' });
  });

  it('keeps element ids stable across snapshots', () => {
    const registry = new ElementRegistry();
    const first = extractSnapshot(document, registry, page, 1);

    document.querySelector('main')?.insertAdjacentHTML('afterbegin', '<h2>New banner</h2>');
    const second = extractSnapshot(document, registry, page, 2);

    const idOf = (s: PageSnapshot, name: string) =>
      s.elements.find((element) => element.name === name)?.id;

    expect(idOf(second, 'Entry requirements')).toBe(idOf(first, 'Entry requirements'));
    expect(idOf(second, 'New banner')).toBeDefined();
  });

  it('stays serialisable', () => {
    expect(JSON.parse(JSON.stringify(snapshot))).toEqual(snapshot);
  });
});

describe('ElementRegistry.check', () => {
  it('detects present, changed and removed elements', () => {
    document.body.innerHTML = '<button id="b">Save</button>';
    const registry = new ElementRegistry();
    const button = document.getElementById('b') as HTMLButtonElement;
    const id = registry.register(button, 'button', 'Save');
    const describe = (el: Element) => ({ role: 'button', name: el.textContent ?? '' });

    expect(registry.check(id, describe).status).toBe('present');

    button.textContent = 'Delete';
    expect(registry.check(id, describe).status).toBe('changed');

    button.remove();
    expect(registry.check(id, describe).status).toBe('removed');
  });
});

describe('screenBox', () => {
  const rect = (left: number, top: number, width: number, height: number) =>
    ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

  it('scales an on-screen element to 0–1000 of the viewport, clipped to its edges', () => {
    const element = document.createElement('button');
    const width = window.innerWidth;
    const height = window.innerHeight;

    element.getBoundingClientRect = () => rect(0, 0, width / 2, height / 4);
    expect(screenBox(element, document)).toEqual([0, 0, 500, 250]);

    element.getBoundingClientRect = () => rect(-50, height - 10, 100, 100);
    expect(screenBox(element, document)?.[3]).toBe(1000);
  });

  it('gives no box for off-screen or empty elements', () => {
    const element = document.createElement('button');

    element.getBoundingClientRect = () => rect(0, window.innerHeight + 5, 100, 20);
    expect(screenBox(element, document)).toBeUndefined();

    element.getBoundingClientRect = () => rect(10, 10, 0, 0);
    expect(screenBox(element, document)).toBeUndefined();
  });
});
