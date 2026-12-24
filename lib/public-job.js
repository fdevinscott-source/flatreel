// Client-safe job shape: never leak the storage reference (supabase://… /
// local://…); the dashboard views the image through the owner-checked
// /api/jobs/[id]/image route instead.
export function publicJob(job) {
  if (!job) return job;
  const { imageUrl, ...rest } = job;
  return {
    ...rest,
    hasImage: !!imageUrl,
    imageUrl: imageUrl ? `/api/jobs/${job.id}/image` : null,
  };
}
