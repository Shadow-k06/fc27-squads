# FC 27 objective squads

A squad builder for EA Sports FC 27 Ultimate Team objectives. Tick objectives, see
what they ask and pay, and get starting XIs built from your own club.

This copy runs for free without Claude:

- **The page** (`index.html`) is hosted on GitHub Pages.
- **Objectives** (`objectives.json`) are read from [FUT.GG](https://www.fut.gg/objectives/)
  every evening by a GitHub Actions job (`.github/workflows/update-objectives.yml`,
  script in `scripts/`). It reads only the public objective pages, one at a time, and
  runs none of fut.gg's code.
- **Your club and settings** stay in your own browser (localStorage). Nothing about
  your club is uploaded here.
- **The bookmark** (from the page's "Get the bookmark" button) exports your club from
  the EA Web App and sends squads into your squad named "Objectives". It only reads
  your club and only changes that one squad; it never buys, sells or lists anything.

## Running the update by hand

Actions tab → "Update objectives and publish page" → **Run workflow**.

If a run fails (for example because fut.gg changed its pages or blocked the request),
the page keeps showing the last objectives that were read successfully.
