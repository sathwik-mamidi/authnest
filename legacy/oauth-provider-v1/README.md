# Authnest OAuth Provider V1

This is a sanitized source snapshot from the earlier Authnest B2B social-login
prototype.

It preserves representative code for:

- vhost-based Express apps for user, developer, and API subdomains
- Redis-backed OAuth authorization codes, access tokens, and refresh tokens
- JWT/OIDC token issuance using signing keys supplied through environment
  variables
- developer app/client configuration and redirect URI validation
- email-domain, provider, and disposable-email filtering
- browser-side developer and user authorization screens
- public OAuth integration documentation

The original runtime files are not included. This snapshot excludes `.env`
files, PEM keypairs, generated dependencies, logs, billing credentials, and
production account material.

`package.legacy.json` records the historical dependency shape without making
this directory an installable package in the current archive repo.
