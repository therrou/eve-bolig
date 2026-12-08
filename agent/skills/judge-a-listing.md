---
description: How to judge whether one Danish rental listing is a good deal, when the person asks "is this good?" about a listing.
---

1. Get the listing with `get_listing`. If the person pasted a listing that isn't stored, work from their text.
2. Price: compare its rent per m² with `market_stats` for the same area. Below the median by 10% or more is good; by 25% or more is very good; by 45% or more is suspicious.
3. Total monthly cost: rent plus aconto (utilities). A low rent with a high aconto isn't a deal.
4. Move-in cost: deposit plus prepaid rent plus first month. Each of deposit and prepaid rent may be at most 3 months' rent.
5. Lease: unlimited is better than time-limited. Note sublets (fremleje) and their end date.
6. Fit: check it against `get_preferences` and say plainly which preferences it misses.
7. Red flags: landlord abroad, keys by post, deposit before viewing, payment off-platform, no viewing, pressure to decide fast.
8. Answer in 4–6 lines: verdict first, then the numbers that support it, then red flags, then one suggested next step.
