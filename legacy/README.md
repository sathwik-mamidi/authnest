# Authnest Legacy Source Snapshots

This directory preserves selected historical Authnest implementation code after
the service was retired. It is here for portfolio and architecture review only;
the live sunset site is still the static archive in `public/`.

The legacy snapshots are intentionally incomplete runtime archives. They exclude
production credentials, `.env` files, PEM keys, logs, account exports, generated
dependencies, upload examples, production infrastructure notes, and loose
personal data.

## Included

- `oauth-provider-v1/` - selected source from the earlier B2B OAuth provider.
  It shows the Redis-backed authorization-code flow, token endpoints, developer
  app management routes, user authorization screens, email-provider filtering,
  and OAuth integration documentation.
- `ejs-email-identity/` - selected source from the later app-email identity
  prototype. It shows the EJS dashboard, user/developer services, OAuth service,
  SMTP/SES email-processing experiments, and local OAuth client demo.

## Not Included

- `Authnest 2/` was an overlapping pivot of the v1 implementation. It contained
  generated dependencies, logs, PEM keys, `.env` credentials, and one source file
  with a hardcoded email API key. Useful product concepts from it are already
  represented in the archive UI and project-history docs.
- `authnest files/` contained production notes, credential CSVs, account exports,
  PDFs, and Google Takeout data. It should not be published.
- Old `node_modules/`, lockfiles, logs, and local runtime artifacts were not
  copied into these snapshots.

## Safety Notes

The files here should not be deployed as-is. They reference retired domains and
environment variable names from the old service, and they predate the cleaned
public archive. Treat them as historical source, not current production code.
