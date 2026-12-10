# A reference read beside the question, source files at their lines, chat and list that collapse (Issue #163)

What a user can do, the settings, the messages, and what can go wrong. The docsite is written from this file.

## A reference beside the question

When you open a Markdown file or a source file from a citation in a question, or with "Read here" in the Links dialog, and the window is 700 px wide or more, the file opens in a pane between the question and the chat. The question stays where it was and stays usable: you can read the file and choose an option. Under 700 px wide it opens in a dialog as before.

The pane's head has, from the top: "Links 3", which brings the Links list back at the link you were reading; the link's name; the file's whole path (with the lines, when the citation has them); a choice, when the citation points at part of the file; "Reload" and "Open in its application" (Markdown files only); and Close. Close or Escape (while the focus is in the pane) closes it and puts the focus back on the citation you came from, or on "Links" when you came from the list. An Escape pressed while you are typing in the question does not close the pane.

With the pane open, pressing another citation (or "Read here" on another link) shows that file in the pane in place of the first; Close then brings the focus back to the last citation. Selecting another question closes the pane. "Links 3" opens the Links dialog at the link you were reading; it does not keep the pane open beside it (the mockup showed both). Each time the pane opens or closes, the board holds Send for a second again, as it does for any dialog, because the layout moved.

## Source files

The agent may link a source file of the project: code, configuration or markup, with one of these endings: ts, tsx, js, jsx, mjs, cjs, json, jsonc, yaml, yml, toml, css, scss, html, xml, sh, bash, zsh, py, rb, go, rs, java, kt, swift, c, h, cpp, hpp, cs, sql. It is listed as "Source file" and has one control, "Read here". It is never opened in an application, and not offered to be. Files of other types, files named `.env` or kept in a folder whose name starts with a dot (`.git`, `.ssh`, `.github`), keys, certificates, lock files such as `package-lock.json`, and files whose name says they hold a secret (`credentials.json`, `client_secret_x.json`, `serviceAccountKey.json`, `config/secrets.yml`, `terraform.tfvars.json`, `prod.env.yaml`) cannot be linked; neither can `ini` files. A name like `keyboard.ts` or `tokens.css` is fine.

The file shows as numbered lines in the mono font, with keywords in bold, comments in the muted colour and strings in the text colour: one family of colour, nothing else. Whatever the file holds (markup, a script, a style) shows as text. A character that does not show or that reorders the text around it (such as U+202E) is drawn as its code point, `⟨U+202E⟩`, and the head of the view says "Holds characters that do not show". A file larger than 200,000 characters or with a line over 2,000 characters shows with no colour.

## Lines

A citation can name the lines it is about, `[the retry loop](src/retry.ts:40-58)` or `[the guard](docs/design.md:12)`, for a source file or a Markdown file. The view shows those lines first, marked at the edge, with three lines of context each side and the rest folded ("Lines 1 to 36 not shown"), scrolled into view. The choice "Cited lines | Whole file" in the head shows every line, the cited ones still marked. A citation that names a heading of a Markdown file shows "Cited section | Whole file" in the same way.

If the lines run past the end of the file, the view says so and shows the whole file. The agent can cite at most 500 lines at once; a longer range, a range written backwards, lines with a heading anchor, or lines on a document or a web address are refused by AskStage when the agent writes them, and the agent is told which link.

## Chat and list that collapse

From 700 px wide the chat can fold to a narrow rail, and from 480 px wide the question list can; each folds by a control at the head of the column, at any time.

- The chat's rail has a button to show the chat, with a dot while there is a message you have not seen, and "Ask changes", which opens the chat with the question on screen bound to the message.
- The list's rail has a button to show the list and one button for each question: its number and its state's icon (the question's title and state are its accessible name). Pressing one selects that question. The list does not become the strip for this.

While a reference is open the board folds them for you when the window is too narrow for everything: the chat under 1600 px wide, and the list under 1280 px wide or when you open the chat again under 1600 px wide. Both come back when you close the reference, unless you folded or opened them yourself in the meantime; then they stay as you set them. The folded state is for this session only: it is not kept for the next one.

## What can go wrong

- "This file is larger than the 512 KiB the view reads." For a source file the line does not offer to open it in an application. Ask the agent to cite lines of a smaller file, or read it in your editor.
- "This file is not UTF-8 text." A file with other bytes or a NUL byte is not shown.
- "This file is no longer there, or is no longer a plain file of the project." The file was moved, replaced by a link, or deleted.
- "This link is no longer one of the session's links. Close to see the current ones." The agent replaced the links while you read.
- On a board reached over the network, source files are read as Markdown files are: the text travels on the network unencrypted, as the rest of the board does.
