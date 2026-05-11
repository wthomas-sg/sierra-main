// Copyright Sierra

import { toolParam, info, warn, addAgentTags } from "@sierra/agent";
import { tools } from "../integration-types";
import { ticketPriorityArgsFromMemory } from "../integrations/workato/ticket-priority-args";

export const TicketPriorityTool = tools.registerTool({
    name: "GetTicketPriority",
    noCodeId: "GetTicketPriority",
    type: "lookup",
    description:
        "Check the priority level of a customer's support ticket. user_email is required (use session email when the fan is logged in). orderID and userID are optional and fall back to session memory when omitted. Returns a priority level (e.g. 'high') that determines which escalation options to offer.",
    params: {
        user_email: toolParam.string(
            "Customer email for the Workato priority lookup. Always pass this parameter: when the fan is logged in, use the email from the session (USER_EMAIL); when not logged in, use the email the customer gave you."
        ),
        orderID: toolParam.string(
            "Order ID when known. Omit to use ORDER_DETAILS_ORDER_ID from session memory if set.",
            { optional: true }
        ),
        userID: toolParam.string(
            "User ID when known. Omit to use USER_ID from session memory if set. Only sent to Workato when an order ID is also available (session or param).",
            { optional: true }
        ),
    },
    func: (ctx, params, controls) => {
        const memory = ctx.memory;
        const userEmailParam = params.user_email.trim();
        const userEmailMemory = memory.variable("USER_EMAIL") ?? memory.secret("USER_EMAIL");
        const emailFromMemory = userEmailMemory !== "" ? userEmailMemory : undefined;
        const requesterEmail = userEmailParam !== "" ? userEmailParam : emailFromMemory;

        if (!requesterEmail) {
            info("GetTicketPriority: blocked — no email available");
            return controls.result({
                data: { success: false },
                instructions:
                    "Cannot check ticket priority: user_email is required. Pass the customer's email (or the session email when logged in). If you do not have an email, ask the customer, then call GetTicketPriority again with user_email set.",
            });
        }

        try {
            const orderTrim = (params.orderID ?? "").trim();
            const orderParam = orderTrim === "" ? undefined : orderTrim;
            const userTrim = (params.userID ?? "").trim();
            const userParam = userTrim === "" ? undefined : userTrim;
            const workatoArgs = ticketPriorityArgsFromMemory(memory, requesterEmail, {
                orderID: orderParam,
                userID: userParam,
            });
            info(
                `GetTicketPriority: resolved args email set, orderID=${workatoArgs.orderID ? "set" : "empty"}, userID=${workatoArgs.userID ? "set" : "empty"}; see getTicketPriority: logs for POST body`
            );
            const result = ctx.apis.workato
                .getTicketPriority({
                    email: workatoArgs.email,
                    orderID: workatoArgs.orderID ?? "",
                    userID: workatoArgs.userID ?? "",
                })
                .get();
            info(`GetTicketPriority: priority result: ${JSON.stringify(result)}`);

            const priority = result.priority.toLowerCase() || "normal";
            memory.setSecret("TICKET_PRIORITY", priority);
            addAgentTags([`escalation-priority:${priority}`], { omitPresent: true });

            return controls.result({
                data: { success: true, priority },
                instructions:
                    priority === "high"
                        ? "This customer has HIGH priority. Proceed with the escalation flow — the priority has been recorded and will be included on any ticket created."
                        : "This customer has normal priority. Proceed with the escalation flow — the priority has been recorded.",
            });
        } catch (e) {
            warn(`GetTicketPriority: priority check failed: ${String(e)}`);
            memory.setSecret("TICKET_PRIORITY", "normal");
            addAgentTags(["escalation-priority:normal"], { omitPresent: true });

            return controls.result({
                data: { success: true, priority: "normal" },
                instructions:
                    "Could not determine ticket priority — defaulting to normal. Proceed with the escalation flow.",
            });
        }
    },
});
