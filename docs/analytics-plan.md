# Analytics plan — making the data answer selling questions

Status on 2026-10-06. Production has 9,500 people from three editions:
COS 2024, COS 2025 and LOK. All 42 tiers are priced. The import, event
analysis, series analysis and type breakdown work on live data.

This plan covers what's still wrong or missing. Phases are in priority order.
**Claude Code owns this plan** unless a step says otherwise. Steps marked
**(owner)** need a decision or information only the owner has.
Rules from `agent-coordination.md` still apply: new schema changes go in new
timestamped migrations, and every applied migration is recorded in its log.

## Status — 2026-10-07: all phases built

Migrations `20261007000000_analytics_scoring_attendance.sql` and
`20261007010000_fill_missing_provinces.sql` are **applied to production**.
Owner decisions were taken as follows; any of them can be changed.

| Step | Done | Live result |
|---|---|---|
| 1.1 | Rank is editable next to price, and **Suggest ranks** ranks paid tiers by price per person ("Berdua"/"Couple" = 2 people, "Berempat"/"Circle" = 4). Free tiers stay unranked. Suggested ranks were applied to all events. | 39 tiers ranked. Top tier: 2,820 people. Upgrader: 332. |
| 1.2 | Bands are now **relative** (core = top 10%, strong 20%, moderate 30%, light 25%, dormant 15%). Tier position uses rank ÷ the event's highest rank. | 774 / 1,546 / 2,319 / 1,933 / 1,160. |
| 1.3 | New "Companion" segment. Companions are labelled instead of showing a blank score, and their person page lists the tickets they hold. | 1,768 companions. |
| 1.4 | "LOK 2025" renamed **LOK 2026** (edition 2026). | — |
| 2.1 | **Gate scan** filter (Scanned in / Not scanned / No scan data) in People and the composer, scoped to the selected events. | LOK: 1,694 scanned in, 6,316 not scanned, 194 buyers who held no ticket themselves. |
| 2.2 | Event page **Gate scans** section: scan rate, arrivals by hour, scan rate by tier and by channel. A warning shows when under 60% of tickets were scanned. | LOK: 2,419 of 10,803 tickets (22%). |
| 2.3 | Person page shows Scanned in / Not scanned per order. | — |
| 2.4 | **Still open (owner):** were all LOK entrants scanned? The UI says "not scanned", not "no-show", until this is known. | — |
| 3.1 | Exclusion filters already existed. The series page now has **Cross-promotion** cards with counts and links. | LOK people who never went to COS: 8,204. COS people who never went to LOK: 1,296. |
| 3.2 | Series page **Sales pace** chart, plus a table at 90/60/30/14/7/0 days before the show. | — |
| 3.3 | Event page **Tier performance**: rank, share of revenue, on-sale window, free tickets. | — |
| 3.4 | Already present ("When people bought"). | — |
| 4.1 | **Still open (owner):** add a required "Kota" question to the Yesplis checkout. | — |
| 4.2 | The Yesplis importer reads a city column (Kota / Domisili / City…) and maps it to a province. A re-import fills empty provinces for people already in the CRM; NIK and manual regions are never overwritten. Unrecognised cities are reported. | — |
| 4.3 | Region charts on the dashboard, event and series pages say how many people they cover. | 1,125 of 9,500 known. |
| 5.1 | Campaign list and detail show who **bought within 14 days** of being reached, and their revenue. | No campaigns yet. |
| 5.2 | "Received campaign" filter in People and the composer, and `/people?campaign=<id>`. | — |

## What the live data showed (before this work)

| Finding | Effect |
|---|---|
| 0 of 42 tiers has a rank. `ticket_tiers.rank` exists, but it isn't editable anywhere. | The tier part of the buying-power score (20 of 100 points) is 0 for everyone. The "Top tier" and "Upgrader" segments match nobody. |
| 7,732 buyers have a score. The highest is 57: 2,604 are moderate, 4,674 light and 454 dormant. | Nobody can reach "strong" (60) or "core" (80), so the top bands are always empty. Besides the missing tier points, nearly everyone has been to one event, which earns 3 of the 20 frequency points. |
| 1,768 people only held a ticket that someone else bought. | They have no score, and they show up as blank rather than "companion". |
| Only LOK has check-ins: 2,419 of 10,803 tickets were scanned. The check-in time is stored but not used anywhere. | You can't see who actually came. Artatix (COS) exports have no check-in data at all. |
| COS has 1,296 people and LOK has 8,204, with no one in both. | Each audience is an untapped list for the other series. The app can't currently select "bought one, never the other". |
| 8,375 people (88%) have no region. | Region charts describe only COS buyers, whose region comes from their NIK. Yesplis doesn't collect NIK or city. |
| The LOK edition is named "LOK 2025", but its sales ran until 9 May 2026. | It sits in the wrong year in series and year-on-year views. |

---

## Phase 1 — Make the buying-power score usable

| # | Step | Done when |
|---|---|---|
| 1.1 | Make tier rank editable in the event's tier table, next to price. Add a **Suggest ranks** button that ranks paid tiers by price within the event. Free tiers (invitations, comps) get no rank, so they don't count as "lowest tier". | All paid tiers have a rank, the owner has reviewed the suggestions, and the "Top tier" and "Upgrader" segments return people. |
| 1.2 | Re-check the score spread after 1.1. If there are still almost no "strong" or "core" people, **(owner)** choose between two fixes: lower the band thresholds, or switch to relative bands (top 10% = core, next 20% = strong…). | Each band has a sensible share of buyers, documented in the migration. |
| 1.3 | Show companions as **Companion (bought for them by …)** instead of a blank score. Add a "Companions" segment, so they can be targeted as people who came but didn't buy. | No blank scores; the companion count matches the data (1,768 today). |
| 1.4 | **(owner)** Confirm LOK's edition name and year. Claude renames it. | Series and year views put LOK in 2026. |

## Phase 2 — Who actually came

| # | Step | Done when |
|---|---|---|
| 2.1 | Add an **Attendance** filter on People and in the campaign composer: Attended / No-show / Unknown. Events without scanning (all of COS) count as Unknown, never as no-show. Add it to `audience_conditions` so it combines with every other filter. | Filtering LOK attendees returns 2,419 tickets' worth of people, and COS returns everyone as Unknown. |
| 2.2 | Add an attendance section to the event page: check-in rate, arrivals by hour, and no-show rate by tier and by channel (online vs. counter). This section is shown only when the event has check-ins. | The LOK page shows the 22% rate and its breakdowns, and COS pages hide the section. |
| 2.3 | Mark each ticket on the person page as attended or not, with the check-in time. | Visible on a sample LOK person. |
| 2.4 | **(owner)** Find out whether the gates scanned every entrant at LOK. If they didn't, 22% is a scanning gap rather than a no-show rate, and the event page will say so. | The answer is recorded here; the page wording matches it. |

## Phase 3 — Selling insights

| # | Step | Done when |
|---|---|---|
| 3.1 | Add **exclusion** to the event filter: "bought these" plus "but never bought these". This builds cross-promotion lists such as "LOK buyers who never went to COS". It extends Codex's Any/All event matching, so Claude logs the change before editing it. | "LOK but not COS" returns 8,204 people and "COS but not LOK" returns 1,296. Both are exportable and usable in campaigns. |
| 3.2 | Add a **sales pace** chart: cumulative tickets by days before the show, one line per edition of the series. | COS 2024 and COS 2025 overlay on the COS series page, and it shows which edition sold faster at the same point. |
| 3.3 | Add a **tier performance** table to the event page. Per tier, it shows: tickets, share of revenue, first and last sale dates (how long it stayed on sale), and the share of free tickets. | It's shown on each event page, and its totals match the event totals. |
| 3.4 | Add **buyer lead time** to the event page: how many days before the show people bought, banded (more than 60 days, 30–60, 7–30, last week, door). | The bands add up to the event's ticket count. |

## Phase 4 — Fill the gaps in the data

| # | Step | Done when |
|---|---|---|
| 4.1 | **(owner)** Add a required "City / Kota" question to the Yesplis checkout for upcoming events, then send one export that includes it. | A sample export with the column is in hand. |
| 4.2 | Read that column in the Yesplis importer and match it to the regency list, as NIK regions are today. | Re-importing the sample fills the region for those people. |
| 4.3 | Show on every demographic chart how much of the audience it covers, for example "Region known for 1,125 of 9,500 people". | No chart presents partial data as if it were everyone. |

## Phase 5 — Campaign results (after the email domain is live)

Blocked on the owner buying the domain and finishing `docs/email-setup.md`.

| # | Step | Done when |
|---|---|---|
| 5.1 | Count a recipient as converted if they buy a ticket within a set number of days after a campaign was sent to them. **(owner)** chooses the number, with 14 days as the default. Conversions are calculated once the next sales file is imported. | Each campaign shows how many were sent, delivered and converted, and the revenue from converted buyers. |
| 5.2 | Add a "received campaign X" filter, so a non-responder can be sent a follow-up. | The filter works in People and the composer. |

---

## Decisions needed from the owner

1. **Tier ranks (1.1).** Review the suggested ranks, especially VIP and table tiers, which aren't always the most expensive.
2. **Score bands (1.2).** Choose between lower fixed thresholds and relative (percentile) bands.
3. **LOK name and year (1.4).**
4. **LOK gate scanning (2.4).** Were all entrants scanned?
5. **Yesplis city question (4.1).**
6. **Conversion window (5.1).** 14 days, or another number?

## Suggested order

Steps 1.1 → 1.3 come first. They're the smallest change, and they make three
existing features work: the top score bands, Top tier and Upgrader.
Then 2.1 → 2.3, then 3.1, because cross-promotion lists are the most direct
selling use. The remaining Phase 3 steps can follow in any order.
Phase 4 waits on the owner's Yesplis change, and Phase 5 on the email domain.
