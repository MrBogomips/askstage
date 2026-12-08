# Issue #91: a click on the meter, and Next question after Send

These notes say what a click on the header's meter does and what the new View switch changes. The docsite is written from them.

## What a user sees

- **A click on a segment of the meter selects its question,** as a click in the list does: the page or the plain question shows in the main area and the list marks it. The meter's order is the list's, so the fourth segment is the fourth question of the list. Pointing at a segment still names its question and state ("Question 4 · Ready to send"), and the pointer shows it can be clicked.
- **A segment is a shortcut for the pointer, not a stop of the Tab key.** The keyboard goes through the question list. A segment is 10 px high, but the area that takes the click is the meter's row, at least 24 px high and as wide as the segment, so a click a little above or below it still lands.
- **Past 16 questions the meter is one bar and a click on it selects nothing:** a segment is too thin to aim at. Use the list.
- **View has a new switch, "Next question after Send",** under Animation, a box with a tick when it is on. It is off until you turn it on. A choice applies at once and is kept, as the others are.
- **With it on, a Send moves you on.** After a Send, when the question on screen is no longer open to answer (it was sent, or declined), the board selects the next question in the list's order that is open or postponed, and goes back to the first after the last. A question that is ready to send (answered here, not sent) is passed over. When no question is left to answer the board stays where it is. It applies to a Send from the answers bar ("Send these answers") and to one from the header ("Send n answers") that sends an answer of a question of the page on screen; a header Send of other questions only, while you review one already sent, leaves the selection where it is. "Send and close" closes the session, so there is nothing to select.
- **The list shows the question selected.** After a move, or a click on the meter, a question outside the visible part of the side list is brought into view inside the list; nothing else on the board scrolls, and it happens at once, with animation on or off.
- **A page of several questions** counts as the question on screen: the board moves on once none of the page's questions is still open to an answer. While one of them is open or postponed, you stay on the page.
- **With it off,** a Send leaves the selection where it was, as before.

## Settings

| Setting | Default | Where |
|---|---|---|
| Next question after Send | off | View, Next question after Send; kept per user in `preferences.json` as `advance` (`on` or `off`), with the other preferences (`issue-2.md`) |

An `advance` that is neither `on` nor `off` in `preferences.json` is ignored and named once in the diagnostics, as any other bad key is; the rest of the file applies. The board protocol is at minor 1.3 for this key; the shell and the session process ship together, so nothing needs changing by hand.

## What can go wrong

- **The switch is on and the board stays put after a Send.** Another question of the page on screen is still open, or no other question is open or postponed: ready ones are passed over until you send them.
- **A click on the meter does nothing.** The session has more than 16 questions (the meter is one bar), or the meter is not shown: narrower than 480 px, or 900 to 1440 px wide and under 520 px high. Use the list.
- **The selection moved and you wanted to stay.** Turn the switch off in View. A click on another question, in the list or on the meter, right after a Send is yours, also when you click before the Send is confirmed: the board does not move it again.
- **The choice does not stay.** While the connection is lost a change is not kept and the control goes back.
