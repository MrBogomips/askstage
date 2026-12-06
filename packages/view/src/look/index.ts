// The look of Askstage: tokens, themes, the token files, and the brand screens.
// The style sheets are under css/ (entry: css/look.css); the fonts under fonts/.

export { applyLook, type Choice } from "./apply.ts";
export { contrast, type Finding, findings, isHexColour, PAIRS } from "./contrast.ts";
export { type Clock, clockOf, type Doc, type Elem, type Root } from "./dom.ts";
export {
  type ActivationOptions,
  type ClosingOptions,
  type Env,
  mark,
  motionOn,
  type Screen,
  showActivation,
  showClosing,
  wordmark,
} from "./screens.ts";
export { type Diagnostic, lookFrom, type TokenFiles } from "./token-file.ts";
export {
  COLOUR_TOKENS,
  type Colours,
  coloursOf,
  DEFAULT_LOOK,
  DEFAULT_THEME,
  type Look,
  MODES,
  type Mode,
  PRESETS,
  SCALAR_TOKENS,
  type Theme,
  type Tokens,
  themeOf,
  tokensOf,
} from "./tokens.ts";
