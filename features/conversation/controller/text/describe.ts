import type { PageSnapshot, SnapshotElement } from '@/features/page-model/types';
import { sectionText } from '@/features/page-model/queries';
import { firstSentences } from '@/shared/text/text';

/**
 * Turns snapshot entries into short, factual text. Only states what the page
 * markup says; gaps (no name, unclear role) are reported as gaps.
 */

const ROLE_LABELS: Record<string, string> = {
  banner: 'Banner',
  navigation: 'Navigation',
  main: 'Main content',
  complementary: 'Complementary',
  contentinfo: 'Footer',
  search: 'Search',
  form: 'Form',
  region: 'Region',
  dialog: 'Dialog',
  alertdialog: 'Alert dialog',
  textbox: 'text field',
  searchbox: 'search field',
  combobox: 'drop-down',
  listbox: 'list box',
  checkbox: 'checkbox',
  radio: 'radio button',
  slider: 'slider',
  spinbutton: 'number field',
  switch: 'switch',
  menuitem: 'menu item',
  tab: 'tab',
};

function fieldTypeLabel(element: SnapshotElement): string {
  const type = element.field?.inputType ?? '';

  if (type === 'email') return 'email field';
  if (type === 'tel') return 'phone number field';
  if (type === 'password') return 'password field';
  if (type === 'url') return 'web address field';
  if (type === 'date') return 'date field';
  if (type === 'textarea') return 'multi-line text field';

  return ROLE_LABELS[element.role] ?? `${element.role} field`;
}

function displayName(element: SnapshotElement): string {
  if (element.name) return element.name;
  if (element.kind === 'image') return element.image?.decorative ? 'decorative image' : 'unlabelled image';
  if (element.kind === 'landmark') return '';
  return `unlabelled ${element.kind}`;
}

/** One line, used in numbered lists and confirmations. */
export function shortDescription(element: SnapshotElement): string {
  const name = displayName(element);

  switch (element.kind) {
    case 'heading':
      return `${name} (heading level ${element.level ?? '?'})`;
    case 'link':
      return element.samePage ? `${name} (link to a section on this page)` : `${name} (link)`;
    case 'button':
      return element.role === 'unknown' ? `${name} (clickable item, unknown type)` : `${name} (button)`;
    case 'field': {
      const parts = [fieldTypeLabel(element)];
      if (element.field?.required) parts.push('required');
      if (element.field?.invalid) parts.push('has an error');
      return `${name} (${parts.join(', ')})`;
    }
    case 'image':
      return element.image?.alt === null && !element.name
        ? 'Image with no description'
        : `${name} (image)`;
    case 'landmark': {
      const label = ROLE_LABELS[element.role] ?? element.role;
      return element.name ? `${label}: ${element.name}` : `${label} region`;
    }
  }
}

function issueText(element: SnapshotElement): string[] {
  const notes: string[] = [];

  if (element.issues.includes('missing-name')) {
    notes.push('It has no accessible name, so I can’t tell what it is for from the page markup.');
  }
  if (element.issues.includes('weak-name')) {
    notes.push(
      `Its name comes only from its ${element.nameSource === 'placeholder' ? 'placeholder text' : 'tooltip'}, which may not be reliable.`,
    );
  }
  if (element.issues.includes('duplicate-name')) {
    notes.push('Other items on the page have the same name.');
  }
  if (element.issues.includes('missing-role')) {
    notes.push('It can be focused, but the page doesn’t say what kind of control it is.');
  }

  return notes;
}

function sectionName(snapshot: PageSnapshot, id: string | undefined): string | undefined {
  if (!id) return undefined;
  return snapshot.elements.find((e) => e.id === id)?.name || undefined;
}

/** Several sentences: what it is, its state, where it is, and any gaps. */
export function longDescription(element: SnapshotElement, snapshot: PageSnapshot): string {
  const lines: string[] = [];
  const name = displayName(element);

  switch (element.kind) {
    case 'heading': {
      lines.push(`Heading level ${element.level ?? '?'}: ${name}.`);
      const text = sectionText(snapshot, element.id);
      lines.push(text ? `It begins: “${firstSentences(text, 240)}”` : 'There is no text directly under this heading.');
      break;
    }
    case 'link': {
      lines.push(`Link: ${name}.`);
      if (element.href === 'javascript') lines.push('It runs a script on this page instead of going to an address.');
      else if (element.samePage) lines.push('It jumps to another part of this page.');
      else if (element.href) {
        try {
          const url = new URL(element.href);
          const sameSite = url.origin === snapshot.page.origin;
          lines.push(sameSite ? `It goes to ${url.pathname} on this site.` : `It goes to another website: ${url.hostname}.`);
        } catch {
          lines.push(`It goes to a ${element.href} address.`);
        }
      }
      break;
    }
    case 'button':
      lines.push(element.role === 'unknown' ? `Clickable item: ${name}.` : `Button: ${name}.`);
      break;
    case 'field': {
      const field = element.field;
      lines.push(`${name}, ${fieldTypeLabel(element)}.`);
      if (field) {
        lines.push(field.required ? 'It is required.' : 'It looks optional (not marked required).');
        if (field.sensitive) {
          lines.push('This is a sensitive field. I won’t read or store what’s in it.');
        } else if (field.checked !== undefined) {
          lines.push(field.checked ? 'It is checked.' : 'It is not checked.');
        } else if (field.selectedOption) {
          lines.push(`Selected: ${field.selectedOption}.`);
        } else {
          lines.push(field.hasValue ? 'It has something filled in.' : 'It is empty.');
        }
        if (field.options?.length) lines.push(`Choices: ${field.options.join(', ')}.`);
        if (field.group) lines.push(`Part of the group “${field.group}”.`);
        if (field.description) lines.push(`Hint: ${field.description}`);
        if (field.invalid) lines.push(field.errorText ? `Error: ${field.errorText}` : 'The page marks it as having an error.');
        if (field.disabled) lines.push('It is disabled.');
        if (field.readOnly) lines.push('It is read-only.');
      }
      break;
    }
    case 'image': {
      const image = element.image;
      if (image?.decorative) lines.push('A decorative image. The page marks it as not needing a description.');
      else if (element.name) lines.push(`Image. Its description from the page: “${element.name}”.`);
      else lines.push('An image with no description in the page markup.');
      if (image?.caption) lines.push(`Caption: “${image.caption}”.`);
      if (!image?.decorative && !element.name) {
        lines.push('I can’t describe what it shows yet; image descriptions are coming in a later update.');
      }
      break;
    }
    case 'landmark':
      lines.push(`${shortDescription(element)}.`);
      break;
  }

  const section = sectionName(snapshot, element.sectionId);
  if (section && element.kind !== 'heading') lines.push(`It is in the section “${section}”.`);

  lines.push(...issueText(element).filter((note) => !(element.kind === 'image' && note.startsWith('It has no accessible name'))));

  return lines.join(' ');
}

export function numberedList(elements: readonly SnapshotElement[], start = 0): string {
  return elements.map((element, index) => `${start + index + 1}. ${shortDescription(element)}`).join('\n');
}
