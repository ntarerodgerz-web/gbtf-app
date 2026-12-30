# Changelog

## Unreleased

- Started the independent GBTF platform after blueprint approval.
- Added Express/Prisma API foundation with authentication, roles, and permissions.
- Replaced the WebView-only entry with native Home, Reports, Resources, and Profile screens.
- Reports role **Other** now opens a typed role field.
- Preserved current Jotform pages as a temporary fallback.
- Kept both Associate Agreement forms.
- Adopted the current purple Play icon as the brand source.
- Added a native GBTF Reports form that saves role-specific reports in PostgreSQL.
- Kept the original Jotform report available for image uploads.
- Added password visibility on the sign-in screen and cleaned the splash logo.
- Added native travel fund, trainer details, phone beneficiary, and calendar forms that save to PostgreSQL.
- Kept the original Jotform pages as fallback, including Statement of Faith and both Associate Agreement forms.
- Added native Statement of Faith acceptance and contract signing using the official recovered wording.
- Added photo, report image, event image, and signature uploads stored by the GBTF API.
- Restored signed-in sessions automatically when the short-lived access token expires.
- Matched Home cards, the Reports role dropdown, Resources, and contract lists to the live GBTF app layout.
- Embedded the GBTF tutorial video on Resources and listed yearly contracts as the live blue agreement buttons.
- Added a super admin dashboard for signed names, signatures, dates, and contract/table editing.
- Made every form date selectable with a calendar picker.
- Restored live GBTF dropdowns for role, country, division, quarter, year, position, and event type.
- Cleared leftover date and dropdown values when switching report roles or contract types.
- Added calendar icons on date fields, smooth signature strokes, red required stars on Submit, country auto-detect, and last-input reuse.
- Associate Agreement now stays pending until the authorized representative is notified and countersigns.
- Report and contract Submit now opens a thank-you page with download or share PDF.
- Contract PDFs now follow the signed document layout with names, signatures, and dates.
- Report PDFs keep captioned images with their heading, and Home refreshes pending representative signatures.
- Super admin can create users, assign roles, review reports and travel requests, list calendar events, and download PDFs.
- Jotform migration screens wait for the server API key, and Profile shows assigned country and region.
- Super Admin is organised into Modify the App and Manage User Data, with published pages, branding, and menus updating the mobile app from the API.
- The app now opens on a public GBTF home page without requiring visitors to sign in.
- Super Admin can manage public home sections, visibility, languages, translations, website links, and original or English report views.
- English, French, Swahili, Portuguese, and Arabic are available, with Arabic right-to-left layout support and a language selector.
- Published content and form submissions keep the original language and store translated versions separately.
