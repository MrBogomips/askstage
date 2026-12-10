#!/bin/sh
# Creates or updates the backlog labels of MrBogomips/askstage (the askstage-issues skill).
# Idempotent: run it again after adding a label there. Needs gh, authenticated.
set -eu
REPO=${REPO:-MrBogomips/askstage}

label() {
  gh label create "$1" --repo "$REPO" --color "$2" --description "$3" --force
}

label type:defect   D73A4A "Behaviour that differs from the binding documents or the PO's intent"
label type:feature  0E8A16 "A capability wanted"
label type:feedback C5DEF5 "A [feedback] Issue from the shell"
label type:question D876E3 "A decision that belongs to the PO"
label type:chore    FEF2C0 "Maintenance, tooling, documents, the harness"
label sev:H         B60205 "A wrong or lost answer, a security hole, data loss"
label sev:M         FBCA04 "A requirement not met"
label sev:L         E4E669 "Wording, records, minor gaps"
label source:user   1D76DB "Posted by a user, usually from the shell's Help menu"
label source:po     5319E7 "Asked by the PO"
label source:review 006B75 "Found by a review or during other work"
label needs-po      FF7619 "Waiting for a PO decision"
label in-progress   0052CC "A branch is working on it"
label ready-for-po  0E8A16 "Ready for the PO's merge: CI green, no review finding of M or higher open"
label area:shell        BFDADC "Layout, question list, page frame, answers drawer, closing"
label area:page-contract BFDADC "The ask, the message bridge, page serving"
label area:chat         BFDADC "Chat, change requests, the agent's activity"
label area:look         BFDADC "Themes, tokens, brand screens, motion"
label area:feedback     BFDADC "Help menu, the drafted Issue, session pictures"
label area:session      BFDADC "Session process, event log, MCP tools"
label area:hooks-mod    BFDADC "Hooks and the mod"
label area:security     BFDADC "Token, Host and Origin checks, LAN access"
label area:agent-skill  BFDADC "The plugin's skill and example pages"
label area:ci           BFDADC "CI workflows"
label area:release      BFDADC "Release workflow and packaging"
label area:docs         BFDADC "Binding documents and user notes"
label area:harness      BFDADC "Agents, skills and instruction files"
