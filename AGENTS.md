# AGENTS.md

- Preserve existing GBTF functions until native replacements are complete.
- Keep the published Play WebView app as the fallback until release.
- Use the current purple Play icon as the brand source.
- Keep both Associate Agreement forms.
- Reports role Other must show a typed field.
- Never put Jotform API keys or database secrets in the mobile app.
- PostgreSQL is the permanent source of truth.
- Do not invent official GBTF document wording.
- There is one online version of GBTF at https://app.gbtfinafrica.com. Do not run a separate local test version for the user. When a change is finished and checked, publish it with `npm run deploy -- "message"`, which commits, pushes to main, waits for the server, and updates installed phones. Use `npm run phone` to open it on a USB-connected phone or `npm run phone -- expo` for Expo.
