import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import helmet from "helmet";
import { productArchive } from "./archive-data.js";
import { assertArchiveData } from "./archive-validation.js";

const currentFile = fileURLToPath(import.meta.url);
const currentDirectory = path.dirname(currentFile);
const repositoryRoot = path.resolve(currentDirectory, "..");

export const SUNSET_DATE = "April 2, 2026";
export const DEMO_SCOPE = "openid email offline_access";
export const DEMO_CODE_TTL_MS = 5 * 60 * 1000;
export const legacyPathPattern =
  /^\/(?:oauth2|\.well-known)(?:\/.*)?$|^\/api\/(?!archive$|demo(?:\/|$))(?:.*)?$/;

export function createArchiveApp(options = {}) {
  const {
    archive = productArchive,
    archivePage = path.join(repositoryRoot, "public", "index.html"),
    now = Date.now,
    randomId = cryptoRandomId,
    staticDir = path.join(repositoryRoot, "public"),
  } = options;

  assertArchiveData(archive);

  const app = express();
  const demoCodes = new Map();
  const retiredResponse = createRetiredResponse();

  app.disable("x-powered-by");
  app.set("trust proxy", true);
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          "base-uri": ["'self'"],
          "connect-src": ["'self'"],
          "default-src": ["'self'"],
          "form-action": ["'self'"],
          "frame-ancestors": ["'self'"],
          "img-src": ["'self'", "data:"],
          "object-src": ["'none'"],
          "script-src": ["'self'"],
          "style-src": ["'self'"],
        },
      },
    })
  );
  app.use(express.json({ limit: "24kb" }));
  app.use(handleJsonParseError);

  app.use((req, res, next) => {
    if (req.hostname.toLowerCase() === "www.authnest.com") {
      return res.redirect(301, `https://authnest.com${req.originalUrl}`);
    }

    next();
  });

  app.use(
    express.static(staticDir, {
      index: false,
      maxAge: "1h",
    })
  );

  app.get("/health", (req, res) => {
    res.json({
      status: "ok",
      mode: "archive",
      service: "authnest",
      sunsetDate: SUNSET_DATE,
    });
  });

  app.get("/api/archive", (req, res) => {
    res.json(archive);
  });

  app.post("/api/demo/authorize", (req, res) => {
    const clientId = readStringField(req.body, "clientId");
    const redirectUri = readStringField(req.body, "redirectUri");
    const email = readStringField(req.body, "email");

    if (!clientId || !redirectUri || !email) {
      return res.status(400).json({
        error: "invalid_request",
        message: "clientId, redirectUri, and email are required.",
      });
    }

    const application = archive.demoApplications.find(
      (demoApplication) => demoApplication.clientId === clientId
    );

    if (!application) {
      return res.status(400).json({
        error: "invalid_client",
        message: "Unknown demo client.",
      });
    }

    if (!application.redirectUris.includes(redirectUri)) {
      return res.status(400).json({
        error: "invalid_redirect_uri",
        message: "Redirect URI is not registered for this demo app.",
      });
    }

    const emailAccount = archive.demoUser.emailAccounts.find(
      (account) => account.email === email
    );

    if (!emailAccount) {
      return res.status(400).json({
        error: "invalid_email",
        message: "Selected email is not available in the demo profile.",
      });
    }

    if (!emailAccount.allowedApps.includes(application.id)) {
      return res.status(403).json({
        error: "access_denied",
        message:
          "This demo email is blocked by the app's access policy. Select another identity.",
      });
    }

    const currentTime = now();
    pruneExpiredDemoCodes(demoCodes, currentTime);

    const code = `demo_code_${randomId()}`;
    const expiresAt = currentTime + DEMO_CODE_TTL_MS;
    demoCodes.set(code, {
      application,
      emailAccount,
      expiresAt,
      scope: DEMO_SCOPE,
    });

    const callback = new URL(redirectUri);
    callback.searchParams.set("code", code);
    callback.searchParams.set("state", "archive-demo");

    res.status(201).json({
      code,
      expiresIn: DEMO_CODE_TTL_MS / 1000,
      redirectUri: callback.toString(),
      selectedIdentity: {
        email: emailAccount.email,
        label: emailAccount.label,
      },
      application: {
        name: application.name,
        policy: application.policy,
      },
    });
  });

  app.post("/api/demo/token", (req, res) => {
    const code = readStringField(req.body, "code");

    if (!code) {
      return res.status(400).json({
        error: "invalid_request",
        message: "code is required.",
      });
    }

    const authorization = demoCodes.get(code);

    if (!authorization || authorization.expiresAt < now()) {
      demoCodes.delete(code);

      return res.status(400).json({
        error: "invalid_grant",
        message: "Demo authorization code is invalid or expired.",
      });
    }

    demoCodes.delete(code);

    res.json({
      token_type: "Bearer",
      expires_in: 3600,
      access_token: `demo_access_${randomId()}`,
      id_token: "demo.id-token.payload",
      refresh_token: `demo_refresh_${randomId()}`,
      scope: authorization.scope,
      userinfo: {
        sub: archive.demoUser.id,
        email: authorization.emailAccount.email,
        email_verified: true,
        app: authorization.application.name,
      },
    });
  });

  app.all(legacyPathPattern, (req, res) => {
    res.status(410).json(retiredResponse);
  });

  app.use((req, res) => {
    if (req.method === "GET" || req.method === "HEAD") {
      return res.sendFile(archivePage);
    }

    res.status(410);

    if (req.accepts("json")) {
      return res.json(retiredResponse);
    }

    return res.sendFile(archivePage);
  });

  return app;
}

function createRetiredResponse() {
  return {
    status: "sunset",
    service: "authnest",
    sunsetDate: SUNSET_DATE,
    message:
      "Authnest has been retired. Live sign-ins, mailboxes, developer integrations, and OAuth endpoints are no longer available.",
    archive:
      "This repository now contains a public-safe product archive and local demo only.",
  };
}

function handleJsonParseError(error, req, res, next) {
  if (error instanceof SyntaxError && "body" in error) {
    return res.status(400).json({
      error: "invalid_json",
      message: "Request body must be valid JSON.",
    });
  }

  next(error);
}

function readStringField(body, fieldName) {
  const value = body?.[fieldName];

  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function pruneExpiredDemoCodes(demoCodes, currentTime) {
  for (const [code, authorization] of demoCodes.entries()) {
    if (authorization.expiresAt < currentTime) {
      demoCodes.delete(code);
    }
  }
}

function cryptoRandomId() {
  return randomBytes(6).toString("hex");
}
