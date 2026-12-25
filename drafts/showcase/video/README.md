# The session video

One whole session on the documentation site's first-session page, in English and Italian. The voice is the clock: `voice-<lang>.json` says where each phrase of the recording starts and ends and when the named moments fall, and `timeline.ts` gives everything else its time from it.

| File | Makes |
|---|---|
| `slides.ts` | the title slides, on the line of the brand screens |
| `terminal.ts` | the terminal scenes, drawn from the script |
| `board.ts` | the real board, recorded in one take while the script works it |
| `page.ts` | the agent's page of the video, before and after the chat |
| `cut.ts` | the voice, the music and the sounds (made here), the captions and the final cut |

```sh
out=<a folder outside the repository>
bun drafts/showcase/video/slides.ts $out/slides en
bun drafts/showcase/video/terminal.ts $out/en en
bun drafts/showcase/video/board.ts $out/en en          # about a minute and a half: it runs in real time
bun drafts/showcase/video/cut.ts $out/en $out/slides <voice.wav> en
```

`ffmpeg` is needed. The voice recordings are the PO's and are not in the repository. They were cleaned before the cut with `highpass=f=70:poles=2,afftdn=nr=14:nf=-45:tn=1`, a gain of -6 dB (Italian) or -2 dB (English) and `alimiter=level=false:limit=0.5:attack=3:release=60`, at 48 kHz.
