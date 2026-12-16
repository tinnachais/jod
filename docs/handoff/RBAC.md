# RBAC & Authorization
Guest public access only; logged-in driver owns personal records. Staff identity federated via PSS ID where configured. A role is permission + scope, not a global bypass. Resolve org from resource server-side; reject client-supplied org mismatch. A user can be a consumer and have memberships in multiple operators. PSS is a tenant, never automatically platform admin.
| Action | Guest | Driver | Site mgr | Org admin/owner | Integrator | Moderator | Ops | Support | Finance | Platform admin |
|---|---|---|---|---|---|---|---|---|---|---|
| Published catalog/search | R | R | R | R | R | R | R | R | R | R |
| Favorites/profile/reports | — | own RW | own RW | own RW | own RW | own RW | own RW | own RW | own RW | own RW |
| Catalog draft/edit/submit | — | — | site RW | org RW | R assigned | review R | R | scoped R | — | R |
| Claim organization/site | — | — | — | org submit | — | review | R | R | — | oversight |
| View feed/mappings | — | — | site R | org R | assigned RW proposal | R | RW | scoped R | — | oversight |
| Enable/rotate/revoke credentials | — | — | — | request | request | — | execute | — | — | oversight |
| Make source authoritative | — | — | — | request | request | review R | execute | — | — | oversight |
| Approve/publish site | — | — | — | — | — | execute | — | — | — | override with reason |
| Merge/suspend catalog | — | — | — | request | — | propose | suspend feed | — | — | execute |
| Manage own org membership | — | — | — | org RW (no platform roles) | — | — | — | — | — | platform-scoped |
| Report moderation | — | own R | assigned R | org R | — | resolve | triage | triage | — | oversight |
| Booking | — | own RW | site R/checkin | org R | — | — | incident R | scoped R | R | oversight |
| Booking inventory | — | — | site proposal | org RW | — | — | R | — | — | oversight |
| Refund / reconciliation | — | request | — | org read | — | — | — | case request | approved scope RW | oversight |
| Audit logs | — | own request | site subset | org scoped | own connector | own actions | integration logs | case logs | finance logs | platform restricted |
| Privacy handling | — | own request | — | — | — | — | — | assigned request | financial retention only | approved privacy role |
R read; RW scoped write. Platform admins should not routinely access personal data; privileged actions require audit and reason; financial approval separation for refunds and payouts. Analyst role org-scoped aggregate read only. Service identity scopes include connect:availability:write per integration mapping, outbox worker, media sanitizer; cannot impersonate user. Deny by default, enforce every endpoint and background job. Test direct object references, org switching, expired role tokens, suspended tenant, revoked keys and attempts to assign platform role.
