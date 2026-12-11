<p align="center">
  <img src="images/chord_organizer_logo_thin.png" width="480" alt="Valdens Chord Organizer" />
</p>

<p align="center">
  A self-hosted chord book and stage viewer for busking and live gigs, built on Google's free tiers.
</p>

I built this because most chord library apps either lock your songbook behind monthly subscriptions, bury charts in ads, or break formatting on mobile when you're trying to play. Valdens Chord Organizer keeps your entire library in your own Firebase database, pulls and cleans up chords from Ultimate Guitar or Google Docs, and gives you a fast dark-mode stage viewer that costs $0/month to run.

If you're a musician who doesn't normally touch code, check out the [Easy Setup Guide](easy_guide.md) for a step-by-step walkthrough.

---

## Screenshots

### Library & Search

<p align="center">
  <img src="images/dashboard_main_view.png" width="95%" alt="Library Dashboard" />
</p>

### Stage Chord Viewer

<p align="center">
  <img src="images/song_chords_view.png" width="95%" alt="Stage Chord Viewer" />
</p>

### Library Stats

<p align="center">
  <img src="images/library_stats_view.png" width="95%" alt="Library Stats" />
</p>

---

## What it does

- Fast search and filtering across your library (title, artist, genre) with Bangers, Recorded, Unrecorded, and All tabs
- Live chord transposition, font size and line spacing sliders, hands-free auto-scroll, and Screen Wake Lock for stage use
- Smart Wrap that adapts to screen width and font size while keeping guitar tab blocks horizontally scrollable
- One-click chord import from Ultimate Guitar (via Scrape.do + Gemini Flash) and Google Docs
- Google SSO with an admin approval queue so strangers can't burn your API quotas
- Custom setlist playlists and genre breakdown stats
- Decoupled scraper module (`cloud-scraper/scraper-core.js`) if you want to wire it into a different backend or database

---

## Architecture

<p align="center">
  <img src="images/architecture.svg" width="100%" alt="Serverless Architecture" />
</p>

---

## Environment Variables

Keep all API keys and service credentials in environment variables - never commit them to the repo.

### Cloud Run (`cloud-scraper`)

- `FIREBASE_SERVICE_ACCOUNT` - JSON string for your Firebase Admin service account
- `GEMINI_API_KEY` - Google AI Studio API key
- `SCRAPE_DO_TOKEN` - Scrape.do proxy token for fetching Ultimate Guitar pages
- `APPS_SCRIPT_URL` - (Optional) Google Apps Script Web App URL for private Drive doc fallback
- `APPS_SCRIPT_SECRET` - (Optional) Shared secret between Cloud Run and Apps Script

### Google Apps Script (optional)

In Apps Script under **Project Settings -> Script Properties**:

- `GEMINI_API_KEY`
- `APPS_SCRIPT_SECRET`

---

## Local Development

Prerequisites: Node.js 18+, Firebase CLI, and Google Cloud SDK (`gcloud`).

### Frontend

```bash
cd frontend
npm install
npm run dev
```

### Cloud Run Scraper

```bash
cd cloud-scraper
npm install
npm start
```

---

## Deployment

### Frontend & Firestore Rules

```bash
cd frontend
npm run build
cd ..
npx firebase-tools deploy --only hosting,firestore --project <YOUR_PROJECT_ID>
```

### Cloud Run Scraper

```bash
cd cloud-scraper
gcloud run deploy chord-scraper \
  --source . \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --min-instances 0 \
  --max-instances 2 \
  --memory 512Mi \
  --cpu 1 \
  --project <YOUR_GCP_PROJECT_ID>
```

---

## License

[ISC](LICENSE)
