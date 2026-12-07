---
name: thumbnail-lab
description: "Opt-in title and thumbnail workshop: compare 3–5 grounded concepts in a neutral home feed preview, collect ratings, and refine only the editor's favorites."
category: Picture and graphics
---

# Title and thumbnail lab

Run on `/thumbnail-lab` or an explicit request to develop titles and thumbnails. Read the video and `timeline_transcript`, using `media_frame` to inspect promising moments. Work on presentation assets; leave the edit itself unchanged.

## Choose distinct promises

Offer 3–5 genuinely different title themes, each with a stable variant ID, one title, a thumbnail concept, and the moment in the video that delivers its promise. Vary the angle, not just the wording. Keep titles true to what the video shows, and thumbnail text short enough to read at feed size. Use the active style from `style_guide_get` where it suits the format.

Use local source frames (`media_frame` with `path`) or a custom HTML composition in `graphic_render` for the thumbnails. Keep faces and important details readable in a small 16:9 tile. Use only the editor's footage, supplied images or clearly identified generated illustrations; never imply an invented scene actually happened.

## Optional image generation

Use Kuble Creative Director (KCD) only when its additional HTTP MCP server is connected in Settings → Advanced and its tools are exposed. Call the actual server-prefixed tools offered by the harness (for example `mcp__kuble-creative-director__get_guide`). If it is missing, say so clearly and continue with local frames and HTML; leave a To do for any concept that still requires an unavailable image.

Read `get_guide`, then use `list_templates`, `list_workflows` and `get_workflow` to choose an image model/template by the server's real schema. Before **every paid run**, call `estimate_run` for the exact inputs, tell the editor its cost and currency, and use `task_question` to get an explicit yes. Stop until answered. A request for thumbnails or a favorable rating is not payment approval. Never pay through `create_from_template` or `run_workflow` without consent; a new run or changed inputs need a fresh estimate and yes. Use `get_run`, `get_workflow_results` and `get_workflow_costs` to retrieve and account for approved work. Download the result into the task artifact directory and retain the prompt, estimate, consent and result reference with the round.

## Home feed preview

- Write a self-contained local HTML page titled **Home feed preview** with the harness's file tools. Show every variant's title and thumbnail in a neutral video grid, once in a desktop layout and once at phone width. Label variant IDs outside the thumbnail. Use no YouTube branding, logo or borrowed thumbnails. Neighboring tiles are gray generic placeholders, or earlier thumbnails the editor supplied from their own work; never invent popularity figures.
- Render the page with `graphic_render` (`path` when available, otherwise `html`). Use an opaque static page with no animation, an explicit layout size and a short duration, and inspect the returned check pictures. A page containing both desktop and phone panels avoids relying on browser resizing. For local thumbnail compositions use the same route. Save a still of each returned graphic with `media_frame` at `t: 0` and a PNG `path`. Do not place these preview graphics on the timeline. `web_capture` accepts only public HTTP(S) pages; it cannot capture this local HTML. Do not serve or publish a browser version of Scarlet.
- Show the rendered desktop and phone images in chat if the harness supports editor-visible image output. Scarlet's tool check pictures are evidence for the model, not a chat attachment API. If inline image delivery is unavailable, say so, import the preview PNGs with `asset_add` (`kind: "image"`) for viewing in Media, and identify them and their actual local paths in chat. Never claim a model-only image was shown to the editor.

## Rate and refine

Ask with `task_question` for **1–5 and a comment for each variant**, listing the IDs and titles; stop until the editor answers. Record ratings and comments verbatim. A missing score remains unrated. Build the next round only for the highest-rated variants, applying their comments; ask which to keep if a tie leaves no clear shortlist. Do not regenerate losing concepts or spend again without the cost approval above. Continue until the editor picks a final title and thumbnail or asks to stop; this is a preference workshop, not evidence of click-through performance.

## Keep each round

Scarlet's shell cannot write into the library's project folder. Use the **task artifact directory named in the prompt** and create `thumbnails/round-N/` inside it with the harness's file tools. Keep the HTML, thumbnail PNGs, feed preview PNGs and a small manifest of IDs, titles, concepts, source media/time or generation provenance, ratings and comments. Report the resolved absolute directory, not a guessed project path. Resume there when available; for a later task, ask for the previous round's files if its folder is inaccessible, and never overwrite an earlier round.

This is the nearest supported folder layout, not `<project>/thumbnails/round-N`. Task artifacts are temporary (currently pruned after 14 days). Import selected images and preview PNGs through `asset_add` to keep them in project Media; ask the editor to copy the round folder to their own project folder for a lasting HTML/manifest archive. If file or shell tools are unavailable, explain the limitation and keep concepts and ratings in chat rather than claiming files were saved.
