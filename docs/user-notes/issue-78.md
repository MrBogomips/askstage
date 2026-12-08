# Issue #78: the question list's states

These notes say what the list of questions shows, in the rail at the side and in the strip on top. The docsite is written from them.

## What a user sees

- **The number has a column of its own.** In the rail the number stands left of the title, the numbers aligned, so it never runs into the title. In the strip a step is its number and its title.
- **A state is an icon and words.** Under the title, one line: a tick in a circle and "Sent · " with the answer's summary, an arrow in a circle and "Ready to send", a pause in a circle and "Postponed", a cross in a circle and "Declined", a dashed circle and "Not answered" once the session is closed. The colour only adds to them. The line is cut with an ellipsis when it is long: the summary is cut, the state's words are not.
- **An open question shows its title only.** "Open" is no longer written on every open row; a question with no state is waiting for your answer.
- **A change asked takes the state's place.** After "Ask for a change" the line reads, with a pencil, "Change asked · rewriting", until the agent rewrites the page or rewords the question. The question's own state shows again then.
- **A topic's count stays whole.** "0 / 2 sent" is never cut; a long topic name is, with an ellipsis.
- **The strip follows the page you are on.** Selecting a question, a redraw of the list and a change of the window's size bring the step of the selected question into the strip, which scrolls inside its own box when its steps take more than two rows (one row in a small window). Nothing else on the board moves: Send, Decline, Postpone and "Close session" stay where they are.
- **A narrow step keeps its title and its icon.** In a small window (under 480 px wide or under 520 px high) a step too narrow for its title and the state's words shows the title and the icon. A screen reader still reads the state in words.
- **What a screen reader says.** A question reads as its number, its title and its state ("2 Retry policy Ready to send"); an open question reads as its number and its title. Nothing the agent wrote is a tooltip.

## What can go wrong

- A summary that is long shows cut in the list; only what the list shows is cut, the answer your agent received is whole. Make the list wider (its splitter) to see more.
- In a small window with many questions the strip scrolls inside its own box; a step you have scrolled to by hand is brought back to the current one the next time the list is drawn.
