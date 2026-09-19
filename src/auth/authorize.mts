/**
 * One-time OAuth 2.0 authorization flow.
 * Run: bun src/auth/authorize.mts
 *
 * Opens a browser for Google sign-in, captures the auth code via a local server,
 * exchanges it for tokens, and prints the refresh token to add to .env.
 */
import { google } from "googleapis";

const clientId = Bun.env["GOOGLE_CLIENT_ID"];
const clientSecret = Bun.env["GOOGLE_CLIENT_SECRET"];
const redirectUri = Bun.env["GOOGLE_REDIRECT_URI"] ?? "http://localhost:3456";

if (!clientId || !clientSecret) {
  console.error("Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env");
  process.exit(1);
}

const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);

const authUrl = oauth2Client.generateAuthUrl({
  access_type: "offline",
  prompt: "consent",
  scope: [
      "https://www.googleapis.com/auth/youtube.readonly",
      "https://www.googleapis.com/auth/youtube",
    ],
});

console.log("\n=== YouTube OAuth Setup ===\n");
console.log("Opening browser for authorization...\n");

// Open browser — on Windows, use powershell to avoid & parsing issues
if (process.platform === "win32") {
  Bun.spawn(["powershell", "-Command", `Start-Process '${authUrl}'`]);
} else {
  Bun.spawn(["open", authUrl]);
}

// Start local server to capture the callback
const parsedUri = new URL(redirectUri);
const callbackPort = parseInt(parsedUri.port || "80", 10);
const server = Bun.serve({
  port: callbackPort,
  async fetch(req): Promise<Response> {
    const url = new URL(req.url);
    const code = url.searchParams.get("code");

    if (!code) {
      return new Response("No code received. Please try again.", { status: 400 });
    }

    try {
      const { tokens } = await oauth2Client.getToken(code);
      const refreshToken = tokens.refresh_token;

      console.log("\n✅ Authorization successful!\n");
      console.log("Add this to your .env file:\n");
      console.log(`GOOGLE_REFRESH_TOKEN=${refreshToken}\n`);

      setTimeout(() => {
        server.stop();
        process.exit(0);
      }, 1000);

      return new Response(
        "<html><body><h1>Authorization successful!</h1><p>You can close this tab. Check the terminal for your refresh token.</p></body></html>",
        { headers: { "Content-Type": "text/html" } },
      );
    } catch (err) {
      console.error("Token exchange failed:", err);
      return new Response("Token exchange failed. Check the terminal.", { status: 500 });
    }
  },
});

console.log(`Listening on ${redirectUri} for OAuth callback...\n`);
