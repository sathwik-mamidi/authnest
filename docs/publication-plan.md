# Authnest Publication Notes

This repository is the canonical public archive for Authnest. It presents the
retired product concept, a local demo, and selected historical implementation
snapshots without publishing raw production history or service material.

## Repository Boundary

- Keep `authnest` as the cleaned archive/demo repository.
- Preserve selected, sanitized historical source under `legacy/`.
- Treat old loose folders and private working copies as reviewed inputs, not
  public repositories.
- Do not copy credential files, private keys, PDFs, account reports, CSVs, zip
  backups, generated dependencies, or production infrastructure notes into this
  repo.

## Public History

The public GitHub branch should stay as a clean single-commit snapshot. Historical
source is acceptable as sanitized files in `legacy/`; old Git history and raw
production folders are intentionally excluded.

This keeps the public repository focused on:

- What Authnest was
- How the product was shaped
- A small runnable archive demo
- Selected source snapshots for architecture review
- No inherited production assumptions or old operational details

## Cloudflare Pages

The production website can be served from Cloudflare Pages using the static
`public/` folder.

Recommended setup:

- Build command: `npm run check`
- Build output directory: `public`
- Production branch: `main`
- Custom domain: `authnest.com`, if the domain is attached to the Pages project

For manual deployment:

```bash
npm run deploy:pages
```

The static deployment does not run `index.js`; it uses the generated
`public/archive-data.js` bundle and browser-side demo logic.

## Ongoing Checks

- Run `npm run check` before publishing changes.
- Regenerate `public/archive-data.js` after editing `src/archive-data.js`.
- Keep retired OAuth/API/discovery paths returning archive or sunset responses.
- Keep the `legacy/` snapshots inert and free of live third-party scripts or
  credentials.
