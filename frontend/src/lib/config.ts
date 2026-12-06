// Every value the frontend needs from the deployed stack. NEXT_PUBLIC_* values
// are inlined at build time, so they must be read with these literal names.

const region = process.env.NEXT_PUBLIC_AWS_REGION || "us-east-1";

export const config = {
  apiUrl: (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/+$/, ""),
  cognitoClientId: process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID || "",
  // Cognito's public API endpoint. The local dev server overrides it.
  cognitoEndpoint:
    process.env.NEXT_PUBLIC_COGNITO_ENDPOINT || `https://cognito-idp.${region}.amazonaws.com/`,
} as const;

export function assertConfigured(): void {
  if (!config.apiUrl) {
    throw new Error("NEXT_PUBLIC_API_URL is not set. Add it to frontend/.env.local and restart.");
  }
}
