# yarn-dye

yarn-dye is a phone web app for people who dye yarn by hand. You take a photo of a yarn, tap the color, and get a dye recipe for the jars on your shelf.

![Three screens of the app: the start screen, a photo with the sampled color, and the recipe card](docs/screens.webp)

## What it does

1. You open a photo or the camera. A white card or a piece of paper in the photo lets the app correct the color of the light.
2. You tap the yarn. The app shows the color and its name.
3. You tap "Get the recipe". The recipe card gives the grams of stock solution for each dye, the color that you can expect, and a warning when the match is weak.

The app saves the color in a journal. You can put colors in bins, mix them in a colorway, log a batch, and see a knitted item in the color. Everything operates without an account, and then the photos stay on the phone. After the first visit, it also operates offline. Open the knitted item one time with a connection first.

## Run it

You must have Node 24 with npm. `python3` and `ffmpeg` are necessary for some tests.

```
npm ci
npm test
npm run dev
```

The last command builds and serves the app at http://localhost:4173. The camera operates only on `localhost` or on a site with HTTPS. For a server, run `npm run build` and serve `dist/` as the root of a static site.

`npx playwright install --with-deps chromium webkit` installs the browsers for `npm run e2e`, the browser tests. The full run takes 20 minutes or more. The test "cheap to drag" measures very small movements and fails in about one run in seven. Then run it again.

## Sign-in and sync

Sign-in is optional. It does not operate in a static copy. It uses Cloudflare Pages Functions with two D1 databases and Google sign-in.

1. Make two D1 databases and write their ids in `wrangler.toml`.
2. Make the tables: `npx wrangler d1 migrations apply yarn-dye --remote` and `npx wrangler d1 migrations apply yarn-dye-photos --remote`.
3. Write the address of your site in `SITES` in `server/auth-options.js`.
4. Make a Pages project and set its secrets `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `BETTER_AUTH_SECRET` and `ALLOWED_EMAILS`. Only the addresses in `ALLOWED_EMAILS` can make an account.
5. In the Google Cloud console, add `https://YOUR-SITE/api/auth/callback/google` as a redirect address of your OAuth client.
6. Build the app and send it with its functions: `npm run build`, then `npx wrangler pages deploy dist`.

When a person signs in, the app also puts a copy of the photos in the second database. The profile screen has a switch that stops this.

`npm run e2e:auth` runs the sign-in tests with a local database and a mock of the Google server.

## Limits

- A recipe is an estimate. Dye a small test skein first.
- The shelf starts with nine example jars. Remove the jars that you do not own.
- The dye list has acid dyes from Jacquard and Dharma Trading, from their public pages in December 2025. Their colors are approximations from swatches. You can add a dye of your own.
- The recipe uses one simple method: cyan, magenta, yellow and black from the color, and the depth of shade that you set. It does not know your water, your heat or your fiber.
- Two cameras can give two colors for one yarn. Use a white card.
- Obey the safety instructions of your dye maker. The app does not replace them.
- The project has no link to Jacquard, Dharma Trading or a yarn company.

## The code

| Folder | Content |
|---|---|
| `src/` | color math, light correction, recipes and data. Each part is a module with no screen |
| `src/ui/` | the screens, with Preact |
| `src/knit/` | the preview of a knitted item, with its own WebGL2 engine |
| `server/`, `functions/` | sign-in, sync and photo backup |
| `test/`, `e2e/` | component tests with Bun, and browser tests with Playwright |
| `tla/` | a TLA+ model of the sync |

`DESIGN.md` has the rules for the look. `FEEL.md` has the numbers for response and motion, and tests for most of them.

## License

The code has the MIT license. See [LICENSE](LICENSE). These parts have their own license:

- The fonts Caveat and Nunito: SIL Open Font License 1.1, in `public/fonts/`.
- `src/knit/data/lights.js`: made from tables of the International Commission on Illumination (CIE), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- The icons follow the style of `@oreo-design/doodle-icons` (MIT). The notice is in `docs/doodle-icons-LICENSE.txt`.

The names of dyes and brands belong to their owners.
