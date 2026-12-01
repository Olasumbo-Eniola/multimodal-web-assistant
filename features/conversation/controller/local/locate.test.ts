// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { snapshotFromHtml } from '@/features/page-model/testing/snapshotFixture';
import type { ControllerContext } from '../session';
import { runConversation } from '../testing/conversation';
import { queryTerms, scoreText, stem } from '@/shared/text/words';

const SHOP = `
  <nav><a href="/cart">Cart</a><a href="/deals">Today's Deals</a></nav>
  <main>
    <h2>Spend less on home &amp; kitchen</h2>
    <a href="/p/1"><img src="a.jpg" alt="Enamel Dutch Oven"></a>
    <h2>Score the top PCs &amp; Accessories</h2>
    <a href="/p/2"><img src="b.jpg" alt="Dell OptiPlex Desktop Computer"></a>
    <h2>Up to 55% off clothing &amp; more</h2>
    <a href="/p/3"><img src="c.jpg" alt="Women's Classic Mini Boot"></a>
    <a href="/p/4"><img src="d.jpg" alt="Men's Buck Camp Flannel Shirt"></a>
    <a href="/clothing">See more</a>
  </main>`;

async function converse(...inputs: string[]) {
  const snapshot = snapshotFromHtml(SHOP, { title: 'Amazon.com. Spend less. Smile more.', url: 'https://www.amazon.com/' });
  const ctx: ControllerContext = { getSnapshot: async () => ({ ok: true, data: snapshot }), hasPendingAction: false };
  return (await runConversation(ctx, ...inputs)).turns;
}

describe('matching', () => {
  it('reduces plurals', () => {
    expect(['shirts', 'boxes', 'accessories', 'pcs', 'dress'].map(stem)).toEqual(['shirt', 'box', 'accessory', 'pc', 'dress']);
  });

  it('matches plurals without any topic-specific word lists', () => {
    const terms = queryTerms(['shirts']);
    expect(scoreText('Flannel Shirt', terms)).toBeGreaterThan(0);
    expect(scoreText('clothing & more', terms)).toBe(0);
  });
});

describe('where can I find (local fallback)', () => {
  it('finds shirts through a product in the clothing section', async () => {
    const [turn] = await converse('where can i find shirts');

    expect(turn!.message).toBe(
      'You can find shirts in the “Up to 55% off clothing & more” section. Do you want me to scroll there, move focus to it, or open its page?',
    );
  });

  it('finds kitchen items by section name', async () => {
    const [turn] = await converse('where can i find kitchen items');

    expect(turn!.message).toContain('“Spend less on home & kitchen” section');
  });

});
