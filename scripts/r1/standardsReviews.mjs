// Nodevision/scripts/r1/standardsReviews.mjs
// Validate manually recorded standards reviews against the exact source bytes and required review dimensions.
import { createHash } from 'node:crypto';

const topics = ['architecture', 'security', 'errors', 'cleanup', 'licensing', 'privacy', 'readability', 'documentation', 'modularity'];
export function reviewIsCurrent(bytes, entry) {
  if (!entry || entry.outcome !== 'reviewed' || !entry.reviewer || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date || '')) return false;
  if (!topics.every(topic => typeof entry.findings?.[topic] === 'string' && entry.findings[topic].trim().length >= 12)) return false;
  return entry.sha256 === createHash('sha256').update(bytes).digest('hex');
}
