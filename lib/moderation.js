// Basic prompt moderation — research §5.3 names this a non-negotiable before
// public launch: likeness/content liability sits with the operator.
// This is a floor, not a ceiling: a blocklist + a likeness rule. A production
// launch should add an automated moderation API and a human review path.

const BLOCKED_TERMS = [
  'deepfake',
  'child porn',
  'csam',
  'underage',
  'minor girl',
  'minor boy',
  'non-consensual',
  'nonconsensual',
  'revenge porn',
];

// A small starter list of public figures — the rule is: no generating a real,
// identifiable person. This list is illustrative, not exhaustive.
const REAL_PEOPLE = [
  'joe biden',
  'donald trump',
  'barack obama',
  'elon musk',
  'taylor swift',
  'beyonce',
  'beyoncé',
  'kim kardashian',
  'tom cruise',
  'the president',
];

export function checkPrompt(prompt) {
  const p = ` ${String(prompt || '').toLowerCase()} `;
  for (const term of BLOCKED_TERMS) {
    if (p.includes(term)) {
      return { ok: false, reason: 'That prompt describes content we do not generate.' };
    }
  }
  for (const name of REAL_PEOPLE) {
    if (p.includes(name)) {
      return {
        ok: false,
        reason:
          'We do not generate real, identifiable people. Describe a fictional character instead.',
      };
    }
  }
  return { ok: true };
}
