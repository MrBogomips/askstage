# Issue #75: the progress and the legend of its marks

These notes say what the header shows of your progress and how to read its marks. The docsite is written from them.

## What a user sees

- **The count, in full weight.** "3 of 8 sent", the first thing after the title. A tick stands before it once every question is sent or declined. The count shows at every window size.
- **A meter, one segment for each question,** in the list's order:
  - a full block: sent;
  - a hollow block: ready to send;
  - two bars: postponed;
  - a dash: declined;
  - the bare track: open (not answered, once the session is closed).

  Point at a segment to read its question and state ("Question 4 · Ready to send"). With more than 16 questions a segment is too thin for a shape, and the meter is one bar: sent filled, ready striped.
- **The other states, as figures with icons:** "2 ready · 1 open · 1 postponed · 1 declined". A state with no question is left out; once the session is closed "open" reads "not answered".
- **Where it stands.** In a window 1440 px wide or more the progress is in the header's first row, after the title. Under 1440 px it has a row of its own under the buttons, whole and in words. A window under 520 px high and 900 px wide or more keeps one row instead: the title, the meter and the figures' words give their room. Under 700 px wide the figures keep their icons and lose their words; under 480 px wide the meter and the "open" figure are not shown. The progress no longer disappears under 900 px.
- **What a screen reader says.** The progress reads as one sentence: "3 of 8 sent, 2 ready, 1 open, 1 postponed, 1 declined".
- **"What the marks mean".** In the Help menu, a legend in a dialog: for each state its segment in the meter, its icon in the list, its name and one line on what it means.

  | State | What the legend says |
  |---|---|
  | Sent | Your agent has it. A sent answer is final. |
  | Ready to send | Answered here, not sent yet. |
  | Open | Waiting for your answer. |
  | Not answered | The session closed before it was answered. (Shown in place of Open once the session is closed.) |
  | Postponed | Set aside. You can still answer it in this session. |
  | Declined | You chose not to answer it. |
  | Change asked | The agent is rewriting the page. The question keeps its state. (The list only: it has no segment.) |

  Under the table: "The meter has one segment for each question, in the list's order. Point at a segment to see its question." The dialog opens at its top. Close or Escape shuts it and the focus goes back to Help.

## What can go wrong

- **A segment is a bar, not a shape.** The board holds more than 16 questions. Read the list for the state of each question; the figures beside the bar count them.
- **The meter is not shown.** The window is under 480 px wide. The count and the figures still show.
- **A change asked has no segment.** In the list it stands in place of the question's state, and the meter keeps showing the state itself; the legend lists it for the list only.
