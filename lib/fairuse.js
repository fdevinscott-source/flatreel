// Progressive fair-use slowdown (research §2, guardrail #5).
// The relaxed lane NEVER runs out of generations — after heavy daily volume
// the wait between renders grows. Count-based metering does not exist here.
// Failed generations are excluded from the count (they cost the user nothing).
//
// Starter ($18, paid from day one) paces tighter than Pro: at ~$0.56 per
// finished clip, Starter breaks even near 32 clips a month, so its waits
// start earlier and grow longer. Speed is the throttle, never a counter.

export function fairUseDelaySeconds(jobsToday, tier) {
  if (tier === 'starter') {
    if (jobsToday < 3) return 0;
    if (jobsToday < 6) return 120;
    if (jobsToday < 10) return 300;
    return 900;
  }
  if (jobsToday < 10) return 0;
  if (jobsToday < 25) return 30;
  if (jobsToday < 50) return 90;
  return 240;
}

export function lanePaceLabel(jobsToday, tier) {
  if (tier === 'starter') {
    if (jobsToday < 3) return 'Full pace';
    if (jobsToday < 6) return 'Easing — short waits between renders';
    if (jobsToday < 10) return 'Relaxed — longer waits between renders';
    return 'Deep relaxed — longest waits, still unlimited';
  }
  if (jobsToday < 10) return 'Full pace';
  if (jobsToday < 25) return 'Easing — short waits between renders';
  if (jobsToday < 50) return 'Relaxed — longer waits between renders';
  return 'Deep relaxed — longest waits, still unlimited';
}
