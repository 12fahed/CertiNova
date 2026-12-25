# 012. Run two environments: local and production

- Status: Accepted
- Date: 2026-12-08

## Context

The project has one maintainer and volunteer contributors. Each environment needs its own Cloudflare resources, Supabase project, secrets and deploy steps. Each one adds cost and work.

Most logic runs on the device (ADR [001](001-build-local-first.md)). The server parts are small: the directory Worker and the Supabase schema. Both run locally: Wrangler emulates Workers, D1 and R2, and the Supabase CLI runs the full stack in Docker.

## Decision

We run two environments:

- Local: each developer runs the apps, the Worker (Wrangler) and Supabase (Supabase CLI) on their computer.
- Production: the public Cloudflare and Supabase resources.

We do not run a staging environment now. We will add one when we need it, for example when sync has many users.

## Consequences

- Less cost, fewer secrets and simpler deploys.
- Database migrations go from local to production with no middle step. We must test migrations locally against a copy of the production schema.
- Contributors need Docker to run Supabase locally.
- A bad deploy reaches users at once. We must keep deploys small and easy to roll back.
