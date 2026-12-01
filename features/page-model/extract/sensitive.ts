/**
 * Decides whether a form field holds a secret (password, payment card, OTP,
 * government id, bank details). Sensitive fields are still listed so users
 * know they exist, but their state is never read out, stored or sent.
 */

const SENSITIVE_AUTOCOMPLETE = [
  'current-password',
  'new-password',
  'one-time-code',
  'cc-number',
  'cc-csc',
  'cc-exp',
  'cc-exp-month',
  'cc-exp-year',
  'cc-name',
  'cc-type',
];

const SENSITIVE_HINT =
  /pass(word|code|phrase)?\b|passwd|\bpwd\b|\bpin\b|\botp\b|one[\s_-]?time|verification[\s_-]?code|security[\s_-]?code|\bcvv2?\b|\bcvc\b|\bcsc\b|card[\s_-]?(number|no)|\bcc[\s_-]?(num|number)\b|credit[\s_-]?card|debit[\s_-]?card|expiry|expiration|\bssn\b|social[\s_-]?security|national[\s_-]?(id|insurance)|\bnin\b|\bbvn\b|\biban\b|sort[\s_-]?code|routing[\s_-]?number|account[\s_-]?number|\bsecret\b|\btoken\b/i;

export function isSensitiveField(element: Element, accessibleName: string): boolean {
  const type = (element.getAttribute('type') ?? '').toLowerCase();

  if (type === 'password') return true;

  const autocomplete = (element.getAttribute('autocomplete') ?? '').toLowerCase();

  if (SENSITIVE_AUTOCOMPLETE.some((token) => autocomplete.split(/\s+/).includes(token))) {
    return true;
  }

  const hints = [
    accessibleName,
    element.getAttribute('name'),
    element.getAttribute('id'),
    element.getAttribute('placeholder'),
    element.getAttribute('aria-label'),
  ]
    .filter(Boolean)
    .join(' ');

  return SENSITIVE_HINT.test(hints);
}
