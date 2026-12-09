# Issue #92: show the saved session picture in the file manager

These notes say what the feedback dialog offers once a session picture is saved. The docsite is written from them.

## What a user can do

- **Find the picture without searching for it.** After "Continue on GitHub ↗" saves the picture, the dialog says where it is, and beside that line:
  - on macOS, "Show in Finder" opens Finder with the picture selected;
  - on Linux with a desktop, "Open its folder" opens `.askstage/media/` in the file manager.
  Drag the picture from there onto the GitHub Issue. The control is dimmed for one second after it appears, and a press in that second does nothing: it can stand where "Continue on GitHub ↗" was, and a second press meant for Continue should not open the file manager.

## When the control is not there

- Over the local network there is no Capture, so there is no picture to show.
- On Linux without a desktop opener (`xdg-open`), and under WSL, the control is absent; the dialog still names the file.
- A picture removed or replaced in the dialog has no control: only the one the session saved for the Issue.

## What can go wrong

- **"The folder could not be opened."** The file manager did not start. The picture is still at the path the dialog names; open it by hand. Try again a second later: one opening runs at a time.
- **The same words when the file is gone.** If you delete or replace the saved file by hand, or restart the session, the control cannot show it and says the same; AskStage shows only a picture it saved itself in this session.
