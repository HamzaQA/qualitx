# Qualitx

Dependency-free static rebuild of qualitxinc.com using semantic HTML, CSS and a Node.js build script. No WordPress runtime, database, plugins or npm packages are required.

## Develop

Requires Node.js 20+ and Python 3 for the preview server.

```
npm run build
npm test
npm start
```

For the active preview, open http://127.0.0.1:4173. `npm start` defaults to port 3000. Edit `content/site.json` for page content, `public/style.css` for design, and `scripts/build.mjs` for templates. Deploy `dist/` to any static host; build command: `npm run build`.

## Migration status

Includes nine public pages and three blog posts imported from the public WordPress API, original URLs, local logo and hero imagery, responsive navigation, metadata, sitemap and robots file. The design uses a logo-inspired black, orange and warm neutral palette, a custom QA workflow illustration, service navigation, process sections, client feedback, startup support and article cards. It includes responsive navigation and a contact form that prepares a message in the visitor's email client; there is no form submission backend. Google Fonts are requested with system font fallbacks. Browser-level visual review is still required. Content is maintained in Git.

The existing production domain has not been changed. Before replacing it, review all pages against the original site, configure any required form delivery and analytics, and retain a WordPress backup. Static hosting still requires routine platform and runtime maintenance, but there are no WordPress plugin updates.
