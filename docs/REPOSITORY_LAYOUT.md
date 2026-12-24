# FitBike Repository and Data Separation

## Purpose

This repository separates files required to build and operate FitBike from
research, generated outputs, and disposable work artifacts. The layout is
designed so that a clean Git checkout on another laptop contains the documents
needed for ongoing work without accidentally including local audit data in a
service deployment.

## Commit and deployment boundary

Commit files that are required to build, operate, verify, or maintain the
service:

- `src/`: application code, API, services, and UI
- `public/`: assets intentionally served by the application
- `supabase/migrations/` and production Supabase functions
- `docs/00_ai/`, `docs/01_product/`, `docs/02_framework/`,
  `docs/03_service_modules/`, and `docs/04_database_schema/`
- `docs/tasks/`: active task handoffs needed across sessions or laptops
- `docs/history/tasks/`: retained implementation history
- project configuration and package manifests

Do not commit local or disposable material:

- `outputs/`: Excel, CSV, ZIP, audit results, and local service packages
- `backup/`: recoverable cleanup archives scheduled for later disposal
- generated image batches and downloaded source assets
- `supabase/.temp/` and Python cache files
- one-off research scripts unless they are intentionally promoted into a
  maintained tool under `scripts/`

## Data ownership

- Supabase Database is the production source of truth for model-year and
  fitment records.
- Supabase Storage is the production source of truth for service images.
- `outputs/` contains evidence and import history, not runtime data.
- `backup/` is a local recovery area, not an archive that the service reads.

## Task document rule

- Ongoing, cross-session work belongs in `docs/tasks/<task-slug>/WORK.md`.
- Durable implementation history belongs in `docs/history/tasks/`.
- A one-time result, raw research bundle, or generated artifact belongs in
  `backup/` or `outputs/` and must not become a service dependency.

## Pre-commit check

Before committing, confirm that only intentional files are staged:

```text
git status --short
git diff --cached --name-only
```

If a local artifact is needed in Git later, promote it deliberately to the
appropriate `docs/`, `src/`, `public/`, or `supabase/` location instead of
using `git add -f` on `outputs/` or `backup/`.
