// Circuit breaker and dead-letter routing for agents.
//
// Rules:
// - Every failure adds one to the agent's consecutive error_count.
// - When error_count reaches CIRCUIT_FAILURE_THRESHOLD (3), the circuit goes OPEN
//   and the agent status goes RED.
// - When the circuit is OPEN, the failed task goes to dead_letter_queue.
//   New tasks for that agent are not run; they also go to dead_letter_queue.
// - A success resets error_count and sets the status to GREEN.
// - Only an owner or the watchdog agent resets an OPEN circuit (resetCircuit).

import type { AgentHealth, DeadLetterItem, IsoTimestamp } from './types';
import { createId } from './types';

export const CIRCUIT_FAILURE_THRESHOLD = 3;

/** Storage port for agents_health. Connect this to D1 in workers/api-core. */
export interface AgentHealthStore {
  get(agentId: string): Promise<AgentHealth | null> | AgentHealth | null;
  save(health: AgentHealth): Promise<void> | void;
}

/** Storage port for dead_letter_queue. Connect this to D1 in workers/api-core. */
export interface DeadLetterStore {
  insert(item: DeadLetterItem): Promise<void> | void;
}

export interface CircuitBreakerDeps {
  health: AgentHealthStore;
  deadLetters: DeadLetterStore;
  /** Clock function. Defaults to the current time. */
  now?: () => IsoTimestamp;
  /** ID function. Defaults to createId. */
  nextId?: () => string;
}

export interface FailureRecord {
  health: AgentHealth;
  /** True when this failure changed the circuit from CLOSED to OPEN. */
  circuit_opened: boolean;
  /** True when the circuit is OPEN after this failure and the task must be dead-lettered. */
  should_dead_letter: boolean;
}

export interface RecordFailureOutcome {
  health: AgentHealth;
  circuit_opened: boolean;
  dead_letter: DeadLetterItem | null;
}

export type CircuitExecutionResult<T> =
  | {
      ok: true;
      executed: true;
      value: T;
      health: AgentHealth;
    }
  | {
      ok: false;
      /** False when the circuit was OPEN and the task did not run. */
      executed: boolean;
      error: string;
      dead_letter: DeadLetterItem | null;
      health: AgentHealth;
      circuit_opened: boolean;
    };

export function createAgentHealth(
  agentId: string,
  now: IsoTimestamp = new Date().toISOString(),
): AgentHealth {
  return {
    agent_id: agentId,
    status: 'GREEN',
    last_heartbeat: now,
    error_count: 0,
    circuit_state: 'CLOSED',
    last_error: null,
  };
}

export function canExecute(health: AgentHealth): boolean {
  return health.circuit_state === 'CLOSED';
}

/** Pure state change for one agent failure. */
export function recordFailure(
  health: AgentHealth,
  errorReason: string,
  now: IsoTimestamp = new Date().toISOString(),
): FailureRecord {
  const error_count = health.error_count + 1;
  const reachedThreshold = error_count >= CIRCUIT_FAILURE_THRESHOLD;
  const circuit_state = reachedThreshold ? 'OPEN' : health.circuit_state;

  return {
    health: {
      ...health,
      error_count,
      last_error: errorReason,
      last_heartbeat: now,
      status: reachedThreshold || health.status === 'RED' ? 'RED' : 'YELLOW',
      circuit_state,
    },
    circuit_opened: circuit_state === 'OPEN' && health.circuit_state !== 'OPEN',
    should_dead_letter: circuit_state === 'OPEN',
  };
}

/** Pure state change for one agent success. An OPEN circuit is not changed here. */
export function recordSuccess(
  health: AgentHealth,
  now: IsoTimestamp = new Date().toISOString(),
): AgentHealth {
  if (health.circuit_state === 'OPEN') {
    return { ...health, last_heartbeat: now };
  }
  return {
    ...health,
    error_count: 0,
    status: 'GREEN',
    last_error: null,
    last_heartbeat: now,
  };
}

/** Pure state change to close an OPEN circuit after a fix or review. */
export function resetCircuit(
  health: AgentHealth,
  now: IsoTimestamp = new Date().toISOString(),
): AgentHealth {
  return {
    ...health,
    status: 'GREEN',
    error_count: 0,
    circuit_state: 'CLOSED',
    last_error: null,
    last_heartbeat: now,
  };
}

function toErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) return error.message;
  if (typeof error === 'string' && error.trim().length > 0) return error;
  try {
    const json = JSON.stringify(error);
    return json && json.length > 0 ? json : 'Unknown error';
  } catch {
    return 'Unknown error';
  }
}

function toPayloadJson(payload: unknown): string {
  try {
    const json = JSON.stringify(payload);
    return json === undefined ? 'null' : json;
  } catch {
    return JSON.stringify({ unserializable_payload: String(payload) });
  }
}

export class CircuitBreaker {
  private readonly healthStore: AgentHealthStore;
  private readonly deadLetterStore: DeadLetterStore;
  private readonly now: () => IsoTimestamp;
  private readonly nextId: () => string;

  constructor(deps: CircuitBreakerDeps) {
    this.healthStore = deps.health;
    this.deadLetterStore = deps.deadLetters;
    this.now = deps.now ?? (() => new Date().toISOString());
    this.nextId = deps.nextId ?? createId;
  }

  private async load(agentId: string): Promise<AgentHealth> {
    const existing = await this.healthStore.get(agentId);
    return existing ?? createAgentHealth(agentId, this.now());
  }

  private makeDeadLetter(
    agentId: string,
    taskPayload: unknown,
    errorReason: string,
    createdAt: IsoTimestamp,
  ): DeadLetterItem {
    return {
      id: this.nextId(),
      agent_id: agentId,
      task_payload_json: toPayloadJson(taskPayload),
      error_reason: errorReason,
      retry_count: 0,
      created_at: createdAt,
    };
  }

  /** True when the agent circuit is OPEN and tasks must not run. */
  async isOpen(agentId: string): Promise<boolean> {
    const health = await this.healthStore.get(agentId);
    return health !== null && health.circuit_state === 'OPEN';
  }

  async canExecute(agentId: string): Promise<boolean> {
    return !(await this.isOpen(agentId));
  }

  async getHealth(agentId: string): Promise<AgentHealth | null> {
    return this.healthStore.get(agentId);
  }

  async recordSuccess(agentId: string): Promise<AgentHealth> {
    const current = await this.load(agentId);
    const next = recordSuccess(current, this.now());
    await this.healthStore.save(next);
    return next;
  }

  /**
   * Records one failure. When the circuit is OPEN after the failure,
   * the task is inserted into dead_letter_queue.
   */
  async recordFailure(
    agentId: string,
    taskPayload: unknown,
    errorReason: string,
  ): Promise<RecordFailureOutcome> {
    const reason =
      typeof errorReason === 'string' && errorReason.trim().length > 0
        ? errorReason
        : 'Unknown error';
    const current = await this.load(agentId);
    const outcome = recordFailure(current, reason, this.now());
    await this.healthStore.save(outcome.health);

    let deadLetter: DeadLetterItem | null = null;
    if (outcome.should_dead_letter) {
      deadLetter = this.makeDeadLetter(
        agentId,
        taskPayload,
        reason,
        outcome.health.last_heartbeat,
      );
      await this.deadLetterStore.insert(deadLetter);
    }

    return {
      health: outcome.health,
      circuit_opened: outcome.circuit_opened,
      dead_letter: deadLetter,
    };
  }

  /** Closes the circuit after the problem is fixed. */
  async resetCircuit(agentId: string): Promise<AgentHealth> {
    const current = await this.load(agentId);
    const next = resetCircuit(current, this.now());
    await this.healthStore.save(next);
    return next;
  }

  /**
   * Runs one task with breaker protection.
   * - OPEN circuit: the task does not run and goes to dead_letter_queue.
   * - Task throws: the failure is recorded; if the circuit is OPEN, the task goes
   *   to dead_letter_queue.
   */
  async execute<T>(
    agentId: string,
    taskPayload: unknown,
    task: () => Promise<T> | T,
  ): Promise<CircuitExecutionResult<T>> {
    const current = await this.load(agentId);
    if (!canExecute(current)) {
      const reason = `Circuit is OPEN for agent ${agentId}. The task was not executed.`;
      const deadLetter = this.makeDeadLetter(
        agentId,
        taskPayload,
        reason,
        this.now(),
      );
      await this.deadLetterStore.insert(deadLetter);
      return {
        ok: false,
        executed: false,
        error: reason,
        dead_letter: deadLetter,
        health: current,
        circuit_opened: false,
      };
    }

    try {
      const value = await task();
      const health = await this.recordSuccess(agentId);
      return { ok: true, executed: true, value, health };
    } catch (error) {
      const reason = toErrorMessage(error);
      const outcome = await this.recordFailure(agentId, taskPayload, reason);
      return {
        ok: false,
        executed: true,
        error: reason,
        dead_letter: outcome.dead_letter,
        health: outcome.health,
        circuit_opened: outcome.circuit_opened,
      };
    }
  }
}
