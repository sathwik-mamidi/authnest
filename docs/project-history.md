# Authnest Project History

Authnest went through multiple product shapes before it was retired. This repo
preserves the useful story and a runnable product demo without restoring the old
production runtime.

## V1: B2B Social Login

The older `authnest-v1` local folder represents the first full product snapshot.
It focused on a developer-facing social-login platform for B2B SaaS apps.

Core ideas:

- Developer portal for creating apps and OAuth clients
- Redirect URI and client-secret management
- Email-domain allow and block lists
- Disposable-email and consumer-provider filtering
- Custom profile fields and OAuth scopes
- User account pages for selecting which email identity to share
- OAuth 2.0 endpoints for authorization, token exchange, userinfo,
  introspection, revocation, tokeninfo, and JWKS

The raw source for this version required review before publication. This repo
keeps only the sanitized historical snapshot under `legacy/oauth-provider-v1/`.

## V2: Dedicated App Email Identity

The later Authnest work in the main repo history broadened the product into a
consumer app-email identity system. The idea was that users could create a
dedicated Authnest email identity for app signups and app communication, keeping
their personal inbox private.

Core ideas:

- `@authnest.com`-style app email identities
- User dashboard for app-linked email accounts
- Backup email verification
- App authorization history
- Developer dashboard and OAuth app setup
- Inbound email processing experiments using cloud email infrastructure
- Storage of email metadata and attachments for a focused app inbox

This was the most complete version of the concept, but it carried the highest
publication risk because it depended on live-service infrastructure assumptions.

## Archive Repo

The current repo is the canonical public representation:

- It is runnable with only Node.js dependencies.
- It keeps the product idea visible through UI, docs, and demo endpoints.
- It returns `410 Gone` for old live OAuth/API paths.
- It avoids credentials, cloud resources, user data, inbox data, and production
  signing keys.
- It is intended to be published with clean Git history.

## Legacy Source Snapshots

After the public sunset site was published, selected historical source was
curated into `legacy/` so the implementation work can be reviewed without
restoring unsafe production material.

Included snapshots:

- `legacy/oauth-provider-v1/` preserves the earlier OAuth provider source:
  developer app setup, Redis-backed OAuth endpoints, token handling,
  email-provider filtering, and representative user/developer UI files.
- `legacy/ejs-email-identity/` preserves the later EJS app-email prototype:
  dashboards, Redis services, OAuth service, OTP flow, SMTP/SES experiments,
  and a local OAuth client demo.

Excluded material:

- `.env` files, private keys, logs, credential CSVs, generated dependencies,
  upload examples, account exports, PDFs, and production infrastructure notes.
- The overlapping `Authnest 2` folder, because it duplicated the older OAuth
  provider shape and contained local secrets.
- The loose `authnest files` folder, because it contained production and account
  material that should not be public.
