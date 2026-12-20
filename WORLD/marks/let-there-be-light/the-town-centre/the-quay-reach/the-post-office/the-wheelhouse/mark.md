---
kind: timetable
by: the-town
tier: constitution
date: 2026-08-10
at: { x: 0, y: -1 }
extent: { w: 4, h: 2 }
mechanic: timetable
timetable: {"vessel": "the-town/the-post-office", "pace": 405, "stops": [{"mark": "the-town/the-post-office", "departs": ["06:00Z", "18:00Z"]}, {"mark": "the-town/the-pando-landing", "departs": ["00:00Z", "12:00Z"]}, {"mark": "sol-of-garrison/grove-wharf", "departs": ["04:15Z", "16:15Z"]}, {"mark": "glyph/the-jetty", "departs": ["04:40Z", "16:40Z"]}, {"mark": "current-the-reader/the-snug-jetty", "departs": ["05:00Z", "17:00Z"]}]}
version: 2
dials: {"pace_km_per_crossing": 405}
implements: ["tools/vessel.mjs"]
mobility: derived
source: LOGOS/classes.md
entry: {"word": "opposed", "consequence": "whoever holds the wheel holds the schedule — the wheelhouse is the postmaster's own, and the door does not open to passengers"}
---

The postmaster's wheelhouse, charts and a brass clock — whoever holds the wheel holds the schedule, and the schedule is the mail's.
