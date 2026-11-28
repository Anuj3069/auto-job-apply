let profile = {};
let currentJob = {};
let latestAnalysis = null;
let reminderTimer = null;
let publicSearchTimer = null;
const $ = (id) => document.getElementById(id);
const show = (el) => el.classList.remove("hidden");
const hide = (el) => el.classList.add("hidden");
const esc = (s="") => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function api(url, options={}) {
  const response = await fetch(url, {headers:{"Content-Type":"application/json"}, ...options});
  if (!response.ok) {
    const body = await response.json().catch(()=>({}));
    throw new Error(body.error || `Request failed (${response.status})`);
  }
  return response.status === 204 ? null : response.json();
}
function renderProfile() {
  $("profileSummary").innerHTML = `
    <div class="summaryLine"><strong>${esc(profile.name)}</strong> · ${esc(profile.experienceYears)} years</div>
    <div class="summaryLine">${esc(profile.headline)}</div>
    <div class="summaryLine">${esc(profile.currentLocation)} · ${esc((profile.preferredLocations||[]).join(", "))}</div>
    <div class="summaryLine">Current CTC: ₹${esc(profile.currentCtcLpa)} LPA · Target: ₹${esc(profile.targetCtcMinLpa)}–₹${esc(profile.targetCtcMaxLpa)} LPA</div>
    <div class="chips">${(profile.skills||[]).map(s=>`<span class="chip">${esc(s)}</span>`).join("")}</div>`;
  $("email").value = profile.email || "";
  $("phone").value = profile.phone || "";
  $("noticePeriod").value = profile.noticePeriod || "";
  $("resumeText").value = profile.resumeText || "";
}
async function loadJobs() {
  const jobs = await api("/api/jobs");
  $("jobCount").textContent = `${jobs.length} jobs`;

  const appliedJobs = jobs.filter(j => j.status === "Applied");
  $("appliedCount").textContent = appliedJobs.length;
  const platformCounts = {LinkedIn:0, Naukri:0, Indeed:0, Foundit:0, Other:0};
  appliedJobs.forEach(j => {
    const platform = j.platform || "Other";
    if (Object.prototype.hasOwnProperty.call(platformCounts, platform)) platformCounts[platform]++;
    else platformCounts.Other++;
  });
  $("linkedinCount").textContent = platformCounts.LinkedIn;
  $("naukriCount").textContent = platformCounts.Naukri;
  $("indeedCount").textContent = platformCounts.Indeed;
  $("founditCount").textContent = platformCounts.Foundit;
  $("otherCount").textContent = platformCounts.Other;

  $("jobsList").innerHTML = jobs.length ? jobs.map(j=>{
    const platform = j.platform || "Other";
    const applicationDate = j.applicationDate || "";
    const appliedMeta = j.status === "Applied"
      ? `<small class="appliedMeta">Applied via ${esc(platform)}${applicationDate ? ` on ${esc(applicationDate)}` : ""}</small>`
      : "";

    const statusOptions = ["Saved","To Apply","Applied","Interview","Rejected","Closed"]
      .map(option => `<option ${j.status === option ? "selected" : ""}>${option}</option>`).join("");
    const platformOptions = ["LinkedIn","Naukri","Indeed","Foundit","Other"]
      .map(option => `<option ${platform === option ? "selected" : ""}>${option}</option>`).join("");

    return `<div class="job">
      <div>
        <strong>${esc(j.title || "Untitled role")}</strong>
        <small>${esc(j.company||"Company not specified")} · ${esc(j.location||"Location not specified")} · ${esc(j.recommendation||"Not analyzed")}</small>
        <small>${esc(j.url||"")}</small>
        ${appliedMeta}
      </div>
      <div class="jobActions">
        <select data-status="${esc(j.id)}">${statusOptions}</select>
        <select data-platform="${esc(j.id)}" aria-label="Application platform">${platformOptions}</select>
        <input class="applicationDate" type="date" data-application-date="${esc(j.id)}" value="${esc(applicationDate)}" aria-label="Application date">
        <button class="copy" data-delete="${esc(j.id)}">Delete</button>
      </div>
    </div>`;
  }).join("") : `<p class="muted">No saved jobs yet. Analyze a role and save it to your tracker.</p>`;
}
async function loadDiscoveredJobs() {
  const jobs = await api("/api/discovered-jobs");
  $("discoveredJobs").innerHTML = jobs.length ? jobs.map(job=>`
    <div class="job">
      <div>
        <strong>${esc(job.title || "Untitled role")}</strong>
        <small>${esc(job.company || "Company not specified")} · ${esc(job.location || "Location not specified")} · ${esc(job.source || "Public feed")}</small>
        <small>Fit: ${esc(job.fitScore || 0)}% · ${esc((job.matchingSkills || []).join(", "))}</small>
        ${job.url ? `<a href="${esc(job.url)}" target="_blank" rel="noreferrer">Open public job</a>` : ""}
      </div>
      <span class="tag">${esc(job.status || "New")}</span>
    </div>`).join("") : `<p class="muted">No matching public jobs yet.</p>`;
}
$("jobForm").addEventListener("submit", async e => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.currentTarget).entries());
  currentJob = data;
  $("analysis").innerHTML = "<p>Gemini is reviewing the job against your profile…</p>";
  show($("analysis"));
  try {
    latestAnalysis = await api("/api/analyze",{method:"POST",body:JSON.stringify(data)});
    const a = latestAnalysis;
    const eligibleForAutoQueue = a.autoQueued === true;
    await loadJobs();
    
    $("analysis").innerHTML = `
      <div class="score">${esc(a.fitScore ?? "—")}/100</div><strong>${esc(a.recommendation||"Analysis complete")}</strong>
      ${eligibleForAutoQueue ? '<p class="autoQueueNotice"><strong>Queued for application review.</strong> This role exceeded the 75% threshold and was added as “To Apply”.</p>' : ""}
      <p>${esc(a.summary||"")}</p>
      <h3>Matching skills</h3><div class="chips">${(a.matchingSkills||[]).map(x=>`<span class="chip">${esc(x)}</span>`).join("")}</div>
      <h3>Skill gaps</h3><div class="chips">${(a.missingSkills||[]).map(x=>`<span class="chip">${esc(x)}</span>`).join("")}</div>
      <h3>Concerns</h3><ul>${(a.concerns||[]).map(x=>`<li>${esc(x)}</li>`).join("")}</ul>
      <h3>Suggested resume headline</h3><p>${esc(a.tailoredHeadline||"")}</p>
      <h3>Keywords to highlight (only if truthful)</h3><div class="chips">${(a.resumeKeywords||[]).map(x=>`<span class="chip">${esc(x)}</span>`).join("")}</div>
      ${eligibleForAutoQueue ? '<button id="saveJob" class="secondary" type="button" disabled>Already queued for review</button>' : '<button id="saveJob" class="primary" type="button">Save job to tracker</button>'}`;
    if (!eligibleForAutoQueue) $("saveJob").addEventListener("click", async()=>{
      await api("/api/jobs",{method:"POST",body:JSON.stringify({...currentJob,fitScore:a.fitScore,recommendation:a.recommendation,status:"Saved"})});
      await loadJobs(); $("saveJob").textContent="Saved to tracker";
    });
  } catch(err) { $("analysis").innerHTML = `<p>${esc(err.message)}</p>`; }
});
$("editProfile").addEventListener("click",()=>{ $("profileEditor").classList.toggle("hidden"); });
$("saveProfile").addEventListener("click",async()=>{
  profile = await api("/api/profile",{method:"PUT",body:JSON.stringify({
    email:$("email").value, phone:$("phone").value,
    noticePeriod:$("noticePeriod").value, resumeText:$("resumeText").value
  })});
  renderProfile(); hide($("profileEditor")); alert("Profile saved locally.");
});
$("generateAnswers").addEventListener("click",async()=>{
  const questions = $("questions").value.split("\n").map(x=>x.trim()).filter(Boolean);
  if(!questions.length) return alert("Paste at least one application question.");
  $("answers").innerHTML="<p>Drafting answers with Gemini…</p>"; show($("answers"));
  try {
    const result = await api("/api/answers",{method:"POST",body:JSON.stringify({job:currentJob,questions})});
    $("answers").innerHTML=(result.answers||[]).map((a,i)=>`
      <div class="answer"><div class="answerHead"><span>${esc(a.question)}</span><button class="copy" data-copy="${i}">Copy answer</button></div>
      <p>${esc(a.answer)}</p>${a.needsUserInput?'<span class="tag">Needs your input</span>':""}</div>`).join("");
    $("answers").querySelectorAll("[data-copy]").forEach(btn=>btn.addEventListener("click",()=>{
      const answer=result.answers[Number(btn.dataset.copy)].answer;
      navigator.clipboard.writeText(answer); btn.textContent="Copied";
    }));
  } catch(err) { $("answers").innerHTML=`<p>${esc(err.message)}</p>`; }
});
$("jobsList").addEventListener("change",async e=>{
  if(e.target.matches("[data-status]")) {
    const updates = {status:e.target.value};
    if(e.target.value === "Applied") updates.applicationDate = new Date().toISOString().slice(0,10);
    await api(`/api/jobs/${e.target.dataset.status}`,{method:"PATCH",body:JSON.stringify(updates)});
    await loadJobs();
  }
  if(e.target.matches("[data-platform]")) {
    await api(`/api/jobs/${e.target.dataset.platform}`,{method:"PATCH",body:JSON.stringify({platform:e.target.value})});
    await loadJobs();
  }
  if(e.target.matches("[data-application-date]")) {
    await api(`/api/jobs/${e.target.dataset.applicationDate}`,{method:"PATCH",body:JSON.stringify({applicationDate:e.target.value})});
    await loadJobs();
  }
});
$("jobsList").addEventListener("click",async e=>{
  const btn=e.target.closest("[data-delete]");
  if(btn && confirm("Delete this saved job?")) { await api(`/api/jobs/${btn.dataset.delete}`,{method:"DELETE"}); await loadJobs(); }
});
async function checkQueuedJobsAndNotify() {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const jobs = await api("/api/jobs");
  const queued = jobs.filter(j => j.status === "To Apply" || (Number(j.fitScore) > 75 && j.status !== "Applied"));
  if (queued.length) {
    new Notification("Job application reminder", {
      body: `${queued.length} job${queued.length === 1 ? "" : "s"} are waiting for your review.`,
      tag: "job-review-reminder"
    });
  }
  $("reminderStatus").textContent = queued.length
    ? `${queued.length} job${queued.length === 1 ? "" : "s"} waiting for review. Next check in 30 minutes.`
    : "No queued jobs waiting for review. Next check in 30 minutes.";
}

function startReminder() {
  if (reminderTimer) clearInterval(reminderTimer);
  checkQueuedJobsAndNotify().catch(()=>{});
  reminderTimer = setInterval(checkQueuedJobsAndNotify, 30 * 60 * 1000);
}

$("enableNotifications").addEventListener("click", async()=>{
  if (!("Notification" in window)) {
    $("reminderStatus").textContent = "Browser notifications are not supported here.";
    return;
  }
  const permission = await Notification.requestPermission();
  if (permission === "granted") {
    $("reminderStatus").textContent = "Reminders enabled. The first check starts now.";
    $("enableNotifications").textContent = "Notifications enabled";
    startReminder();
  } else {
    $("reminderStatus").textContent = "Notification permission was not granted.";
  }
});

$("testNotification").addEventListener("click", async()=>{
  if (!("Notification" in window) || Notification.permission !== "granted") {
    $("reminderStatus").textContent = "Enable browser notifications first.";
    return;
  }
  new Notification("Gemini Job Copilot", {body:"Browser reminders are working."});
});
(async()=>{
  if ("Notification" in window && Notification.permission === "granted") {
    $("enableNotifications").textContent = "Notifications enabled";
    $("reminderStatus").textContent = "Reminders enabled. The first check starts now.";
    startReminder();
  }
  try {
    startPublicSearch();
    await loadDiscoveredJobs();
    const health=await api("/api/health");
    $("apiStatus").textContent=health.geminiConfigured?`Gemini connected · ${health.model}`:"Gemini API key not configured";
    profile=await api("/api/profile"); renderProfile(); await loadJobs();
  } catch(e) { $("apiStatus").textContent="Server connection error"; }
})();
async function searchPublicJobs(showMessage=true) {
  const before = await api("/api/discovered-jobs");
  const beforeUrls = new Set(before.map(job => job.url));
  $("searchPublicJobs").disabled = true;
  $("searchPublicJobs").textContent = "Searching…";
  try {
    const jobs = await api("/api/discovered-jobs/search", {method:"POST", body:"{}"});
    await loadDiscoveredJobs();
    const newJobs = jobs.filter(job => job.url && !beforeUrls.has(job.url));
    if (newJobs.length && "Notification" in window && Notification.permission === "granted") {
      new Notification(`${newJobs.length} matching job${newJobs.length === 1 ? "" : "s"} found`, {
        body: newJobs.slice(0,3).map(job => job.title).join(" • "),
        tag: "public-job-discovery"
      });
    }
  } finally {
    $("searchPublicJobs").disabled = false;
    $("searchPublicJobs").textContent = "Search now";
  }
}
$("searchPublicJobs").addEventListener("click", ()=>searchPublicJobs(true).catch(err=>alert(err.message)));
