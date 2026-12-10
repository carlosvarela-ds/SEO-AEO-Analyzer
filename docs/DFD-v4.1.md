# SEO / AEO Analyzer: Data Flow Diagram v4.1

Scope: the Manifest V3 extension as it stands in this repo (`manifest.json`, `popup.html`, `popup.js`, `security.js`, `theme.js`, `background.js`). Supersedes the v4.0.0 diagram linked in TM-4420 (Lucid).

## Trust boundaries

| ID | Boundary | Trust |
|----|----------|-------|
| TB1 | Browser (Chrome extension runtime) | Trusted |
| TB2 | Extension popup page (`popup.html`, `popup.js`, `security.js`, `theme.js`) | Trusted code, handles untrusted data |
| TB3 | Isolated world of the page (`extractSEOData` via `chrome.scripting.executeScript`) | Runs in page DOM, reads untrusted data |
| TB4 | Web page content (`*.docusign.com` only, enforced by host permission and hostname gate) | Untrusted |
| TB5 | Local device (downloads folder, `localStorage`) | User-controlled |

## Diagram

```mermaid
flowchart LR
  user(["User"])

  subgraph TB1["Chrome extension runtime (trusted)"]
    sw["P1 Service worker<br/>background.js<br/>(logs install only)"]
    action["P2 Toolbar action<br/>opens popup"]
    tabs[("D1 Active tab<br/>URL and id")]
  end

  subgraph TB2["Popup page (trusted code, untrusted data)"]
    gate{"P3 Docusign gate<br/>hostname == docusign.com<br/>or *.docusign.com"}
    ingress["P4 sanitizePageData<br/>strip control/bidi/zero-width<br/>cap 5000 chars, flag patterns"]
    render["P5 displayData<br/>escHtml at every sink"]
    export["P6 exportReport<br/>escaped HTML file"]
    nav["P7 Navigation handlers<br/>safeHttpUrl (http/https only)"]
    input["P8 cleanInput<br/>filters and target keyword"]
    theme["P9 theme.js<br/>light/dark toggle"]
  end

  subgraph TB3["Page isolated world"]
    extract["P10 extractSEOData<br/>read-only DOM reads"]
  end

  subgraph TB4["Untrusted: *.docusign.com page"]
    dom[("D2 Page DOM<br/>title, meta, links,<br/>headings, JSON-LD, images")]
  end

  subgraph TB5["Local device"]
    ls[("D3 localStorage<br/>seoAeoTheme only")]
    fs[("D4 Downloads folder<br/>seo-aeo-report-*.html")]
  end

  user -->|"clicks icon"| action
  action -->|"opens"| gate
  gate -->|"tabs.query(active, currentWindow)"| tabs
  gate -->|"allowed: scripting.executeScript"| extract
  gate -->|"not docusign: show warning, no injection"| render
  extract -->|"read"| dom
  extract -->|"raw object (untrusted)"| ingress
  ingress -->|"sanitized data + flags"| render
  render -->|"DOM text/attributes"| user
  render --> export
  export -->|"Blob download"| fs
  user -->|"language select / Open"| nav
  nav -->|"tabs.update (http/https only)"| tabs
  user -->|"types filter / keyword"| input
  input --> render
  user -->|"toggle theme"| theme
  theme <-->|"read/write"| ls

  sw -. "no data flows" .- tabs
```

## Flow summary

1. **F1** User clicks the toolbar icon (P2). The popup opens inside TB2.
2. **F2** The popup asks the browser for the active tab (D1) with `tabs.query`.
3. **F3** The docusign gate (P3) checks the hostname. Any other host (`evil.com`, `docusign.com.evil.com`, `evildocusign.com`) stops here: a warning is shown and nothing is injected.
4. **F4** For a docusign host, `scripting.executeScript` runs `extractSEOData` (P10) in the page's isolated world. It reads the DOM (D2) and returns a plain object. It makes no network calls and writes nothing to the page.
5. **F5** The popup sanitizes that object (P4) before any use. Suspicious patterns are flagged and shown in a notice.
6. **F6** The sanitized data goes to `displayData` (P5). Every interpolated value is HTML-escaped, and link `href`s pass through `safeHttpUrl`.
7. **F7** Export (P6) writes the same escaped data to a local HTML file (D4) through a Blob download.
8. **F8** Language selector and "Open" buttons (P7) can navigate the active tab, but only to `http:`/`https:` URLs.
9. **F9** Filter and keyword inputs (P8) are normalized before use. They never become HTML.
10. **F10** Theme preference (P9) is one value in `localStorage` (D3). No page data is stored.

There is no network egress from the extension itself. No `fetch`, `XMLHttpRequest`, `chrome.storage`, cookies, or native messaging is used.

## Controls mapped to flows

| Flow | Control | Where |
|------|---------|-------|
| F3 | Host permission `*://*.docusign.com/*` and hostname gate on `docusign.com` / `*.docusign.com` | `manifest.json`, `popup.js` `runAnalysis` |
| F4 | Isolated world (default for `executeScript`), read-only extraction | `popup.js` `extractSEOData` |
| F5 | Control/bidi/zero-width stripping, length cap, pattern flags | `security.js` `sanitizePageData` |
| F6 | `escHtml` at every `innerHTML` sink; `safeHttpUrl` on hrefs | `security.js`, `popup.js` |
| F7 | Same escaping in export template; filename built from `[a-z0-9-]` slug | `popup.js` `exportReport` |
| F8 | `safeHttpUrl` before `tabs.update` | `popup.js` language handler, `switch-tab-btn` |
| F9 | `cleanInput` (strip, trim, 200-char cap) | `security.js` |
| F10 | `try/catch` around `localStorage`, value restricted to `light`/`dark` | `theme.js` |
| All | No inline scripts (MV3 CSP); external script files only | `popup.html` |
