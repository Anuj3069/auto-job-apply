# Gemini Job Copilot

A local, Windows-friendly job-search assistant for LinkedIn, Naukri, Indeed and Foundit.

## What it does

- Keeps a local candidate profile based on the information already supplied.
- Analyzes job descriptions pasted by you using Gemini.
- Scores role fit and identifies matching skills, gaps and concerns.
- Drafts truthful screening-question answers.
- Lets you copy answers and track saved/applied/interview roles.
- Opens the four job platforms for manual browsing.

## Important limitations

This project intentionally does **not** automate login, scrape job sites, solve CAPTCHAs, click Apply/Submit, or bulk-submit applications. Platform rules restrict unauthorized automation. You manually open each platform, copy a job description into the app, review Gemini's output, and complete the application yourself. Do not use generated answers without checking every detail.

## Requirements

- Windows 10/11
- Node.js 22 or newer
- Gemini API key from Google AI Studio

A Gemini paid chat subscription does not automatically include Gemini API usage. API access and quotas are managed separately in Google AI Studio. Check your API usage and billing there.

## Setup on Windows

1. Extract this ZIP to a folder, for example `C:\\Gemini-Job-Copilot`.
2. Install Node.js 22+ from https://nodejs.org/.
3. Open PowerShell in the extracted folder.
4. Install dependencies:

   ```powershell
   npm install
   ```

5. Copy `.env.example` to `.env`:

   ```powershell
   Copy-Item .env.example .env
   ```

6. Open `.env` and paste your Gemini API key after `GEMINI_API_KEY=`.
   Get/create the key at https://aistudio.google.com/app/apikey.
7. Start the app:

   ```powershell
   npm start
   ```

8. Open http://localhost:3000 in Chrome or Edge.

## First-time profile setup

The profile is prefilled with known information:
- Anuj Gupta, 4.9 years' experience
- Full Stack Developer
- Verdantis, since September 2025
- Angular, React.js, TypeScript, JavaScript, Node.js, Express.js, MongoDB, REST APIs, AWS, JWT/OAuth and Jest
- Mumbai; preferred locations include Pune, Bengaluru and Hyderabad
- Current CTC approximately ₹10.5 LPA; target ₹16–20 LPA
- B.E. Computer Engineering

Open **Edit** and add your email, phone, notice period and resume text. Review `data/profile.json` and correct anything that has changed.

## Daily workflow

1. Open LinkedIn / Naukri / Indeed / Foundit from the app.
2. Search manually using your preferred role and location filters.
3. Open a relevant job and copy its description and URL.
4. Paste the details into **Analyze a job**.
5. Review fit score, concerns and skill gaps.
6. Save suitable roles to the tracker.
7. Paste application screening questions into **Application answers**.
8. Review and edit each answer. Copy it into the job site's form yourself.
9. Verify all fields and submit manually.

## Privacy and security

- The app runs on your computer and stores the profile and job tracker in the local `data` folder.
- The Gemini API key stays in `.env` and is not sent to the browser.
- Job descriptions and candidate profile content are sent to Gemini when you request analysis or answer generation. Do not paste confidential employer information.
- Do not commit `.env` or share it.
- This starter app has no login/authentication. Keep it bound to your own computer; do not expose port 3000 to a public network.

## Troubleshooting

- **Gemini API key not configured:** check `.env` and restart the server.
- **Model not available:** change `GEMINI_MODEL` in `.env` to a model currently enabled for your AI Studio API key.
- **Port already in use:** change `PORT=3001` in `.env`, restart, and open http://localhost:3001.
- **Node version:** run `node -v`; use Node.js 22 or newer.

## Deploy to Render

1. Push this repository to GitHub.
2. In Render, choose **New > Blueprint** and select the repository.
3. Render reads `render.yaml` automatically.
4. Set `GEMINI_API_KEY` in the Render environment settings.
5. Deploy and open the generated `*.onrender.com` URL.

The free Render filesystem is ephemeral. Profile and job data stored in `data/` may reset when the service restarts unless a persistent disk is configured. Do not expose the service publicly without authentication.

## Project structure

```text
gemini-job-copilot/
  data/
    profile.json
  public/
    app.js
    index.html
    styles.css
  .env.example
  .gitignore
  package.json
  server.js
  README.md
```
