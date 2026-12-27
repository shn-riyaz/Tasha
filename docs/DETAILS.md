# How it works

A pixel character that acts out a voice call with Claude. Claude's desktop app holds the conversation, in the voice you pick there; she shows what is going on.

## Use it

Press **Ctrl+Alt+T** (or double-click *Talk to Tasha* on the desktop). It starts her server, brings her up on the desktop and presses **Talk to Claude** in the session you used last. Press it again to end the call; she stays where she is.

- The call goes to the Code session on screen. If none is, the script opens the one you looked at most recently, which the Claude app notes in its own session files. It reads only that time, the id, and whether the session is archived.
- Set it up, or change the keys: `powershell -ExecutionPolicy Bypass -File bridge\install-hotkey.ps1 -Keys "Ctrl+Alt+T"`.
- `bridge/toggle.ps1` finds the app's buttons by name ("Talk to Claude", "End call"), so a renamed button or a non-English app needs a change there. Its log is `%TEMP%\companion-toggle.log`.

During a call, move the mouse over her for **Mute** and **End call**. Without a call, the button there starts one.

| Shortcut | Anywhere, while she is running |
|---|---|
| Start a call, or end it | Ctrl+Alt+T |
| Mute, unmute | Ctrl+Alt+M |
| End the call | Ctrl+Alt+E |

`bridge/call.ps1` presses the Claude app's own buttons. If it can't find the mute button, she switches the app's microphone off in Windows instead, and back on when the call ends or her server stops.

## On the desktop

`desktop/` is a small Electron app that shows her on the taskbar, above your other windows. **Ctrl+Alt+T** starts it, or `npm start` in that folder.

- Drag her anywhere, on any screen; she puffs her cheeks while you carry her and drops back onto the taskbar. Shake her, or let her fall from high up, and she gets dizzy. Click her for a wave; keep clicking and she gets shy. Clicks beside her go through to what is behind.
- On the right half of the screen she is mirrored, so she and her bubble face the middle. Words stay readable.
- She steps out while an app fills her screen, such as a video, game or presentation, so a question from Claude waits until you leave it.
- Right-click her, or her tray icon, for size, hiding file names, starting with Windows, and closing. Pointing at the tray icon tells you if Claude needs your OK.

She follows two things:

- **Sound**, from Windows' own per-app volume meters (`bridge/AudioMeter.cs`). They show how loud the Claude app is and whether it has the microphone open. Nothing is recorded.
- **Work**, from Claude Code hooks in your global settings (`node bridge/hooks.mjs install`, or `remove`), so it covers every project: what it is doing, permission requests, finished or failed.

What she tells you:

- **What Claude is doing**: "reading stage.js", "running the tests", "searching the code".
- **When it needs your OK**: she raises her hand and says what for. After 15 seconds she starts to hop, after 45 she hops higher, and after 4 minutes she lets it be. Her tray icon says so too. She stops the moment you answer; for commands she knows because the shell starts (`bridge/AudioMeter.cs`).
- **When a task is finished**: a note with the files changed and the time taken. It stays beside her until the next task.

**Privacy.** `bridge/describe.mjs` decides what may be shown: file names without their folders, website names, and Claude's one-line description of a command. The command itself, file contents, prompts and replies are dropped at once. Names stay in memory on this PC; nothing is saved or sent. Right-click her to hide them when you share your screen.

A call in the Chat tab works too, but only by sound: hooks exist only in Code sessions. With several sessions at work she shows the one that did something last, and asks their questions one after the other. While Claude works she carries on through background noise; a second and a half of clear speech turns her to you.
`bridge/conductor.mjs` turns both into her states. Test it with `node --test bridge/*.test.mjs`.
Settings: `COMPANION_PORT` (then run `hooks.mjs install` again), `COMPANION_APP` (process to follow, default `Claude`).

## Animations

A pixel companion for a voice conversation with Claude: 12 states, 4 frames each, 64x80 px.

| State | Shown when |
|---|---|
| greeting | the session starts (`system/init`, first time only) |
| idle, sleeping | nothing is happening; asleep after 4 minutes on the desktop, 90 s in the preview |
| listening | the microphone is open: `listen(true)` |
| thinking | Claude is thinking or waiting for the model |
| reading | Claude uses a read, search or fetch tool |
| working | Claude uses any other tool (Bash, Edit, ...) |
| asking | Claude needs permission (`control_request: can_use_tool`) |
| talking | speech is playing: `speak(true)`; explaining is one of her gestures |
| success, error | the turn ends (`result`), or a tool is denied |

- Gestures: `ACTS` in `public/companion.js` lists what she may do in each state, how long and how often. `ROUTINES` are gestures with several steps, such as putting on headphones and dancing. What floats around her (notes, bubbles, hearts) is `WITH` in `public/stage.js`. The 36 extra poses are in `public/sprites/poses-rose-hoodie.png`, made by `tools/poses.py`. An outfit without its own poses sheet uses fewer gestures.
- Coffee: every 25 to 55 seconds she may take a sip while idle, thinking or working (`SIP` in `public/companion.js`, poses added by `tools/sip.py`). Listening, talking or a question ends it at once. A new outfit needs its own sip poses in `tools/sip.py`; without them she just skips it.
- Outfits: `OUTFITS` in `public/companion.js` lists them; the default is the rose hoodie. `pet.html?outfit=plum` shows the original top. To add one: have Gemini dress `art/source/poses-for-outfit.png`, save it as `art/source/poses-<name>.png`, run `python tools/dress.py <name>` and add it to `OUTFITS`.
- `public/companion.js`: which state she is in, and the event mapping. Usage is at the top of the file.
- `public/stage.js`: how it looks. Her head, hair and breathing (`move`, `shade`), and one small cue per state (`FX`). The lo-fi room (`paintRoom`) is only the backdrop of the preview page.
- `public/pet.html`, `pet.js`, `live.js`: the page the desktop app shows, its mouse handling, and the link to the server.
- `public/sprites/room.png`: that backdrop, 176x99 px, made from `art/source/room.png` (Gemini) by `tools/build_room.py`.
- `public/sprites/companion.png`: the atlas, one row per state in the order of `STATES`.
- `public/index.html`: a preview of all her animations. Open http://localhost:5189 while she is running.
- `art/source/`: the three Gemini sheets and the references. Rebuild the atlases with `python tools/build_sprites.py`, then `python tools/dress.py rose-hoodie`, then `python tools/sip.py`, then `python tools/poses.py` (needs Pillow and NumPy).
