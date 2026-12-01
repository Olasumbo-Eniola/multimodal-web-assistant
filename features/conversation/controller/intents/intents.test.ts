import { describe, expect, it } from 'vitest';
import { classifyIntent } from './intents';
import { isBareReference, parseReference } from './references';

describe('classifyIntent', () => {
  it.each([
    ['stop', 'cancel'],
    ['Cancel', 'cancel'],
    ['repeat that', 'repeat'],
    ['more', 'more'],
    ['clear the conversation', 'clear'],
    ['help', 'help'],
    ['pause', 'speech-control'],
    ['What is on this page?', 'overview'],
    ['where am I', 'identify'],
    ['what page is this', 'identify'],
    ['where can i find kitchen items', 'locate'],
    ['what’s happening on the page', 'overview'],
    ["whats on the page", 'overview'],
    ['what is going on', 'overview'],
    ['describe the website', 'overview'],
    ['what is the main topic', 'topic'],
    ['what is this page about?', 'topic'],
    ['what’s it about', 'topic'],
    ['give me the gist', 'topic'],
    ['is there a search box on the page', 'find'],
    ['summarise the entry requirements section', 'summary'],
    ['read entry requirements', 'summary'],
    ['list the headings', 'list'],
    ['show me the links', 'list'],
    ['how many buttons', 'list'],
    ['what do I need to fill?', 'form'],
    ['go to the contact section', 'navigation'],
    ['click submit', 'navigation'],
    ['focus email', 'navigation'],
    ['describe the image', 'image'],
    ['find tuition fees', 'find'],
    ['where is the apply button', 'locate'],
    ['tell me about the second one', 'describe'],
    ['the second one', 'describe'],
    ['2', 'describe'],
    ['what is the third link', 'describe'],
    ['how long is the course', 'question'],
  ])('“%s” → %s', (text, type) => {
    expect(classifyIntent(text).type).toBe(type);
  });

  it('distinguishes navigation verbs', () => {
    expect(classifyIntent('click the apply link')).toMatchObject({ action: 'click', target: 'the apply link' });
    expect(classifyIntent('focus on email')).toMatchObject({ action: 'focus', target: 'email' });
    expect(classifyIntent('jump to fees')).toMatchObject({ action: 'navigate', target: 'fees' });
  });

  it('gives the kind for list requests', () => {
    expect(classifyIntent('list the fields')).toMatchObject({ kind: 'field' });
    // "Form fields" gets the form overview, which lists fields plus required count.
    expect(classifyIntent('list form fields')).toMatchObject({ type: 'form' });
    expect(classifyIntent('what are the images')).toMatchObject({ kind: 'image' });
  });
});

describe('parseReference', () => {
  it.each([
    ['the second one', { ordinal: 2 }],
    ['number 3', { ordinal: 3 }],
    ['4', { ordinal: 4 }],
    ['the 2nd link', { ordinal: 2, kind: 'link' }],
    ['the last heading', { ordinal: 'last', kind: 'heading' }],
    ['that one', { pronoun: true }],
    ['it', { pronoun: true }],
    ['the apply link', { kind: 'link', name: 'apply' }],
    ['contact us', { name: 'contact us' }],
  ])('“%s”', (text, expected) => {
    expect(parseReference(text)).toMatchObject(expected);
  });

  it('recognises bare references', () => {
    expect(isBareReference('the second one')).toBe(true);
    expect(isBareReference('2')).toBe(true);
    expect(isBareReference('the apply link')).toBe(false);
  });
});
