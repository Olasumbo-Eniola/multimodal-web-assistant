// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { snapshotFromHtml } from '@/features/page-model/testing/snapshotFixture';
import { pageGist, siteName } from './pageGist';

const snapshotOf = (html: string, title: string, url: string) => snapshotFromHtml(html, { title, url });

describe('pageGist', () => {
  it('names a shop home page without extra detail', () => {
    const snapshot = snapshotOf(
      `<h2>Skip to</h2>
       <nav><a href="/cart">Cart</a><a href="/deals">Today's Deals</a></nav>
       <main>
         <h2>It's Cyber Monday!</h2>
         <h2>Doorbuster deals from 40% off</h2>
         <h2>Save up to 55% on trending faves</h2>
         <a href="/p/1">Shop now</a>
       </main>`,
      'Amazon.com. Spend less. Smile more.',
      'https://www.amazon.com/',
    );

    expect(siteName(snapshot)).toBe('Amazon');
    expect(pageGist(snapshot)).toBe('This is Amazon’s home page.');
  });

  it('recognises a sign-in page', () => {
    const snapshot = snapshotOf(
      `<main><h1>Sign in</h1><label for="e">Email</label><input id="e" type="email">
       <label for="p">Password</label><input id="p" type="password"><button>Sign in</button></main>`,
      'Sign in – GitHub',
      'https://github.com/login',
    );

    expect(pageGist(snapshot)).toBe('This is GitHub’s sign-in page.');
  });

  it('recognises search results', () => {
    const snapshot = snapshotOf('<main><h1>Results</h1></main>', 'shoes - Search', 'https://shop.example/s?k=shoes');

    expect(pageGist(snapshot)).toBe('This is Shop’s search results page.');
  });
});
