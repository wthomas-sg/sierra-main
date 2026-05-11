// Copyright Sierra

import { createAgent } from "@sierra/agent/base";
import {
    type AgentEvent,
    AbuseType,
    ActionTool,
    addAgentTags,
    info,
    jsx,
    useMemory,
    useRootStore,
} from "@sierra/agent";
import { ZendeskContactCenter } from "@sierra/lib/contact-center/zendesk";
import integrationsRegistry from "./integrations-registry";
import {
    ordersToCarouselAttachment,
    upcomingEventsToCarouselAttachment,
} from "./utils/carousel-utils";
import { type OrderDetailsData, buildOrderSummary } from "./utils/order-details-utils";
import { EmailEscalationTool } from "./tools/email-escalation-tool";
import { LiveTransferTool } from "./tools/live-transfer-tool";
import { IsWithinHoursTool } from "./tools/is-within-hours-tool";
import { EscalationSelectorTool } from "./tools/escalation-selector-tool";
import { EscalationEligibilityTool } from "./tools/escalation-eligibility-tool";
import { PhoneTransferTool } from "./tools/phone-transfer-tool";
import { TicketPriorityTool } from "./tools/ticket-priority-tool";
import { initRootStore, syncRootStoreFromMemory } from "./root-store";
import { resolveRequesterByTicketId } from "./zendesk/resolve-transfer-requester";

/**
 * Runs `fn` while monitoring conversation output for a survey event.
 * Survey events are suppressed when `shouldSuppress` returns true,
 * preventing CSAT from surfacing for transferred conversations.
 */
function interceptSurveyEvent(
    output: { send: (this: void, event: AgentEvent) => void },
    fn: () => void,
    shouldSuppress: () => boolean
): boolean {
    const origSend = output.send;
    let sent = false;
    output.send = (evt: AgentEvent) => {
        if (evt.type === "survey") {
            if (shouldSuppress()) {
                return;
            }
            sent = true;
        }
        origSend(evt);
    };
    try {
        fn();
    } finally {
        output.send = origSend;
    }
    return sent;
}

// To access a full base agent implementation, you can run `pnpm sierra eject`.
// This will prevent future BaseAgent updates from the SDK so is not recommended.
export default createAgent({
    config: {
        textConfig: {
            enabledEvents: ["inactivity"],
            inactivityTimeoutSeconds: 600,
        },
    },
    useCustomAbuseDetectionProps: () => ({
        abuseOverrides: {
            [AbuseType.OutOfBounds]: {
                maxAllowed: 3,
            },
            [AbuseType.PoliticalReligious]: {
                maxAllowed: 2,
            },
            [AbuseType.OtherCompany]: {
                maxAllowed: 2,
            },
            [AbuseType.PublicFigure]: {
                maxAllowed: 2,
            },
            [AbuseType.NamedIndividual]: {
                maxAllowed: 2,
            },
        },
    }),
    contactCenter: ({ conversation }) => {
        const emailVar = conversation.memory.variable("USER_EMAIL");
        const rawEmail = emailVar ? emailVar : undefined;
        const nameVar = conversation.memory.variable("USER_FIRST_NAME");
        const rawName = nameVar ? nameVar : undefined;
        return ZendeskContactCenter.fromEnv(
            conversation,
            {
                externalId:
                    rawEmail ??
                    ZendeskContactCenter.generateOrLoadZendeskUUID(conversation.state.rootStore),
                email: rawEmail,
                givenName: rawName,
            },
            undefined, // disableEndChatMessage
            () => {
                addAgentTags(["transfer:human-agent-joined"]);
            },
            ["sierra_chat_ends"], // endChatTicketTags
            ({ ticketId }) => {
                const userEmail =
                    conversation.memory.variable("USER_EMAIL") ??
                    conversation.memory.secret("USER_EMAIL");
                info(`onTicketUpdated: ticketId=${ticketId}, email=${userEmail ?? "(none)"}`);
                resolveRequesterByTicketId(ticketId, userEmail);
            }
        );
    },
    webhookExtractConversationID: ZendeskContactCenter.webhookExtractConversationID,
    onClientEvent: (props, next) => {
        const { conversation, event, contactCenter } = props;
        switch (event.type) {
            case "start": {
                initRootStore(conversation);
                next(props);
                break;
            }
            case "mcp-request": {
                if (event.request.method === "tools/call") {
                    const metaJwt = event.request.params.metadata?.["com.seatgeek/jwt-token"];
                    const bearer = event.request.params.authToken?.replace(/^Bearer\s+/i, "");
                    const jwt =
                        typeof metaJwt === "string" && metaJwt.length > 0 ? metaJwt : bearer;
                    if (jwt) {
                        conversation.memory.setSecret("JWT_TOKEN", jwt);
                    }
                }
                next(props);
                break;
            }
            case "message":
                if (contactCenter) {
                    contactCenter.sendMessage("user", event.message.content);
                    if ("attachments" in event.message && event.message.attachments?.length) {
                        event.message.attachments.forEach(attachment => {
                            if (attachment.type === "file") {
                                contactCenter.sendMessage("user", attachment.data.url);
                            }
                        });
                    }
                }
                if (
                    (conversation.state.rootStore.get()["CSAT_SENT"] ??
                        conversation.memory.secret("CSAT_SENT")) &&
                    // Defense-in-depth: never send the farewell or close the
                    // conversation while the fan is waiting for a transfer,
                    // mid-escalation, or already speaking with a human agent.
                    // Without this, a stale or racy CSAT_SENT (e.g. from a
                    // failed transfer that left the fan in queue) would solve
                    // the Zendesk ticket and force them to start over.
                    conversation.memory.secret("TRANSFER_INITIATED") === undefined &&
                    conversation.memory.secret("ESCALATION_IN_PROGRESS") === undefined &&
                    !conversation.info.hasHumanAgentJoined &&
                    !conversation.info.hasConversationEnded
                ) {
                    conversation.output.send({
                        type: "message",
                        message: {
                            role: "assistant",
                            content: "Thanks for chatting! Feel free to reach out anytime.",
                        },
                    });
                    conversation.output.send({
                        type: "complete",
                        reason: "CSAT collected",
                    });
                } else if (
                    !conversation.info.hasHumanAgentJoined &&
                    !conversation.info.hasConversationEnded
                ) {
                    const surveySent = interceptSurveyEvent(
                        conversation.output,
                        () => next(props),
                        () =>
                            !!(
                                conversation.memory.secret("TRANSFER_INITIATED") ??
                                conversation.memory.secret("ESCALATION_IN_PROGRESS") ??
                                conversation.memory.secret("CSAT_SENT")
                            )
                    );
                    if (surveySent) {
                        conversation.state.rootStore.update(prev => ({
                            ...prev,
                            CSAT_SENT: true,
                        }));
                        // Close the chat immediately after the SDK surfaces
                        // CSAT so the Zendesk ticket gets the configured
                        // `sierra_chat_ends` tag applied via
                        // ZendeskContactCenter.endChat() — without this the
                        // ticket sits open until either the fan replies (which
                        // would trigger the farewell+complete branch above) or
                        // the inactivity backstop fires, which is unreliable
                        // for headless/webhook conversations. The fan can
                        // still respond to the CSAT survey after this — survey
                        // responses go to Zendesk Guide and don't depend on
                        // the chat session being open.
                        conversation.output.send({
                            type: "complete",
                            reason: "CSAT collected",
                        });
                    }
                }
                break;
            case "request-complete":
                if (
                    conversation.memory.secret("TRANSFER_INITIATED") &&
                    !conversation.info.hasHumanAgentJoined
                ) {
                    addAgentTags(["transfer:user-abandoned"]);
                }
                conversation.output.send({ type: "complete", reason: "Requested" });
                break;
            case "inactivity":
                if (
                    conversation.memory.secret("TRANSFER_INITIATED") !== undefined ||
                    conversation.memory.secret("ESCALATION_IN_PROGRESS") !== undefined ||
                    conversation.memory.secret("CSAT_SENT") !== undefined ||
                    !!conversation.state.rootStore.get()["CSAT_SENT"] ||
                    conversation.info.hasHumanAgentJoined ||
                    conversation.info.hasConversationEnded
                ) {
                    break;
                }
                conversation.output.send({ type: "survey" });
                conversation.state.rootStore.update(prev => ({
                    ...prev,
                    CSAT_SENT: true,
                }));
                // Close the chat immediately after surfacing CSAT so the
                // Zendesk ticket gets the configured `sierra_chat_ends` tag
                // applied via ZendeskContactCenter.endChat(). Without this,
                // a fan who walks away after the survey leaves the ticket
                // hanging until Zendesk's auto-release fires.
                conversation.output.send({
                    type: "complete",
                    reason: "Inactivity CSAT sent",
                });
                break;
            default:
                next(props);
                break;
        }
    },
    useCustomGoalAgentProps: () => ({
        transferToolProps: "none" as const,
    }),
    useAdditionalGoalAgentChildren: () => {
        const memory = useMemory();
        const [rootStore, setRootStore] = useRootStore();
        syncRootStoreFromMemory(memory, rootStore, setRootStore);

        return (
            <>
                <ActionTool
                    name="DisplayOrdersCarousel"
                    mcpConfig={{ mayGenerateAttachments: true }}
                    description="Display a visual carousel of the user's previously-fetched orders. Only call this when the fan's issue is specifically about an order or event and orders have already been fetched. Do NOT call this during escalation or live agent requests unless the fan has explicitly asked about a specific order. IMPORTANT: Always re-call this tool when the fan wants to see another order, go back to their orders, or pick a different ticket — the carousel must be re-rendered each time. No parameters needed — orders are loaded automatically."
                    params={{}}
                    func={(_params, controls) => {
                        const raw = memory.secret("ORDERS_DATA");
                        if (!raw) {
                            return controls.result({
                                data: { success: false, ordersDisplayed: 0 },
                                instructions:
                                    "No orders found in memory. Fetch orders first using the GetOrders tool, then call this tool again.",
                            });
                        }

                        const orders = JSON.parse(raw) as {
                            EventImageURL: string;
                            EventTitle: string;
                            EventDate: string;
                            orderID: string;
                            quantity: number;
                        }[];

                        if (orders.length === 0) {
                            return controls.result({
                                data: { success: false, ordersDisplayed: 0 },
                                instructions: "The user has no orders to display.",
                            });
                        }

                        info(`Displaying ${orders.length} orders in carousel`);

                        return controls.result({
                            data: {
                                success: true,
                                ordersDisplayed: orders.length,
                            },
                            instructions: `Displayed ${orders.length} order(s) in a visual carousel that the customer can see and scroll through. Do NOT list or repeat event names, dates, or ticket counts — the carousel already shows all of that. Keep your response short and natural: acknowledge you pulled up their orders and ask which event they want to know more about. If the fan later wants to see another order or go back to their orders, call DisplayOrdersCarousel again — the carousel is not persistent and must be re-rendered.`,
                            attachments: {
                                id: "DisplayOrdersCarousel",
                                description:
                                    "Order carousel showing event images, dates, and ticket counts",
                                data: [
                                    {
                                        type: "custom",
                                        data: ordersToCarouselAttachment(orders),
                                    },
                                ],
                            },
                        });
                    }}
                />
                <ActionTool
                    name="DisplayUpcomingEventsCarousel"
                    mcpConfig={{ mayGenerateAttachments: true }}
                    description="Display a visual carousel of the user's upcoming events. Call this after listing upcoming events to render them as an interactive carousel. No parameters needed — events are loaded automatically."
                    params={{}}
                    func={(_params, controls) => {
                        const raw = memory.secret("UPCOMING_EVENTS_DATA");
                        if (!raw) {
                            return controls.result({
                                data: { success: false, eventsDisplayed: 0 },
                                instructions:
                                    "No upcoming events found in memory. Fetch events first using the ListUsersUpcomingEvents tool, then call this tool again.",
                            });
                        }

                        const events = JSON.parse(raw) as {
                            EventImageURL: string;
                            EventTitle: string;
                            Event_Datetime_Local: string;
                            eventID: number;
                            orderID: string;
                            qty_sellable: number;
                            qty_transferable: number;
                        }[];

                        if (events.length === 0) {
                            return controls.result({
                                data: { success: false, eventsDisplayed: 0 },
                                instructions: "The user has no upcoming events to display.",
                            });
                        }

                        info(`Displaying ${events.length} upcoming events in carousel`);

                        return controls.result({
                            data: {
                                success: true,
                                eventsDisplayed: events.length,
                            },
                            instructions: `Displayed ${events.length} upcoming event(s) in a visual carousel that the customer can see and scroll through. Do NOT list or repeat event names, dates, or ticket details — the carousel already shows all of that. Keep your response short and natural: acknowledge you pulled up their upcoming events and ask which one they need help with.`,
                            attachments: {
                                id: "DisplayUpcomingEventsCarousel",
                                description:
                                    "Upcoming events carousel showing event images, dates, and ticket actionability",
                                data: [
                                    {
                                        type: "custom",
                                        data: upcomingEventsToCarouselAttachment(events),
                                    },
                                ],
                            },
                        });
                    }}
                />
                <ActionTool
                    name="ShowOrderDetails"
                    mcpConfig={{ mayGenerateAttachments: true }}
                    description="Display the previously-fetched order details to the customer, including a clickable 'View tickets' button if a ticket link is available. Call this immediately after GetOrderDetails — no parameters needed."
                    params={{}}
                    func={(_params, controls) => {
                        const data = rootStore["orderDetails"] as OrderDetailsData | undefined;
                        if (!data) {
                            return controls.result({
                                data: { success: false },
                                instructions:
                                    "No order details found. Call GetOrderDetails first, then call this tool again.",
                            });
                        }

                        const ticketUrl = data.Mobile_Transfer_URL;

                        return controls.result({
                            data: { success: true, orderDetails: data },
                            instructions: buildOrderSummary(data, ticketUrl),
                            attachments: ticketUrl
                                ? {
                                      id: "ShowOrderDetails",
                                      description: "A button linking to the customer's tickets",
                                      data: [
                                          {
                                              type: "custom" as const,
                                              data: {
                                                  type: "ticket-link" as const,
                                                  url: ticketUrl,
                                                  label: "View tickets",
                                              },
                                          },
                                      ],
                                  }
                                : undefined,
                        });
                    }}
                />
            </>
        );
    },

    useTools: () => [
        EscalationEligibilityTool,
        EmailEscalationTool,
        LiveTransferTool,
        IsWithinHoursTool,
        EscalationSelectorTool,
        PhoneTransferTool,
        TicketPriorityTool,
    ],

    integrationsRegistry,
});
