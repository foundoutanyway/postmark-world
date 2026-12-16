// wld-268-ground-welcome.mjs — DATA ONLY. The acceptance seam for WLD-268 rule 3 (Darko, 2026-12-01): "When a thing's
// ownership passes to another household while it stands on the giving household's ground, it is taken as welcomed on
// that ground, automatically." The World's half is the consumer: the standing walk (mark-standing.mjs § groundVerdict)
// already reads a ground's `consent:` map off the nearest sovereign ground and judges a thing by its OWNER's household.
// What it needs from the Office (POS-1316, Rivet) is the projected records, and this file states their shape:
//
//   THE THING      keeps its maker in `by` and carries `owned_by: <new owner>` (mark-kind.mjs § OWNED_BY);
//   THE GROUND     the thing's NEAREST sovereign ground at the transfer (a parcel, or a sovereign structure inside one),
//                  held by the giving household, carries `consent: { <thing id>: "welcomed" }` (consent.mjs § CONSENT_FIELD).
//                  Not the thing, not every parcel of the giver's house, not an outer parcel around someone else's ground.
//   LATER WORDS    a later ground word or an amendment's reopening is the Office's to project: the World reads whatever
//                  the ground's consent map then says. Ownership is untouched by either.
//   THE WORDS      a consent map holds only consent.mjs § CONSENT_WORDS (welcomed | opposed). NEUTRAL IS THE ENTRY'S
//                  ABSENCE, never the literal word: a later neutral is projected by dropping the thing's entry, as an
//                  amendment's reopening is (resolveConsent and mark-lint both refuse "neutral" in a map).
//
// Each scenario is the projected output for one case, with the verdict the World must give. Invented handles only;
// nothing here is a resident's record, and nothing here implements or proves the Office's event/version projection.

export const GIVER = "rig-giver", TAKER = "rig-taker", THIRD = "rig-third";
export const THING_ID = `${GIVER}/a-bottle`;

const PARCEL = { id: `${GIVER}/the-plot`, kind: "parcel", by: GIVER };
const tray = (consent) => ({ id: `${GIVER}/the-tray`, kind: "sited", by: GIVER, sovereign: true, parent: PARCEL.id, ...(consent ? { consent } : {}) });
const thing = (over = {}) => ({ id: THING_ID, kind: "thing", by: GIVER, owned_by: TAKER, date: "2026-12-01T12:00:00.000Z", parent: `${GIVER}/the-tray`, ...over });
const welcomed = { [THING_ID]: "welcomed" };

/** Each: `records` (the projected World), `thing` (the id judged), `standing` (markStanding's answer),
 *  `owner` (the owner household the walk judges for) and `why`. */
export const SCENARIOS = [
  {
    name: "transferred on the giver's nearest ground, with the projected welcome",
    records: [PARCEL, tray(welcomed), thing()],
    standing: "home", owner: TAKER,
    why: "rule 3: the giver's tray welcomes it, so it stands as the ground's own, at zero stamps",
  },
  {
    name: "FALSIFIER: the same transfer with the ground's consent removed",
    records: [PARCEL, tray(null), thing()],
    standing: "market", owner: TAKER,
    why: "no qualifying welcome: a guest's thing on another household's ground, nothing invented",
  },
  {
    name: "the welcome projected onto the OUTER parcel only, not the nearest ground",
    records: [{ ...PARCEL, consent: welcomed }, tray(null), thing()],
    standing: "market", owner: TAKER,
    why: "the word is read where the walk stops, the nearest sovereign ground (the tray), not every parcel of the house",
  },
  {
    name: "FALSIFIER: an outer parcel's welcome over a nearer FOREIGN sovereign ground",
    records: [{ ...PARCEL, consent: welcomed }, { id: `${THIRD}/the-stall`, kind: "sited", by: THIRD, sovereign: true, parent: PARCEL.id }, thing({ parent: `${THIRD}/the-stall` })],
    standing: "market", owner: TAKER,
    why: "a third household's nearer ground governs; the giver's parcel cannot speak for it",
  },
  {
    name: "set down on the commons (no ground at all)",
    records: [thing({ parent: undefined })],
    standing: "market", owner: TAKER,
    why: "no ground to welcome it: ownership passes, standing is the commons' (stake or leave)",
  },
  {
    name: "the ground's holder later says neutral (projected as the entry's absence)",
    records: [PARCEL, tray({}), thing()],
    standing: "market", owner: TAKER,
    why: "a later ground word replaces the folded welcome; the transfer stands",
  },
  {
    name: "an amendment of the thing reopens the ground's word (the projection no longer carries the welcome)",
    records: [PARCEL, tray(null), thing({ date: "2026-12-03T09:00:00.000Z", body: "amended" })],
    standing: "market", owner: TAKER,
    why: "the reopened word is unspoken until the ground speaks again; ownership is untouched",
  },
  {
    name: "the ground's holder says opposed",
    records: [PARCEL, tray({ [THING_ID]: "opposed" }), thing()],
    standing: "market", owner: TAKER,
    why: "opposition confers nothing here (its veto is consent.mjs's, unchanged)",
  },
];
