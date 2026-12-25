# The session video

One whole session on the documentation site's first-session page, in English and Italian. The voice is the clock: `voice-<lang>.json` says where each phrase of the recording starts and ends and when the named moments fall, and `timeline.ts` gives everything else its time from it.

| File | Makes |
|---|---|
| `slides.ts` | the title slides, on the line of the brand screens |
| `cards.ts`, `brand/` | the author's part: the portrait in its ring at the opening, the finale, the closing card, the wordmark |
| `terminal.ts` | the terminal scenes, drawn from the script |
| `board.ts` | the real board, recorded in one take while the script works it |
| `page.ts` | the agent's page of the video, before and after the chat |
| `music.ts` | the music, computed here: nothing is sampled or licensed. `floor` is the default, `choral` the other version |
| `cut.ts` | the voice, the music under it, the captions, the wordmark over the picture and the final cut |

```sh
out=<a folder outside the repository>
bun drafts/showcase/video/slides.ts $out/slides en
bun drafts/showcase/video/terminal.ts $out/en en
bun drafts/showcase/video/board.ts $out/en en          # about a minute and a half: it runs in real time
bun drafts/showcase/video/cut.ts $out/en $out/slides <voice.wav> en
```

Put `VIDEO_SCALE=2` before every command, with another folder, for a 4K cut to upload: everything is drawn and recorded again at that size, and the sound is at -14 LUFS instead of -16.

Add `floor sound` to the last command to make only the sound again, over the same pictures.

The format, approved by the PO:

1. The opening shows the title and the author's portrait in a ring, signed MrBogomips.
2. The MrBogomips wordmark stays at the bottom left, except where the author or the product already fills the picture.
3. The last lines appear word by word with the voice, then the product's name fills the screen as it is said, and the music comes back on that beat.
4. Three seconds after the name comes the author's card, for five seconds, with the blog's address.
5. The beat is counted back from the name. The music drops out while the user and the agent talk, and returns in full on "You decide".

`ffmpeg` is needed. The voice recordings are the PO's and are not in the repository. They were cleaned before the cut with `highpass=f=70:poles=2,afftdn=nr=14:nf=-45:tn=1`, a gain of -6 dB (Italian) or -2 dB (English) and `alimiter=level=false:limit=0.5:attack=3:release=60`, at 48 kHz.
