// Copyright Sierra

import { base64, env, fetch, info, warn } from "@sierra/agent";
import { ticket } from "@sierra/lib/contact-center/zendesk";

const ZENDESK_API_PREFIX = "/api/v2";

function getZendeskAuth(): { subdomain: string; authHeader: string } {
    const subdomain = env.requireVariable("ZENDESK_SUBDOMAIN");
    const email = env.requireVariable("ZENDESK_EMAIL");
    const apiToken = env.requireSecret("ZENDESK_TICKETS_API_TOKEN");
    return {
        subdomain,
        authHeader: `Basic ${base64.encode(`${email}/token:${apiToken}`)}`,
    };
}

/**
 * Direct database lookup: find a Zendesk Support user by external_id.
 * Uses /api/v2/users/show_many.json (NOT the Search API — no indexing delay).
 */
function getUserByExternalId(
    subdomain: string,
    authHeader: string,
    externalId: string
): { id: number; name: string; email: string } | undefined {
    const url = `https://${subdomain}.zendesk.com${ZENDESK_API_PREFIX}/users/show_many.json?external_ids=${encodeURIComponent(externalId)}`;
    const resp = fetch.jsonSync<{ users: { id: number; name: string; email: string }[] }>(url, {
        method: "GET",
        headers: {
            "Authorization": authHeader,
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        persistTraceOpts: { enabled: true, persistResponseBody: true },
    });

    if (resp.status !== 200 || !resp.body) {
        warn(`resolveTransferRequester: show_many failed (status ${resp.status})`);
        return undefined;
    }

    const body =
        typeof resp.body === "string"
            ? (JSON.parse(resp.body) as { users: { id: number; name: string; email: string }[] })
            : resp.body;
    if (body.users.length === 0) {
        return undefined;
    }
    return body.users[0];
}

/**
 * Direct database lookup: get tickets requested by a specific user.
 * Uses /api/v2/users/{id}/tickets/requested.json (NOT the Search API).
 */
function getTicketsForRequester(
    subdomain: string,
    authHeader: string,
    userId: number
): { id: number; requester_id: number }[] {
    const url = `https://${subdomain}.zendesk.com${ZENDESK_API_PREFIX}/users/${userId}/tickets/requested.json`;
    const resp = fetch.jsonSync<{ tickets: { id: number; requester_id: number }[] }>(url, {
        method: "GET",
        headers: {
            "Authorization": authHeader,
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        persistTraceOpts: { enabled: true, persistResponseBody: true },
    });

    if (resp.status !== 200 || !resp.body) {
        warn(`resolveTransferRequester: tickets/requested failed (status ${resp.status})`);
        return [];
    }

    const body =
        typeof resp.body === "string"
            ? (JSON.parse(resp.body) as { tickets: { id: number; requester_id: number }[] })
            : resp.body;
    return body.tickets;
}

/**
 * Shared logic: given a ticket and its anonymous requester, fix the requester
 * identity by searching for an existing user by email or adding an email
 * identity to the anonymous user.
 */
function fixTicketRequester(
    zendeskAPI: ticket.ZendeskAPI,
    ticketId: number,
    originalRequesterId: number,
    requesterEmail: string
): void {
    info(`resolveTransferRequester: searching for existing user with email ${requesterEmail}`);
    const usersResult = zendeskAPI.getUsers({ email: requesterEmail });

    if (ticket.isZendeskAPIError(usersResult)) {
        warn(`resolveTransferRequester: user search failed: ${usersResult.message}`);
        return;
    }

    if (usersResult.results.length > 0) {
        const existingUser = usersResult.results[0];
        info(
            `resolveTransferRequester: found ${usersResult.results.length} existing user(s) — using id=${existingUser.id} email=${existingUser.email}`
        );
        if (existingUser.id !== originalRequesterId) {
            const updateResult = zendeskAPI.updateTicket(ticketId, {
                ticket: { requester_id: existingUser.id },
            });
            if (ticket.isZendeskAPIError(updateResult)) {
                warn(
                    `resolveTransferRequester: failed to reassign ticket: ${updateResult.message}`
                );
            } else {
                info(
                    `resolveTransferRequester: reassigned ticket ${ticketId} to existing user ${existingUser.id}`
                );
            }
        } else {
            info(`resolveTransferRequester: requester already matches user ${existingUser.id}`);
        }
    } else {
        info(
            `resolveTransferRequester: no existing user found — adding email identity to anonymous requester ${originalRequesterId}`
        );
        const identityResult = zendeskAPI.addRequesterEmailIdentity(
            originalRequesterId,
            requesterEmail
        );
        if (identityResult) {
            warn(
                `resolveTransferRequester: failed to add email identity: ${identityResult.message}`
            );
        } else {
            info(
                `resolveTransferRequester: added email identity ${requesterEmail} to requester ${originalRequesterId}`
            );
        }
    }
}

/**
 * Webhook path: called from onTicketUpdated with the ticketId directly.
 * Uses getTicket (direct ID lookup) to find the requester, then fixes it.
 */
export function resolveRequesterByTicketId(
    ticketId: number,
    requesterEmail: string | undefined
): void {
    if (!requesterEmail) {
        info("resolveTransferRequester[webhook]: no email available — skipping");
        return;
    }

    try {
        info(`resolveTransferRequester[webhook]: ticketId=${ticketId}, email=${requesterEmail}`);
        const zendeskAPI = new ticket.ZendeskProductionAPI();

        const ticketResult = zendeskAPI.getTicket(ticketId);
        if (ticket.isZendeskAPIError(ticketResult)) {
            warn(
                `resolveTransferRequester[webhook]: failed to get ticket ${ticketId}: ${ticketResult.message}`
            );
            return;
        }

        const originalRequesterId = ticketResult.ticket.requester_id;
        info(
            `resolveTransferRequester[webhook]: ticket ${ticketId} has requester ${originalRequesterId}`
        );
        fixTicketRequester(zendeskAPI, ticketId, originalRequesterId, requesterEmail);
    } catch (e) {
        warn(`resolveTransferRequester[webhook]: unexpected error: ${String(e)}`);
    }
}

/**
 * Inline path: called after the transfer with the Sunshine externalId.
 * Uses direct database lookups (show_many + tickets/requested) to find the
 * ticket without relying on the Search API.
 */
export function resolveRequesterByExternalId(
    externalId: string,
    requesterEmail: string | undefined
): void {
    if (!requesterEmail) {
        info("resolveTransferRequester[inline]: no email available — skipping");
        return;
    }

    try {
        info(`resolveTransferRequester[inline]: externalId=${externalId}, email=${requesterEmail}`);
        const { subdomain, authHeader } = getZendeskAuth();

        const supportUser = getUserByExternalId(subdomain, authHeader, externalId);
        if (!supportUser) {
            warn(
                `resolveTransferRequester[inline]: no Support user found for externalId=${externalId}`
            );
            return;
        }
        info(
            `resolveTransferRequester[inline]: found Support user id=${supportUser.id} name=${supportUser.name}`
        );

        const tickets = getTicketsForRequester(subdomain, authHeader, supportUser.id);
        if (tickets.length === 0) {
            warn(`resolveTransferRequester[inline]: no tickets found for user ${supportUser.id}`);
            return;
        }

        const transferTicket = tickets[0];
        info(
            `resolveTransferRequester[inline]: found ${tickets.length} ticket(s) — using ticket ${transferTicket.id}`
        );

        const zendeskAPI = new ticket.ZendeskProductionAPI();
        fixTicketRequester(
            zendeskAPI,
            transferTicket.id,
            transferTicket.requester_id,
            requesterEmail
        );
    } catch (e) {
        warn(`resolveTransferRequester[inline]: unexpected error: ${String(e)}`);
    }
}
