// Tier ladder tests (2027-01-01): Starter $18 / Creator $29 / Pro $49.
// Ladder is concurrency + pacing, never a video counter. Starter has NO
// trial at any term; Creator and Pro carry the 3-day trial. Studio has no
// checkout plan at all (mention only, on request).
import assert from 'node:assert';
import { checkoutPlanFor, concurrencyForTier } from '../lib/billing.js';
import { fairUseDelaySeconds } from '../lib/fairuse.js';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`  ok ${name}`); };

console.log('— checkout plan specs —');
ok('starter monthly: 1800¢, month, tier starter, trialDays 0', () => {
  const s = checkoutPlanFor('starter');
  assert.equal(s.amountCents, 1800);
  assert.equal(s.interval, 'month');
  assert.equal(s.tier, 'starter');
  assert.equal(s.trialDays, 0);
});
ok('starter annual: 18000¢, year, tier starter, trialDays 0 (no trial at any term)', () => {
  const s = checkoutPlanFor('starter-annual');
  assert.equal(s.amountCents, 18000);
  assert.equal(s.interval, 'year');
  assert.equal(s.tier, 'starter');
  assert.equal(s.trialDays, 0);
});
ok('creator monthly: 2900¢, month, tier creator, trialDays 3', () => {
  const s = checkoutPlanFor('creator');
  assert.equal(s.amountCents, 2900);
  assert.equal(s.interval, 'month');
  assert.equal(s.tier, 'creator');
  assert.equal(s.trialDays, 3);
});
ok('creator annual: 29000¢, year, tier creator, trialDays 3', () => {
  const s = checkoutPlanFor('creator-annual');
  assert.equal(s.amountCents, 29000);
  assert.equal(s.interval, 'year');
  assert.equal(s.tier, 'creator');
  assert.equal(s.trialDays, 3);
});
ok('pro monthly (existing plan id): 4900¢, tier pro, trialDays 3', () => {
  const s = checkoutPlanFor('monthly');
  assert.equal(s.amountCents, 4900);
  assert.equal(s.tier, 'pro');
  assert.equal(s.trialDays, 3);
});
ok('pro annual (existing plan id): 46800¢, year, tier pro, trialDays 3', () => {
  const s = checkoutPlanFor('annual');
  assert.equal(s.amountCents, 46800);
  assert.equal(s.interval, 'year');
  assert.equal(s.tier, 'pro');
  assert.equal(s.trialDays, 3);
});
ok('studio has NO checkout plan (mention only)', () => {
  assert.equal(checkoutPlanFor('studio'), null);
});
ok('unknown plans resolve to null', () => {
  assert.equal(checkoutPlanFor('bogus'), null);
});

console.log('— concurrency ladder —');
ok('starter renders 1 at a time', () => assert.equal(concurrencyForTier('starter'), 1));
ok('creator renders 1 at a time', () => assert.equal(concurrencyForTier('creator'), 1));
ok('pro renders 2 at a time', () => assert.equal(concurrencyForTier('pro'), 2));
ok('missing/unknown tier defaults to pro (2)', () => {
  assert.equal(concurrencyForTier(undefined), 2);
  assert.equal(concurrencyForTier('whatever'), 2);
});

console.log('— fair-use pacing —');
ok('starter pacing bands: 0-2 none, 3-5 120s, 6-9 300s, 10+ 900s', () => {
  assert.equal(fairUseDelaySeconds(0, 'starter'), 0);
  assert.equal(fairUseDelaySeconds(2, 'starter'), 0);
  assert.equal(fairUseDelaySeconds(3, 'starter'), 120);
  assert.equal(fairUseDelaySeconds(5, 'starter'), 120);
  assert.equal(fairUseDelaySeconds(6, 'starter'), 300);
  assert.equal(fairUseDelaySeconds(9, 'starter'), 300);
  assert.equal(fairUseDelaySeconds(10, 'starter'), 900);
  assert.equal(fairUseDelaySeconds(50, 'starter'), 900);
});
ok('creator pacing = standard bands: 0-9 none, 10-24 30s, 25-49 90s, 50+ 240s', () => {
  assert.equal(fairUseDelaySeconds(9, 'creator'), 0);
  assert.equal(fairUseDelaySeconds(10, 'creator'), 30);
  assert.equal(fairUseDelaySeconds(24, 'creator'), 30);
  assert.equal(fairUseDelaySeconds(25, 'creator'), 90);
  assert.equal(fairUseDelaySeconds(49, 'creator'), 90);
  assert.equal(fairUseDelaySeconds(50, 'creator'), 240);
});
ok('pro pacing = standard bands (unchanged)', () => {
  assert.equal(fairUseDelaySeconds(9, 'pro'), 0);
  assert.equal(fairUseDelaySeconds(10, 'pro'), 30);
  assert.equal(fairUseDelaySeconds(25, 'pro'), 90);
  assert.equal(fairUseDelaySeconds(50, 'pro'), 240);
});
ok('default (no tier) pacing = standard bands — existing accounts stay pro-paced', () => {
  assert.equal(fairUseDelaySeconds(10), 30);
  assert.equal(fairUseDelaySeconds(50), 240);
});
ok('starter is tighter than creator/pro at every band', () => {
  for (const jobs of [3, 6, 10, 25, 50]) {
    assert.ok(
      fairUseDelaySeconds(jobs, 'starter') >= fairUseDelaySeconds(jobs, 'creator'),
      `starter must pace >= creator at ${jobs} jobs`
    );
  }
  assert.ok(fairUseDelaySeconds(3, 'starter') > fairUseDelaySeconds(3, 'creator'));
});

console.log(`\nALL ${n} STARTER-TIER CHECKS PASSED`);
