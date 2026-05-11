// Copyright Sierra

import { type Memory, info, addAgentTags } from "@sierra/agent";

const AFFIRMATIVE_VALUES = new Set(["yes", "y", "true", "yeah"]);

/**
 * Resolves event_within_48_hours from memory (sticky "yes" / authoritative from
 * order data) or the LLM-provided parameter, persists the result, and emits an
 * agent tag.
 *
 * Resolution order:
 *   1. Stored "yes" wins over everything (customer-confirmed urgency sticks).
 *   2. When order details have been retrieved, the stored value is computed
 *      from the actual event date and is authoritative — an LLM-provided
 *      param (which may be hallucinated for a customer who was never asked)
 *      cannot flip it.
 *   3. Otherwise the LLM-provided param is used, falling back to whatever is
 *      already in memory.
 *
 * Non-canonical affirmative values (e.g. "y", "true", "yeah") are normalized
 * to "yes"; everything else becomes "no". Once "yes" is confirmed, the value
 * is locked and subsequent calls cannot flip it.
 */
export function resolveAndTagEventWithin48hr(
    memory: Memory,
    toolName: string,
    paramValue: string | null | undefined
): string | undefined {
    const stored = memory.secret("EVENT_WITHIN_48HR");
    const hasOrderData = !!memory.secret("ORDER_DETAILS_DATA");
    const trimmed = paramValue?.toLowerCase().trim();
    const normalizedParam =
        trimmed === undefined || trimmed === ""
            ? undefined
            : AFFIRMATIVE_VALUES.has(trimmed)
              ? "yes"
              : "no";
    const resolved =
        stored === "yes"
            ? "yes"
            : hasOrderData && stored !== undefined
              ? stored
              : (normalizedParam ?? stored ?? undefined);

    if (resolved && resolved !== stored) {
        memory.setSecret("EVENT_WITHIN_48HR", resolved);
    }
    if (normalizedParam !== undefined && normalizedParam !== resolved) {
        info(
            `${toolName}: overrode event_within_48_hours param="${paramValue}" with memory="${resolved}"`
        );
    } else if (normalizedParam === undefined && resolved) {
        info(`${toolName}: using stored event_within_48_hours="${resolved}" from memory`);
    }

    if (resolved) {
        addAgentTags([`event-within-48hr:${resolved}`], { omitPresent: true });
    }

    return resolved;
}
