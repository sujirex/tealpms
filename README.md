# TealPMS — ship project management

Planning and control for ship newbuilds, conversions, refits and dry-docks, in the browser:
schedule with critical path, earned value, progress by ship zone, labour loading, inspections and punch list.

Live: https://tealpms.sujikumar.com

## Pages

| Page | What it does |
|---|---|
| Overview (`/`) | Physical progress, forecast delivery vs contract, SPI/SPI(t), CPI/EAC, ship profile coloured by zone progress, S-curve, critical path, 14-day look-ahead, quality, activity |
| Ship by zone (`/ship/`) | Profile and main-deck plan; each zone's earned vs planned progress, work packages, punch items and inspections |
| Schedule (`/schedule/`) | Gantt: forecast bars with progress, baseline bars, critical path, FS/SS/FF links, today and contract lines; group by phase, SFI or zone; week/month/quarter scale |
| Critical path (`/network/`) | Activity-on-node network (ES·duration·EF / code·name / LS·TF·LF), critical chain, float table |
| Work packages (`/work/`) | Filter, sort, inline progress, CSV export; editor drawer with predecessors (loop-checked), budget, hours, actual dates, cost and hours |
| Board (`/board/`) | Kanban by status with drag-and-drop or status list |
| Cost & earned value (`/cost/`) | BAC, PV, EV, AC, SV/CV, SPI/CPI, EAC/ETC/VAC, TCPI, earned schedule; S-curve; SPI/CPI trend; variance by SFI group and by package |
| Resources (`/resources/`) | Weekly man-hours by trade vs crew capacity (6-working-day weeks), editable crews |
| Inspections & punch (`/quality/`) | Class / owner / QA / flag inspections with results; punch list (A/B/C) with burn-down |
| Set-up & data (`/data/`) | Project and vessel particulars, working week, holidays, currency, zones, baseline, JSON backup/restore, CSV import/export, demo or empty project |
| Guide & method (`/guide/`) | How to use it and every formula |

## Method

- **CPM** in working days (Mon–Fri, Mon–Sat or 7-day week, minus holidays): forward/backward pass with FS, SS, FF links and lags; total and free float; loops detected and refused.
- **Forecast from the data date (today):** actual dates for finished work, remaining duration = duration × (1 − progress) for started work, nothing unstarted before today.
- **EVM** per ANSI/EIA-748 terms; PV linear over each package's baseline working days; **earned schedule** (Lipke) for SV(t) and SPI(t).
- **Resources:** remaining hours spread evenly over remaining forecast days, by trade, against headcount × hours/day × 6.
- **SFI Group System** coding (main groups 1–8 and common sub-groups).

## Data

One JSON document in `localStorage` (`tpms3-db`); nothing leaves the browser. The demo project (5,200 DWT coastal product tanker, Hull 2417) is generated relative to today and regenerated weekly until edited, so its dates never go stale. Data from TealPMS v2 (generic task tracker, `tpms2-*` keys) is not read; old `.html` URLs redirect to the new pages.

## Development

```
npm install
npm run dev        # local server
npm test           # calendar, CPM, EVM and demo-consistency tests
npm run build      # astro check + static build + dist/_headers (CSP) + sitemap
```

Static Astro site on Cloudflare Pages (build command `npm run build`, output `dist`). No third-party scripts; the Content-Security-Policy allows same-origin scripts only.

Built by [Suji Kumar C](https://sujikumar.com).
