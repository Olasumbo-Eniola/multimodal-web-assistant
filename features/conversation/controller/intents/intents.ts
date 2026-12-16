import type { ElementKind } from '@/features/page-model/types';
import type { ProposedActionKind } from '@/features/conversation/types';
import { isBareReference, parseKind } from './references';
import { normaliseInput } from '@/shared/text/text';

/**
 * Local, rule-based intent classification. Typed and (later) spoken input go
 * through the same function, so fixed commands like stop/repeat never need a
 * model.
 */
export type Intent =
  | { type: 'cancel' }
  | { type: 'repeat' }
  | { type: 'more' }
  | { type: 'clear' }
  | { type: 'help' }
  | { type: 'speech-control'; command: 'pause' | 'resume' }
  | { type: 'identify' }
  | { type: 'overview' }
  | { type: 'topic' }
  | { type: 'summary'; target: string }
  | { type: 'list'; kind: ElementKind }
  | { type: 'navigation'; action: ProposedActionKind; target: string }
  | { type: 'form' }
  | { type: 'image'; target: string }
  | { type: 'find'; query: string }
  | { type: 'locate'; query: string }
  | { type: 'describe'; target: string }
  | { type: 'question'; text: string };

const strip = (text: string, pattern: RegExp) => text.replace(pattern, ' ').replace(/\s+/g, ' ').trim();

export function classifyIntent(input: string): Intent {
  const text = normaliseInput(input);

  if (/^(stop|cancel|never ?mind|nevermind|forget it|no,? cancel|abort)$/.test(text)) {
    return { type: 'cancel' };
  }

  if (/^(repeat|repeat that|say (that|it) again|again|what did you say|pardon)$/.test(text)) {
    return { type: 'repeat' };
  }

  if (/^(more|show more|next|continue|keep going|and the rest)$/.test(text)) return { type: 'more' };

  if (/\b(clear|reset|wipe)\b.*\b(conversation|chat|history|session)\b|^start over$/.test(text)) {
    return { type: 'clear' };
  }

  if (/^(help|what can you do|commands|how do i use (you|this))$/.test(text)) return { type: 'help' };

  if (/^pause( (speech|reading))?$/.test(text)) return { type: 'speech-control', command: 'pause' };
  if (/^(resume|continue reading|unpause)$/.test(text)) return { type: 'speech-control', command: 'resume' };

  // "What is it about?" — the subject, not the layout.
  if (
    /\b(main (topic|point|idea|subject|theme)s?|key points?|gist|what('?s| is) (this|it|the page|this page|the article|this article|the site|this site|the post|this post) about)\b/.test(
      text,
    )
  ) {
    return { type: 'topic' };
  }

  // "What page is this?" — just which page it is.
  if (
    /\b(what page is (this|it)|which page is (this|it)|where am i|what (site|website) is (this|it)|which (site|website) is (this|it)|what am i (on|looking at))\b/.test(
      text,
    )
  ) {
    return { type: 'identify' };
  }

  // "What is on the page?" — the layout and contents.
  if (
    /\b(what('?s| is| are) (all )?(on|in) (this|the) (page|site|website|screen|tab)|what('?s| is) (happening|going on)|page overview|overview|describe (this|the) (page|site|website|screen)|tell me about (this|the) (page|site|website)|what('s| is) here|what can i do here)\b/.test(
      text,
    )
  ) {
    return { type: 'overview' };
  }

  const summary = /^(summari[sz]e|sum up|read|read out|give me a summary of)\b(.*)$/.exec(text);
  if (summary) return { type: 'summary', target: strip(summary[2] ?? '', /\b(the|this|section|part|me)\b/g) };

  if (/\b(what do i (need|have) to fill|which fields|form fields?|fill (in|out) (the|this) form|what('s| is) in the form)\b/.test(text)) {
    return { type: 'form' };
  }

  const list = /^(list|show( me)?|read( out)?|what are|which are|tell me|give me|how many)\b(.*)$/.exec(text);
  const listKind = list ? parseKind(list[4] ?? '') : undefined;
  if (list && listKind && !/\b(first|second|third|last|\d)\b/.test(list[4] ?? '')) {
    return { type: 'list', kind: listKind };
  }

  const nav = /^(go to|navigate to|jump to|move to|take me to|skip to|scroll to|focus( on)?|click( on)?|press|activate|open|select|follow)\b(.*)$/.exec(text);
  if (nav) {
    const verb = nav[1] ?? '';
    const action: ProposedActionKind = /^(click|press|activate|open|select|follow)/.test(verb)
      ? 'click'
      : /^focus/.test(verb)
        ? 'focus'
        : 'navigate';
    return { type: 'navigation', action, target: (nav[nav.length - 1] ?? '').trim() };
  }

  if (/\b(image|picture|photo|graphic)s?\b/.test(text) && /\b(describe|what('s| is)|explain|show)\b/.test(text)) {
    return { type: 'image', target: strip(text, /\b(describe|what('s| is)( in)?|explain|show( me)?)\b/g) };
  }

  // "Where can I find kitchen items?" — where it is on the page, then what I can do.
  const locate =
    /^(where (can|do|would|should|could) i (find|get|buy|see|look for)|where('s| is| are)|how do i (get to|find))\b(.*)$/.exec(text);
  if (locate) {
    return { type: 'locate', query: strip(locate[locate.length - 1] ?? '', /\b(the|a|an|some|on this page|on the page|here)\b/g) };
  }

  const find = /^(find|search( for)?|look for|is there( an?| any)?|are there( any)?|locate)\b(.*)$/.exec(text);
  if (find) return { type: 'find', query: strip(find[find.length - 1] ?? '', /\b(the|a|an|on this page|on the page)\b/g) };

  const describe = /^(tell me (more )?about|what('s| is)|explain|describe|details (of|on|about)|more about)\b(.*)$/.exec(text);
  if (describe || isBareReference(text)) {
    return { type: 'describe', target: describe ? (describe[describe.length - 1] ?? '').trim() : text };
  }

  return { type: 'question', text: input.trim() };
}
