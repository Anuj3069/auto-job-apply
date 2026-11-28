import express from "express";
import dotenv from "dotenv";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

dotenv.config();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.join(__dirname, "data");
const JOBS_FILE = path.join(DATA_DIR, "jobs.json");
const PROFILE_FILE = path.join(DATA_DIR, "profile.json");
const DISCOVERED_FILE = path.join(DATA_DIR, "discovered-jobs.json");

app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

async function readJson(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, "utf8")); }
  catch { return fallback; }
}
async function writeJson(file, data) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(file, JSON.stringify(data, null, 2), "utf8");
}
function getAI() {
  if (!process.env.GEMINI_API_KEY) {
    const error = new Error("GEMINI_API_KEY is missing. Add it to your .env file.");
    error.status = 400;
    throw error;
  }
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
}
async function geminiJson(prompt) {
  const ai = getAI();
  const response = await ai.models.generateContent({
    model: process.env.GEMINI_MODEL || "gemini-3.8-flash",
    contents: prompt,
    config: { responseMimeType: "application/json", temperature: 0.25 }
  });
  const raw = response.text || "{}";
  try { return JSON.parse(raw); }
  catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error("Gemini returned an unexpected response. Please try again.");
  }
}

function getJobSearchTerms(profile) {
  const base = [profile.headline, ...(profile.skills || [])];
  return [...new Set(base.join(" ").split(/[^a-zA-Z0-Z+.#]+/).filter(word => word.length >= 2))];
}

function calculatePublicJobFit(profile, job) {
  const text = `${job.title || ""} ${job.description || ""} ${job.tags?.join(" ") || ""}`.toLowerCase();
  const skills = (profile.skills || []).map(skill => String(skill).toLowerCase()).filter(Boolean);
  const matched = skills.filter(skill => text.includes(skill));
  const headlineTerms = String(profile.headline || "").toLowerCase().split(/[^a-zA-Z0-9+.#]+/).filter(term => term.length >= 4);
  const headlineMatches = headlineTerms.filter(term => text.includes(term));
  const skillScore = skills.length ? (matched.length / skills.length) * 75 : 0;
  const headlineScore = headlineTerms.length ? (headlineMatches.length / headlineTerms.length) * 25 : 0;
  const score = Math.round(skillScore + headlineScore);
  return { fitScore: Math.min(score, 100), matchedSkills: [...new Set([...matched, ...headlineMatches])] };
}

async function discoverPublicJobs() {
  const profile = await readJson(PROFILE_FILE, {});
  const existing = await readJson(DISCOVERED_FILE, []);
  const jobs = [];

  const remotiveUrl = "https://remotive.com/api/remote-jobs?limit=50";
  const remotiveResponse = await fetch(remotiveUrl);
  if (remotiveResponse.ok) {
    const remotive = await remotiveResponse.json();
    for (const item of remotive.jobs || []) {
      const job = {
        id: `remotive-${item.id || item.url}`,
        source: "Remotive",
        title: item.title,
        company: item.company_name,
        location: item.candidate_required_location || "Remote",
        url: item.url,
        description: item.description || "",
        tags: item.tags || [],
        publishedAt: item.publication_date || null
      };
      jobs.push(job);
    }
  }

  const arbeitnowResponse = await fetch("https://www.arbeitnow.com/api/job-board-api");
  if (arbeitnowResponse.ok) {
    const arbeitnow = await arbeitnowResponse.json();
    for (const item of arbeitnow.data || []) {
      const job = {
        id: `arbeitnow-${item.slug || item.url}`,
        source: "Arbeitnow",
        title: item.title,
        company: item.company_name,
        location: item.location || "Location not specified",
        url: item.url,
        description: item.description || "",
        tags: item.tags || [],
        publishedAt: item.created_at ? new Date(item.created_at * 1000).toISOString() : null
      };
      jobs.push(job);
    }
  }

  const byUrl = new Map(existing.map(job => [job.url, job]));
  for (const job of jobs) {
    const fit = calculatePublicJobFit(profile, job);
    if (fit.fitScore >= 40 && job.url && !byUrl.has(job.url)) {
      byUrl.set(job.url, {
        ...job,
        fitScore: fit.fitScore,
        matchingSkills: fit.matchedSkills,
        discoveredAt: new Date().toISOString(),
        status: "New"
      });
    }
  }

  const discovered = [...byUrl.values()].sort((a, b) =>
    new Date(b.discoveredAt || b.publishedAt || 0) - new Date(a.discoveredAt || a.publishedAt || 0)
  ).slice(0, 100);
  await writeJson(DISCOVERED_FILE, discovered);
  return discovered;
}

app.get("/api/profile", async (_req, res) => {
  res.json(await readJson(PROFILE_FILE, {}));
});
app.put("/api/profile", async (req, res) => {
  const current = await readJson(PROFILE_FILE, {});
  const updated = { ...current, ...req.body };
  await writeJson(PROFILE_FILE, updated);
  res.json(updated);
});
app.get("/api/jobs", async (_req, res) => {
  res.json(await readJson(JOBS_FILE, []));
});
app.post("/api/jobs", async (req, res) => {
  const jobs = await readJson(JOBS_FILE, []);
  const job = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), status: "Saved", ...req.body };
  jobs.unshift(job);
  await writeJson(JOBS_FILE, jobs);
  res.status(201).json(job);
});
app.patch("/api/jobs/:id", async (req, res) => {
  const jobs = await readJson(JOBS_FILE, []);
  const index = jobs.findIndex(j => j.id === req.params.id);
  if (index < 0) return res.status(404).json({ error: "Job not found" });
  jobs[index] = { ...jobs[index], ...req.body, updatedAt: new Date().toISOString() };
  await writeJson(JOBS_FILE, jobs);
  res.json(jobs[index]);
});
app.delete("/api/jobs/:id", async (req, res) => {
  const jobs = await readJson(JOBS_FILE, []);
  await writeJson(JOBS_FILE, jobs.filter(j => j.id !== req.params.id));
  res.status(204).end();
});

app.post("/api/analyze", async (req, res) => {
  try {
    const { title, company, location, url, description } = req.body || {};
    if (!description?.trim()) return res.status(400).json({ error: "Paste the job description first." });
    const profile = await readJson(PROFILE_FILE, {});
    const result = await geminiJson(`
You are a careful job-search assistant. Analyze the job against the candidate profile.
Do not invent candidate experience, projects, metrics, certifications, notice period, or qualifications.
Treat unknown information as unknown. Be candid about gaps. Do not recommend applying when mandatory requirements are clearly unmet.
Return JSON only with keys:
fitScore (integer 0-100), recommendation ("Strong match"|"Possible match"|"Not recommended"),
matchingSkills (string[]), missingSkills (string[]), concerns (string[]),
summary (string), tailoredHeadline (string), resumeKeywords (string[]),
screeningQuestions (array of objects {question, suggestedAnswer, needsUserInput:boolean}).
Candidate profile: ${JSON.stringify(profile)}
Job: ${JSON.stringify({title, company, location, url, description})}
Score fit based on role relevance, seniority, skills, location and company preferences.
For salary, do not assume a salary is offered if not stated.
`);
    const score = Number(result.fitScore);
    let autoQueued = false;
    if (Number.isFinite(score) && score > 75) {
      const jobs = await readJson(JOBS_FILE, []);
      const duplicate = jobs.some(job =>
        (url && job.url && job.url === url) ||
        (title && company && job.title === title && job.company === company)
      );
      if (!duplicate) {
        jobs.unshift({
          id: crypto.randomUUID(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          status: "To Apply",
          title, company, location, url, description,
          fitScore: score,
          recommendation: result.recommendation
        });
        await writeJson(JOBS_FILE, jobs);
        autoQueued = true;
      }
    }
    res.json({ ...result, autoQueued, meetsThreshold: Number.isFinite(score) && score > 75, threshold: 75 });
  } catch (e) { res.status(e.status || 500).json({ error: e.message || "Analysis failed" }); }
});

app.post("/api/answers", async (req, res) => {
  try {
    const { job, questions } = req.body || {};
    if (!Array.isArray(questions) || !questions.length) return res.status(400).json({ error: "Add at least one application question." });
    const profile = await readJson(PROFILE_FILE, {});
    const result = await geminiJson(`
Create concise, truthful draft answers for the candidate's application questions.
Never fabricate facts. If a question needs missing information, clearly mark it NEEDS YOUR INPUT and ask for the missing detail instead of guessing.
Return JSON only: {"answers":[{"question":"...","answer":"...","needsUserInput":true|false}]}.
Candidate profile: ${JSON.stringify(profile)}
Job details: ${JSON.stringify(job || {})}
Questions: ${JSON.stringify(questions)}
`);
    res.json(result);
  } catch (e) { res.status(e.status || 500).json({ error: e.message || "Answer generation failed" }); }
});

app.get("/api/health", (_req, res) => res.json({
  ok: true, geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
  model: process.env.GEMINI_MODEL || "gemini-3.8-flash"
}));

app.get("/api/discovered-jobs", async (_req, res) => {
  res.json(await readJson(DISCOVERED_FILE, []));
});

app.post("/api/discovered-jobs/search", async (_req, res) => {
  try {
    res.json(await discoverPublicJobs());
  } catch (e) {
    res.status(502).json({ error: `Public job search failed: ${e.message}` });
  }
});

app.listen(PORT, () => console.log(`Gemini Job Copilot running at http://localhost:${PORT}`));
