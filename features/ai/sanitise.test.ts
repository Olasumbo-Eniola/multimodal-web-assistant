// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { snapshotFromHtml } from '@/features/page-model/testing/snapshotFixture';
import { buildConverseRequest, redact } from './sanitise';

const snapshotOf = (html: string) => snapshotFromHtml(html, { title: 'Shop', url: 'https://shop.example/' });

describe('redact', () => {
  it('removes emails, phone numbers and card-like numbers', () => {
    expect(redact('Email ada@uni.example now')).toBe('Email [redacted] now');
    expect(redact('Call +44 20 7946 0958 today')).toBe('Call [redacted] today');
    expect(redact('Call 08031234567')).toBe('Call [redacted]');
    expect(redact('Card 4111 1111 1111 1111 ok')).toBe('Card [redacted] ok');
  });

  it('keeps prices, years and short numbers', () => {
    expect(redact('NGN 41,151.74 was NGN 68,677.98')).toBe('NGN 41,151.74 was NGN 68,677.98');
    expect(redact('From 2024 to 2025, 9,250 pounds')).toBe('From 2024 to 2025, 9,250 pounds');
  });
});

describe('buildConverseRequest', () => {
  const PAGE = `
    <nav aria-label="Main"><a href="/">Home</a></nav>
    <main>
      <h1>Store</h1><p>Welcome to the store.</p>
      <h2>Clothing</h2><p>Flannel shirts and jackets.</p>
      <h2>Contact</h2><p>Write to help@shop.example.</p>
      <img src="a.jpg" alt="Flannel Shirt">
      <img src="b.jpg" alt="">
      <form aria-label="Login">
        <label for="u">Username</label><input id="u" value="ada">
        <label for="p">Password</label><input id="p" type="password" value="secret123">
      </form>
    </main>`;

  it('never includes field values or sensitive fields, and redacts page text', () => {
    const body = buildConverseRequest(snapshotOf(PAGE), 'where are shirts', []);
    const json = JSON.stringify(body);

    expect(json).not.toContain('secret123');
    expect(json).not.toContain('"ada"');
    expect(json).not.toContain('help@shop.example');
    expect(body.outline.some((item) => item.name === 'Password')).toBe(false);
    expect(body.outline.some((item) => item.name === 'Username')).toBe(true);
  });

  it('includes named images but not decorative ones, and uses snapshot ids', () => {
    const snapshot = snapshotOf(PAGE);
    const body = buildConverseRequest(snapshot, 'where are shirts', []);
    const ids = new Set(snapshot.elements.map((e) => e.id));

    expect(body.outline.filter((item) => item.kind === 'image').map((item) => item.name)).toEqual(['Flannel Shirt']);
    expect(body.outline.every((item) => ids.has(item.id))).toBe(true);
  });

  it('sends content sections in page order, with relevant ones included', () => {
    const body = buildConverseRequest(snapshotOf(PAGE), 'where are shirts', []);

    expect([...new Set(body.sections.map((s) => s.heading))]).toEqual(['Store', 'Clothing', 'Contact']);
    expect(new Set(body.sections.map((s) => s.id)).size).toBe(body.sections.length);
    expect(body.sections.every((s) => /^[es]\d+$/.test(s.id))).toBe(true);
  });

  it('keeps only the last 6 turns, redacted', () => {
    const turns = Array.from({ length: 8 }, (_, i) => ({ role: 'user' as const, text: `turn ${i} me@x.example` }));
    const body = buildConverseRequest(snapshotOf(PAGE), 'hi', turns);

    expect(body.conversation).toHaveLength(6);
    expect(body.conversation[0]!.text).toBe('turn 2 [redacted]');
  });
});
