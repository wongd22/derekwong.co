# Live studio

Court-side recording desk at `/studio` on derekwong.co. It captures a camera and microphone, composites a ScoreLab or same-origin overlay onto a 1920×1080 canvas, and records that program to a local file.

It is a Phase 1 prototype for replacing the core PRISM Live Studio loop used around ScoreLab games. It is not a multi-guest switcher, not a highlight editor, and not a ScoreLab admin tool. The public TV scoreboard demo on another branch is a separate page and is not this studio.

Open `/studio` on HTTPS or localhost. Camera, microphone, and Wake Lock refuse to run on plain HTTP.

## Frontend architecture

The site is a Vite and React single page app. `src/App.jsx` mounts two studio routes:

- `/studio` is the operator desk (`src/pages/Studio.jsx`)
- `/studio/overlay` is a same-origin scoreboard page the desk can still load as a web overlay (`src/pages/StudioOverlay.jsx`)

`vercel.json` rewrites `/studio` and `/studio/*` to `index.html`, so a refresh still opens the app. The homepage hub is unchanged. Other tools keep their own routes and gates.

Styles live in `src/styles/studio.css` and apply under `.studio-shell` and `.studio-overlay-page`. Type is Manrope. The desk is a dark control surface so the program picture stays readable on a laptop or a mounted tablet. The Web page overlay controls sit at the top of the desk, above the program preview. On a phone the preview stacks above the camera and audio controls. The desktop layout keeps the program monitor on the left and the operator panels on the right.

The program picture is an HTML canvas, always 1920×1080. A hidden `<video>` plays the camera. `src/lib/canvasCompositor.js` draws that video, then the web-page overlay, on a `requestAnimationFrame` loop. Overlay values live in a ref. The draw loop does not call React `setState`. Cover and contain keep the camera aspect ratio. The UI reports the negotiated camera size and frame rate from `track.getSettings()`.

The desk no longer draws a manual native scoreboard. Score, clock, and team names come from the loaded overlay page.

Module boundaries follow the Phase 1 PRD, adapted to this repo:

| File | Role |
| --- | --- |
| `src/hooks/useMediaDevices.js` | `getUserMedia`, device lists, 720p / 1080p / 4K, 30 / 60 fps |
| `src/hooks/useRecorder.js` | `MediaRecorder`, 4 s timeslices, `match_${startUnixMs}` download |
| `src/lib/canvasCompositor.js` | 1080p draw loop |
| `src/lib/overlayPage.js` | Same-origin and proxied overlay rasterize |
| `src/lib/audioMixer.js` | Web Audio mix, mute, level |
| `src/pages/Studio.jsx` | Operator UI |

### Web page overlay

The desk takes an overlay URL, loads it in a hidden 1920×1080 iframe, and composites that page into the program canvas. The default URL is the ScoreLab live-match embed. **Load page** opens the URL. **Hide page overlay** removes it from the program without unloading the camera. There is no separate overlay preview. The program canvas is the picture that matters.

**Overlay zoom** enlarges that painted page on the program canvas, including the recording. The slider, minus, and plus buttons run from 100% to 200% in 5% steps. The default is 100%, which is the previous size. Zoom is anchored to the bottom center of the frame, so the ScoreLab bar grows upward and stays on screen instead of sliding off the bottom.

The desk waits until the overlay page is styled and the ScoreLab loading screen is gone before painting it. A white loading frame, or an unstyled text paint, is not drawn onto the program. The last good bar stays on the canvas, including while a recording is running.

Browsers will not let a page read pixels from a cross-origin iframe, and `canvas.drawImage` cannot take an iframe. A preview iframe sitting on top of the canvas would not be in the recording. The studio therefore paints only what it can read into the canvas that `captureStream` records and sends.

**Same-origin pages** (`https://derekwong.co/...`, preview hosts of this site, and localhost) can be read after they load. The desk rasterizes the iframe document with `html2canvas` about every 280 ms, keeps the last bitmap, and draws that bitmap onto the program canvas every frame. Transparent backgrounds stay transparent, so the camera shows through. This path needs no extra permission. It reconstructs the DOM rather than taking a GPU screenshot, so unusual CSS, video inside the overlay page, or canvas inside the overlay page can differ from the live iframe.

**ScoreLab overlay pages** such as `https://www.scorelab.tech/embed/components/live-match?...` are cross-origin, so the browser will not let the studio read that iframe. The desk loads them through a same-origin proxy instead: `/api/studio/overlay-frame` fetches the ScoreLab HTML, and `/api/studio/overlay-asset` forwards the embed's `/_next`, `/api`, and worker requests to `www.scorelab.tech`. The iframe document is then same-origin, so the same `html2canvas` path paints the live ScoreLab bar onto the program canvas. This works on a phone. It does not need tab capture. The ScoreLab embed background is transparent, so the camera stays visible behind the bar. The proxy allowlists only `scorelab.tech` and `www.scorelab.tech`. It is not an open proxy.

ScoreLab's HTML includes a hidden Google Tag Manager `<noscript>` fallback. A normal browser does not show that fallback. `html2canvas` does paint it, which put garbled `googletagmanager` text in the top-left of the program. The proxy strips those `<noscript>` nodes, and the rasterizer ignores them, so the recording keeps the bottom score bar and drops that text.

Other cross-origin pages cannot be painted onto the program canvas. Many sites also send `X-Frame-Options` or `frame-ancestors` and refuse to load in the iframe.

### Audio and recording

Microphone audio, and an optional secondary audio file, run through Web Audio. Mute sets the mix gain to zero and leaves the recording clock running. A meter shows the live level.

Recording takes `canvas.captureStream(fps)` plus the mixed audio. `MediaRecorder` prefers MP4 when the browser supports it, then `video/webm;codecs=vp9,opus`, then VP8. The active type is shown on the desk. Chunks flush every 4 seconds. `streamStartTimestamp = Date.now()` is taken when `MediaRecorder.start()` is called, and the download name is `match_${startUnixMs}.mp4` or `.webm`. Overlay pixels are already on the canvas, so they are in the file.

The desk records locally. It does not send the program to YouTube Live.

While recording, the page asks for a screen Wake Lock and re-requests it when the tab is visible again. Closing or refreshing the tab during a recording triggers the browser leave confirmation. The header shows **Recording** only while a recording is active.

## Data layer

There is no studio database, no login, and no cloud bucket. Phase 1 keeps the match on the device.

| What | Where it lives |
| --- | --- |
| Camera and mic | Browser media tracks for this tab |
| Overlay page | Whatever that page itself stores. The studio does not save it |
| ScoreLab overlay HTML and assets | Fetched by `/api/studio/overlay-frame` and `/api/studio/overlay-asset` for the current request. Nothing is stored |
| Recording | A file download on the operator device |
| Wake Lock | Browser, while recording |

Nothing is written to Firebase, Notion, or Vercel Blob. A refresh clears the desk, except for the downloaded recording.

## Try it

1. Open `/studio` on the Vercel preview or on localhost.
2. Press **Start camera** and allow camera and microphone.
3. Confirm the preview is the 1920×1080 canvas.
4. Leave the ScoreLab URL loaded, or paste another same-origin path such as `/place` or `/studio/overlay`. The page overlay should appear on the program canvas. The top-left corner should stay clear. The overlay controls are above the preview, and there is no overlay preview stage.
5. Raise **Overlay zoom** above 100%. The ScoreLab bar and its words should get larger on the program canvas and stay anchored to the bottom.
6. Record a few seconds, stop, and play `match_*.webm` or `match_*.mp4`. The ScoreLab bar should be in the file at the chosen zoom, with no Tag Manager text in the corner. The recording should not keep a white ScoreLab loading screen or unstyled team names down the left side.

`npm test` covers canvas fit, overlay zoom, overlay raster checks, clock math, recorder filenames, overlay URL origin checks, ScoreLab HTML rewriting, and a mocked WHIP handshake.
