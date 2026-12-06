# FocusBleed — Deep Work & Attention Tax Tracker

FocusBleed is a zero-dependency vanilla HTML, CSS, and JavaScript web application that tracks deep-work blocks alongside the real cognitive cost of context switching (**Attention Tax**).

## What It Does

- **Deep-Work Block Timer**: Supports 25m, 45m, 60m, and 90m focus presets with overtime tracking, live progress bar, and keyboard shortcuts (`Space` to start/pause, `I` to quick-log an interruption).
- **Attention Tax Calculator**: Multiplies each logged context switch by a configurable recovery penalty (default: `15 min`) plus direct distraction minutes to compute **Net Deep Work** and **Focus Efficiency %**.
- **One-Click Interruption Logger**: Categorizes distractions (`Chat / Email`, `Phone / Alerts`, `Tab Drift`, `People / Meetings`, `Internal Urge`, `Other`) with optional notes and optional automatic browser tab-switch detection (`visibilitychange`).
- **Leak Analytics & Persistence**: Stores settings, active sessions, and completed block logs in `localStorage`, visualizes top attention leak sources, includes a 1-click **Load Demo Data** button, and exports RFC-4180 compliant **CSV** logs.

## Folder Structure

```text
focusbleed/
├── index.html       # Semantic application markup and accessible controls
├── css/
│   └── styles.css   # Responsive dark-slate UI styles and layout grid
├── js/
│   └── app.js       # Timer state machine, Attention Tax engine, localStorage, CSV export
├── .gitignore       # Standard OS/editor ignore rules
└── README.md        # Documentation, local run steps, and deployment guide
```

## How to Run Locally

1. **Direct Browser Open (Fastest)**:
   - Extract `focusbleed.zip`.
   - Double-click `focusbleed/index.html` to open it directly in any modern browser (Chrome, Edge, Firefox, Safari). No build tools, Node.js, or internet connection required.

2. **Local Static Server (Optional)**:
   ```bash
   cd focusbleed
   python -m http.server 8000
   ```
   Then visit `http://localhost:8000`.

## How to Deploy

Because FocusBleed is 100% static HTML, CSS, and JavaScript, you can deploy the `focusbleed/` folder to any static host in under a minute:

- **GitHub Pages**:
  1. Push the contents of `focusbleed/` to a GitHub repository.
  2. Open **Settings → Pages**, select the `main` branch and `/ (root)` folder, and click **Save**.
- **Netlify Drop**:
  1. Go to [app.netlify.com/drop](https://app.netlify.com/drop).
  2. Drag and drop the `focusbleed/` folder onto the page to get a live HTTPS URL immediately.
- **Vercel / Cloudflare Pages**:
  1. Import your repository or upload the `focusbleed/` directory with no build command and output directory `.`.
