// Stage names, kept free of server imports so client components can use them.
export const STAGES = ['new', 'contacted', 'replied', 'interview', 'offer', 'hired', 'passed'] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABELS: Record<Stage, string> = {
  new: 'Not contacted',
  contacted: 'Contacted',
  replied: 'Replied',
  interview: 'Interview',
  offer: 'Offer',
  hired: 'Hired',
  passed: 'Passed',
};

