# Year board

Private 2027 board for Derek Wong at `/year` on derekwong.co. It is the place to see the whole year at once, and to keep the goals and the 1, 6, and 4 slots next to that year.

Zoomed out, the page is one designed board: goal cards, one Misogi, the 2027 calendar, four quarterly habits, and six small adventures. Pinch and drag to move closer, the way a canvas moves. **Fit year** always puts the whole board back in the window.

It is not a drawing tool, not a grade, and not a habit tracker. Empty days stay empty. There is no red for a missed day, no streak, and no score. Trading, daily pharma tasks, and money totals are not on this board.

The goals, the four habits, and the trips with Karen are the default content in the repo. Misogi and the six adventures start empty. Derek can still edit any of it on the board. A save writes that edit to Notion. Until that first save, the page shows the file, not a blank set of cards.

## Frontend architecture

The site is a Vite and React single page app. `src/App.jsx` mounts `src/pages/Year.jsx` at `/year`. `vercel.json` rewrites `/year` to `index.html`, so a refresh still opens the app. `/api` is not rewritten.

The Keep Going hub has a Year card. The card does not show goals, marks, or notes.

Styles live in `src/styles/year.css` and apply only under `.year-shell`, plus a `body:has(.year-shell)` rule so the black site background does not show through while this route is open. Spending, recipes, and the rest of the site keep their own look. Type is Manrope, already used by the other private tools, loaded from `@fontsource/manrope`. Chinese falls through to PingFang TC or Noto Sans TC. This page does not add a second type family. It does not use Inter, Roboto, Arial, Helvetica, or Open Sans, and it does not use a background gradient or italic type.

The board is a fixed layout, 1152px wide, not an infinite canvas. The calendar is the middle of that layout: twelve months in two rows of six, January through June then July through December, Sunday first, every day of 2027. The wider board is what makes six months across stay legible. Fit year still scales the whole board into the window. After that, pinch and pan, including left and right, to look closer. A day can take one mark: Karen and family, training, trip together, ScoreLab, or Karen away. Karen away that is still tentative is a lighter dashed day. An unmarked day has no fill. A month that holds a trip shows the place name under the month. Derek's solo Barcelona trip is not on the board.

### Moving around

The board sits in a clip window. One finger, or a mouse drag, pans. Two fingers pinch to zoom. A trackpad pinch and the zoom buttons do the same zoom. The zoom stays between the fit size and three times the board size, and the pan stops at the edge of the board so it cannot be dragged into empty space.

**Fit year** measures the window and scales the board so the whole thing is visible, including on a 390px wide phone. Tapping a month name frames that month. Tapping a day while the board is still small frames the month. Tapping a day once the month is large opens the mark picker. Tapping a card while the board is small frames the card. Tapping it again opens the editor. The editor is a normal sheet, not text drawn inside the zoomed board, so the phone keyboard can type into it.

Motion uses `cubic-bezier(0.22, 1, 0.36, 1)`. Fit, frame, and the zoom buttons ease the move over 500ms. Dragging and pinching follow the finger with no delay. `prefers-reduced-motion` drops those easings. The page does not animate width, height, or position properties.

The page sets `noindex`. Dates use `Asia/Hong_Kong`. "Today" is a ring on that Hong Kong date when the date is in 2027. On a phone the chrome is two rows so the controls do not spill sideways: back and the title, then zoom out, zoom in, and Fit year.

### The gate

The board uses the spending gate. There is no second password.

On open, the page calls `GET /api/spending/session`.

- If `SPENDING_GATE_PASSWORD` is missing, it shows a setup message and no board.
- If the visitor has no `spending_session` cookie, it shows a password form and no board.
- `POST /api/spending/login` sets the same httpOnly cookie `/spending` and `/recipes` use.
- `POST /api/spending/logout` clears that cookie, which also signs out of spending and recipes.

A signed in spending session already opens the year board. Signing out of any of the three signs out of all three. The locked response is 401 and contains no goals.

Saving, loading, a conflict, and a failed request are inline. The page does not use `window.alert`.

## Data layer

The browser never talks to Notion. `api/year.js` is a Vercel Node function. It shares `server/year/handler.js`. Local `npm run dev` serves the same handler through the Vite plugin in `vite.config.js`.

There is no new database and no Firebase path. Shopping already uses Firebase, and those rules are public read and write, which is the wrong place for a life board. The expense spreadsheets are the money ledger, and that service account is a viewer. This board does not write there.

The store that matches the private tools is Notion, behind the same cookie as recipes. Production and preview already have `NOTION_TOKEN`. A save on the phone and a save on a laptop are the same page, so the board can follow Derek across devices.

| | |
| --- | --- |
| Page title | `2027 year board` |
| What is stored | One JSON code block on that page |
| Optional pin | `YEAR_BOARD_PAGE_ID` |

The JSON holds the goals (four to eight), the Misogi, six adventure slots, four habit slots, the trip list, and a map of `YYYY-MM-DD` to a mark. The server drops unknown marks, dates outside 2027, and fields it does not know. Adventure months and habit quarters are fixed by id. The client cannot rename January into a finished adventure by editing the slot label.

### Default content

`shared/year/defaults.js` is the board before any Notion page exists. Change goals, habit lines, and trips there. Each trip is a name, an inclusive `start` and `end` (`2027-01-02` through `2027-01-10` is 2 January to 10 January), and a mark:

| Mark | Meaning |
| --- | --- |
| `trip` | A trip Derek and Karen take together. Drawn as Trip together. |
| `karenAway` | Karen is away. Derek's own solo trips are not listed. |
| `karenAwayTentative` | The same, still tentative. Egypt uses this. It draws lighter, with a dashed edge. |

The file fills those days when it builds the default board. Editing a day on the phone changes the saved copy. It does not rewrite `defaults.js`. After the first successful save, Notion is what the phone loads. To see a new default again, there has to be no saved `2027 year board` page.

The starter labels are not used anymore. Clearing a title and saving leaves it empty. The server does not put the default text back over a saved board.

On the first save, the server searches for a page with that exact title. If it is missing, it tries to create the page at the workspace root. If the integration is not allowed to do that, it creates the page under the parent page of the recipe database, which is the page this integration can already see. Derek can move the page in Notion after that. Setting `YEAR_BOARD_PAGE_ID` skips the search and uses that page only.

Reads are cached in the function for about 60 seconds. `fresh=1` bypasses the cache. A second device that saves in the meantime returns 409. The page then offers **Load the saved board** or **Keep my edits**. It does not silently overwrite the other device.

### What is not cross device

`npm run dev` without `NOTION_TOKEN` writes `.data/year-board.json` on that computer. The file is gitignored. A phone does not see it. The page says "Saved on this computer only." Preview and production do not use this file. If Notion is not connected there, the signed in page says so and does not pretend a save landed.

`YEAR_BOARD_FIXTURE=1` keeps the board in memory for tests and local layout checks. Production ignores it, including a `?fixture=1` query, and returns the setup message with no goals.

### Environment variables

Set these on Vercel for Production and Preview. Do not commit them. Do not put them in any `VITE_` variable.

| Variable | Required | Purpose |
| --- | --- | --- |
| `SPENDING_GATE_PASSWORD` | Yes | Same gate password as `/spending` and `/recipes`. Compared on the server. |
| `SPENDING_SESSION_SECRET` | No | HMAC secret for the shared httpOnly cookie. Falls back to the gate password. |
| `NOTION_TOKEN` | Yes, to save | Same internal integration token as recipes. `NOTION_API_KEY` is accepted as an alias. |
| `YEAR_BOARD_PAGE_ID` | No | Pins the Notion page. If unset, the server searches by title and creates a page on the first save. |

The integration needs insert access. The recipe connection is enough when the fallback parent is used. A token that cannot create or edit the page cannot save the board.

The cookie is `spending_session`, httpOnly, `SameSite=Lax`, path `/`, 14 days, and `Secure` on https. A missing session returns 401 and no board. A wrong password returns 401 from the spending login route.

Local check, still behind the password, saved only on this machine:

```
SPENDING_GATE_PASSWORD='choose-one' npm run dev
```

Open `http://localhost:5173/year`. To use the real Notion page locally, set `NOTION_TOKEN` in the environment and leave `YEAR_BOARD_FIXTURE` unset.

`npm test` runs `test/year.test.mjs` for the 365 day calendar, Hong Kong dates, fit and pinch math, the slot rules, the locked API, the file round trip, and the Notion create and update calls.

## Try it on a phone

1. Open the preview URL and go to `/year`. From the hub, the card is Year.
2. Use the same password as Spending.
3. The whole board should be in view, including at 390px wide. The top controls stay on the screen. The page itself does not scroll sideways.
4. Pinch with two fingers to move into a month, a week, or a card. Drag with one finger to pan.
5. Tap **Fit year** to come back to the full year.
6. Tap a goal, the Misogi, an adventure, a habit, or a day, and edit it. The line under the title should say Saved. Open the same preview on a second device, with the same password, and the edit should be there.

A save that cannot reach Notion stays on the screen and says it was not saved.
