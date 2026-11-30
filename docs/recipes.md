# Recipes

Cook view for Derek and Karen at `/recipes` on derekwong.co. Notion stays the place where a recipe is written. This page is for finding a dish on a phone and cooking from it.

It is not a second editor, not a meal planner, and not a grocery list. Nothing on this page adds ingredients to `/shopping`.

New recipes are still created in Notion. The only thing the site writes back is the optional Tried? checkbox.

## Frontend architecture

The site is a Vite and React single page app. `src/App.jsx` mounts two routes:

- `/recipes` is the list (`src/pages/Recipes.jsx`)
- `/recipes/:recipeId` is the cook page (`src/pages/RecipeCook.jsx`)

`vercel.json` rewrites both to `index.html`, so a refresh or a shared link still opens the app. `/api` is not rewritten.

The homepage hub lists Recipes next to the other tools. The card does not show recipe names.

Styles live in `src/styles/recipes.css` and apply only under `.recipes-shell`, plus a `body:has(.recipes-shell)` rule so the black site background does not show through while a recipe route is open. Other pages keep their own look. Type is Manrope and Geist Sans, loaded from `@fontsource` by the recipe frame. Chinese falls through to PingFang TC or Noto Sans TC. The cook page does not use Inter, Roboto, Arial, Helvetica, or Open Sans, and it does not use a background gradient.

The list is a column of cards: photo, name, and whether it is marked tried. Search matches the dish name. One control shows only recipes that are not yet marked Tried?. The cook page shows the photo, the name, 人份, 材料 with checkboxes, 醬汁 when the page has a sauce heading, numbered 做法 in large type, 小貼士, and the source link. Every page has a way back. The list goes home. The cook page goes back to the list.

### State

Ingredient ticks live in React state for the current visit. They are not written to Notion, `localStorage`, or the server. Leaving the cook page clears them.

人份 changes are also local. At the written serving count, the page shows the original amount text. Moving the count rewrites only the numeric quantities on the cook page.

Tried? is the exception. The button posts to the API, which updates the Notion checkbox. The button shows 儲存中 while that request is in flight, and an inline error if Notion rejects it. The page does not use `window.alert`.

While the cook page is open, the browser is asked to keep the screen awake through the Screen Wake Lock API. The lock is released when the page closes, and it is requested again if the tab becomes visible. Browsers only allow this on a secure page, and some refuse it. A refusal does not block the recipe.

### The gate

Recipes use the spending gate. There is no second password.

On open, the page calls `GET /api/spending/session`.

- If `SPENDING_GATE_PASSWORD` is missing, it shows a setup message and no recipes.
- If the visitor has no `spending_session` cookie, it shows a password form and no recipes.
- `POST /api/spending/login` sets the same httpOnly cookie `/spending` uses.
- `POST /api/spending/logout` clears that cookie, which also signs out of spending.

A signed-in spending session already opens recipes, and signing out of either page signs out of both.

The cook UI is Traditional Chinese. Recipe text is shown as stored, apart from splitting a line into a name and an amount, and from scaling a quantity when the rules below allow it.

If Notion is not connected, the signed-in page says so and does not invent dishes. `RECIPES_FIXTURE=1` is a local layout switch only. Production ignores it, including a `?fixture=1` query. A fixture response is labeled 示範資料.

## Data layer

The browser never talks to Notion. `api/recipes.js` and `api/recipes/[id].js` are Vercel Node functions. They share `server/recipes/handler.js`. Local `npm run dev` serves the same handlers through the Vite plugin in `vite.config.js`.

There is no new database. The recipe database is the data layer.

| | |
| --- | --- |
| Database | `5cb9e5b9a7db450bbe34b8d226e76816` |
| Data source | `7a65a0ea8b3041afbbdeb60c84187fef` |
| Notion page | https://app.notion.com/p/5cb9e5b9a7db450bbe34b8d226e76816 |

Properties:

| Property | Type | Use |
| --- | --- | --- |
| Name | title | Dish name. A page with no name is shown as 未命名. |
| Tried? | checkbox | List filter, card label, and the only write. |
| URL | url | Source link when the body does not already contain one. |
| image | files | Cover, when it is set. Often empty. |
| Created | created_time | List order, newest first. Not shown on the cook page. |

The client receives, after the cookie is valid:

- List: id, name, tried, one image URL, created time.
- Cook page: those fields plus servings, ingredients, sauce, steps, tips, notes, and the source link.

It does not receive the integration token.

### Photos

Many photos live in the page body, not in the image property. The cook page reads block children and prefers the first body image, then a file on the image property, then a YouTube thumbnail from a video block or the source URL. A missing photo becomes a flat tile with the first character of the name. Signed Notion file URLs expire after about an hour. The server cache is shorter than that, and 重新整理 asks again with `fresh=1`.

The list uses the image property or a YouTube thumbnail immediately. When neither is present, it reads the first screen of blocks to find a body photo. That extra read is cached with the list.

### How a page is read

`shared/recipes/parse.js` turns the blocks into a cook view. Headings it understands, including a plain line that is only that word:

- 材料, 食材, 用料, Ingredients
- 醬汁, 醬料, 調味, 醃料
- 做法, 步驟
- 小貼士, 貼士, 提示

A page with no headings still works. A servings line is pulled out. A 來源 line, or a line that is only a URL, becomes the source. Numbered lines become 做法. Earlier lines that look like ingredients become 材料. Anything left is kept as a note, so a short page such as `40g oat + 110ml soy milk` is still shown. A blank page shows the name and says the method has not been written.

Servings:

- `4人份` or `2 人份` is a clear count.
- `約 2–3 人份`, `2-3人份量`, and `Serves 2-3` are ranges. The label is shown. Amounts are not scaled, because there is no single count to scale from.
- `人份不詳` and similar wording is not a count. The page does not invent one.

Scaling runs only when the count is one clear integer and at least one ingredient or sauce line has a clear quantity. 適量, 少許, 隨意, 沒有寫明分量, and a line with no number stay as written, including a number that appears only inside a note such as「畫面可見約 4 粒」. Times and temperatures inside a quantity (`40°C`, `15 分鐘`) are not scaled. Steps and tips are never scaled. A range such as `450-550g` scales both ends. Fractions (`1/2`, `¼`, `半茶匙`) stay fractions when the result is still a simple fraction.

At the original count, the amount strings are the ones parsed from Notion.

### Cache and writes

List and cook-page reads are cached in the function for about 60 seconds. `fresh=1` bypasses the cache, so an edit in Notion shows up without a rebuild. Updating Tried? patches that page's checkbox and the cache entry for it.

Before the patch, the server loads the page and checks that its parent is this database or this data source. An id outside the recipe database is not updated.

### Environment variables

Set these on Vercel for Production and Preview. Do not commit them. Do not put them in any `VITE_` variable. Do not copy a local `.env` into the pull request.

| Variable | Required | Purpose |
| --- | --- | --- |
| `SPENDING_GATE_PASSWORD` | Yes | Same gate password as `/spending`. Compared on the server. |
| `SPENDING_SESSION_SECRET` | No | HMAC secret for the shared httpOnly cookie. Falls back to the gate password. |
| `NOTION_TOKEN` | Yes, for live recipes | Internal integration token with access to the Recipe database. `NOTION_API_KEY` is accepted as an alias. |
| `NOTION_RECIPE_DATABASE_ID` | No | Defaults to the database id above. |
| `NOTION_RECIPE_DATA_SOURCE_ID` | No | Defaults to the data source id above. |

Leave `RECIPES_FIXTURE` unset on Vercel. It is refused when `VERCEL_ENV=production`.

Create the token at [Notion integrations](https://www.notion.so/profile/integrations). It is an internal integration. After creating it, open the Recipe database, choose Connections, and add that integration. A token that cannot see the database cannot list pages.

The API tries the data source query (`Notion-Version: 2025-09-03`) and, if Notion answers 400 or 404, the older database query (`Notion-Version: 2022-06-28`).

The cookie is `spending_session`, httpOnly, `SameSite=Lax`, path `/`, 14 days, and `Secure` on https. A missing session returns 401 and no recipe. A wrong password returns 401 from the spending login route.

Local check with the sample dishes, still behind the password:

```
SPENDING_GATE_PASSWORD='choose-one' RECIPES_FIXTURE=1 npm run dev
```

Open `http://localhost:5173/recipes`. The sample set is a scalable 番茄炒蛋, a 人份不詳 回血湯, and a one-line 隔夜燕麥. To read the real database locally, set `NOTION_TOKEN` in the environment and leave `RECIPES_FIXTURE` unset.

`npm test` runs `test/recipes.test.mjs` for serving ranges, 適量, 人份不詳, fraction and range scaling, body photos, the database parent check, and the locked API.
