# Developer Console: App Customization + User Preview

Additions to the existing app. Nothing gets rebuilt. Both modules are developer-only, and the server enforces that.

## What we reuse
- Roles and permissions: the `developer` role, `access.rules.ts` (two new devOnly modules: `customize`, `preview`), the developer checks the server already runs, and the audit tables.
- Sidebar (`Shell.tsx`): a new "Developer Console" group with App Customization and User Preview.
- Design tokens in `styles.css` (`--primary`, `--secondary`, `--accent`, `--background`, `--card`, `--foreground`, `--sidebar*`, `--chart-*`). The theme editor overrides these variables. It does not replace them.
- Existing screens (Home, Insights, Builder, Coach, Follow-up, My plan, Library, Financial). The preview shows these same screens, filled with demo data.
- Cloud storage for images.

## Role mapping in the preview
- Manager → `manager`
- Employee → `employee`
- Admin → `hr`, the organization admin who handles the block library, financial impact and team settings in this app. The developer's own user management stays developer-only.

## Phase A: App Customization (`/customize`)
Tabs: **Content | Colors & Theme | Images & Branding | Preview | Version History**

- **Content**: a central list of editable texts with fixed keys, for example `app.name`, `app.subtitle`, `nav.home`, `home.greeting`, `insights.title`, `builder.title`, `coach.title`, `followup.title` and `auth.welcome`. You can search them and filter by page. Text is stored as plain text only, so no markup or scripts get through, and each entry has a length limit. Screens read texts through a `useCopy(key, fallback)` hook, and today's text is the fallback.
- **Colors & Theme**: color pickers with HEX fields for primary, secondary, accent, background, card, text, sidebar and 5 chart colors. A live preview swatch shows the result, along with a WCAG contrast check: publishing is blocked if text on its background falls below 4.5:1. The colors that show score meaning (score bands) cannot be edited.
- **Images & Branding**: you can upload or replace the logo and the login or welcome image (PNG/JPG/WEBP, 2 MB maximum). SVG is not accepted in this phase, because it can carry scripts. Each image has editable alt text, and earlier images are kept so you can restore them.
- **Draft / Preview / Publish**: there is one saved draft. It survives a refresh or sign-out, and you can discard it. "Preview" applies the draft only in your own browser. "Publish Changes" checks everything, lists what changed, asks you to confirm, then publishes everything at once as a new version.
- **Version History**: shows each version's number, date, author, summary and status. "Restore" creates a new publication copied from an older version, so no history is erased.
- Everyone sees the published version through a cached read. Open sessions pick up a new version when it is published, so nobody has to redeploy.

## Phase B: User Preview (`/preview`)
- A role picker (Manager, Employee, Admin) and a size picker (Desktop 1280, Tablet 820, Mobile 390).
- The preview runs inside an isolated frame at `/preview-app/*`. It reuses the real screens and fills them with **fixed demo data** for HuddleUp Demo Company: Alex Morgan (manager), Jordan Lee (employee) and Taylor Brooks (admin). That data lives in code, not in the database, so it never mixes with real measurements.
- A banner stays visible throughout: **PREVIEW MODE | Viewing as: X**, with an **Exit Preview** button.
- Everything is read-only. Save, accept, propose and chat actions are turned off, and each shows the note "Disabled in preview: no real data changes." The preview never sends the developer's real requests, and it never signs in as anyone else.
- A role comparison table shows which pages each role can see, computed from `hasAccess`.

## Technical details
- One migration with only additions. It creates 3 tables:
  - `app_config_drafts`: one row per developer, holding content, theme and media pointers.
  - `app_config_versions`: append-only; a trigger blocks edits and deletes; it holds version, payload, summary, status, author and date.
  - `app_media_assets`: path, kind, alt text, mime type, size, uploader and date; rows are never deleted.
- A public read-only view `app_config_published` shows only the newest published payload. Anonymous visitors may read it, because the login page needs the logo and title. The other tables are reachable only through developer-checked server functions.
- A public storage bucket `branding` for the images, with uploads only through the server.
- A database function `publish_app_config(actor, payload, summary, restored_from)` publishes in one transaction.
- New server code in `customization.functions.ts` / `.server.ts`, all with developer checks. Pure validators go in `customization.rules.ts` (content keys, plain text, HEX, contrast, image type and size), with vitest tests for the contrast threshold, the 2 MB limit, rejected types and the content key allowlist.
- `ConfigProvider` in `__root` applies the theme variables and texts, plus the local draft override while you preview.
- The preview data module stays out of every real data path. Preview screens receive their data through a `PreviewDataContext` that the real queries check first when they render inside `/preview-app`.
- Each phase is checked with Playwright: as developer, edit the title and color, publish, and confirm a manager sees the change; restore the old version; confirm a manager cannot open `/customize`; open each preview role at each size and confirm nothing gets written.
- AGENTS.md and roadmap.md get updated.

## Out of scope
- Agent logic, authentication changes, new user accounts, external integrations, Data Sources management.
