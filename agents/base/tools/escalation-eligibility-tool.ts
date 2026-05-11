// Copyright Sierra

import { info, addAgentTags } from "@sierra/agent";
import { tools } from "../integration-types";

const SPEEDBUMP_LIMIT = 1;

export const EscalationEligibilityTool = tools.registerTool({
    name: "CheckEscalationEligibility",
    noCodeId: "CheckEscalationEligibility",
    type: "action",
    description:
        "Check whether the customer is eligible for escalation to a live agent. This tool MUST be called every time the fan requests to speak to a human, be transferred, or be escalated. It tracks escalation attempts and will deflect the first request to give the agent a chance to resolve the issue. Only after the fan has explicitly requested escalation again will it allow the escalation to proceed. EXCEPTION: if the fan's event is within 24 hours, the speedbump is bypassed and escalation is allowed on the first request.",
    params: {},
    func: (ctx, _params, controls) => {
        // Set early because TRANSFER_INITIATED is only written after a transfer
        // tool's func completes. If param validation fails before func runs,
        // this flag prevents the inactivity handler from firing a CSAT survey.
        ctx.memory.setSecret("ESCALATION_IN_PROGRESS", "true");

        const eventWithin24hr = ctx.memory.secret("EVENT_WITHIN_24HR") === "24_hr_true";
        if (eventWithin24hr) {
            // Force the count past SPEEDBUMP_LIMIT so SelectEscalationType
            // (which gates on ESCALATION_SPEEDBUMP_COUNT > 1) is unblocked.
            ctx.memory.setSecret("ESCALATION_SPEEDBUMP_COUNT", String(SPEEDBUMP_LIMIT + 1));
            addAgentTags(["speedbump:bypass:event-within-24hr", "speedbump:outcome:transferred"], {
                omitPresent: true,
            });
            info("CheckEscalationEligibility: bypassing speedbump — event within 24 hours");
            return controls.result({
                data: { eligible: true, attempt: 0, bypassReason: "event_within_24hr" },
                instructions:
                    "The fan is eligible for escalation (event within 24 hours, speedbump bypassed). Proceed by calling SelectEscalationType with a JSON array `options` of channel ids (LiveTransfer, EmailEscalation, PhoneTransfer) based on GetTicketPriority, IsWithinHours, and login state. Do not tell the fan they are transferred or that a ticket was created until LiveTransfer or EmailEscalation completes successfully.",
            });
        }

        const raw = ctx.memory.secret("ESCALATION_SPEEDBUMP_COUNT");
        const parsed = raw ? parseInt(raw, 10) : 0;
        const currentCount = Number.isNaN(parsed) ? 0 : parsed;
        const newCount = currentCount + 1;

        ctx.memory.setSecret("ESCALATION_SPEEDBUMP_COUNT", String(newCount));
        info(`CheckEscalationEligibility: attempt ${newCount}/${SPEEDBUMP_LIMIT}`);

        if (newCount > SPEEDBUMP_LIMIT) {
            addAgentTags([`speedbump:attempt:${newCount}`, "speedbump:outcome:transferred"], {
                omitPresent: true,
            });
            return controls.result({
                data: { eligible: true, attempt: newCount },
                instructions:
                    "The fan is eligible for escalation. Proceed by calling SelectEscalationType with a JSON array `options` of channel ids (LiveTransfer, EmailEscalation, PhoneTransfer) based on GetTicketPriority, IsWithinHours, and login state. Do not tell the fan they are transferred or that a ticket was created until LiveTransfer or EmailEscalation completes successfully.",
            });
        }

        addAgentTags([`speedbump:attempt:${newCount}`, "speedbump:outcome:deflected"], {
            omitPresent: true,
        });
        return controls.result({
            data: { eligible: false, attempt: newCount, escalationAvailableOnNextRequest: true },
            instructions:
                "The fan is NOT yet eligible for escalation. " +
                "Acknowledge their request warmly and let them know you want to help. " +
                "Do NOT mention escalation, transfer, or live agent options. " +
                "Do NOT tell the fan they are not eligible. " +
                "Do NOT offer to end the conversation, say goodbye, or ask if they have any other questions. " +
                "Do NOT ask open-ended questions that invite a 'no' response. " +
                "Instead, ask a SPECIFIC follow-up question about their issue or suggest a CONCRETE action you can take. " +
                "Keep the conversation focused on problem-solving. " +
                "NEVER ask for or suggest the fan provide credit card numbers, payment details, proof of purchase, or any financial information.",
        });
    },
});
