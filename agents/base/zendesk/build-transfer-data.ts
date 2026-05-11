// Copyright Sierra

import type { Memory } from "@sierra/agent";
import type { OrderDetailsData } from "../utils/order-details-utils";
import { getZendeskFields } from "./zendesk-field-ids";

export type TransferParams = {
    customer_desc: string;
    customer_provided_email?: string;
    order_number_user_entered?: string;
    issue_type?: string;
    flow_name?: string;
    priority?: string;
    event_within_48_hours?: string;
};

export function buildTransferData(
    memory: Memory,
    conversationId: string,
    params: TransferParams
): {
    zendeskTags: string;
    zendeskTicketJsonFields: string;
    zendeskSystemFields?: string;
} {
    const fields = getZendeskFields();
    const isLoggedIn = !!memory.secret("JWT_TOKEN");
    const orderDetailsRaw = memory.secret("ORDER_DETAILS_DATA");
    const orderId = memory.secret("ORDER_DETAILS_ORDER_ID");
    const userId = memory.secret("USER_ID");

    // NHC-provided variables (set via updateVariables / updateZendeskAuthFields)
    // USER_EMAIL may be stored as variable or secret (PII redaction); try both
    const userEmail = memory.variable("USER_EMAIL") ?? memory.secret("USER_EMAIL");
    const userFirstName = memory.variable("USER_FIRST_NAME");
    const mobileOS = memory.variable("MOBILE_OPERATING_SYSTEM");

    const order: OrderDetailsData | undefined = orderDetailsRaw
        ? (JSON.parse(orderDetailsRaw) as OrderDetailsData)
        : undefined;

    const ticketFields: { [key: string]: string } = {};

    const setField = (fieldId: string, value: string | undefined | null) => {
        if (fieldId && value !== undefined && value !== null && value !== "") {
            ticketFields[fieldId] = value;
        }
    };

    // -- Always-available fields --
    setField(fields.platformConversationId, conversationId);
    setField(fields.customerDesc, params.customer_desc);
    setField(fields.mobileOperatingSystem, mobileOS);
    setField(fields.issueType, mapIssueType(params.issue_type));
    setField(fields.flowName, params.flow_name);
    if (params.priority) {
        setField(fields.priority, params.priority);
    }

    const requesterEmail =
        (userEmail !== "" ? userEmail : undefined) ?? params.customer_provided_email;

    // -- Auth-gated fields (from NHC updateVariables) - use requesterEmail so non-logged-in users get email in ticket --
    setField(fields.userFirstName, userFirstName ?? requesterEmail);
    setField(fields.userEmail, requesterEmail);
    if (userId) {
        setField(fields.userId, userId);
    }

    // -- Order-selected fields (only when getOrderDetails was called) --
    if (order) {
        setField(fields.orderId, orderId);
        setField(fields.fulfillmentStatus, order.FulfillmentStatus);
        setField(fields.deliveryMethod, order.DeliveryMethod);
        setField(fields.mobileTransferUrl, order.Mobile_Transfer_URL);
        setField(fields.hasMobileTransferLink, order.Mobile_Transfer_URL ? "true" : "false");
        setField(fields.eventTitle, order.Get_Order_Details_Event_Name);
        setField(fields.eventId, order.eventID);
        setField(fields.eventDate, order.EventDateTime);
        setField(fields.swapsEligible, order.is_resale_eligible ? "true" : "false");
        setField(fields.homeTeam, order.Home_team_name);
        setField(fields.sellerOrderId, order.SellerOrderID);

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

    // -- Non-auth fields --
    if (!isLoggedIn) {
        setField(fields.customerProvidedEmail, params.customer_provided_email);
        setField(fields.orderNumberUserEntered, params.order_number_user_entered);
    }

    // -- Tags --
    const tags: string[] = ["Sierra-ConvoAPI", "sierra_messaging"];
    if (params.priority === "high") {
        tags.push("highpriority");
    }
    tags.push(isLoggedIn ? "entry_source:nhc" : "entry_source:non_nhc");
    tags.push(isLoggedIn ? "authenticated_user" : "non_authenticated_user");

    tags.push(within24);
    tags.push(within48);

    const systemFields: string[] = [];
    if (requesterEmail) {
        systemFields.push(`requester.email:${requesterEmail}`);
    }
    const displayName = userFirstName ?? requesterEmail;
    if (displayName) {
        systemFields.push(`requester.name:${displayName}`);
    }

    return {
        zendeskTags: tags.join(","),
        zendeskTicketJsonFields: JSON.stringify(ticketFields),
        zendeskSystemFields: systemFields.length > 0 ? systemFields.join(",") : undefined,
    };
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
