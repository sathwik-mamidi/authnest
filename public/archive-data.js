window.AUTHNEST_ARCHIVE = {
  "status": {
    "name": "Authnest",
    "state": "retired",
    "retiredOn": "2026-04-02",
    "repositoryMode": "public archive and local demo"
  },
  "positioning": "Authnest explored consumer-controlled sign-in: users could keep app logins and app email separate from their personal inbox, while developers got OAuth-style integration and stricter email access policies.",
  "pivots": [
    {
      "period": "V1",
      "title": "B2B social login for professional identities",
      "summary": "A developer-facing OAuth provider with app setup, client credentials, redirect URIs, scopes, profile fields, domain allow/block lists, and disposable-email controls."
    },
    {
      "period": "V2",
      "title": "Dedicated email identity for app signups",
      "summary": "A consumer dashboard for @authnest.com-style identities, login history, app authorization, backup email verification, and inbound email processing."
    },
    {
      "period": "Archive",
      "title": "Retired service, preserved product concept",
      "summary": "The live service is off. This repo keeps a safe, runnable representation of the idea without real user data, production credentials, or cloud dependencies."
    }
  ],
  "productSurfaces": [
    {
      "name": "User identity hub",
      "details": "Users managed dedicated app email identities, app access, login history, and recovery email verification."
    },
    {
      "name": "Developer console",
      "details": "Developers created apps, configured OAuth clients, redirect URIs, scopes, profile fields, and access policies."
    },
    {
      "name": "OAuth/OIDC provider",
      "details": "Authorization-code flow, token exchange, refresh tokens, userinfo, tokeninfo, introspection, revocation, and JWKS distribution."
    },
    {
      "name": "Email pipeline",
      "details": "A later architecture explored receiving @authnest.com mail, storing metadata, and surfacing app communication in a focused inbox."
    }
  ],
  "technicalShape": [
    "Node.js and Express route layer",
    "Redis-backed sessions, auth codes, refresh tokens, and app metadata",
    "JWT/OIDC token issuance with RSA signing",
    "Developer and user dashboards in static HTML, CSS, and browser JavaScript",
    "AWS SES, S3, Lambda, and DynamoDB experiments for inbound email processing",
    "Rate limits, input validation, Cloudflare-aware IP handling, and audit logging"
  ],
  "demoApplications": [
    {
      "id": "app_workboard",
      "name": "Workboard CRM",
      "clientId": "demo_client_workboard",
      "redirectUris": [
        "https://workboard.example/callback"
      ],
      "policy": "Allows verified professional identities and blocks disposable email providers."
    },
    {
      "id": "app_launchlist",
      "name": "Launchlist",
      "clientId": "demo_client_launchlist",
      "redirectUris": [
        "https://launchlist.example/auth/callback"
      ],
      "policy": "Accepts dedicated Authnest email identities for newsletter and product access."
    }
  ],
  "demoUser": {
    "id": "usr_archive_demo",
    "name": "Demo User",
    "emailAccounts": [
      {
        "label": "Primary app identity",
        "email": "sathwik@authnest.com",
        "allowedApps": [
          "app_workboard",
          "app_launchlist"
        ]
      },
      {
        "label": "Side-project identity",
        "email": "builder@authnest.com",
        "allowedApps": [
          "app_launchlist"
        ]
      }
    ]
  },
  "legacyEndpoints": [
    {
      "method": "GET",
      "path": "/oauth2/authorize",
      "purpose": "User consent screen for OAuth authorization-code flow."
    },
    {
      "method": "POST",
      "path": "/oauth2/token",
      "purpose": "Code exchange, refresh-token rotation, and ID-token issuance."
    },
    {
      "method": "GET",
      "path": "/oauth2/userinfo",
      "purpose": "OpenID Connect user claims for integrated apps."
    },
    {
      "method": "POST",
      "path": "/oauth2/introspect",
      "purpose": "Access-token status checks for backend services."
    },
    {
      "method": "POST",
      "path": "/oauth2/revoke",
      "purpose": "Access-token and refresh-token revocation."
    },
    {
      "method": "GET",
      "path": "/.well-known/jwks.json",
      "purpose": "Public signing keys for ID-token verification."
    }
  ]
};
