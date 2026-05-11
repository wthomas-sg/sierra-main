// Copyright Sierra

import {
    makeFunction,
    fetch,
    Future,
    resolveEnvironment,
    decryptContentSecret,
    agentInfoDetails,
    type Memory,
    type OutputNoStream,
} from "@sierra/agent";
import type { WorkatoConfig } from "./types";

type Ctx = { settings: WorkatoConfig; output: OutputNoStream; memory: Memory };

type VerifyUserResponse = {
    message: string;
    verified: boolean;
    has_linked_mlb_account: boolean;
    userID: string;
    jwtExpiration: number;
    jwtIsValid: boolean;
};

export const verifyUser = makeFunction({
    description:
        "Verify the current user's identity using their signed JWT. Returns whether the user is verified, their userID, and JWT validity status.",
    params: {},
    output: {
        type: "future",
        result: {
            type: "object",
            description: "User verification result",
            properties: {
                verified: {
                    type: "boolean",
                    description: "Whether the user's identity was verified",
                },
                userID: {
                    type: "string",
                    description: "The authenticated user's ID",
                },
                has_linked_mlb_account: {
                    type: "boolean",
                    description: "Whether the user has a linked MLB account",
                },
                jwtIsValid: {
                    type: "boolean",
                    description: "Whether the JWT is still valid",
                },
                jwtExpiration: {
                    type: "number",
                    description: "JWT expiration timestamp (seconds since epoch)",
                },
                message: {
                    type: "string",
                    description: "Status message from the API",
                },
            },
        },
    },
    func: (ctx: Ctx, _params) => {
        const creds = resolveEnvironment(ctx.settings).credentials;
        if (!creds?.apiToken) {
            throw new Error("Workato API token is not configured");
        }
        if (!creds.baseUrl) {
            throw new Error("Workato base URL is not configured");
        }
        const apiToken = decryptContentSecret(creds.apiToken.encryptedValue);
        const jwt = ctx.memory.secret("JWT_TOKEN");
        if (!jwt) {
            return Future.resolve({
                verified: false,
                userID: "",
                has_linked_mlb_account: false,
                jwtIsValid: false,
                jwtExpiration: 0,
                message: "User is not authenticated. Cannot verify identity.",
            });
        }

        return fetch
            .json<VerifyUserResponse>(`${creds.baseUrl}/verify`, {
                method: "GET",
                headers: {
                    "Content-Type": "application/json",
                    "api-token": apiToken,
                    signedJWT: jwt,
                },
                timeout: 15,
            })
            .map(response => {
                const result = {
                    message: "",
                    verified: false,
                    has_linked_mlb_account: false,
                    userID: "",
                    jwtExpiration: 0,
                    jwtIsValid: false,
                    ...response.body,
                };
                agentInfoDetails("verifyUser response", result);
                if (result.userID) {
                    ctx.memory.setSecret("USER_ID", result.userID);
                }
                return result;
            });
    },
});
