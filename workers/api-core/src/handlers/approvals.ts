// Admin HQ approval routes. Both need the ADMIN_AUTH_SECRET header.

import type { ApprovalQueueItem, ApprovalStatus } from '../../../../core/types';
import { decideApproval, listApprovals } from '../db';
import type { Env } from '../env';
import { errorJson, json, readJsonBody, requireAdmin } from '../http';

type ApprovalView = ApprovalQueueItem & { payload: unknown };

function withParsedPayload(row: ApprovalQueueItem): ApprovalView {
  let payload: unknown = row.payload_json;
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    // Keep the raw text if it is not valid JSON.
  }
  return { ...row, payload };
}

const STATUS_VALUES: ReadonlySet<string> = new Set([
  'PENDING',
  'APPROVED',
  'REJECTED',
  'ALL',
]);

/** GET /api/hq/approvals?status=PENDING|APPROVED|REJECTED|ALL&limit=50 */
export async function handleListApprovals(
  request: Request,
  env: Env,
  url: URL,
): Promise<Response> {
  const denied = requireAdmin(request, env);
  if (denied) return denied;

  const rawStatus = (url.searchParams.get('status') ?? 'PENDING').trim().toUpperCase();
  if (!STATUS_VALUES.has(rawStatus)) {
    return errorJson('status must be PENDING, APPROVED, REJECTED, or ALL.', 400);
  }
  const status = rawStatus as ApprovalStatus | 'ALL';

  const rawLimit = url.searchParams.get('limit');
  let limit = 50;
  if (rawLimit !== null) {
    const parsed = Number(rawLimit);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 200) {
      return errorJson('limit must be an integer from 1 to 200.', 400);
    }
    limit = parsed;
  }

  const rows = await listApprovals(env.DB, status, limit);
  return json({ status, count: rows.length, approvals: rows.map(withParsedPayload) });
}

/** POST /api/hq/approvals/:id/decide with body { "decision": "APPROVE" | "REJECT" } */
export async function handleDecideApproval(
  request: Request,
  env: Env,
  id: string,
): Promise<Response> {
  const denied = requireAdmin(request, env);
  if (denied) return denied;

  const body = await readJsonBody<Record<string, unknown>>(request, 2_000);
  if (!body.ok) return errorJson(body.error, 400);

  const rawDecision =
    typeof body.data.decision === 'string' ? body.data.decision.trim().toUpperCase() : '';
  let decision: Extract<ApprovalStatus, 'APPROVED' | 'REJECTED'>;
  if (rawDecision === 'APPROVE' || rawDecision === 'APPROVED') {
    decision = 'APPROVED';
  } else if (rawDecision === 'REJECT' || rawDecision === 'REJECTED') {
    decision = 'REJECTED';
  } else {
    return errorJson('decision must be APPROVE or REJECT.', 400);
  }

  const result = await decideApproval(env, id, decision, 'HQ');

  if (!result.item) {
    return errorJson('Approval item not found.', 404);
  }
  if (!result.updated) {
    return json(
      {
        error: `Decision unavailable. Check validation, expiry and pause settings. Status ${result.item.status}.`,
        approval: withParsedPayload(result.item),
      },
      409,
    );
  }

  return json({ decision, approval: withParsedPayload(result.item) });
}
