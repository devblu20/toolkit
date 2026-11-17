# Toolkit — design proposal v0.1

Status: **implemented as a local front-end preview**. “Toolkit” is a temporary name held in one product configuration value.

## Direction

Practical, calm, and trustworthy. The work area should appear immediately on a tool page. Use white surfaces, restrained blue actions, clear borders, and ample space. Avoid decorative imagery in the task flow. Design mobile first, then give document previews and results more room on desktop.

## Tokens

All values below are proposed for one Tailwind token configuration when implementation begins.

| Role | Value | Use |
| --- | --- | --- |
| Canvas | `#F6F8FC` | Page background |
| Surface | `#FFFFFF` | Cards and work areas |
| Primary ink | `#17233B` | Headings and body |
| Secondary ink | `#526077` | Supporting text |
| Border | `#DCE4F0` | Inputs, dividers, cards |
| Accent | `#2457D6` | Primary action, focus, links |
| Accent hover | `#1947BB` | Hovered primary action |
| Accent tint | `#EAF0FF` | Selected states and notices |
| Success | `#17694D` | Completed runs |
| Warning | `#935500` | Limits and cautions |
| Error | `#B42332` | Failed runs |
| Documents | `#335BB5` | Category badge/icon |
| AI analysis | `#6946A3` | Category badge/icon |
| Writing | `#9B4B1E` | Category badge/icon |
| Web | `#176C5A` | Category badge/icon |

Use **Inter** throughout, with a system sans fallback. Type sizes: 12 caption, 14 labels, 16 body, 20 card heading, 30 mobile page heading, 38 desktop page heading, 52 desktop home hero. Line height 1.45 for body and 1.15 for headings. Spacing scale: 4, 8, 12, 16, 24, 32, 48, 64 px. Radius: 10 px controls, 16 px cards. Shadow: subtle, only for raised search and work cards. Minimum touch target: 44 × 44 px. Visible 2 px focus ring. Text colors are chosen for at least 4.5:1 contrast on white; verify again in the implemented UI.

## Shared components

| Component | Design behavior |
| --- | --- |
| Header | Product placeholder, Tools, Pricing, global search, account action. On mobile, keep search available beside the menu. |
| Global search | Search any tool by task name; keyboard shortcut `/` on desktop. Results show name, category, and tool icon. |
| Buttons | One filled primary action per work area. Secondary actions are outlined or text buttons. Loading disables repeat runs. |
| Inputs | Labels above controls, help text below, errors next to the field. No placeholder-only labels. |
| Drop zone | Large button-like target with browse action; supports drag/drop and keyboard. File type and size shown before selection. |
| File list | Filename and size with a 44 px actions menu for Move up, Move down, and Remove. Drag reorder may be added alongside these keyboard-accessible actions. |
| Options | No more than four visible choices; use chips for short choices and labeled selects for longer lists. |
| Progress | Determinate bar when known, step label otherwise. Always give a cancel or safe leave explanation. |
| Result card | Clear status, primary download/copy, secondary “Send to another tool,” relevant metadata. |
| Badges | Category, AI, Free, and Pro use text as well as color. |
| Upgrade prompt | Appears at the result or limit boundary, never blocks the first allowed utility/email run. |
| Ad slot | Layout reservation only; hidden by default. Never interrupt form-to-result reading order. |
| Footer | Privacy, help, and legal destinations. |

## Shared tool page template

1. Breadcrumb and category, tool title, one-sentence value statement.
2. Optional family switcher (PDF jobs) before the form.
3. Work card: input, up to four options, one main action.
4. Inline privacy notice beside the file input. In the real product it must reflect the implemented storage behavior. During the sample-data phase it will say that the preview does not upload files.
5. Result card directly below the action on mobile; desktop may place it beside the form after a run. Result actions: download or copy, then send to another tool.
6. Short how-it-works, FAQ, related tools below the work area for search visitors.

Desktop uses a 12-column grid with a maximum 1200 px content width. The work area occupies 8 columns; a quiet help/status rail occupies 4. Mobile uses one column and keeps the main action visible without sideways scrolling. The result follows the action in document order. An inactive ad reservation can sit in the desktop rail and another below the tool content; neither takes space while switched off.

### States in the same layout

| State | Visible change and next action |
| --- | --- |
| Empty | Drop zone, supported formats, file limit, and disabled run action. |
| File selected | File list with size and reorder/remove controls; action enabled. |
| Running | Inputs locked, progress step and bar, no duplicate run. |
| Done | Result card with file size change, download, and send action. |
| Error | Plain reason beside the work area and a retry action; preserve selected files where possible. |
| Limit reached | Explain limit and reset timing; show plan prompt without claiming an unlimited AI tier. |
| Sign-up prompt | After an allowed anonymous result, offer saving/history. Document chat and spreadsheet analyst instead require sign-up before their first run under the brief’s default. |

## PDF toolkit template

The first detailed design is **Merge PDF**. It uses the shared page layout plus a seven-job switcher: Merge, Split, Compress, Reorder, PDF to Word, Word to PDF, PDF to images. Each job has its own search-friendly URL and text, while the shell and controls stay consistent. Merge shows a multi-file list with move controls. Split and Reorder replace that area with page thumbnails and page selection. Compress emphasizes the before/after size in the result. Conversion jobs show source and output format. The first visual board is in `pdf-tool-template.svg`.

The PDF family needs a small manifest decision before implementation: keep one tool folder but give each job its own page slug and SEO entry. The shared template can render these job variants without seven copies of the page code.

## Review points

1. Approve or change the blue accent and restrained visual direction.
2. Approve the work-card layout and the order of input → options → action → result.
3. Approve one PDF family with seven separate URLs and a shared switcher.

The Next.js preview implements this direction with sample data. PDF pages show empty, selected, running, result, error, limit, and sign-up states through the interaction flow. Real file processing, billing, ads, authentication, and backend work remain later phases.
