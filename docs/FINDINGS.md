# Findings

Ten issues found on the existing site at `eliteclinicsbe.com`, and what was done about each.

---

**F-001 · The hero photograph was being served at 25 megapixels.**
`IMG_6251.jpg` is 6240 × 4160 and the page requested it at full size — a 9.1 MB JPEG,
downloaded by every visitor including everyone on a phone. This was almost certainly the
single biggest reason the site felt slow.

*Fixed.* Full responsive ladder, 480 → 3840, in AVIF with WebP and JPEG fallbacks, correct
`srcset` and `sizes`, dimensions declared, one preloaded LCP image. **A phone now pulls
28 KB where it used to pull 9.1 MB.** All EXIF, including GPS, is stripped.

**F-002 · Six treatments had prices but no descriptions.**
Sculptra, Biostimulation, Novuma, Karisma, Sunekos and Exosomes appeared on the price list
with nothing explaining what they are.

*Fixed, with a caveat.* All six now have their own page. Descriptions were written
conservatively and none of them are published without medical sign-off — see
`CLIENT_ACTIONS.md` §4, which states honestly how confident we are about each. For Novuma
we could not verify what the product is, so we did not invent a mechanism; that page is
written around the consultation instead.

**F-003 · A testimonial praises "Diaz", not Dr. Villanueva.**
CéLINE's review names a practitioner called Diaz three times. The doctor is Dr. Jhossy
Villanueva.

*Held.* The review is in `content/pages.json` with `publish: false` and the reason
recorded. It will not appear until the client explains who Diaz is. An unexplained third
name on a medical site erodes exactly the trust the page exists to build.

**F-004 · WordPress comment forms were enabled on a clinic website.**
"Laat een reactie achter… E-mail (Vereist) Naam (Vereist) Site" appeared on the home and
about pages.

*Gone.* Not applicable to a static rebuild — there is no comment system, and no form of any
kind, so there is nothing to moderate and no personal data collected.

**F-005 · `og:locale` was `nl_NL`.**
Dutch (Netherlands) on a Belgian practice.

*Fixed.* `nl_BE`, with `hreflang="nl-BE"`, `en`, and an `x-default` pointing at the Dutch
page, on all 38 routes.

**F-006 · Social share images were WordPress.com defaults.**
`s0.wp.com/i/webclip.png` as the tile, and an auto-generated card on the treatments and
price pages. Sharing any page produced generic WordPress branding.

*Fixed.* Seven purpose-built 1200 × 630 cards, one per page type, rendered from the site's
own typography and photography.

**F-007 · The route naming was confused.**
`/about/` was the **Contact** page. `/about-me/` was the About page. Both `/` and `/home/`
existed and served the same content.

*Fixed.* Clean Dutch routes throughout, with redirect stubs left at the old WordPress paths
(`/home/`, `/about/`, `/about-me/`, `/prijslijst/`) so existing links and any search-engine
history land in the right place. The stubs carry `noindex` and a canonical to the new URL.

**F-008 · No structured data, blank alt text, flag-icon language switcher.**
All three were free wins.

*Fixed.* `MedicalClinic` with `openingHoursSpecification`, `Physician`, `MedicalTherapy`
per treatment, `FAQPage`, `BreadcrumbList` — all validated as parsing on every route.
Every image has descriptive alt text in both languages. The language switcher uses
language names, not flags: a flag is a country, not a language, and Belgium is exactly the
place where that distinction matters.

**F-009 · Belgian rules on advertising aesthetic medicine.**
Belgium regulates this more tightly than most sectors, including how prices may be
promoted.

*Handled as far as we responsibly can, and escalated.* All copy is factual and
non-promotional: no superlatives, no promised outcomes, no before-and-after imagery in any
form. The price page can be switched to "discussed at consultation" with one build flag and
no redesign. **We have not tried to interpret the regulations** — that is the first item in
`CLIENT_ACTIONS.md`, addressed to the client's professional body or legal advisor.

**F-010 · There is no gold in the logo.** *(new — found during the rebuild)*
The brief specified a two-colour mark: a dusty rose wordmark with the single-line face
drawn in gold, `#C9A227`.

Measuring the actual logo file pixel by pixel, the wordmark and the line drawing are the
same colour: **`#B7A196`**, a rose-taupe. There is no gold anywhere in the artwork.

*Corrected.* The palette uses the measured value. Introducing a saturated yellow-gold would
have broken a deliberately quiet six-colour system and made the site look like a different
brand from the logo sitting at the top of it. A second, darker rose (`#7A6659`) was derived
for text and buttons, because the brand rose is 2.30:1 against the page background and
fails contrast for anything you have to read.

---

## Also worth recording

**The photography is almost all needles.** Three of the four full-resolution camera files
show a syringe entering a face. They are honest, but on a site whose entire job is to lower
the heart rate of someone deciding whether to let a stranger inject her, a needle above the
fold works against you. The calmest frame is the hero; the close-ups were moved to the
pages where the reader has already decided. See `SHOOT_LIST.md`.

**The reference site does less than it appears to.** The client named LACLINIC DENTAL as
their reference, specifically its scroll behaviour. Inspecting it, its image reveals are
plain opacity fades — no transforms, no clip-paths, no parallax. That set the calibration:
this site's scale-reveal and 8% parallax are already considerably more than the thing being
referenced, which is the right side of the line to be on.
