# STRIDE: SEO / AEO Analyzer v4.1 (TM-4420)

Based on [DFD-v4.1.md](DFD-v4.1.md). Each row lists the threat, the current mitigation, and any residual gap. Severity is for the residual risk after mitigation.

| Category | Threat | Affected flows | Current mitigation | Residual risk / recommendation | Severity |
|----------|--------|----------------|--------------------|-------------------------------|----------|
| **Spoofing** | A lookalike domain (`evildocusign.com`, `docusign.com.evil.com`) gets analyzed or injected into | F3 | Exact hostname or `.docusign.com` suffix check; host permission limited to `*.docusign.com`. Pentest: 4 lookalike hosts blocked. | Residual risk is low. Re-test after any change to host permissions. | Low |
| **Tampering** | Page scripts alter the DOM or globals so the extractor reports false data | F4 | Extractor runs in the isolated world, so page JavaScript cannot override its DOM methods | Page can still change its own content; reported SEO values can be wrong. This is an accuracy issue, not an integrity risk to the user. | Low |
| **Tampering** | Page data injects markup or script into the popup or the exported report | F4, F6, F7 | Ingress sanitization (F5), `escHtml` at every sink (F6, F7), `safeHttpUrl` on hrefs, no inline scripts (CSP). Pentest: 28 checks pass, including export and navigation. | Residual risk is low. Re-run the pentest on each release, and keep `innerHTML` interpolations inside the escaping pass. | Low |
| **Tampering** | Attacker-supplied strings in the export file change how it renders | F7 | Same escaping as the popup; filename slug restricted to `[a-z0-9-]` | None known. | Low |
| **Repudiation** | No record of which page was analyzed or exported | F1, F7 | None | Acceptable for a local, single-user tool that stores nothing. Add a local log only if the tool gains a multi-user or audit use. | Low |
| **Information disclosure** | The exported report contains page content that is confidential (unreleased copy, internal docs on a staging host) and is saved to disk | F7 | Export is user-initiated; no network transfer | Add a notice before export that the file contains page content. Consider a "no auto-export" default. | Medium |
| **Information disclosure** | Page content is read from docusign pages the user is not analyzing (popup opened on a docusign tab in a shared screen) | F4 | Analysis runs only on user click and only on docusign hosts | Document the behavior in the privacy policy. | Low |
| **Information disclosure** | The privacy policy URL in the store listing (`PRIVACY.md`) is missing from the repo, so the listing has no policy to point at | Store listing (not a flow) | None | Add `PRIVACY.md` before submission. Open item. | High (process) |
| **Information disclosure** | `window._qaTest` exposed in production | Popup runtime | Removed in this version | Closed. | Closed |
| **Denial of service** | Multi-megabyte title or meta field freezes the popup | F4, F5 | Ingress cap of 5,000 characters per string (pentest: 2 MB title renders in under 8 s) | The extractor still walks the full DOM. Very large pages may be slow. Low impact. | Low |
| **Denial of service** | Export or keyword scan on very large pages blocks the UI | F7, P8 | Same as above | Low impact. | Low |
| **Elevation of privilege** | Broad host or tab permissions let the extension read or control other sites | F2, F3, F8 | Host permission narrowed to docusign only (`<all_urls>` removed). `tabs.update` only receives `http`/`https` URLs. | Open question: the "Open" and language-switch buttons can still navigate the active tab to hreflang targets on other domains. Restrict to docusign if the policy requires it. | Medium |
| **Elevation of privilege** | Navigation handler is used to run script (`javascript:` URL) | F8 | `safeHttpUrl` blocks `javascript:`, `data:`, `vbscript:` (pentest: navigation blocked) | None known. | Low |
| **Lateral movement** | Extension is used to reach other systems or services | All | No network calls, no native messaging, no external script loads, no `web_accessible_resources` | None. Re-check if a backend is added later. | Low |

## Open items

1. Add `PRIVACY.md` and confirm the store listing URL resolves (repudiation/disclosure, High).
2. Add a pre-export notice about page content in the file (disclosure, Medium).
3. Decide whether navigation buttons may leave docusign hosts (elevation, Medium).
4. Sync `src/` with the repo before packaging. The `src/` copy is stale (process risk).

## Verification

- Static: `grep` scans for `eval`, `new Function`, remote script tags, `atob`/`btoa`, `fromCharCode`, `fetch`/`XMLHttpRequest`, `chrome.storage`, and tracker hosts. No hits in shipped code.
- Unit: `security.js` helper tests, 37 of 37 passing.
- Dynamic: Playwright pentest against the real popup with hostile fixture data, 28 of 28 passing. Live docusign.com smoke test, 6 of 6 passing.
