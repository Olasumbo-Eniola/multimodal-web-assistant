import {
  isElementId,
  isOnChannel,
  isPageInfo,
  isRecord,
  type AgentEvent,
} from '@/shared/messaging/protocol';
import type { ChangeReason, PageChange } from './agent/pageObserver';
import type { ElementKind, PageSnapshot, SnapshotElement, TextSection } from './types';

const KINDS: readonly ElementKind[] = ['heading', 'landmark', 'link', 'button', 'field', 'image'];
const REASONS: readonly ChangeReason[] = [
  'content',
  'url',
  'title',
  'dialog-opened',
  'dialog-closed',
  'alert',
  'form-error',
];

const isString = (value: unknown): value is string => typeof value === 'string';
const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(isString);

function isSnapshotElement(value: unknown): value is SnapshotElement {
  return (
    isRecord(value) &&
    isElementId(value.id) &&
    KINDS.includes(value.kind as ElementKind) &&
    isString(value.role) &&
    isString(value.name) &&
    isString(value.nameSource) &&
    isStringArray(value.issues) &&
    (value.field === undefined || isRecord(value.field)) &&
    (value.image === undefined || isRecord(value.image))
  );
}

function isTextSection(value: unknown): value is TextSection {
  return (
    isRecord(value) &&
    (value.headingId === null || isElementId(value.headingId)) &&
    isString(value.text)
  );
}

export function isPageSnapshot(value: unknown): value is PageSnapshot {
  return (
    isRecord(value) &&
    value.version === 1 &&
    typeof value.revision === 'number' &&
    typeof value.capturedAt === 'number' &&
    isPageInfo(value.page) &&
    Array.isArray(value.elements) &&
    value.elements.every(isSnapshotElement) &&
    Array.isArray(value.sections) &&
    value.sections.every(isTextSection) &&
    typeof value.truncated === 'boolean' &&
    (value.focusedId === undefined || isElementId(value.focusedId))
  );
}

export function isPageChange(value: unknown): value is PageChange {
  return (
    isRecord(value) &&
    typeof value.revision === 'number' &&
    Array.isArray(value.reasons) &&
    value.reasons.every((reason) => REASONS.includes(reason as ChangeReason)) &&
    isString(value.url) &&
    isString(value.title) &&
    isStringArray(value.announcements)
  );
}

export function isPageChangedEvent(value: unknown): value is AgentEvent {
  return isOnChannel(value) && value.type === 'agent/page-changed' && isPageChange(value.change);
}
