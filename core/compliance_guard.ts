// Rule-based compliance filter for outgoing drafts.
// Run every draft through checkDraft() (or toApprovalQueueItem()) before it
// enters approval_queue. A draft with any violation is marked BLOCKED.

import type {
  ApprovalQueueInsert,
  ApprovalStatus,
  ApprovalType,
  IsoTimestamp,
} from './types';
import { createId } from './types';

/** Standard affiliate disclosure. Put this text in every draft that has an affiliate link. */
export const AFFILIATE_DISCLOSURE_TEXT =
  'Disclosure: This post contains affiliate links. We may earn a commission if you buy through them, at no extra cost to you.';

/** Phrases that are blocked in every outgoing draft (matched without regard to case). */
export const BLOCKED_PHRASES: readonly string[] = [
  'get rich quick',
  'guaranteed income',
  'guaranteed profit',
  'guaranteed returns',
  'risk-free investment',
  'risk free profit',
  'make money fast',
  'free money',
  'double your money',
  'act now',
  'dm me now',
  'click here now',
  'limited time only',
  'urgent action required',
];

/**
 * Draft kinds shown to the public. These need the privacy and terms flags.
 * PAYOUT is an internal money action, so it skips the flag check.
 */
const PUBLIC_FACING_TYPES: ReadonlySet<ApprovalType> = new Set<ApprovalType>([
  'POST',
  'DEAL',
  'QUOTE',
  'REPLY',
]);

export type ComplianceRuleId =
  | 'EMPTY_TITLE'
  | 'EMPTY_BODY'
  | 'MISSING_AFFILIATE_DISCLOSURE'
  | 'BLOCKED_PHRASE'
  | 'MISSING_PRIVACY_FLAG'
  | 'MISSING_TERMS_FLAG';

export interface ComplianceViolation {
  rule: ComplianceRuleId;
  message: string;
}

/** Set by the caller after it adds the needed links or disclosures to the draft. */
export interface DraftFlags {
  hasPrivacyPolicyLink?: boolean;
  hasTermsLink?: boolean;
}

export interface OutgoingDraft {
  type: ApprovalType;
  title: string;
  body: string;
  /** When set, the draft must include an affiliate disclosure. */
  affiliateUrl?: string | null;
  flags?: DraftFlags;
  /** Optional structured fields preserved in approval_queue.payload_json for publishing. */
  metadata?: Record<string, unknown>;
}

export interface ComplianceResult {
  passed: boolean;
  status: 'PASSED' | 'BLOCKED';
  violations: ComplianceViolation[];
  checked_at: IsoTimestamp;
}

export interface ApprovalQueueBuildResult {
  item: ApprovalQueueInsert;
  compliance: ComplianceResult;
}

/** True when the text has an affiliate disclosure: mentions affiliate and earning or commission. */
export function hasAffiliateDisclosure(text: string): boolean {
  return /\baffiliates?\b/i.test(text) && /\b(commission|compensat\w*|earn\w*)\b/i.test(text);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Returns the blocked phrases found in the text. */
export function findBlockedPhrases(text: string): string[] {
  const normalized = normalizeText(text);
  const found: string[] = [];
  for (const phrase of BLOCKED_PHRASES) {
    const pattern = phrase.split(' ').map(escapeRegExp).join('\\s+');
    if (new RegExp(`\\b${pattern}\\b`, 'i').test(normalized)) {
      found.push(phrase);
    }
  }
  return found;
}

/** Checks one outgoing draft against all compliance rules. This function does not change the draft. */
export function checkDraft(
  draft: OutgoingDraft,
  now: IsoTimestamp = new Date().toISOString(),
): ComplianceResult {
  const violations: ComplianceViolation[] = [];
  const title = typeof draft.title === 'string' ? draft.title : '';
  const body = typeof draft.body === 'string' ? draft.body : '';
  const fullText = `${title}\n${body}`;

  if (title.trim().length === 0) {
    violations.push({
      rule: 'EMPTY_TITLE',
      message: 'The draft needs a title for the approval queue.',
    });
  }

  if (body.trim().length === 0) {
    violations.push({
      rule: 'EMPTY_BODY',
      message: 'The draft needs body text.',
    });
  }

  const hasAffiliateLink =
    typeof draft.affiliateUrl === 'string' && draft.affiliateUrl.trim().length > 0;
  if ((draft.type === 'DEAL' || hasAffiliateLink) && !hasAffiliateDisclosure(fullText)) {
    violations.push({
      rule: 'MISSING_AFFILIATE_DISCLOSURE',
      message:
        'The draft must include an affiliate disclosure, for example: ' +
        AFFILIATE_DISCLOSURE_TEXT,
    });
  }

  for (const phrase of findBlockedPhrases(fullText)) {
    violations.push({
      rule: 'BLOCKED_PHRASE',
      message: `The draft contains a blocked phrase: "${phrase}".`,
    });
  }

  if (PUBLIC_FACING_TYPES.has(draft.type)) {
    if (draft.flags?.hasPrivacyPolicyLink !== true) {
      violations.push({
        rule: 'MISSING_PRIVACY_FLAG',
        message: 'Set flags.hasPrivacyPolicyLink to true after you add the privacy policy link.',
      });
    }
    if (draft.flags?.hasTermsLink !== true) {
      violations.push({
        rule: 'MISSING_TERMS_FLAG',
        message: 'Set flags.hasTermsLink to true after you add the terms link.',
      });
    }
  }

  const passed = violations.length === 0;
  return {
    passed,
    status: passed ? 'PASSED' : 'BLOCKED',
    violations,
    checked_at: now,
  };
}

/**
 * Builds the approval_queue row for a draft.
 * A passing draft enters as PENDING, so the owner can review it.
 * A blocked draft is stored as REJECTED and must not be sent.
 */
export function toApprovalQueueItem(
  draft: OutgoingDraft,
  options: { id?: string; now?: IsoTimestamp } = {},
): ApprovalQueueBuildResult {
  const now = options.now ?? new Date().toISOString();
  const compliance = checkDraft(draft, now);
  const status: ApprovalStatus = compliance.passed ? 'PENDING' : 'REJECTED';

  const item: ApprovalQueueInsert = {
    id: options.id ?? createId(),
    type: draft.type,
    title: draft.title.trim(),
    payload_json: JSON.stringify(draft),
    compliance_status: compliance.status,
    status,
    created_at: now,
    decided_at: compliance.passed ? null : now,
  };

  return { item, compliance };
}
