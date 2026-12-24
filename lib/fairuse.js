// Progressive fair-use slowdown (research §2, guardrail #5).
// The relaxed lane NEVER runs out of generations — after heavy daily volume
// the wait between renders grows. Count-based metering does not exist here.
// Failed generations are excluded from the count (they cost the user nothing).

export function fairUseDelaySeconds(jobsToday) {
  if (jobsToday < 10) return 0;
  if (jobsToday < 25) return 30;
  if (jobsToday < 50) return 90;
  return 240;
}

export function lanePaceLabel(jobsToday) {
  if (jobsToday < 10) return 'Full pace';
  if (jobsToday < 25) return 'Easing — short waits between renders';
  if (jobsToday < 50) return 'Relaxed — longer waits between renders';
  return 'Deep relaxed — longest waits, still unlimited';
}
