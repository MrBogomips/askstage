// The input format: what the agent sends to `ask` and `update`. An item is opaque beyond its ID
// until the page contract defines it.

import type { SchemaSet } from "../../versions.ts";
import ask from "./ask.json" with { type: "json" };
import id from "./id.json" with { type: "json" };
import item from "./item.json" with { type: "json" };
import update from "./update.json" with { type: "json" };

export const INPUT_FORMAT_VERSION = "1.0";

export const inputFormat: SchemaSet = {
  name: "input",
  title: "input format",
  owner: "contract",
  version: INPUT_FORMAT_VERSION,
  schemas: [id, item, ask, update],
};

/** A JSON value, as an item's members and an answer's value hold. */
export type Json =
  | null
  | boolean
  | number
  | string
  | readonly Json[]
  | { readonly [key: string]: Json };

/** An item: its ID, and members Askstage does not read. */
export type Item = { readonly id: string; readonly [member: string]: Json };

export type AskInput = {
  readonly askId: string;
  readonly title?: string;
  readonly agentName?: string;
  readonly expectedUser?: string;
  readonly items: readonly [Item, ...Item[]];
};

export type AddAction = { readonly action: "add"; readonly item: Item; readonly after?: string };
export type ChangeAction = { readonly action: "change"; readonly item: Item };
export type DeleteAction = { readonly action: "delete"; readonly itemId: string };
export type ReplyAction = {
  readonly action: "reply";
  readonly itemId: string;
  readonly followUp: string;
  readonly text: string;
};
export type CloseAction = { readonly action: "close" };

export type UpdateAction = AddAction | ChangeAction | DeleteAction | ReplyAction | CloseAction;

export type UpdateInput = {
  readonly askId: string;
  readonly actions: readonly [UpdateAction, ...UpdateAction[]];
};
