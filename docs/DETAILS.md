# How it works

A pixel character that acts out a voice call with Claude. Claude's desktop app holds the conversation, in the voice you pick there; she shows what is going on.

## Use it

Press **Ctrl+Alt+T** (or double-click *Talk to Tasha* on the desktop). It starts her server, opens her window and presses **Talk to Claude** in the companion's own session. Press it again to end the call and close her; the server then stops by itself.

- Every call goes to the same session, the one linked in `bridge/session.txt`, so the conversation carries on. The script opens it wherever the app happens to be. `session.txt` is yours alone and not in git: copy `bridge/session.example.txt` to it and paste your link. To use another session, change the link; it should be a session in this folder, for the work animations.
- Set it up, or change the keys: `powershell -ExecutionPolicy Bypass -File bridge\install-hotkey.ps1 -Keys "Ctrl+Alt+T"`.
- `bridge/toggle.ps1` finds the app's buttons by name ("Talk to Claude", "End call"), so a renamed button or a non-English app needs a change there. Its log is `%TEMP%\companion-toggle.log`.
- By hand: `node bridge/server.mjs`, then open http://localhost:5189.

During a call, move the mouse over her for **Mute** and **End call**. Without a call, the button there starts one.

| Shortcut | In her window | Anywhere, while she is open |
|---|---|---|
| Mute, unmute | M | Ctrl+Alt+M |
| End the call | E | Ctrl+Alt+E |
| Start a call | S | Ctrl+Alt+T |
| Hide file names | H | |

`bridge/call.ps1` presses the Claude app's own buttons. If it can't find the mute button, she switches the app's microphone off in Windows instead, and back on when the call ends or her server stops.

## Without a window

`desktop/` is a small Electron app that shows her without her room:

- **Pet**, the default: she sits on the taskbar, above your other windows. Drag her anywhere, on any screen; she drops back onto the taskbar. Click her for a wave. Her bubble goes to the side with more room, and clicks beside her go through to what is behind. She steps out while an app fills her screen, such as a video, game or presentation, so a question from Claude waits until you leave it.
- **Peek**: she stays off the right edge of the main screen and leans in for calls, questions and finished tasks.

Install it once with `npm install` in `desktop/` (about 370 MB). Start it with `npm start` there. Right-click her, or the tray icon, to switch views, change her size, have her start with Windows, or go back to the window. **Ctrl+Alt+T** opens the view you used last. Without Electron it opens the window. In both views she hops, instead of coming up to the glass, when she has waited a while for your OK.

She follows two things:

- **Sound**, from Windows' own per-app volume meters (`bridge/AudioMeter.cs`). They show how loud the Claude app is and whether it has the microphone open. Nothing is recorded.
- **Work**, from the Claude Code hooks in `.claude/settings.json`: what it is doing, permission requests, finished or failed.

What she tells you:

- **What Claude is doing**: "reading stage.js", "running the tests", "searching the code".
- **When it needs your OK**: the lamp turns amber and she says what for. After 15 seconds she knocks, after 45 she comes right up to the glass, and after 4 minutes she lets it be. The window title says so too. She stops the moment you answer; for commands she knows because the shell starts (`bridge/AudioMeter.cs`).
- **When a task is finished**: a note with the files changed and the time taken. It stays on the wall until the next task.

**Privacy.** `bridge/describe.mjs` decides what may be shown: file names without their folders, website names, and Claude's one-line description of a command. The command itself, file contents, prompts and replies are dropped at once. Names stay in memory on this PC; nothing is saved or sent. Press **H** in her window to hide them when you share your screen.

A call in the Chat tab works too, but only by sound: hooks exist only in Code sessions opened in this folder.
`bridge/conductor.mjs` turns both into her states. Test it with `node --test bridge/conductor.test.mjs bridge/describe.test.mjs`.
Settings: `COMPANION_PORT` (also change the address in `.claude/settings.json`), `COMPANION_APP` (process to follow, default `Claude`).

## Animations

A pixel companion for a voice conversation with Claude: 12 states, 4 frames each, 64x80 px.

| State | Shown when |
|---|---|
| greeting | the session starts (`system/init`, first time only) |
| idle, sleeping | nothing is happening; asleep after 90 s |
| listening | the microphone is open: `listen(true)` |
| thinking | Claude is thinking or waiting for the model |
| reading | Claude uses a read, search or fetch tool |
| working | Claude uses any other tool (Bash, Edit, ...) |
| asking | Claude needs permission (`control_request: can_use_tool`) |
| talking | speech is playing: `speak(true)`; explaining is one of her gestures |
| success, error | the turn ends (`result`), or a tool is denied |

- Gestures: `ACTS` in `public/companion.js` lists what she may do in each state, how long and how often. The 18 extra poses are in `public/sprites/poses-rose-hoodie.png`, made by `tools/poses.py`. An outfit without its own poses sheet uses fewer gestures.
- Coffee: every 25 to 55 seconds she may take a sip while idle, thinking or working (`SIP` in `public/companion.js`, poses added by `tools/sip.py`). Listening, talking or a question ends it at once. A new outfit needs its own sip poses in `tools/sip.py`; without them she just skips it.
- Outfits: `OUTFITS` in `public/companion.js` lists them; the default is the rose hoodie. `live.html?outfit=plum` shows the original top. To add one: have Gemini dress `art/source/poses-for-outfit.png`, save it as `art/source/poses-<name>.png`, run `python tools/dress.py <name>` and add it to `OUTFITS`.
- `public/companion.js`: which state she is in, and the event mapping. Usage is at the top of the file.
- `public/stage.js`: how it looks. The lo-fi room with rain, steam and lamp (`paintRoom`), her head, hair and breathing (`move`, `shade`), and one small cue per state (`FX`).
- `public/sprites/room.png`: the room, 176x99 px, made from `art/source/room.png` (Gemini) by `tools/build_room.py`.
- `public/sprites/companion.png`: the atlas, one row per state in the order of `STATES`.
- `public/index.html`: preview. Run `python -m http.server 5188 -d public` and open http://localhost:5188.
- `art/source/`: the three Gemini sheets and the references. Rebuild the atlases with `python tools/build_sprites.py`, then `python tools/dress.py rose-hoodie`, then `python tools/sip.py`, then `python tools/poses.py` (needs Pillow and NumPy).
