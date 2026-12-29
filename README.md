# BluHour website

The public site for BluHour, the touch screen DMX lighting controller. Plain HTML, CSS and JavaScript, with no build step.

```
index.html          the home page
css/site.css        all styles (colors and fonts are tokens at the top)
js/site.js          the Flip 3D style screen stack and the click-to-load demo
assets/             logo, icons and panel screenshots (demo show)
demo/index.html     the real panel, patched to run as a stand-alone demo
demo/demo-show.js   the demo show: Afterglow, a made-up nightclub
tools/make_show.py  builds demo/demo-show.js
tools/make_demo.py  rebuilds demo/index.html from a newer panel build
subscribe.html      the newsletter sign-up page (the same form is a band above every footer)
mail/               the owner's email composer (not linked from the site)
tools/news-worker/  the small service the sign-up form and the composer talk to
```

## Preview on your computer

Open `index.html` in a browser, or run `python3 -m http.server` in this folder and open http://localhost:8000.

## Publish with GitHub Pages

1. In the repository on GitHub: Settings, Pages, Source "Deploy from a branch", branch `main`, folder `/ (root)`.
2. For a custom domain, type it under Settings, Pages, Custom domain. GitHub adds a `CNAME` file here.
3. At the domain registrar, point the domain at GitHub Pages (four A records for the bare domain and a CNAME for `www`). GitHub's Pages documentation lists the current addresses.
4. Tick "Enforce HTTPS" once the certificate is ready.

Pages on a private repository needs a paid GitHub plan. On a free plan the repository has to be public.

## Update the live demo to a newer build

```
python3 tools/make_demo.py path/to/bluhour-vX.YY.html
```

## Things to change before going live

- Contact addresses (info@, sales@, support@bluhourdmx.com) are on `contact.html`; troubleshooting is on `support.html`.

## Updating the site when the software changes

One command refreshes everything that comes from the panel software:

    sh tools/update.sh path/to/bluhour-vX.YY.html path/to/phone.html

The second path is optional. It is `assets/phone.html` from the same build's app zip, and it retakes the phone remote picture on the Live demo page.

It rebuilds the live demo from the new build (`tools/make_demo.py`), strips comments and minifies the code
(`tools/minify_demo.js`), and retakes the eight home page screenshots (`tools/shots.js`). It needs Python 3,
Node and Chrome. Afterwards open `index.html`, check the screens and the demo, then commit and push.
If a new build adds or renames a screen, edit the list in `tools/shots.js` and the matching `<figure>` in
`index.html`. To change the demo venue, edit `tools/make_show.py` and run it again.

## Rights

Copyright Ben Jones Co. All rights reserved. The demo is published for evaluation only and is not
licensed for copying, reuse or redistribution.

## After changing css/site.css or js/site.js

Raise the `?v=` number on the `site.css` and `site.js` links in every page, so browsers fetch the new file instead of a cached one.
After a new demo build, also raise `DEMO_V` in `js/site.js` and the `?v=` on the full screen link in `live-demo.html`.

## fleet/

`fleet/` is the owner's units page. It is not linked from the site and asks search engines to stay away. It
holds no data and no secrets: after sign-in it reads a private repository straight from the browser, and it
talks to api.github.com and nothing else. Its setup is described with the unit software, not here.

`fleet/business.js` is its Business view. It shows website visits, newsletter subscribers, how the social posts
did and App Store downloads, from the files in `business/` of the private reports repository. The "Business numbers" job there writes them from
Cloudflare, Brevo and Buffer, whose keys are secrets of that repository. The downloads come from `appstore.json` on the
`business-numbers` branch of the software's repository, where the "App Store numbers" job writes them.

## u/ (the code on every unit's label)

`u/index.html` is the page behind the QR code on the back of each unit, `bluhourdmx.com/u/?BH-0001`. That address
is printed on labels, so it must never change. The page asks the BluHour name service where the unit is. If the
phone can reach the unit it opens the lighting panel. If not, it asks whether the unit is new here or already
running, and walks through joining it to the venue's Wi-Fi or lists the ways into a running panel. `u/sw.js`
keeps a copy of the page on the phone, because a phone on the unit's own Wi-Fi has no internet.

`.well-known/apple-app-site-association` lets the BluHour iPhone and iPad app open the label's address itself
(`.nojekyll` is what makes GitHub Pages publish that folder). An address ending in `#setup` always stays in the
browser and starts at the walk-through. `APP_LIVE` in the page switches on the App Store button for iPhone and
iPad: leave it off until the app is in the store.

`node tools/test_unit_page.mjs [folder for pictures]` checks the page in Chrome at phone size against stand-ins
for the name service and a unit (52 checks). It needs Playwright.

## Visitor counts

The eight public pages carry the Cloudflare Web Analytics snippet just before `</body>`; add it to any new public
page. The figures are in the Cloudflare dashboard under Web Analytics. Keep it off `u/`, `404.html` (short venue
addresses), `fleet/` and `mail/`: `privacy.html` promises that unit serials and venue addresses are not counted.

## Newsletter and email blasts

Subscribers and sending live at Brevo. The site never talks to Brevo directly, because Brevo's form
addresses are on common ad-block lists. The sign-up form and the composer talk to the BluHour news
service, a Cloudflare Worker in `tools/news-worker/`, which holds the Brevo key as a secret.

- **Sign-up form**: a band above the footer on every page and `subscribe.html`. People pick topics
  (new products, sales and offers, software updates), then confirm through an email from Brevo. `NEWS_URL`
  in `js/site.js` is the service's address. With it empty the band stays hidden.
- **Composer**: `mail/` (bluhourdmx.com/mail/). Pick a kind of email, fill in the words, choose a picture,
  and see it as it will arrive. With the mail password it saves the email to Brevo, sends a test, and sends
  to the chosen topics. Without it, Copy the HTML and paste it into a Brevo campaign's code editor. Set
  `SERVICE` in `mail/mail.js` to the same address as `NEWS_URL`.
- **Layouts**: `mail/email.js` builds every email. The header pictures are `assets/email/*.jpg`, drawn from
  the site's screenshots by `node tools/email_art.js`. Run that again after `tools/update.sh`, so the
  emails show the current software.

Setting up the service once:

1. In Brevo make three lists (New products, Sales and offers, Software updates) and note their numbers.
2. Put the numbers in `tools/news-worker/wrangler.toml` (`LISTS`).
3. From `tools/news-worker/`: `npx wrangler deploy`, then `npx wrangler secret put BREVO_KEY` (a Brevo API
   key) and `npx wrangler secret put SEND_PASSWORD` (a long random password, which is the composer's mail password).
4. Put the Worker's address in `js/site.js` and `mail/mail.js`, raise the `?v=` numbers, commit and push.
5. In the composer, unlock with the mail password, choose Confirmation email and press Save as the
   confirmation email. Sign-up answers "not ready" until this is done.

`node tools/news-worker/test_worker.mjs` checks the service without touching Brevo.
