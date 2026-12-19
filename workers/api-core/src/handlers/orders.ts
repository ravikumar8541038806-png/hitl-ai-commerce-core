// POST /api/orders — public service or custom order inquiry.
// Inserts into orders_leads and creates a PENDING approval_queue item.

import type { ApprovalQueueInsert, OrderLead } from '../../../../core/types';
import { createId } from '../../../../core/types';
import { createOrderWithApproval } from '../db';
import type { Env } from '../env';
import { errorJson, json, readJsonBody } from '../http';

export interface OrderInput {
  customer_name: string;
  contact: string;
  service_type: string;
  request_details: string | null;
}

type ValidationResult =
  | { ok: true; value: OrderInput }
  | { ok: false; errors: string[] };

export function validateOrderInput(raw: Record<string, unknown>): ValidationResult {
  const errors: string[] = [];

  const readRequired = (key: string, maxLength: number): string => {
    const value = raw[key];
    if (typeof value !== 'string' || value.trim().length === 0) {
      errors.push(`${key} is required and must be a non-empty string.`);
      return '';
    }
    const trimmed = value.trim();
    if (trimmed.length > maxLength) {
      errors.push(`${key} must be ${maxLength} characters or fewer.`);
      return '';
    }
    return trimmed;
  };

  const customer_name = readRequired('customer_name', 120);
  const contact = readRequired('contact', 200);
  const service_type = readRequired('service_type', 100);

  if (raw.consent !== true || raw.consent_version !== 'inquiry-v1') errors.push('Current consent required.');
  if (!/^(?:[^@\s]+@[^@\s]+\.[^@\s]+|@[\w]{5,32}|\+?[\d ()-]{7,25})$/.test(contact) ||
      [contact,customer_name,service_type].some(v => /[\x00-\x1f]/.test(v))) errors.push('Invalid contact or name.');

  let request_details: string | null = null;
  const rawDetails = raw.request_details;
  if (rawDetails !== undefined && rawDetails !== null) {
    if (typeof rawDetails !== 'string') {
      errors.push('request_details must be a string.');
    } else {
      const trimmed = rawDetails.trim();
      if (trimmed.length > 4000) {
        errors.push('request_details must be 4000 characters or fewer.');
      } else if (trimmed.length > 0) {
        request_details = trimmed;
      }
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { customer_name, contact, service_type, request_details },
  };
}

export async function handleCreateOrder(request: Request, env: Env): Promise<Response> {
  const body = await readJsonBody<Record<string, unknown>>(request, 12_000);
  if (!body.ok) return errorJson(body.error, 400);

  const validation = validateOrderInput(body.data);
  if (!validation.ok) {
    return json({ error: 'Invalid order input.', details: validation.errors }, 400);
  }
  const input = validation.value;
  const now = new Date().toISOString();
  const orderId = createId();
  const approvalId = createId();

  // Public callers cannot set quote_amount, supplier_cost, or status.
  const order: OrderLead = {
    id: orderId,
    customer_name: input.customer_name,
    contact: input.contact,
    service_type: input.service_type,
    request_details: input.request_details,
    quote_amount: null,
    supplier_cost: null,
    status: 'NEW',
  };

  const title = 'Service inquiry for internal review';

  const approval: ApprovalQueueInsert = {
    id: approvalId,
    type: 'QUOTE',
    title,
    payload_json: JSON.stringify({
      order_id: orderId,
    }),
    compliance_status: 'PENDING',
    status: 'PENDING',
    created_at: now,
    decided_at: null,
  };

  await createOrderWithApproval(env.DB, order, approval);

  return json({ order: { id: orderId, status: 'NEW' }, telegram_notified: false }, 201);
}
