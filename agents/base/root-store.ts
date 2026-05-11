// Copyright Sierra

import {
    info,
    agentInfoDetails,
    type Memory,
    type Serializable,
    type StoreValue,
    type SetStore,
} from "@sierra/agent";

const MEMORY_VARIABLE_KEYS = [
    "CONTACT_EMAIL",
    "DELIVERY_METHOD",
    "EVENT_DATE",
    "EVENT_ID",
    "EVENT_TITLE",
    "FIRST_NAME",
    "FULFILLMENT_STATUS",
    "HOME_TEAM",
    "IS_JUJAMCYN_VENUE",
    "IS_PACIOLAN",
    "LOGIN_URL",
    "MOBILE_OPERATING_SYSTEM",
    "ORDER_ID",
    "ORDER_STATUS",
    "SWAPS_ELIGIBLE",
    "TAXONOMY",
    "USER_EMAIL",
    "USER_FIRST_NAME",
    "WITHIN_24_HOURS_OF_EVENT",
    "WITHIN_48_HOURS_OF_EVENT",
] as const;

type ConversationWithRootStore = {
    memory: { variable(key: string): string | undefined };
    state: {
        rootStore: {
            update(fn: (prev: { [key: string]: unknown }) => { [key: string]: unknown }): void;
        };
    };
};

export function initRootStore(conversation: ConversationWithRootStore): void {
    const memoryVars: { [key: string]: string } = {};
    for (const key of MEMORY_VARIABLE_KEYS) {
        const value = conversation.memory.variable(key);
        info(
            `rootStore init: memory.variable("${key}") = ${value === undefined ? "undefined" : `"${value}"`}`
        );
        if (value !== undefined) {
            memoryVars[key] = value;
        }
    }
    const keysFound = Object.keys(memoryVars);
    info(
        `rootStore init: found ${keysFound.length}/${MEMORY_VARIABLE_KEYS.length} vars: [${keysFound.join(", ")}]`
    );
    conversation.state.rootStore.update(prev => {
        info(`rootStore init: prev keys = [${Object.keys(prev).join(", ")}]`);
        const next = { ...prev, ...memoryVars };
        info(`rootStore init: next keys = [${Object.keys(next).join(", ")}]`);
        return next;
    });
}

export function syncRootStoreFromMemory(
    memory: Memory,
    rootStore: StoreValue,
    setRootStore: (updater: SetStore<StoreValue>) => void
): void {
    for (const key of MEMORY_VARIABLE_KEYS) {
        const memVal = memory.variable(key);
        if (memVal !== undefined && rootStore[key] !== memVal) {
            info(
                `rootStore sync: ${key in rootStore ? "updating" : "backfilling"} "${key}" from memory`
            );
            setRootStore(prev => ({ ...prev, [key]: memVal }));
        }
    }

    const actionabilityRaw = memory.secret("LAST_EVENT_ACTIONABILITY");
    if (actionabilityRaw && JSON.stringify(rootStore["eventActionability"]) !== actionabilityRaw) {
        const actionability = JSON.parse(actionabilityRaw) as { [key: string]: Serializable };
        setRootStore(prev => ({ ...prev, eventActionability: actionability }));
        info(`rootStore: synced eventActionability`);
        agentInfoDetails("rootStore eventActionability", actionability);
    }

    const orderDetailsRaw = memory.secret("ORDER_DETAILS_DATA");
    if (orderDetailsRaw && JSON.stringify(rootStore["orderDetails"]) !== orderDetailsRaw) {
        const parsed = JSON.parse(orderDetailsRaw) as { [key: string]: unknown };
        const orderDetails = "data" in parsed ? parsed["data"] : parsed;
        setRootStore(prev => ({
            ...prev,
            orderDetails: orderDetails as { [key: string]: Serializable },
        }));
        info(`rootStore: synced orderDetails`);
        agentInfoDetails("rootStore orderDetails", orderDetails as Serializable);
    }

    const upcomingEventsRaw = memory.secret("UPCOMING_EVENTS_RESPONSE");
    if (upcomingEventsRaw && JSON.stringify(rootStore["upcomingEvents"]) !== upcomingEventsRaw) {
        const upcomingEvents = JSON.parse(upcomingEventsRaw) as { [key: string]: Serializable };
        setRootStore(prev => ({ ...prev, upcomingEvents }));
        info(`rootStore: synced upcomingEvents`);
        agentInfoDetails("rootStore upcomingEvents", upcomingEvents);
    }

    const event48Secret = memory.secret("EVENT_WITHIN_48HR");
    if (event48Secret && rootStore["selfReportedEventWithin48hr"] !== event48Secret) {
        setRootStore(prev => ({ ...prev, selfReportedEventWithin48hr: event48Secret }));
        info(`rootStore: synced selfReportedEventWithin48hr="${event48Secret}"`);
    }

    const zendeskUserId = rootStore["zendeskUserId"] as string | undefined;
    if (zendeskUserId && !memory.secret("ZENDESK_EXTERNAL_ID")) {
        memory.setSecret("ZENDESK_EXTERNAL_ID", zendeskUserId);
        info(`rootStore: persisted ZENDESK_EXTERNAL_ID to memory`);
    }
}
