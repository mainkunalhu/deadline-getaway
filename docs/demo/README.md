# DEADLINE social demo

[Watch / download the MP4](deadline-social-vertical.mp4) · [Animated README preview](deadline-preview.gif) · [Poster](poster.jpg)

The upload file is `deadline-social-vertical.mp4`: 1080 × 1920, 9:16, 24 seconds, 30 fps, H.264 video and AAC stereo audio at 48 kHz. It includes captions and an original synthesized music bed. The MP4 is prepared for streaming with its metadata at the beginning of the file.

| Time | Gameplay |
| --- | --- |
| 00:00–00:04 | Dusk driving, roof-gun fire, a three-cruiser pursuit and an upgrade choice |
| 00:04–00:08 | Wave 02 — Interceptors announcement and upgraded firepower |
| 00:08–00:16 | Daytime coastal drive past surf, fishing piers and the lighthouse |
| 00:16–00:24 | Night driving through Copperline, lights and another police chase |

This is a gameplay montage. Development tools stage each shot's starting position and fixed lighting; driving, pursuit, bullets, collisions, effects and HUD come from the real simulation. The first wave is cleared through combat before the upgrade starts Wave 02. Capture advances the game's animation loop exactly 1/30 second per frame to avoid rendering stalls in the export.

The soundtrack is generated locally by `scripts/record-demo.mjs`: a 120 BPM E-minor synth pattern with bass, arpeggio, kick, snare and hats. It uses no third-party recordings. The GIF is a silent 13-second highlights loop, reduced to 324 × 576 at 6 fps for the README.

## Re-record

Install Bun, Playwright Chromium and `ffmpeg`, then start the development server:

```sh
bun install
bunx playwright install chromium
bun run dev -- --port 4173 --strictPort
```

In a second terminal:

```sh
bun run demo:record
```

Outputs replace the MP4, GIF and poster in this directory. Raw frames, the synthesized WAV and capture evidence stay in the ignored `artifacts/demo-recording/` directory. `DEADLINE_URL` can select a different local development server. `bun run demo:record --preview` captures framing samples without encoding, and `bun run demo:record --encode-only` rebuilds exports from existing captured frames.
