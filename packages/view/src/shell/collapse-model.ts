// The chat and the question list that collapse (EXPERIENCE.md, section 1, "Layout"; Issue #163, the
// PO's decision D1): each side is a column or a rail, by its own control at any time, and by itself
// while a reference is open and the window cannot hold it all. Pure: the DOM-bound part is in
// `sides.ts`. The state is for the session only: no preference holds it (the preferences' keys are
// a closed set, and the widths are among them).
//
// While a reference is open: the chat collapses by itself under `CHAT_AUTO_UNDER_PX` wide, and the
// list under `LIST_AUTO_UNDER_PX`, or when the chat is a column again under `CHAT_AUTO_UNDER_PX`.
// Both return when the reference closes, unless the user set them by hand meanwhile. A side the user
// set by hand, collapsed or not, is left as set until the reference closes.

/** With a reference open, the chat collapses by itself under this many px wide. */
export const CHAT_AUTO_UNDER_PX = 1600;
/** With a reference open, the list collapses by itself under this many px wide. */
export const LIST_AUTO_UNDER_PX = 1280;
/** Under this many px wide the chat is not a column and the reference is a dialog: no side collapses here. */
export const SIDES_FROM_PX = 700;

export type Side = "chat" | "list";

/** How a side stands: collapsed or not, and why. `auto` is set by the shell, `hand` by the user. */
export type SideState = {
  readonly collapsed: boolean;
  readonly by: "auto" | "hand" | "none";
};

export type Sides = {
  readonly chat: SideState;
  readonly list: SideState;
  readonly reference: boolean;
};

export const OPEN: SideState = { collapsed: false, by: "none" };

export const START: Sides = { chat: OPEN, list: OPEN, reference: false };

const setBy = (state: Sides, side: Side, collapsed: boolean, by: SideState["by"]): Sides => ({
  ...state,
  [side]: { collapsed, by },
});

/**
 * What the shell would collapse by itself for a window `width` px wide with a reference open. The
 * list's rule reads the chat as it stands, so a chat opened again under the chat's limit sends the
 * list to its rail.
 */
const wanted = (
  state: Sides,
  width: number,
): { readonly chat: boolean; readonly list: boolean } => {
  const wide = width >= SIDES_FROM_PX;
  const chat = wide && width < CHAT_AUTO_UNDER_PX;
  const chatCollapsed = state.chat.by === "hand" ? state.chat.collapsed : chat;
  const list =
    wide && (width < LIST_AUTO_UNDER_PX || (width < CHAT_AUTO_UNDER_PX && !chatCollapsed));
  return { chat, list };
};

/**
 * The sides as the window and the reference say they should stand: a side that is the shell's own
 * (not set by hand) follows the rules, and goes back to a column when they no longer ask for it.
 * Run again whenever the width, the reference or a side changes.
 */
export const settle = (state: Sides, width: number): Sides => {
  let next = state;
  for (const side of ["chat", "list"] as const) {
    const now = next[side];
    if (now.by === "hand") continue;
    const ask = next.reference && wanted(next, width)[side];
    if (ask && !now.collapsed) next = setBy(next, side, true, "auto");
    else if (!ask && now.by === "auto") next = setBy(next, side, false, "none");
  }
  return next;
};

// A side the user opened by hand is a column like any other: it is not remembered as a choice about
// the next reference, which may ask for the room again. One the user collapsed by hand stays so.
const forgetOpened = (side: SideState): SideState =>
  side.by === "hand" && !side.collapsed ? OPEN : side;

/**
 * A reference opened or closed. Opening lets the rules collapse the sides. Closing hands back every
 * side the shell collapsed; one the user set by hand during the reference stays as set.
 */
export const referenceChanged = (state: Sides, open: boolean, width: number): Sides =>
  settle(
    {
      reference: open,
      chat: open ? forgetOpened(state.chat) : state.chat,
      list: open ? forgetOpened(state.list) : state.list,
    },
    width,
  );

/** The user pressed a side's control: it is set by hand, and the rules read it from now on. */
export const toggled = (state: Sides, side: Side, width: number): Sides =>
  settle(setBy(state, side, !state[side].collapsed, "hand"), width);

/** The window's width changed. */
export const resized = (state: Sides, width: number): Sides => settle(state, width);
