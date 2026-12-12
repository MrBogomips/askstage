# Issue #155: zoom a page, and fit it to its frame

These notes say what a user can do with the zoom control in a page's head line. The docsite is written from them.

## What works

- **A zoom group in the page's head line**, left of Postpone, Decline… and Links, for every page the agent wrote (a plain question has none; a closed session keeps it, since it changes only the view). From left to right:
  - **−** zooms out one step; **+** zooms in one step. The steps are 40%, 50%, 67%, 75%, 80%, 90%, 100%, 110%, 125%, 150%, 175% and 200%. Each is dimmed and does nothing at its end of the range. After a fit that left a value between two steps (71%), − goes to the step below (67%) and + to the step above (75%).
  - **The percentage** shows the scale ("100%"). A click goes back to 100%.
  - **Width** scales the page until the width of its content fits the frame. **Whole page** scales it until the whole content, width and height, fits. Each takes a whole percent between 40% and 200%, not necessarily a step.
- **The page is scaled as a whole**, not the shell. The frame keeps its place and size; the page inside it is laid out at the frame's size divided by the scale and drawn at the frame's size, so at 50% it has twice the room and everything looks half as big. AskStage never changes the page's file or its content.
- **Per page, for as long as the board is loaded.** The scale stays with the page: leave it and come back, or let the agent rewrite it (a new revision), and it is where you left it. It is not kept across a reload or a new session, and it is not among the View settings.
- **Width and Whole page need the page to say how big its content is.** The pages the plugin's skill and examples write do. When a page does not, both are dimmed with "This page does not report its size" as their tooltip and name; −, the percentage and + still work.
- **A fit is a one-off, not a mode.** The scale does not follow the page as it changes: press the fit again after a change. If the content does not overflow the frame in the direction asked, the fit goes to 100%; from a zoomed-out scale (a page that fits at 40%) that can take a second press to settle, and pressing a fit a second time on a page that now fits goes back to 100%.
- **In a narrow window the zoom group gives way, never the commands.** After the head's own words (the revision, "Page by the agent", the file's start), "Width" and "Whole page" become icons, then only −, the percentage and + remain, then only the percentage (which still goes back to 100%); where the head line is narrower still (under about 340 px) the group is not drawn, and the scale stays until the window is wider. Postpone, Decline… and Links stay where they are at every scale and width.
- **Keyboard.** The controls are buttons in the Tab order of the head line, before Postpone. They take Enter and Space like any button. They have no single-key shortcut.
- **Tooltips**: "Zoom out", "Back to 100%", "Zoom in", "Fit the width", "Fit the whole page".

## Limits

- The scale is 40% to 200% and no more. A fit is clamped to the range: a page far wider than the frame stops at 40%.
- A page that moves its own layout when it is resized (a layout in viewport units, a page that is as wide as the frame) may not end up looking like what the fit aimed at: a fit is computed from the size the page last reported, before it laid out again.
- Zooming moves the page, so what a page handed over is held for a second again before a Send takes it, as when the chat or the list collapses (the review shows it). Citations from the page wait a second too. Postpone and Decline… are not held: the zoom does not move them.
- The page can see its own scale, since its viewport is the frame's size divided by it, as it could see its frame's size before. It cannot make the board zoom: only your press chooses a scale.

## What can go wrong

| What you see | Why | What to do |
|---|---|---|
| Width and Whole page are dimmed | The page reports no size (an older page, or one the agent wrote without it) | Use − and +, or ask the agent to rewrite the page to report its size |
| A fit goes to 100% | The page does not overflow the frame at the scale it last reported, so there is nothing to fit | Press − to make it smaller on purpose, or press the fit once more after the page has laid out again |
| After a fit the page still scrolls | A page's scroll bar takes room, or the page changed its layout when it was scaled | Press the fit again, or take the next step down with − |
| The percentage shows "100%" after a reload | The scale is kept for the loaded board only | Set it again |
