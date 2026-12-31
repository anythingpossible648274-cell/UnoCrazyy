# UNO Royale

A sleek, real-time **5-player multiplayer UNO** web game featuring a velvet-emerald tabletop UI, tactile glossy vector cards, 60fps flying-card animations, and procedural Web Audio sound effects (zero external audio files).

## Features

- **5-Player Live Multiplayer** — Play with 2 to 5 players at a time around an elliptical tabletop lounge.
- **Create & Join Rooms** — Generate a 6-character room code, share one-click `?room=CODE` invite links, or browse open public tables.
- **Smart AI Bots** — Fill empty seats with bots anytime to test or play a full 5-player table immediately.
- **House Rules (Host Controlled)**
  - Stackable `+2` and `Wild +4` penalties
  - Optional *Draw Until Playable*
  - Configurable turn timer (20s / 25s / 35s / 45s)
  - Public or Private room visibility
- **Authentic UNO Gameplay**
  - Full 108-card deck with server-authoritative anti-cheat state (players only receive their own hand)
  - Smooth reconnect support via session tokens
  - **UNO!** call button + **CATCH!** (+2 penalty) when someone forgets
  - Scoreboard, round podium, and instant rematch
- **Premium UI & Animations**
  - Flying-card deal & play arcs, reverse orbit ring pulse, Wild color wave, impact stamps (`SKIPPED!`, `REVERSE!`, `+4!`, `UNO!`, `CAUGHT!`), screen shake, and confetti burst
  - Responsive layout from desktop widescreen to mobile portrait
- **Procedural Web Audio Sound Effects**
  - Synthesized card flicks, felt snaps, skip buzz, reverse whoosh, Wild sparkle chord, UNO fanfare, catch riff, turn chimes, timer ticks, and victory fanfare — with mute toggle

## Getting Started

```bash
npm install
npm start
```

Open `http://localhost:8080` in your browser. Open multiple tabs (or share the URL/room code) to test live multiplayer.

## Keyboard Shortcuts

- `Space` — Draw card on your turn
- `U` — Call **UNO!** (with 1–2 cards left)
- `Esc` — Close popups

## Project Structure

```
uno-royale/
├── server.js            # Express + WebSocket multiplayer room server
├── game/
│   └── unoEngine.js     # Authoritative 5-player UNO game engine & bot AI
└── public/
    ├── index.html       # Lounge, waiting room, game table, and modals
    ├── css/styles.css   # Tabletop design system, glossy cards, animations
    └── js/
        ├── app.js       # Client controller, seating, FX, interactions
        ├── audio.js     # Procedural Web Audio API sound engine
        ├── cards.js     # Vector card & emblem renderer
        ├── confetti.js  # Victory canvas confetti burst
        └── network.js   # WebSocket client with auto-reconnect
```

## License

MIT
