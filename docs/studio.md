# Live studio

Court-side recording and streaming desk at `/studio` on derekwong.co. It captures a camera and microphone, composites overlays onto a 1920×1080 canvas, records that program to a local file, and can push the same program to a WHIP relay.

It is a Phase 1 prototype for replacing the core PRISM Live Studio loop used around ScoreLab games. It is not a multi-guest switcher, not a highlight editor, and not a ScoreLab admin tool. The public TV scoreboard demo on another branch is a separate page and is not this studio.

Open `/studio` on HTTPS or localhost. Camera, microphone, Wake Lock, and tab capture all refuse to run on plain HTTP.

## Frontend architecture

The site is a Vite and React single page app. `src/App.jsx` mounts two studio routes:

- `/studio` is the operator desk (`src/pages/Studio.jsx`)
- `/studio/overlay` is a same-origin scoreboard page the desk can load as a web overlay (`src/pages/StudioOverlay.jsx`)

`vercel.json` rewrites `/studio` and `/studio/*` to `index.html`, so a refresh still opens the app. The homepage hub is unchanged. Other tools keep their own routes and gates.

Styles live in `src/styles/studio.css` and apply under `.studio-shell` and `.studio-overlay-page`. Type is Manrope. The desk is a dark control surface so the program picture stays readable on a laptop or a mounted tablet. On a phone the preview stacks above the controls. Score buttons stay large enough to tap. The desktop layout keeps the program monitor on the left and the operator panels on the right.

The program picture is an HTML canvas, always 1920×1080. A hidden `<video>` plays the camera. `src/lib/canvasCompositor.js` draws that video, then the web-page overlay, then the native scoreboard, on a `requestAnimationFrame` loop. Overlay values live in a ref. The draw loop does not call React `setState`. Cover and contain keep the camera aspect ratio. The UI reports the negotiated camera size and frame rate from `track.getSettings()`.

Module boundaries follow the Phase 1 PRD, adapted to this repo:

| File | Role |
| --- | --- |
| `src/hooks/useMediaDevices.js` | `getUserMedia`, device lists, 720p / 1080p / 4K, 30 / 60 fps |
| `src/hooks/useRecorder.js` | `MediaRecorder`, 4 s timeslices, `match_${startUnixMs}` download |
| `src/lib/canvasCompositor.js` | 1080p draw loop and native scoreboard |
| `src/lib/whipClient.js` | `RTCPeerConnection` and WHIP POST / DELETE |
| `src/lib/overlayPage.js` | Same-origin rasterize and tab pixel capture |
| `src/lib/audioMixer.js` | Web Audio mix, mute, level |
| `src/pages/Studio.jsx` | Operator UI |

### Native scoreboard

The native overlay is drawn with Canvas 2D: home and away names, scores, period, game clock, optional logo, show and hide. Edits write the overlay ref, so the next animation frame shows them on the preview, the recording, and the WHIP stream. The clock uses `performance.now()`, not a React interval. The last minute shows tenths.

### Web page overlay

Derek asked for a web page as the overlay source. The desk takes an overlay URL, loads it in an iframe on a 1920×1080 stage, and composites that page into the program canvas. The built-in page is `/studio/overlay`. The studio score controls publish to that page over `BroadcastChannel` and `postMessage`.

Browsers will not let a page read pixels from a cross-origin iframe, and `canvas.drawImage` cannot take an iframe. A preview iframe sitting on top of the canvas would not be in the recording. The studio therefore uses two compositing paths, and only those paths feed the canvas that `captureStream` records and sends.

**Same-origin pages** (`https://derekwong.co/...`, preview hosts of this site, and localhost) can be read after they load. The desk rasterizes the iframe document with `html2canvas` about every 280 ms, keeps the last bitmap, and draws that bitmap onto the program canvas every frame. Transparent backgrounds stay transparent, so the camera shows through. This path needs no extra permission. It reconstructs the DOM rather than taking a GPU screenshot, so unusual CSS, video inside the overlay page, or canvas inside the overlay page can differ from the live iframe.

**ScoreLab overlay pages** such as `https://www.scorelab.tech/embed/components/live-match?...` are cross-origin, so the browser will not let the studio read that iframe. The desk loads them through a same-origin proxy instead: `/api/studio/overlay-frame` fetches the ScoreLab HTML, and `/api/studio/overlay-asset` forwards the embed's `/_next`, `/api`, and worker requests to `www.scorelab.tech`. The iframe document is then same-origin, so the same `html2canvas` path paints the live ScoreLab bar onto the program canvas. This works on a phone. It does not need tab capture. The ScoreLab embed background is transparent, so the camera stays visible behind the bar. The proxy allowlists only `scorelab.tech` and `www.scorelab.tech`. It is not an open proxy.

**Other cross-origin pages** cannot use that path. On desktop Chrome or Edge the operator presses **Capture overlay pixels**. The browser asks to share this tab. The studio then uses Element Capture (`restrictTo`) or Region Capture (`cropTo`) so the captured track is only the overlay stage. Those frames are drawn onto the program canvas. This is real pixel capture, so a cross-origin scoreboard can appear in the recording and the WHIP stream. It needs a user permission, a visible overlay stage, and a browser that supports tab crop. Safari, iPadOS, and Chrome for Android do not offer this crop. On those devices a non-ScoreLab cross-origin page can load in the stage for the operator to see, but it is not baked into the file until a supporting desktop browser captures it.

Tab capture has no alpha channel. A transparent overlay becomes black. **Key out this color** removes a chosen background, default magenta, after capture. Overlay pages meant for pixel capture should paint unused areas that key color. Opaque pages can be placed as a full frame, top bar, bottom bar, or corner instead.

Many sites send `X-Frame-Options` or `frame-ancestors` and refuse to load in the iframe. Those pages cannot be overlay sources unless they allow framing.

The native scoreboard and the web page overlay can both be on. The page is drawn first, then the native board on top. The desk starts with the web page overlay on and the native board hidden, so the two scoreboards do not sit on top of each other. Show either one independently.

### Audio, recording, and live output

Microphone audio, and an optional secondary audio file, run through Web Audio. Mute sets the mix gain to zero and leaves the recording clock running. A meter shows the live level.

Recording takes `canvas.captureStream(fps)` plus the mixed audio. `MediaRecorder` prefers MP4 when the browser supports it, then `video/webm;codecs=vp9,opus`, then VP8. The active type is shown on the desk. Chunks flush every 4 seconds. `streamStartTimestamp = Date.now()` is taken when `MediaRecorder.start()` is called, and the download name is `match_${startUnixMs}.mp4` or `.webm`. Overlay pixels are already on the canvas, so they are in the file.

The WHIP panel takes an endpoint URL and an optional Bearer token. The token stays in the page. It is not written to disk or committed. **Go live** creates a send-only peer connection, waits for ICE, POSTs the SDP offer as `application/sdp`, and applies the answer. States are Idle, Connecting, Live, and Error. Disconnect sends DELETE to the session URL from the `Location` header. A WHIP failure does not stop local recording.

While recording or live, the page asks for a screen Wake Lock and re-requests it when the tab is visible again. Closing or refreshing the tab during a recording or live session triggers the browser leave confirmation.

## Data layer

There is no studio database, no login, and no cloud bucket. Phase 1 keeps the match on the device.

| What | Where it lives |
| --- | --- |
| Camera and mic | Browser media tracks for this tab |
| Overlay names, scores, clock | React state and the compositor ref, this tab only |
| Overlay page | Whatever that page itself stores. The studio does not save it |
| ScoreLab overlay HTML and assets | Fetched by `/api/studio/overlay-frame` and `/api/studio/sl` for the current request. Nothing is stored |
| Recording | A file download on the operator device |
| WHIP token | Memory in the live panel |
| Wake Lock | Browser, while recording or live |

Nothing is written to Firebase, Notion, or Vercel Blob. A refresh clears the desk, except for the downloaded recording.

## Point WHIP at MediaMTX

This repo does not deploy MediaMTX, Caddy, or YouTube. An operator who already has a relay can:

1. Run MediaMTX with WHIP enabled and a path such as `live`.
2. Put HTTPS in front of the WHIP port. The studio page is HTTPS, so a plain `http://` WHIP URL is mixed content and the browser will block it.
3. Allow the studio origin in MediaMTX CORS (`webrtcAllowOrigin` or the current equivalent).
4. In `/studio`, open **YouTube Live**, paste the WHIP URL, for example `https://relay.example:8889/live/whip`, and the Bearer token if the relay requires one.
5. If YouTube is the destination, configure MediaMTX to restream that path to YouTube RTMP with a stream key stored on the relay, not in this site.
6. Keep a rolling recording on MediaMTX if the live path matters. The browser file is still the local copy.

A dropped or empty WHIP panel leaves Record working.

## Try it

1. Open `/studio` on the Vercel preview or on localhost.
2. Press **Start camera** and allow camera and microphone.
3. Confirm the preview is the 1920×1080 canvas, with the native board on top.
4. Leave **Use built-in overlay** loaded, paste another same-origin path such as `/place`, or paste a ScoreLab embed URL such as `https://www.scorelab.tech/embed/components/live-match?matchId=6af97e5ec5ddfe0dfc2cad0a&style=simple`. The page overlay should appear on the program canvas.
5. Record a few seconds, stop, and play `match_*.webm` or `match_*.mp4`. The overlay should be in the file.
6. Open the WHIP panel and confirm Idle / Connecting / Live / Error. A real YouTube test needs a relay Derek runs himself.

`npm test` covers canvas fit, clock math, recorder filenames, overlay URL origin checks, and a mocked WHIP handshake.
