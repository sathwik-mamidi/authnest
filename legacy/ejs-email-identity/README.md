# Authnest EJS Email Identity Prototype

This is a sanitized source snapshot from the later Authnest app-email identity
prototype.

It preserves representative code for:

- EJS-based user and developer dashboards
- Redis-backed user, developer, OAuth, and OTP services
- app-specific `@authnest.com` email identity generation
- OAuth authorization-code and token exchange routes
- local SMTP/Maildev style sending and receiving experiments
- SES receiver experiments using local/test configuration
- a small OAuth client demo app

The original runtime files are not included. This snapshot excludes `.env`
files, generated dependencies, logs, upload examples, production credentials,
account exports, and old nested app archives.

`package.legacy.json` records the historical dependency shape without making
this directory an installable package in the current archive repo.
