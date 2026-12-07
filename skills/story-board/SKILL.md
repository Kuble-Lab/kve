---
name: story-board
description: "Opt-in storyboard: turn a script or transcript into visual cards for approval one by one, then place only the approved cards beside the matching words."
category: Picture and graphics
---

# Storyboard from a script

Run only on `/story-board` or an explicit request for a storyboard. A routine edit does not opt in. Plan from the script pasted into chat, read an attached script with `attachment_read`, or use `timeline_transcript` when no script was supplied.

Builds on /find-sources for evidence and captures, then /b-roll and /motion-graphics in the active style, with these changes: prepare review cards first, place nothing until each card is approved, and allow clearly identified generated illustrations through the connected service below. This illustration exception overrides /b-roll's ban on generated images; it never applies to evidence.

## Plan the cards

- Read the whole script and divide it into complete sections. Give each useful visual a stable card number, the section's short verbatim cue, intended span, and one clear subject. Match cues to the current transcript with `transcript_search`; never invent timestamps for an unrecorded script. If no matching footage exists yet, keep the plan in chat and use `task_question` to ask for the recording before placing timed cards.
- Choose an **article screenshot with the relevant passage highlighted**, an **attributed quote card**, a **real photo**, or a **generated illustration**. Prefer the actual evidence where a claim needs proof. A quote card uses verified wording and attribution, never a paraphrase presented as a quotation.
- Follow the cited-source guide's supplied-links-first capture path: `screen_text` and a cursor-free `media_frame`, or `web_capture` of the exact page. Use `locate` for the quoted passage, retain its context and attribution, and highlight the original words in place. Search only for missing, specifically attributed sources as that guide describes. Record source URLs and dates with the card; never manufacture an article, quote, photo, or screenshot.
- Read the active style with `style_guide_get`. Prepare assets and private `graphic_render` previews as useful, without adding clips to the live edit. If a source or image is missing, name what is needed on that card rather than silently substituting something else.

## Optional image generation

Use Kuble Creative Director (KCD) only when its additional HTTP MCP server is connected in Settings → Advanced and its tools are exposed. Use the actual server-prefixed names offered by the harness (for example `mcp__kuble-creative-director__get_guide`), not unprefixed guesses. If it is missing, say so clearly, use local frames or drawn graphics where suitable, and leave a To do for the missing illustration.

Read `get_guide`; discover the image template or workflow with `list_templates`, `list_workflows` and `get_workflow`, following the connected server's schema. Before **every paid run**, call `estimate_run` for the exact inputs, tell the editor its cost and currency, and ask for their explicit yes with `task_question`. Stop until answered. Card approval alone is not payment approval. Never start a paid `create_from_template` or `run_workflow` without that consent; changed inputs or another run need a new estimate and yes. Retrieve the approved run with `get_run` and `get_workflow_results`, check `get_workflow_costs`, and download its image into the task artifact directory before `asset_add`. Keep the prompt and returned provenance; identify it as generated, never as documentary proof.

## Review, then place

- Put **one ranged To do per card** into Needs review using `timeline_propose`: an `addMarker` op with `marker: { id, time, end, kind: "todo", text }`, plus its own `timelineEdits` entry (`kind: "other"`, short `label`, matching `range`, and `reason`). Use `intent: "requested"` for these requested planning markers and `skipRender: true`. Keep marker text one plain sentence describing the proposed picture. Give each card its own save and `reviewGroup` so decisions stay independent even when spans overlap. Do not add visual clips in this step.
- Let the editor send a card back with **Add it** or explicitly ask to build that card. A card marked Done does not by itself request insertion. Revise only the card they comment on; rejection leaves that beat unchanged. If the choice is unclear, ask with `task_question` and stop. Do not treat approval of one card as approval of the board.
- For an approved card, recheck its cue against the current transcript, then follow the B-roll and graphics guides to place it with `asset_add`, `graphic_render` and `timeline_propose` as needed. Keep narration running, follow the active style, and resolve that card's marker with `updateMarker` only after successful placement. Use `check` on the placed edit for source uncertainty or another unresolved judgment call.
- Inspect the result with `timeline_frame` at the entrance, relevant words and closing hold. Confirm readable highlighting, honest attribution and timing, and keep unapproved or blocked cards waiting in Needs review.
