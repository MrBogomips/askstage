/*
AskStage's mod (hooks/askstage-mod.js), built by `bun run build:mod`: do not edit.

ajv 8.20.0 (MIT)

The MIT License (MIT)

Copyright (c) 2015-2021 Evgeny Poberezkin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

askstage 1.10.0 (MIT)

MIT License

Copyright (c) 2026 Giovanni Costagliola

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
const __commonJS = (cb, mod) => () => (mod || cb((mod = { exports: {} }).exports, mod), mod.exports);

// node_modules/.bun/ajv@8.20.0/node_modules/ajv/dist/runtime/ucs2length.js
var require_ucs2length = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  function ucs2length(str) {
    const len = str.length;
    let length = 0;
    let pos = 0;
    let value;
    while (pos < len) {
      length++;
      value = str.charCodeAt(pos++);
      if (value >= 55296 && value <= 56319 && pos < len) {
        value = str.charCodeAt(pos);
        if ((value & 64512) === 56320)
          pos++;
      }
    }
    return length;
  }
  exports.default = ucs2length;
});
// packages/contract/src/schemas/output/index.ts
var OUTPUT_FORMAT_VERSION = "1.2";
// packages/contract/src/push/constants.ts
var POLL_INTERVAL_MS = 1000;
var RECORD_HOLD_MS = 30 * 60 * 1000;
var CLAUDE_CODE_CLIENT_NAME = "claude-code";
var LOCAL_API_MAX_BYTES = 1024 * 1024;
var TEAMMATE_NAME_MAX_CHARS = 256;
var SESSION_TOKEN_HEADER = "X-AskStage-Session";
var NOTICE_TEXT_MAX_CHARS = 120;
var LOCAL_API_HOST = "askstage";
var LOCAL_API_ROUTES = {
  records: { method: "POST", path: "/v1/records" },
  stop: { method: "POST", path: "/v1/stop" },
  rule: { method: "GET", path: "/v1/rule" },
  notice: { method: "GET", path: "/v1/notice" },
  modHello: { method: "POST", path: "/v1/mod/hello" },
  modTurn: { method: "POST", path: "/v1/mod/turn" },
  poll: { method: "GET", path: "/v1/mod/poll" },
  delivered: { method: "POST", path: "/v1/mod/delivered" }
};
var LOCAL_API_QUERY = { askId: "askId", seq: "seq" };
const query = (parameters) => parameters.map(([name, value]) => `${name}=${encodeURIComponent(String(value))}`).join("&");
const pollPath = (continuation) => {
  const { path } = LOCAL_API_ROUTES.poll;
  if (continuation === undefined)
    return path;
  const { askId, seq } = continuation;
  return `${path}?${query([
    [LOCAL_API_QUERY.askId, askId],
    [LOCAL_API_QUERY.seq, seq]
  ])}`;
};
// packages/contract/src/push/local-api/index.ts
var LOCAL_API_VERSION = "1.0";
const schemaId = (name) => `urn:askstage:local-api:${name}`;
var LOCAL_API_MESSAGES = {
  recordsRequest: schemaId("records-request"),
  recordsResponse: schemaId("ack"),
  stopRequest: schemaId("stop-request"),
  stopResponse: schemaId("stop-response"),
  ruleResponse: schemaId("rule-response"),
  noticeResponse: schemaId("notice-response"),
  modHelloRequest: schemaId("mod-hello-request"),
  modHelloResponse: schemaId("ack"),
  modTurnRequest: schemaId("mod-turn-request"),
  modTurnResponse: schemaId("ack"),
  pollResponse: schemaId("poll-response"),
  deliveredRequest: schemaId("delivered-request"),
  deliveredResponse: schemaId("ack")
};
// packages/contract/src/push/messages.ts
var PUSH_MESSAGE_PREFACE = "AskStage: the user acted on your ask. Skip any event whose seq you have seen.";
const pushMessageText = (message) => `${PUSH_MESSAGE_PREFACE}
${JSON.stringify(message)}`;
// packages/contract/src/push/notice-text.ts
var ELLIPSIS = "…";
var BIDI = new Set([
  1564,
  8206,
  8207,
  8234,
  8235,
  8236,
  8237,
  8238,
  8294,
  8295,
  8296,
  8297
]);
const isEscapedCodePoint = (code) => code < 32 || code >= 127 && code <= 159 || BIDI.has(code);
const shown = (point) => {
  const code = point.codePointAt(0) ?? 0;
  return isEscapedCodePoint(code) ? `\\u${code.toString(16).toUpperCase().padStart(4, "0")}` : point;
};
const sizeOf = (unit) => unit.length > 2 ? unit.length : 1;
const agentTextPiece = (text, max = NOTICE_TEXT_MAX_CHARS) => {
  const units = Array.from(text, shown);
  const total = units.reduce((sum, unit) => sum + sizeOf(unit), 0);
  if (total <= max)
    return units.join("");
  let kept = "";
  let length = 0;
  for (const unit of units) {
    if (length + sizeOf(unit) > max - 1)
      break;
    kept += unit;
    length += sizeOf(unit);
  }
  return `${kept}${ELLIPSIS}`;
};
// packages/contract/src/push/session-folder.ts
const absolute = (directory) => directory?.startsWith("/") ? directory.replace(/\/+$/, "") : undefined;
const integerAtLeast = (value, what, least) => {
  if (!Number.isSafeInteger(value) || value < least) {
    throw new RangeError(`${what} must be an integer of at least ${least}, not ${value}`);
  }
  return value;
};
const sessionFolder = ({ env, uid }) => {
  const user = integerAtLeast(uid, "a uid", 0);
  const runtime = absolute(env.XDG_RUNTIME_DIR);
  if (runtime !== undefined)
    return `${runtime}/askstage`;
  return `${absolute(env.TMPDIR) ?? "/tmp"}/askstage-${user}`;
};
const sessionFilePath = (folder, key) => `${folder}/${integerAtLeast(key, "a session key", 1)}.json`;
const socketPathFor = (folder, key) => `${folder}/${integerAtLeast(key, "a session key", 1)}.sock`;
// packages/mod/src/pending.ts
var SEPARATOR = " · ";
var HEAD = "AskStage";
var MARK = "\uD83D\uDE4B";
var BAND_SURFACES = new Set(["terminal", "desktop"]);
const points = (text) => Array.from(text).length;
var ROW_PREFIX = `${MARK} ${HEAD} › `;
var ROW_PREFIX_COLUMNS = points(ROW_PREFIX) + 1;
const headerOf = (count) => `${MARK} ${HEAD}${SEPARATOR}${count} pending`;
const statusOf = (pending) => {
  const [first] = pending;
  if (first === undefined)
    return;
  const line = `${ROW_PREFIX}${agentTextPiece(first.title)}`;
  const more = pending.length - 1;
  return more === 0 ? line : `${line}${SEPARATOR}+${more} more`;
};
const toastLine = (ask) => {
  const room = NOTICE_TEXT_MAX_CHARS - points(`${HEAD}${SEPARATOR}`);
  return `${HEAD}${SEPARATOR}${agentTextPiece(ask.title, room)}${SEPARATOR}${ask.link}`;
};
const setStatus = (memory, $, text) => {
  if (text === memory.status)
    return;
  memory.status = text;
  $.ui.status(text);
};
const keepPending = (memory, $, pending) => {
  if (JSON.stringify(pending) === JSON.stringify(memory.pending))
    return;
  memory.pending = pending;
  $.ui.invalidate("ui.render");
};
const showPending = async (memory, $, pending) => {
  keepPending(memory, $, pending);
  const surfaces = await $.session.surfaces();
  const bandless = surfaces.some((surface) => !BAND_SURFACES.has(surface));
  setStatus(memory, $, bandless ? statusOf(pending) : undefined);
  for (const ask of pending) {
    if (ask.agent_id === undefined || memory.toasted.has(ask.askId))
      continue;
    memory.toasted.add(ask.askId);
    $.ui.toast(toastLine(ask));
  }
};
const clearPending = (memory, $) => {
  keepPending(memory, $, []);
  setStatus(memory, $, undefined);
};

// packages/mod/src/band.ts
var ACCENT = "cyan";
const titleIn = (title, columns) => agentTextPiece(title, Math.max(columns - ROW_PREFIX_COLUMNS, 1));
const rowOf = ({ Box, Text, Link }, ask, columns) => Box({
  flexDirection: "row",
  children: [
    Text({ color: ACCENT, children: ROW_PREFIX }),
    Link({ href: ask.link, label: titleIn(ask.title, columns) })
  ]
});
const drawBand = async (memory, $, e, next) => {
  const { pending } = memory;
  if (pending.length === 0 || e.props.hasSurvey)
    return next(e);
  const elements = $.ui.resolve(e);
  return elements.Box({
    flexDirection: "column",
    children: [
      elements.Text({ color: ACCENT, wrap: "truncate-end", children: headerOf(pending.length) }),
      ...pending.map((ask) => rowOf(elements, ask, e.props.bodyColumns)),
      await next(e)
    ]
  });
};

// packages/mod/src/memory.ts
const createMemory = () => ({
  location: undefined,
  starting: false,
  polling: false,
  polls: 0,
  session: undefined,
  checkedAtPoll: undefined,
  transport: "fetch",
  refusedFetches: undefined,
  probeAfter: 0,
  helloSaid: false,
  pushed: new Set,
  unreported: new Map,
  continuation: undefined,
  main: { running: false, steps: 0, appended: [], dropped: [] },
  subagents: new Map,
  subagentTurns: 0,
  pending: [],
  status: undefined,
  toasted: new Set,
  logged: new Set,
  turns: new Map,
  unsentTurns: new Map,
  turnReports: Promise.resolve(),
  teammates: new Map
});
const adopt = (memory, session) => {
  const known = memory.session;
  memory.session = session;
  if (known !== undefined && known.pid === session.pid && known.epoch === session.epoch)
    return;
  memory.helloSaid = false;
  memory.pushed = new Set;
  memory.unreported = new Map;
  memory.continuation = undefined;
  memory.toasted = new Set;
  memory.logged = new Set;
  memory.main = { ...memory.main, appended: [], dropped: [] };
  for (const [agentId, turn] of memory.subagents) {
    memory.subagents.set(agentId, { ...turn, appended: [] });
  }
};

// packages/mod/src/diagnostics.ts
const debug = ($, line) => {
  $.ui.log(`AskStage: ${line}`, { to: "debug" });
};
const debugOnce = (memory, $, line) => {
  if (memory.logged.has(line))
    return;
  memory.logged.add(line);
  debug($, line);
};

// packages/mod/src/validators.ts
var sessionFile = validate20;
var pattern4 = new RegExp("^1\\.(0|[1-9][0-9]*)$", "u");
var pattern5 = new RegExp("^[a-z0-9]{4,16}$", "u");
var pattern6 = new RegExp("^/", "u");
var pattern7 = new RegExp("^[A-Za-z0-9_-]{22,}$", "u");
var pattern9 = new RegExp("^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{1,9})?Z$", "u");
var func1 = require_ucs2length().default;
function validate20(data, { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {}) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate20.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = undefined;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = undefined;
  }
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.format === undefined) {
      const err0 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "format" }, message: "must have required property '" + "format" + "'" };
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
    if (data.key === undefined) {
      const err1 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "key" }, message: "must have required property '" + "key" + "'" };
      if (vErrors === null) {
        vErrors = [err1];
      } else {
        vErrors.push(err1);
      }
      errors++;
    }
    if (data.pid === undefined) {
      const err2 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "pid" }, message: "must have required property '" + "pid" + "'" };
      if (vErrors === null) {
        vErrors = [err2];
      } else {
        vErrors.push(err2);
      }
      errors++;
    }
    if (data.epoch === undefined) {
      const err3 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "epoch" }, message: "must have required property '" + "epoch" + "'" };
      if (vErrors === null) {
        vErrors = [err3];
      } else {
        vErrors.push(err3);
      }
      errors++;
    }
    if (data.apiAddress === undefined) {
      const err4 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "apiAddress" }, message: "must have required property '" + "apiAddress" + "'" };
      if (vErrors === null) {
        vErrors = [err4];
      } else {
        vErrors.push(err4);
      }
      errors++;
    }
    if (data.sessionToken === undefined) {
      const err5 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "sessionToken" }, message: "must have required property '" + "sessionToken" + "'" };
      if (vErrors === null) {
        vErrors = [err5];
      } else {
        vErrors.push(err5);
      }
      errors++;
    }
    if (data.startedAt === undefined) {
      const err6 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "startedAt" }, message: "must have required property '" + "startedAt" + "'" };
      if (vErrors === null) {
        vErrors = [err6];
      } else {
        vErrors.push(err6);
      }
      errors++;
    }
    for (const key0 in data) {
      if (!(key0 === "format" || key0 === "key" || key0 === "pid" || key0 === "epoch" || key0 === "apiAddress" || key0 === "sessionToken" || key0 === "projectDir" || key0 === "startedAt")) {
        const err7 = { instancePath, schemaPath: "#/additionalProperties", keyword: "additionalProperties", params: { additionalProperty: key0 }, message: "must NOT have additional properties" };
        if (vErrors === null) {
          vErrors = [err7];
        } else {
          vErrors.push(err7);
        }
        errors++;
      }
    }
    if (data.format !== undefined) {
      let data0 = data.format;
      if (typeof data0 === "string") {
        if (!pattern4.test(data0)) {
          const err8 = { instancePath: instancePath + "/format", schemaPath: "#/properties/format/pattern", keyword: "pattern", params: { pattern: "^1\\.(0|[1-9][0-9]*)$" }, message: 'must match pattern "' + "^1\\.(0|[1-9][0-9]*)$" + '"' };
          if (vErrors === null) {
            vErrors = [err8];
          } else {
            vErrors.push(err8);
          }
          errors++;
        }
      } else {
        const err9 = { instancePath: instancePath + "/format", schemaPath: "#/properties/format/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err9];
        } else {
          vErrors.push(err9);
        }
        errors++;
      }
    }
    if (data.key !== undefined) {
      let data1 = data.key;
      if (!(typeof data1 == "number" && (!(data1 % 1) && !isNaN(data1)) && isFinite(data1))) {
        const err10 = { instancePath: instancePath + "/key", schemaPath: "#/properties/key/type", keyword: "type", params: { type: "integer" }, message: "must be integer" };
        if (vErrors === null) {
          vErrors = [err10];
        } else {
          vErrors.push(err10);
        }
        errors++;
      }
      if (typeof data1 == "number" && isFinite(data1)) {
        if (data1 < 1 || isNaN(data1)) {
          const err11 = { instancePath: instancePath + "/key", schemaPath: "#/properties/key/minimum", keyword: "minimum", params: { comparison: ">=", limit: 1 }, message: "must be >= 1" };
          if (vErrors === null) {
            vErrors = [err11];
          } else {
            vErrors.push(err11);
          }
          errors++;
        }
      }
    }
    if (data.pid !== undefined) {
      let data2 = data.pid;
      if (!(typeof data2 == "number" && (!(data2 % 1) && !isNaN(data2)) && isFinite(data2))) {
        const err12 = { instancePath: instancePath + "/pid", schemaPath: "#/properties/pid/type", keyword: "type", params: { type: "integer" }, message: "must be integer" };
        if (vErrors === null) {
          vErrors = [err12];
        } else {
          vErrors.push(err12);
        }
        errors++;
      }
      if (typeof data2 == "number" && isFinite(data2)) {
        if (data2 < 1 || isNaN(data2)) {
          const err13 = { instancePath: instancePath + "/pid", schemaPath: "#/properties/pid/minimum", keyword: "minimum", params: { comparison: ">=", limit: 1 }, message: "must be >= 1" };
          if (vErrors === null) {
            vErrors = [err13];
          } else {
            vErrors.push(err13);
          }
          errors++;
        }
      }
    }
    if (data.epoch !== undefined) {
      let data3 = data.epoch;
      if (typeof data3 === "string") {
        if (!pattern5.test(data3)) {
          const err14 = { instancePath: instancePath + "/epoch", schemaPath: "urn:askstage:output:epoch/pattern", keyword: "pattern", params: { pattern: "^[a-z0-9]{4,16}$" }, message: 'must match pattern "' + "^[a-z0-9]{4,16}$" + '"' };
          if (vErrors === null) {
            vErrors = [err14];
          } else {
            vErrors.push(err14);
          }
          errors++;
        }
      } else {
        const err15 = { instancePath: instancePath + "/epoch", schemaPath: "urn:askstage:output:epoch/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err15];
        } else {
          vErrors.push(err15);
        }
        errors++;
      }
    }
    if (data.apiAddress !== undefined) {
      let data4 = data.apiAddress;
      if (typeof data4 === "string") {
        if (func1(data4) > 107) {
          const err16 = { instancePath: instancePath + "/apiAddress", schemaPath: "#/properties/apiAddress/maxLength", keyword: "maxLength", params: { limit: 107 }, message: "must NOT have more than 107 characters" };
          if (vErrors === null) {
            vErrors = [err16];
          } else {
            vErrors.push(err16);
          }
          errors++;
        }
        if (!pattern6.test(data4)) {
          const err17 = { instancePath: instancePath + "/apiAddress", schemaPath: "#/properties/apiAddress/pattern", keyword: "pattern", params: { pattern: "^/" }, message: 'must match pattern "' + "^/" + '"' };
          if (vErrors === null) {
            vErrors = [err17];
          } else {
            vErrors.push(err17);
          }
          errors++;
        }
      } else {
        const err18 = { instancePath: instancePath + "/apiAddress", schemaPath: "#/properties/apiAddress/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err18];
        } else {
          vErrors.push(err18);
        }
        errors++;
      }
    }
    if (data.sessionToken !== undefined) {
      let data5 = data.sessionToken;
      if (typeof data5 === "string") {
        if (func1(data5) > 256) {
          const err19 = { instancePath: instancePath + "/sessionToken", schemaPath: "#/properties/sessionToken/maxLength", keyword: "maxLength", params: { limit: 256 }, message: "must NOT have more than 256 characters" };
          if (vErrors === null) {
            vErrors = [err19];
          } else {
            vErrors.push(err19);
          }
          errors++;
        }
        if (!pattern7.test(data5)) {
          const err20 = { instancePath: instancePath + "/sessionToken", schemaPath: "#/properties/sessionToken/pattern", keyword: "pattern", params: { pattern: "^[A-Za-z0-9_-]{22,}$" }, message: 'must match pattern "' + "^[A-Za-z0-9_-]{22,}$" + '"' };
          if (vErrors === null) {
            vErrors = [err20];
          } else {
            vErrors.push(err20);
          }
          errors++;
        }
      } else {
        const err21 = { instancePath: instancePath + "/sessionToken", schemaPath: "#/properties/sessionToken/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err21];
        } else {
          vErrors.push(err21);
        }
        errors++;
      }
    }
    if (data.projectDir !== undefined) {
      let data6 = data.projectDir;
      if (typeof data6 === "string") {
        if (func1(data6) > 4096) {
          const err22 = { instancePath: instancePath + "/projectDir", schemaPath: "#/properties/projectDir/maxLength", keyword: "maxLength", params: { limit: 4096 }, message: "must NOT have more than 4096 characters" };
          if (vErrors === null) {
            vErrors = [err22];
          } else {
            vErrors.push(err22);
          }
          errors++;
        }
        if (!pattern6.test(data6)) {
          const err23 = { instancePath: instancePath + "/projectDir", schemaPath: "#/properties/projectDir/pattern", keyword: "pattern", params: { pattern: "^/" }, message: 'must match pattern "' + "^/" + '"' };
          if (vErrors === null) {
            vErrors = [err23];
          } else {
            vErrors.push(err23);
          }
          errors++;
        }
      } else {
        const err24 = { instancePath: instancePath + "/projectDir", schemaPath: "#/properties/projectDir/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err24];
        } else {
          vErrors.push(err24);
        }
        errors++;
      }
    }
    if (data.startedAt !== undefined) {
      let data7 = data.startedAt;
      if (typeof data7 === "string") {
        if (!pattern9.test(data7)) {
          const err25 = { instancePath: instancePath + "/startedAt", schemaPath: "urn:askstage:output:time/pattern", keyword: "pattern", params: { pattern: "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{1,9})?Z$" }, message: 'must match pattern "' + "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{1,9})?Z$" + '"' };
          if (vErrors === null) {
            vErrors = [err25];
          } else {
            vErrors.push(err25);
          }
          errors++;
        }
      } else {
        const err26 = { instancePath: instancePath + "/startedAt", schemaPath: "urn:askstage:output:time/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err26];
        } else {
          vErrors.push(err26);
        }
        errors++;
      }
    }
  } else {
    const err27 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err27];
    } else {
      vErrors.push(err27);
    }
    errors++;
  }
  validate20.errors = vErrors;
  return errors === 0;
}
validate20.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
var poll = validate21;
var schema40 = { $schema: "https://json-schema.org/draft/2020-12/schema", $id: "urn:askstage:output:ask-state", title: "Ask state", description: "waiting until the first answer, decline or postpone; answered while every question that is not postponed is answered or declined and at least one is; partly-answered otherwise; closed by the user, by the agent or when its owner finished; discarded at session exit, when its board is gone past the grace period, or when its cursor is of another epoch.", enum: ["waiting", "partly-answered", "answered", "closed", "discarded"] };
var pattern12 = new RegExp("^[A-Za-z0-9_-]{1,64}$", "u");
var pattern13 = new RegExp("^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$", "u");
var schema50 = { $schema: "https://json-schema.org/draft/2020-12/schema", $id: "urn:askstage:output:answer-event", title: "Answer event", description: "An answer the user sent. `source` is `page` when a page's script produced the value and the user saw its summary, `plain` when the user entered it in the shell's own form; `page` names the revision that produced it. Treat a value from a page as the output of a program: check it against what the page can produce, and act on `value`, not on `summary`.", type: "object", properties: { cursor: { $ref: "urn:askstage:output:cursor" }, type: { const: "answer" }, questionId: { $ref: "urn:askstage:input:id" }, value: {}, summary: { type: "string", minLength: 1, maxLength: 200 }, source: { enum: ["page", "plain"] }, page: { type: "object", properties: { file: { type: "string", minLength: 1, maxLength: 255 }, rev: { type: "integer", minimum: 1 } }, required: ["file", "rev"], additionalProperties: false }, who: { type: "string", minLength: 1, maxLength: 256 }, when: { $ref: "urn:askstage:output:time" } }, required: ["cursor", "type", "questionId", "value", "summary", "source", "who", "when"], additionalProperties: false };
var func6 = Object.prototype.hasOwnProperty;
function validate26(data, { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {}) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate26.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = undefined;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = undefined;
  }
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.cursor === undefined) {
      const err0 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "cursor" }, message: "must have required property '" + "cursor" + "'" };
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
    if (data.type === undefined) {
      const err1 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "type" }, message: "must have required property '" + "type" + "'" };
      if (vErrors === null) {
        vErrors = [err1];
      } else {
        vErrors.push(err1);
      }
      errors++;
    }
    if (data.questionId === undefined) {
      const err2 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "questionId" }, message: "must have required property '" + "questionId" + "'" };
      if (vErrors === null) {
        vErrors = [err2];
      } else {
        vErrors.push(err2);
      }
      errors++;
    }
    if (data.value === undefined) {
      const err3 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "value" }, message: "must have required property '" + "value" + "'" };
      if (vErrors === null) {
        vErrors = [err3];
      } else {
        vErrors.push(err3);
      }
      errors++;
    }
    if (data.summary === undefined) {
      const err4 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "summary" }, message: "must have required property '" + "summary" + "'" };
      if (vErrors === null) {
        vErrors = [err4];
      } else {
        vErrors.push(err4);
      }
      errors++;
    }
    if (data.source === undefined) {
      const err5 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "source" }, message: "must have required property '" + "source" + "'" };
      if (vErrors === null) {
        vErrors = [err5];
      } else {
        vErrors.push(err5);
      }
      errors++;
    }
    if (data.who === undefined) {
      const err6 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "who" }, message: "must have required property '" + "who" + "'" };
      if (vErrors === null) {
        vErrors = [err6];
      } else {
        vErrors.push(err6);
      }
      errors++;
    }
    if (data.when === undefined) {
      const err7 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "when" }, message: "must have required property '" + "when" + "'" };
      if (vErrors === null) {
        vErrors = [err7];
      } else {
        vErrors.push(err7);
      }
      errors++;
    }
    for (const key0 in data) {
      if (!func6.call(schema50.properties, key0)) {
        const err8 = { instancePath, schemaPath: "#/additionalProperties", keyword: "additionalProperties", params: { additionalProperty: key0 }, message: "must NOT have additional properties" };
        if (vErrors === null) {
          vErrors = [err8];
        } else {
          vErrors.push(err8);
        }
        errors++;
      }
    }
    if (data.cursor !== undefined) {
      let data0 = data.cursor;
      if (typeof data0 === "string") {
        if (!pattern13.test(data0)) {
          const err9 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/pattern", keyword: "pattern", params: { pattern: "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" }, message: 'must match pattern "' + "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" + '"' };
          if (vErrors === null) {
            vErrors = [err9];
          } else {
            vErrors.push(err9);
          }
          errors++;
        }
      } else {
        const err10 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err10];
        } else {
          vErrors.push(err10);
        }
        errors++;
      }
    }
    if (data.type !== undefined) {
      if (data.type !== "answer") {
        const err11 = { instancePath: instancePath + "/type", schemaPath: "#/properties/type/const", keyword: "const", params: { allowedValue: "answer" }, message: "must be equal to constant" };
        if (vErrors === null) {
          vErrors = [err11];
        } else {
          vErrors.push(err11);
        }
        errors++;
      }
    }
    if (data.questionId !== undefined) {
      let data2 = data.questionId;
      if (typeof data2 === "string") {
        if (!pattern12.test(data2)) {
          const err12 = { instancePath: instancePath + "/questionId", schemaPath: "urn:askstage:input:id/pattern", keyword: "pattern", params: { pattern: "^[A-Za-z0-9_-]{1,64}$" }, message: 'must match pattern "' + "^[A-Za-z0-9_-]{1,64}$" + '"' };
          if (vErrors === null) {
            vErrors = [err12];
          } else {
            vErrors.push(err12);
          }
          errors++;
        }
      } else {
        const err13 = { instancePath: instancePath + "/questionId", schemaPath: "urn:askstage:input:id/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err13];
        } else {
          vErrors.push(err13);
        }
        errors++;
      }
    }
    if (data.summary !== undefined) {
      let data3 = data.summary;
      if (typeof data3 === "string") {
        if (func1(data3) > 200) {
          const err14 = { instancePath: instancePath + "/summary", schemaPath: "#/properties/summary/maxLength", keyword: "maxLength", params: { limit: 200 }, message: "must NOT have more than 200 characters" };
          if (vErrors === null) {
            vErrors = [err14];
          } else {
            vErrors.push(err14);
          }
          errors++;
        }
        if (func1(data3) < 1) {
          const err15 = { instancePath: instancePath + "/summary", schemaPath: "#/properties/summary/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
          if (vErrors === null) {
            vErrors = [err15];
          } else {
            vErrors.push(err15);
          }
          errors++;
        }
      } else {
        const err16 = { instancePath: instancePath + "/summary", schemaPath: "#/properties/summary/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err16];
        } else {
          vErrors.push(err16);
        }
        errors++;
      }
    }
    if (data.source !== undefined) {
      let data4 = data.source;
      if (!(data4 === "page" || data4 === "plain")) {
        const err17 = { instancePath: instancePath + "/source", schemaPath: "#/properties/source/enum", keyword: "enum", params: { allowedValues: schema50.properties.source.enum }, message: "must be equal to one of the allowed values" };
        if (vErrors === null) {
          vErrors = [err17];
        } else {
          vErrors.push(err17);
        }
        errors++;
      }
    }
    if (data.page !== undefined) {
      let data5 = data.page;
      if (data5 && typeof data5 == "object" && !Array.isArray(data5)) {
        if (data5.file === undefined) {
          const err18 = { instancePath: instancePath + "/page", schemaPath: "#/properties/page/required", keyword: "required", params: { missingProperty: "file" }, message: "must have required property '" + "file" + "'" };
          if (vErrors === null) {
            vErrors = [err18];
          } else {
            vErrors.push(err18);
          }
          errors++;
        }
        if (data5.rev === undefined) {
          const err19 = { instancePath: instancePath + "/page", schemaPath: "#/properties/page/required", keyword: "required", params: { missingProperty: "rev" }, message: "must have required property '" + "rev" + "'" };
          if (vErrors === null) {
            vErrors = [err19];
          } else {
            vErrors.push(err19);
          }
          errors++;
        }
        for (const key1 in data5) {
          if (!(key1 === "file" || key1 === "rev")) {
            const err20 = { instancePath: instancePath + "/page", schemaPath: "#/properties/page/additionalProperties", keyword: "additionalProperties", params: { additionalProperty: key1 }, message: "must NOT have additional properties" };
            if (vErrors === null) {
              vErrors = [err20];
            } else {
              vErrors.push(err20);
            }
            errors++;
          }
        }
        if (data5.file !== undefined) {
          let data6 = data5.file;
          if (typeof data6 === "string") {
            if (func1(data6) > 255) {
              const err21 = { instancePath: instancePath + "/page/file", schemaPath: "#/properties/page/properties/file/maxLength", keyword: "maxLength", params: { limit: 255 }, message: "must NOT have more than 255 characters" };
              if (vErrors === null) {
                vErrors = [err21];
              } else {
                vErrors.push(err21);
              }
              errors++;
            }
            if (func1(data6) < 1) {
              const err22 = { instancePath: instancePath + "/page/file", schemaPath: "#/properties/page/properties/file/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
              if (vErrors === null) {
                vErrors = [err22];
              } else {
                vErrors.push(err22);
              }
              errors++;
            }
          } else {
            const err23 = { instancePath: instancePath + "/page/file", schemaPath: "#/properties/page/properties/file/type", keyword: "type", params: { type: "string" }, message: "must be string" };
            if (vErrors === null) {
              vErrors = [err23];
            } else {
              vErrors.push(err23);
            }
            errors++;
          }
        }
        if (data5.rev !== undefined) {
          let data7 = data5.rev;
          if (!(typeof data7 == "number" && (!(data7 % 1) && !isNaN(data7)) && isFinite(data7))) {
            const err24 = { instancePath: instancePath + "/page/rev", schemaPath: "#/properties/page/properties/rev/type", keyword: "type", params: { type: "integer" }, message: "must be integer" };
            if (vErrors === null) {
              vErrors = [err24];
            } else {
              vErrors.push(err24);
            }
            errors++;
          }
          if (typeof data7 == "number" && isFinite(data7)) {
            if (data7 < 1 || isNaN(data7)) {
              const err25 = { instancePath: instancePath + "/page/rev", schemaPath: "#/properties/page/properties/rev/minimum", keyword: "minimum", params: { comparison: ">=", limit: 1 }, message: "must be >= 1" };
              if (vErrors === null) {
                vErrors = [err25];
              } else {
                vErrors.push(err25);
              }
              errors++;
            }
          }
        }
      } else {
        const err26 = { instancePath: instancePath + "/page", schemaPath: "#/properties/page/type", keyword: "type", params: { type: "object" }, message: "must be object" };
        if (vErrors === null) {
          vErrors = [err26];
        } else {
          vErrors.push(err26);
        }
        errors++;
      }
    }
    if (data.who !== undefined) {
      let data8 = data.who;
      if (typeof data8 === "string") {
        if (func1(data8) > 256) {
          const err27 = { instancePath: instancePath + "/who", schemaPath: "#/properties/who/maxLength", keyword: "maxLength", params: { limit: 256 }, message: "must NOT have more than 256 characters" };
          if (vErrors === null) {
            vErrors = [err27];
          } else {
            vErrors.push(err27);
          }
          errors++;
        }
        if (func1(data8) < 1) {
          const err28 = { instancePath: instancePath + "/who", schemaPath: "#/properties/who/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
          if (vErrors === null) {
            vErrors = [err28];
          } else {
            vErrors.push(err28);
          }
          errors++;
        }
      } else {
        const err29 = { instancePath: instancePath + "/who", schemaPath: "#/properties/who/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err29];
        } else {
          vErrors.push(err29);
        }
        errors++;
      }
    }
    if (data.when !== undefined) {
      let data9 = data.when;
      if (typeof data9 === "string") {
        if (!pattern9.test(data9)) {
          const err30 = { instancePath: instancePath + "/when", schemaPath: "urn:askstage:output:time/pattern", keyword: "pattern", params: { pattern: "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{1,9})?Z$" }, message: 'must match pattern "' + "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{1,9})?Z$" + '"' };
          if (vErrors === null) {
            vErrors = [err30];
          } else {
            vErrors.push(err30);
          }
          errors++;
        }
      } else {
        const err31 = { instancePath: instancePath + "/when", schemaPath: "urn:askstage:output:time/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err31];
        } else {
          vErrors.push(err31);
        }
        errors++;
      }
    }
  } else {
    const err32 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err32];
    } else {
      vErrors.push(err32);
    }
    errors++;
  }
  validate26.errors = vErrors;
  return errors === 0;
}
validate26.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
function validate27(data, { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {}) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate27.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = undefined;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = undefined;
  }
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.cursor === undefined) {
      const err0 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "cursor" }, message: "must have required property '" + "cursor" + "'" };
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
    if (data.type === undefined) {
      const err1 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "type" }, message: "must have required property '" + "type" + "'" };
      if (vErrors === null) {
        vErrors = [err1];
      } else {
        vErrors.push(err1);
      }
      errors++;
    }
    if (data.questionId === undefined) {
      const err2 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "questionId" }, message: "must have required property '" + "questionId" + "'" };
      if (vErrors === null) {
        vErrors = [err2];
      } else {
        vErrors.push(err2);
      }
      errors++;
    }
    if (data.who === undefined) {
      const err3 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "who" }, message: "must have required property '" + "who" + "'" };
      if (vErrors === null) {
        vErrors = [err3];
      } else {
        vErrors.push(err3);
      }
      errors++;
    }
    if (data.when === undefined) {
      const err4 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "when" }, message: "must have required property '" + "when" + "'" };
      if (vErrors === null) {
        vErrors = [err4];
      } else {
        vErrors.push(err4);
      }
      errors++;
    }
    for (const key0 in data) {
      if (!(key0 === "cursor" || key0 === "type" || key0 === "questionId" || key0 === "reason" || key0 === "who" || key0 === "when")) {
        const err5 = { instancePath, schemaPath: "#/additionalProperties", keyword: "additionalProperties", params: { additionalProperty: key0 }, message: "must NOT have additional properties" };
        if (vErrors === null) {
          vErrors = [err5];
        } else {
          vErrors.push(err5);
        }
        errors++;
      }
    }
    if (data.cursor !== undefined) {
      let data0 = data.cursor;
      if (typeof data0 === "string") {
        if (!pattern13.test(data0)) {
          const err6 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/pattern", keyword: "pattern", params: { pattern: "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" }, message: 'must match pattern "' + "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" + '"' };
          if (vErrors === null) {
            vErrors = [err6];
          } else {
            vErrors.push(err6);
          }
          errors++;
        }
      } else {
        const err7 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err7];
        } else {
          vErrors.push(err7);
        }
        errors++;
      }
    }
    if (data.type !== undefined) {
      if (data.type !== "declined") {
        const err8 = { instancePath: instancePath + "/type", schemaPath: "#/properties/type/const", keyword: "const", params: { allowedValue: "declined" }, message: "must be equal to constant" };
        if (vErrors === null) {
          vErrors = [err8];
        } else {
          vErrors.push(err8);
        }
        errors++;
      }
    }
    if (data.questionId !== undefined) {
      let data2 = data.questionId;
      if (typeof data2 === "string") {
        if (!pattern12.test(data2)) {
          const err9 = { instancePath: instancePath + "/questionId", schemaPath: "urn:askstage:input:id/pattern", keyword: "pattern", params: { pattern: "^[A-Za-z0-9_-]{1,64}$" }, message: 'must match pattern "' + "^[A-Za-z0-9_-]{1,64}$" + '"' };
          if (vErrors === null) {
            vErrors = [err9];
          } else {
            vErrors.push(err9);
          }
          errors++;
        }
      } else {
        const err10 = { instancePath: instancePath + "/questionId", schemaPath: "urn:askstage:input:id/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err10];
        } else {
          vErrors.push(err10);
        }
        errors++;
      }
    }
    if (data.reason !== undefined) {
      let data3 = data.reason;
      if (typeof data3 === "string") {
        if (func1(data3) > 500) {
          const err11 = { instancePath: instancePath + "/reason", schemaPath: "#/properties/reason/maxLength", keyword: "maxLength", params: { limit: 500 }, message: "must NOT have more than 500 characters" };
          if (vErrors === null) {
            vErrors = [err11];
          } else {
            vErrors.push(err11);
          }
          errors++;
        }
        if (func1(data3) < 1) {
          const err12 = { instancePath: instancePath + "/reason", schemaPath: "#/properties/reason/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
          if (vErrors === null) {
            vErrors = [err12];
          } else {
            vErrors.push(err12);
          }
          errors++;
        }
      } else {
        const err13 = { instancePath: instancePath + "/reason", schemaPath: "#/properties/reason/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err13];
        } else {
          vErrors.push(err13);
        }
        errors++;
      }
    }
    if (data.who !== undefined) {
      let data4 = data.who;
      if (typeof data4 === "string") {
        if (func1(data4) > 256) {
          const err14 = { instancePath: instancePath + "/who", schemaPath: "#/properties/who/maxLength", keyword: "maxLength", params: { limit: 256 }, message: "must NOT have more than 256 characters" };
          if (vErrors === null) {
            vErrors = [err14];
          } else {
            vErrors.push(err14);
          }
          errors++;
        }
        if (func1(data4) < 1) {
          const err15 = { instancePath: instancePath + "/who", schemaPath: "#/properties/who/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
          if (vErrors === null) {
            vErrors = [err15];
          } else {
            vErrors.push(err15);
          }
          errors++;
        }
      } else {
        const err16 = { instancePath: instancePath + "/who", schemaPath: "#/properties/who/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err16];
        } else {
          vErrors.push(err16);
        }
        errors++;
      }
    }
    if (data.when !== undefined) {
      let data5 = data.when;
      if (typeof data5 === "string") {
        if (!pattern9.test(data5)) {
          const err17 = { instancePath: instancePath + "/when", schemaPath: "urn:askstage:output:time/pattern", keyword: "pattern", params: { pattern: "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{1,9})?Z$" }, message: 'must match pattern "' + "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{1,9})?Z$" + '"' };
          if (vErrors === null) {
            vErrors = [err17];
          } else {
            vErrors.push(err17);
          }
          errors++;
        }
      } else {
        const err18 = { instancePath: instancePath + "/when", schemaPath: "urn:askstage:output:time/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err18];
        } else {
          vErrors.push(err18);
        }
        errors++;
      }
    }
  } else {
    const err19 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err19];
    } else {
      vErrors.push(err19);
    }
    errors++;
  }
  validate27.errors = vErrors;
  return errors === 0;
}
validate27.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
function validate28(data, { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {}) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate28.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = undefined;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = undefined;
  }
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.cursor === undefined) {
      const err0 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "cursor" }, message: "must have required property '" + "cursor" + "'" };
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
    if (data.type === undefined) {
      const err1 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "type" }, message: "must have required property '" + "type" + "'" };
      if (vErrors === null) {
        vErrors = [err1];
      } else {
        vErrors.push(err1);
      }
      errors++;
    }
    if (data.questionId === undefined) {
      const err2 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "questionId" }, message: "must have required property '" + "questionId" + "'" };
      if (vErrors === null) {
        vErrors = [err2];
      } else {
        vErrors.push(err2);
      }
      errors++;
    }
    if (data.who === undefined) {
      const err3 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "who" }, message: "must have required property '" + "who" + "'" };
      if (vErrors === null) {
        vErrors = [err3];
      } else {
        vErrors.push(err3);
      }
      errors++;
    }
    if (data.when === undefined) {
      const err4 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "when" }, message: "must have required property '" + "when" + "'" };
      if (vErrors === null) {
        vErrors = [err4];
      } else {
        vErrors.push(err4);
      }
      errors++;
    }
    for (const key0 in data) {
      if (!(key0 === "cursor" || key0 === "type" || key0 === "questionId" || key0 === "who" || key0 === "when")) {
        const err5 = { instancePath, schemaPath: "#/additionalProperties", keyword: "additionalProperties", params: { additionalProperty: key0 }, message: "must NOT have additional properties" };
        if (vErrors === null) {
          vErrors = [err5];
        } else {
          vErrors.push(err5);
        }
        errors++;
      }
    }
    if (data.cursor !== undefined) {
      let data0 = data.cursor;
      if (typeof data0 === "string") {
        if (!pattern13.test(data0)) {
          const err6 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/pattern", keyword: "pattern", params: { pattern: "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" }, message: 'must match pattern "' + "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" + '"' };
          if (vErrors === null) {
            vErrors = [err6];
          } else {
            vErrors.push(err6);
          }
          errors++;
        }
      } else {
        const err7 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err7];
        } else {
          vErrors.push(err7);
        }
        errors++;
      }
    }
    if (data.type !== undefined) {
      if (data.type !== "postponed") {
        const err8 = { instancePath: instancePath + "/type", schemaPath: "#/properties/type/const", keyword: "const", params: { allowedValue: "postponed" }, message: "must be equal to constant" };
        if (vErrors === null) {
          vErrors = [err8];
        } else {
          vErrors.push(err8);
        }
        errors++;
      }
    }
    if (data.questionId !== undefined) {
      let data2 = data.questionId;
      if (typeof data2 === "string") {
        if (!pattern12.test(data2)) {
          const err9 = { instancePath: instancePath + "/questionId", schemaPath: "urn:askstage:input:id/pattern", keyword: "pattern", params: { pattern: "^[A-Za-z0-9_-]{1,64}$" }, message: 'must match pattern "' + "^[A-Za-z0-9_-]{1,64}$" + '"' };
          if (vErrors === null) {
            vErrors = [err9];
          } else {
            vErrors.push(err9);
          }
          errors++;
        }
      } else {
        const err10 = { instancePath: instancePath + "/questionId", schemaPath: "urn:askstage:input:id/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err10];
        } else {
          vErrors.push(err10);
        }
        errors++;
      }
    }
    if (data.who !== undefined) {
      let data3 = data.who;
      if (typeof data3 === "string") {
        if (func1(data3) > 256) {
          const err11 = { instancePath: instancePath + "/who", schemaPath: "#/properties/who/maxLength", keyword: "maxLength", params: { limit: 256 }, message: "must NOT have more than 256 characters" };
          if (vErrors === null) {
            vErrors = [err11];
          } else {
            vErrors.push(err11);
          }
          errors++;
        }
        if (func1(data3) < 1) {
          const err12 = { instancePath: instancePath + "/who", schemaPath: "#/properties/who/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
          if (vErrors === null) {
            vErrors = [err12];
          } else {
            vErrors.push(err12);
          }
          errors++;
        }
      } else {
        const err13 = { instancePath: instancePath + "/who", schemaPath: "#/properties/who/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err13];
        } else {
          vErrors.push(err13);
        }
        errors++;
      }
    }
    if (data.when !== undefined) {
      let data4 = data.when;
      if (typeof data4 === "string") {
        if (!pattern9.test(data4)) {
          const err14 = { instancePath: instancePath + "/when", schemaPath: "urn:askstage:output:time/pattern", keyword: "pattern", params: { pattern: "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{1,9})?Z$" }, message: 'must match pattern "' + "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{1,9})?Z$" + '"' };
          if (vErrors === null) {
            vErrors = [err14];
          } else {
            vErrors.push(err14);
          }
          errors++;
        }
      } else {
        const err15 = { instancePath: instancePath + "/when", schemaPath: "urn:askstage:output:time/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err15];
        } else {
          vErrors.push(err15);
        }
        errors++;
      }
    }
  } else {
    const err16 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err16];
    } else {
      vErrors.push(err16);
    }
    errors++;
  }
  validate28.errors = vErrors;
  return errors === 0;
}
validate28.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
var pattern30 = new RegExp("^[0-9]{1,7}(-[0-9]{1,7})?$", "u");
function validate30(data, { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {}) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate30.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = undefined;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = undefined;
  }
  const _errs1 = errors;
  const _errs2 = errors;
  if (data && typeof data == "object" && !Array.isArray(data)) {
    let missing0;
    if (data.lines === undefined && (missing0 = "lines") || data.anchor === undefined && (missing0 = "anchor")) {
      const err0 = {};
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
  }
  var valid0 = _errs2 === errors;
  if (valid0) {
    const err1 = { instancePath, schemaPath: "#/not", keyword: "not", params: {}, message: "must NOT be valid" };
    if (vErrors === null) {
      vErrors = [err1];
    } else {
      vErrors.push(err1);
    }
    errors++;
  } else {
    errors = _errs1;
    if (vErrors !== null) {
      if (_errs1) {
        vErrors.length = _errs1;
      } else {
        vErrors = null;
      }
    }
  }
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.file === undefined) {
      const err2 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "file" }, message: "must have required property '" + "file" + "'" };
      if (vErrors === null) {
        vErrors = [err2];
      } else {
        vErrors.push(err2);
      }
      errors++;
    }
    for (const key0 in data) {
      if (!(key0 === "file" || key0 === "lines" || key0 === "anchor" || key0 === "quote" || key0 === "thread")) {
        const err3 = { instancePath, schemaPath: "#/additionalProperties", keyword: "additionalProperties", params: { additionalProperty: key0 }, message: "must NOT have additional properties" };
        if (vErrors === null) {
          vErrors = [err3];
        } else {
          vErrors.push(err3);
        }
        errors++;
      }
    }
    if (data.file !== undefined) {
      let data0 = data.file;
      if (typeof data0 === "string") {
        if (func1(data0) > 512) {
          const err4 = { instancePath: instancePath + "/file", schemaPath: "#/properties/file/maxLength", keyword: "maxLength", params: { limit: 512 }, message: "must NOT have more than 512 characters" };
          if (vErrors === null) {
            vErrors = [err4];
          } else {
            vErrors.push(err4);
          }
          errors++;
        }
        if (func1(data0) < 1) {
          const err5 = { instancePath: instancePath + "/file", schemaPath: "#/properties/file/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
          if (vErrors === null) {
            vErrors = [err5];
          } else {
            vErrors.push(err5);
          }
          errors++;
        }
      } else {
        const err6 = { instancePath: instancePath + "/file", schemaPath: "#/properties/file/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err6];
        } else {
          vErrors.push(err6);
        }
        errors++;
      }
    }
    if (data.lines !== undefined) {
      let data1 = data.lines;
      if (typeof data1 === "string") {
        if (!pattern30.test(data1)) {
          const err7 = { instancePath: instancePath + "/lines", schemaPath: "#/properties/lines/pattern", keyword: "pattern", params: { pattern: "^[0-9]{1,7}(-[0-9]{1,7})?$" }, message: 'must match pattern "' + "^[0-9]{1,7}(-[0-9]{1,7})?$" + '"' };
          if (vErrors === null) {
            vErrors = [err7];
          } else {
            vErrors.push(err7);
          }
          errors++;
        }
      } else {
        const err8 = { instancePath: instancePath + "/lines", schemaPath: "#/properties/lines/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err8];
        } else {
          vErrors.push(err8);
        }
        errors++;
      }
    }
    if (data.anchor !== undefined) {
      let data2 = data.anchor;
      if (typeof data2 === "string") {
        if (func1(data2) > 120) {
          const err9 = { instancePath: instancePath + "/anchor", schemaPath: "#/properties/anchor/maxLength", keyword: "maxLength", params: { limit: 120 }, message: "must NOT have more than 120 characters" };
          if (vErrors === null) {
            vErrors = [err9];
          } else {
            vErrors.push(err9);
          }
          errors++;
        }
        if (func1(data2) < 1) {
          const err10 = { instancePath: instancePath + "/anchor", schemaPath: "#/properties/anchor/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
          if (vErrors === null) {
            vErrors = [err10];
          } else {
            vErrors.push(err10);
          }
          errors++;
        }
      } else {
        const err11 = { instancePath: instancePath + "/anchor", schemaPath: "#/properties/anchor/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err11];
        } else {
          vErrors.push(err11);
        }
        errors++;
      }
    }
    if (data.quote !== undefined) {
      let data3 = data.quote;
      if (typeof data3 === "string") {
        if (func1(data3) > 1000) {
          const err12 = { instancePath: instancePath + "/quote", schemaPath: "#/properties/quote/maxLength", keyword: "maxLength", params: { limit: 1000 }, message: "must NOT have more than 1000 characters" };
          if (vErrors === null) {
            vErrors = [err12];
          } else {
            vErrors.push(err12);
          }
          errors++;
        }
        if (func1(data3) < 1) {
          const err13 = { instancePath: instancePath + "/quote", schemaPath: "#/properties/quote/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
          if (vErrors === null) {
            vErrors = [err13];
          } else {
            vErrors.push(err13);
          }
          errors++;
        }
      } else {
        const err14 = { instancePath: instancePath + "/quote", schemaPath: "#/properties/quote/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err14];
        } else {
          vErrors.push(err14);
        }
        errors++;
      }
    }
    if (data.thread !== undefined) {
      let data4 = data.thread;
      if (typeof data4 === "string") {
        if (!pattern12.test(data4)) {
          const err15 = { instancePath: instancePath + "/thread", schemaPath: "urn:askstage:input:id/pattern", keyword: "pattern", params: { pattern: "^[A-Za-z0-9_-]{1,64}$" }, message: 'must match pattern "' + "^[A-Za-z0-9_-]{1,64}$" + '"' };
          if (vErrors === null) {
            vErrors = [err15];
          } else {
            vErrors.push(err15);
          }
          errors++;
        }
      } else {
        const err16 = { instancePath: instancePath + "/thread", schemaPath: "urn:askstage:input:id/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err16];
        } else {
          vErrors.push(err16);
        }
        errors++;
      }
    }
  } else {
    const err17 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err17];
    } else {
      vErrors.push(err17);
    }
    errors++;
  }
  validate30.errors = vErrors;
  return errors === 0;
}
validate30.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
function validate29(data, { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {}) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate29.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = undefined;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = undefined;
  }
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.cursor === undefined) {
      const err0 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "cursor" }, message: "must have required property '" + "cursor" + "'" };
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
    if (data.type === undefined) {
      const err1 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "type" }, message: "must have required property '" + "type" + "'" };
      if (vErrors === null) {
        vErrors = [err1];
      } else {
        vErrors.push(err1);
      }
      errors++;
    }
    if (data.text === undefined) {
      const err2 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "text" }, message: "must have required property '" + "text" + "'" };
      if (vErrors === null) {
        vErrors = [err2];
      } else {
        vErrors.push(err2);
      }
      errors++;
    }
    if (data.who === undefined) {
      const err3 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "who" }, message: "must have required property '" + "who" + "'" };
      if (vErrors === null) {
        vErrors = [err3];
      } else {
        vErrors.push(err3);
      }
      errors++;
    }
    if (data.when === undefined) {
      const err4 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "when" }, message: "must have required property '" + "when" + "'" };
      if (vErrors === null) {
        vErrors = [err4];
      } else {
        vErrors.push(err4);
      }
      errors++;
    }
    for (const key0 in data) {
      if (!(key0 === "cursor" || key0 === "type" || key0 === "text" || key0 === "questionId" || key0 === "change" || key0 === "about" || key0 === "who" || key0 === "when")) {
        const err5 = { instancePath, schemaPath: "#/additionalProperties", keyword: "additionalProperties", params: { additionalProperty: key0 }, message: "must NOT have additional properties" };
        if (vErrors === null) {
          vErrors = [err5];
        } else {
          vErrors.push(err5);
        }
        errors++;
      }
    }
    if (data.cursor !== undefined) {
      let data0 = data.cursor;
      if (typeof data0 === "string") {
        if (!pattern13.test(data0)) {
          const err6 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/pattern", keyword: "pattern", params: { pattern: "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" }, message: 'must match pattern "' + "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" + '"' };
          if (vErrors === null) {
            vErrors = [err6];
          } else {
            vErrors.push(err6);
          }
          errors++;
        }
      } else {
        const err7 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err7];
        } else {
          vErrors.push(err7);
        }
        errors++;
      }
    }
    if (data.type !== undefined) {
      if (data.type !== "chat") {
        const err8 = { instancePath: instancePath + "/type", schemaPath: "#/properties/type/const", keyword: "const", params: { allowedValue: "chat" }, message: "must be equal to constant" };
        if (vErrors === null) {
          vErrors = [err8];
        } else {
          vErrors.push(err8);
        }
        errors++;
      }
    }
    if (data.text !== undefined) {
      let data2 = data.text;
      if (typeof data2 === "string") {
        if (func1(data2) > 2000) {
          const err9 = { instancePath: instancePath + "/text", schemaPath: "#/properties/text/maxLength", keyword: "maxLength", params: { limit: 2000 }, message: "must NOT have more than 2000 characters" };
          if (vErrors === null) {
            vErrors = [err9];
          } else {
            vErrors.push(err9);
          }
          errors++;
        }
        if (func1(data2) < 1) {
          const err10 = { instancePath: instancePath + "/text", schemaPath: "#/properties/text/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
          if (vErrors === null) {
            vErrors = [err10];
          } else {
            vErrors.push(err10);
          }
          errors++;
        }
      } else {
        const err11 = { instancePath: instancePath + "/text", schemaPath: "#/properties/text/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err11];
        } else {
          vErrors.push(err11);
        }
        errors++;
      }
    }
    if (data.questionId !== undefined) {
      let data3 = data.questionId;
      if (typeof data3 === "string") {
        if (!pattern12.test(data3)) {
          const err12 = { instancePath: instancePath + "/questionId", schemaPath: "urn:askstage:input:id/pattern", keyword: "pattern", params: { pattern: "^[A-Za-z0-9_-]{1,64}$" }, message: 'must match pattern "' + "^[A-Za-z0-9_-]{1,64}$" + '"' };
          if (vErrors === null) {
            vErrors = [err12];
          } else {
            vErrors.push(err12);
          }
          errors++;
        }
      } else {
        const err13 = { instancePath: instancePath + "/questionId", schemaPath: "urn:askstage:input:id/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err13];
        } else {
          vErrors.push(err13);
        }
        errors++;
      }
    }
    if (data.change !== undefined) {
      if (data.change !== true) {
        const err14 = { instancePath: instancePath + "/change", schemaPath: "#/properties/change/const", keyword: "const", params: { allowedValue: true }, message: "must be equal to constant" };
        if (vErrors === null) {
          vErrors = [err14];
        } else {
          vErrors.push(err14);
        }
        errors++;
      }
    }
    if (data.about !== undefined) {
      if (!validate30(data.about, { instancePath: instancePath + "/about", parentData: data, parentDataProperty: "about", rootData, dynamicAnchors })) {
        vErrors = vErrors === null ? validate30.errors : vErrors.concat(validate30.errors);
        errors = vErrors.length;
      }
    }
    if (data.who !== undefined) {
      let data6 = data.who;
      if (typeof data6 === "string") {
        if (func1(data6) > 256) {
          const err15 = { instancePath: instancePath + "/who", schemaPath: "#/properties/who/maxLength", keyword: "maxLength", params: { limit: 256 }, message: "must NOT have more than 256 characters" };
          if (vErrors === null) {
            vErrors = [err15];
          } else {
            vErrors.push(err15);
          }
          errors++;
        }
        if (func1(data6) < 1) {
          const err16 = { instancePath: instancePath + "/who", schemaPath: "#/properties/who/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
          if (vErrors === null) {
            vErrors = [err16];
          } else {
            vErrors.push(err16);
          }
          errors++;
        }
      } else {
        const err17 = { instancePath: instancePath + "/who", schemaPath: "#/properties/who/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err17];
        } else {
          vErrors.push(err17);
        }
        errors++;
      }
    }
    if (data.when !== undefined) {
      let data7 = data.when;
      if (typeof data7 === "string") {
        if (!pattern9.test(data7)) {
          const err18 = { instancePath: instancePath + "/when", schemaPath: "urn:askstage:output:time/pattern", keyword: "pattern", params: { pattern: "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{1,9})?Z$" }, message: 'must match pattern "' + "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{1,9})?Z$" + '"' };
          if (vErrors === null) {
            vErrors = [err18];
          } else {
            vErrors.push(err18);
          }
          errors++;
        }
      } else {
        const err19 = { instancePath: instancePath + "/when", schemaPath: "urn:askstage:output:time/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err19];
        } else {
          vErrors.push(err19);
        }
        errors++;
      }
    }
  } else {
    const err20 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err20];
    } else {
      vErrors.push(err20);
    }
    errors++;
  }
  validate29.errors = vErrors;
  return errors === 0;
}
validate29.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
function validate32(data, { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {}) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate32.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = undefined;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = undefined;
  }
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.cursor === undefined) {
      const err0 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "cursor" }, message: "must have required property '" + "cursor" + "'" };
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
    if (data.type === undefined) {
      const err1 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "type" }, message: "must have required property '" + "type" + "'" };
      if (vErrors === null) {
        vErrors = [err1];
      } else {
        vErrors.push(err1);
      }
      errors++;
    }
    if (data.text === undefined) {
      const err2 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "text" }, message: "must have required property '" + "text" + "'" };
      if (vErrors === null) {
        vErrors = [err2];
      } else {
        vErrors.push(err2);
      }
      errors++;
    }
    if (data.questionIds === undefined) {
      const err3 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "questionIds" }, message: "must have required property '" + "questionIds" + "'" };
      if (vErrors === null) {
        vErrors = [err3];
      } else {
        vErrors.push(err3);
      }
      errors++;
    }
    if (data.who === undefined) {
      const err4 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "who" }, message: "must have required property '" + "who" + "'" };
      if (vErrors === null) {
        vErrors = [err4];
      } else {
        vErrors.push(err4);
      }
      errors++;
    }
    if (data.when === undefined) {
      const err5 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "when" }, message: "must have required property '" + "when" + "'" };
      if (vErrors === null) {
        vErrors = [err5];
      } else {
        vErrors.push(err5);
      }
      errors++;
    }
    for (const key0 in data) {
      if (!(key0 === "cursor" || key0 === "type" || key0 === "text" || key0 === "questionIds" || key0 === "who" || key0 === "when")) {
        const err6 = { instancePath, schemaPath: "#/additionalProperties", keyword: "additionalProperties", params: { additionalProperty: key0 }, message: "must NOT have additional properties" };
        if (vErrors === null) {
          vErrors = [err6];
        } else {
          vErrors.push(err6);
        }
        errors++;
      }
    }
    if (data.cursor !== undefined) {
      let data0 = data.cursor;
      if (typeof data0 === "string") {
        if (!pattern13.test(data0)) {
          const err7 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/pattern", keyword: "pattern", params: { pattern: "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" }, message: 'must match pattern "' + "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" + '"' };
          if (vErrors === null) {
            vErrors = [err7];
          } else {
            vErrors.push(err7);
          }
          errors++;
        }
      } else {
        const err8 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err8];
        } else {
          vErrors.push(err8);
        }
        errors++;
      }
    }
    if (data.type !== undefined) {
      if (data.type !== "note") {
        const err9 = { instancePath: instancePath + "/type", schemaPath: "#/properties/type/const", keyword: "const", params: { allowedValue: "note" }, message: "must be equal to constant" };
        if (vErrors === null) {
          vErrors = [err9];
        } else {
          vErrors.push(err9);
        }
        errors++;
      }
    }
    if (data.text !== undefined) {
      let data2 = data.text;
      if (typeof data2 === "string") {
        if (func1(data2) > 2000) {
          const err10 = { instancePath: instancePath + "/text", schemaPath: "#/properties/text/maxLength", keyword: "maxLength", params: { limit: 2000 }, message: "must NOT have more than 2000 characters" };
          if (vErrors === null) {
            vErrors = [err10];
          } else {
            vErrors.push(err10);
          }
          errors++;
        }
        if (func1(data2) < 1) {
          const err11 = { instancePath: instancePath + "/text", schemaPath: "#/properties/text/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
          if (vErrors === null) {
            vErrors = [err11];
          } else {
            vErrors.push(err11);
          }
          errors++;
        }
      } else {
        const err12 = { instancePath: instancePath + "/text", schemaPath: "#/properties/text/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err12];
        } else {
          vErrors.push(err12);
        }
        errors++;
      }
    }
    if (data.questionIds !== undefined) {
      let data3 = data.questionIds;
      if (Array.isArray(data3)) {
        if (data3.length > 100) {
          const err13 = { instancePath: instancePath + "/questionIds", schemaPath: "#/properties/questionIds/maxItems", keyword: "maxItems", params: { limit: 100 }, message: "must NOT have more than 100 items" };
          if (vErrors === null) {
            vErrors = [err13];
          } else {
            vErrors.push(err13);
          }
          errors++;
        }
        if (data3.length < 1) {
          const err14 = { instancePath: instancePath + "/questionIds", schemaPath: "#/properties/questionIds/minItems", keyword: "minItems", params: { limit: 1 }, message: "must NOT have fewer than 1 items" };
          if (vErrors === null) {
            vErrors = [err14];
          } else {
            vErrors.push(err14);
          }
          errors++;
        }
        const len0 = data3.length;
        for (let i0 = 0;i0 < len0; i0++) {
          let data4 = data3[i0];
          if (typeof data4 === "string") {
            if (!pattern12.test(data4)) {
              const err15 = { instancePath: instancePath + "/questionIds/" + i0, schemaPath: "urn:askstage:input:id/pattern", keyword: "pattern", params: { pattern: "^[A-Za-z0-9_-]{1,64}$" }, message: 'must match pattern "' + "^[A-Za-z0-9_-]{1,64}$" + '"' };
              if (vErrors === null) {
                vErrors = [err15];
              } else {
                vErrors.push(err15);
              }
              errors++;
            }
          } else {
            const err16 = { instancePath: instancePath + "/questionIds/" + i0, schemaPath: "urn:askstage:input:id/type", keyword: "type", params: { type: "string" }, message: "must be string" };
            if (vErrors === null) {
              vErrors = [err16];
            } else {
              vErrors.push(err16);
            }
            errors++;
          }
        }
      } else {
        const err17 = { instancePath: instancePath + "/questionIds", schemaPath: "#/properties/questionIds/type", keyword: "type", params: { type: "array" }, message: "must be array" };
        if (vErrors === null) {
          vErrors = [err17];
        } else {
          vErrors.push(err17);
        }
        errors++;
      }
    }
    if (data.who !== undefined) {
      let data5 = data.who;
      if (typeof data5 === "string") {
        if (func1(data5) > 256) {
          const err18 = { instancePath: instancePath + "/who", schemaPath: "#/properties/who/maxLength", keyword: "maxLength", params: { limit: 256 }, message: "must NOT have more than 256 characters" };
          if (vErrors === null) {
            vErrors = [err18];
          } else {
            vErrors.push(err18);
          }
          errors++;
        }
        if (func1(data5) < 1) {
          const err19 = { instancePath: instancePath + "/who", schemaPath: "#/properties/who/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
          if (vErrors === null) {
            vErrors = [err19];
          } else {
            vErrors.push(err19);
          }
          errors++;
        }
      } else {
        const err20 = { instancePath: instancePath + "/who", schemaPath: "#/properties/who/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err20];
        } else {
          vErrors.push(err20);
        }
        errors++;
      }
    }
    if (data.when !== undefined) {
      let data6 = data.when;
      if (typeof data6 === "string") {
        if (!pattern9.test(data6)) {
          const err21 = { instancePath: instancePath + "/when", schemaPath: "urn:askstage:output:time/pattern", keyword: "pattern", params: { pattern: "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{1,9})?Z$" }, message: 'must match pattern "' + "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{1,9})?Z$" + '"' };
          if (vErrors === null) {
            vErrors = [err21];
          } else {
            vErrors.push(err21);
          }
          errors++;
        }
      } else {
        const err22 = { instancePath: instancePath + "/when", schemaPath: "urn:askstage:output:time/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err22];
        } else {
          vErrors.push(err22);
        }
        errors++;
      }
    }
  } else {
    const err23 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err23];
    } else {
      vErrors.push(err23);
    }
    errors++;
  }
  validate32.errors = vErrors;
  return errors === 0;
}
validate32.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
function validate33(data, { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {}) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate33.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = undefined;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = undefined;
  }
  const _errs1 = errors;
  let valid0 = true;
  const _errs2 = errors;
  if (data && typeof data == "object" && !Array.isArray(data)) {
    let missing0;
    if (data.by === undefined && (missing0 = "by")) {
      const err0 = {};
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
  }
  var _valid0 = _errs2 === errors;
  errors = _errs1;
  if (vErrors !== null) {
    if (_errs1) {
      vErrors.length = _errs1;
    } else {
      vErrors = null;
    }
  }
  let ifClause0;
  if (_valid0) {
    const _errs3 = errors;
    if (data && typeof data == "object" && !Array.isArray(data)) {
      if (data.cursor === undefined) {
        const err1 = { instancePath, schemaPath: "#/then/required", keyword: "required", params: { missingProperty: "cursor" }, message: "must have required property '" + "cursor" + "'" };
        if (vErrors === null) {
          vErrors = [err1];
        } else {
          vErrors.push(err1);
        }
        errors++;
      }
      if (data.type === undefined) {
        const err2 = { instancePath, schemaPath: "#/then/required", keyword: "required", params: { missingProperty: "type" }, message: "must have required property '" + "type" + "'" };
        if (vErrors === null) {
          vErrors = [err2];
        } else {
          vErrors.push(err2);
        }
        errors++;
      }
      if (data.by === undefined) {
        const err3 = { instancePath, schemaPath: "#/then/required", keyword: "required", params: { missingProperty: "by" }, message: "must have required property '" + "by" + "'" };
        if (vErrors === null) {
          vErrors = [err3];
        } else {
          vErrors.push(err3);
        }
        errors++;
      }
      if (data.unanswered === undefined) {
        const err4 = { instancePath, schemaPath: "#/then/required", keyword: "required", params: { missingProperty: "unanswered" }, message: "must have required property '" + "unanswered" + "'" };
        if (vErrors === null) {
          vErrors = [err4];
        } else {
          vErrors.push(err4);
        }
        errors++;
      }
      if (data.who === undefined) {
        const err5 = { instancePath, schemaPath: "#/then/required", keyword: "required", params: { missingProperty: "who" }, message: "must have required property '" + "who" + "'" };
        if (vErrors === null) {
          vErrors = [err5];
        } else {
          vErrors.push(err5);
        }
        errors++;
      }
      if (data.when === undefined) {
        const err6 = { instancePath, schemaPath: "#/then/required", keyword: "required", params: { missingProperty: "when" }, message: "must have required property '" + "when" + "'" };
        if (vErrors === null) {
          vErrors = [err6];
        } else {
          vErrors.push(err6);
        }
        errors++;
      }
      for (const key0 in data) {
        if (!(key0 === "cursor" || key0 === "type" || key0 === "by" || key0 === "unanswered" || key0 === "who" || key0 === "when")) {
          const err7 = { instancePath, schemaPath: "#/then/additionalProperties", keyword: "additionalProperties", params: { additionalProperty: key0 }, message: "must NOT have additional properties" };
          if (vErrors === null) {
            vErrors = [err7];
          } else {
            vErrors.push(err7);
          }
          errors++;
        }
      }
      if (data.cursor !== undefined) {
        let data0 = data.cursor;
        if (typeof data0 === "string") {
          if (!pattern13.test(data0)) {
            const err8 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/pattern", keyword: "pattern", params: { pattern: "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" }, message: 'must match pattern "' + "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" + '"' };
            if (vErrors === null) {
              vErrors = [err8];
            } else {
              vErrors.push(err8);
            }
            errors++;
          }
        } else {
          const err9 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/type", keyword: "type", params: { type: "string" }, message: "must be string" };
          if (vErrors === null) {
            vErrors = [err9];
          } else {
            vErrors.push(err9);
          }
          errors++;
        }
      }
      if (data.type !== undefined) {
        if (data.type !== "closed") {
          const err10 = { instancePath: instancePath + "/type", schemaPath: "#/then/properties/type/const", keyword: "const", params: { allowedValue: "closed" }, message: "must be equal to constant" };
          if (vErrors === null) {
            vErrors = [err10];
          } else {
            vErrors.push(err10);
          }
          errors++;
        }
      }
      if (data.by !== undefined) {
        if (data.by !== "user") {
          const err11 = { instancePath: instancePath + "/by", schemaPath: "#/then/properties/by/const", keyword: "const", params: { allowedValue: "user" }, message: "must be equal to constant" };
          if (vErrors === null) {
            vErrors = [err11];
          } else {
            vErrors.push(err11);
          }
          errors++;
        }
      }
      if (data.unanswered !== undefined) {
        let data3 = data.unanswered;
        if (Array.isArray(data3)) {
          if (data3.length > 100) {
            const err12 = { instancePath: instancePath + "/unanswered", schemaPath: "#/then/properties/unanswered/maxItems", keyword: "maxItems", params: { limit: 100 }, message: "must NOT have more than 100 items" };
            if (vErrors === null) {
              vErrors = [err12];
            } else {
              vErrors.push(err12);
            }
            errors++;
          }
          const len0 = data3.length;
          for (let i0 = 0;i0 < len0; i0++) {
            let data4 = data3[i0];
            if (typeof data4 === "string") {
              if (!pattern12.test(data4)) {
                const err13 = { instancePath: instancePath + "/unanswered/" + i0, schemaPath: "urn:askstage:input:id/pattern", keyword: "pattern", params: { pattern: "^[A-Za-z0-9_-]{1,64}$" }, message: 'must match pattern "' + "^[A-Za-z0-9_-]{1,64}$" + '"' };
                if (vErrors === null) {
                  vErrors = [err13];
                } else {
                  vErrors.push(err13);
                }
                errors++;
              }
            } else {
              const err14 = { instancePath: instancePath + "/unanswered/" + i0, schemaPath: "urn:askstage:input:id/type", keyword: "type", params: { type: "string" }, message: "must be string" };
              if (vErrors === null) {
                vErrors = [err14];
              } else {
                vErrors.push(err14);
              }
              errors++;
            }
          }
        } else {
          const err15 = { instancePath: instancePath + "/unanswered", schemaPath: "#/then/properties/unanswered/type", keyword: "type", params: { type: "array" }, message: "must be array" };
          if (vErrors === null) {
            vErrors = [err15];
          } else {
            vErrors.push(err15);
          }
          errors++;
        }
      }
      if (data.who !== undefined) {
        let data5 = data.who;
        if (typeof data5 === "string") {
          if (func1(data5) > 256) {
            const err16 = { instancePath: instancePath + "/who", schemaPath: "#/then/properties/who/maxLength", keyword: "maxLength", params: { limit: 256 }, message: "must NOT have more than 256 characters" };
            if (vErrors === null) {
              vErrors = [err16];
            } else {
              vErrors.push(err16);
            }
            errors++;
          }
          if (func1(data5) < 1) {
            const err17 = { instancePath: instancePath + "/who", schemaPath: "#/then/properties/who/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
            if (vErrors === null) {
              vErrors = [err17];
            } else {
              vErrors.push(err17);
            }
            errors++;
          }
        } else {
          const err18 = { instancePath: instancePath + "/who", schemaPath: "#/then/properties/who/type", keyword: "type", params: { type: "string" }, message: "must be string" };
          if (vErrors === null) {
            vErrors = [err18];
          } else {
            vErrors.push(err18);
          }
          errors++;
        }
      }
      if (data.when !== undefined) {
        let data6 = data.when;
        if (typeof data6 === "string") {
          if (!pattern9.test(data6)) {
            const err19 = { instancePath: instancePath + "/when", schemaPath: "urn:askstage:output:time/pattern", keyword: "pattern", params: { pattern: "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{1,9})?Z$" }, message: 'must match pattern "' + "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{1,9})?Z$" + '"' };
            if (vErrors === null) {
              vErrors = [err19];
            } else {
              vErrors.push(err19);
            }
            errors++;
          }
        } else {
          const err20 = { instancePath: instancePath + "/when", schemaPath: "urn:askstage:output:time/type", keyword: "type", params: { type: "string" }, message: "must be string" };
          if (vErrors === null) {
            vErrors = [err20];
          } else {
            vErrors.push(err20);
          }
          errors++;
        }
      }
    } else {
      const err21 = { instancePath, schemaPath: "#/then/type", keyword: "type", params: { type: "object" }, message: "must be object" };
      if (vErrors === null) {
        vErrors = [err21];
      } else {
        vErrors.push(err21);
      }
      errors++;
    }
    var _valid0 = _errs3 === errors;
    valid0 = _valid0;
    if (valid0) {
      var props0 = true;
    }
    ifClause0 = "then";
  } else {
    const _errs21 = errors;
    if (data && typeof data == "object" && !Array.isArray(data)) {
      if (data.cursor === undefined) {
        const err22 = { instancePath, schemaPath: "#/else/required", keyword: "required", params: { missingProperty: "cursor" }, message: "must have required property '" + "cursor" + "'" };
        if (vErrors === null) {
          vErrors = [err22];
        } else {
          vErrors.push(err22);
        }
        errors++;
      }
      if (data.type === undefined) {
        const err23 = { instancePath, schemaPath: "#/else/required", keyword: "required", params: { missingProperty: "type" }, message: "must have required property '" + "type" + "'" };
        if (vErrors === null) {
          vErrors = [err23];
        } else {
          vErrors.push(err23);
        }
        errors++;
      }
      if (data.reason === undefined) {
        const err24 = { instancePath, schemaPath: "#/else/required", keyword: "required", params: { missingProperty: "reason" }, message: "must have required property '" + "reason" + "'" };
        if (vErrors === null) {
          vErrors = [err24];
        } else {
          vErrors.push(err24);
        }
        errors++;
      }
      for (const key1 in data) {
        if (!(key1 === "cursor" || key1 === "type" || key1 === "reason")) {
          const err25 = { instancePath, schemaPath: "#/else/additionalProperties", keyword: "additionalProperties", params: { additionalProperty: key1 }, message: "must NOT have additional properties" };
          if (vErrors === null) {
            vErrors = [err25];
          } else {
            vErrors.push(err25);
          }
          errors++;
        }
      }
      if (data.cursor !== undefined) {
        let data7 = data.cursor;
        if (typeof data7 === "string") {
          if (!pattern13.test(data7)) {
            const err26 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/pattern", keyword: "pattern", params: { pattern: "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" }, message: 'must match pattern "' + "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" + '"' };
            if (vErrors === null) {
              vErrors = [err26];
            } else {
              vErrors.push(err26);
            }
            errors++;
          }
        } else {
          const err27 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/type", keyword: "type", params: { type: "string" }, message: "must be string" };
          if (vErrors === null) {
            vErrors = [err27];
          } else {
            vErrors.push(err27);
          }
          errors++;
        }
      }
      if (data.type !== undefined) {
        if (data.type !== "closed") {
          const err28 = { instancePath: instancePath + "/type", schemaPath: "#/else/properties/type/const", keyword: "const", params: { allowedValue: "closed" }, message: "must be equal to constant" };
          if (vErrors === null) {
            vErrors = [err28];
          } else {
            vErrors.push(err28);
          }
          errors++;
        }
      }
      if (data.reason !== undefined) {
        if (data.reason !== "agent-finished") {
          const err29 = { instancePath: instancePath + "/reason", schemaPath: "#/else/properties/reason/const", keyword: "const", params: { allowedValue: "agent-finished" }, message: "must be equal to constant" };
          if (vErrors === null) {
            vErrors = [err29];
          } else {
            vErrors.push(err29);
          }
          errors++;
        }
      }
    } else {
      const err30 = { instancePath, schemaPath: "#/else/type", keyword: "type", params: { type: "object" }, message: "must be object" };
      if (vErrors === null) {
        vErrors = [err30];
      } else {
        vErrors.push(err30);
      }
      errors++;
    }
    var _valid0 = _errs21 === errors;
    valid0 = _valid0;
    if (valid0) {
      if (props0 !== true) {
        props0 = true;
      }
    }
    ifClause0 = "else";
  }
  if (!valid0) {
    const err31 = { instancePath, schemaPath: "#/if", keyword: "if", params: { failingKeyword: ifClause0 }, message: 'must match "' + ifClause0 + '" schema' };
    if (vErrors === null) {
      vErrors = [err31];
    } else {
      vErrors.push(err31);
    }
    errors++;
  }
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.cursor === undefined) {
      const err32 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "cursor" }, message: "must have required property '" + "cursor" + "'" };
      if (vErrors === null) {
        vErrors = [err32];
      } else {
        vErrors.push(err32);
      }
      errors++;
    }
    if (data.type === undefined) {
      const err33 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "type" }, message: "must have required property '" + "type" + "'" };
      if (vErrors === null) {
        vErrors = [err33];
      } else {
        vErrors.push(err33);
      }
      errors++;
    }
    if (props0 !== true) {
      props0 = props0 || {};
      props0.cursor = true;
      props0.type = true;
    }
    if (data.cursor !== undefined) {
      let data10 = data.cursor;
      if (typeof data10 === "string") {
        if (!pattern13.test(data10)) {
          const err34 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/pattern", keyword: "pattern", params: { pattern: "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" }, message: 'must match pattern "' + "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" + '"' };
          if (vErrors === null) {
            vErrors = [err34];
          } else {
            vErrors.push(err34);
          }
          errors++;
        }
      } else {
        const err35 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err35];
        } else {
          vErrors.push(err35);
        }
        errors++;
      }
    }
    if (data.type !== undefined) {
      if (data.type !== "closed") {
        const err36 = { instancePath: instancePath + "/type", schemaPath: "#/properties/type/const", keyword: "const", params: { allowedValue: "closed" }, message: "must be equal to constant" };
        if (vErrors === null) {
          vErrors = [err36];
        } else {
          vErrors.push(err36);
        }
        errors++;
      }
    }
  } else {
    const err37 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err37];
    } else {
      vErrors.push(err37);
    }
    errors++;
  }
  validate33.errors = vErrors;
  evaluated0.props = props0;
  return errors === 0;
}
validate33.evaluated = { dynamicProps: true, dynamicItems: false };
var schema78 = { $schema: "https://json-schema.org/draft/2020-12/schema", $id: "urn:askstage:output:discarded-event", title: "Discarded event", description: "The final event of a discarded ask: its unsent answers will not come. An ask is discarded at session exit, or when its board is gone and none reconnects within the grace period (board-closed).", type: "object", properties: { cursor: { $ref: "urn:askstage:output:cursor" }, type: { const: "discarded" }, reason: { enum: ["session-exit", "board-closed"] } }, required: ["cursor", "type", "reason"], additionalProperties: false };
function validate34(data, { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {}) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate34.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = undefined;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = undefined;
  }
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.cursor === undefined) {
      const err0 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "cursor" }, message: "must have required property '" + "cursor" + "'" };
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
    if (data.type === undefined) {
      const err1 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "type" }, message: "must have required property '" + "type" + "'" };
      if (vErrors === null) {
        vErrors = [err1];
      } else {
        vErrors.push(err1);
      }
      errors++;
    }
    if (data.reason === undefined) {
      const err2 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "reason" }, message: "must have required property '" + "reason" + "'" };
      if (vErrors === null) {
        vErrors = [err2];
      } else {
        vErrors.push(err2);
      }
      errors++;
    }
    for (const key0 in data) {
      if (!(key0 === "cursor" || key0 === "type" || key0 === "reason")) {
        const err3 = { instancePath, schemaPath: "#/additionalProperties", keyword: "additionalProperties", params: { additionalProperty: key0 }, message: "must NOT have additional properties" };
        if (vErrors === null) {
          vErrors = [err3];
        } else {
          vErrors.push(err3);
        }
        errors++;
      }
    }
    if (data.cursor !== undefined) {
      let data0 = data.cursor;
      if (typeof data0 === "string") {
        if (!pattern13.test(data0)) {
          const err4 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/pattern", keyword: "pattern", params: { pattern: "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" }, message: 'must match pattern "' + "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" + '"' };
          if (vErrors === null) {
            vErrors = [err4];
          } else {
            vErrors.push(err4);
          }
          errors++;
        }
      } else {
        const err5 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err5];
        } else {
          vErrors.push(err5);
        }
        errors++;
      }
    }
    if (data.type !== undefined) {
      if (data.type !== "discarded") {
        const err6 = { instancePath: instancePath + "/type", schemaPath: "#/properties/type/const", keyword: "const", params: { allowedValue: "discarded" }, message: "must be equal to constant" };
        if (vErrors === null) {
          vErrors = [err6];
        } else {
          vErrors.push(err6);
        }
        errors++;
      }
    }
    if (data.reason !== undefined) {
      let data2 = data.reason;
      if (!(data2 === "session-exit" || data2 === "board-closed")) {
        const err7 = { instancePath: instancePath + "/reason", schemaPath: "#/properties/reason/enum", keyword: "enum", params: { allowedValues: schema78.properties.reason.enum }, message: "must be equal to one of the allowed values" };
        if (vErrors === null) {
          vErrors = [err7];
        } else {
          vErrors.push(err7);
        }
        errors++;
      }
    }
  } else {
    const err8 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err8];
    } else {
      vErrors.push(err8);
    }
    errors++;
  }
  validate34.errors = vErrors;
  return errors === 0;
}
validate34.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
function validate52(data, { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {}) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate52.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = undefined;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = undefined;
  }
  if (data && typeof data == "object" && !Array.isArray(data)) {
    const tag0 = data.type;
    if (typeof tag0 == "string") {
      if (tag0 === "answer") {
        if (!validate26(data, { instancePath, parentData, parentDataProperty, rootData, dynamicAnchors })) {
          vErrors = vErrors === null ? validate26.errors : vErrors.concat(validate26.errors);
          errors = vErrors.length;
        }
        var props0 = true;
      } else if (tag0 === "declined") {
        if (!validate27(data, { instancePath, parentData, parentDataProperty, rootData, dynamicAnchors })) {
          vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
          errors = vErrors.length;
        }
        if (props0 !== true) {
          props0 = true;
        }
      } else if (tag0 === "postponed") {
        if (!validate28(data, { instancePath, parentData, parentDataProperty, rootData, dynamicAnchors })) {
          vErrors = vErrors === null ? validate28.errors : vErrors.concat(validate28.errors);
          errors = vErrors.length;
        }
        if (props0 !== true) {
          props0 = true;
        }
      } else if (tag0 === "chat") {
        if (!validate29(data, { instancePath, parentData, parentDataProperty, rootData, dynamicAnchors })) {
          vErrors = vErrors === null ? validate29.errors : vErrors.concat(validate29.errors);
          errors = vErrors.length;
        }
        if (props0 !== true) {
          props0 = true;
        }
      } else if (tag0 === "note") {
        if (!validate32(data, { instancePath, parentData, parentDataProperty, rootData, dynamicAnchors })) {
          vErrors = vErrors === null ? validate32.errors : vErrors.concat(validate32.errors);
          errors = vErrors.length;
        }
        if (props0 !== true) {
          props0 = true;
        }
      } else if (tag0 === "closed") {
        if (!validate33(data, { instancePath, parentData, parentDataProperty, rootData, dynamicAnchors })) {
          vErrors = vErrors === null ? validate33.errors : vErrors.concat(validate33.errors);
          errors = vErrors.length;
        } else {
          var props1 = validate33.evaluated.props;
        }
        if (props0 !== true && props1 !== undefined) {
          if (props1 === true) {
            props0 = true;
          } else {
            props0 = props0 || {};
            Object.assign(props0, props1);
          }
        }
      } else if (tag0 === "discarded") {
        if (!validate34(data, { instancePath, parentData, parentDataProperty, rootData, dynamicAnchors })) {
          vErrors = vErrors === null ? validate34.errors : vErrors.concat(validate34.errors);
          errors = vErrors.length;
        }
        if (props0 !== true) {
          props0 = true;
        }
      } else {
        const err0 = { instancePath, schemaPath: "#/discriminator", keyword: "discriminator", params: { error: "mapping", tag: "type", tagValue: tag0 }, message: 'value of tag "type" must be in oneOf' };
        if (vErrors === null) {
          vErrors = [err0];
        } else {
          vErrors.push(err0);
        }
        errors++;
      }
    } else {
      const err1 = { instancePath, schemaPath: "#/discriminator", keyword: "discriminator", params: { error: "tag", tag: "type", tagValue: tag0 }, message: 'tag "type" must be string' };
      if (vErrors === null) {
        vErrors = [err1];
      } else {
        vErrors.push(err1);
      }
      errors++;
    }
  } else {
    const err2 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err2];
    } else {
      vErrors.push(err2);
    }
    errors++;
  }
  validate52.errors = vErrors;
  evaluated0.props = props0;
  return errors === 0;
}
validate52.evaluated = { dynamicProps: true, dynamicItems: false };
function validate22(data, { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {}) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate22.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = undefined;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = undefined;
  }
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.askId === undefined) {
      const err0 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "askId" }, message: "must have required property '" + "askId" + "'" };
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
    if (data.state === undefined) {
      const err1 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "state" }, message: "must have required property '" + "state" + "'" };
      if (vErrors === null) {
        vErrors = [err1];
      } else {
        vErrors.push(err1);
      }
      errors++;
    }
    if (data.cursor === undefined) {
      const err2 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "cursor" }, message: "must have required property '" + "cursor" + "'" };
      if (vErrors === null) {
        vErrors = [err2];
      } else {
        vErrors.push(err2);
      }
      errors++;
    }
    if (data.events === undefined) {
      const err3 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "events" }, message: "must have required property '" + "events" + "'" };
      if (vErrors === null) {
        vErrors = [err3];
      } else {
        vErrors.push(err3);
      }
      errors++;
    }
    for (const key0 in data) {
      if (!(key0 === "askId" || key0 === "agent_id" || key0 === "state" || key0 === "cursor" || key0 === "events")) {
        const err4 = { instancePath, schemaPath: "#/additionalProperties", keyword: "additionalProperties", params: { additionalProperty: key0 }, message: "must NOT have additional properties" };
        if (vErrors === null) {
          vErrors = [err4];
        } else {
          vErrors.push(err4);
        }
        errors++;
      }
    }
    if (data.askId !== undefined) {
      let data0 = data.askId;
      if (typeof data0 === "string") {
        if (!pattern12.test(data0)) {
          const err5 = { instancePath: instancePath + "/askId", schemaPath: "urn:askstage:input:id/pattern", keyword: "pattern", params: { pattern: "^[A-Za-z0-9_-]{1,64}$" }, message: 'must match pattern "' + "^[A-Za-z0-9_-]{1,64}$" + '"' };
          if (vErrors === null) {
            vErrors = [err5];
          } else {
            vErrors.push(err5);
          }
          errors++;
        }
      } else {
        const err6 = { instancePath: instancePath + "/askId", schemaPath: "urn:askstage:input:id/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err6];
        } else {
          vErrors.push(err6);
        }
        errors++;
      }
    }
    if (data.agent_id !== undefined) {
      let data1 = data.agent_id;
      if (typeof data1 === "string") {
        if (func1(data1) > 256) {
          const err7 = { instancePath: instancePath + "/agent_id", schemaPath: "urn:askstage:local-api:agent-id/maxLength", keyword: "maxLength", params: { limit: 256 }, message: "must NOT have more than 256 characters" };
          if (vErrors === null) {
            vErrors = [err7];
          } else {
            vErrors.push(err7);
          }
          errors++;
        }
        if (func1(data1) < 1) {
          const err8 = { instancePath: instancePath + "/agent_id", schemaPath: "urn:askstage:local-api:agent-id/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
          if (vErrors === null) {
            vErrors = [err8];
          } else {
            vErrors.push(err8);
          }
          errors++;
        }
      } else {
        const err9 = { instancePath: instancePath + "/agent_id", schemaPath: "urn:askstage:local-api:agent-id/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err9];
        } else {
          vErrors.push(err9);
        }
        errors++;
      }
    }
    if (data.state !== undefined) {
      let data2 = data.state;
      if (!(data2 === "waiting" || data2 === "partly-answered" || data2 === "answered" || data2 === "closed" || data2 === "discarded")) {
        const err10 = { instancePath: instancePath + "/state", schemaPath: "urn:askstage:output:ask-state/enum", keyword: "enum", params: { allowedValues: schema40.enum }, message: "must be equal to one of the allowed values" };
        if (vErrors === null) {
          vErrors = [err10];
        } else {
          vErrors.push(err10);
        }
        errors++;
      }
    }
    if (data.cursor !== undefined) {
      let data3 = data.cursor;
      if (typeof data3 === "string") {
        if (!pattern13.test(data3)) {
          const err11 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/pattern", keyword: "pattern", params: { pattern: "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" }, message: 'must match pattern "' + "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$" + '"' };
          if (vErrors === null) {
            vErrors = [err11];
          } else {
            vErrors.push(err11);
          }
          errors++;
        }
      } else {
        const err12 = { instancePath: instancePath + "/cursor", schemaPath: "urn:askstage:output:cursor/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err12];
        } else {
          vErrors.push(err12);
        }
        errors++;
      }
    }
    if (data.events !== undefined) {
      let data4 = data.events;
      if (Array.isArray(data4)) {
        if (data4.length < 1) {
          const err13 = { instancePath: instancePath + "/events", schemaPath: "#/properties/events/minItems", keyword: "minItems", params: { limit: 1 }, message: "must NOT have fewer than 1 items" };
          if (vErrors === null) {
            vErrors = [err13];
          } else {
            vErrors.push(err13);
          }
          errors++;
        }
        const len0 = data4.length;
        for (let i0 = 0;i0 < len0; i0++) {
          if (!validate52(data4[i0], { instancePath: instancePath + "/events/" + i0, parentData: data4, parentDataProperty: i0, rootData, dynamicAnchors })) {
            vErrors = vErrors === null ? validate52.errors : vErrors.concat(validate52.errors);
            errors = vErrors.length;
          }
        }
      } else {
        const err14 = { instancePath: instancePath + "/events", schemaPath: "#/properties/events/type", keyword: "type", params: { type: "array" }, message: "must be array" };
        if (vErrors === null) {
          vErrors = [err14];
        } else {
          vErrors.push(err14);
        }
        errors++;
      }
    }
  } else {
    const err15 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err15];
    } else {
      vErrors.push(err15);
    }
    errors++;
  }
  validate22.errors = vErrors;
  return errors === 0;
}
validate22.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
var pattern53 = new RegExp("^http://([A-Za-z0-9.-]+|\\[[0-9A-Fa-f:]+\\]):[1-9][0-9]{0,4}/b/[A-Za-z0-9_-]{1,64}\\?t=[A-Za-z0-9_-]{22,256}$", "u");
function validate62(data, { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {}) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate62.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = undefined;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = undefined;
  }
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.askId === undefined) {
      const err0 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "askId" }, message: "must have required property '" + "askId" + "'" };
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
    if (data.title === undefined) {
      const err1 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "title" }, message: "must have required property '" + "title" + "'" };
      if (vErrors === null) {
        vErrors = [err1];
      } else {
        vErrors.push(err1);
      }
      errors++;
    }
    if (data.label === undefined) {
      const err2 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "label" }, message: "must have required property '" + "label" + "'" };
      if (vErrors === null) {
        vErrors = [err2];
      } else {
        vErrors.push(err2);
      }
      errors++;
    }
    if (data.openQuestions === undefined) {
      const err3 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "openQuestions" }, message: "must have required property '" + "openQuestions" + "'" };
      if (vErrors === null) {
        vErrors = [err3];
      } else {
        vErrors.push(err3);
      }
      errors++;
    }
    if (data.link === undefined) {
      const err4 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "link" }, message: "must have required property '" + "link" + "'" };
      if (vErrors === null) {
        vErrors = [err4];
      } else {
        vErrors.push(err4);
      }
      errors++;
    }
    for (const key0 in data) {
      if (!(key0 === "askId" || key0 === "title" || key0 === "label" || key0 === "agentName" || key0 === "openQuestions" || key0 === "link" || key0 === "agent_id")) {
        const err5 = { instancePath, schemaPath: "#/additionalProperties", keyword: "additionalProperties", params: { additionalProperty: key0 }, message: "must NOT have additional properties" };
        if (vErrors === null) {
          vErrors = [err5];
        } else {
          vErrors.push(err5);
        }
        errors++;
      }
    }
    if (data.askId !== undefined) {
      let data0 = data.askId;
      if (typeof data0 === "string") {
        if (!pattern12.test(data0)) {
          const err6 = { instancePath: instancePath + "/askId", schemaPath: "urn:askstage:input:id/pattern", keyword: "pattern", params: { pattern: "^[A-Za-z0-9_-]{1,64}$" }, message: 'must match pattern "' + "^[A-Za-z0-9_-]{1,64}$" + '"' };
          if (vErrors === null) {
            vErrors = [err6];
          } else {
            vErrors.push(err6);
          }
          errors++;
        }
      } else {
        const err7 = { instancePath: instancePath + "/askId", schemaPath: "urn:askstage:input:id/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err7];
        } else {
          vErrors.push(err7);
        }
        errors++;
      }
    }
    if (data.title !== undefined) {
      let data1 = data.title;
      if (typeof data1 === "string") {
        if (func1(data1) > 200) {
          const err8 = { instancePath: instancePath + "/title", schemaPath: "urn:askstage:input:ask#/properties/title/maxLength", keyword: "maxLength", params: { limit: 200 }, message: "must NOT have more than 200 characters" };
          if (vErrors === null) {
            vErrors = [err8];
          } else {
            vErrors.push(err8);
          }
          errors++;
        }
        if (func1(data1) < 1) {
          const err9 = { instancePath: instancePath + "/title", schemaPath: "urn:askstage:input:ask#/properties/title/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
          if (vErrors === null) {
            vErrors = [err9];
          } else {
            vErrors.push(err9);
          }
          errors++;
        }
      } else {
        const err10 = { instancePath: instancePath + "/title", schemaPath: "urn:askstage:input:ask#/properties/title/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err10];
        } else {
          vErrors.push(err10);
        }
        errors++;
      }
    }
    if (data.label !== undefined) {
      let data2 = data.label;
      if (typeof data2 === "string") {
        if (func1(data2) > 512) {
          const err11 = { instancePath: instancePath + "/label", schemaPath: "urn:askstage:board-protocol:origin#/$defs/label/maxLength", keyword: "maxLength", params: { limit: 512 }, message: "must NOT have more than 512 characters" };
          if (vErrors === null) {
            vErrors = [err11];
          } else {
            vErrors.push(err11);
          }
          errors++;
        }
        if (func1(data2) < 1) {
          const err12 = { instancePath: instancePath + "/label", schemaPath: "urn:askstage:board-protocol:origin#/$defs/label/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
          if (vErrors === null) {
            vErrors = [err12];
          } else {
            vErrors.push(err12);
          }
          errors++;
        }
      } else {
        const err13 = { instancePath: instancePath + "/label", schemaPath: "urn:askstage:board-protocol:origin#/$defs/label/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err13];
        } else {
          vErrors.push(err13);
        }
        errors++;
      }
    }
    if (data.agentName !== undefined) {
      let data3 = data.agentName;
      if (typeof data3 === "string") {
        if (func1(data3) > 80) {
          const err14 = { instancePath: instancePath + "/agentName", schemaPath: "urn:askstage:input:ask#/properties/agentName/maxLength", keyword: "maxLength", params: { limit: 80 }, message: "must NOT have more than 80 characters" };
          if (vErrors === null) {
            vErrors = [err14];
          } else {
            vErrors.push(err14);
          }
          errors++;
        }
        if (func1(data3) < 1) {
          const err15 = { instancePath: instancePath + "/agentName", schemaPath: "urn:askstage:input:ask#/properties/agentName/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
          if (vErrors === null) {
            vErrors = [err15];
          } else {
            vErrors.push(err15);
          }
          errors++;
        }
      } else {
        const err16 = { instancePath: instancePath + "/agentName", schemaPath: "urn:askstage:input:ask#/properties/agentName/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err16];
        } else {
          vErrors.push(err16);
        }
        errors++;
      }
    }
    if (data.openQuestions !== undefined) {
      let data4 = data.openQuestions;
      if (!(typeof data4 == "number" && (!(data4 % 1) && !isNaN(data4)) && isFinite(data4))) {
        const err17 = { instancePath: instancePath + "/openQuestions", schemaPath: "#/properties/openQuestions/type", keyword: "type", params: { type: "integer" }, message: "must be integer" };
        if (vErrors === null) {
          vErrors = [err17];
        } else {
          vErrors.push(err17);
        }
        errors++;
      }
      if (typeof data4 == "number" && isFinite(data4)) {
        if (data4 < 1 || isNaN(data4)) {
          const err18 = { instancePath: instancePath + "/openQuestions", schemaPath: "#/properties/openQuestions/minimum", keyword: "minimum", params: { comparison: ">=", limit: 1 }, message: "must be >= 1" };
          if (vErrors === null) {
            vErrors = [err18];
          } else {
            vErrors.push(err18);
          }
          errors++;
        }
      }
    }
    if (data.link !== undefined) {
      let data5 = data.link;
      if (typeof data5 === "string") {
        if (!pattern53.test(data5)) {
          const err19 = { instancePath: instancePath + "/link", schemaPath: "urn:askstage:tool-envelopes:ask-result#/properties/board/pattern", keyword: "pattern", params: { pattern: "^http://([A-Za-z0-9.-]+|\\[[0-9A-Fa-f:]+\\]):[1-9][0-9]{0,4}/b/[A-Za-z0-9_-]{1,64}\\?t=[A-Za-z0-9_-]{22,256}$" }, message: 'must match pattern "' + "^http://([A-Za-z0-9.-]+|\\[[0-9A-Fa-f:]+\\]):[1-9][0-9]{0,4}/b/[A-Za-z0-9_-]{1,64}\\?t=[A-Za-z0-9_-]{22,256}$" + '"' };
          if (vErrors === null) {
            vErrors = [err19];
          } else {
            vErrors.push(err19);
          }
          errors++;
        }
      } else {
        const err20 = { instancePath: instancePath + "/link", schemaPath: "urn:askstage:tool-envelopes:ask-result#/properties/board/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err20];
        } else {
          vErrors.push(err20);
        }
        errors++;
      }
    }
    if (data.agent_id !== undefined) {
      let data6 = data.agent_id;
      if (typeof data6 === "string") {
        if (func1(data6) > 256) {
          const err21 = { instancePath: instancePath + "/agent_id", schemaPath: "urn:askstage:local-api:agent-id/maxLength", keyword: "maxLength", params: { limit: 256 }, message: "must NOT have more than 256 characters" };
          if (vErrors === null) {
            vErrors = [err21];
          } else {
            vErrors.push(err21);
          }
          errors++;
        }
        if (func1(data6) < 1) {
          const err22 = { instancePath: instancePath + "/agent_id", schemaPath: "urn:askstage:local-api:agent-id/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
          if (vErrors === null) {
            vErrors = [err22];
          } else {
            vErrors.push(err22);
          }
          errors++;
        }
      } else {
        const err23 = { instancePath: instancePath + "/agent_id", schemaPath: "urn:askstage:local-api:agent-id/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err23];
        } else {
          vErrors.push(err23);
        }
        errors++;
      }
    }
  } else {
    const err24 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err24];
    } else {
      vErrors.push(err24);
    }
    errors++;
  }
  validate62.errors = vErrors;
  return errors === 0;
}
validate62.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
function validate73(data, { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {}) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate73.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = undefined;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = undefined;
  }
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.askId === undefined) {
      const err0 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "askId" }, message: "must have required property '" + "askId" + "'" };
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
    if (data.seq === undefined) {
      const err1 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "seq" }, message: "must have required property '" + "seq" + "'" };
      if (vErrors === null) {
        vErrors = [err1];
      } else {
        vErrors.push(err1);
      }
      errors++;
    }
    for (const key0 in data) {
      if (!(key0 === "askId" || key0 === "seq")) {
        const err2 = { instancePath, schemaPath: "#/additionalProperties", keyword: "additionalProperties", params: { additionalProperty: key0 }, message: "must NOT have additional properties" };
        if (vErrors === null) {
          vErrors = [err2];
        } else {
          vErrors.push(err2);
        }
        errors++;
      }
    }
    if (data.askId !== undefined) {
      let data0 = data.askId;
      if (typeof data0 === "string") {
        if (!pattern12.test(data0)) {
          const err3 = { instancePath: instancePath + "/askId", schemaPath: "urn:askstage:input:id/pattern", keyword: "pattern", params: { pattern: "^[A-Za-z0-9_-]{1,64}$" }, message: 'must match pattern "' + "^[A-Za-z0-9_-]{1,64}$" + '"' };
          if (vErrors === null) {
            vErrors = [err3];
          } else {
            vErrors.push(err3);
          }
          errors++;
        }
      } else {
        const err4 = { instancePath: instancePath + "/askId", schemaPath: "urn:askstage:input:id/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err4];
        } else {
          vErrors.push(err4);
        }
        errors++;
      }
    }
    if (data.seq !== undefined) {
      let data1 = data.seq;
      if (!(typeof data1 == "number" && (!(data1 % 1) && !isNaN(data1)) && isFinite(data1))) {
        const err5 = { instancePath: instancePath + "/seq", schemaPath: "#/properties/seq/type", keyword: "type", params: { type: "integer" }, message: "must be integer" };
        if (vErrors === null) {
          vErrors = [err5];
        } else {
          vErrors.push(err5);
        }
        errors++;
      }
      if (typeof data1 == "number" && isFinite(data1)) {
        if (data1 < 0 || isNaN(data1)) {
          const err6 = { instancePath: instancePath + "/seq", schemaPath: "#/properties/seq/minimum", keyword: "minimum", params: { comparison: ">=", limit: 0 }, message: "must be >= 0" };
          if (vErrors === null) {
            vErrors = [err6];
          } else {
            vErrors.push(err6);
          }
          errors++;
        }
      }
    }
  } else {
    const err7 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err7];
    } else {
      vErrors.push(err7);
    }
    errors++;
  }
  validate73.errors = vErrors;
  return errors === 0;
}
validate73.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
function validate21(data, { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {}) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate21.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = undefined;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = undefined;
  }
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.version === undefined) {
      const err0 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "version" }, message: "must have required property '" + "version" + "'" };
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
    if (data.epoch === undefined) {
      const err1 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "epoch" }, message: "must have required property '" + "epoch" + "'" };
      if (vErrors === null) {
        vErrors = [err1];
      } else {
        vErrors.push(err1);
      }
      errors++;
    }
    if (data.asks === undefined) {
      const err2 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "asks" }, message: "must have required property '" + "asks" + "'" };
      if (vErrors === null) {
        vErrors = [err2];
      } else {
        vErrors.push(err2);
      }
      errors++;
    }
    if (data.pending === undefined) {
      const err3 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "pending" }, message: "must have required property '" + "pending" + "'" };
      if (vErrors === null) {
        vErrors = [err3];
      } else {
        vErrors.push(err3);
      }
      errors++;
    }
    for (const key0 in data) {
      if (!(key0 === "version" || key0 === "epoch" || key0 === "asks" || key0 === "pending" || key0 === "more" || key0 === "continuation")) {
        const err4 = { instancePath, schemaPath: "#/additionalProperties", keyword: "additionalProperties", params: { additionalProperty: key0 }, message: "must NOT have additional properties" };
        if (vErrors === null) {
          vErrors = [err4];
        } else {
          vErrors.push(err4);
        }
        errors++;
      }
    }
    if (data.version !== undefined) {
      let data0 = data.version;
      if (typeof data0 === "string") {
        if (!pattern4.test(data0)) {
          const err5 = { instancePath: instancePath + "/version", schemaPath: "urn:askstage:local-api:version/pattern", keyword: "pattern", params: { pattern: "^1\\.(0|[1-9][0-9]*)$" }, message: 'must match pattern "' + "^1\\.(0|[1-9][0-9]*)$" + '"' };
          if (vErrors === null) {
            vErrors = [err5];
          } else {
            vErrors.push(err5);
          }
          errors++;
        }
      } else {
        const err6 = { instancePath: instancePath + "/version", schemaPath: "urn:askstage:local-api:version/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err6];
        } else {
          vErrors.push(err6);
        }
        errors++;
      }
    }
    if (data.epoch !== undefined) {
      let data1 = data.epoch;
      if (typeof data1 === "string") {
        if (!pattern5.test(data1)) {
          const err7 = { instancePath: instancePath + "/epoch", schemaPath: "urn:askstage:output:epoch/pattern", keyword: "pattern", params: { pattern: "^[a-z0-9]{4,16}$" }, message: 'must match pattern "' + "^[a-z0-9]{4,16}$" + '"' };
          if (vErrors === null) {
            vErrors = [err7];
          } else {
            vErrors.push(err7);
          }
          errors++;
        }
      } else {
        const err8 = { instancePath: instancePath + "/epoch", schemaPath: "urn:askstage:output:epoch/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err8];
        } else {
          vErrors.push(err8);
        }
        errors++;
      }
    }
    if (data.asks !== undefined) {
      let data2 = data.asks;
      if (Array.isArray(data2)) {
        const len0 = data2.length;
        for (let i0 = 0;i0 < len0; i0++) {
          if (!validate22(data2[i0], { instancePath: instancePath + "/asks/" + i0, parentData: data2, parentDataProperty: i0, rootData, dynamicAnchors })) {
            vErrors = vErrors === null ? validate22.errors : vErrors.concat(validate22.errors);
            errors = vErrors.length;
          }
        }
      } else {
        const err9 = { instancePath: instancePath + "/asks", schemaPath: "#/properties/asks/type", keyword: "type", params: { type: "array" }, message: "must be array" };
        if (vErrors === null) {
          vErrors = [err9];
        } else {
          vErrors.push(err9);
        }
        errors++;
      }
    }
    if (data.pending !== undefined) {
      let data4 = data.pending;
      if (Array.isArray(data4)) {
        const len1 = data4.length;
        for (let i1 = 0;i1 < len1; i1++) {
          if (!validate62(data4[i1], { instancePath: instancePath + "/pending/" + i1, parentData: data4, parentDataProperty: i1, rootData, dynamicAnchors })) {
            vErrors = vErrors === null ? validate62.errors : vErrors.concat(validate62.errors);
            errors = vErrors.length;
          }
        }
      } else {
        const err10 = { instancePath: instancePath + "/pending", schemaPath: "#/properties/pending/type", keyword: "type", params: { type: "array" }, message: "must be array" };
        if (vErrors === null) {
          vErrors = [err10];
        } else {
          vErrors.push(err10);
        }
        errors++;
      }
    }
    if (data.more !== undefined) {
      if (data.more !== true) {
        const err11 = { instancePath: instancePath + "/more", schemaPath: "#/properties/more/const", keyword: "const", params: { allowedValue: true }, message: "must be equal to constant" };
        if (vErrors === null) {
          vErrors = [err11];
        } else {
          vErrors.push(err11);
        }
        errors++;
      }
    }
    if (data.continuation !== undefined) {
      if (!validate73(data.continuation, { instancePath: instancePath + "/continuation", parentData: data, parentDataProperty: "continuation", rootData, dynamicAnchors })) {
        vErrors = vErrors === null ? validate73.errors : vErrors.concat(validate73.errors);
        errors = vErrors.length;
      }
    }
    if (data.more !== undefined) {
      if (data.continuation === undefined) {
        const err12 = { instancePath, schemaPath: "#/dependentRequired", keyword: "dependentRequired", params: {
          property: "more",
          missingProperty: "continuation",
          depsCount: 1,
          deps: "continuation"
        }, message: "must have property continuation when property more is present" };
        if (vErrors === null) {
          vErrors = [err12];
        } else {
          vErrors.push(err12);
        }
        errors++;
      }
    }
    if (data.continuation !== undefined) {
      if (data.more === undefined) {
        const err13 = { instancePath, schemaPath: "#/dependentRequired", keyword: "dependentRequired", params: {
          property: "continuation",
          missingProperty: "more",
          depsCount: 1,
          deps: "more"
        }, message: "must have property more when property continuation is present" };
        if (vErrors === null) {
          vErrors = [err13];
        } else {
          vErrors.push(err13);
        }
        errors++;
      }
    }
  } else {
    const err14 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err14];
    } else {
      vErrors.push(err14);
    }
    errors++;
  }
  validate21.errors = vErrors;
  return errors === 0;
}
validate21.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
var ack = validate75;
function validate75(data, { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {}) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate75.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = undefined;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = undefined;
  }
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.version === undefined) {
      const err0 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "version" }, message: "must have required property '" + "version" + "'" };
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
    for (const key0 in data) {
      if (!(key0 === "version")) {
        const err1 = { instancePath, schemaPath: "#/additionalProperties", keyword: "additionalProperties", params: { additionalProperty: key0 }, message: "must NOT have additional properties" };
        if (vErrors === null) {
          vErrors = [err1];
        } else {
          vErrors.push(err1);
        }
        errors++;
      }
    }
    if (data.version !== undefined) {
      let data0 = data.version;
      if (typeof data0 === "string") {
        if (!pattern4.test(data0)) {
          const err2 = { instancePath: instancePath + "/version", schemaPath: "urn:askstage:local-api:version/pattern", keyword: "pattern", params: { pattern: "^1\\.(0|[1-9][0-9]*)$" }, message: 'must match pattern "' + "^1\\.(0|[1-9][0-9]*)$" + '"' };
          if (vErrors === null) {
            vErrors = [err2];
          } else {
            vErrors.push(err2);
          }
          errors++;
        }
      } else {
        const err3 = { instancePath: instancePath + "/version", schemaPath: "urn:askstage:local-api:version/type", keyword: "type", params: { type: "string" }, message: "must be string" };
        if (vErrors === null) {
          vErrors = [err3];
        } else {
          vErrors.push(err3);
        }
        errors++;
      }
    }
  } else {
    const err4 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err4];
    } else {
      vErrors.push(err4);
    }
    errors++;
  }
  validate75.errors = vErrors;
  return errors === 0;
}
validate75.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
var checks = { sessionFile, poll, ack };

// packages/mod/src/locate.ts
var PID_COMMAND = ["sh", "-c", `printf '%s %s' "$PPID" "$(id -u)"`];
var PID_AND_UID = /^([1-9][0-9]*) (0|[1-9][0-9]*)$/;
var CHECK_TIMEOUT_MS = 2000;
const privateCheck = (path, type, uid, mode) => [
  "find",
  path,
  "-maxdepth",
  "0",
  "-type",
  type,
  "-uid",
  `${uid}`,
  "-perm",
  mode
];
const locate = async ($) => {
  let printed;
  try {
    const ran = await $.process.run(PID_COMMAND);
    if (ran.exitCode !== 0)
      return;
    printed = ran.stdout.trim();
  } catch {
    return;
  }
  const match = PID_AND_UID.exec(printed);
  if (match === null)
    return;
  const key = Number(match[1]);
  const uid = Number(match[2]);
  const env = {
    XDG_RUNTIME_DIR: await $.env.get("XDG_RUNTIME_DIR"),
    TMPDIR: await $.env.get("TMPDIR")
  };
  try {
    const folder = sessionFolder({ env, uid });
    return { key, uid, folder, file: sessionFilePath(folder, key) };
  } catch {
    return;
  }
};
const passes = async ($, argv, path) => {
  try {
    const ran = await $.process.run(argv, { timeoutMs: CHECK_TIMEOUT_MS });
    return ran.exitCode === 0 && ran.stdout === `${path}
`;
  } catch {
    return false;
  }
};
const isPrivate = async ($, { uid, folder, file }) => await passes($, privateCheck(folder, "d", uid, "700"), folder) && await passes($, privateCheck(file, "f", uid, "600"), file);
const statOf = async ($, path) => {
  try {
    return await $.fs.stat(path);
  } catch {
    return;
  }
};
const readSession = async ($, location) => {
  const folder = await statOf($, location.folder);
  if (folder?.kind !== "dir" || folder.isLink)
    return;
  const file = await statOf($, location.file);
  if (file?.kind !== "file" || file.isLink)
    return;
  let value;
  try {
    value = JSON.parse(await $.fs.read(location.file));
  } catch {
    return;
  }
  if (!checks.sessionFile(value))
    return;
  const session = value;
  const matches = session.key === location.key && session.apiAddress === socketPathFor(location.folder, location.key);
  return matches ? session : undefined;
};

// packages/mod/src/push-message.ts
const eventKey = (askId, cursor) => `${askId} ${cursor}`;
const keysOf = (asks) => asks.flatMap((ask) => ask.events.map((event) => eventKey(ask.askId, event.cursor)));
const seqOf = (cursor) => Number(cursor.slice(cursor.lastIndexOf(".") + 1));
const lastCursor = (ask) => ask.events.reduce((last, event) => seqOf(event.cursor) > seqOf(last) ? event.cursor : last, "");
const pushText = (epoch, asks) => pushMessageText({
  versions: { output: OUTPUT_FORMAT_VERSION },
  epoch,
  asks
});
const merged = (asks) => {
  const byAsk = new Map;
  for (const ask of asks) {
    const known = byAsk.get(ask.askId);
    if (known === undefined) {
      byAsk.set(ask.askId, ask);
      continue;
    }
    const events = new Map(known.events.map((event) => [event.cursor, event]));
    for (const event of ask.events)
      events.set(event.cursor, event);
    const latest = seqOf(ask.cursor) >= seqOf(known.cursor) ? ask : known;
    byAsk.set(ask.askId, {
      askId: ask.askId,
      state: latest.state,
      cursor: latest.cursor,
      events: [...events.values()].sort((a, b) => seqOf(a.cursor) - seqOf(b.cursor))
    });
  }
  return [...byAsk.values()];
};

// packages/mod/src/transport.ts
const clientCommand = (pluginRoot) => [
  "sh",
  `${pluginRoot}/scripts/askstage`,
  "client"
];
var CLIENT_EXIT = { answered: 0, refused: 3 };
var CLIENT_TIMEOUT_MS = 5000;
var REFUSALS_TO_PIN = 3;
var FAILED = { kind: "failed" };
const parsed = (text) => {
  try {
    return { kind: "answered", body: JSON.parse(text) };
  } catch {
    return FAILED;
  }
};
const answerOf = (response) => response.status === 200 ? parsed(response.text) : { kind: "refused", status: response.status };
const viaFetch = async ($, session, { method, path, body }) => {
  const headers = { [SESSION_TOKEN_HEADER]: session.sessionToken };
  if (body !== undefined)
    headers["Content-Type"] = "application/json";
  const response = await $.http.fetch(`http://${LOCAL_API_HOST}${path}`, {
    method,
    headers,
    ...body === undefined ? {} : { body: JSON.stringify(body) },
    socketPath: session.apiAddress
  });
  return answerOf(response);
};
const refusalOf = (stdout) => {
  const answer = parsed(stdout);
  if (answer.kind !== "answered")
    return FAILED;
  const { status } = answer.body ?? {};
  return Number.isInteger(status) ? { kind: "refused", status } : FAILED;
};
const viaClient = async ($, { path, body }) => {
  const argv = [
    ...clientCommand($.plugin.root),
    path,
    ...body === undefined ? [] : [JSON.stringify(body)]
  ];
  try {
    const ran = await $.process.run(argv, { timeoutMs: CLIENT_TIMEOUT_MS });
    if (ran.exitCode === CLIENT_EXIT.answered)
      return parsed(ran.stdout);
    if (ran.exitCode === CLIENT_EXIT.refused)
      return refusalOf(ran.stdout);
    return FAILED;
  } catch {
    return FAILED;
  }
};
const countRefusal = (memory, $, session) => {
  const known = memory.refusedFetches;
  const same = known?.pid === session.pid && known.epoch === session.epoch;
  const count = same ? known.count + 1 : 1;
  memory.refusedFetches = { pid: session.pid, epoch: session.epoch, count };
  if (count < REFUSALS_TO_PIN)
    return;
  memory.transport = "client";
  debug($, "$.http.fetch is refused: the local API is reached through the AskStage client");
};
const afterFailedFetch = async (memory, $, session, request) => {
  if (memory.polls < memory.probeAfter)
    return FAILED;
  const answer = await viaClient($, request);
  if (answer.kind === "failed") {
    memory.probeAfter = memory.polls + 1;
    return FAILED;
  }
  countRefusal(memory, $, session);
  return answer;
};
const send = async (memory, $, session, request) => {
  if (memory.transport === "client")
    return viaClient($, request);
  let answer;
  try {
    answer = await viaFetch($, session, request);
  } catch {
    return afterFailedFetch(memory, $, session, request);
  }
  memory.refusedFetches = undefined;
  return answer;
};
const isFinalRefusal = (status) => status >= 400 && status < 500;

// packages/mod/src/reports.ts
var ROUTE = LOCAL_API_ROUTES.delivered.path;
const keep = (memory, report) => {
  const waiting = memory.unreported.get(report.askId);
  if (waiting !== undefined && seqOf(waiting.cursor) >= seqOf(report.cursor))
    return;
  memory.unreported.set(report.askId, report);
};
const settled = (memory, report) => {
  const waiting = memory.unreported.get(report.askId);
  if (waiting !== undefined && seqOf(waiting.cursor) <= seqOf(report.cursor)) {
    memory.unreported.delete(report.askId);
  }
};
const sendReport = async (memory, $, epoch, report) => {
  const session = memory.session;
  if (session === undefined || session.epoch !== epoch)
    return;
  const answer = await send(memory, $, session, {
    method: "POST",
    path: ROUTE,
    body: { version: LOCAL_API_VERSION, ...report }
  });
  if (answer.kind === "refused") {
    debugOnce(memory, $, `POST ${ROUTE} was refused with ${answer.status}`);
  }
  const done = answer.kind === "refused" ? isFinalRefusal(answer.status) : answer.kind === "answered" && checks.ack(answer.body);
  if (done)
    settled(memory, report);
  else if (memory.session?.epoch === epoch)
    keep(memory, report);
};
const reportDelivered = async (memory, $, epoch, asks, via) => {
  for (const ask of asks) {
    await sendReport(memory, $, epoch, { askId: ask.askId, cursor: lastCursor(ask), via });
  }
};
const queueReports = (memory, asks, via) => {
  for (const ask of asks)
    keep(memory, { askId: ask.askId, cursor: lastCursor(ask), via });
};
const retryReports = async (memory, $, epoch) => {
  for (const report of [...memory.unreported.values()]) {
    await sendReport(memory, $, epoch, report);
  }
};

// packages/mod/src/deliver.ts
const markPushed = (memory, asks) => {
  for (const key of keysOf(asks))
    memory.pushed.add(key);
};
const unmarkPushed = (memory, epoch, asks) => {
  if (memory.session?.epoch !== epoch)
    return;
  for (const key of keysOf(asks))
    memory.pushed.delete(key);
};
const appendPush = async ($, epoch, asks, agentId) => {
  try {
    const stored = await $.session.append({
      message: { type: "user", content: [{ type: "text", text: pushText(epoch, asks) }] },
      ...agentId === undefined ? {} : { agentId }
    });
    return stored.deny === undefined;
  } catch {
    return false;
  }
};
const sendPush = async ($, epoch, asks, agentId) => {
  try {
    const sent = await $.session.send({ to: { agentId }, text: pushText(epoch, asks) });
    return sent.isDelivered === true;
  } catch {
    return false;
  }
};
const submitPush = (memory, $, epoch, asks, outcomes) => {
  const current = () => memory.session?.epoch === epoch;
  $.prompt.submit({ text: pushText(epoch, asks) }).then(async (result) => {
    if (!current())
      return;
    if (result.drop !== undefined) {
      outcomes.dropped(asks);
      return;
    }
    await reportDelivered(memory, $, epoch, asks, "submit");
  }, () => {
    if (current())
      outcomes.failed(asks);
  }).catch(() => debug($, "a submitted push could not be followed up"));
};

// packages/mod/src/carried.ts
var SECOND_REQUEST = 2;
const carriedFrom = (steps) => steps === 0 ? SECOND_REQUEST : steps + 1;
const isCarried = (row, steps) => steps >= row.carriedFrom;

// packages/mod/src/subagent-turns.ts
const freshTurn = (memory, agentId) => {
  memory.subagentTurns += 1;
  const turn = { serial: memory.subagentTurns, steps: 0, appended: [] };
  memory.subagents.set(agentId, turn);
  return turn;
};
const turnOf = (memory, agentId) => memory.subagents.get(agentId) ?? freshTurn(memory, agentId);
const subagentTurnAt = (memory, agentId) => turnOf(memory, agentId).serial;
const subagentAppended = (memory, agentId, serial, asks) => {
  const turn = memory.subagents.get(agentId);
  if (turn === undefined || turn.serial !== serial)
    return;
  const row = { asks, carriedFrom: carriedFrom(turn.steps) };
  memory.subagents.set(agentId, { ...turn, appended: [...turn.appended, row] });
};
const subagentTurnStarted = (memory, agentId) => {
  const idle = memory.subagents.get(agentId);
  const turn = freshTurn(memory, agentId);
  if (idle === undefined || idle.steps > 0 || idle.appended.length === 0)
    return;
  const rows = idle.appended.map((row) => ({ ...row, carriedFrom: 1 }));
  memory.subagents.set(agentId, { ...turn, appended: rows });
};
const subagentStepped = (memory, agentId) => {
  const turn = turnOf(memory, agentId);
  const steps = turn.steps + 1;
  const carried = turn.appended.filter((row) => isCarried(row, steps));
  const waiting = turn.appended.filter((row) => !isCarried(row, steps));
  memory.subagents.set(agentId, { ...turn, steps, appended: waiting });
  if (carried.length > 0)
    queueReports(memory, merged(carried.flatMap((row) => row.asks)), "append");
};
const subagentTurnCompleted = (memory, agentId) => {
  memory.subagents.delete(agentId);
};

// packages/mod/src/turns.ts
const keepDropped = (memory, asks) => {
  memory.main = { ...memory.main, dropped: merged([...memory.main.dropped, ...asks]) };
};
const catchUp = (memory, $, epoch, asks) => {
  if (asks.length === 0)
    return;
  const keep = (kept) => keepDropped(memory, kept);
  submitPush(memory, $, epoch, asks, { dropped: keep, failed: keep });
};
const appended = (memory, $, epoch, asks) => {
  if (!memory.main.running) {
    catchUp(memory, $, epoch, asks);
    return;
  }
  const row = { asks, carriedFrom: carriedFrom(memory.main.steps) };
  memory.main = { ...memory.main, appended: [...memory.main.appended, row] };
};
const appendDropped = async (memory, $) => {
  const { dropped } = memory.main;
  const epoch = memory.session?.epoch;
  if (dropped.length === 0 || epoch === undefined)
    return;
  memory.main = { ...memory.main, dropped: [] };
  if (!await appendPush($, epoch, dropped)) {
    keepDropped(memory, dropped);
    return;
  }
  if (memory.session?.epoch !== epoch)
    return;
  appended(memory, $, epoch, dropped);
  queueReports(memory, dropped, "append");
};
const mainTurnStarted = async (memory, $) => {
  memory.main = { ...memory.main, running: true, steps: 0, appended: [] };
  await appendDropped(memory, $);
};
const mainTurnStepped = (memory) => {
  memory.main = { ...memory.main, steps: memory.main.steps + 1 };
};
const mainTurnCompleted = (memory, $) => {
  const { appended: rows, dropped, steps } = memory.main;
  memory.main = { ...memory.main, running: false, appended: [], dropped: [] };
  const epoch = memory.session?.epoch;
  if (epoch === undefined)
    return;
  const unread = rows.filter((row) => !isCarried(row, steps));
  catchUp(memory, $, epoch, merged([...dropped, ...unread.flatMap((row) => row.asks)]));
};
const appendToMain = async (memory, $, epoch, asks) => {
  markPushed(memory, asks);
  if (!await appendPush($, epoch, asks)) {
    unmarkPushed(memory, epoch, asks);
    return;
  }
  if (memory.session?.epoch !== epoch)
    return;
  appended(memory, $, epoch, asks);
  await reportDelivered(memory, $, epoch, asks, "append");
};

// packages/mod/src/push.ts
var FINISHED = new Set(["completed", "failed", "killed"]);
const newEventsByOwner = (memory, poll) => {
  const byOwner = new Map;
  for (const ask of poll.asks) {
    const events = ask.events.filter((event) => !memory.pushed.has(eventKey(ask.askId, event.cursor)));
    if (events.length === 0)
      continue;
    const entry = { askId: ask.askId, state: ask.state, cursor: ask.cursor, events };
    byOwner.set(ask.agent_id, [...byOwner.get(ask.agent_id) ?? [], entry]);
  }
  return byOwner;
};
const liveAgents = async ($) => {
  try {
    const agents = await $.agent.list();
    return agents.filter((agent) => !FINISHED.has(agent.status));
  } catch {
    debug($, "the agent list could not be read; no subagent is pushed to at this poll");
    return;
  }
};
const ownerOf = (agents, owner) => agents.find((agent) => agent.id === owner);
const byLiveAgent = (agents, owners) => {
  const byId = new Map;
  for (const [owner, asks] of owners) {
    const agent = ownerOf(agents, owner);
    if (agent === undefined)
      continue;
    byId.set(agent.id, { agent, asks: [...byId.get(agent.id)?.asks ?? [], ...asks] });
  }
  return [...byId.values()];
};
const isIdleTeammate = (agent) => agent.teammateId !== undefined && agent.status === "idle";
const pushToSubagent = async (memory, $, epoch, agentId, asks) => {
  const turn = subagentTurnAt(memory, agentId);
  markPushed(memory, asks);
  if (!await appendPush($, epoch, asks, agentId)) {
    unmarkPushed(memory, epoch, asks);
    return;
  }
  if (memory.session?.epoch === epoch)
    subagentAppended(memory, agentId, turn, asks);
};
const wakeTeammate = async (memory, $, epoch, agentId, asks) => {
  markPushed(memory, asks);
  if (await sendPush($, epoch, asks, agentId)) {
    if (memory.session?.epoch === epoch)
      await reportDelivered(memory, $, epoch, asks, "submit");
    return;
  }
  debugOnce(memory, $, "a message to an idle teammate was not delivered; its push is appended");
  await pushToSubagent(memory, $, epoch, agentId, asks);
};
const pushToMain = async (memory, $, epoch, asks) => {
  if (memory.main.running) {
    await appendToMain(memory, $, epoch, asks);
    return;
  }
  markPushed(memory, asks);
  submitPush(memory, $, epoch, asks, {
    dropped: (dropped) => keepDropped(memory, dropped),
    failed: (failed) => unmarkPushed(memory, epoch, failed)
  });
};
const pushPoll = async (memory, $, poll) => {
  const byOwner = newEventsByOwner(memory, poll);
  const main = byOwner.get(undefined);
  if (main !== undefined)
    await pushToMain(memory, $, poll.epoch, main);
  const subagents = [...byOwner].filter((owner) => owner[0] !== undefined);
  if (subagents.length === 0)
    return;
  const live = await liveAgents($);
  if (live === undefined)
    return;
  for (const { agent, asks } of byLiveAgent(live, subagents)) {
    if (isIdleTeammate(agent))
      await wakeTeammate(memory, $, poll.epoch, agent.id, asks);
    else
      await pushToSubagent(memory, $, poll.epoch, agent.id, asks);
  }
};

// packages/mod/src/teammates.ts
const nameOf = ({ name, teammateId = "" }) => {
  const at = teammateId.lastIndexOf("@");
  const fromAddress = (at < 0 ? teammateId : teammateId.slice(0, at)).trim();
  const given = name?.trim() || fromAddress;
  return Array.from(given).slice(0, TEAMMATE_NAME_MAX_CHARS).join("");
};
const lookUpTeammate = async (memory, $, agentId) => {
  if (memory.teammates.has(agentId))
    return;
  let agents;
  try {
    agents = await $.agent.list();
  } catch {
    debugOnce(memory, $, "the agent list could not be read; a turn report names no teammate");
    return;
  }
  const entry = agents.find((agent) => agent.id === agentId);
  if (entry === undefined)
    return;
  const name = entry.teammateId === undefined ? null : nameOf(entry);
  if (name !== "")
    memory.teammates.set(agentId, name);
};
const teammateNameOf = (memory, agentId) => {
  const name = memory.teammates.get(agentId);
  return typeof name === "string" ? name : undefined;
};

// packages/mod/src/turn-reports.ts
var ROUTE2 = LOCAL_API_ROUTES.modTurn.path;
var MAIN = "";
const bodyOf = (memory, agent, running) => {
  const teammate = agent === MAIN ? undefined : teammateNameOf(memory, agent);
  return {
    version: LOCAL_API_VERSION,
    ...agent === MAIN ? {} : { agent_id: agent },
    running,
    ...teammate === undefined ? {} : { teammate }
  };
};
const attempt = async (memory, $, agent, running) => {
  const session = memory.session;
  if (session === undefined)
    return false;
  const answer = await send(memory, $, session, {
    method: "POST",
    path: ROUTE2,
    body: bodyOf(memory, agent, running)
  });
  if (answer.kind === "refused")
    debug($, `POST ${ROUTE2} was refused with ${answer.status}`);
  return answer.kind === "refused" || answer.kind === "answered" && checks.ack(answer.body);
};
const queued = (memory, run) => {
  memory.turnReports = memory.turnReports.then(run, run);
  return memory.turnReports;
};
const turnChanged = (memory, $, agentId, running) => {
  const agent = agentId ?? MAIN;
  if (memory.turns.get(agent) === running)
    return;
  memory.turns.set(agent, running);
  memory.unsentTurns.delete(agent);
  const lookedUp = agent === MAIN ? undefined : lookUpTeammate(memory, $, agent);
  queued(memory, async () => {
    await lookedUp;
    if (memory.turns.get(agent) !== running)
      return;
    if (!await attempt(memory, $, agent, running))
      memory.unsentTurns.set(agent, running);
  });
};
const retryTurnReports = (memory, $) => queued(memory, async () => {
  const unsent = [...memory.unsentTurns];
  memory.unsentTurns.clear();
  for (const [agent, running] of unsent) {
    if (memory.turns.get(agent) === running)
      await attempt(memory, $, agent, running);
  }
});

// packages/mod/src/poll.ts
const start = async (memory, $) => {
  if (memory.starting || memory.location !== undefined)
    return;
  memory.starting = true;
  const location = await locate($);
  memory.starting = false;
  if (location === undefined) {
    debug($, "the Claude Code process could not be identified; push is off for this session");
    return;
  }
  memory.location = location;
  $.clock.every(POLL_INTERVAL_MS, () => tick(memory, $));
};
const sayHello = async (memory, $, session) => {
  if (memory.helloSaid)
    return;
  let version;
  try {
    ({ version } = await $.session.version());
  } catch {
    debugOnce(memory, $, "the Claude Code version could not be read; the hello waits a poll");
    return;
  }
  const answer = await send(memory, $, session, {
    method: "POST",
    path: LOCAL_API_ROUTES.modHello.path,
    body: { version: LOCAL_API_VERSION, client: { name: CLAUDE_CODE_CLIENT_NAME, version } }
  });
  if (answer.kind === "failed")
    return;
  memory.helloSaid = true;
  if (answer.kind === "refused") {
    debug($, `POST ${LOCAL_API_ROUTES.modHello.path} was refused with ${answer.status}`);
  }
};
const polled = async (memory, $, session) => {
  const route = LOCAL_API_ROUTES.poll.path;
  const answer = await send(memory, $, session, {
    method: "GET",
    path: pollPath(memory.continuation)
  });
  if (answer.kind === "refused") {
    debugOnce(memory, $, `GET ${route} was refused with ${answer.status}`);
  }
  if (answer.kind !== "answered")
    return;
  if (!checks.poll(answer.body)) {
    debugOnce(memory, $, `GET ${route} answered outside the local API's contract`);
    return;
  }
  const poll = answer.body;
  if (poll.epoch !== session.epoch)
    return;
  memory.continuation = poll.continuation;
  return poll;
};
var RECHECK_POLLS = 60000 / POLL_INTERVAL_MS;
const trusted = async (memory, $, location, session) => {
  const known = memory.session;
  const checked = memory.checkedAtPoll;
  const same = known?.pid === session.pid && known.epoch === session.epoch;
  if (same && checked !== undefined && memory.polls - checked < RECHECK_POLLS)
    return true;
  memory.checkedAtPoll = undefined;
  if (await isPrivate($, location)) {
    memory.checkedAtPoll = memory.polls;
    return true;
  }
  debugOnce(memory, $, "the session folder or file is not private to this user; push waits for one that is");
  return false;
};
const pollOnce = async (memory, $) => {
  const { location } = memory;
  if (location === undefined)
    return;
  const session = await readSession($, location);
  if (session === undefined || !await trusted(memory, $, location, session)) {
    clearPending(memory, $);
    return;
  }
  adopt(memory, session);
  await retryReports(memory, $, session.epoch);
  await retryTurnReports(memory, $);
  await sayHello(memory, $, session);
  const poll = await polled(memory, $, session);
  if (poll === undefined)
    return;
  await pushPoll(memory, $, poll);
  await showPending(memory, $, poll.pending);
};
const tick = async (memory, $) => {
  if (memory.polling)
    return;
  memory.polling = true;
  memory.polls += 1;
  try {
    await pollOnce(memory, $);
  } catch {
    debugOnce(memory, $, "a poll failed");
  } finally {
    memory.polling = false;
  }
};

// packages/mod/src/index.ts
function register(on) {
  const memory = createMemory();
  on("session.start", async ($, e, next) => {
    await start(memory, $);
    return next(e);
  });
  on("turn.start", async ($, e, next) => {
    turnChanged(memory, $, e.agentId, true);
    if (e.agentId === undefined)
      await mainTurnStarted(memory, $);
    else
      subagentTurnStarted(memory, e.agentId);
    return next(e);
  });
  on("turn.step", async function* (_$, e, next) {
    if (e.agentId === undefined)
      mainTurnStepped(memory);
    else
      subagentStepped(memory, e.agentId);
    return yield* next(e);
  });
  on("turn.complete", async ($, e, next) => {
    turnChanged(memory, $, e.agentId, false);
    if (e.agentId === undefined)
      mainTurnCompleted(memory, $);
    else
      subagentTurnCompleted(memory, e.agentId);
    return next(e);
  });
  on("ui.render", { component: "AbovePrompt" }, ($, e, next) => drawBand(memory, $, e, next));
}
export {
  register
};
