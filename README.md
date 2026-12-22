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

Copyright Ben Jones Productions. All rights reserved. The demo is published for evaluation only and is not
licensed for copying, reuse or redistribution.

## After changing css/site.css or js/site.js

Raise the `?v=` number on the `site.css` and `site.js` links in every page, so browsers fetch the new file instead of a cached one.
After a new demo build, also raise `DEMO_V` in `js/site.js` and the `?v=` on the full screen link in `live-demo.html`.

## fleet/

`fleet/` is the owner's units page. It is not linked from the site and asks search engines to stay away. It
holds no data and no secrets: after sign-in it reads a private repository straight from the browser, and it
talks to api.github.com and nothing else. Its setup is described with the unit software, not here.
