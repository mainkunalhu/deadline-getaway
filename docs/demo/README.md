# DEADLINE gameplay video

[Watch / download the MP4](deadline-gameplay.mp4) · [Animated README preview](deadline-preview.gif) · [Poster](poster.jpg)

The upload file is `deadline-gameplay.mp4`: 43.2 seconds, 1920 × 1080, 16:9, 30 fps, H.264 video. It is silent, with **no audio stream**. The MP4 is prepared for streaming with its metadata at the beginning of the file.

The world fills the entire landscape frame. Only the game's normal HUD and upgrade screen appear; there are no added title bars, captions, borders, colored backgrounds or end cards.

This is one continuous run, recorded from a rehearsed sequence of real keyboard events. The driver turns through different streets, makes lane corrections, releases the keys to brake, fires when police approach, briefly drifts and boosts, then reaches the waterfront and turns back toward the city. Three waves clear through normal combat, and the recorder presses `1` after showing each genuine upgrade choice for one second. The take ends in Wave 04, with 20 police units defeated. Police, pickups, damage, resources and the day/night cycle all follow the normal game rules.

The recorder uses the development debug handle only to read the run state. It does not steer toward waypoints, replace simulation methods, teleport cars, stage enemies or refill resources. The animation loop and HUD animations advance on the capture clock so slow rendering cannot create pauses in the export. The GIF is a continuous 10-second excerpt at 640 × 360 and 8 fps.

## Re-record

Install Bun, Playwright Chromium, `ffmpeg` and `ffprobe`, then start the development server:

```sh
bun install
bunx playwright install chromium
bun run dev -- --port 4173 --strictPort
```

In a second terminal:

```sh
bun run demo:record
```

Outputs replace the MP4, GIF and poster in this directory. Raw frames, input logs, run samples and export metadata stay in the ignored `artifacts/demo-gameplay/` directory. `DEADLINE_URL` can select a different local development server. `bun run demo:record --preview` rehearses the full take and saves framing samples without encoding; `bun run demo:record --encode-only` rebuilds exports from the saved frames.

The script verifies that the game fills the viewport, the opening wave clears naturally, the browser reports no errors, and the finished MP4 contains exactly one 1920 × 1080 video stream at 30 fps with the expected frame count and no audio.
