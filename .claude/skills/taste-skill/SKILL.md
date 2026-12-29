---
name: taste-skill
description: Design guidance for Aladdin's customer-facing pages. Use when designing, restyling or critiquing a page or section (homepage, landing, marketing, profile), or when something "looks basic", "generic" or "AI-made". Not for backend work.
---

# Taste skill (guidance only)

Adapted from the main skill in https://github.com/leonxlnx/taste-skill (listed
there as MIT). This is a summary in our own words plus project rules, not a
copy. The original's scripts, browser tooling and Stop hook are deliberately
left out: nothing here runs code.

The user's explicit choices and already approved designs win over this file.
When they conflict, follow the user and mention the conflict once.

## Before designing
- Know the page's one job, its reader, and which real assets exist.
- Look at about three comparable products for conventions. Don't copy them.
- Show the design first and wait for approval before changing code.

## First screen
- The offer and the next step are clear within three seconds.
- One subject or one typographic idea dominates. Group the rest.
- At most one short paragraph. Prices sit lower down, next to their terms.

## Avoid these defaults
- Rows of three matching cards, numbered 01/02 labels, badges and glows.
- Small uppercase labels above headings, uppercase monospace labels.
- Decorative lines, invented logos, arrows on everything, italic accent words.
- Preset purple or neon. Cream only for real surfaces, not as a mood.
- Serif type unless the brand has it or the user asks.

## Do instead
- Show the product or a worked example rather than describing it.
- Take colour from the photos and materials already on the page.
- Icons in one colour. Photos with matching light.
- Start interactive pieces from a working example. Keep native scrolling,
  keyboard and touch. With reduced motion, go straight to the end result.
- A full landing page needs real variety between sections, not one layout
  repeated.

## Honesty
- Never invent claims, features, reviews, numbers or guarantees.
- Invented people, prices or ratings in an illustration must be labelled as
  examples on the page.
- Use original or licensed images only.
- Payment copy must match `lib/booking-lifecycle.ts`; amounts come from
  `lib/fees.ts`.

## Project checks
- Tokens live in `app/globals.css`. Add UI text to both `en.ts` and `lt.ts`.
- Headings are dark by default (base layer). On dark surfaces set the heading
  colour on the heading itself.
- Size frames around text in rem, never px, so larger browser text fits.
- Neighbouring sections share the same outer edges, padding and radius.
- Check about 360, 768, 1024, 1440 and 1920+ px wide, in English and
  Lithuanian, with enlarged text. Then test the main action by keyboard.
- Say plainly what was and wasn't seen rendered.
