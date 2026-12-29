# India Metro Watch

Tracks new metro lines across India: projects approved or started, and lines or sections opened. Every Mumbai line is shown in detail.

## What it does

- **Website**: a bar for every line showing which sections are open, under construction, approved or proposed, with dates, targets and lengths. Each city has a timeline of what opens next, soonest first. Search by city or line.
- **Daily check**: a GitHub Action reads Google News and The Metro Rail Guy once a day at about 07:47 India time and adds what it finds to the site.
- **Alerts**: a scheduled task in Claude reads `site/data/events.json` each day and sends a message only when there is a newly confirmed project or opening.

An opening or new project counts as confirmed when two different publishers report it. Trial runs, delays, targets and single-source reports appear under Updates > Everything, and never trigger an alert.

## Limits

- Headlines are sorted by rules, not read by a person, so an occasional mistake is possible. Each update links to its source.
- News updates itself, but the line details in `site/data/lines.json` do not. They were compiled from Wikipedia and news reports on the date shown in the site footer. Edit that file when a section opens.

## Run it yourself

Needs Node 20 or newer. There is nothing to install.

```bash
npm test
```

```bash
npm run check
```

```bash
npm start
```

## Files

| Path | Purpose |
| --- | --- |
| `site/` | The website, as plain HTML, CSS and JavaScript |
| `site/data/lines.json` | Cities, lines and sections |
| `site/data/events.json` | Updates found so far |
| `scripts/check.mjs` | The daily check |
| `scripts/classify.mjs` | Rules that decide what a headline means |
| `.github/workflows/daily.yml` | Daily schedule and publishing |
