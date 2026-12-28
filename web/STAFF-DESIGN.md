# School staff workspace design guide

Keep the visitor portal, the editing preview and the staff controls visually related. Use the school's own artwork. The editing frame must render the same public components with authorized draft data, at the width chosen in preview.

## Navigation and language

- The school identity leads the top bar. Keep current save status, Undo, Redo, Preview, Review and account controls within reach. Group staff tasks by what the user wants to change.
- Keep the interface language separate from the language of the page. When switching tools, preserve both choices. English, Bahasa Melayu and தமிழ் must fit the available space. A missing translation must not erase the original.
- Reuse the same destination for the same task. An album opens its gallery, a photo opens that image, and search opens the matching content. Retain filters and restore focus on return.
- On phones, give the selected content and its controls space. Wrap long labels, allow panels to scroll, avoid covering actions with messages and preserve keyboard access. Verify short landscape viewports.

## Visual language

Use the locally served Manrope and Noto Sans Tamil families. Start with 14px type and a 1.5 line height for editing controls. Reserve heavier weights for headings, names and actions. Tamil signs and long compound words need adequate line height. Let the actual labels reflow on zoom.

| Token | Value | Use |
|---|---|---|
| Ink | #1b2b42 | Primary labels |
| Muted | #52647a | Supporting information |
| Blue | #155bcc | Active controls, links and focus |
| Pale | #e9f1ff | Selected background |
| Line | #dae1ea | Dividers |
| White | #ffffff | Work surfaces |

Use consistent spacing in multiples of 4px. Give controls practical touch targets, labels and focus states. Use text or icons alongside color. Keep messages near the affected control. Confirm consequential actions in a keyboard-accessible dialog and return focus on close.

## Drafts, files and motion

- Keep edits intact on validation errors and tab-internal navigation. Offer a way back. Never equate pending files with a saved record. Gate submission until initialization completes. Mark conflicts and ask for review before overwriting.
- Show a thumbnail and file details together. Separate permission to use a photo from whether a particular post is public. Provide count, selection, progress, retry and cancel where applicable. Keep crop, order, caption and replacement scoped to the selected use. Never silently replace a shared image across the site.
- Keep movement purposeful. Provide keyboard alternatives to drag, show the selected item, support reduced motion and pause on focus or hover. Wait for the real preview before a demonstration. Explain insufficient eligible items.
- Validate the release at phone, tablet and desktop widths with keyboard, touch emulation, enlarged text, denied storage, a failed upload and an interrupted save. Reopen the revision and verify the rendered result, including link ranges and multilingual inputs.

The media layout draws on file browsers such as RustyFiles. Selection and feedback borrow interaction ideas from Open UI and Uppy. The written review standard follows the design documentation approach discussed in the audit. These are school components with no new third-party UI packages.
