import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import * as XLSX from "xlsx";
import {
  DEFAULT_SHAREPOINT_TIMETABLE_URL,
  parseTimetableWorkbook
} from "../../shared/timetableWorkbook.js";

const GRAPH_BASE = "https://graph.microsoft.com/v1.0";
const DEFAULT_SCOPES = "openid profile offline_access User.Read Files.Read Sites.Read.All";
const PENDING_STATE_TTL_MS = 10 * 60 * 1000;

const pendingAuthStates = new Map();

function cleanExpiredStates() {
  const now = Date.now();
  for (const [key, val] of pendingAuthStates.entries()) {
    if (now - val.createdAt > PENDING_STATE_TTL_MS) {
      pendingAuthStates.delete(key);
    }
  }
}

export function getMicrosoftConfig(req = null) {
  const clientId = String(process.env.MICROSOFT_CLIENT_ID || process.env.AZURE_CLIENT_ID || "").trim();
  const clientSecret = String(
    process.env.MICROSOFT_CLIENT_SECRET || process.env.AZURE_CLIENT_SECRET || ""
  ).trim();
  const tenantId = String(
    process.env.MICROSOFT_TENANT_ID || process.env.AZURE_TENANT_ID || "common"
  ).trim();

  let redirectUri = String(
    process.env.MICROSOFT_REDIRECT_URI || process.env.AZURE_REDIRECT_URI || ""
  ).trim();

  if (!redirectUri && req) {
    const proto = req.headers["x-forwarded-proto"] || req.protocol || "http";
    const host = req.headers["x-forwarded-host"] || req.get?.("host") || "localhost:5000";
    redirectUri = `${proto}://${host}/api/microsoft/auth/callback`;
  } else if (!redirectUri) {
    redirectUri = "http://localhost:5000/api/microsoft/auth/callback";
  }

  const defaultShareUrl = String(
    process.env.SHAREPOINT_TIMETABLE_URL || DEFAULT_SHAREPOINT_TIMETABLE_URL
  ).trim();

  const missingEnvVars = [];
  if (!clientId) missingEnvVars.push("MICROSOFT_CLIENT_ID");

  return {
    clientId,
    clientSecret,
    tenantId,
    redirectUri,
    defaultShareUrl,
    configured: Boolean(clientId),
    missingEnvVars
  };
}

/**
 * Encodes a SharePoint / OneDrive sharing URL into a Microsoft Graph `u!<base64url>` shareId.
 */
export function encodeSharePointShareId(sharingUrl) {
  const clean = String(sharingUrl || "").trim();
  const base64 = Buffer.from(clean, "utf8").toString("base64");
  const base64Url = base64.replace(/=+$/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  return `u!${base64Url}`;
}

export function stripTransientShareParams(sharingUrl) {
  try {
    const url = new URL(sharingUrl);
    url.searchParams.delete("rtime");
    return url.toString();
  } catch {
    return sharingUrl;
  }
}

function readTokenStore(oauthFile) {
  try {
    if (!fs.existsSync(oauthFile)) return null;
    const raw = fs.readFileSync(oauthFile, "utf8");
    return raw.trim() ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeTokenStore(oauthFile, payload) {
  const dir = path.dirname(oauthFile);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(oauthFile, JSON.stringify(payload, null, 2), "utf8");
}

function clearTokenStore(oauthFile) {
  try {
    if (fs.existsSync(oauthFile)) fs.unlinkSync(oauthFile);
  } catch {
    // Ignore file delete errors
  }
}

function generatePkcePair() {
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function createMicrosoftAuthUrl({ req, oauthFile, returnTo = "/" }) {
  const cfg = getMicrosoftConfig(req);
  if (!cfg.configured) {
    return {
      error: "Microsoft Entra ID OAuth is not configured on the server.",
      missingEnvVars: cfg.missingEnvVars,
      redirectUri: cfg.redirectUri
    };
  }

  cleanExpiredStates();
  const state = crypto.randomBytes(24).toString("hex");
  const { verifier, challenge } = generatePkcePair();

  pendingAuthStates.set(state, {
    codeVerifier: verifier,
    redirectUri: cfg.redirectUri,
    returnTo,
    createdAt: Date.now()
  });

  const params = new URLSearchParams({
    client_id: cfg.clientId,
    response_type: "code",
    redirect_uri: cfg.redirectUri,
    response_mode: "query",
    scope: DEFAULT_SCOPES,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account"
  });

  const authUrl = `https://login.microsoftonline.com/${encodeURIComponent(
    cfg.tenantId
  )}/oauth2/v2.0/authorize?${params.toString()}`;

  return { authUrl, state, redirectUri: cfg.redirectUri };
}

export async function handleMicrosoftAuthCallback({ query, req, oauthFile }) {
  const { code, state, error, error_description: errorDesc } = query || {};
  if (error) {
    return {
      success: false,
      status: 400,
      error: errorDesc || `Microsoft login failed: ${error}`
    };
  }

  cleanExpiredStates();
  const pending = pendingAuthStates.get(String(state || ""));
  pendingAuthStates.delete(String(state || ""));

  if (!pending || !code) {
    return {
      success: false,
      status: 400,
      error: "Invalid or expired Microsoft OAuth state. Please start sign-in again."
    };
  }

  const cfg = getMicrosoftConfig(req);
  if (!cfg.configured) {
    return {
      success: false,
      status: 500,
      error: "Microsoft Entra ID client configuration is missing."
    };
  }

  const tokenParams = new URLSearchParams({
    client_id: cfg.clientId,
    grant_type: "authorization_code",
    code: String(code),
    redirect_uri: pending.redirectUri,
    code_verifier: pending.codeVerifier,
    scope: DEFAULT_SCOPES
  });

  if (cfg.clientSecret) {
    tokenParams.set("client_secret", cfg.clientSecret);
  }

  const tokenRes = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(cfg.tenantId)}/oauth2/v2.0/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: tokenParams.toString()
    }
  );

  const tokenJson = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenJson.access_token) {
    return {
      success: false,
      status: tokenRes.status || 400,
      error: tokenJson.error_description || tokenJson.error || "Failed to exchange OAuth code."
    };
  }

  let profile = { displayName: "", mail: "", userPrincipalName: "" };
  try {
    const meRes = await fetch(`${GRAPH_BASE}/me?$select=displayName,mail,userPrincipalName`, {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` }
    });
    if (meRes.ok) {
      profile = await meRes.json();
    }
  } catch {
    // Non-fatal if profile fetch fails
  }

  const expiresAt = Date.now() + (Number(tokenJson.expires_in) || 3600) * 1000;
  writeTokenStore(oauthFile, {
    accessToken: tokenJson.access_token,
    refreshToken: tokenJson.refresh_token || "",
    expiresAt,
    scope: tokenJson.scope || DEFAULT_SCOPES,
    accountName: profile.displayName || "",
    accountEmail: profile.mail || profile.userPrincipalName || "",
    updatedAt: new Date().toISOString()
  });

  return {
    success: true,
    returnTo: pending.returnTo || "/",
    accountName: profile.displayName || "",
    accountEmail: profile.mail || profile.userPrincipalName || ""
  };
}

export function getMicrosoftAuthPublicStatus({ req, oauthFile }) {
  const cfg = getMicrosoftConfig(req);
  const store = readTokenStore(oauthFile);
  const hasRefresh = Boolean(store?.refreshToken);
  const hasValidAccess = Boolean(store?.accessToken && store?.expiresAt > Date.now() + 60_000);

  return {
    configured: cfg.configured,
    authenticated: Boolean(cfg.configured && store?.accessToken && (hasValidAccess || hasRefresh)),
    tokenExpired: Boolean(store?.accessToken && !hasValidAccess && !hasRefresh),
    accountName: store?.accountName || "",
    accountEmail: store?.accountEmail || "",
    tenantId: cfg.tenantId,
    redirectUri: cfg.redirectUri,
    defaultShareUrl: cfg.defaultShareUrl,
    missingEnvVars: cfg.missingEnvVars
  };
}

export function disconnectMicrosoftAuth(oauthFile) {
  clearTokenStore(oauthFile);
}

async function getValidAccessToken({ req, oauthFile, forceRefresh = false }) {
  const cfg = getMicrosoftConfig(req);
  if (!cfg.configured) {
    const err = new Error(
      "Microsoft Entra ID is not configured. Set MICROSOFT_CLIENT_ID (and MICROSOFT_CLIENT_SECRET for confidential apps) or upload the Excel file manually."
    );
    err.status = 400;
    err.code = "MS_NOT_CONFIGURED";
    throw err;
  }

  const store = readTokenStore(oauthFile);
  if (!store || !store.accessToken) {
    const err = new Error("Microsoft account sign-in is required to read the SharePoint workbook.");
    err.status = 401;
    err.code = "MS_AUTH_REQUIRED";
    throw err;
  }

  const needsRefresh = forceRefresh || !store.expiresAt || store.expiresAt <= Date.now() + 120_000;
  if (!needsRefresh) {
    return store.accessToken;
  }

  if (!store.refreshToken) {
    const err = new Error("Microsoft session expired. Please sign in again.");
    err.status = 401;
    err.code = "MS_TOKEN_EXPIRED";
    throw err;
  }

  const refreshParams = new URLSearchParams({
    client_id: cfg.clientId,
    grant_type: "refresh_token",
    refresh_token: store.refreshToken,
    scope: DEFAULT_SCOPES
  });
  if (cfg.clientSecret) {
    refreshParams.set("client_secret", cfg.clientSecret);
  }

  const res = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(cfg.tenantId)}/oauth2/v2.0/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: refreshParams.toString()
    }
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    clearTokenStore(oauthFile);
    const err = new Error(
      json.error_description || "Microsoft token refresh failed. Please reconnect your Microsoft account."
    );
    err.status = 401;
    err.code = "MS_TOKEN_EXPIRED";
    throw err;
  }

  const updatedStore = {
    ...store,
    accessToken: json.access_token,
    refreshToken: json.refresh_token || store.refreshToken,
    expiresAt: Date.now() + (Number(json.expires_in) || 3600) * 1000,
    updatedAt: new Date().toISOString()
  };
  writeTokenStore(oauthFile, updatedStore);
  return updatedStore.accessToken;
}

async function graphFetchWithRetry({ url, req, oauthFile, responseType = "json" }) {
  let token = await getValidAccessToken({ req, oauthFile, forceRefresh: false });
  let res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (res.status === 401) {
    token = await getValidAccessToken({ req, oauthFile, forceRefresh: true });
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` }
    });
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const graphMsg = errBody?.error?.message || `Microsoft Graph error (${res.status})`;
    let friendly = graphMsg;
    if (res.status === 401) {
      friendly = "Microsoft access token expired or invalid. Please sign in again.";
    } else if (res.status === 403) {
      friendly =
        "Access denied by SharePoint/Microsoft Graph (403). Verify your account can open this SharePoint file and Files.Read / Sites.Read.All permissions are granted.";
    } else if (res.status === 404) {
      friendly = "SharePoint timetable workbook not found for the supplied link (404).";
    }
    const err = new Error(friendly);
    err.status = res.status;
    err.code = res.status === 403 ? "SHAREPOINT_ACCESS_DENIED" : "GRAPH_ERROR";
    throw err;
  }

  if (responseType === "buffer") {
    return Buffer.from(await res.arrayBuffer());
  }
  return res.json();
}

/**
 * Fallback Graph workbook worksheet range reader if `/content` stream is unavailable.
 */
async function fetchWorkbookViaGraphWorksheets({ shareId, req, oauthFile }) {
  const sheetsRes = await graphFetchWithRetry({
    url: `${GRAPH_BASE}/shares/${encodeURIComponent(shareId)}/driveItem/workbook/worksheets`,
    req,
    oauthFile,
    responseType: "json"
  });

  const sheets = Array.isArray(sheetsRes?.value) ? sheetsRes.value : [];
  const wb = XLSX.utils.book_new();

  for (const sheet of sheets) {
    const rangeRes = await graphFetchWithRetry({
      url: `${GRAPH_BASE}/shares/${encodeURIComponent(
        shareId
      )}/driveItem/workbook/worksheets/${encodeURIComponent(sheet.id)}/usedRange(valuesOnly=true)`,
      req,
      oauthFile,
      responseType: "json"
    });
    const values = Array.isArray(rangeRes?.values) ? rangeRes.values : [];
    const ws = XLSX.utils.aoa_to_sheet(values);
    XLSX.utils.book_append_sheet(wb, ws, sheet.name || "Sheet1");
  }

  return parseTimetableWorkbook(wb);
}

/**
 * Synchronizes timetable data from the supplied SharePoint Excel URL via Microsoft Graph,
 * using ETag/lastModifiedDateTime checks to avoid redundant full workbook downloads.
 */
export async function syncTimetableFromSharePoint({
  shareUrl,
  force = false,
  req,
  oauthFile,
  cachedMeta = null,
  cachedEntriesCount = 0
}) {
  const cfg = getMicrosoftConfig(req);
  const targetUrl = String(shareUrl || cfg.defaultShareUrl || DEFAULT_SHAREPOINT_TIMETABLE_URL).trim();
  if (!targetUrl) {
    const err = new Error("SharePoint timetable link is required.");
    err.status = 400;
    throw err;
  }

  let shareId = encodeSharePointShareId(targetUrl);
  let driveItem;
  try {
    driveItem = await graphFetchWithRetry({
      url: `${GRAPH_BASE}/shares/${encodeURIComponent(
        shareId
      )}/driveItem?$select=id,name,webUrl,lastModifiedDateTime,eTag`,
      req,
      oauthFile,
      responseType: "json"
    });
  } catch (err) {
    if (err.status === 404) {
      const stripped = stripTransientShareParams(targetUrl);
      if (stripped !== targetUrl) {
        shareId = encodeSharePointShareId(stripped);
        driveItem = await graphFetchWithRetry({
          url: `${GRAPH_BASE}/shares/${encodeURIComponent(
            shareId
          )}/driveItem?$select=id,name,webUrl,lastModifiedDateTime,eTag`,
          req,
          oauthFile,
          responseType: "json"
        });
      } else {
        throw err;
      }
    } else {
      throw err;
    }
  }

  // Skip full workbook download when remote eTag/modified timestamp matches cached sync
  if (
    !force &&
    cachedEntriesCount > 0 &&
    cachedMeta?.sharePointUrl === targetUrl &&
    ((driveItem?.eTag && cachedMeta?.eTag === driveItem.eTag) ||
      (driveItem?.lastModifiedDateTime &&
        cachedMeta?.remoteLastModified === driveItem.lastModifiedDateTime))
  ) {
    return {
      notModified: true,
      workbookName: driveItem?.name || cachedMeta?.workbookName || "",
      eTag: driveItem?.eTag || cachedMeta?.eTag || "",
      remoteLastModified: driveItem?.lastModifiedDateTime || cachedMeta?.remoteLastModified || "",
      sharePointUrl: targetUrl
    };
  }

  let parsed;
  try {
    const buffer = await graphFetchWithRetry({
      url: `${GRAPH_BASE}/shares/${encodeURIComponent(shareId)}/driveItem/content`,
      req,
      oauthFile,
      responseType: "buffer"
    });
    parsed = parseTimetableWorkbook(buffer);
  } catch (contentErr) {
    if (contentErr.status === 401 || contentErr.status === 403) {
      throw contentErr;
    }
    parsed = await fetchWorkbookViaGraphWorksheets({ shareId, req, oauthFile });
  }

  return {
    notModified: false,
    workbookName: driveItem?.name || "SharePoint Timetable.xlsx",
    eTag: driveItem?.eTag || "",
    remoteLastModified: driveItem?.lastModifiedDateTime || "",
    sharePointUrl: targetUrl,
    ...parsed
  };
}
