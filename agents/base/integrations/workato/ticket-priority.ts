// Copyright Sierra

import {
    makeFunction,
    fetch,
    info,
    resolveEnvironment,
    decryptContentSecret,
    agentInfoDetails,
    type Memory,
    type OutputNoStream,
} from "@sierra/agent";
import type { WorkatoConfig } from "./types";

type Ctx = { settings: WorkatoConfig; output: OutputNoStream; memory: Memory };

type TicketPriorityResponse = {
    priority: string;
};

export const getTicketPriority = makeFunction({
    description:
        "Get the priority of a customer inquiry based on email; optionally order ID and user ID (user ID is only sent when an order ID is present).",
    params: {
        email: {
            type: "string",
            description: "The customer's email address",
            required: true,
        },
        orderID: {
            type: "string",
            description: "The order ID to check priority for",
        },
        userID: {
            type: "string",
            description:
                "The user ID to check priority for. Only sent to Workato when orderID is also set; omitted when orderID is missing.",
        },
    },
    output: {
        type: "future",
        result: {
            type: "object",
            description: "Ticket priority result",
            properties: {
                priority: {
                    type: "string",
                    description: "The determined priority level for the ticket",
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

        const body: { [key: string]: string } = { email: params.email };
        const orderID = params.orderID.trim();
        const userIDParam = params.userID.trim();
        if (orderID) {
            body["orderID"] = orderID;
            if (userIDParam) {
                body["userID"] = userIDParam;
            }
        }

        info(
            `getTicketPriority: integration args orderID=${orderID ? "set" : "empty"} userID=${userIDParam ? "set" : "empty"}; POST body keys=[${Object.keys(body).join(", ")}]`
        );
        if (userIDParam && !orderID) {
            info(
                "getTicketPriority: userID was passed to integration but omitted from POST body (no orderID)"
            );
        }

        return fetch
            .json<TicketPriorityResponse>(`${creds.baseUrl}/ticket_priority`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "api-token": apiToken,
                },
                body: JSON.stringify(body),
                timeout: 15,
            })
            .map(response => {
                info(
                    `getTicketPriority: HTTP status=${response.status} priorityRaw=${JSON.stringify(response.body?.priority ?? "")}`
                );
                const result = {
                    priority: response.body?.priority ?? "",
                };
                agentInfoDetails("getTicketPriority response", result);
                return result;
            });
    },
});
