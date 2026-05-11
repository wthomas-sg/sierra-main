// Copyright Sierra

import {
    makeFunction,
    fetch,
    Future,
    resolveEnvironment,
    decryptContentSecret,
    agentInfoDetails,
    type Memory,
    type OutputNoStream,
} from "@sierra/agent";
import type { WorkatoConfig } from "./types";

type Ctx = { settings: WorkatoConfig; output: OutputNoStream; memory: Memory };
export type WorkatoOrder = {
    EventImageURL: string;
    EventTitle: string;
    EventDate: string;
    orderID: string;
    quantity: number;
    eventID: string;
};
type GetOrdersResponse = {
    verified: boolean;
    userID: string;
    orders: WorkatoOrder[];
    has_linked_mlb_account: boolean;
    total: number;
    jwtExpiration: number;
    jwtIsValid: boolean;
};

export const getOrders = makeFunction({
    description:
        "Fetch all orders for the current authenticated user. Only call this when the fan's issue is specifically about an order or event. Do NOT call during escalation requests unless the fan has indicated an order-related issue.",
    params: {},
    output: {
        type: "future",
        result: {
            type: "object",
            description:
                "A minimal status response. The full order list is stored in memory. If the fan needs to select an order, call DisplayOrdersCarousel to show them visually.",
            properties: {
                success: { type: "boolean", description: "Whether orders were fetched" },
                orderCount: { type: "number", description: "Number of orders found" },
                userID: {
                    type: "string",
                    description:
                        "The authenticated user's ID. Pass this to GetOrderDetails and other downstream tools.",
                },
                message: {
                    type: "string",
                    description: "Status message with next-step guidance",
                },
            },
        },
    },
    func: (ctx: Ctx, _params) => {
        const creds = resolveEnvironment(ctx.settings).credentials;
        if (!creds?.apiToken) {
            throw new Error("Workato API token is not configured");
        }
        if (!creds.baseUrl) {
            throw new Error("Workato base URL is not configured");
        }
        const apiToken = decryptContentSecret(creds.apiToken.encryptedValue);
        // JWT_TOKEN is a per-user JWT injected via sierraConfig.secrets at agent initialization
        // time — it is session-scoped and cannot be set on the Integrations page.
        const jwt = ctx.memory.secret("JWT_TOKEN");
        if (!jwt) {
            return Future.resolve({
                success: false,
                orderCount: 0,
                userID: "",
                message: "User is not authenticated. Cannot fetch orders.",
            });
        }

        return fetch
            .json<GetOrdersResponse>(`${creds.baseUrl}/users`, {
                method: "GET",
                headers: {
                    "Content-Type": "application/json",
                    "api-token": apiToken,
                    signedJWT: jwt,
                },
                timeout: 15,
            })
            .map(response => {
                const result = {
                    verified: false,
                    userID: "",
                    orders: [] as GetOrdersResponse["orders"],
                    has_linked_mlb_account: false,
                    total: 0,
                    jwtExpiration: 0,
                    jwtIsValid: false,
                    ...response.body,
                };
                agentInfoDetails("getOrders response", result);
                if (result.userID) {
                    ctx.memory.setSecret("USER_ID", result.userID);
                }
                if (result.orders.length) {
                    ctx.memory.setSecret("ORDERS_DATA", JSON.stringify(result.orders));
                }
                return {
                    success: true,
                    orderCount: result.orders.length,
                    userID: result.userID,
                    message:
                        "Orders fetched and stored. If the fan needs to select a specific order, call DisplayOrdersCarousel to show them visually. If the fan did not ask about a specific order (e.g. they requested a live agent for a non-order issue), do NOT display the carousel.",
                };
            });
    },
});
