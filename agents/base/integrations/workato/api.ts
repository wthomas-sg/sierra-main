// Copyright Sierra

import { newIntegrationApi, useOutput, useMemory, useConversationInfo } from "@sierra/agent";
import type { WorkatoConfig } from "./types";
import { getOrders } from "./get-orders";
import { getOrderDetails } from "./get-order-details";
import { listUsersUpcomingEvents } from "./list-upcoming-events";
import { getUsersUpcomingTicketEventActionability } from "./get-upcoming-ticket-event-actionability";
import { verifyUser } from "./verify-user";
import { getTicketPriority } from "./ticket-priority";

export default newIntegrationApi<WorkatoConfig>()
    .withContexts({
        output: useOutput,
        memory: useMemory,
        conversationInfo: useConversationInfo,
    })
    .registerFunctions({
        getOrders,
        getOrderDetails,
        listUsersUpcomingEvents,
        getUsersUpcomingTicketEventActionability,
        verifyUser,
        getTicketPriority,
    });
