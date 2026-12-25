# Mobile design review: glass redesign of the video list (2026-12-25)

The owner asked for a panel debate on the video list. The panel is a **UI/UX designer**, a **mobile
expert** (Android and iOS) and a **graphic artist**. They check the screen against today's glass
pattern so it looks like a top-100 app, decide the fonts, layout, layers, depth and style, and keep
revising until all three agree it is production ready.

Reference patterns (as of December 2026):
- **Apple Liquid Glass** (iOS 26 onward). Translucent, light-refracting chrome floats over the
  content. Edges are lit by a specular rim. Controls group into capsules, and content runs under
  the bars.
- **Material 3 Expressive** (Android 16). Larger, softer shapes (24–28 dp corners), tonal surfaces,
  emphasised type, and spring motion.

Both keep glass for the **navigation layer** (bars, sheets, floating controls), not for every piece
of content.

---

## Round 1: critique of the current screen

Screenshot: a 128×72 thumbnail on the left; a title cut to two words ("Punt, The Land of t…"); four
bare icons on the right (👍 👎 ⊘ ⋮); glossy "Short" and "Sub" pills; a solid red app bar.

**UI/UX designer.** The actions eat about 40% of the row, so the content (the title) loses: titles
are cut to two or three words, and people pick videos by title. Four identical icon buttons carry
equal weight, and ⊘ means nothing without a label. The verdict state is a slightly darker icon,
which is too subtle. *Wants:* content first, then one grouped control for "how did this fit", with
the new action labelled in words.

**Mobile expert.** Real blur (`BackdropFilter`) on every list card will drop frames on mid-range
Android phones, and Material and Apple both keep blur for floating chrome. So: real blur on the app
bar, nav bar and mini player only; cards get "material glass" (translucency over a coloured backdrop,
a lit rim and soft depth) with no per-item blur. Keep 48 dp touch targets. Keep the platform font
(Roboto on Android, SF on iOS): it renders best, scales with the user's text-size setting, and costs
no download. On translucent surfaces, text must still pass WCAG AA (4.5:1). *Wants:* the solid red
bar replaced by a translucent blurred bar that content scrolls under; red becomes the accent.

**Graphic artist.** The glossy top half on the badges is a 2008 web look, and white text on fully
saturated pills is loud. Glass needs something behind it to tint, but the page is flat grey, so
nothing reads as glass. *Wants:* a quiet colour backdrop (brand red, violet and amber washes at low
strength); tinted translucent chips with a light rim and a colour dot; overlays on the thumbnail
(Short, Sub) as dark glass chips; and a depth scale with four steps, not one shadow everywhere.

**Agreed for round 2:**

| Decision | Choice |
|---|---|
| Layout | A media card: full-width 16:9 thumbnail (corners 18), then a two-line title, the meta line, the chips, and an action row |
| Actions | One glass capsule: 👍, 👎 and "⊘ Not a match" (label shown), with ⋯ as its own round glass button on the right. The verdict fills its segment with a tint |
| Font | Platform font (Roboto or SF). Title 16/21 w650 −0.2 tracking; meta 13 w500 at 62%; chips 11.5 w600 +0.1 tracking; tabular figures for times |
| Layers | L0 backdrop (colour washes) → L1 glass card → L2 media → L3 dark-glass overlay chips → L4 action capsule. Chrome (app bar, nav bar) floats above with real blur |
| Depth | Card: a 24 px tinted ambient shadow plus a 1 px contact shadow. Capsule: an inset light rim. Overlay chips: dark glass at 45% |
| Style | White-glass gradient (78%→62%) with a 1 px specular rim (white 85% top-left fading to 20%). Corners: card 24, media 18, capsule and chips 999. Brand red is an accent only |

## Round 2: first glass build

What shipped: a media card, the capsule, glass chips, a colour backdrop, a translucent large-title app
bar and a frosted nav bar.

- **UI/UX:** titles now read in full, and the hierarchy is right. *Blocker:* the capsule is cut off at
  "N…" and sits on a flat white rectangle (a `Spacer` beside a `Flexible` scroll view squeezed it).
- **Mobile:** blur is on chrome only and scrolling is smooth. The "Online" status is still a flat
  white pill.
- **Graphic artist:** the dark-glass Sub/Short overlays and the tinted category chips work. Same
  blocker as UI/UX; "Online" needs the chip treatment.

Fix: the capsule takes its natural width; the status becomes a glass chip.

## Round 3

- **UI/UX:** approved, given the brand fix below.
- **Mobile:** approved. Dark mode was raised and agreed as a follow-up (the app is light-only today).
- **Graphic artist:** *not yet.* The Kavix mark is violet `#5B3FE6` with an amber play arrow, but the
  accents were Bootstrap red, so the brand doesn't carry through.

Fix: violet becomes the accent (nav indicator, liked state, highlights) and amber the highlight. Red
is kept for "Not for me" and errors. The backdrop washes become violet, amber and soft rose.

## Round 4

All three approve the list. The mobile expert asks to check the other screens before signing off.
Topics passes. The **player fails**: its actions are a grid of seven plain text buttons, which is
the owner's own complaint.

## Round 5: player

The fix: the player gets the same capsule with labels ("👍 Like | 👎 Not for me | ⊘ Not a match").
The secondary actions become round glass buttons with captions (Queue, Block, Landscape, YouTube,
More), and the player becomes a glass sheet over the backdrop with an 18/700 title.

- **UI/UX:** primary and secondary actions are clearly separated. One last flat element: the
  "Playing 1 of 1" full-width band under a hard divider.
- **Mobile:** approved; the labels the tests and screen readers use are kept.
- **Graphic artist:** approved once the queue row matches.

## Round 6: sign-off

The queue row is now a rounded glass row (corners 18, white 70% when current, a white rim, and a
thumbnail with corners 10), and the divider is gone. The player capsule shows the saved verdict
("Like (tap to undo)"), so the state stays visible.

**All three agree it is production ready.**

## Final decisions

| Area | Decision |
|---|---|
| Fonts | The platform font (Roboto on Android, SF on iOS): best rendering, follows the user's text size, no download. Scale: screen title 26/800 −0.6; card title 16/700 −0.2 (player 18/700 −0.3); meta 13/500 in ink-soft `#5E5A66`; chips and captions 11.5/600 +0.1; tabular figures for the play clock |
| Colour | Ink `#15131A`. Brand violet `#5B3FE6` is the accent; amber `#F59E0B` the highlight; red `#DC3545` only for "Not for me" and errors. Category chips use a fixed 8-colour palette chosen by the label |
| Layout | Full-width media cards (16:9 thumbnail), with a two-line title, a meta line, chips, then the capsule and ⋯. Player: video, title, meta, clock, transport, capsule, five round actions, queue |
| Layers | L0 colour backdrop → L1 glass card → L2 media → L3 dark-glass overlay chips → L4 capsule and round buttons. Chrome (app bar, nav bar) floats with real blur |
| Depth | Cards: a violet-tinted ambient shadow (24 px, y 10, 10%) plus a 1 px contact shadow. Capsule and round buttons: a 10–12 px soft shadow. Chips: a 6 px colour-tinted glow. Specular 1 px rim on glass |
| Style | White glass (78%→62%) with a gradient rim. Corners: card 24, media 18, queue rows 18, capsule, chips and buttons full pill. No gloss highlights |
| Performance | No `BackdropFilter` on list items; real blur only on the nav bar (and future floating chrome) |
| Accessibility | 48 dp targets; labels unchanged ("More like this", "Not for me", "Doesn't match criteria", "Actions", "Like", "Pause"/"Play"); text on glass is ink at AA contrast |
| Follow-ups agreed | Dark mode; a glass mini player; a custom display font if the brand wants one (needs font files added to the app) |

Code: `mobile/lib/shared/widgets/glass.dart` (tokens, `GlassBackdrop`, `GlassCard`, `GlassBar`,
`GlassIconButton`), `app_badge.dart` (glass chips), `feedback/widgets/thumbs.dart`
(`FeedbackCapsule`), `videos/widgets/video_tile.dart`, `player/widgets/player_overlay.dart`, and
`shared/theme.dart`.
