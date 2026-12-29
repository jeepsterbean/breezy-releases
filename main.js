import { endOpenSession, openSession, startSession, summarizeSessions } from "./activitySessions.js";

const ACTIVITIES = {
  "Get to know Breezy": { type: "Task", state: "Focusing" },
  Email: { type: "Admin", state: "Doing admin" },
  Break: { type: "Admin", state: "On break" },
  "Call the bank": { type: "One-off", state: "Doing one-off" },
  "Fix the Wi-Fi": { type: "One-off", state: "Doing one-off" },
};

const root = document.documentElement;
const byId = (id) => document.getElementById(id);
const all = (selector) => [...document.querySelectorAll(selector)];

/** An element with text children, so what the visitor types is never read as HTML. */
function element(tag, attributes, ...children) {
  const created = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) created.setAttribute(name, value);
  created.append(...children);
  return created;
}

// Activities, the Pill, the Popup, and Recap

const pageOpenedAt = Date.now();
let sessions = [];
/** Saved notes and Mood ratings, as Timeline entries. */
const savedEntries = [];

const formatClock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const formatDuration = (seconds) => (seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`);
const formatTime = (milliseconds) => new Date(milliseconds).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

function recapFinding({ activitySeconds, idlingSeconds }) {
  if (sessions.length === 0) return "Nothing was running, so it is all Idling. Start a Task and watch this change.";
  if (sessions.length > 1) return `You started ${sessions.length} sessions. Now you know what pulled you away, and what to change tomorrow.`;
  return activitySeconds >= idlingSeconds
    ? "One thing at a time. That is what staying locked in looks like."
    : "Most of it was Idling. Tomorrow, start your Task sooner.";
}

function render() {
  const summary = summarizeSessions(sessions, pageOpenedAt, Date.now());
  const openTitle = openSession(sessions)?.title;
  const openActivity = ACTIVITIES[openTitle];
  root.toggleAttribute("data-activity-open", openActivity !== undefined);

  for (const button of all("[data-activity]")) {
    const title = button.dataset.activity;
    const seconds = summary.secondsByTitle[title];
    button.toggleAttribute("data-working-now", title === openTitle);
    // The label leaves out the clock, so a screen reader is not interrupted every second.
    button.setAttribute("aria-label", title === openTitle ? `Working now: ${title}` : `Start ${title}`);
    button.querySelector("[data-clock]").textContent = seconds === undefined ? "" : formatClock(seconds);
  }
  for (const title of all("[data-open-title]")) title.textContent = openTitle ?? "No activity open";
  for (const clock of all("[data-open-clock]")) clock.textContent = openActivity ? formatClock(summary.secondsByTitle[openTitle]) : "";
  byId("popup-state").textContent = openActivity?.state ?? "No activity open";
  byId("stop-activity").textContent = openActivity?.type === "Task" ? "Pause" : "End";

  byId("online-time").textContent = formatDuration(summary.onlineSeconds);
  byId("activity-time").textContent = formatDuration(summary.activitySeconds);
  byId("idling-time").textContent = formatDuration(summary.idlingSeconds);
  byId("activity-bar").style.flexGrow = summary.activitySeconds;
  byId("idling-bar").style.flexGrow = summary.idlingSeconds;
  byId("recap-finding").textContent = recapFinding(summary);
  for (const row of all(".recap-row")) {
    const seconds = summary.secondsByTitle[row.dataset.title];
    row.lastChild.textContent = formatDuration(seconds);
    row.style.setProperty("--share", seconds / Math.max(1, ...Object.values(summary.secondsByTitle)));
  }
}

/** Rebuilds what only an action changes, so the clock's tick leaves scrolling and selected text alone. */
function renderRecords() {
  const titles = Object.keys(ACTIVITIES).filter((title) => sessions.some((session) => session.title === title));
  byId("activity-rows").replaceChildren(...titles.map((title) =>
    element("div", { class: "recap-row", "data-type": ACTIVITIES[title].type, "data-title": title }, element("span", {}, title), element("b", {}))));

  const sessionEntries = sessions.map(({ title, startedAt, endedAt }) => {
    const duration = endedAt === null ? "Working now" : formatDuration(Math.floor((endedAt - startedAt) / 1000));
    const { type } = ACTIVITIES[title];
    return { at: startedAt, type, text: title, detail: `${type}, ${duration}` };
  });
  const entries = [...sessionEntries, ...savedEntries].sort((first, second) => second.at - first.at);
  byId("timeline").replaceChildren(...(entries.length === 0
    ? [element("li", {}, "Nothing recorded")]
    : entries.map(({ at, type, text, detail }) =>
      element("li", { "data-type": type }, element("time", {}, formatTime(at)), element("div", {}, element("strong", {}, text), element("small", {}, detail))))));
  render();
}

for (const button of all("[data-activity]")) {
  button.addEventListener("click", () => {
    sessions = startSession(sessions, button.dataset.activity, Date.now());
    renderRecords();
  });
}
byId("stop-activity").addEventListener("click", () => {
  sessions = endOpenSession(sessions, Date.now());
  renderRecords();
  // The button hides with the Activity it stopped, which would drop keyboard focus.
  byId("popup").querySelector("[data-activity]").focus();
});

const noteForm = document.querySelector(".capture__note");
const noteText = noteForm.querySelector("textarea");
noteForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = noteText.value.trim();
  if (!text) return;
  savedEntries.push({ at: Date.now(), type: "Note", text, detail: "Note" });
  noteText.value = "";
  byId("note-status").textContent = "Saved to your Timeline below.";
  renderRecords();
});
noteText.addEventListener("input", () => { byId("note-status").textContent = ""; });
noteText.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) noteForm.requestSubmit();
});

const moodButtons = all("[data-mood]");
for (const button of moodButtons) {
  button.addEventListener("click", () => {
    for (const other of moodButtons) other.setAttribute("aria-pressed", String(other === button));
    savedEntries.push({ at: Date.now(), type: "Mood", text: `${button.textContent.trim()} ${button.dataset.mood}`, detail: "Mood" });
    renderRecords();
  });
}

renderRecords();
setInterval(render, 1000);

// Recordings of the app

const prefersReducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
for (const button of all(".habit__video")) {
  const video = button.querySelector("video");
  let isPausedByVisitor = prefersReducedMotion;
  const show = (isPlaying) => {
    button.toggleAttribute("data-paused", !isPlaying);
    // Low Power Mode refuses to play without a click, so the play mark stays.
    if (isPlaying) video.play().catch(() => button.toggleAttribute("data-paused", true));
    else video.pause();
  };
  show(false);
  new IntersectionObserver(([entry]) => show(entry.isIntersecting && !isPausedByVisitor), { threshold: 0.4 }).observe(button);
  button.addEventListener("click", () => {
    isPausedByVisitor = !video.paused;
    show(!isPausedByVisitor);
  });
}

// Entrances and the kite

const heroes = all('[data-component="Hero"]');
const heroObserver = new IntersectionObserver((entries) => root.toggleAttribute("data-past-hero", entries.every((entry) => !entry.isIntersecting)));
for (const hero of heroes) heroObserver.observe(hero);

const entrances = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) {
    if (!isIntersecting) continue;
    target.dataset.enters = "";
    entrances.unobserve(target);
  }
}, { threshold: 0.25 });
for (const target of all("[data-enters]")) {
  target.dataset.enters = "waiting";
  entrances.observe(target);
}

if (!prefersReducedMotion) {
  for (const hero of heroes) {
    hero.addEventListener("pointermove", ({ clientX, clientY }) => {
      hero.style.setProperty("--lean-x", clientX / innerWidth - 0.5);
      hero.style.setProperty("--lean-y", clientY / innerHeight - 0.5);
    });
  }
}

// Variation controls, which only the local preview shows

function addVariationControls() {
  const controls = element("div", { class: "popup variation-controls", id: "variation-controls", popover: "", role: "dialog", "aria-label": "Variations" });
  const variationsByComponent = Object.groupBy(all("[data-component]"), (section) => section.dataset.component);

  for (const [component, variations] of Object.entries(variationsByComponent)) {
    const storageKey = `variation:${component}`;
    const show = (shownIndex) => variations.forEach((variation, index) => { variation.hidden = index !== shownIndex; });
    const savedIndex = Number(localStorage.getItem(storageKey));
    // A saved variation may since have been deleted from the page.
    const initialIndex = variations[savedIndex] ? savedIndex : 0;
    const choices = variations.map((_, index) => {
      const radio = element("input", { type: "radio", name: storageKey });
      radio.checked = index === initialIndex;
      radio.addEventListener("change", () => {
        show(index);
        localStorage.setItem(storageKey, index);
      });
      return element("label", {}, radio, String(index + 1));
    });
    show(initialIndex);
    controls.append(element("fieldset", {}, element("legend", {}, component), ...choices));
  }

  const settingsButton = element("button", { type: "button", class: "variation-button", popovertarget: controls.id, "aria-label": "Variations" });
  settingsButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/></svg>';
  document.body.append(settingsButton, controls);
}
if (["localhost", "127.0.0.1", "0.0.0.0", "[::]", "[::1]"].includes(location.hostname)) addVariationControls();
