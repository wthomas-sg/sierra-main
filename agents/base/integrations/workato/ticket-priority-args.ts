// Copyright Sierra

import type { Memory } from "@sierra/agent";

function trimSecret(memory: Memory, key: string): string | undefined {
    const v = memory.secret(key);
    if (typeof v !== "string") {
        return undefined;
    }
    const t = v.trim();
    return t.length > 0 ? t : undefined;
}

export type TicketPriorityToolOverrides = {
    orderID?: string;
    userID?: string;
};

/**
 * Builds Workato getTicketPriority arguments. Email is always set.
 * userID is only included when orderID is present (matches Workato client behavior).
 * Tool-provided values win over memory when non-empty.
 */
export function ticketPriorityArgsFromMemory(
    memory: Memory,
    email: string,
    toolOverrides?: TicketPriorityToolOverrides
): { email: string; orderID?: string; userID?: string } {
    const orderFromMemory = trimSecret(memory, "ORDER_DETAILS_ORDER_ID");
    const userFromMemory = trimSecret(memory, "USER_ID");
    const orderFromTool = toolOverrides?.orderID?.trim();
    const userFromTool = toolOverrides?.userID?.trim();
    const orderID = [orderFromTool, orderFromMemory].find(s => s !== undefined && s !== "");
    const userID = [userFromTool, userFromMemory].find(s => s !== undefined && s !== "");
    const args: { email: string; orderID?: string; userID?: string } = { email };
    if (orderID) {
        args.orderID = orderID;
        if (userID) {
            args.userID = userID;
        }
    }
    return args;
}
