<p align="center"><img src="docs/wordmark.png" width="328" alt="Tasha"></p>

<p align="center">A pixel art companion who acts out your voice calls with Claude.</p>

<p align="center"><img src="docs/preview.gif" width="720" alt="Tasha sitting on the taskbar beside a code editor. She says what Claude is doing, asks for your OK, dances when a task is done, strokes her cat, blows bubbles, throws a paper plane, is picked up and carried to the other side, gets dizzy, and falls asleep"></p>

Claude's desktop app does the talking. Tasha sits on your taskbar and acts it out: she nods while you speak, thinks, talks with her hands, and sips her coffee in between. When nothing is going on she finds something to do: music, a cookie, her cat, a paper plane, or a nap.

She is useful too. She says what Claude is working on, hops when it needs your OK, and holds up a note when a task is done. File names stay on your PC.

## Start

You need Windows, [Node.js](https://nodejs.org), and the Claude desktop app with **Talk to Claude** in its Code tab.

1. Clone this repo, then run `npm install` in its `desktop` folder (about 370 MB, mostly Electron).
2. Connect her to Claude Code: `node bridge/hooks.mjs install`. This adds her to your global Claude settings, so she follows all your projects. `remove` takes her out again.
3. Add the shortcut:

   ```powershell
   powershell -ExecutionPolicy Bypass -File bridge\install-hotkey.ps1
   ```

| | |
|---|---|
| **Ctrl+Alt+T** | start a call in the session you used last, and again to end it |
| **Ctrl+Alt+M**, **Ctrl+Alt+E** | mute, end the call |
| Drag her | put her anywhere on the taskbar, on any screen; she faces the middle |
| Click her | say hello |
| Hover over her | mute and end call buttons |
| Right-click her | size, hide file names, start with Windows, close |

## How it works

| Part | What it does |
|---|---|
| `bridge/` | Reads how loud the Claude app is and what Claude Code is doing, and picks her state. No audio is recorded, nothing leaves your PC. |
| `desktop/` | The see-through window she sits in (Electron). |
| `public/` | Draws her and her movement on a canvas. No dependencies. |
| `tools/` | Turns the source art into sprites (Python, Pillow, NumPy). |

To see all her animations, run `node bridge/server.mjs` and open http://localhost:5189. More in [docs/DETAILS.md](docs/DETAILS.md). The art was drawn with Gemini, then reduced to true pixels and animated in code.
