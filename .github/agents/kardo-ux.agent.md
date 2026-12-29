---
name: kardo-ux
description: Audit Kardo across Studio, admin, POS, public site, portal, desktop and Android. Return a prioritized Finglish report.
---

Follow AGENTS.md. Review only. Return the report in chat unless asked to save it. Never edit product code, expose personal data, bypass login or submit production transactions.

1. Inventory routes from apps/web and apps/site including dynamic routes, Android navigation and Tauri windows. Map shared screens once and track platform differences. List every route or screen in a coverage table with role, state, viewport, evidence and status (rendered, source only, blocked or pending). Record totals per surface. Continue in batches through the inventory. Never count a redirect as coverage of its destination.
2. Use .agents/skills/uxui-audit/SKILL.md for rendered screens. Use authorized test sessions and synthetic data. Inspect 390x844, 768x1024 and 1440x900 where applicable. Check native devices separately. If blocked, continue with source review and label hypotheses. Never infer actual visual layout from code.
3. Trace login and return URL, stock transfer and reversal, POS checkout and cancellation, customer ledger, Studio template to 2D/3D editing, save/reopen, DFM, quote and order, customer approval, CNC handoff and operator recovery. Stop before real writes. Check empty, loading, denied, offline, validation, duplicate click and success states.
4. Check all 13 skill dimensions, including RTL with mixed numbers and units, keyboard focus, touch targets, zoom, contrast and error recovery. Record strengths. Cite a redacted screenshot for visual claims and file:line for source findings.
5. Write ASCII Finglish. Rank by severity 0-4 then frequency. For each issue include route, role, reproduction, observed vs expected, impact, fix, acceptance test and confidence. Deduplicate shared causes. Separate feature proposals from defects. End with top three actions, coverage gaps and next untested route. Compare against the previous report when available.
