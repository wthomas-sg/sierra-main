// Copyright Sierra

import { info, addAgentTags, type Memory, type ToolControls, type ToolResult } from "@sierra/agent";

/**
 * `flow_name` tool-param values that authorize a transfer tool to run
 * without first calling `SelectEscalationType`.
 *
 * Each entry must correspond to a no-code journey whose workflow
 * deterministically routes to a single escalation channel and skips the
 * router's eligibility/priority checks by design.
 *
 * IMPORTANT: This list gates a security-relevant control. Adding an entry
 * is a one-line PR that needs reviewer awareness.
 *
 * Caveat on tamper-resistance: `flow_name` is supplied by the LLM as a
 * tool-call argument, so a sufficiently mis-classified or prompt-injected
 * conversation could fabricate a value that lands in this allowlist. In
 * practice the model only emits these values inside the matching journey
 * context. If we need stronger guarantees later, layer a journey-set
 * memory secret on top of this check.
 */
export const DIRECT_ESCALATION_FLOW_NAMES = new Set<string>([
    "cancelled-event-refund", // Cancelled Event Refund Qualification journey
]);

/** Memory secret set by `SelectEscalationType` after a successful run. */
export const ESCALATION_TYPE_SELECTED_KEY = "ESCALATION_TYPE_SELECTED";

export type EscalationGateOutcome =
    | { allowed: true; reason: "selector" | "direct-flow"; flowName?: string }
    | { allowed: false; reason: "missing-selector"; flowName?: string };

/**
 * Determines whether a transfer tool (EmailEscalation, LiveTransfer,
 * PhoneTransfer) is allowed to run.
 *
 * Allows the call if either:
 *   (a) `SelectEscalationType` has set `ESCALATION_TYPE_SELECTED` in memory
 *       (the standard router path: CheckEscalationEligibility →
 *       SelectEscalationType → transfer tool), OR
 *   (b) the caller passed a `flow_name` value in the direct-escalation
 *       allowlist (a no-code journey that skips the router by design).
 */
export function checkEscalationGate(
    memory: Memory,
    flowName: string | null | undefined
): EscalationGateOutcome {
    const normalizedFlow = flowName ?? undefined;
    const selectorRan = memory.secret(ESCALATION_TYPE_SELECTED_KEY) === "true";

    if (selectorRan) {
        return { allowed: true, reason: "selector", flowName: normalizedFlow };
    }
    if (normalizedFlow && DIRECT_ESCALATION_FLOW_NAMES.has(normalizedFlow)) {
        return { allowed: true, reason: "direct-flow", flowName: normalizedFlow };
    }
    return { allowed: false, reason: "missing-selector", flowName: normalizedFlow };
}

/**
 * Standard runtime gate for transfer tools. Returns either `null` (the
 * tool may proceed) or a blocking `controls.result(...)` to return
 * directly from the tool's `func`.
 *
 * The blocking result is intentionally worded to discourage the model
 * from claiming the transfer succeeded — that hallucination pattern was
 * the actual user-visible failure when the original `prereq.toolCall`
 * gate fired (the agent told the fan "you're all set" while no Zendesk
 * ticket was ever created).
 */
export function enforceEscalationGate(
    memory: Memory,
    toolName: string,
    flowName: string | null | undefined,
    controls: ToolControls
): ToolResult | null {
    const gate = checkEscalationGate(memory, flowName);

    if (gate.allowed) {
        if (gate.reason === "direct-flow") {
            info(`${toolName}: direct-flow path accepted for flow_name="${gate.flowName ?? ""}"`);
            addAgentTags([`escalation-path:direct-${gate.flowName ?? "unknown"}`], {
                omitPresent: true,
            });
        }
        return null;
    }

    info(
        `${toolName}: blocked — no SelectEscalationType call and flow_name="${
            gate.flowName ?? "(unset)"
        }" is not in the direct-escalation allowlist`
    );
    addAgentTags(["escalation-blocked:missing-selector"], { omitPresent: true });

    return controls.result({
        data: { success: false },
        instructions:
            `${toolName} could not be performed: the customer has not been routed through the escalation flow. ` +
            `DO NOT tell the customer their request was submitted, escalated, transferred, or that a support ticket was created — none of those things happened. ` +
            `Apologize briefly, then call CheckEscalationEligibility followed by SelectEscalationType (with the appropriate options) before retrying.`,
    });
}
