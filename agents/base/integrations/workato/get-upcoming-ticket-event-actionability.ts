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
    type ConversationInfo,
} from "@sierra/agent";
import type { WorkatoConfig } from "./types";

type Ctx = {
    settings: WorkatoConfig;
    output: OutputNoStream;
    memory: Memory;
    conversationInfo: ConversationInfo;
};

type UpcomingTicketEventActionabilityResponse = {
    qty_sellable: number;
    qty_transferable: number;
    signedJWT: string;
    userID: string;
};

export const getUsersUpcomingTicketEventActionability = makeFunction({
    description:
        "Get sellable/transferable quantities for a specific upcoming event for the current authenticated user.",
    params: {
        eventID: {
            type: "string",
            description: "Event ID to query actionability for.",
        },
    },
    output: {
        type: "future",
        result: {
            type: "object",
            description: "Ticket event actionability response",
            properties: {
                qty_sellable: {
                    type: "number",
                    description: "Count of tickets currently sellable",
                },
                qty_transferable: {
                    type: "number",
                    description: "Count of tickets currently transferable",
                },
            },
        },
    },
    func: (ctx: Ctx, params: { eventID: string }) => {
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
                qty_sellable: 0,
                qty_transferable: 0,
            });
        }

        const eventID = params.eventID;

        return fetch
            .json<UpcomingTicketEventActionabilityResponse>(
                `${creds.baseUrl}/ticket_events/${encodeURIComponent(String(eventID))}`,
                {
                    method: "GET",
                    headers: {
                        "Content-Type": "application/json",
                        "api-token": apiToken,
                        signedJWT: jwt,
                        page: "1",
                        platformConversationId: ctx.conversationInfo.id,
                    },
                    timeout: 15,
                }
            )
            .map(response => {
                const body = {
                    qty_sellable: 0,
                    qty_transferable: 0,
                    signedJWT: "",
                    userID: "",
                    ...response.body,
                };
                agentInfoDetails("getUsersUpcomingTicketEventActionability response", body);

                if (body.signedJWT) {
                    ctx.memory.setSecret("JWT_TOKEN", body.signedJWT);
                }

                ctx.memory.setSecret("LAST_EVENT_ID", String(eventID));
                const { signedJWT: _, ...actionabilityData } = body;
                ctx.memory.setSecret(
                    "LAST_EVENT_ACTIONABILITY",
                    JSON.stringify({ ...actionabilityData, eventID })
                );

                return {
                    qty_sellable: body.qty_sellable,
                    qty_transferable: body.qty_transferable,
                };
            });
    },
});
