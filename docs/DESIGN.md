# Design guide

How Tally's screens should look and behave. Read it before adding or changing a screen.
When a change breaks one of these rules on purpose, say why in the pull request.

## Patterns

1. **Answer first.** Put what people came for at the top: who owes what, then the
   details, then the settings. Optional settings never push a result off the screen.
2. **Keep the whole task in view.** When people make the same choice for several items,
   show all the items, what is done, and a running total. Don't make them page through
   one at a time.
3. **Pick the repeated thing once.** Choose a person and then tap their items, rather than
   listing every person again under every item.
4. **One main action per screen.** One filled button, within thumb reach on phones.
   Everything else is an outlined or plain button. Name the action ("Save expense"), not
   "OK" or "Submit".
5. **Start with good defaults.** Fill in what Tally can guess and let people change it.
   Required fields come before optional ones.
6. **Show an error only after a mistake.** Before that, use a neutral hint. An error says
   what is wrong and how to fix it, next to the thing to fix.
7. **Show progress.** A flow with several steps names the current one and how many are
   left. Going back never loses what was entered.
8. **Drop finished choices.** Once someone picks a way to do something, hide the other ways
   and leave a clear way back.
9. **Confirm what can't be undone.** Use `ConfirmDialog` and say what will be lost. Keep
   delete buttons away from the main action.
10. **Respond to every tap.** Show that something is loading, saved or failed. AI results
    are always drafts to review, and nothing is saved until the person confirms.

## Building blocks

Reuse these before making a new one:

| Need | Use |
| --- | --- |
| Button | `Button`: `primary`, `secondary`, `danger`, `live` (Live sharing), `ghost` |
| Icon-only button | `IconButton`, which requires a label |
| Dialog | `ModalShell`: a bottom sheet on phones, centered on larger screens |
| Yes/no question | `ConfirmDialog` |
| Dropdown | `SelectMenu`, never a native `<select>` |

## Color

Colors are variables at the top of `src/styles.css`, each with a light and a dark value.
Use a variable instead of a hex code, and check both themes.

| Meaning | Use |
| --- | --- |
| Main action | `--coral-action` with `--text-on-accent` |
| You are owed, selected, done | `--green` |
| You owe, error text | `--coral-ink` |
| Secondary text | `--muted` |

- Color never carries meaning alone. Add a word or a sign: "Maya owes", "+$20.00".
- Text needs a contrast of at least 4.5:1, or 3:1 from 24px up. In the light theme `--red`
  and `--coral` are below 4.5:1 on every page background, so keep them for icons and large
  text.

## Type, size and space

- `--serif` is for titles and headline amounts. Everything else uses the default font.
- Text is at least 12px. Text fields are at least 16px up to 920px wide (see `AGENTS.md`).
- Aim for 44px tap targets (`--control-height`). Never go below 24px.
- Controls use `--radius-control` and cards use `--radius-card`.
- Line up amounts on the right with `font-variant-numeric: tabular-nums`, and never cut
  one off.

## Phones first

Most of the layout changes at two widths: at 920px the activity list becomes a drawer, and at
720px dialogs become bottom sheets. Design at 390px wide, then check 320px and desktop.

Every screen also has to work:

- in English and Chinese, with long names and large amounts
- with no data, one person, and many people
- with a keyboard and a screen reader
- with reduced motion turned on

## Using other designs

Figma Community, other apps and design galleries are good for ideas. Look at how several of
them handle the same step, take the principle they share, and apply it with Tally's own
styles. Don't copy a layout, artwork or wording. Many published designs are concepts that
were never tested, so try the idea with a few real people.

## Known gaps

Places that don't follow this guide yet. Remove a line when it is fixed.

- **Receipt, assigning dishes:** shows one dish at a time (2, 3). The red "Assign this dish"
  message appears before anyone has made a mistake (6).
- **Receipt, final review:** tax and tip settings come before each person's total (1).
- **Receipt, all steps:** the overall step isn't shown (7), and the Manual / Describe /
  Speak / Receipt tabs stay visible throughout (8).
- **Contrast:** small negative balances (`.negative`) use `--red`, which is below 4.5:1 in
  the light theme. White text on `--red` delete buttons is below it in both themes.
- **Small text:** the time under an expense and some agent guide labels are 11px, and the
  "Experimental" tag is 10px.
- **Phone layout:** the closed activity list leaves a faint shadow on the left edge of the
  screen.
