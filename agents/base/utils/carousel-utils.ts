// Copyright Sierra

type CarouselEntry = {
    image: string;
    title: string;
    subtitles: string[];
    buttons: {
        label: string;
        action: {
            type: "send-message";
            message: { text: string };
        };
    }[];
};

type OrderForCarousel = {
    EventImageURL: string;
    EventTitle: string;
    EventDate: string;
    orderID: string;
    quantity: number;
};

type UpcomingEventForCarousel = {
    EventImageURL: string;
    EventTitle: string;
    Event_Datetime_Local: string;
    eventID: number;
    orderID: string;
    qty_sellable: number;
    qty_transferable: number;
};

export function upcomingEventsToCarouselAttachment(events: UpcomingEventForCarousel[]) {
    const entries: CarouselEntry[] = events.map(event => ({
        image: event.EventImageURL,
        title: event.EventTitle,
        subtitles: [event.Event_Datetime_Local],
        buttons: [
            {
                label: "Select Event",
                action: {
                    type: "send-message" as const,
                    message: {
                        text: `Event ID: ${event.eventID} (${event.EventTitle})`,
                    },
                },
            },
        ],
    }));

    return { type: "carousel" as const, entries };
}

export function ordersToCarouselAttachment(orders: OrderForCarousel[]) {
    const entries: CarouselEntry[] = orders.map(order => ({
        image: order.EventImageURL,
        title: order.EventTitle,
        subtitles: [
            order.EventDate,
            `Order #${order.orderID}`,
            `${order.quantity} ticket${order.quantity !== 1 ? "s" : ""}`,
        ],
        buttons: [
            {
                label: "View Details",
                action: {
                    type: "send-message" as const,
                    message: {
                        text: `Order ID: ${order.orderID} (${order.EventTitle})`,
                    },
                },
            },
        ],
    }));

    return { type: "carousel" as const, entries };
}
