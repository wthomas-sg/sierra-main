// Copyright Sierra

import {
    makeFunction,
    fetch,
    Future,
    resolveEnvironment,
    decryptContentSecret,
    agentInfoDetails,
    type OutputNoStream,
    type Memory,
} from "@sierra/agent";
import type { WorkatoConfig } from "./types";

type Ctx = { settings: WorkatoConfig; output: OutputNoStream; memory: Memory };
type WorkatoOrderDetailsResponse = {
    statusCode: number;
    data: {
        In_Hand_Date: string;
        Qty: number;
        FulfillmentStatus: string;
        DeliveryMethod: string;
        message: string;
        Mobile_Transfer_URL: string;
        Event_within_24hr: boolean;
        CustomerName: string;
        EventPassed: boolean;
        SellerContact: string;
        SellerOrderID: string;
        TicketSection: string;
        TicketRow: string;
        Get_Order_Details_Event_Name: string;
        EventDateTime: string;
        market_id: string;
        ticket_qty: string;
        Home_team_name: string;
        VenueName: string;
        fulfillment: {
            primary_provider: string;
            in_hand_date: string;
            delivery_method: string;
        };
        Event_within_48hr: boolean;
        is_resale_eligible: boolean;
        Integrated_provider: string;
        Mobile_Transfer_Type: string;
        userID: string;
        eventID: string;
    };
    requestParameters: {
        orderID: string;
        userID: string;
    };
};

export const getOrderDetails = makeFunction({
    description:
        "Fetch details about a single order by orderID. If the response has success=true, you MUST call ShowOrderDetails immediately after to display the results. If success=false, follow the instructions in the message and do NOT call ShowOrderDetails.",
    params: {
        orderID: {
            type: "string",
            description: "The unique order identifier (e.g. '6P2-RDL6KL2').",
        },
    },
    output: {
        type: "future",
        result: {
            type: "object",
            description:
                "A minimal status response. When success=true, the full order details are stored in memory — call ShowOrderDetails to display them. When success=false, follow the instructions in the message and do NOT call ShowOrderDetails.",
            properties: {
                success: { type: "boolean", description: "Whether the order details were fetched" },
                message: {
                    type: "string",
                    description:
                        "Next-step instructions — directs you to call ShowOrderDetails on success, or explains the error and what to do (and not do) on failure.",
                },
            },
        },
    },
    func: (ctx: Ctx, params) => {
        const creds = resolveEnvironment(ctx.settings).credentials;
        if (!creds?.apiToken) {
            throw new Error("Workato API token is not configured");
        }
        if (!creds.baseUrl) {
            throw new Error("Workato base URL is not configured");
        }
        const apiToken = decryptContentSecret(creds.apiToken.encryptedValue);
        const jwt = ctx.memory.secret("JWT_TOKEN");
        if (!jwt) {
            return Future.resolve({
                success: false,
                message: "User is not authenticated. Cannot fetch order details.",
            });
        }

        // Clears all order-derived state so a failed lookup can't bleed into
        // downstream tools — escalation-eligibility-tool reads EVENT_WITHIN_24HR
        // to bypass the speedbump, and build-transfer-data populates ~10
        // Zendesk fields from ORDER_DETAILS_DATA. Stale values from a prior
        // successful lookup must not survive a subsequent error.
        const clearStaleOrderState = () => {
            ctx.memory.setSecret("ORDER_DETAILS_DATA", "");
            ctx.memory.setSecret("ORDER_DETAILS_ORDER_ID", "");
            ctx.memory.setSecret("EVENT_WITHIN_24HR", "");
            ctx.memory.setSecret("EVENT_WITHIN_48HR", "");
        };

        return fetch
            .json<WorkatoOrderDetailsResponse>(`${creds.baseUrl}/orders/${params.orderID}`, {
                method: "GET",
                headers: {
                    "Content-Type": "application/json",
                    "api-token": apiToken,
                    signedJWT: jwt,
                },
                timeout: 15,
            })
            .map(response => {
                agentInfoDetails("getOrderDetails response", {
                    status: response.status,
                    body: response.body ?? null,
                });

                if (response.status === 404) {
                    clearStaleOrderState();
                    const ordersAlreadyFetched = !!ctx.memory.secret("ORDERS_DATA");
                    const carouselStep = ordersAlreadyFetched
                        ? "Call DisplayOrdersCarousel now"
                        : "Call GetOrders, then DisplayOrdersCarousel";
                    return {
                        success: false,
                        message: `Order ${params.orderID} was not found on the currently logged-in user's account — most likely a mistyped or wrong order number. Do NOT call ShowOrderDetails and do NOT make assumptions about delivery timing or ticket availability. ${carouselStep} so the customer can pick the correct order visually. If the customer's correct order does not appear in the carousel, then it is on a different SeatGeek account and they need to log in with that account.`,
                    };
                }

                if (response.status === 401) {
                    clearStaleOrderState();
                    return {
                        success: false,
                        message:
                            "The user's session timed out mid-conversation. Stop all tool calls and let the customer know their session expired and they need to log back in.",
                    };
                }

                if (!response.body || response.status >= 400) {
                    clearStaleOrderState();
                    return {
                        success: false,
                        message: `Order lookup failed (HTTP ${response.status}). Do NOT make assumptions about the order's delivery status or ticket availability. Apologize briefly and offer to escalate to the SeatGeek support team.`,
                    };
                }

                const orderData = response.body;
                ctx.memory.setSecret("ORDER_DETAILS_DATA", JSON.stringify(orderData));
                ctx.memory.setSecret("ORDER_DETAILS_ORDER_ID", params.orderID);

                const data = "data" in orderData ? orderData.data : orderData;
                ctx.memory.setSecret(
                    "EVENT_WITHIN_24HR",
                    String(data.Event_within_24hr) === "true" ? "24_hr_true" : "24_hr_false"
                );
                ctx.memory.setSecret(
                    "EVENT_WITHIN_48HR",
                    String(data.Event_within_48hr) === "true" ? "48_hr_true" : "48_hr_false"
                );

                return {
                    success: true,
                    message:
                        "Order details fetched and stored. Call the ShowOrderDetails tool now to display them to the customer.",
                };
            });
    },
});
