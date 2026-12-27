<p align="center"><img src="docs/logo.png" width="300" alt="Tasha, a pixel art girl in a rose hoodie, above her name"></p>

<p align="center">A pixel art companion who acts out your voice calls with Claude.</p>

<p align="center"><img src="docs/preview.gif" width="704" alt="Tasha at her desk on a rainy night: waving, listening, thinking, typing, talking with her hands, cheering, writing, sipping coffee and stretching"></p>

Claude's desktop app does the talking. Tasha sits in her lo-fi study room and shows what is going on: she nods while you speak, thinks, types, reads, asks for permission, talks back, and sips her coffee in between.

## Start

You need Windows, [Node.js](https://nodejs.org), Chrome or Edge, and the Claude desktop app with **Talk to Claude** in its Code tab.

1. Clone this repo and open the folder as a Code session in the Claude app.
2. Copy `bridge/session.example.txt` to `bridge/session.txt` and paste that session's link into it. Ask Claude in the session for "the link that opens this session".
3. Add the shortcut:

   ```powershell
   powershell -ExecutionPolicy Bypass -File bridge\install-hotkey.ps1
   ```

Press **Ctrl+Alt+T** to start a call, and again to end it.

Just want to see her? Run `node bridge/server.mjs` and open http://localhost:5189/index.html.

## How it works

| Part | What it does |
|---|---|
| `bridge/` | Reads how loud the Claude app is and what Claude Code is doing, and picks her state. No audio is recorded. |
| `public/` | Draws her, her room and her movement on a canvas. No dependencies. |
| `tools/` | Turns the source art into sprites (Python, Pillow, NumPy). |

More in [docs/DETAILS.md](docs/DETAILS.md). The art was drawn with Gemini, then reduced to true pixels and animated in code.
