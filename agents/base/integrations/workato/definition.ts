// Copyright Sierra

import { defineField } from "@sierra/content-schema";
import { defineIntegration } from "@sierra/integrations-sdk/define";

/** Definition for the Workato integration */
export const definition = defineIntegration({
    name: "workato",
    title: "Workato",
    version: "0.0.0",
    description: "Connect to Workato to retrieve customer orders and order details.",
    tags: ["Fulfillment"],

    fields: [
        defineField({
            name: "credentials",
            label: "Workato Credentials",
            type: "per_environment",
            childType: {
                type: "object",
                display: { type: "vertical" },
                fields: [
                    defineField({
                        name: "baseUrl",
                        label: "Base URL",
                        type: "text",
                        description: "The base URL for the Workato API endpoint",
                        placeholder: "https://apim.workato.com/...",
                    }),
                    defineField({
                        name: "apiToken",
                        label: "API Token",
                        type: "secret",
                        description: "The api-token header value used to authenticate requests",
                    }),
                ],
            },
        }),
    ],
});

// Export as default
export default definition;
