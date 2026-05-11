// Copyright Sierra

import { info, prereq, addAgentTags } from "@sierra/agent";
import { tools } from "../integration-types";
import type { OrderDetailsData } from "../utils/order-details-utils";

const PHONE_NUMBERS: { [key: string]: string } = {
    mlb: "1-888-609-5652",
    pac: "1-888-982-0181",
    paciolan: "1-888-982-0181",
    fifa_wc_26: "1-415-390-0089",
};

const DEFAULT_PHONE_NUMBER = "1-888-497-4335";

function resolvePhoneNumber(integratedProvider: string | undefined): {
    phoneNumber: string;
    provider: string;
} {
    if (!integratedProvider) {
        return { phoneNumber: DEFAULT_PHONE_NUMBER, provider: "default" };
    }

    const normalized = integratedProvider.toLowerCase().trim();
    for (const [key, number] of Object.entries(PHONE_NUMBERS)) {
        if (normalized.includes(key)) {
            return { phoneNumber: number, provider: key };
        }
    }

    return { phoneNumber: DEFAULT_PHONE_NUMBER, provider: "default" };
}

export const PhoneTransferTool = tools.registerTool({
    name: "PhoneTransfer",
    noCodeId: "PhoneTransfer",
    type: "lookup",
    description:
        "Provide the customer with the correct phone number to call for support. The phone number is determined by the integrated provider on the customer's order (e.g. MLB, Paciolan, or default SeatGeek support). This tool requires the escalation flow to have been followed first — do NOT call this directly. Use SelectEscalationType first.",
    prerequisites: prereq.toolCall("SelectEscalationType", []),
    params: {},
    func: (ctx, _params, controls) => {
        const orderDetailsRaw = ctx.memory.secret("ORDER_DETAILS_DATA");
        let integratedProvider: string | undefined;

        if (orderDetailsRaw) {
            const order = JSON.parse(orderDetailsRaw) as OrderDetailsData;
            integratedProvider = order.Integrated_provider;
        }

        const { phoneNumber, provider } = resolvePhoneNumber(integratedProvider);
        const providerDisplay = integratedProvider ?? "(none)";
        info(
            `PhoneTransfer: Integrated_provider="${providerDisplay}", resolved provider="${provider}", phone=${phoneNumber}`
        );

        addAgentTags(["transfer", "transfer:phone"], { omitPresent: true });
        ctx.memory.setSecret("CSAT_SENT", "true");
        ctx.output.send({ type: "complete", reason: "Phone transfer" });

        return controls.result({
            data: { phoneNumber, provider },
            instructions: `Provide the customer with this phone number to call for support: ${
                phoneNumber
            }. Present it naturally (e.g., "You can reach our support team at ${
                phoneNumber
            }"). Do NOT make up or use any other phone number. The chat will close after this message — do NOT ask any follow-up questions or continue the conversation.`,
        });
    },
});
