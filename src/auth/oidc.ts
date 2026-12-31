import { Check } from "typebox/value";
import { InstallViewSchema } from "maia-mud-client/schemas";
import { OidcClient, WebStorageStateStore } from "oidc-client-ts";
import {
  createRemoteJWKSet,
  customFetch,
  jwtVerify,
  type JWTVerifyGetKey,
} from "jose";
import { taskRoute } from "../features/tasks/route";
import { automationRoute } from "../features/automation/route";
import type { RuntimeConfig } from "../config";
import { RenewalUnavailable, type Oidc } from "./session";
export async function verifyIdentity(
  token: string,
  config: RuntimeConfig,
  nonce: string,
  keys: JWTVerifyGetKey,
) {
  const { payload } = await jwtVerify(token, keys, {
    issuer: config.issuer,
    audience: config.clientId,
    algorithms: ["RS256"],
    requiredClaims: ["iss", "aud", "exp", "sub", "sid", "nonce"],
  });
  if (
    payload.nonce !== nonce ||
    typeof payload.sub !== "string" ||
    !payload.sub ||
    typeof payload.sid !== "string" ||
    !payload.sid
  )
    throw new Error("身份验证失败");
  return { subject: payload.sub, sid: payload.sid };
}
export function businessReturnPath(
  value: unknown,
  origin: string,
): string | undefined {
  if (typeof value !== "string") return;
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin || url.search || url.hash) return;
    if (
      ["/", "/home", "/terminals"].includes(url.pathname) ||
      automationRoute(url.pathname) ||
      taskRoute(url.pathname)
    )
      return url.pathname;
    const route =
      /^\/workspaces\/([^/]+)\/(?:wecom(?:\/(?:install-operations|instances)\/([^/]+))?|channel-app-instances\/([^/]+)\/contacts|accounts(?:\/([^/]+)\/readiness)?)$/.exec(
        url.pathname,
      );
    if (
      route &&
      Check(InstallViewSchema.properties.operationId, route[1]) &&
      route
        .slice(2)
        .every(
          (part) =>
            part === undefined ||
            Check(InstallViewSchema.properties.operationId, part),
        )
    )
      return url.pathname;
  } catch {
    /* Invalid paths are discarded, never used as navigation destinations. */
  }
}
const prefix = "sage.oidc.";
async function renewalFetch(url: string, init: RequestInit): Promise<Response> {
  const response = await fetch(url, {
    cache: "no-store",
    mode: "same-origin",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    ...init,
  }).catch(() => {
    throw new RenewalUnavailable();
  });
  if (
    response.status >= 500 ||
    response.status === 429 ||
    response.status === 408
  )
    throw new RenewalUnavailable();
  if (!response.ok) throw new Error("登录已失效");
  return response;
}
export function createOidc(config: RuntimeConfig): Oidc {
  const store = new WebStorageStateStore({ prefix, store: sessionStorage });
  // OidcClient deliberately has no UserManager/UserStore: responses never persist tokens.
  const client = new OidcClient({
    authority: config.issuer,
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: "openid",
    loadUserInfo: false,
    stateStore: store,
    staleStateAgeInSeconds: 600,
    requestTimeoutInSeconds: 10,
    extraQueryParams: {
      claims: JSON.stringify({ id_token: { sid: { essential: true } } }),
    },
  });
  let generation = 0;
  let active: AbortController | undefined;
  function clear(preserveAuthorizationState = false) {
    ++generation;
    active?.abort();
    if (preserveAuthorizationState) return;
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(prefix)) sessionStorage.removeItem(key);
    }
  }
  return {
    clear,
    async renew() {
      const current = generation;
      const metadata = await client.metadataService.getMetadata();
      if (
        metadata.issuer !== config.issuer ||
        metadata.authorization_endpoint !== config.issuer + "/auth" ||
        metadata.token_endpoint !== config.issuer + "/token" ||
        metadata.jwks_uri !== config.issuer + "/jwks"
      )
        throw new Error("认证地址无效");
      const nonce = crypto.randomUUID();
      const request = await client.createSigninRequest({
        nonce,
        prompt: "none",
      });
      // The SDK generated state and verifier are scoped to this call, never a future navigation.
      await store.remove(request.state.id);
      if (current !== generation || !request.state.code_verifier)
        throw new Error("登录已取消");
      const abort = new AbortController();
      active = abort;
      const signal = AbortSignal.any([
        abort.signal,
        AbortSignal.timeout(10_000),
      ]);
      try {
        // Follow the issuer's same-origin 302 as data. Never render or run the returned HTML.
        const redirect = await renewalFetch(request.url, {
          credentials: "same-origin",
          redirect: "follow",
          signal,
        });
        const target = new URL(redirect.url);
        const params = target.searchParams;
        if (
          target.origin + target.pathname !== config.redirectUri ||
          target.hash ||
          target.username ||
          target.password ||
          params.getAll("state").length !== 1 ||
          params.get("state") !== request.state.id ||
          (params.has("iss") &&
            (params.getAll("iss").length !== 1 ||
              params.get("iss") !== config.issuer))
        )
          throw new Error("登录回调无效");
        if (
          ["temporarily_unavailable", "server_error"].includes(
            params.get("error") ?? "",
          )
        )
          throw new RenewalUnavailable();
        const code = params.get("code");
        if (
          current !== generation ||
          params.has("error") ||
          !code ||
          params.getAll("code").length !== 1
        )
          throw new Error("登录已失效");
        // Send the verifier exactly once. The SDK's top-level exchange follows HTTP redirects.
        const response = await renewalFetch(metadata.token_endpoint, {
          signal,
          method: "POST",
          body: new URLSearchParams({
            grant_type: "authorization_code",
            client_id: config.clientId,
            redirect_uri: config.redirectUri,
            code_verifier: request.state.code_verifier,
            code,
          }),
        });
        const token = await response.json().catch((error) => {
          if (signal.aborted || error instanceof TypeError)
            throw new RenewalUnavailable();
          throw error;
        });
        const expiresAt = Date.now() + token.expires_in * 1000;
        if (
          typeof token.access_token !== "string" ||
          !token.access_token ||
          typeof token.id_token !== "string" ||
          !token.id_token ||
          token.token_type?.toLowerCase() !== "bearer" ||
          !Number.isSafeInteger(token.expires_in) ||
          !Number.isSafeInteger(expiresAt) ||
          expiresAt <= Date.now() + 5_000
        )
          throw new Error("登录凭据无效");
        const identity = await verifyIdentity(
          token.id_token,
          config,
          nonce,
          createRemoteJWKSet(new URL(metadata.jwks_uri), {
            [customFetch]: (url, init) =>
              renewalFetch(url, { ...init, signal }),
          }),
        );
        if (current !== generation) throw new Error("登录已取消");
        return {
          ...identity,
          accessToken: token.access_token,
          idToken: token.id_token,
          expiresAt,
        };
      } finally {
        if (active === abort) active = undefined;
      }
    },
    async signIn(restore = false, options) {
      const current = generation;
      const returnPath = businessReturnPath(
        window.location.href,
        config.apiBaseUrl,
      );
      await client.clearStaleState();
      const request = await client.createSigninRequest({
        nonce: crypto.randomUUID(),
        state: {
          returnPath,
        },
        ...(options?.sameSessionOnly
          ? { prompt: "none" }
          : restore
            ? {}
            : { prompt: "login" }),
      });
      if (current !== generation) {
        await store.remove(request.state.id);
        return;
      }
      window.location.assign(request.url);
    },
    async callback(url) {
      const current = generation;
      let stateId: string | undefined;
      try {
        const { state } = await client.readSigninResponseState(url);
        stateId = state.id;
        if (
          !state.nonce ||
          Date.now() / 1000 - state.created > 600 ||
          state.authority !== config.issuer ||
          state.client_id !== config.clientId ||
          state.redirect_uri !== config.redirectUri
        )
          throw new Error("登录状态已失效");
        const response = await client.processSigninResponse(url);
        if (!response.id_token || !response.access_token)
          throw new Error("缺少登录凭据");
        const expiresAt = (response.expires_at ?? NaN) * 1000;
        if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now() + 5_000)
          throw new Error("登录凭据到期信息无效");
        const metadata = await client.metadataService.getMetadata();
        if (
          !metadata.jwks_uri ||
          new URL(metadata.jwks_uri).origin !== config.apiBaseUrl
        )
          throw new Error("身份密钥地址无效");
        const identity = await verifyIdentity(
          response.id_token,
          config,
          state.nonce,
          createRemoteJWKSet(new URL(metadata.jwks_uri)),
        );
        if (current !== generation) throw new Error("登录已取消");
        const data: unknown = state.data;
        const returnPath = businessReturnPath(
          data && typeof data === "object" && "returnPath" in data
            ? data.returnPath
            : undefined,
          config.apiBaseUrl,
        );
        return {
          returnPath,
          accessToken: response.access_token,
          idToken: response.id_token,
          ...identity,
          expiresAt,
        };
      } finally {
        if (stateId)
          await store.remove(
            stateId,
          ); /* Only remove the original operation, never a new login's state. */
      }
    },
  };
}
