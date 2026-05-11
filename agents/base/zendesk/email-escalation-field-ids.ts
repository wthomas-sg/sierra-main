// Copyright Sierra

import { env } from "@sierra/agent";

type EmailEscalationFields = {
    eventToday: number | undefined;
    customerDesc: number | undefined;
    name: number | undefined;
    email: number | undefined;
    issueType: number | undefined;
    ultimateApiTicket: number | undefined;
    hasMobileTransferLink: number | undefined;
    mobileTransferLink: number | undefined;
    within48Hours: number | undefined;
    eventTitle: number | undefined;
    eventId: number | undefined;
    isFulfilled: number | undefined;
    deliveryMethod: number | undefined;
    taxonomy: number | undefined;
    homeTeam: number | undefined;
    mobileOperatingSystem: number | undefined;
    orderId: number | undefined;
    orderStatus: number | undefined;
    fulfillmentStatus: number | undefined;
    ultimateFlowName: number | undefined;
    eventDate: number | undefined;
    platformConversationId: number | undefined;
    promoEscalation: number | undefined;
    customerId: number | undefined;
    promoCreditOption: number | undefined;
    within24Hours: number | undefined;
    swapsEligible: number | undefined;
    isJujamcynVenue: number | undefined;
    userFirstName: number | undefined;
    userEmail: number | undefined;
    isPaciolan: number | undefined;
    channel: number | undefined;
};

const SANDBOX_FIELDS: EmailEscalationFields = {
    eventToday: 31926358437139,
    customerDesc: 40211321267987,
    name: 31637130841363,
    email: 31937078988819,
    issueType: 40211270587027,
    ultimateApiTicket: 32523719568531,
    hasMobileTransferLink: 31818729376659,
    mobileTransferLink: 31818719491219,
    within48Hours: 31444060595603,
    eventTitle: 31818785750291,
    eventId: 31818856584339,
    isFulfilled: 31818948998291,
    deliveryMethod: 31818980587667,
    taxonomy: 31818995328403,
    homeTeam: 31819088300307,
    mobileOperatingSystem: 31819191846419,
    orderId: 40211266061075,
    orderStatus: 31819294188691,
    fulfillmentStatus: 31819353160211,
    ultimateFlowName: 40211291283987,
    eventDate: 32604950163475,
    platformConversationId: 40211297789843,
    promoEscalation: 32636035458067,
    customerId: 31940700430739,
    promoCreditOption: 32833041902099,
    within24Hours: 35123069582995,
    // Not available in sandbox
    swapsEligible: undefined,
    isJujamcynVenue: undefined,
    userFirstName: undefined,
    userEmail: undefined,
    isPaciolan: undefined,
    channel: undefined,
};

const PROD_FIELDS: EmailEscalationFields = {
    eventToday: 33231151472659,
    customerDesc: 33231473586067,
    name: 33231382016659,
    email: 33146884150675,
    issueType: 33114185995795,
    ultimateApiTicket: 33230928743699,
    hasMobileTransferLink: 33145662000787,
    mobileTransferLink: 33145802099603,
    within48Hours: 33145940976147,
    eventTitle: 33145986130963,
    eventId: 33146037052435,
    isFulfilled: 33146204222867,
    deliveryMethod: 33146413372819,
    taxonomy: 33146769891987,
    homeTeam: 33146845068051,
    mobileOperatingSystem: 33146962903443,
    orderId: 22818414,
    orderStatus: 33229958163475,
    fulfillmentStatus: 33231891706771,
    ultimateFlowName: 33231702675987,
    eventDate: 19466992721939,
    platformConversationId: 33230837592467,
    promoEscalation: 33230698584595,
    customerId: 33231249916179,
    promoCreditOption: 33230629660307,
    within24Hours: 35123069582995,
    swapsEligible: 33146142654995,
    isJujamcynVenue: 33147051490451,
    userFirstName: 35690150840595,
    userEmail: 38747885195027,
    isPaciolan: 33257503106067,
    channel: 22783994,
};

export function getEmailEscalationFields() {
    return env.name === "production" ? PROD_FIELDS : SANDBOX_FIELDS;
}
