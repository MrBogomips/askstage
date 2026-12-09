# Issue #117: a symbol font set by a token file in a small window

These notes say what the board does when a token file sets `font-sans` to a face whose letters are far wider than the board's, such as a symbol face (Webdings, Wingdings 3, Bodoni Ornaments). The docsite is written from them.

## What a user sees

- **Nothing is cut at the top of the main area.** In a window under 700 px wide or under 520 px high, from 360x420 up, the header keeps the main area's room (in most faces it wraps its rows as in the board's own face; in a face as tall as Zapfino it can keep one row more at 360 px), so the notices, the answers' rows and the answers' controls keep their places, on this machine and over the network.
- **In such a window the header's text is sized by its words.** The shell measures the header's own words ("Send 888 answers", "Help", "Close", the connection's words and the network notice) in the face and in the board's own face. A face in which they are wider is drawn smaller, until they are as wide as in the board's face; a face in which they are narrower keeps its size, and so does the board's own. From 700 px wide and 520 px high the header is drawn at the face's own size. There is no lower limit: a text face a little wider than the board's, such as Courier New or Verdana, draws the header's words, the network notice among them, at about three quarters of their size in a small window, and a symbol face at about half.
- **The countdown stays inside the window.** When the agent closes the session, "Keep it on screen" and "Close now" are whole and take a click in a window of any width from 360 px: where a button's words are wider than the notice's box, they wrap inside the button and the countdown's row is as tall as it needs.

## What can go wrong

- **The text is not legible.** A symbol face does not draw letters as letters, so a notice in it does not read as words whatever its size (threat model, R-8). Remove the face from the token file.
- **A face the sweep does not name.** The layout sweep holds this for Zapfino, Bodoni Ornaments, Webdings, Wingdings 3, Wingdings 2 and Arial Narrow, on a Mac. A face whose header words wrap differently from the words the shell measures, a face that lacks some of the header's characters, or a browser that does not know `font-size-adjust` with `ch-width`, may still show a taller header in a small window (threat model, R-14). The tests for the symbol faces are skipped on a machine that has none of them, such as CI's runner.
