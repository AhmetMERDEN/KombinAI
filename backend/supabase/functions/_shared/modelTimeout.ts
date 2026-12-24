// Leave room for storage and database work within the 150 s Edge Function limit.
export const modelTimeoutMs = 120_000;
export const modelRequestTimeoutMs = modelTimeoutMs + 25_000;
