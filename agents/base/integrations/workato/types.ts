// Copyright Sierra
// This file is auto-generated. Do not edit manually.
// Run 'pnpm sierra integrations build' to regenerate.

// Import types from implementations
import type { PerEnvironment } from "@sierra/agent";

export interface WorkatoConfigCredentials {
    baseUrl: string;
    apiToken: { name: string; encryptedValue: string };
}

export interface WorkatoConfig {
    configuration: string;
    name: string;
    credentials: PerEnvironment<WorkatoConfigCredentials>;
}
