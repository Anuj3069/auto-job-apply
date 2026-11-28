let profile = {};
let currentJob = {};
let latestAnalysis = null;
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
  $("jobsList").innerHTML = jobs.length ? jobs.map(j=>`
    <div class="job"><div><strong>${esc(j.title || "Untitled role")}</strong><small>${esc(j.company||"Company not specified")} · ${esc(j.location||"Location not specified")} · ${esc(j.recommendation||"Not analyzed")}</small><small>${esc(j.url||"")}</small></div>
    <div><select data-status="${esc(j.id)}"><option ${j.status==="Saved"?"selected":""}>Saved</option><option ${j.status==="To Apply"?"selected":""}>To Apply</option><option ${j.status==="Applied"?"selected":""}>Applied</option><option ${j.status==="Interview"?"selected":""}>Interview</option><option ${j.status==="Rejected"?"selected":""}>Rejected</option><option ${j.status==="Closed"?"selected":""}>Closed</option></select><button class="copy" data-delete="${esc(j.id)}">Delete</button></div></div>`).join("") : `<p class="muted">No saved jobs yet. Analyze a role and save it to your tracker.</p>`;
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
  if(e.target.matches("[data-status]")) { await api(`/api/jobs/${e.target.dataset.status}`,{method:"PATCH",body:JSON.stringify({status:e.target.value})}); }
});
$("jobsList").addEventListener("click",async e=>{
  const btn=e.target.closest("[data-delete]");
  if(btn && confirm("Delete this saved job?")) { await api(`/api/jobs/${btn.dataset.delete}`,{method:"DELETE"}); await loadJobs(); }
});
(async()=>{
  try {
    const health=await api("/api/health");
    $("apiStatus").textContent=health.geminiConfigured?`Gemini connected · ${health.model}`:"Gemini API key not configured";
    profile=await api("/api/profile"); renderProfile(); await loadJobs();
  } catch(e) { $("apiStatus").textContent="Server connection error"; }
})();
