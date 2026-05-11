// Copyright Sierra

import { toolParam, info, agentInfoDetails, warn, addAgentTags, prereq } from "@sierra/agent";
import { resolveAndTagEventWithin48hr } from "../utils/resolve-event-48hr";
import { tools } from "../integration-types";
import { buildTransferData } from "../zendesk/build-transfer-data";
import { resolveRequesterByExternalId } from "../zendesk/resolve-transfer-requester";

export const LiveTransferTool = tools.registerTool({
    name: "LiveTransfer",
    noCodeId: "LiveTransfer",
    type: "action",
    prerequisites: prereq.toolCall("SelectEscalationType", []),
    description:
        "Transfer the customer to a live support agent via Zendesk Sunshine. Use this when the customer needs real-time help from a human agent. The transfer includes all relevant context (order details, customer info, issue summary). Always include issue_type and flow_name when available. CRITICAL: Do not promise the customer a transfer, escalation, or ticket number in your response until this tool has completed successfully — the tool is what actually performs the transfer, not your message text.",
    params: {
        customer_desc: toolParam.string(
            "A concise summary of the customer's issue: what happened and what they have already tried"
        ),
        customer_provided_email: toolParam.string(
            "The email address provided by the customer (only when user is not logged in)",
            { optional: true }
        ),
        order_number_user_entered: toolParam.string(
            "The order number provided by the customer (only when user is not logged in)",
            { optional: true }
        ),
        issue_type: toolParam.string(
            "The category of the customer's issue, e.g. 'Help accessing my tickets', 'Selling or transferring tickets', 'Help with my account', 'Help with an existing order', 'Placing a new order', or 'Something else'",
            { optional: true }
        ),
        flow_name: toolParam.string(
            "Optional label for the conversation flow (e.g. 'fulfillment', 'selling-and-transferring'). Omit if unknown.",
            { optional: true }
        ),
        event_within_48_hours: toolParam.string(
            "Whether the event is within 48 hours ('yes' or 'no'). For non-logged-in users without order details, you MUST first ask the customer 'Is your event within 48 hours?' and pass their answer here. CRITICAL: this MUST reflect the customer's answer to that specific question, NOT their response to any other question (e.g. 'do you want to talk to an agent?'). For logged-in users or after order details have been retrieved, the tool resolves this authoritatively from memory and ignores any value passed here, so the parameter is optional in that case.",
            { optional: true }
        ),
    },
    func: (ctx, params, controls) => {
        const memory = ctx.memory;
        const conversationInfo = ctx.conversationInfo;
        const output = ctx.output;
        const isLoggedIn = !!memory.secret("JWT_TOKEN");
        const hasOrderData = !!memory.secret("ORDER_DETAILS_DATA");

        const eventWithin48Hours = resolveAndTagEventWithin48hr(
            memory,
            "LiveTransfer",
            params.event_within_48_hours
        );

        if (!isLoggedIn && !hasOrderData && !eventWithin48Hours) {
            info("LiveTransfer: blocked — unauthenticated user without event_within_48_hours");
            addAgentTags(["escalation-blocked:missing-event-timing"], { omitPresent: true });
            return controls.result({
                data: { success: false },
                instructions:
                    "Cannot proceed with transfer: the customer is not logged in and you have not confirmed whether their event is within 48 hours. Ask the customer: 'Is your event within 48 hours?' Then call LiveTransfer again with event_within_48_hours set to 'yes' or 'no'.",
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
            info(`LiveTransfer: using cached priority=${cachedPriority}`);
            addAgentTags([`escalation-priority:${cachedPriority}`], { omitPresent: true });
        } else if (requesterEmail) {
            try {
                info(
                    `LiveTransfer: checking priority for email=${requesterEmail}, orderID=${orderId ?? ""}, userID=${userId ?? ""}`
                );
                const result = ctx.apis.workato
                    .getTicketPriority({
                        email: requesterEmail,
                        orderID: orderId ?? "",
                        userID: userId ?? "",
                    })
                    .get();
                info(`LiveTransfer: priority result: ${JSON.stringify(result)}`);
                if (result.priority.toLowerCase() === "high") {
                    priority = "high";
                    info("LiveTransfer: setting ticket priority to high");
                }
                addAgentTags([`escalation-priority:${result.priority.toLowerCase() || "normal"}`], {
                    omitPresent: true,
                });
            } catch (e) {
                warn(`LiveTransfer: priority check failed: ${String(e)}`);
                addAgentTags(["escalation-priority:normal"], { omitPresent: true });
            }
        } else {
            info("LiveTransfer: skipping priority check — no requester email available");
        }

        const transferData = buildTransferData(memory, conversationInfo.id, {
            customer_desc: params.customer_desc,
            customer_provided_email: params.customer_provided_email ?? undefined,
            order_number_user_entered: params.order_number_user_entered ?? undefined,
            issue_type: params.issue_type ?? undefined,
            flow_name: params.flow_name ?? undefined,
            priority,
            event_within_48_hours: eventWithin48Hours,
        });

        agentInfoDetails(
            `> LiveTransfer: Zendesk payload (priority=${priority ?? "none"}) »`,
            transferData
        );

        addAgentTags(["transfer", "transfer:live-agent"], { omitPresent: true });
        ctx.memory.setSecret("TRANSFER_INITIATED", "true");

        controls.legalVerbatim(
            {
                content: "Got it! An agent will be jumping in right away to help out.",
            },
            true,
            {
                fn: () => {
                    output.send({
                        type: "transfer",
                        isSync: true,
                        data: {
                            zendeskTags: transferData.zendeskTags,
                            zendeskTicketJsonFields: transferData.zendeskTicketJsonFields,
                            ...(transferData.zendeskSystemFields && {
                                zendeskSystemFields: transferData.zendeskSystemFields,
                            }),
                        },
                    });
                },
                waitForPlayback: true,
            }
        );

        const externalId = memory.secret("ZENDESK_EXTERNAL_ID");
        if (externalId) {
            resolveRequesterByExternalId(externalId, requesterEmail ?? undefined);
        } else {
            info(
                "LiveTransfer: no ZENDESK_EXTERNAL_ID in memory — skipping inline requester fix, webhook will handle it"
            );
        }

        return "Transfer Initiated";
    },
});
