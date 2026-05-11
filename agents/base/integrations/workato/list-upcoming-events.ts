// Copyright Sierra

import {
    makeFunction,
    fetch,
    Future,
    info,
    resolveEnvironment,
    decryptContentSecret,
    agentInfoDetails,
    type Memory,
    type OutputNoStream,
} from "@sierra/agent";
import type { WorkatoConfig } from "./types";
import { computeEventTimeStatus } from "../../utils/event-datetime-utils";

type Ctx = { settings: WorkatoConfig; output: OutputNoStream; memory: Memory };

export type WorkatoUpcomingEvent = {
    EventImageURL: string;
    EventTitle: string;
    Event_Datetime_Local: string;
    eventID: number;
    orderID: string;
    qty_sellable: number;
    qty_transferable: number;
    within_24_hours?: boolean;
    within_48_hours?: boolean;
    hours_until_event?: number;
};

type ListUsersUpcomingEventsResponse = {
    message: string;
    userID: number;
    total: number;
    jwtExpiration: number;
    upcoming_events: WorkatoUpcomingEvent[];
};

export const listUsersUpcomingEvents = makeFunction({
    description:
        "List upcoming ticket events for the current authenticated user. Do NOT display event details yourself — call DisplayUpcomingEventsCarousel immediately after to show them visually.",
    params: {},
    output: {
        type: "future",
        result: {
            type: "object",
            description:
                "A minimal status response. The full event list is stored in memory. Call DisplayUpcomingEventsCarousel to display them.",
            properties: {
                success: { type: "boolean", description: "Whether events were fetched" },
                eventCount: { type: "number", description: "Number of upcoming events found" },
                userID: { type: "number", description: "The authenticated user's ID" },
                message: {
                    type: "string",
                    description:
                        "Status message — always instructs you to call DisplayUpcomingEventsCarousel",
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

        const jwt = ctx.memory.secret("JWT_TOKEN");
        if (!jwt) {
            return Future.resolve({
                success: false,
                eventCount: 0,
                userID: 0,
                message: "User is not authenticated. Cannot fetch upcoming events.",
            });
        }

        return fetch
            .json<ListUsersUpcomingEventsResponse>(`${creds.baseUrl}/ticket_events`, {
                method: "GET",
                headers: {
                    "Content-Type": "application/json",
                    "api-token": apiToken,
                    signedJWT: jwt,
                    page: "1",
                },
                timeout: 15,
            })
            .map(response => {
                const result = {
                    message: "",
                    userID: 0,
                    total: 0,
                    jwtExpiration: 0,
                    upcoming_events: [] as ListUsersUpcomingEventsResponse["upcoming_events"],
                    ...response.body,
                };
                agentInfoDetails("listUsersUpcomingEvents response", result);

                const enrichedEvents = result.upcoming_events.map(event => {
                    const status = computeEventTimeStatus(event.Event_Datetime_Local);
                    if (!status) {
                        info(
                            `listUsersUpcomingEvents: could not parse datetime for event ${event.eventID}: "${event.Event_Datetime_Local}"`
                        );
                        return event;
                    }
                    return { ...event, ...status };
                });
                result.upcoming_events = enrichedEvents;

                if (enrichedEvents.length) {
                    ctx.memory.setSecret("UPCOMING_EVENTS_DATA", JSON.stringify(enrichedEvents));
                }
                ctx.memory.setSecret("UPCOMING_EVENTS_RESPONSE", JSON.stringify(result));
                return {
                    success: true,
                    eventCount: result.upcoming_events.length,
                    userID: result.userID,
                    message:
                        "Upcoming events fetched and stored. Call the DisplayUpcomingEventsCarousel tool now to display them to the customer.",
                };
            });
    },
});
