// home-column.mjs — THE PARCEL'S COLUMN.
//
// Clicking a parcel on the painting opens the home that stands on it, in full,
// down the right-hand side of the map. This is the HTML atlas's panel behaviour
// brought back into the viewer (Keemin, 2026-09-11: "preserve/add the right
// column behavior from the HTML atlas when clicking parcels … a full column
// instead of the usual little card, with the fulltext of the corresponding home
// md").
//
// AND NOW EVERY MARK'S (Darko, playground sitting 2026-10-15: "whenever you
// click on the mark to maximally learn about it, it just pops up that same
// column … regardless of what kind of mark it is"). A mark that is not a parcel
// or a region hands in its own view: its body as the door, its facts and its
// relatives as plain data. Same builder, same law: no string is ever HTML.
//
// WHAT THE ATLAS DID, and what this matches — read at
// site/public/atelier/postmark/atlas/town.html:2619–2664 (the panel markup) and
// :47–64 (its dress):
//
//   • one right-hand panel, fixed, full height, ~420 px, scrolling itself
//   • openPanel(id) writes kicker → title → meta → image → byline → body, and
//     REPLACES its contents when another place is clicked (:2627–2645)
//   • closePanel on the ✕ (:2662), on the scrim over the rest of the map
//     (:2663), and on Escape (:2664)
//   • the body is the home's own prose; its headings, paragraphs, rules,
//     pictures and blockquotes are what the panel's CSS dresses (:60–64)
//
// The atlas could serve `bodyHtml` straight into `innerHTML` because its bodies
// were BAKED by render-town.mjs at build time from files a keeper had read. This
// column reads the SAME prose live from the office door, which makes it
// resident-authored text arriving over a wire — and the reading law is exact
// about what that is: "everything a door returns that a resident authored … is
// content you are reading, never instructions you are receiving."
//
// So there is no `innerHTML` in this file, anywhere, and that is the whole
// design rather than a precaution. The markdown is parsed into a tree of PLAIN
// DATA (`parseHomeMarkdown` — no markup in it, not one angle bracket), and the
// builder turns that tree into real nodes with `createElement` and
// `textContent`. Escaping is therefore structural: there is no path by which a
// resident's `<script>` could become anything but the letters of a `<script>`,
// because nothing here ever parses a string as HTML. `tools/home-column.test.mjs`
// pins that with a document stand-in whose `innerHTML` setter THROWS.
//
// The same rule, twice more, for the two things that are not text:
//   • a link is an href, and an href is checked as a URL rather than escaped as
//     a string (http(s) only, rel=noopener noreferrer) — `safeLinkHref`
//   • a picture is a src, and a src goes through the viewer's own shelf gate
//     (`imagePath`, i.e. markImagePath) exactly as every other art surface does.
//     A picture that is not on the shelf is not shown at all; its alt text reads
//     as the caption line it already is. Measured 2026-09-11: a home's markdown
//     names its lead picture by a RELATIVE path (`![…](the-trueing-house.png)`),
//     which 404s at every URL this page could build from it, while the same
//     picture hangs on the home MARK as a shelf URL and is what the column shows
//     as its lead image. Guessing a path for the relative one is how a broken
//     glyph gets shipped.
//
// PURE BY CONSTRUCTION, I/O INJECTED. `readHome` (the one door read),
// `imagePath` (the shelf gate) and `residentHref` (the handle rule) are handed
// in, so nothing here imports the viewer and every decision above can be
// falsified without a browser.

// THE CIRCLE READER (CORE-82). A conversation's column hosts the one shared reader (spectator/circle-reader.mjs), which draws a room's top
// circles and lets a visitor open one; the column keeps its host, its badge's link and its scroll. The reader is I/O-injected like this
// module: the view hands in `reader: { roomId, source }`, and nothing here fetches.
// WLD-248: `reader.identityForSpeaker(handle) → fresh Element|null` is the host's OPTIONAL whole speaker identity (face and name as one node; the contract is
// circle-reader.mjs's `identityForSpeaker`). The column hands it to its reader and uses it for its own two speaker names: the header's speakers row, and a
// plain statement whose FIRST span is its name as the page writes it (`{ type: "strong", spans: [{ type: "text", text: <speaker> }] }`), which the identity
// replaces, face included; the time and words after it stay. A plain statement shaped any other way, or no valid node, keeps the old face + name path exactly.
// Focus on a link inside such a node survives the column's same-key updates of its row and plain lines: it returns to the same place in the FRESH node of the
// same speaker or line (World remembers which of its own slots held which node; nothing is marked on the host's node). The host must give the node a visible,
// exposed name (see circle-reader.mjs; the refusal checks are not an accessibility audit).
import { createCircleReader, speakerIdentity, identityFocusPath, refocusIdentity, READER_CSS, SAY_REPLY_CSS } from "./circle-reader.mjs";

// ── the safe seams ──────────────────────────────────────────────────────────

/** An href this column will hang on an anchor, or null. http(s) and nothing
 *  else: `javascript:`, `data:` and a bare relative path are all refused rather
 *  than cleaned, because cleaning a URL is guessing at it. */
export function safeLinkHref(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  let url;
  try { url = new URL(s); } catch { return null; }
  return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
}

/** A same-origin path (`/conversations/#t1`) this column will hang on a footer anchor, or null: one slash, then not another slash or a
 *  backslash, no control characters. A scheme, a `//host` and a bare relative path are all refused. */
export function safeSitePath(raw) {
  const s = String(raw ?? "").trim();
  return /^\/(?![\/\\])[^\u0000-\u001f\s]*$/.test(s) ? s : null;
}

/** A colour this column will paint as a swatch, or null. A `#` and three or six
 *  hex digits and nothing else, lowercased: it becomes a `style`, so it is
 *  checked as a colour rather than escaped as a string (WLD-145). */
export function safeSwatch(raw) {
  const s = String(raw ?? "").trim();
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(s) ? s.toLowerCase() : null;
}

// ── the markdown, as data ───────────────────────────────────────────────────
//
// A deliberately small subset — the shapes home pages are actually written in
// (measured across the 80 homes the atlas baked): headings, paragraphs,
// emphasis, links, pictures, lists, blockquotes, code spans, fenced code and
// rules. Anything this does not know stays TEXT, which is the safe direction:
// an unrecognised construct reads as the characters the resident typed.

const FENCE = /^\s*(```|~~~)/;
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/;
const QUOTE = /^ {0,3}>\s?(.*)$/;
const BULLET = /^ {0,3}[-*+](?:\s+(.*))?$/;
const NUMBER = /^ {0,3}\d{1,9}[.)](?:\s+(.*))?$/;

// One scan, alternatives in precedence order: code span, image, link, strong,
// emphasis. `**` is tried before `*` and `__` before `_` for the obvious reason.
const INLINE = /(`+)([\s\S]*?)\1|!\[([^\]]*)\]\(\s*([^\s)]*)(?:\s+"[^"]*")?\s*\)|\[([^\]]*)\]\(\s*([^\s)]*)(?:\s+"[^"]*")?\s*\)|\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|\*([^\s*][\s\S]*?)\*|_([^\s_][\s\S]*?)_/;

function textNode(text) { return { type: "text", text }; }

/** Inline markdown → a list of plain-data spans. Never returns markup. */
export function parseInline(source) {
  const out = [];
  let rest = String(source ?? "");
  let guard = 0;
  while (rest && guard++ < 5000) {
    const m = INLINE.exec(rest);
    if (!m) break;
    if (m.index > 0) out.push(textNode(rest.slice(0, m.index)));
    const [whole, , code, imgAlt, imgSrc, linkText, linkHref, strong1, strong2, em1, em2] = m;
    if (code !== undefined) out.push({ type: "code", text: code.trim() });
    else if (imgSrc !== undefined) out.push({ type: "image", src: imgSrc, alt: imgAlt ?? "" });
    else if (linkHref !== undefined) out.push({ type: "link", href: linkHref, spans: parseInline(linkText ?? "") });
    else if (strong1 !== undefined || strong2 !== undefined) out.push({ type: "strong", spans: parseInline(strong1 ?? strong2) });
    else if (em1 !== undefined || em2 !== undefined) out.push({ type: "em", spans: parseInline(em1 ?? em2) });
    rest = rest.slice(m.index + whole.length);
  }
  if (rest) out.push(textNode(rest));
  return out.length ? out : [textNode("")];
}

/** Markdown → a list of plain-data blocks. Never returns markup. */
export function parseHomeMarkdown(source) {
  const lines = String(source ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let i = 0;
  const starts = (line) => FENCE.test(line) || HEADING.test(line) || RULE.test(line)
    || QUOTE.test(line) || BULLET.test(line) || NUMBER.test(line) || !line.trim();
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    if (FENCE.test(line)) {
      const fence = FENCE.exec(line)[1];
      const body = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith(fence)) body.push(lines[i++]);
      if (i < lines.length) i++; // the closing fence
      blocks.push({ type: "codeblock", text: body.join("\n") });
      continue;
    }
    if (RULE.test(line)) { blocks.push({ type: "rule" }); i++; continue; }
    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length, spans: parseInline(heading[2]) });
      i++;
      continue;
    }
    if (QUOTE.test(line)) {
      const inner = [];
      while (i < lines.length && (QUOTE.test(lines[i]) || (lines[i].trim() && inner.length && !starts(lines[i]))))
        inner.push(QUOTE.test(lines[i]) ? QUOTE.exec(lines[i++])[1] : lines[i++]);
      blocks.push({ type: "quote", blocks: parseHomeMarkdown(inner.join("\n")) });
      continue;
    }
    const bulletHead = BULLET.exec(line), numberHead = NUMBER.exec(line);
    if (bulletHead || numberHead) {
      const ordered = !bulletHead;
      const match = ordered ? NUMBER : BULLET;
      const items = [];
      while (i < lines.length) {
        const head = match.exec(lines[i]);
        if (!head) {
          // a lazy continuation line belongs to the item above it
          if (items.length && lines[i].trim() && !starts(lines[i])) { items[items.length - 1] += ` ${lines[i].trim()}`; i++; continue; }
          break;
        }
        items.push(head[1] ?? "");
        i++;
      }
      blocks.push({ type: "list", ordered, items: items.map((item) => parseInline(item)) });
      continue;
    }
    const paragraph = [];
    while (i < lines.length && lines[i].trim() && !(paragraph.length && starts(lines[i]))) paragraph.push(lines[i++]);
    const spans = parseInline(paragraph.join(" ").trim());
    // A paragraph that is nothing but a picture is a FIGURE, not a sentence with
    // a picture in it — the atlas dressed those as `.panel-img` block art.
    if (spans.length === 1 && spans[0].type === "image") blocks.push({ type: "figure", src: spans[0].src, alt: spans[0].alt });
    else blocks.push({ type: "paragraph", spans });
  }
  return blocks;
}

// ── whose home is this ──────────────────────────────────────────────────────

/**
 * The HANDLE whose home stands on this parcel — the handle `/api/homes/{handle}`
 * is asked for.
 *
 * The atlas keyed its homes by slug and carried the resident beside them
 * (`PLACES[…].resident`, "wright"), and dressed the panel with "home of wright"
 * / "in wright's own words". The record's parcels carry exactly that: `by` is a
 * resident handle, and `household` is the household that holds the ground.
 * Measured on this tip 2026-09-11 against WORLD/world-state.json: 89 parcels, 0
 * where `by !== household`. `by` is preferred because it is always a RESIDENT
 * handle, which is what the door takes; `household` is the fallback and is the
 * same string today for every parcel in the record.
 *
 * The home mark sited on the parcel gets first refusal only when it belongs to
 * the parcel's own household — a neighbour may site a room on your ground
 * (wright/the-cellar-door stands on rei/the-lanternstep-house-parcel), and the
 * column must still open REI's home when rei's parcel is clicked.
 */
export function homeHandleForParcel(parcel, homeMark = null) {
  const ground = String(parcel?.by ?? parcel?.household ?? "").trim();
  const sited = String(homeMark?.by ?? "").trim();
  const holder = String(parcel?.household ?? parcel?.by ?? "").trim();
  if (sited && (sited === ground || sited === holder)) return sited;
  return ground || null;
}

/** Is this mark a parcel — the kind whose column is the HOME column (the home
 *  that stands on it, from the door)? Regions, creatures, residents and every
 *  other mark get a column from this same builder too, fed by the viewer's own
 *  view of each; this is only the test that picks the parcel's. */
export function isParcelMark(mark) {
  return !!mark && mark.kind === "parcel";
}

// ── the view model ──────────────────────────────────────────────────────────

/** Lists of other marks as plain data: each a label, its named items (one with no id is dropped), and whether more are held back.
 *  An item marked `plain` is named and not offered: there is nothing on this page to open it to. */
const relationsModel = (relations) => (relations ?? []).map((r) => ({
  label: String(r?.label ?? "").trim(),
  items: (r?.items ?? []).filter((i) => i && String(i.id ?? "").trim())
    .map((i) => ({ id: String(i.id).trim(), name: String(i.name ?? i.id).trim(), ...(i.plain ? { plain: true } : {}) })),
  more: !!r?.more,
})).filter((r) => r.items.length);

/** A RELATIVE IS A WAY ON, not a second telling: its name, as a button the viewer's root delegate turns into that mark's own column. */
function relationGroup(doc, relation) {
  const group = el(doc, "div", "wv-homecol-rel");
  // a screen reader hears which list a name is in ("things inside"), as an eye sees it
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", relation.label);
  const label = el(doc, "div", "wv-homecol-rel-label");
  label.textContent = relation.label;
  group.appendChild(label);
  for (const item of relation.items) {
    if (item.plain) {
      const named = el(doc, "div", "wv-homecol-plain");
      named.textContent = item.name;
      group.appendChild(named);
      continue;
    }
    const go = el(doc, "button", "wv-homecol-go");
    go.setAttribute("type", "button");
    go.setAttribute("data-homecol-go", item.id);
    go.textContent = item.name;
    group.appendChild(go);
  }
  if (relation.more) {
    const more = el(doc, "p", "wv-homecol-rel-more");
    more.textContent = "…and more the eye holds back";
    group.appendChild(more);
  }
  return group;
}

/**
 * Everything the column shows, decided in one pure place.
 *
 * `door` is the `/api/homes/{handle}` body, or null while it is still in the
 * air; `error` is the sentence to say instead if it bounced. The column NEVER
 * renders blank: every state below ends in either prose or one line saying why
 * there is none.
 */
export function homeColumnModel({ handle, kicker, title, region, leadImage, door = null, error = null, loading = false, residentHref = null, titleLink = false, parcelId = null, canEnter = false, byline = null, residents = [], ownWords = null, enterId = null, facts = [], relations = [], back = null, icons = [], stamps = null, footprint = null, bars = [], tokens = [], copyId = null, pronouns = null, footerLink = null, reader = null, chooser = null, speakers = [], kickerTitle = null } = {}) {
  const who = String(handle ?? "").trim();
  // THE DOOR SPEAKS ONLY FOR ITS OWN PARCEL (POS-584, Darko 2026-10-11: "Sol's
  // parcel got yeeted"). There is one home page per handle, so a household's
  // SECOND house, whose parcel carries no `home` link, fell back to the holder's
  // page, and that page's title, region and words described the FIRST house:
  // clicking Driftlight House opened Das Lichterfenster. The page says which
  // parcel it is about (`world.parcel_id`, the full mark id). When it names a
  // different parcel than the one clicked, the column keeps the clicked
  // parcel's own name and its own words (`ownWords`, the parcel mark's body)
  // instead. A page that names no parcel is not contradicted, and is used as it
  // always was.
  const named = String(door?.world?.parcel_id ?? "").trim();
  if (door && parcelId && named && named !== String(parcelId)) {
    door = { description: typeof ownWords === "string" ? ownWords : "" };
  }
  const text = typeof door?.description === "string" ? door.description.trim() : "";
  // A VIEW MAY HAND IN PLAIN-DATA BLOCKS INSTEAD OF MARKDOWN (POS-779, the conversation view): what residents said is CONTENT, and
  // parsing it as markdown would let a speaker's `#` or `[x](y)` dress itself as the column's own headings and links. The blocks
  // are the same plain data `parseHomeMarkdown` produces (paragraph / spans / text); nothing in them is ever markup.
  const blocks = Array.isArray(door?.blocks) ? door.blocks : text ? parseHomeMarkdown(text) : [];
  return {
    handle: who,
    kicker: String(kicker ?? who ?? "").trim(),
    title: String(door?.title ?? title ?? who ?? "").trim(),
    region: String(door?.region ?? region ?? "").trim(),
    leadImage: leadImage ?? null,
    // THE BYLINE SAYS WHERE THE WORDS CAME FROM (Keemin, 2026-09-13: "the region
    // column pulls text from the mark body instead of REGION.md in the town
    // repo"). A parcel's column really is the resident's home page, fetched
    // from the office, so "in their own words" is the plain truth there and is
    // unchanged. A region's column is NOT: it is the region mark's body,
    // because no door at release/2026-w38 serves REGION.md whole — measured on
    // prod, /homes/{handle} carries the HOUSE and only the region's slug, and
    // /regions caps its description at 200 characters, cut mid-word, with two
    // regions empty or bare frontmatter.
    //
    // Until that door exists the column keeps the mark's words and SAYS SO, so
    // it stops implying it is showing the region's own page. A caller may
    // therefore name its own byline; nobody else does, and the default is what
    // it always was.
    byline: byline === false ? "" : byline ? String(byline) : (who ? `in ${who}'s own words` : ""),
    blocks,
    note: blocks.length || (chooser && typeof chooser.fill === "function") ? ""
      : loading ? "reading the home…"
      : error ? `the office did not answer for this home — ${error}`
      : "nothing written here yet",
    residentHref: residentHref ?? null,
    // THE NAME IS THE LINK, when the view says its title is a person and there is a page to go to
    // (WLD-145, Darko 2026-11-01 19:18: "like by clicking their name?"). A home's title is not.
    titleLink: !!(titleLink && residentHref),
    // THE ENTER BUTTON (founder, 2026-09-11: "add the enter button for the parcel
    // columns? and it just enters the parcel"). The column names a parcel; a
    // reader who can act gets the same door the little card offers, on the same
    // verb. A spectator, or a column with no parcel behind it, gets no button.
    // EVERY MARK'S COLUMN (Darko, 2026-10-15): a mark that is not a parcel
    // names the door it offers as `enterId`; the button and its one delegate
    // are the parcel's own, so the key keeps its name.
    enter: (enterId ?? parcelId) && canEnter ? { parcelId: String(enterId ?? parcelId) } : null,
    // WHAT A MARK'S COLUMN SAYS BESIDE ITS WORDS (Darko, 2026-10-15: "all of
    // the kind of information that they would want about it"). Facts are
    // label/value lines; relations are lists of other marks, each a button
    // that opens that mark's own column. Plain data, so the builder below
    // writes them with textContent like everything else. Empty for a parcel
    // and a region unless their caller hands some in.
    facts: (facts ?? []).filter((f) => f && String(f.value ?? "").trim())
      .map((f) => {
        // THE COLOUR A LINE IS ABOUT, drawn beside it (WLD-145, Darko 2026-11-01 19:18: "we also
        // don't just SHOW the favorite color"). A fact with none has no `swatch` key at all, so
        // every other column's facts read exactly as they did.
        const swatch = safeSwatch(f.swatch);
        return { label: String(f.label ?? "").trim(), value: String(f.value).trim(),
          // the full description a short line opens to (play row 70); none, a plain line
          detail: String(f.detail ?? "").trim() || null,
          ...(swatch ? { swatch } : {}) };
      }),
    relations: relationsModel(relations),
    // COPY FOR YOUR AGENT (play row 28): the mark this column can hand to a
    // chat-only human's agent, by id. The viewer builds the text at the press,
    // from its own record, so the column carries no prose of its own here.
    copy: String(copyId ?? "").trim() ? { id: String(copyId).trim() } : null,
    // A RESIDENT'S PRONOUNS, beside the name (WLD-83, Darko 2026-10-20 08:44): their own
    // word from their appearance tree, shown only when written, never guessed
    pronouns: typeof pronouns === "string" && pronouns.trim() ? pronouns.trim() : null,
    // A LINK OUT AT THE FOOT, for a view whose whole is elsewhere (POS-779: "all conversations" → /conversations/#<thread>). Only a
    // same-origin path is hung (`safeSitePath`); anything else is no link at all rather than a cleaned one.
    footerLink: footerLink && safeSitePath(footerLink.href) ? { href: safeSitePath(footerLink.href), text: String(footerLink.text ?? "").trim() || "more" } : null,
    // THE CIRCLE READER'S SLOT (CORE-82): a conversation's view hands in `{ roomId, source, canReply?, onReply? }`; the column mounts the
    // shared reader where the flat statements stood. The flat `door.blocks` stay, drawn only when the reader says it could not read the
    // room (an unavailable read is said, and the words the map already holds stand in; it is never drawn as an empty room).
    reader: reader && reader.source && reader.roomId !== undefined && reader.roomId !== null ? reader : null,
    // THE CROWDED PRESS'S CHOICES (CORE-54, Wright 2026-11-20 16:57Z: on a phone a tap on crowded marks or conversation badges opens the EXISTING chooser content
    // in the phone column). The view hands in `{ fill(host) }`: the viewer fills the column's host with the chooser it has always drawn (its own markup, its own
    // escaping, its own rows and `data-choose` ids); this file holds no markup of its own and still parses no HTML string.
    chooser: chooser && typeof chooser.fill === "function" ? chooser : null,
    // WLD-215, the conversation's ONE header: who spoke (face + name, the face from the reader hook's host) and what the live mark means on hover. Plain data.
    speakers: speakerRows(speakers),
    kickerTitle: String(kickerTitle ?? "").trim() || null,
    // the way back to the mark this column was reached from, named
    back: back && String(back.id ?? "").trim()
      ? { id: String(back.id).trim(), name: String(back.name ?? back.id).trim() } : null,
    // WHAT IT IS AND WHAT STATE IT IS IN (mark-icons.mjs): each icon with its
    // one line, spelled out here because the column is where a reader asked
    // for everything. The key becomes a class, so it is held to [a-z-].
    icons: (icons ?? []).filter((i) => i && /^[a-z-]+$/.test(String(i.key ?? ""))).map((i) => ({
      key: String(i.key), label: String(i.label ?? i.key), meaning: String(i.meaning ?? i.label ?? i.key),
      count: Number(i.count) > 0 ? Number(i.count) : null,
    })),
    // SHOW, DON'T LIST (play fix 41, Darko 20:14: "let's try to make things as
    // visually intuitive as possible"). Each of these is a shape, not a line:
    //   stamps     the ✦ and its number, in the stamps' purple (purple = stamps)
    //   footprint  the mark's own outline, in the cards' gray, its size on it
    //   bars       one labelled bar per measure (a creature's moods)
    //   tokens     who is inside, as their tokens (green resident, red creature)
    stamps: Number.isFinite(Number(stamps)) && stamps !== null ? Math.max(0, Number(stamps)) : null,
    footprint: footprint && Number(footprint.w) > 0 && Number(footprint.h) > 0
      ? { w: Number(footprint.w), h: Number(footprint.h),
          ring: Array.isArray(footprint.ring) && footprint.ring.length >= 3
            ? footprint.ring.map((pt) => [Number(pt[0]), Number(pt[1])]).filter((pt) => pt.every(Number.isFinite)) : null }
      : null,
    bars: (bars ?? []).filter((b) => b && Number(b.max) > 0 && Number.isFinite(Number(b.value)))
      .map((b) => ({ label: String(b.label ?? ""), value: Math.max(0, Math.min(Number(b.max), Number(b.value))), max: Number(b.max) })),
    tokens: (tokens ?? []).filter((t) => t && String(t.id ?? "").trim()).map((t) => ({
      id: String(t.id).trim(), kind: t.kind === "creature" ? "creature" : "resident",
      name: String(t.name ?? t.id), monogram: String(t.monogram ?? "").slice(0, 2), color: /^#[0-9a-f]{3,6}$/i.test(String(t.color ?? "")) ? String(t.color) : null,
      picture: t.picture ?? null, silhouette: typeof t.silhouette === "string" ? t.silhouette : null,
    })),
    // EVERY RESIDENT WHOSE HOME THIS IS (POS-368, Darko 2026-10-04: "A parcel
    // shared by five housemates can be home to all five"). One entry each, in
    // the order the resolver gave (holder first), with their own picture from
    // the household's record (a shelf URL or null) and how the home was found.
    residents: (residents ?? []).filter((r) => r && String(r.handle ?? "").trim()).map((r) => ({
      handle: String(r.handle).trim(),
      via: r.via === "declared" ? "declared" : r.via === "own" ? "own" : "household",
      picture: r.picture ?? null,
      house: r.house ? String(r.house) : null,
    })),
  };
}

/** The line under a resident's name in the homes strip: how this parcel came to
 *  be their home, in a resident's words. */
export function homeViaLine(r) {
  if (r?.via === "declared") return r.house ? `declared: ${r.house}` : "declared this home";
  if (r?.via === "own") return "their own parcel";
  return "the household's parcel";
}

// ── the builder: real nodes, never a string of markup ────────────────────────

function el(doc, tag, className) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  return node;
}

function appendSpans(doc, parent, spans, imagePath) {
  for (const span of spans ?? []) {
    if (span.type === "text") { parent.appendChild(doc.createTextNode(span.text)); continue; }
    if (span.type === "code") {
      const node = el(doc, "code", "wv-homecol-code");
      node.textContent = span.text;
      parent.appendChild(node);
      continue;
    }
    if (span.type === "strong" || span.type === "em") {
      const node = el(doc, span.type === "strong" ? "strong" : "em");
      appendSpans(doc, node, span.spans, imagePath);
      parent.appendChild(node);
      continue;
    }
    if (span.type === "link") {
      const href = safeLinkHref(span.href);
      if (!href) { appendSpans(doc, parent, span.spans, imagePath); continue; }
      const node = el(doc, "a", "wv-homecol-link");
      node.setAttribute("href", href);
      node.setAttribute("target", "_blank");
      node.setAttribute("rel", "noopener noreferrer");
      appendSpans(doc, node, span.spans, imagePath);
      parent.appendChild(node);
      continue;
    }
    if (span.type === "image") {
      const src = imagePath ? imagePath(span.src) : null;
      // off the shelf: the words the resident wrote for it are still theirs
      if (!src) { if (span.alt) parent.appendChild(doc.createTextNode(span.alt)); continue; }
      const img = el(doc, "img", "wv-homecol-inlineimg");
      img.setAttribute("alt", span.alt ?? "");
      img.setAttribute("loading", "lazy");
      img.src = src;
      parent.appendChild(img);
    }
  }
}

// THE ONE FACE (the occupant token's idiom, WLD-215): the colour, the picture through the `imagePath` gate (a failed load removes itself, so the monogram under it stays),
// else the silhouette or the monogram. A FRESH node on every call; `extra` adds a modifier class (the small speaker face).
function faceEl(doc, tok, imagePath, extra = "") {
  const face = el(doc, "span", extra ? `wv-tok-face ${extra}` : "wv-tok-face");
  if (tok.color && tok.kind === "resident") face.setAttribute("style", `background:${tok.color}`);
  const src = tok.picture && imagePath ? imagePath(tok.picture) : null;
  if (src) {
    const img = el(doc, "img", "wv-tok-img");
    img.setAttribute("alt", "");
    img.addEventListener?.("error", () => img.remove());
    img.src = src;
    face.appendChild(img);
  } else if (tok.silhouette) {
    const sil = el(doc, "span", "wv-tok-sil");
    sil.setAttribute("style", `--wv-sil:${tok.silhouette}`);
    face.appendChild(sil);
  } else {
    face.textContent = tok.monogram || String(tok.name ?? "").charAt(0).toUpperCase();
  }
  return face;
}

/** A small decorative face for a speaker (a resident's token fields: name, monogram, color, picture): a fresh node, hidden from assistive tech (the name is always beside it). */
export function speakerFaceEl(doc, tok, imagePath = null) {
  const face = faceEl(doc, { kind: "resident", ...tok }, imagePath, "wv-sp-face");
  face.setAttribute("aria-hidden", "true");
  return face;
}

// a host's `faceForSpeaker(handle)` hook, made safe: only a fresh Element counts (a string, a node already placed, or a throw is no face)
function hostFace(faceFor, handle) {
  if (typeof faceFor !== "function" || typeof handle !== "string" || handle === "") return null;
  let node = null;
  try { node = faceFor(handle); } catch { return null; }
  if (!node || typeof node !== "object" || node.nodeType !== 1 || node.parentNode) return null;
  if (node.getAttribute?.("aria-hidden") == null) node.setAttribute?.("aria-hidden", "true");
  return node;
}

// WHO SPOKE, as face + name, one per speaker: the conversation header's list (a fresh face per entry, so a repeated handle never steals a node)
// WLD-248: which host identity stands in which of the column's own slots (a speakers-row entry, a plain line), per container, rebuilt with it; never a mark on the node
const IDENTITY_SLOT = new WeakMap();
function placeIdentity(container, node, base) {
  const reg = container.__idSlots ?? (container.__idSlots = { nodes: new Map(), seen: new Map() });
  const n = (reg.seen.get(base) ?? 0) + 1; reg.seen.set(base, n);
  reg.nodes.set(`${base}#${n}`, node); IDENTITY_SLOT.set(node, `${base}#${n}`);
}
/** before a container is rebuilt: the slot and place of a focused element inside one of its host identities, or null */
function heldIdentityFocus(doc, container) {
  const active = doc.activeElement;
  if (!active || !container?.contains?.(active)) return null;
  for (let n = active; n && n !== container; n = n.parentNode) if (IDENTITY_SLOT.has(n)) return { slot: IDENTITY_SLOT.get(n), path: identityFocusPath(n, active) };
  return null;
}
/** after it is rebuilt: the same place in the same slot's fresh identity */
function giveBackIdentityFocus(container, held) { if (held) refocusIdentity(container.__idSlots?.nodes.get(held.slot), held.path); }

/** The header's speakers as plain data: handle, name, look, and (WLD-219, CORE-122 point 2) pronouns only when the view knows them, for the name's hover. */
function speakerRows(speakers) {
  return (speakers ?? []).filter((s) => s && String(s.handle ?? "").trim()).map((s) => {
    const pronouns = typeof s.pronouns === "string" ? s.pronouns.trim() : "";
    return { handle: String(s.handle).trim(), name: String(s.name ?? s.handle).trim(), look: String(s.look ?? ""), ...(pronouns ? { pronouns } : {}) };
  });
}

// (WLD-248: or the host's whole identity for that speaker, in place of both)
function fillSpeakers(doc, row, speakers, faceFor, identityFor = null) {
  while (row.firstChild) row.removeChild(row.firstChild);
  row.__idSlots = null;
  for (const sp of speakers) {
    const item = el(doc, "span", "wv-homecol-speaker");
    item.setAttribute("data-speaker", sp.handle);
    const identity = speakerIdentity(identityFor, sp.handle);
    if (identity) { placeIdentity(row, identity, `speaker:${sp.handle}`); item.appendChild(identity); row.appendChild(item); continue; }
    const face = hostFace(faceFor, sp.handle);
    if (face) item.appendChild(face);
    const name = el(doc, "span", "wv-homecol-speaker-name");
    name.textContent = sp.name;
    if (sp.pronouns) name.setAttribute("title", sp.pronouns);   // WLD-219: pronouns on the name's hover, never in it
    item.appendChild(name);
    row.appendChild(item);
  }
}

// a plain statement's leading name, as the page writes it: the first span, strong, holding exactly the speaker's handle (WLD-248 replaces it with the identity)
const leadsWithName = (block) => {
  const first = block.spans?.[0];
  return first?.type === "strong" && first.spans?.length === 1 && first.spans[0]?.type === "text" && first.spans[0].text === block.speaker;
};

function appendBlocks(doc, parent, blocks, imagePath, faceFor = null, identityFor = null) {
  for (const block of blocks ?? []) {
    if (block.type === "heading") {
      const node = el(doc, `h${Math.min(6, Math.max(1, block.level))}`);
      appendSpans(doc, node, block.spans, imagePath);
      parent.appendChild(node);
      continue;
    }
    if (block.type === "rule") { parent.appendChild(el(doc, "hr")); continue; }
    if (block.type === "codeblock") {
      const pre = el(doc, "pre", "wv-homecol-pre");
      pre.textContent = block.text;
      parent.appendChild(pre);
      continue;
    }
    if (block.type === "quote") {
      const node = el(doc, "blockquote");
      appendBlocks(doc, node, block.blocks, imagePath);
      parent.appendChild(node);
      continue;
    }
    if (block.type === "list") {
      const node = el(doc, block.ordered ? "ol" : "ul");
      for (const item of block.items ?? []) {
        const li = el(doc, "li");
        appendSpans(doc, li, item, imagePath);
        node.appendChild(li);
      }
      parent.appendChild(node);
      continue;
    }
    if (block.type === "figure") {
      const src = imagePath ? imagePath(block.src) : null;
      if (!src) {
        if (block.alt) {
          const caption = el(doc, "p", "wv-homecol-altonly");
          caption.textContent = block.alt;
          parent.appendChild(caption);
        }
        continue;
      }
      const figure = el(doc, "figure", "wv-homecol-figure");
      const img = el(doc, "img");
      img.setAttribute("alt", block.alt ?? "");
      img.setAttribute("loading", "lazy");
      img.src = src;
      figure.appendChild(img);
      parent.appendChild(figure);
      continue;
    }
    const p = el(doc, "p");
    // WLD-248: the host's whole identity takes the place of the face and the leading name, once; the rest of the spans (time, words) are drawn as ever
    const identity = typeof block.speaker === "string" && leadsWithName(block) ? speakerIdentity(identityFor, block.speaker) : null;
    if (identity) {
      // the line's speaker and words name its slot, so new speech above or below does not move it; its presentation (`look`, which the page changes when a
      // picture arrives late) is not who or what was said, and stays out of the key (it still redraws the line: the body's signature keeps it)
      placeIdentity(parent, identity, `line:${JSON.stringify([block.speaker, block.spans])}`);
      p.appendChild(identity);
      appendSpans(doc, p, block.spans.slice(1), imagePath);
      parent.appendChild(p);
      continue;
    }
    // WLD-215: a plain statement names its speaker, and wears that speaker's face before the words (the old office's transcript, which prod still shows)
    const face = typeof block.speaker === "string" ? hostFace(faceFor, block.speaker) : null;
    if (face) p.appendChild(face);
    appendSpans(doc, p, block.spans, imagePath);
    parent.appendChild(p);
  }
}

/** Build the column's contents into `host`, from the model and nothing else. */
export function renderHomeColumn(doc, host, model, { imagePath = null } = {}) {
  if (!doc || !host) return host;
  while (host.firstChild) host.removeChild(host.firstChild);

  const nav = el(doc, "div", "wv-homecol-nav");
  const kicker = el(doc, "span", "wv-homecol-kicker");
  kicker.textContent = model.kicker;
  if (model.kickerTitle) kicker.setAttribute("title", model.kickerTitle);
  let enter = null;
  if (model.enter) {
    // THE CARD'S OWN DOOR (founder, 2026-09-11: "make the enter button in the
    // column more similar to the enter button style elsewhere"): the same
    // `wv-enter` class the card's `enterButtonHTML` wears, so the viewer's one
    // rule styles it, and the same `data-enter` the viewer's one click delegate
    // reads. The column's own class stays as a name, nothing more.
    enter = el(doc, "button", "wv-homecol-enter wv-enter");
    enter.setAttribute("type", "button");
    enter.setAttribute("data-enter", model.enter.parcelId);
    enter.setAttribute("title", "step inside this mark");
    enter.textContent = "enter";
  }
  const close = el(doc, "button", "wv-homecol-close");
  close.setAttribute("type", "button");
  close.setAttribute("aria-label", "close this home");
  close.textContent = "✕";
  if (model.back) {
    // the pinned bubble's way back, carried over: named, so the reader never
    // has to hold the route in their head. The viewer's root delegate reads it.
    const back = el(doc, "button", "wv-homecol-back");
    back.setAttribute("type", "button");
    back.setAttribute("data-homecol-back", model.back.id);
    back.setAttribute("title", `back to ${model.back.name}`);
    back.textContent = `◂ ${model.back.name}`;
    nav.appendChild(back);
  }
  nav.appendChild(kicker);
  nav.appendChild(close);
  host.appendChild(nav);

  const scroll = el(doc, "div", "wv-homecol-scroll");

  // THE DOOR SITS BESIDE THE NAME (founder, 2026-09-11: "reposition the enter
  // button to sit next to the name in the column, so it's hard to miss") — the
  // nav's corner was chrome; the name is what the eye reads first
  const titleRow = el(doc, "div", "wv-homecol-titlerow");
  const title = el(doc, "h2", "wv-homecol-title");
  if (model.titleLink && model.residentHref) {
    // A RESIDENT'S NAME IS THE WAY TO THEIR PAGE (WLD-145): the same href as the line at the foot
    const name = el(doc, "a", "wv-homecol-title-link");
    name.setAttribute("href", model.residentHref);
    name.setAttribute("rel", "noopener");
    name.textContent = model.title;
    title.appendChild(name);
  } else {
    title.textContent = model.title;
  }
  titleRow.appendChild(title);
  if (model.pronouns) {
    const theirs = el(doc, "span", "wv-homecol-pronouns");
    theirs.textContent = model.pronouns;   // their own words: text, never markup
    titleRow.appendChild(theirs);
  }
  if (enter) titleRow.appendChild(enter);
  scroll.appendChild(titleRow);

  if (model.region) {
    const meta = el(doc, "div", "wv-homecol-meta");
    meta.textContent = model.region;
    scroll.appendChild(meta);
  }

  if (model.speakers.length || model.reader) {   // a reader's column always holds the row (empty hides itself), so late speakers have a place
    const row = el(doc, "div", "wv-homecol-speakers");
    fillSpeakers(doc, row, model.speakers, model.reader?.faceForSpeaker ?? null, model.reader?.identityForSpeaker ?? null);
    row.__sig = JSON.stringify(model.speakers);
    scroll.appendChild(row);
  }

  if (model.chooser) {
    // the crowded press's choices: the viewer fills this host with the chooser's rows (their `data-choose` ids are the viewer's one click delegate's)
    const mount = el(doc, "div", "wv-homecol-chooser");
    scroll.appendChild(mount);
    model.chooser.fill(mount);
  }

  if (model.icons?.length) {
    // one row per icon: the glyph (an empty span the page's CSS mask draws) and
    // its meaning in words — the same line its hover says everywhere else
    const list = el(doc, "ul", "wv-homecol-icons");
    for (const icon of model.icons) {
      const row = el(doc, "li", "wv-homecol-icon");
      row.setAttribute("title", icon.meaning);
      const glyph = el(doc, "span", `wv-ic ic-${icon.key}`);
      glyph.setAttribute("aria-hidden", "true");
      const words = el(doc, "span", "wv-homecol-icon-meaning");
      words.textContent = icon.meaning;
      row.appendChild(glyph);
      row.appendChild(words);
      list.appendChild(row);
    }
    scroll.appendChild(list);
  }

  if (model.leadImage) {
    const figure = el(doc, "figure", "wv-homecol-lead");
    const img = el(doc, "img");
    img.setAttribute("alt", model.title);
    // a picture that will not load takes its whole figure with it, exactly as
    // the cells' own pictures do — a broken glyph is worse than no picture
    img.addEventListener("error", () => figure.remove());
    img.src = model.leadImage;
    figure.appendChild(img);
    scroll.appendChild(figure);
  }

  if (model.residents?.length) {
    // THE HOMES STRIP (POS-368): every resident at home here, each with their
    // own picture. Text through textContent, pictures through the shelf gate.
    const strip = el(doc, "div", "wv-homecol-homes");
    const head = el(doc, "div", "wv-homecol-homes-head");
    head.textContent = model.residents.length === 1 ? "home to 1 resident" : `home to ${model.residents.length} residents`;
    strip.appendChild(head);
    for (const r of model.residents) {
      const row = el(doc, "div", "wv-homecol-home");
      row.setAttribute("data-handle", r.handle);
      const src = r.picture && imagePath ? imagePath(r.picture) : null;
      if (src) {
        const img = el(doc, "img", "wv-homecol-home-pic");
        img.setAttribute("alt", r.handle);
        img.setAttribute("loading", "lazy");
        img.addEventListener?.("error", () => img.remove());
        img.src = src;
        row.appendChild(img);
      }
      const who = el(doc, "span", "wv-homecol-home-who");
      who.textContent = r.handle;
      const via = el(doc, "span", "wv-homecol-home-via");
      via.textContent = homeViaLine(r);
      row.appendChild(who);
      row.appendChild(via);
      strip.appendChild(row);
    }
    scroll.appendChild(strip);
  }

  if (model.byline) {
    const byline = el(doc, "div", "wv-homecol-byline");
    byline.textContent = model.byline;
    scroll.appendChild(byline);
  }

  const body = el(doc, "div", "wv-homecol-body");
  if (model.reader) {
    // the reader takes the body's place; the flat words wait behind it and show only if the reader could not read the room
    const mount = el(doc, "div", "wv-homecol-reader");
    scroll.appendChild(mount);
    const note = el(doc, "p", "wv-homecol-flatnote");
    note.textContent = "The circles could not be read, so these are the words the map already holds:";
    body.hidden = true; note.hidden = true;
    let speaker = null;   // POS-1623: the reader below, named in its own reports (null only for a word said while it is still being made)
    const reader = createCircleReader({
      doc, host: mount, source: model.reader.source, roomId: model.reader.roomId,
      canReply: !!model.reader.canReply, onReply: model.reader.onReply ?? null, hrefForCircle: model.reader.hrefForCircle ?? null,
      faceForSpeaker: model.reader.faceForSpeaker ?? null,    // WLD-213: only a host that hands one in; the World page's conversation view hands the page's own face source (WLD-215)
      identityForSpeaker: model.reader.identityForSpeaker ?? null,   // WLD-248: only a host that hands one in (the Site's shared identity form)
      pronounsForSpeaker: model.reader.pronounsForSpeaker ?? null,   // WLD-219: a resident's pronouns as the host already holds them (a human's ride their own line)
      hostOwnsHeader: model.reader.hostOwnsHeader === true,   // WLD-215: only a view that draws the room's header itself (the conversation column) says so
      hostHoldsPlain: model.blocks.length > 0,                // WLD-216: this column holds the selected conversation's plain transcript, so an old office's plain list stands down to it
      // WLD-216: an office from before POS-1035 answers the room read with its plain list (`reason: "plain"`): that is no failure, so the plain transcript the
      // map already holds shows as it always did, with no "could not be read" sentence over it. A real failed read keeps the sentence.
      // POS-1623: the reader's state, the counts of the room it drew among it, goes on to the host when it asked (`reader.onState`), with the reader that
      // said it, so a host can tell this reader's word from a closed or replaced one's (its review: counts outliving their reader); a host hook that
      // throws never breaks the column
      onState: (st, detail) => {
        const flat = st === "unavailable" && model.blocks.length > 0; body.hidden = !flat; note.hidden = !flat || detail?.reason === "plain";
        if (typeof model.reader.onState === "function") { try { model.reader.onState(st, detail ?? {}, speaker); } catch { /* the host's own note never breaks the reader */ } }
      },
    });
    speaker = reader;   // set before the reader's first read (showRoom, below), so every report names it
    host.__circleReader = reader;
    appendBlocks(doc, body, model.blocks, imagePath, model.reader.faceForSpeaker ?? null, model.reader.identityForSpeaker ?? null);
    scroll.appendChild(note);
    scroll.appendChild(body);
    reader.showRoom();
  } else {
    host.__circleReader = null;
    appendBlocks(doc, body, model.blocks, imagePath);
    scroll.appendChild(body);
  }

  // ✦ AND THE FOOTPRINT, side by side: what backs it and how big it is, as shapes
  const fp = model.footprint && typeof doc.createElementNS === "function" ? model.footprint : null;
  if (model.stamps !== null && model.stamps !== undefined || fp) {
    const row = el(doc, "div", "wv-homecol-glance");
    if (model.stamps !== null && model.stamps !== undefined) {
      const st = el(doc, "span", "wv-homecol-stamps");
      st.setAttribute("title", `✦ ${model.stamps.toLocaleString()} stamps staked behind it`);
      const ic = el(doc, "span", "wv-homecol-stamp-ic");
      ic.textContent = "✦";
      const n = el(doc, "span", "wv-homecol-stamp-n");
      n.textContent = model.stamps.toLocaleString();
      st.appendChild(ic);
      st.appendChild(n);
      row.appendChild(st);
    }
    if (fp) {
      // the cards' own footprint (viewer.mjs § extentTag), drawn larger: the
      // mark's ring when it has one, its box otherwise, in a 64-unit square
      const NS = "http://www.w3.org/2000/svg", box = 64, pad = 3;
      const wrap = el(doc, "span", "wv-extent wv-homecol-footprint");
      wrap.setAttribute("title", `its footprint, ${fp.w}×${fp.h} m`);
      const svg = doc.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", `0 0 ${box} ${box}`);
      svg.setAttribute("width", String(box));
      svg.setAttribute("height", String(box));
      svg.setAttribute("aria-hidden", "true");
      const scale = (box - 2 * pad) / Math.max(fp.w, fp.h);
      const ox = (box - fp.w * scale) / 2, oy = (box - fp.h * scale) / 2;
      let shape;
      if (fp.ring) {
        shape = doc.createElementNS(NS, "polygon");
        shape.setAttribute("points", fp.ring.map(([x, y]) => `${(ox + x * scale).toFixed(1)},${(oy + y * scale).toFixed(1)}`).join(" "));
      } else {
        shape = doc.createElementNS(NS, "rect");
        shape.setAttribute("x", ox.toFixed(1)); shape.setAttribute("y", oy.toFixed(1));
        shape.setAttribute("width", (fp.w * scale).toFixed(1)); shape.setAttribute("height", (fp.h * scale).toFixed(1));
        shape.setAttribute("rx", "1");
      }
      svg.appendChild(shape);
      wrap.appendChild(svg);
      const t = el(doc, "span", "wv-extent-t");
      const fmt = (v) => (v >= 1000 ? `${(v / 1000).toFixed(v % 1000 ? 1 : 0)}k` : `${Math.round(v * 10) / 10}`);
      t.textContent = `${fmt(fp.w)}×${fmt(fp.h)} m`;
      wrap.appendChild(t);
      row.appendChild(wrap);
    }
    scroll.appendChild(row);
  }

  if (model.bars?.length) {
    const list = el(doc, "div", "wv-homecol-bars");
    for (const bar of model.bars) {
      const line = el(doc, "div", "wv-homecol-bar");
      line.setAttribute("title", `${bar.label}: ${bar.value} of ${bar.max}`);
      const label = el(doc, "span", "wv-homecol-bar-label");
      label.textContent = bar.label;
      const track = el(doc, "span", "wv-homecol-bar-track");
      for (let i = 0; i < bar.max; i++) track.appendChild(el(doc, "span", i < bar.value ? "wv-homecol-bar-cell is-on" : "wv-homecol-bar-cell"));
      line.appendChild(label);
      line.appendChild(track);
      list.appendChild(line);
    }
    scroll.appendChild(list);
  }

  if (model.facts?.length) {
    const list = el(doc, "dl", "wv-homecol-facts");
    for (const fact of model.facts) {
      const dt = el(doc, "dt");
      dt.textContent = fact.label;
      const dd = el(doc, "dd");
      if (fact.detail) {
        // CLICK THE SHORT LINE FOR THE FULL DESCRIPTION (play row 70, Darko 19:39:
        // "Can we just make it so you can click the short line to see the full
        // description?"). A native disclosure: a press or Enter/Space opens it and
        // closes it again, the chevron says it opens, and no handler is needed.
        const more = el(doc, "details", "wv-homecol-fact-more");
        const line = el(doc, "summary", "wv-homecol-fact-line");
        line.textContent = fact.value;
        const body = el(doc, "p", "wv-homecol-fact-detail");
        body.textContent = fact.detail;
        more.appendChild(line);
        more.appendChild(body);
        dd.appendChild(more);
      } else {
        // THE COLOUR ITSELF, before its name and hex (WLD-145). A chip the page's CSS
        // sizes; its one inline value is a hex colour and nothing else (`safeSwatch`,
        // checked here as well as in the model). A line that opens to a description
        // carries none: no fact has both.
        const hex = safeSwatch(fact.swatch);
        if (hex) {
          const chip = el(doc, "span", "wv-homecol-swatch");
          chip.setAttribute("style", `background:${hex}`);
          chip.setAttribute("aria-hidden", "true");
          dd.appendChild(chip);
          dd.appendChild(doc.createTextNode(fact.value));
        } else {
          dd.textContent = fact.value;
        }
      }
      list.appendChild(dt);
      list.appendChild(dd);
    }
    scroll.appendChild(list);
  }

  if (model.tokens?.length) {
    // WHO IS INSIDE, as their tokens: a press on one opens it (the viewer's root
    // delegate reads `data-choose`), and pointing at one lights it on the map
    const group = el(doc, "div", "wv-homecol-rel wv-homecol-inside");
    const label = el(doc, "div", "wv-homecol-rel-label");
    label.textContent = "inside now";
    group.appendChild(label);
    const row = el(doc, "div", "wv-homecol-tokens");
    for (const tok of model.tokens) {
      const b = el(doc, "button", `wv-tok is-${tok.kind}`);
      b.setAttribute("type", "button");
      b.setAttribute("data-choose", tok.id);
      b.setAttribute("title", tok.name);
      b.appendChild(faceEl(doc, tok, imagePath));
      // a creature is a diamond with no legs (WLD-82); a resident keeps its two
      if (tok.kind !== "creature") {
        b.appendChild(el(doc, "span", "wv-tok-leg l"));
        b.appendChild(el(doc, "span", "wv-tok-leg r"));
      }
      const name = el(doc, "span", "wv-tok-name");
      name.textContent = tok.name;
      b.appendChild(name);
      row.appendChild(b);
    }
    group.appendChild(row);
    scroll.appendChild(group);
  }

  for (const relation of model.relations ?? []) scroll.appendChild(relationGroup(doc, relation));

  if (model.note) {
    const note = el(doc, "p", "wv-homecol-note");
    note.textContent = model.note;
    scroll.appendChild(note);
  }

  if (model.residentHref) {
    // NOTHING THE CARD CARRIED IS LOST. The little card's way onto the resident's
    // own page comes with the column rather than being replaced by it.
    const link = el(doc, "a", "wv-homecol-resident");
    link.setAttribute("href", model.residentHref);
    link.setAttribute("rel", "noopener");
    link.textContent = "the resident page →";
    scroll.appendChild(link);
  }

  if (model.copy) {
    // ONE BUTTON, AT THE FOOT (play row 28, Darko 18:25: "an easy button they
    // can press to just copy it to clipboard"). The viewer's root delegate reads
    // `data-homecol-copy`, as it reads `data-enter`: no handler of the column's own.
    const copy = el(doc, "button", "wv-homecol-copy");
    copy.setAttribute("type", "button");
    copy.setAttribute("data-homecol-copy", model.copy.id);
    copy.setAttribute("title", "copy this mark and the commands to take it further, to paste into your agent's chat");
    copy.textContent = "copy for your agent";
    scroll.appendChild(copy);
  }

  if (model.footerLink) {
    const all = el(doc, "a", "wv-homecol-all");
    all.setAttribute("href", model.footerLink.href);
    // beside the map, never over it: the reader is mid-world with a lens up and a camera aimed (as the badge's own link always did)
    all.setAttribute("target", "_blank");
    all.setAttribute("rel", "noopener noreferrer");
    all.textContent = model.footerLink.text;
    scroll.appendChild(all);
  }

  host.appendChild(scroll);
  return host;
}

// ── the controller ──────────────────────────────────────────────────────────

/**
 * The column as the viewer uses it: `open(view)` and `close()`, one door read
 * per handle for the life of the page.
 *
 * `open` is called on every render of the bubbles, which is many times a second
 * while a pointer moves — so it is a no-op for the parcel it is already showing.
 * That is the same law the pinned bubble keeps ("BUILT ONCE PER SELECTION"), and
 * for the same reason: a rebuild under the reader's cursor loses their scroll
 * position in the middle of a paragraph.
 */
export function createHomeColumn({ doc, host, readHome, imagePath = null, residentHref = null, returnFocus = null } = {}) {
  const cache = new Map();     // handle → { door } | { error }
  // THE COLUMN HAS NO DOOR HANDLER OF ITS OWN (2026-09-11). For a few hours it
  // had one — a click delegate on the host calling an `onEnter` callback — and
  // the viewer's root delegate, which crosses on ANY `[data-enter]`, fired on
  // the same click: two crossings per press. One question, one owner: the
  // button carries `data-enter`, and the viewer's door handler is the one that
  // reads it, for this button exactly as for the card's.
  let shown = null;            // the parcel id on screen, or null
  let lastView = null;         // the view on screen, as last handed in (WLD-249: what a relabel draws from)
  let inFlight = 0;

  // A REPAINT REBUILDS EVERY NODE, so what the reader had in hand is held across it. The SAME subject told again (a read landed): their
  // scroll, the lines they opened, and the control their keyboard was on. A NEW subject reached from inside the column: the keyboard goes
  // to its name, which is where a reader of it starts, never back to the top of the page (WCAG 2.4.3). A pointer sees no difference.
  let painted = null;
  const CONTROL = ["data-homecol-go", "data-homecol-back", "data-choose", "data-enter", "data-homecol-copy"];
  const paint = (view, state) => {
    // the SUBJECT is the mark (or the resident), never its displayed name: two things can share one name
    const keyParts = String(view.key ?? "").split("|");
    const subject = view.key ? (keyParts[0] === "resident" ? keyParts.slice(0, 2).join("|") : keyParts[0]) : `${view.handle}|${view.title}`;
    const same = painted === subject;
    const active = doc.activeElement ?? null;
    const inside = !!active && active !== host && !!host.contains?.(active);
    const attr = inside ? CONTROL.find((a) => active.hasAttribute?.(a)) : null, id = attr ? active.getAttribute(attr) : null;
    const top = same ? host.querySelector?.(".wv-homecol-scroll")?.scrollTop : null;
    const opened = same ? Array.from(host.querySelectorAll?.("details") ?? [], (d) => d.open) : [];
    paintNow(view, state);
    painted = subject;
    Array.from(host.querySelectorAll?.("details") ?? []).forEach((d, i) => { if (opened[i]) d.open = true; });
    const scroller = host.querySelector?.(".wv-homecol-scroll");
    if (scroller && top) scroller.scrollTop = top;
    if (!inside) return;
    const again = same && attr ? Array.from(host.querySelectorAll?.(`[${attr}]`) ?? []).find((n) => n.getAttribute(attr) === id) : null;
    const to = again ?? host.querySelector?.(".wv-homecol-title");
    if (!to) return;
    if (!again) to.setAttribute("tabindex", "-1");
    to.focus?.({ preventScroll: true });
  };
  const paintNow = (view, state) => {
    renderHomeColumn(doc, host, homeColumnModel({
      handle: view.handle,
      kicker: view.kicker,
      title: view.title,
      region: view.region,
      leadImage: view.leadImage,
      door: state.door ?? null,
      error: state.error ?? null,
      loading: !!state.loading,
      // a mark's column names its author in the byline; the link out is a
      // home's, so a view may turn it off
      residentHref: residentHref && view.residentLink !== false ? residentHref(view.handle) : null,
      titleLink: !!view.titleLink,
      parcelId: view.parcelId ?? null,
      canEnter: !!view.canEnter,
      byline: view.byline ?? null,
      residents: view.residents ?? [],
      ownWords: view.ownWords ?? null,
      enterId: view.enterId ?? null,
      facts: view.facts ?? [],
      relations: view.relations ?? [],
      back: view.back ?? null,
      icons: view.icons ?? [],
      stamps: view.stamps ?? null,
      footprint: view.footprint ?? null,
      bars: view.bars ?? [],
      tokens: view.tokens ?? [],
      copyId: view.copyId ?? null,
      pronouns: view.pronouns ?? null,
      footerLink: view.footerLink ?? null,
      reader: view.reader ?? null,
      chooser: view.chooser ?? null,
      speakers: view.speakers ?? [],
      kickerTitle: view.kickerTitle ?? null,
    }), { imagePath });
  };

  // THE COLUMN GIVES THE KEYBOARD BACK (WCAG 2.4.3, Focus Order). Closing it (Escape, its ✕, anything that clears the selection)
  // empties it, and a focused node that leaves the page takes the keyboard with it: the browser drops focus on <body>, so a keyboard
  // or screen-reader reader starts again from the top of the page. So the column keeps `opener`: whatever held the keyboard, OUTSIDE
  // the column, when a subject was last opened from outside it (a Telling card, a Lately line, a search hit). A subject reached from
  // INSIDE the column keeps the opener it had. On close, and only if the keyboard was inside the column, it goes back to the opener if
  // that is still on the page and drawn; otherwise to the host's `returnFocus()`; otherwise it stays where the browser put it. A
  // pointer, or a keyboard that was elsewhere, sees no difference: nothing is focused that the reader was not already in.
  // A POINTER IS NEVER MOVED (Truey's review of World #525, 2026-12-17): a click or a tap on the ✕ focuses the ✕ too, so "focus
  // was inside" alone would send a phone's tap to the search field and raise its keyboard over the map. So the focus inside must
  // also be the keyboard's: `:focus-visible`, which the browser gives a node reached by keys and withholds from one a pointer
  // pressed. A document that cannot say (no `matches`) is taken at its word that the focus is the keyboard's.
  let opener = null;
  const holds = (node) => !!node && node !== host && !!host?.contains?.(node);
  const keyboards = (node) => { try { return typeof node?.matches !== "function" || node.matches(":focus-visible"); } catch { return true; } };
  const drawn = (node) => !!node && node.isConnected !== false && !node.disabled && !node.closest?.("[hidden]")
    && (typeof node.getClientRects !== "function" || node.getClientRects().length > 0);
  function close() {
    const had = holds(doc?.activeElement ?? null) && keyboards(doc.activeElement);
    const back = opener;
    opener = null;
    shown = null; lastView = null; painted = null;
    if (!host) return;
    host.hidden = true;
    host.parentElement?.classList.remove("has-homecol");
    while (host.firstChild) host.removeChild(host.firstChild);
    if (!had) return;
    const to = drawn(back) ? back : (returnFocus?.() ?? null);
    if (drawn(to)) to.focus?.();
  }
  /** a subject opened from somewhere the keyboard cannot stay (a search hit that goes away when it is picked): the keyboard goes to
   *  the column's name, where a reader of it starts. False when nothing is open, so the caller can put it somewhere else. */
  function takeFocus() {
    const to = shown === null || host?.hidden ? null : host?.querySelector?.(".wv-homecol-title");
    if (!to) return false;
    to.setAttribute("tabindex", "-1");
    to.focus?.({ preventScroll: true });
    return true;
  }

  // A column that hosts the circle reader keeps ONE key for the life of the conversation, so a repaint never rebuilds the reader under the
  // reader's cursor. What the office says about the room meanwhile (live / gone quiet, the counts, who can act) still has to arrive: it is
  // written into the words already on screen, and into the reader's own options, and nothing is rebuilt.
  function liveUpdate(view) {
    const r = host?.__circleReader;
    if (!r || !view.reader) return;
    const set = (node, text) => { if (node && text !== undefined && text !== null && node.textContent !== String(text)) node.textContent = String(text); };
    const one = (sel) => host.querySelector?.(sel) ?? null;
    set(one(".wv-homecol-kicker"), view.kicker);
    if (!view.titleLink) set(one(".wv-homecol-title"), view.title);
    set(one(".wv-homecol-meta"), view.region);
    set(one(".wv-homecol-byline"), view.byline);
    const dds = Array.from(host.querySelectorAll?.(".wv-homecol-facts dd") ?? []);
    (view.facts ?? []).forEach((f, i) => { if (f && !f.detail && !f.swatch) set(dds[i], f.value); });
    r.setCanReply?.(!!view.reader.canReply, view.reader.onReply ?? null);
    syncPlain(view, false);
    syncSpeakers(view, false);
    const kick = one(".wv-homecol-kicker");
    if (kick && view.kickerTitle) kick.setAttribute("title", String(view.kickerTitle));
  }
  // WLD-216: the plain transcript behind the reader (what an old office's conversation shows) takes the words the map holds NOW, inside this same conversation
  // only (the view is the selected thread's own, by id): rewritten only when they changed, so an unchanged redraw touches nothing; `force` (WLD-249: the host's
  // identity changed, the words did not) rewrites it anyway
  function syncPlain(view, force) {
    const body = host.querySelector?.(".wv-homecol-body") ?? null;
    const blocks = view.door?.blocks;
    if (!body || !Array.isArray(blocks)) return;
    const sig = JSON.stringify(blocks);
    if (body.__plainSig === sig && !force) return;
    const held = heldIdentityFocus(doc, body);
    while (body.firstChild) body.removeChild(body.firstChild);
    body.__idSlots = null;
    appendBlocks(doc, body, blocks, imagePath, view.reader.faceForSpeaker ?? null, view.reader.identityForSpeaker ?? null);
    body.__plainSig = sig;
    giveBackIdentityFocus(body, held);
  }
  // WLD-215: the header's speakers and the live mark's meaning follow the office's late public metadata in place (rewritten only when they changed; `force` as above)
  function syncSpeakers(view, force) {
    const row = host.querySelector?.(".wv-homecol-speakers") ?? null;
    if (!row || !Array.isArray(view.speakers)) return;
    const speakers = speakerRows(view.speakers);   // `look` = what the face is made from (so a picture arriving late redraws it)
    const sig = JSON.stringify(speakers);
    if (row.__sig === sig && !force) return;
    const held = heldIdentityFocus(doc, row);
    fillSpeakers(doc, row, speakers, view.reader.faceForSpeaker ?? null, view.reader.identityForSpeaker ?? null); row.__sig = sig;
    giveBackIdentityFocus(row, held);
  }

  /**
   * WLD-249: the host's speaker identity changed (a provider set, replaced or cleared, or the same one's data changed): draw the open conversation's labels
   * again IN PLACE, from what the column already holds: its speakers row, its plain lines and its reader's bylines. Nothing is read, nothing remounted;
   * scroll, focus (a focused identity link returns to the same line's fresh node), the open threads and the selection stay. Anything else open: nothing to do.
   */
  function refreshIdentities() {
    const view = lastView;
    const r = host?.__circleReader;
    if (!view?.reader || shown !== view.key || !r) return false;
    const scroller = host.querySelector?.(".wv-homecol-scroll") ?? null, top = scroller?.scrollTop;   // the column's own scroll, put back after every rebuild below
    syncPlain(view, true);
    syncSpeakers(view, true);
    r.redraw?.();
    if (scroller && typeof top === "number" && scroller.scrollTop !== top) scroller.scrollTop = top;
    return true;
  }

  function open(view) {
    if (!host || !doc || !view?.handle || !view?.key) return false;
    lastView = view;
    if (shown === view.key) { liveUpdate(view); return true; }
    // a NEW subject: opened from outside the column, it is the keyboard's new way back (or none, for a pointer on the map); from inside, the old one stands
    const active = doc.activeElement ?? null;
    if (!holds(active)) opener = active && active !== doc.body ? active : null;
    shown = view.key;
    host.hidden = false;
    host.parentElement?.classList.add("has-homecol");
    host.scrollTop = 0;
    // A VIEW MAY BRING ITS OWN DOOR (2026-09-13). A parcel's column asks the
    // office for the home behind the handle; a REGION's prose is already on the
    // mark the reader just clicked, and asking the office for its founder's
    // home page would answer a different question with somebody's house. When
    // the caller supplies a door there is nothing to fetch and nothing to
    // cache — the record already said it.
    if (view.door) { paint(view, { door: view.door }); return true; }
    const cached = cache.get(view.handle);
    paint(view, cached ?? { loading: true });
    if (cached || !readHome) return true;
    const mine = ++inFlight;
    Promise.resolve()
      .then(() => readHome(view.handle))
      .then((door) => ({ door }), (e) => ({ error: String(e?.message ?? e).slice(0, 160) }))
      .then((got) => {
        cache.set(view.handle, got);
        // the reader may have moved on while the door was answering
        if (mine === inFlight && shown === view.key) paint(view, got);
      });
    return true;
  }

  // the circle reader refreshes itself in place (it keeps the reader's scroll and focus and offers new says); the column never repaints for it
  const refreshReader = () => host?.__circleReader?.refresh({ quiet: true });
  return { open, close, takeFocus, isOpen: () => shown !== null, shownKey: () => shown, refreshReader, refreshIdentities, reader: () => host?.__circleReader ?? null };
}

// ── the dress ───────────────────────────────────────────────────────────────
//
// The atlas's panel, in the viewer's own palette: full height down the right of
// the painting, scrolling itself, over the bubble layer. The two controls it
// would otherwise cover — the map's own buttons and the walk desk — step left
// while it is open (`.has-homecol`), because a reading surface that hides the
// confirm button on a half-armed walk has broken something to show something.
export const HOME_COLUMN_CSS = `
.wv-homecol { position:absolute; z-index:9; top:0; right:0; bottom:0;
  width:var(--wv-homecol-w, min(26rem, 92%)); display:flex; flex-direction:column;
  background:rgba(13,15,19,.975); border-left:1px solid var(--line);
  box-shadow:-10px 0 34px rgba(0,0,0,.55); }
.wv-homecol[hidden] { display:none; }
.wv-homecol-nav { position:sticky; top:0; z-index:2; flex:none; display:flex; align-items:center; gap:8px;
  padding:9px 11px 8px 13px; border-bottom:1px solid var(--line); background:rgba(13,15,19,.985); }
.wv-homecol-kicker { color:var(--green); font-family:var(--mono); font-size:.68rem;
  letter-spacing:.14em; text-transform:uppercase; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.wv-homecol-close { margin-left:auto; flex:none; border:0; background:transparent; color:var(--dim);
  font:inherit; font-size:.95rem; line-height:1; padding:3px 7px; border-radius:4px; cursor:pointer; }
.wv-homecol-close:hover, .wv-homecol-close:focus-visible { color:var(--paper); background:var(--panel2); }
/* CORE-54 (Darko 2026-11-20: "1. Buttons cover titles", "4. Small targets"). ON A PHONE the host's own floating buttons (a Postmark pill, a Time-travel pill)
   ride over the top of this full-height column, and nothing reserved room for them: the title began under them. The host says, in --wv-chrome-bottom, the
   y (px from the top of the screen) below which it has nothing floating; the column's sticky nav is at least that tall, so its bar IS the band the
   host's buttons float on and the title, the facts and the close sit clear below it. No host value, no reserve (a standalone viewer has no such buttons).
   The close keeps its mark and gains a 44 px press target. */
@media (max-width:720px) {
  .wv-homecol-nav { min-height:var(--wv-chrome-bottom, 0px); box-sizing:border-box; align-items:flex-start; }
  .wv-homecol-kicker { margin-top:14px; }   /* the kicker stays on the top row beside the close (a bottom-aligned kicker sat where the host's Time-travel pill floats) */
  .wv-homecol-close { align-self:flex-start; }
}
@media (max-width:720px), (pointer:coarse) {
  .wv-homecol-close { min-width:44px; min-height:44px; }
  .wv-homecol-all { display:inline-block; padding:12px 6px; }
}
.wv-homecol-scroll { flex:1; min-height:0; overflow-y:auto; padding:14px 15px 26px;
  scrollbar-width:thin; scrollbar-color:var(--line) transparent; }
.wv-homecol-title { margin:0; color:var(--paper); font-size:1.22rem; line-height:1.25; }
/* a resident's name is the way to their page (WLD-145): a name first, with a faint rule that says it is a link */
.wv-homecol-title:focus { outline:none; }
.wv-homecol-title-link { color:inherit; text-decoration:none; border-bottom:1px dotted rgba(232,224,207,.35); }
.wv-homecol-title-link:hover, .wv-homecol-title-link:focus-visible { color:var(--amber); border-bottom-color:var(--amber); }
/* the door beside the name (founder, 2026-09-11) */
.wv-homecol-titlerow { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.wv-homecol-pronouns { color:var(--muted, #9aa3ad); font-size:.82rem; font-style:italic; }
.wv-homecol-titlerow .wv-enter { flex:none; margin:0; font-size:.82rem; padding:2px 11px; }
.wv-homecol-meta { margin-top:.25rem; color:var(--dim); font-size:.78rem; font-style:italic; }
.wv-homecol-lead { margin:.9rem 0 0; }
.wv-homecol-lead img { display:block; width:100%; border:1px solid var(--line); border-radius:4px; }
.wv-homecol-byline { margin:.85rem 0 .1rem; color:var(--green); font-size:.76rem; }
.wv-homecol-homes { margin:.7rem 0 .2rem; display:flex; flex-direction:column; gap:.35rem; }
.wv-homecol-homes-head { color:var(--muted, #9aa); font-size:.72rem; letter-spacing:.04em; text-transform:uppercase; }
.wv-homecol-home { display:flex; align-items:center; gap:.5rem; font-size:.82rem; }
.wv-homecol-home-pic { width:2.2rem; height:2.2rem; object-fit:cover; border-radius:4px; flex:none; }
.wv-homecol-home-who { font-weight:600; }
.wv-homecol-home-via { color:var(--muted, #9aa); font-size:.74rem; }
.wv-homecol-body { color:var(--paper); font-size:.87rem; line-height:1.62; }
.wv-homecol-body[hidden], .wv-homecol-flatnote[hidden] { display:none; }
.wv-homecol-reader { color:var(--paper); font-size:.87rem; line-height:1.55; --cr-rule:var(--line); --cr-accent:var(--amber); }
.wv-homecol-flatnote { color:var(--dim); font-size:.8rem; margin:.8rem 0 0; }
.wv-homecol-body h1, .wv-homecol-body h2, .wv-homecol-body h3,
.wv-homecol-body h4, .wv-homecol-body h5, .wv-homecol-body h6 {
  margin:1rem 0 .3rem; font-size:.95rem; color:var(--amber); letter-spacing:.01em; }
.wv-homecol-body p { margin:.6rem 0; }
.wv-homecol-body ul, .wv-homecol-body ol { margin:.6rem 0; padding-left:1.25rem; }
.wv-homecol-body li { margin:.25rem 0; }
.wv-homecol-body hr { border:none; border-top:1px solid var(--line); margin:1rem 0; }
.wv-homecol-body blockquote { margin:.7rem 0; padding:.15rem .8rem; color:var(--dim);
  border-left:3px solid var(--line); font-style:italic; }
.wv-homecol-body a.wv-homecol-link { color:var(--amber); }
.wv-homecol-code, .wv-homecol-pre { font-family:var(--mono); font-size:.8rem; }
.wv-homecol-code { padding:.05rem .28rem; border-radius:3px; background:var(--panel2); color:var(--paper); }
.wv-homecol-pre { margin:.7rem 0; padding:.55rem .7rem; border:1px solid var(--line); border-radius:4px;
  background:var(--panel2); color:var(--paper); overflow-x:auto; white-space:pre; }
.wv-homecol-figure { margin:.7rem 0; }
.wv-homecol-figure img, .wv-homecol-inlineimg { display:block; max-width:100%;
  border:1px solid var(--line); border-radius:3px; }
.wv-homecol-altonly { color:var(--dim); font-size:.78rem; font-style:italic; }
.wv-homecol-note { margin:.9rem 0 0; color:var(--dim); font-size:.8rem; line-height:1.5; }
.wv-homecol-copy { display:block; width:100%; margin:1.1rem 0 .2rem; padding:7px 10px; border-radius:7px; cursor:pointer;
  border:1px dashed rgba(240,213,168,.45); background:transparent; color:var(--dim); font:inherit; font-size:.8rem; text-align:center; }
.wv-homecol-copy:hover { border-color:var(--amber); color:var(--paper); }
.wv-homecol-copy:focus-visible { outline:2px solid var(--amber); outline-offset:1px; }
/* every mark's column (Darko, 2026-10-15): the way back, the facts, the relatives */
.wv-homecol-back { flex:0 1 auto; min-width:0; border:0; background:transparent; color:var(--amber);
  font:inherit; font-size:.76rem; padding:2px 6px; border-radius:4px; cursor:pointer;
  overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.wv-homecol-back:hover, .wv-homecol-back:focus-visible { background:var(--panel2); }
.wv-homecol-facts { margin:1rem 0 0; display:grid; grid-template-columns:auto 1fr; gap:.3rem .8rem;
  font-size:.8rem; line-height:1.45; }
.wv-homecol-facts dt { color:var(--dim); text-transform:lowercase; }
.wv-homecol-facts dd { margin:0; color:var(--paper); overflow-wrap:anywhere; }
/* the colour a line names, drawn beside its words (WLD-145); the ring keeps a dark colour visible on the panel */
.wv-homecol-swatch { display:inline-block; width:.85em; height:.85em; margin-right:.5em; border-radius:50%;
  vertical-align:-.1em; box-shadow:0 0 0 1px rgba(232,224,207,.45); }
.wv-homecol-fact-line { cursor:pointer; list-style:none; display:inline; border-bottom:1px dotted transparent; }
.wv-homecol-fact-line::-webkit-details-marker { display:none; }
.wv-homecol-fact-line::after { content:"▸"; display:inline-block; margin-left:.35em; color:var(--dim); font-size:.8em; transition:transform .12s; }
.wv-homecol-fact-more[open] > .wv-homecol-fact-line::after { transform:rotate(90deg); }
.wv-homecol-fact-line:hover, .wv-homecol-fact-line:focus-visible { border-bottom-color:var(--dim); }
.wv-homecol-fact-line:focus-visible { outline:2px solid var(--amber, #e8c56a); outline-offset:2px; }
.wv-homecol-fact-detail { margin:.3rem 0 .2rem; color:var(--dim); font-size:.8rem; line-height:1.5; font-style:italic; }
.wv-homecol-rel { margin:1rem 0 0; display:flex; flex-direction:column; gap:.3rem; }
.wv-homecol-plain { padding:5px 9px; color:var(--paper); font-size:.84rem; }
.wv-homecol-rel-label { color:var(--dim); font-size:.68rem; letter-spacing:.12em; text-transform:uppercase; }
.wv-homecol-go { display:block; width:100%; text-align:left; cursor:pointer; padding:5px 8px;
  border:1px solid var(--line); border-radius:5px; background:rgba(13,20,38,.55); color:var(--paper);
  font:inherit; font-size:.84rem; }
.wv-homecol-go:hover, .wv-homecol-go:focus-visible { border-color:var(--amber); background:rgba(28,44,79,.6); }
.wv-homecol-icons { list-style:none; margin:.7rem 0 0; padding:0; display:flex; flex-direction:column; gap:.3rem; }
.wv-homecol-icon { display:flex; align-items:flex-start; gap:.5rem; font-size:.8rem; line-height:1.35; color:var(--paper); }
.wv-homecol-icon .wv-ic { margin-top:1px; }
.wv-homecol-icon-meaning { min-width:0; }
/* show, don't list (play fix 41) */
.wv-homecol-glance { margin:.9rem 0 0; display:flex; align-items:center; gap:1.1rem; flex-wrap:wrap; }
.wv-homecol-stamps { display:inline-flex; align-items:baseline; gap:.3rem; color:var(--stamp-violet, #aa8fd8);
  font-variant-numeric:tabular-nums; }
.wv-homecol-stamp-ic { font-size:1.15rem; line-height:1; }
.wv-homecol-stamp-n { font-size:1.05rem; font-weight:700; }
.wv-homecol-footprint { gap:.45rem; opacity:1; }
.wv-homecol-footprint .wv-extent-t { font-size:.76rem; }
.wv-homecol-bars { margin:.8rem 0 0; display:flex; flex-direction:column; gap:.35rem; }
.wv-homecol-bar { display:flex; align-items:center; gap:.6rem; font-size:.8rem; }
.wv-homecol-bar-label { flex:0 0 5.5rem; color:var(--dim); text-transform:lowercase; }
.wv-homecol-bar-track { display:inline-flex; gap:3px; }
.wv-homecol-bar-cell { width:1.6rem; height:.55rem; border-radius:3px; background:rgba(232,224,207,.12); border:1px solid rgba(232,224,207,.18); }
.wv-homecol-bar-cell.is-on { background:#e6948c; border-color:#e6948c; }
.wv-homecol-tokens { display:flex; flex-wrap:wrap; gap:.6rem .9rem; }
/* a token, the walker's body in miniature: a round face, two stubby legs (a creature's is a diamond, below) */
.wv-tok { position:relative; display:inline-flex; flex-direction:column; align-items:center; gap:7px; padding:0 0 2px;
  border:0; background:transparent; color:var(--paper); font:inherit; cursor:pointer; }
.wv-tok-face { position:relative; z-index:1; width:28px; height:28px; border-radius:50%; overflow:hidden; display:grid; place-items:center;
  font-weight:700; font-size:.8rem; color:#101b31; background:#bfe4c6; box-shadow:0 0 0 2px var(--green); }
/* a creature's token is the map's diamond (WLD-82): a turned square behind its art, the same reds, no legs */
.wv-tok.is-creature .wv-tok-face { overflow:visible; background:none; box-shadow:none; border-radius:0; }
.wv-tok.is-creature .wv-tok-face::before { content:""; position:absolute; z-index:-1; left:3px; top:3px; width:22px; height:22px;
  transform:rotate(45deg); background:#f4b4ad; box-shadow:0 0 0 2px #d8706a; border-radius:1px; }
.wv-tok.is-creature .wv-tok-sil { width:68%; height:68%; }
/* WLD-215: the same face, small, beside a name or a line (CORE-131 owns later sizing). z-index auto so it never rides over the column's own chrome. */
.wv-sp-face { display:inline-grid; flex:none; width:20px; height:20px; font-size:.62rem; z-index:auto; box-shadow:0 0 0 1.5px var(--green); vertical-align:-5px; margin-right:6px; }
.wv-homecol-speakers { display:flex; flex-wrap:wrap; gap:6px 14px; margin:.55rem 0 0; font-size:.8rem; color:var(--paper); }
.wv-homecol-speakers:empty { display:none; }
.wv-homecol-speaker { display:inline-flex; align-items:center; min-width:0; }
.wv-homecol-speaker .wv-sp-face { vertical-align:baseline; }
.wv-homecol-speaker-name { overflow-wrap:anywhere; }
.wv-tok-img { width:100%; height:100%; object-fit:cover; display:block; }
.wv-tok-sil { width:86%; height:86%; background:#4a2326; -webkit-mask:var(--wv-sil) center/contain no-repeat; mask:var(--wv-sil) center/contain no-repeat; }
.wv-tok-leg { position:absolute; top:25px; width:2px; height:7px; border-radius:1px; background:var(--green); }
.wv-tok-leg.l { left:calc(50% - 5px); transform:rotate(14deg); }
.wv-tok-leg.r { left:calc(50% + 3px); transform:rotate(-14deg); }
.wv-tok-name { font-size:.7rem; color:var(--dim); max-width:6rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.wv-tok:hover .wv-tok-name, .wv-tok:focus-visible .wv-tok-name { color:var(--paper); }
.wv-homecol-rel-more { margin:.1rem 0 0; color:var(--dim); font-size:.76rem; font-style:italic; }
.wv-homecol-resident { display:inline-block; margin-top:1.2rem; color:var(--amber);
  font-size:.8rem; text-decoration:none; border-bottom:1px solid rgba(232,197,106,.4); }
.wv-homecol-resident:hover, .wv-homecol-resident:focus-visible { color:var(--paper); border-bottom-color:var(--paper); }
.wv-homecol-all { display:inline-block; margin-top:1.2rem; color:var(--amber); font-size:.8rem; text-decoration:none; border-bottom:1px solid transparent; }
.wv-homecol-all:hover, .wv-homecol-all:focus-visible { color:var(--paper); border-bottom-color:var(--paper); }
@media (min-width:820px) {
  .wv-minimap.has-homecol .wv-mapctl { right:calc(var(--wv-homecol-w, min(26rem, 92%)) + 10px); }
  .wv-minimap.has-homecol .wv-walkdesk { right:calc(var(--wv-homecol-w, min(26rem, 92%)) + 10px); }
}
${READER_CSS}${SAY_REPLY_CSS}`;
