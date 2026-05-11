// Copyright Sierra

export type OrderDetailsData = {
    In_Hand_Date: string;
    Qty: number;
    FulfillmentStatus: string;
    DeliveryMethod: string;
    Mobile_Transfer_URL: string;
    CustomerName: string;
    EventPassed: boolean;
    TicketSection: string;
    TicketRow: string;
    Get_Order_Details_Event_Name: string;
    EventDateTime: string;
    VenueName: string;
    ticket_qty: string;
    Event_within_24hr: boolean;
    Event_within_48hr: boolean;
    is_resale_eligible: boolean;
    Mobile_Transfer_Type: string;
    Home_team_name?: string;
    SellerOrderID?: string;
    Integrated_provider?: string;
    userID?: string;
    eventID?: string;
    market_id?: string;
    fulfillment?: {
        primary_provider: string;
        in_hand_date: string;
        delivery_method: string;
    };
};

const IN_HAND_DATE_SENTINEL = "1990-01-01";

function interpretInHandDate(
    inHandDate: string | undefined,
    fulfillmentStatus: string | undefined
): string | undefined {
    if (!inHandDate) {
        return "In-hand date: You will receive your ticket before the event date.";
    }

    if (inHandDate.startsWith(IN_HAND_DATE_SENTINEL)) {
        const isFulfilled =
            fulfillmentStatus && /\b(delivered|fulfilled|complete)\b/i.test(fulfillmentStatus);
        if (isFulfilled) {
            return "In-hand date: The delivery deadline has passed and the order is fulfilled.";
        }
        return "In-hand date: The delivery deadline has passed but the order has NOT been fulfilled. The fan's tickets are overdue — escalate by following the full escalation flow: call GetTicketPriority to check the fan's priority, determine Event_within_48hr status, call IsWithinHours to check support team availability, then call SelectEscalationType with the appropriate options.";
    }

    return `In-hand date: ${inHandDate}`;
}

export function buildOrderSummary(data: OrderDetailsData, ticketUrl: string | undefined): string {
    const lines = [
        data.Get_Order_Details_Event_Name && `Event: ${data.Get_Order_Details_Event_Name}`,
        data.EventDateTime && `Date: ${data.EventDateTime}`,
        data.VenueName && `Venue: ${data.VenueName}`,
        data.ticket_qty && `Tickets: ${data.ticket_qty}`,
        data.TicketSection &&
            `Section: ${data.TicketSection}${data.TicketRow ? `, Row: ${data.TicketRow}` : ""}`,
        data.DeliveryMethod && `Delivery method: ${data.DeliveryMethod}`,
        data.FulfillmentStatus && `Fulfillment status: ${data.FulfillmentStatus}`,
        interpretInHandDate(data.In_Hand_Date, data.FulfillmentStatus),
    ]
        .filter(Boolean)
        .join("\n");

    const ticketAccessFields = [
        data.DeliveryMethod && `DeliveryMethod: ${data.DeliveryMethod}`,
        data.Mobile_Transfer_Type && `Mobile_Transfer_Type: ${data.Mobile_Transfer_Type}`,
        data.Integrated_provider && `Integrated_provider: ${data.Integrated_provider}`,
        data.fulfillment?.delivery_method &&
            `fulfillment.delivery_method: ${data.fulfillment.delivery_method}`,
        data.fulfillment?.primary_provider &&
            `fulfillment.primary_provider: ${data.fulfillment.primary_provider}`,
    ].filter(Boolean);

    const ticketAccessNote =
        ticketUrl && ticketAccessFields.length > 0
            ? `\n\nTicket access — use the following fields to explain to the customer where and how they can access their tickets:\n${ticketAccessFields.join("\n")}\n` +
              "How to interpret these fields:\n" +
              "- Mobile_Transfer_Type tells you which platform holds the tickets: TM_Transfer or TM = Ticketmaster, AXS_Transfer = AXS. Tell the customer which platform their tickets are on and that they can accept the transfer there.\n" +
              "- Integrated_provider tells you which ticketing provider originally issued the tickets (e.g. SeatGeek, Ticketmaster).\n" +
              "- fulfillment.delivery_method describes how tickets are delivered (e.g. transfer_url = via a transfer link, electronic = e-tickets).\n" +
              "- DeliveryMethod is the customer-facing label (e.g. Mobile Transfer, Electronic Delivery).\n" +
              "Combine these to give the customer a clear, specific answer about where their tickets live and how to access them.\n" +
              "A 'View tickets' button has been displayed — do NOT paste the ticket URL as raw text."
            : ticketUrl
              ? "\nA 'View tickets' button has been displayed — do NOT paste the ticket URL as raw text."
              : "";

    const isShippedPhysical =
        data.DeliveryMethod && /\b(ship|mail|fedex|ups|usps)\b/i.test(data.DeliveryMethod);

    const shippedNote = isShippedPhysical
        ? "\n\nIMPORTANT — Shipped order limitations: You do NOT have access to tracking numbers or shipping carrier details for this order. You CANNOT contact sellers, request reissues, or perform any behind-the-scenes actions on the customer's behalf. If the customer asks about tracking, shipment status, or reports not receiving their tickets, offer to connect them with the SeatGeek support team (via EmailEscalation or LiveTransfer) who can investigate further. Do NOT promise to 'look into it,' 'start the process,' or 'follow up' — escalate instead."
        : "";

    return `Here are the order details to share with the customer:\n${lines}${ticketAccessNote}${shippedNote}\nSummarize this info naturally for the customer.`;
}
