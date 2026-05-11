// Copyright Sierra

import { toolParam, info, warn, prereq, addAgentTags } from "@sierra/agent";
import { tools } from "../integration-types";
import { ESCALATION_TYPE_SELECTED_KEY } from "../utils/escalation-gate";

const OPTION_LABELS: { [key: string]: string } = {
    LiveTransfer: "Chat with an agent",
    EmailEscalation: "Get help via email",
    PhoneTransfer: "Call by phone",
};

/**
 * Maps a channel id to the kebab-case slug used in `escalation-offered:*`
 * agent tags. Slugs match the `transfer:*` tag naming so paired SierraQL
 * queries (offered → transferred) are intuitive.
 */
const OPTION_TAG_SLUGS: { [key: string]: string } = {
    LiveTransfer: "live-agent",
    EmailEscalation: "email",
    PhoneTransfer: "phone",
};

/** Allowed escalation channel ids (matches toolParam.choices verifier). */
const ESCALATION_CHANNEL_IDS = ["LiveTransfer", "EmailEscalation", "PhoneTransfer"] as const;

export const EscalationSelectorTool = tools.registerTool({
    name: "SelectEscalationType",
    noCodeId: "SelectEscalationType",
    type: "action",
    prerequisites: prereq.toolCall("CheckEscalationEligibility", []),
    description:
        "Display escalation options as interactive buttons for the customer to choose from. IMPORTANT: Before calling this tool you MUST have already completed the full escalation flow: (1) called CheckEscalationEligibility to verify the fan is eligible, (2) called GetTicketPriority to check the fan's priority, (3) determined Event_within_48hr status, and (4) called IsWithinHours to check support team availability. Do NOT call this tool without completing those checks first — the options you pass MUST reflect the results of those checks. CRITICAL: Do not tell the fan their case was transferred, escalated, or that they will receive a support ticket number until after LiveTransfer or EmailEscalation has completed successfully in this conversation.",
    params: {
        options: toolParam.choices(
            'Which escalation channels to offer as buttons. Pass a JSON array of channel ids (each must be LiveTransfer, EmailEscalation, or PhoneTransfer). Example: ["LiveTransfer","EmailEscalation"]. Order sets button order; do not repeat values.',
            [...ESCALATION_CHANNEL_IDS]
        ),
    },
    func: (ctx, params, controls) => {
        if (params.options.length === 0) {
            info("SelectEscalationType: options array was empty");
            return controls.result({
                data: { success: false },
                instructions:
                    'Call SelectEscalationType again with a non-empty options array, e.g. ["LiveTransfer","EmailEscalation"] or ["EmailEscalation"].',
            });
        }

        const speedbumpRaw = ctx.memory.secret("ESCALATION_SPEEDBUMP_COUNT");
        const speedbumpCount = speedbumpRaw ? parseInt(speedbumpRaw, 10) : 0;
        if (Number.isNaN(speedbumpCount) || speedbumpCount <= 1) {
            warn(
                `SelectEscalationType: blocked — ESCALATION_SPEEDBUMP_COUNT is ${speedbumpRaw ?? "unset"}. Eligibility not met.`
            );
            return controls.result({
                data: { success: false },
                instructions:
                    "The fan has not yet passed the escalation eligibility check. Call CheckEscalationEligibility first and only proceed once the fan is eligible for escalation.",
            });
        }

        const isLoggedIn = !!ctx.memory.secret("JWT_TOKEN");
        const event48hrKnown = !!ctx.memory.secret("EVENT_WITHIN_48HR");
        if (isLoggedIn && !ctx.memory.secret("TICKET_PRIORITY")) {
            warn(
                "SelectEscalationType: blocked — TICKET_PRIORITY not set. Escalation checks incomplete."
            );
            return controls.result({
                data: { success: false },
                instructions:
                    "You must complete the escalation checks before presenting options. Call GetTicketPriority first to check the fan's priority, determine the Event_within_48hr status, and call IsWithinHours to check support team availability. Then call SelectEscalationType again with the appropriate options based on those results.",
            });
        }

        let allowedOptions = isLoggedIn
            ? [...params.options]
            : params.options.filter(o => o === "EmailEscalation");
        if (!isLoggedIn && allowedOptions.length === 0) {
            allowedOptions.push("EmailEscalation");
        }
        if (!isLoggedIn && params.options.length !== allowedOptions.length) {
            info(
                `SelectEscalationType: unauthenticated user — filtered options from [${params.options.join(", ")}] to [${allowedOptions.join(", ")}]`
            );
        }

        // Authoritative narrowing for logged-in users: when the priority is
        // not high AND the event is not deterministically within 48 hours
        // (corroborated by order data, which is only set after getOrderDetails
        // runs), strip live/phone options to email-only. Without this, the
        // model can be fooled by a conversational claim like "my event is
        // tomorrow" when no order has been selected, and pass all three
        // channels even though the deterministic state does not justify it.
        const priority = ctx.memory.secret("TICKET_PRIORITY") ?? "normal";
        const hasOrderData = !!ctx.memory.secret("ORDER_DETAILS_DATA");
        const rawEvent48hr = ctx.memory.secret("EVENT_WITHIN_48HR");
        const isWithin48hrFromOrderData = hasOrderData && rawEvent48hr === "48_hr_true";
        if (isLoggedIn && priority !== "high" && !isWithin48hrFromOrderData) {
            const before = allowedOptions;
            allowedOptions = allowedOptions.filter(o => o === "EmailEscalation");
            if (allowedOptions.length === 0) {
                allowedOptions.push("EmailEscalation");
            }
            if (before.length !== allowedOptions.length) {
                info(
                    `SelectEscalationType: narrowed to email-only — priority=${priority}, EVENT_WITHIN_48HR="${rawEvent48hr ?? "(unset)"}", hasOrderData=${hasOrderData}; was [${before.join(", ")}]`
                );
                addAgentTags(
                    [
                        "escalation-narrowed:to-email-only",
                        "escalation-narrowed:reason:normal-priority-no-confirmed-48hr",
                    ],
                    { omitPresent: true }
                );
            }
        }

        // Emit one escalation-offered:* tag per channel actually displayed
        // (after both the unauth filter and the priority/48hr narrowing).
        // These are the regression-monitoring counterpart to escalation-narrowed:*
        // — they let reports like "normal priority + live-agent offered"
        // verify the filter is engaging as intended and surface any
        // conversations where a channel was offered without a deterministic
        // urgency signal.
        for (const option of allowedOptions) {
            const slug = OPTION_TAG_SLUGS[option];
            if (slug) {
                addAgentTags([`escalation-offered:${slug}`], { omitPresent: true });
            }
        }

        const buttonOptions = allowedOptions.map(option => ({
            id: option,
            label: OPTION_LABELS[option] ?? option,
        }));

        const needsEventTimeCheck = !isLoggedIn && !event48hrKnown;
        const eventTimeCheck = needsEventTimeCheck
            ? " You MUST also ask: 'Is your event within 48 hours?' and pass their answer as event_within_48_hours ('yes' or 'no')."
            : "";

        // Belt-and-suspenders: CheckEscalationEligibility already sets this,
        // but if a no-code journey bypasses that tool (or the turn is cancelled
        // before the memory write persists), this ensures the flag is present
        // before any transfer tool runs.
        ctx.memory.setSecret("ESCALATION_IN_PROGRESS", "true");

        // Deterministic signal consumed by the transfer-tool gate
        // (`enforceEscalationGate`). Set only on success paths — earlier
        // returns above are validation failures and must NOT satisfy the gate.
        ctx.memory.setSecret(ESCALATION_TYPE_SELECTED_KEY, "true");

        if (buttonOptions.length === 1) {
            const solo = buttonOptions[0];
            info(`SelectEscalationType: single option "${solo.id}" — skipping button UI`);

            const loginHint = isLoggedIn
                ? ""
                : ` Let the customer know that if they log in, additional support options like live chat or phone may be available.`;

            const preEscalationSteps = needsEventTimeCheck
                ? `${eventTimeCheck} IMPORTANT: Ask the event-within-48-hours question FIRST and wait for the customer's answer BEFORE asking anything else.` +
                  ` After they answer, THEN ask: 'Is there any additional information you'd like to share before we transfer you?'`
                : ` Ask: 'Is there any additional information you'd like to share before we transfer you?'`;

            return controls.result({
                data: { options: allowedOptions, selectedOption: solo.id },
                instructions:
                    `Only one escalation channel is available: ${solo.id}. Do NOT show a button or ask the customer to choose.${loginHint}${preEscalationSteps}` +
                    ` Then proceed directly with ${solo.id}, incorporating any additional context into the customer_desc parameter.`,
            });
        }

        info(`SelectEscalationType: displaying ${buttonOptions.length} option(s)`);

        return controls.result({
            data: { options: allowedOptions },
            instructions: `You MUST include {{a:SelectEscalationType}} at the end of your response to display the escalation buttons. Do NOT list or repeat the options in text — the buttons handle that. Wait for the customer to select an option.${
                eventTimeCheck
                    ? ` Once the customer selects an option, ask the event-within-48-hours question FIRST and wait for their answer BEFORE asking anything else.`
                    : ""
            } Then ask: 'Is there any additional information you'd like to share before we transfer you?'${
                eventTimeCheck
            } After they respond, proceed with the selected escalation tool (LiveTransfer, EmailEscalation, or PhoneTransfer), incorporating any additional context they provided into the customer_desc parameter.`,
            attachments: {
                id: "SelectEscalationType",
                description: "Escalation type selection buttons",
                data: [
                    {
                        type: "custom",
                        data: {
                            type: "escalation-selector",
                            options: buttonOptions,
                        },
                    },
                ],
            },
        });
    },
});
