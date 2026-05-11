// Copyright Sierra

import { toolParam, error, info, agentInfoDetails, warn, addAgentTags } from "@sierra/agent";
import { resolveAndTagEventWithin48hr } from "../utils/resolve-event-48hr";
import { enforceEscalationGate } from "../utils/escalation-gate";
import { tools } from "../integration-types";
import { ticket } from "@sierra/lib/contact-center/zendesk";
import { buildEmailTicket } from "../zendesk/build-email-ticket";

export const EmailEscalationTool = tools.registerTool({
    name: "EmailEscalation",
    noCodeId: "EmailEscalation",
    type: "action",
    description:
        "Create a Zendesk support ticket for email-based follow-up. Use this when escalation conditions require an email ticket rather than a live chat transfer. The customer's email is required — for logged-in users it is loaded automatically; for non-logged-in users, collect it first. IMPORTANT: For non-logged-in users, you MUST ask 'Is your event within 48 hours?' and pass the answer as event_within_48_hours BEFORE calling this tool. Do NOT call this tool for non-logged-in users without event_within_48_hours. CRITICAL: event_within_48_hours must reflect the customer's answer to 'Is your event within 48 hours?', NOT their response to any other question (e.g. 'any additional info?'). If the customer previously confirmed 'yes', always pass 'yes'. CRITICAL: Do not promise the customer a support ticket, escalation, or ticket number in your response until this tool has completed successfully — the tool is what actually creates the ticket, not your message text.",
    params: {
        customer_desc: toolParam.string(
            "A concise summary of the customer's issue: what happened and what they have already tried"
        ),
        customer_provided_email: toolParam.string(
            "The email address provided by the customer (only when user is not logged in)",
            { optional: true }
        ),
        issue_type: toolParam.string(
            "The category of the issue for routing (e.g., 'Help Accessing Tickets', 'Sell or transfer tickets', 'Something else', 'Other Help with Existing Order', 'Placing a new order')",
            { optional: true }
        ),
        flow_name: toolParam.string(
            "Optional label for the conversation flow (e.g. 'fulfillment', 'selling-and-transferring'). Omit if unknown.",
            { optional: true }
        ),
        event_within_48_hours: toolParam.string(
            "Whether the event is within 48 hours ('yes' or 'no'). For non-logged-in users without order details, you MUST first ask the customer 'Is your event within 48 hours?' and pass their answer here. CRITICAL: this MUST reflect the customer's answer to that specific question, NOT their response to any other question (e.g. 'do you want email support?'). For logged-in users or after order details have been retrieved, the tool resolves this authoritatively from memory and ignores any value passed here, so the parameter is optional in that case.",
            { optional: true }
        ),
    },
    func: (ctx, params, controls) => {
        const memory = ctx.memory;
        const conversationInfo = ctx.conversationInfo;

        const blocked = enforceEscalationGate(
            memory,
            "EmailEscalation",
            params.flow_name,
            controls
        );
        if (blocked) {
            return blocked;
        }

        const isLoggedIn = !!memory.secret("JWT_TOKEN");
        const hasOrderData = !!memory.secret("ORDER_DETAILS_DATA");

        const eventWithin48Hours = resolveAndTagEventWithin48hr(
            memory,
            "EmailEscalation",
            params.event_within_48_hours
        );

        if (!isLoggedIn && !hasOrderData && !eventWithin48Hours) {
            info("EmailEscalation: blocked — unauthenticated user without event_within_48_hours");
            addAgentTags(["escalation-blocked:missing-event-timing"], { omitPresent: true });
            return controls.result({
                data: { success: false },
                instructions:
                    "Cannot proceed with escalation: the customer is not logged in and you have not confirmed whether their event is within 48 hours. Ask the customer: 'Is your event within 48 hours?' Then call EmailEscalation again with event_within_48_hours set to 'yes' or 'no'.",
            });
        }

        const userEmail = memory.variable("USER_EMAIL") ?? memory.secret("USER_EMAIL");
        const requesterEmail =
            (userEmail !== "" ? userEmail : undefined) ?? params.customer_provided_email;
        const orderId = memory.secret("ORDER_DETAILS_ORDER_ID");
        const userId = memory.secret("USER_ID");

        let priority: string | undefined;
        const cachedPriority = memory.secret("TICKET_PRIORITY");
        if (cachedPriority) {
            priority = cachedPriority === "high" ? "high" : undefined;
            info(`EmailEscalation: using cached priority=${cachedPriority}`);
            addAgentTags([`escalation-priority:${cachedPriority}`], { omitPresent: true });
        } else if (requesterEmail) {
            try {
                info(
                    `EmailEscalation: checking priority for email=${requesterEmail}, orderID=${orderId ?? ""}, userID=${userId ?? ""}`
                );
                const result = ctx.apis.workato
                    .getTicketPriority({
                        email: requesterEmail,
                        orderID: orderId ?? "",
                        userID: userId ?? "",
                    })
                    .get();
                info(`EmailEscalation: priority result: ${JSON.stringify(result)}`);
                if (result.priority.toLowerCase() === "high") {
                    priority = "high";
                    info("EmailEscalation: setting ticket priority to high");
                }
                addAgentTags([`escalation-priority:${result.priority.toLowerCase() || "normal"}`], {
                    omitPresent: true,
                });
            } catch (e) {
                warn(`EmailEscalation: priority check failed: ${String(e)}`);
                addAgentTags(["escalation-priority:normal"], { omitPresent: true });
            }
        } else {
            info("EmailEscalation: skipping priority check — no requester email available");
        }

        const chatTranscript =
            ctx.conversation
                .filter(msg => msg.role === "user" || msg.role === "assistant")
                .map(msg => `[${msg.role.toUpperCase()}] ${msg.content}`)
                .join("\n") || undefined;

        const payload = buildEmailTicket(memory, conversationInfo.id, {
            customer_desc: params.customer_desc,
            customer_provided_email: params.customer_provided_email ?? undefined,
            issue_type: params.issue_type ?? undefined,
            flow_name: params.flow_name ?? undefined,
            priority,
            chatTranscript,
            event_within_48_hours: eventWithin48Hours,
        });

        if ("error" in payload) {
            addAgentTags(["escalation-blocked:missing-email"], { omitPresent: true });
            return controls.result({
                data: { success: false },
                instructions: payload.error,
            });
        }

        agentInfoDetails(
            `> EmailEscalation: Zendesk payload (priority=${priority ?? "none"}) »`,
            payload
        );

        const output = ctx.output;

        try {
            const zendeskAPI = new ticket.ZendeskProductionAPI();
            const result = zendeskAPI.createTicket(payload);

            if (ticket.isZendeskAPIError(result)) {
                error(`EmailEscalation: Zendesk API error ${result.code}: ${result.message}`);
                addAgentTags(["escalation-failed:zendesk-api-error"], { omitPresent: true });
                return controls.result({
                    data: { success: false },
                    instructions:
                        "Failed to create the support ticket. Apologize and ask the customer to try again or contact support directly.",
                });
            }

            addAgentTags(["transfer", "transfer:email"], { omitPresent: true });
            info(`EmailEscalation: created ticket ${result.ticket.id}`);
            memory.setSecret("CSAT_SENT", "true");
            output.send({ type: "complete", reason: "Email escalation" });

            return controls.result({
                data: { success: true, ticketId: result.ticket.id },
                instructions:
                    "A support ticket has been created successfully. Let the customer know that the SeatGeek support team will follow up with them via email. Do NOT share the ticket ID. The chat will close after this message — do NOT ask any follow-up questions or continue the conversation.",
            });
        } catch (e) {
            error(`EmailEscalation: unexpected error: ${String(e)}`);
            addAgentTags(["escalation-failed:unexpected-error"], { omitPresent: true });
            return controls.result({
                data: { success: false },
                instructions:
                    "Failed to create the support ticket due to an unexpected error. Apologize and ask the customer to try again or contact support directly.",
            });
        }
    },
});
