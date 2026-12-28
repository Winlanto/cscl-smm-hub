// One-time OAuth 2.0 PKCE login for the X account the TWITTER adapter deletes tweets from.
// Usage: npm run x:auth

import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname } from "node:path";

const PORT = 8787;
const REDIRECT_URI = `http://localhost:${PORT}/callback`;
const AUTHORIZE_URL = "https://x.com/i/oauth2/authorize";
const TOKEN_URL = "https://api.x.com/2/oauth2/token";
const ME_URL = "https://api.x.com/2/users/me";
const SCOPES = "tweet.read tweet.write users.read offline.access";
const LOGIN_TIMEOUT_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10000;

// Minimal `.env` reader for direct runs; variables already set in the shell win
async function readDotEnv() {
  let raw;
  try {
    raw = await readFile(".env", "utf8");
  } catch {
    return {};
  }
  const values = {};
  for (const line of raw.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const [, key, rest] = match;
    const quoted = /^(["'])(.*?)\1/.exec(rest);
    values[key] = quoted ? quoted[2] : rest.replace(/\s+#.*$/, "").trim();
  }
  return values;
}

function base64Url(buffer) {
  return buffer.toString("base64url");
}

// Resolves with the authorization code from the first callback carrying our `state`
function waitForCode(state, authorizeUrl) {
  return new Promise((resolve, reject) => {
    const finish = (settle, value) => {
      clearTimeout(timer);
      server.close();
      settle(value);
    };
    const server = createServer((request, response) => {
      const url = new URL(request.url ?? "/", REDIRECT_URI);
      const reply = (status, message) => {
        response.writeHead(status, {
          "Content-Type": "text/plain; charset=utf-8",
          Connection: "close",
        });
        response.end(message);
      };
      if (url.pathname !== "/callback") return reply(404, "Not found.");
      if (url.searchParams.get("state") !== state) {
        return reply(400, "State mismatch. Use the link from the terminal.");
      }
      const code = url.searchParams.get("code");
      if (!code) {
        reply(400, "Authorization was not granted.");
        const reason = url.searchParams.get("error") ?? "no code returned";
        return finish(reject, new Error(`Authorization failed: ${reason}`));
      }
      reply(200, "Authorized. You can close this tab.");
      finish(resolve, code);
    });
    const timer = setTimeout(
      () => finish(reject, new Error("Timed out waiting for authorization.")),
      LOGIN_TIMEOUT_MS,
    );
    server.on("error", (error) => finish(reject, error));
    server.listen(PORT, "localhost", () => {
      console.log(`\nOpen this URL to authorize:\n\n${authorizeUrl}\n`);
    });
  });
}

async function requestJson(url, init) {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const reason =
      body?.error_description ?? body?.detail ?? body?.error ?? "no details";
    throw new Error(`${url} answered HTTP ${response.status}: ${reason}`);
  }
  return body;
}

async function saveTokens(path, tokens) {
  const tempPath = `${path}.${process.pid}.tmp`;
  await mkdir(dirname(path), { recursive: true });
  try {
    await writeFile(tempPath, JSON.stringify(tokens, null, 2), { mode: 0o600 });
    await rename(tempPath, path);
  } catch (error) {
    await rm(tempPath, { force: true });
    throw error;
  }
}

async function main() {
  const fileValues = await readDotEnv();
  const setting = (name) =>
    process.env[name]?.trim() || fileValues[name]?.trim() || "";
  const clientId = setting("X_CLIENT_ID");
  const clientSecret = setting("X_CLIENT_SECRET");
  const tokenPath = setting("X_OAUTH_TOKEN_PATH") || ".data/x-oauth.json";
  if (!clientId || !clientSecret) {
    throw new Error("X_CLIENT_ID and X_CLIENT_SECRET must be set.");
  }

  const verifier = base64Url(randomBytes(32));
  const challenge = base64Url(createHash("sha256").update(verifier).digest());
  const state = base64Url(randomBytes(16));
  const authorizeUrl = `${AUTHORIZE_URL}?${new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    scope: SCOPES,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  })}`;

  const code = await waitForCode(state, authorizeUrl);

  const token = await requestJson(TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: verifier,
    }).toString(),
  });
  if (!token?.access_token || !token.refresh_token || !token.expires_in) {
    throw new Error("X did not return an access and refresh token pair.");
  }

  const me = await requestJson(ME_URL, {
    headers: { Authorization: `Bearer ${token.access_token}` },
  });
  if (!me?.data?.id || !me.data.username) {
    throw new Error("X did not return the authorized account.");
  }

  await saveTokens(tokenPath, {
    accessToken: token.access_token,
    refreshToken: token.refresh_token,
    expiresAt: Date.now() + token.expires_in * 1000,
    userId: me.data.id,
    username: me.data.username,
  });
  console.log(`Authorized @${me.data.username}. Tokens saved to ${tokenPath}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
