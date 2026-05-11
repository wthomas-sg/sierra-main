// Copyright Sierra

import type { Memory } from "@sierra/agent";
import type { OrderDetailsData } from "../utils/order-details-utils";
import { getEmailEscalationFields } from "./email-escalation-field-ids";

export type EmailEscalationParams = {
    customer_desc: string;
    customer_provided_email?: string;
    issue_type?: string;
    flow_name?: string;
    priority?: string;
    chatTranscript?: string;
    event_within_48_hours?: string;
};

export type EmailTicketPayload = {
    ticket: {
        subject: string;
        priority?: string;
        comment: {
            public: boolean;
            body: string;
        };
        requester: {
            name: string;
            email: string;
        };
        custom_fields: { id: number; value: string }[];
        tags: string[];
    };
};

export function buildEmailTicket(
    memory: Memory,
    conversationId: string,
    params: EmailEscalationParams
): EmailTicketPayload | { error: string } {
    const fields = getEmailEscalationFields();
    const isLoggedIn = !!memory.secret("JWT_TOKEN");
    const orderDetailsRaw = memory.secret("ORDER_DETAILS_DATA");
    const orderId = memory.secret("ORDER_DETAILS_ORDER_ID");
    const userId = memory.secret("USER_ID");

    // USER_EMAIL may be stored as variable or secret (PII redaction); try both
    const userEmail = memory.variable("USER_EMAIL") ?? memory.secret("USER_EMAIL");
    const userFirstName = memory.variable("USER_FIRST_NAME");
    const mobileOS = memory.variable("MOBILE_OPERATING_SYSTEM");

    const order: OrderDetailsData | undefined = orderDetailsRaw
        ? (JSON.parse(orderDetailsRaw) as OrderDetailsData)
        : undefined;

    const requesterEmail =
        (userEmail !== "" ? userEmail : undefined) ?? params.customer_provided_email;
    if (!requesterEmail) {
        return {
            error: "No email address available. Ask the customer for their email address, then call EmailEscalation again with customer_provided_email set to the email they provide.",
        };
    }

    const customFields: { id: number; value: string }[] = [];
    const setField = (fieldId: number | undefined, value: string | undefined | null) => {
        if (fieldId !== undefined && value !== undefined && value !== null && value !== "") {
            customFields.push({ id: fieldId, value });
        }
    };

    // -- Always-available fields --
    setField(fields.platformConversationId, conversationId);
    setField(fields.customerDesc, params.customer_desc);
    setField(fields.mobileOperatingSystem, mobileOS);
    setField(fields.issueType, mapIssueType(params.issue_type));
    setField(fields.ultimateApiTicket, "true");
    setField(fields.ultimateFlowName, params.flow_name);
    setField(fields.channel, "Sierra-ConvoAPI");
    const priority = params.priority ?? undefined;

    // -- User info fields --
    const displayName = userFirstName ?? order?.CustomerName;
    setField(fields.name, displayName);
    setField(fields.email, requesterEmail);
    setField(fields.userEmail, requesterEmail);
    setField(fields.userFirstName, displayName);
    if (userId) {
        setField(fields.customerId, userId);
    }

    // -- Order-gated fields --
    if (order) {
        setField(fields.orderId, orderId);
        setField(fields.fulfillmentStatus, order.FulfillmentStatus);
        setField(fields.isFulfilled, order.FulfillmentStatus);
        setField(fields.deliveryMethod, order.DeliveryMethod);
        setField(fields.mobileTransferLink, order.Mobile_Transfer_URL);
        setField(fields.hasMobileTransferLink, order.Mobile_Transfer_URL ? "true" : "false");
        setField(fields.eventTitle, order.Get_Order_Details_Event_Name);
        setField(fields.eventId, order.eventID);
        setField(fields.eventDate, order.EventDateTime);
        setField(fields.swapsEligible, order.is_resale_eligible ? "true" : "false");
        setField(fields.homeTeam, order.Home_team_name);

        const provider = order.Integrated_provider?.toLowerCase() ?? "";
        setField(fields.isPaciolan, provider.includes("paciolan") ? "true" : "false");

        const eventToday = deriveEventToday(order.EventDateTime);
        if (eventToday !== undefined) {
            setField(fields.eventToday, eventToday ? "true" : "false");
        }
    }

    // -- Time-window fields (derived from order data; falls back to self-reported value for unauth users) --
    const selfReported48 = params.event_within_48_hours?.toLowerCase() === "yes";
    const within24 = order
        ? String(order.Event_within_24hr) === "true"
            ? "24_hr_true"
            : "24_hr_false"
        : "24_hr_false";
    const within48 = order
        ? String(order.Event_within_48hr) === "true"
            ? "48_hr_true"
            : "48_hr_false"
        : selfReported48
          ? "48_hr_true"
          : "48_hr_false";
    setField(fields.within24Hours, within24);
    setField(fields.within48Hours, within48);

    // -- Tags --
    const tags: string[] = ["Sierra-ConvoAPI", "Sierra-Email"];
    tags.push(isLoggedIn ? "entry_source:nhc" : "entry_source:non_nhc");
    tags.push(isLoggedIn ? "authenticated_user" : "non_authenticated_user");

    tags.push(within24);
    tags.push(within48);

    return {
        ticket: {
            subject: "Contact SeatGeek Support",
            ...(priority ? { priority } : {}),
            comment: {
                public: false,
                body: buildTicketBody(params.customer_desc, params.chatTranscript),
            },
            requester: {
                name: displayName ?? requesterEmail,
                email: requesterEmail,
            },
            custom_fields: customFields,
            tags,
        },
    };
}

const ZENDESK_BODY_MAX_LENGTH = 60_000;

function buildTicketBody(customerDesc: string, chatTranscript?: string): string {
    if (!chatTranscript) {
        return customerDesc;
    }

    const suffix = `\n\n---\nAI Summary:\n${customerDesc}`;
    const available = ZENDESK_BODY_MAX_LENGTH - suffix.length;

    if (available <= 0) {
        return customerDesc;
    }

    const truncated =
        chatTranscript.length > available
            ? `${chatTranscript.slice(0, available)}\n[transcript truncated]`
            : chatTranscript;

    return `Chat Transcript:\n${truncated}${suffix}`;
}

const ISSUE_TYPE_MAP: [test: (s: string) => boolean, tag: string][] = [
    [s => s.includes("accessing") && s.includes("ticket"), "cs_where_are_my_tickets"],
    [s => s.includes("existing") && s.includes("order"), "cs_help_with_an_existing_order"],
    [s => s.includes("placing") || s.includes("new order"), "cs_placing_a_new_order"],
    [
        s => s.includes("sell") || (s.includes("transfer") && !s.includes("live")),
        "cs_selling_or_transferring_my_tickets",
    ],
    [s => s.includes("account"), "cs_help_with_my_seatgeek_account"],
];

function mapIssueType(issueType: string | undefined): string | undefined {
    if (!issueType) {
        return undefined;
    }

    const normalized = issueType.toLowerCase().trim();
    for (const [test, tag] of ISSUE_TYPE_MAP) {
        if (test(normalized)) {
            return tag;
        }
    }
    return "cs_something_else";
}

function deriveEventToday(eventDateTime: string | undefined): boolean | undefined {
    if (!eventDateTime) {
        return undefined;
    }
    try {
        const eventDate = new Date(eventDateTime);
        const now = new Date();
        return (
            eventDate.getFullYear() === now.getFullYear() &&
            eventDate.getMonth() === now.getMonth() &&
            eventDate.getDate() === now.getDate()
        );
    } catch {
        return undefined;
    }
}
