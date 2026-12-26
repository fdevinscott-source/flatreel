// Shared labels for the derived project status roll-up (lib/projects.js).
// Kept out of the page files: Next only allows specific named exports
// from page modules.
export const PROJECT_STATUS_LABELS = {
  draft: 'Draft',
  building: 'In progress',
  rendering: 'Rendering',
  partial: 'Needs attention',
  ready: 'Ready to stitch',
  stitching: 'Stitching',
  stitched: 'Stitched',
  'stitch-failed': 'Stitch failed',
};

export function projectStatusLabel(status) {
  return PROJECT_STATUS_LABELS[status] || status;
}
