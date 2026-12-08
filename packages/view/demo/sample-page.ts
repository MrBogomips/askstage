// A page as an agent might write one, for the demo's frame. It is not the page contract: it only
// shows a page that takes the shell's tokens to match it (FR-18) and hands answers back.

export const SAMPLE_PAGE = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Delivery guarantee and retry policy</title>
<style>
  body { margin: 0; padding: 20px; background: var(--ground, #fff); color: var(--body, #333);
    font: 15px/1.45 var(--font-sans, system-ui, sans-serif); }
  h2 { margin: 0 0 8px; color: var(--text, #000); font-size: 18px; }
  section { margin-bottom: 20px; }
  .opts { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
  button { min-height: 44px; padding: 12px; border: 1px solid var(--line, #ccc);
    border-radius: var(--radius-control, 6px); background: var(--surface, #f4f4f5);
    color: var(--text, #000); font: inherit; text-align: left; cursor: pointer; }
  button small { display: block; margin-top: 4px; color: var(--muted, #666); font-size: 13px; }
  button[aria-pressed="true"] { border-color: var(--ink-1, #000); box-shadow: 0 0 0 1px var(--ink-1, #000); }
  :focus-visible { outline: 2px solid var(--ink-1, #000); outline-offset: 2px; }
  .row { display: flex; align-items: center; gap: 14px; }
  input { flex: 1; min-height: 44px; accent-color: var(--ink-1, #000); }
  .bars { display: flex; align-items: flex-end; gap: 4px; height: 72px; margin-top: 12px; }
  .bars span { flex: 1; min-height: 3px; border-radius: 2px 2px 0 0; background: var(--ink-1, #000); }
  .cap { color: var(--muted, #666); font: 11.5px var(--font-mono, monospace); letter-spacing: .04em;
    text-transform: uppercase; }
</style>
<section>
  <h2>1 · Guarantee</h2>
  <div class="opts" id="g">
    <button aria-pressed="false" data-v="At most once">At most once<small>No retries. A failed delivery is lost.</small></button>
    <button aria-pressed="true" data-v="At least once">At least once<small>Retries until delivered. Duplicates possible.</small></button>
    <button aria-pressed="false" data-v="Exactly once">Exactly once<small>Retries plus an idempotency key per message.</small></button>
  </div>
</section>
<section>
  <h2>2 · Retries: what if</h2>
  <div class="row"><label for="n">Attempts</label><input id="n" type="range" min="1" max="8" value="5"><span id="nv"></span></div>
  <div class="bars" id="bars" role="img" aria-label="Delay before each attempt"></div>
  <p class="cap" id="cap"></p>
</section>
<script>
  let guarantee = "At least once";
  const n = document.getElementById("n");
  const send = () => {
    const attempts = guarantee === "At most once" ? 1 : Number(n.value);
    const delays = Array.from({ length: attempts - 1 }, (_, i) => 2 ** i);
    document.getElementById("nv").textContent = attempts === 1 ? "no retries" : attempts + " attempts";
    const bars = document.getElementById("bars");
    bars.textContent = "";
    for (const d of delays) {
      const bar = document.createElement("span");
      bar.style.height = Math.max(4, (d / Math.max(...delays)) * 100) + "%";
      bars.append(bar);
    }
    const total = delays.reduce((a, b) => a + b, 0);
    document.getElementById("cap").textContent = "Worst case before parking: " + total + " s";
    parent.postMessage({ type: "answer", answers: [
      { id: "1", summary: guarantee, value: { guarantee } },
      { id: "2", summary: attempts === 1 ? "No retries" : "Exponential from 1 s, " + attempts + " attempts",
        value: { backoff: attempts === 1 ? "none" : "exponential", firstDelaySeconds: 1, attempts } },
    ] }, "*");
  };
  for (const button of document.querySelectorAll("#g button")) {
    button.addEventListener("click", () => {
      guarantee = button.dataset.v;
      for (const other of document.querySelectorAll("#g button")) other.setAttribute("aria-pressed", String(other === button));
      send();
    });
  }
  n.addEventListener("input", send);
  let applied = [];
  addEventListener("message", (event) => {
    const tokens = event.data && event.data.type === "state" && event.data.theme && event.data.theme.tokens;
    if (!tokens) return;
    for (const name of applied) if (!Object.hasOwn(tokens, name)) document.documentElement.style.removeProperty("--" + name);
    for (const [name, value] of Object.entries(tokens)) document.documentElement.style.setProperty("--" + name, value);
    applied = Object.keys(tokens);
    document.documentElement.style.colorScheme = event.data.theme.mode;
  });
  parent.postMessage({ type: "ready" }, "*");
  send();
</script>
</html>`;

/** A token file a user might write: a change of shape, an own theme, and one value that is refused. */
export const SAMPLE_TOKEN_FILE = `{
  "tokens": { "radius-control": "2px", "radius-panel": "4px", "font-sans": "Georgia, serif" },
  "dark": { "muted": "#B4B4BD" },
  "light": { "ink-1": "red; background: url(//example.org)" },
  "themes": {
    "Amber": {
      "dark": { "ink-1": "#F5B942", "on-ink": "#0B0D14" },
      "light": { "ink-1": "#8A5A00", "on-ink": "#FFFFFF" }
    }
  }
}`;
