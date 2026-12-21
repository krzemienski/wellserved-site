# Well Served — website prototype

Private members club in New York for released IDF lone soldiers. This repo holds a static website template (mission, Mission Protocol, membership, card, events, application, partners, FAQ) in **three design directions**, all on flat black with one accent. All three use the club's real badge (`assets/badge-mask.png`, tinted per option with a CSS mask) and its own mission copy from wellservednyc.com.

| Option | Accent | Personality | Path |
|---|---|---|---|
| A · Ember | `#E2733A` burnt orange | Editorial serif, private-dining-room warmth | `option-a-ember/` |
| B · Field | `#9FC45E` field green | Briefing-document grid, mono labels, "standing orders" | `option-b-field/` |
| C · Harbor | `#2FB4C6` teal blue | Modern luxury minimal, card as hero | `option-c-harbor/` |

## Review links
* **Live (GitHub Pages):** https://krzemienski.github.io/wellserved-site/
* **Live (Cloudflare):** https://wellserved.krzemienski.workers.dev/ (deploy: `scripts/deploy-cloudflare.sh`, config in `wrangler.jsonc`)
* **PRD page:** `/prd/` on both hosts, generated from `PRD.md` with `python3 scripts/build-prd-page.py PRD.md assets/badge-mask.png prd/index.html` (needs `pip install markdown`); re-run it after editing `PRD.md`
* Instant preview (works now):
  * Hub: https://raw.githack.com/krzemienski/wellserved-site/main/index.html
  * A: https://raw.githack.com/krzemienski/wellserved-site/main/option-a-ember/index.html
  * B: https://raw.githack.com/krzemienski/wellserved-site/main/option-b-field/index.html
  * C: https://raw.githack.com/krzemienski/wellserved-site/main/option-c-harbor/index.html

## Current branding (reviewed 2026-12-20)
Sources: [@wellservednyc](https://www.instagram.com/wellservednyc/) and the live Squarespace site at [wellservednyc.com](https://www.wellservednyc.com).

| | Today |
|---|---|
| Mark | Oval badge: "Well Served" in italic script, pennant flag, "Est. 2026", "The Lone Soldier Club" |
| Tagline | "Life after service." |
| IG bio | "A private social club for those who served · Rooted in the lone soldier experience · Launching in NYC · Applications now open" |
| Palette | Cream `#F5F1E7`, navy `#18243B`, steel blue `#809EAE` |
| Type | Marcellus (headings), PT Serif (body), pill buttons |
| Pillars | Community & Social Life · Career & Growth · Lifestyle & Support |

**Kept in all three options:** the badge, "Life after service.", "The Lone Soldier Club · Est. 2026", the mission copy (verbatim), "Apply for an invitation" as the primary action, the pennant as the favicon.
**Changed:** cream becomes flat black and navy/steel blue become one accent, per the brief. The Mission Protocol, benefits, card, events, application, partners and FAQ are new.

`assets/badge-mask.png` is built from the alpha channel of the site's logo file. Ask for the vector original before print or card production.

## Similar organizations

| Org | Base | What they do | Overlap with Well Served | Gap Well Served fills |
|---|---|---|---|---|
| **Nevut** (International Lone Soldiers Inc.) — nevut.org | US, chapters incl. Manhattan, Rockland, NJ, LA, AZ | Post-service support for lone soldier veterans in the US: mental health, career, community events, Tzemed peer-pairing | Very high: same population, has a Manhattan chapter | Nevut reads as a support nonprofit (BBQs, meetups). Well Served is upscale and members-only, with a card and city partner perks |
| **Cohen Security Foundation** | Colorado / San Diego | Resettlement, education and social support for lone soldiers returning to the US. Sister company Cohen Security hires vets | Jobs plus community | Focused on the security industry and not based in NYC. No hospitality or club layer |
| **Growing Wings** | Waltham, MA + Israel | "For lone soldiers, by lone soldiers." Support in Israel, plus community events and speaking platforms (Strong Voices for Israel) in the US | Events | Their US side is mainly events and advocacy, with no membership benefits |
| **HaGesher HaBayita – The Bridge Home** | Chicago | Programming and resources for released lone soldiers coming home | Mission is nearly identical | Small and Chicago-based |
| **FIDF + Nefesh B'Nefesh** | National | Confidential therapy for Iron Swords veterans at US clinics or by telehealth | Mental health benefit | A possible referral partner, so we don't have to build care ourselves |

**Comparable models outside the lone-soldier world:** American Corporate Partners (vet mentorship), Headstrong (veteran mental health), Bunker Labs (veteran founders), Team RWB (social and fitness), Soho House / Zero Bond (members-club format), Veterans Advantage (discount card).

**Positioning:** support for this population exists, but nobody has made it *aspirational*. Well Served = Nevut's mission delivered with Soho House's hospitality and design. Partnering with Nevut and FIDF/NBN for clinical referrals is likely smarter than competing with them.

## Open decisions (marked `TBD` on the site)
* Legal structure (501(c)(3) vs. club LLC plus a foundation) and the dues model
* Eligibility: the site says "former IDF soldiers" but the badge says "The Lone Soldier Club". Lone soldiers only, or all who served?
* Contact email. Templates link to wellservednyc.com/contact for now
* Verification method for lone-soldier status
* Real event dates and venues, launch partners, clinician network
* Wallet pass (phase 2)
* Vector badge file (SVG/AI) and original photography
