# Issue #77: the closing screen

These notes say what the closing screen shows. The docsite is written from them.

## What a user sees

- **The mark and the wordmark.** The closing screen signs with the AskStage mark and the "AskStage" wordmark beside it, in the brand's own look whatever theme and mode the board had.
- **"That's a wrap."** then the line on why the session ended:
  - you closed it: "You closed the session. 2 questions stay open: your agent knows they are not answered." ("Every question has its answer" when none is open);
  - the agent closed it: "Your agent has what it needs and is back at work.";
  - the agent that asked finished: "The agent that asked has finished: the session is over."
- **Three figures that count up,** each label in the singular for one: "1 answer sent" and "3 answers sent"; "1 page built for you" and "2 pages built for you"; "1 minute, start to finish" and "4 minutes, start to finish". A page the agent rewrote counts once. The minutes run from when the agent asked, and a session shorter than a minute shows 1 minute.
- **Four actions.** Star it on GitHub, Read the docs, Give feedback and Report a bug. By then the session is closed, so Give feedback and Report a bug open GitHub's new-Issue page with the empty format.
- **Motion.** The entrance takes 1.8 seconds, the figures count in 0.8 seconds. With animation off, or a system that asks for reduced motion, the screen shows whole with its final figures.

## What can go wrong

- **The figures read 1 minute at once.** The count starts at the agent's ask and rounds to whole minutes, never to less than one.
