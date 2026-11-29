import "./styles.css";
import { RANKS, RANK_COLORS, getRankAtThresholds, getNextThreshold, getEstimatedTopPercentile, equivalentTo10, kgToLb, lbToKg, secondsToTime, timeToSeconds } from "./ranking.js";
import { muscleRows, powerRows, calisthenicsRows, runningMaleRows, muscleExercises } from "./data.js";

const app = document.querySelector("#app");
const BASE_URL = import.meta.env.BASE_URL;
let deferredInstallPrompt = null;

const defaultProfile = {
  nickname: "Steve",
  sex: "Homme",
  age: "",
  weight: 80,
  height: 180,
  avatar: "S",
  avatarBorderColor: "#a9ca75",
  unit: "kg",
  createdAt: new Date().toISOString()
};

const defaultState = {
  profile: defaultProfile,
  performances: {},
  femaleRunning: null
};

const STORAGE_KEY = "minecraft-ranking-state";
const BACKUP_KEY = "minecraft-ranking-state-backup";
const STORAGE_VERSION = 1;
let storageWarning = "";
let storageReadOnly = false;
let recoveredFromBackup = false;

function normalizeState(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Le fichier ne contient pas de données de profil valides.");
  }
  if (data.performances != null && (typeof data.performances !== "object" || Array.isArray(data.performances))) {
    throw new Error("Le fichier contient un historique de performances invalide.");
  }
  return {
    ...defaultState,
    ...data,
    profile: { ...defaultProfile, ...(data.profile || {}) },
    performances: data.performances || {}
  };
}

function decodeState(raw) {
  const parsed = JSON.parse(raw);
  if (parsed?.schemaVersion != null) {
    if (parsed.schemaVersion > STORAGE_VERSION) {
      storageReadOnly = true;
      throw new Error("Ces données proviennent d’une version plus récente de l’application.");
    }
    return normalizeState(parsed.data);
  }
  return normalizeState(parsed);
}

function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try { return decodeState(saved); }
    catch (error) {
      const backup = localStorage.getItem(BACKUP_KEY);
      if (backup) {
        try {
          recoveredFromBackup = true;
          storageWarning = `${error.message} Une sauvegarde locale a été récupérée; exporte-la pour la conserver.`;
          return decodeState(backup);
        } catch { }
      }
      storageReadOnly = true;
      storageWarning = `${error.message} Les données n’ont pas été remplacées. Exporte ou importe une sauvegarde avant de modifier le profil.`;
      return structuredClone(defaultState);
    }
  }
  const backup = localStorage.getItem(BACKUP_KEY);
  if (backup) {
    try {
      recoveredFromBackup = true;
      storageWarning = "Les données principales sont absentes; une sauvegarde locale a été récupérée.";
      return decodeState(backup);
    } catch (error) {
      storageReadOnly = true;
      storageWarning = `${error.message} Les données n’ont pas été remplacées.`;
    }
  }
  return structuredClone(defaultState);
}

let state = loadState();
let route = location.hash.slice(1) || "dashboard";

function save() {
  if (storageReadOnly) {
    alert(storageWarning || "Le stockage est en lecture seule pour protéger tes données.");
    return false;
  }
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    if (current && !recoveredFromBackup) localStorage.setItem(BACKUP_KEY, current);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      schemaVersion: STORAGE_VERSION,
      savedAt: new Date().toISOString(),
      data: state
    }));
    recoveredFromBackup = false;
    storageWarning = "";
    return true;
  } catch (error) {
    alert(`Impossible d’enregistrer les données dans ce navigateur. Exporte une sauvegarde et libère de l’espace. (${error.message})`);
    return false;
  }
}

function exportBackup() {
  const contents = JSON.stringify({
    schemaVersion: STORAGE_VERSION,
    savedAt: new Date().toISOString(),
    data: state
  }, null, 2);
  const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `minecraft-ranking-backup-${new Date().toISOString().slice(0,10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

async function importBackup(file) {
  const imported = normalizeState(decodeState(await file.text()));
  const previous = state;
  state = imported;
  if (!save()) {
    state = previous;
    return false;
  }
  closeModal();
  render();
  return true;
}

function navigate(next) { location.hash = next; route = next; render(); }

window.addEventListener("hashchange", () => {
  route = location.hash.slice(1) || "dashboard";
  render();
});

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  render();
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  render();
});

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;" }[c]));
}

function safeAvatarBorderColor(value) {
  return /^#[0-9a-f]{6}$/i.test(value) ? value : "#a9ca75";
}

function rankLabel(result) { return result ? `${result.rank} ${result.division}` : "Non classé"; }

function latestPerformance(key) {
  const items = state.performances[key] || [];
  return [...items].sort((a,b) => new Date(b.date) - new Date(a.date))[0];
}

function rankForMuscle(name, performance) {
  if (!performance) return null;
  const weight = Number(performance.weight);
  const charge = Number(performance.charge);
  const reps = Number(performance.reps);
  if (!weight || !charge || !reps) return null;
  const equivalent = equivalentTo10(charge, reps);
  const ratio = equivalent / weight;
  return getRankAtThresholds(ratio, muscleRows[name]);
}

function rankForPower(name, performance) {
  if (!performance) return null;
  const weight = Number(performance.weight);
  const oneRM = Number(performance.oneRM);
  if (!weight || !oneRM) return null;
  return getRankAtThresholds(oneRM / weight, powerRows[name]);
}

function rankForCal(name, performance) {
  if (!performance) return null;
  return getRankAtThresholds(Number(performance.reps), calisthenicsRows[name]);
}

function effectiveFemaleRunningRows() {
  if (state.femaleRunning) return state.femaleRunning;
  const result = {};
  for (const [name, rows] of Object.entries(runningMaleRows)) {
    result[name] = rows.map(rankRow => rankRow.map(seconds => Math.round(seconds * 1.12)));
  }
  return result;
}

function rankForRunning(name, performance) {
  if (!performance) return null;
  const table = performance.sex === "Femme" ? effectiveFemaleRunningRows() : runningMaleRows;
  return getRankAtThresholds(Number(performance.seconds), table[name], false);
}

function allExerciseKeys() {
  const keys = [];
  muscleExercises.forEach((e,i) => keys.push(`muscle:${i}:${e.name}`));
  Object.keys(powerRows).forEach((name,i) => keys.push(`power:${i}:${name}`));
  Object.keys(calisthenicsRows).forEach((name,i) => keys.push(`cal:${i}:${name}`));
  Object.keys(runningMaleRows).forEach((name,i) => keys.push(`run:${i}:${name}`));
  return keys;
}

function resultForKey(key) {
  return rankForPerformance(key, latestPerformance(key));
}

function rankForPerformance(key, performance) {
  if (!performance) return null;
  const { type, name } = parseKey(key);
  if (type === "muscle") return rankForMuscle(name, performance);
  if (type === "power") return rankForPower(name, performance);
  if (type === "cal") return rankForCal(name, performance);
  if (type === "run") {
    if (performance.courseType === "Trail") return null;
    return rankForRunning(name, performance);
  }
  return null;
}

function percentileLabel(result) {
  const estimate = getEstimatedTopPercentile(result);
  if (!estimate) return "";
  const value = estimate.value.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  return `Top ${estimate.upperBound ? "≤ " : "~"}${value} % estimé`;
}

function parseKey(key) {
  const parts = key.split(":");
  return { type: parts[0], name: parts.slice(2).join(":") };
}

function rankIndexOf(result) { return result ? RANKS.indexOf(result.rank) : -1; }

function topResult() {
  let top = null;
  for (const key of allExerciseKeys()) {
    const result = resultForKey(key);
    if (result && (!top || rankIndexOf(result) > rankIndexOf(top))) top = result;
  }
  return top;
}

function averageRank() {
  const results = allExerciseKeys().map(resultForKey).filter(Boolean);
  if (!results.length) return null;
  const average = results.reduce((sum,r) => sum + RANKS.indexOf(r.rank) + (r.division - 1) / 3, 0) / results.length;
  return { rank: RANKS[Math.floor(average)], division: Math.floor((average % 1) * 3) + 1 };
}

function badgeMetal(division) {
  return division === 1 ? "#b87943" : division === 2 ? "#bfc7ce" : "#f2c14f";
}

function badgeHtml(rank, division, unlocked) {
  const rankSlug = rank.toLowerCase().replaceAll(" ", "-");
  return `<div class="badge ${unlocked ? "" : "locked"}" style="--badge-metal:${badgeMetal(division)};--rank-color:${RANK_COLORS[rank]};">
    <img class="badge-image" src="${BASE_URL}badges/${rankSlug}-${division}.png" alt="${escapeHtml(rank)} niveau ${division}" loading="lazy">
    <div class="badge-name">${escapeHtml(rank)} ${division}</div>
  </div>`;
}

function progressPercent(value, thresholds, descending) {
  const next = getNextThreshold(value, thresholds, descending);
  if (!next) return 100;
  let previous = null;
  for (let r = 0; r < RANKS.length; r++) {
    for (let d = 0; d < 3; d++) {
      const threshold = thresholds[r][d];
      const reached = descending ? value >= threshold : value <= threshold;
      if (reached) previous = threshold;
      else break;
    }
  }
  if (previous == null) previous = descending ? 0 : thresholds[0][0] * 1.25;
  if (descending) return Math.max(0, Math.min(100, ((value - previous) / (next.threshold - previous)) * 100));
  return Math.max(0, Math.min(100, ((previous - value) / (previous - next.threshold)) * 100));
}

function topbar() {
  return `<header class="topbar">
    <div class="brand"><img class="brand-logo" src="${BASE_URL}minecraft-ranking-logo.webp" alt=""> <span>Minecraft Ranking</span></div>
    <nav class="nav">
      ${["dashboard","running","musculation","powerlifting","calisthenie"].map((item) => {
        const labels = {dashboard:"Dashboard",musculation:"Musculation",powerlifting:"Powerlifting",calisthenie:"Calisthénie",running:"Running"};
        return `<button data-route="${item}" class="${route === item ? "active" : ""}">${labels[item]}</button>`;
      }).join("")}
    </nav>
    <div class="header-actions">
      ${deferredInstallPrompt ? `<button class="secondary install-app-btn" data-install-app>Installer l’app</button>` : ""}
      <button class="icon-btn" data-open-profile title="Profil">◉</button>
      <button class="icon-btn" data-open-admin title="Administration">⚙</button>
    </div>
  </header>`;
}

function dashboard() {
  const profile = state.profile;
  const results = allExerciseKeys().map(key => ({ key, result: resultForKey(key) })).filter(x => x.result);
  const top = topResult();
  const avg = averageRank();
  const recent = Object.entries(state.performances)
    .flatMap(([key, items]) => items.map(perf => ({ key, perf })))
    .sort((a,b) => new Date(b.perf.date) - new Date(a.perf.date))
    .slice(0,4);

  return `<main class="main">
    <div class="page-head"><div><div class="eyebrow">Profil joueur</div><h1>Dashboard</h1></div></div>
    ${storageWarning ? `<div class="warning" style="margin-bottom:16px">${escapeHtml(storageWarning)}</div>` : ""}
    <section class="grid dashboard-grid">
      <article class="profile-card">
        <div class="profile-row">
          <div class="avatar" style="--avatar-border-color:${safeAvatarBorderColor(profile.avatarBorderColor)}">${profile.avatarPhoto ? `<img class="avatar-image" src="${escapeHtml(profile.avatarPhoto)}" alt="Photo de profil">` : escapeHtml(profile.avatar || profile.nickname?.[0] || "S")}</div>
          <div><div class="eyebrow">${escapeHtml(profile.sex || "Joueur")}</div><h2>${escapeHtml(profile.nickname)}</h2><div class="muted small">Membre depuis ${new Date(profile.createdAt).toLocaleDateString("fr-FR")}</div></div>
        </div>
        <div class="profile-meta">
          <div><span class="muted small">Poids</span><strong>${profile.weight} kg</strong></div>
          <div><span class="muted small">Exercices classés</span><strong>${results.length}</strong></div>
          <div><span class="muted small">Badges</span><strong>${results.filter(x => x.result).length}</strong></div>
        </div>
      </article>
      <article class="stat-card"><div class="label">Meilleur rank</div><div class="rank-stat-content">${rankBadgeThumb(top)}<div class="value">${top ? rankLabel(top) : "Non classé"}</div></div></article>
      <article class="stat-card"><div class="label">Rank moyen</div><div class="rank-stat-content">${rankBadgeThumb(avg)}<div class="value">${avg ? rankLabel(avg) : "Non classé"}</div></div></article>
      <article class="stat-card"><div class="label">Progression récente</div><div class="value">${recent.length ? `${recent.length} saisie${recent.length > 1 ? "s" : ""}` : "Aucune"}</div></article>
      <article class="stat-card"><div class="label">Ranks débloqués</div><div class="value">${results.length} / 24</div></article>
    </section>

    <section class="grid category-grid">
      ${categoryCard("musculation","fitness.jpg","Musculation","12 exercices indépendants")}
      ${categoryCard("powerlifting","powerlifting.jpg","Powerlifting","Squat · Bench · Deadlift")}
      ${categoryCard("calisthenie","calisthenics.jpg","Calisthénie","4 mouvements stricts")}
      ${categoryCard("running","running.jpg","Running","4 distances officielles")}
    </section>

    <section class="panel" style="margin-top:20px">
      <div class="section-title"><h2>Progression récente</h2></div>
      ${recent.length ? `<div class="history-list">${recent.map(({key,perf}) => {
        const {name} = parseKey(key);
        const result = rankForPerformance(key,perf);
        return `<div class="history-row"><span class="muted small">${new Date(perf.date).toLocaleDateString("fr-FR")}</span><strong>${escapeHtml(name)}</strong><span class="muted small">${performanceSummary(key,perf)}</span><span>${rankLabel(result)}<small class="percentile-label">${percentileLabel(result)}</small></span></div>`;
      }).join("")}</div>` : `<p class="muted">Ajoute une performance pour commencer ta progression.</p>`}
    </section>

    <section class="panel" style="margin-top:20px">
      <div class="section-title"><h2>Collection de badges</h2><span class="muted small">24 grades</span></div>
      <div class="grid badge-grid">
        ${RANKS.flatMap(rank => [1,2,3].map(division => {
          const unlocked = results.some(x => x.result.rank === rank && x.result.division >= division);
          return badgeHtml(rank,division,unlocked);
        })).join("")}
      </div>
    </section>
  </main>`;
}

function categoryCard(routeName, icon, title, subtitle) {
  return `<button class="category-card" data-route="${routeName}">
    <div class="category-icon category-icon--${routeName}"><img src="${BASE_URL}category-badges/${icon}" alt="" loading="lazy"></div><h3>${title}</h3><p>${subtitle}</p>
  </button>`;
}

function rankBadgeThumb(result) {
  if (!result) return `<div class="rank-stat-badge empty">?</div>`;
  const slug = result.rank.toLowerCase().replaceAll(" ", "-");
  return `<div class="rank-stat-badge"><img src="${BASE_URL}badges/${slug}-${result.division}.png" alt="Badge ${escapeHtml(result.rank)} ${result.division}" loading="lazy"></div>`;
}

function performanceSummary(key, perf) {
  if (!perf) return "";
  const { type, name } = parseKey(key);
  if (type === "muscle") {
    const equivalent = equivalentTo10(Number(perf.charge), Number(perf.reps));
    return `${equivalent.toFixed(1)} kg eq. · ratio ${(equivalent / Number(perf.weight)).toFixed(2)}`;
  }
  if (type === "power") return `${perf.oneRM} kg · ratio ${(Number(perf.oneRM) / Number(perf.weight)).toFixed(2)}`;
  if (type === "cal") return `${perf.reps} répétitions`;
  if (type === "run") return `${secondsToTime(Number(perf.seconds))}`;
  return "";
}

function exerciseCard(key, name, icon, type) {
  const perf = latestPerformance(key);
  let result = null;
  let value = null;
  let thresholds = null;
  let descending = true;

  if (type === "muscle") {
    result = rankForMuscle(name, perf);
    thresholds = muscleRows[name];
    if (perf) value = equivalentTo10(Number(perf.charge), Number(perf.reps)) / Number(perf.weight);
  } else if (type === "power") {
    result = rankForPower(name, perf);
    thresholds = powerRows[name];
    if (perf) value = Number(perf.oneRM) / Number(perf.weight);
  } else if (type === "cal") {
    result = rankForCal(name, perf);
    thresholds = calisthenicsRows[name];
    if (perf) value = Number(perf.reps);
  }
  const next = value != null && thresholds ? getNextThreshold(value, thresholds, descending) : null;
  const progress = value != null && thresholds ? progressPercent(value, thresholds, descending) : 0;
  const performanceText = perf ? performanceSummary(key,perf) : "Aucune performance";

  return `<article class="exercise-card">
    <div class="exercise-card-head">${exerciseBadgeIcon(type, name)}<div><div class="muted small">${name}</div><h3>${escapeHtml(name)}</h3></div></div>
    <div class="performance-panel">
      <div class="performance-copy"><span class="muted small">PERFORMANCE · RANG</span><strong class="rank-name" style="color:${result ? RANK_COLORS[result.rank] : "#98a3ad"}">${rankLabel(result)}</strong><span class="muted small">${escapeHtml(performanceText)}</span>${result ? `<span class="percentile-label">${percentileLabel(result)}</span>` : ""}</div>
      ${earnedBadge(result)}
    </div>
    <div class="progress-track"><div class="progress-fill" style="width:${progress}%;background:${result ? RANK_COLORS[result.rank] : "#6f7d86"}"></div></div>
    <div class="exercise-actions"><span class="muted small">${next ? `Prochain: ${next.rank} ${next.division}` : "Grade maximal atteint"}</span><button class="text-btn" data-record="${escapeHtml(key)}">Saisir</button></div>
    ${rankTargetsHtml(thresholds, type, { name })}
  </article>`;
}

function exerciseBadgeIcon(type, name) {
  const illustrations = {
    muscle: {
      "Chest Press Machine assise": "chest-press.webp",
      "Développé couché haltères": "dev-couche-haltere.jpg",
      "Pec Deck": "pec-deck.webp",
      "Tirage vertical": "tirage-vertical.jpg",
      "Tirage horizontal": "tirage-horizontal.avif",
      "Shoulder Press Machine": "shoulder-press.jpg",
      "Curl biceps haltères": "curl-biceps.webp",
      "Curl marteau": "hammer-curl.webp",
      "Triceps câble": "triceps-cable.webp",
      "Leg Extension Machine": "leg-extension.avif",
      "Leg Curl Machine": "leg-curl.webp",
      "Leg Press": "leg-press.avif"
    },
    power: {
      "Back Squat": "squat.webp",
      "Bench Press": "bench.gif",
      "Deadlift": "deadlift.avif"
    },
    cal: {
      "Dips": "dips.avif",
      "Tractions": "pull-ups.gif",
      "Pompes": "pompes.jpg",
      "Muscle-ups": "muscle-ups.avif"
    }
  };
  const illustration = type === "run" ? "running.webp" : illustrations[type]?.[name];
  if (illustration) {
    const alt = type === "run" ? `Illustration course à pied (${escapeHtml(name)})` : `Illustration de ${escapeHtml(name)}`;
    return `<div class="exercise-icon exercise-icon--illustration"><img src="${BASE_URL}exercise-images/${illustration}" alt="${alt}" loading="lazy"></div>`;
  }

  const categoryAssets = {
    muscle: ["fitness.jpg", "musculation"],
    power: ["powerlifting.jpg", "powerlifting"],
    cal: ["calisthenics.jpg", "calisthenie"],
    run: ["running.jpg", "running"]
  };
  const [image, category] = categoryAssets[type];
  return `<div class="exercise-icon exercise-icon--${category}"><img src="${BASE_URL}category-badges/${image}" alt="" loading="lazy"></div>`;
}

function earnedBadge(result) {
  if (!result) return `<div class="earned-badge-frame empty"><span>Badge<br>à débloquer</span></div>`;
  const slug = result.rank.toLowerCase().replaceAll(" ", "-");
  return `<div class="earned-badge-frame"><img src="${BASE_URL}badges/${slug}-${result.division}.png" alt="Badge ${escapeHtml(result.rank)} ${result.division}" loading="lazy"></div>`;
}

function rankTargetsHtml(thresholds, type, options = {}) {
  const bodyWeight = Number(state.profile.weight);
  const hasBodyWeight = Number.isFinite(bodyWeight) && bodyWeight > 0;
  const rankSlug = rank => rank.toLowerCase().replaceAll(" ", "-");
  const formatNumber = value => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(value);
  const formatKg = value => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value)} kg`;
  let note;
  let formatTarget;

  if (type === "muscle") {
    const dumbbell = ["Développé couché haltères", "Curl biceps haltères", "Curl marteau"].includes(options.name);
    note = hasBodyWeight
      ? `Ratio minimal · charge équivalente à 10 reps calculée pour ${formatKg(bodyWeight)} de poids de corps${dumbbell ? " (par haltère)" : ""}.`
      : `Ratios minimaux · renseigne ton poids de corps${dumbbell ? " (charge par haltère)" : ""} pour voir les charges cibles.`;
    formatTarget = threshold => `<strong>${formatNumber(threshold)}×</strong><small>${hasBodyWeight ? `${formatKg(threshold * bodyWeight)} eq. 10 reps${dumbbell ? " / haltère" : ""}` : "ratio requis"}</small>`;
  } else if (type === "power") {
    note = hasBodyWeight
      ? `Ratio minimal de 1RM calculé pour ${formatKg(bodyWeight)} de poids de corps.`
      : "Ratios minimaux de 1RM · renseigne ton poids de corps pour voir les charges cibles.";
    formatTarget = threshold => `<strong>${formatNumber(threshold)}×</strong><small>${hasBodyWeight ? `1RM ${formatKg(threshold * bodyWeight)}` : "ratio requis"}</small>`;
  } else if (type === "cal") {
    note = "Nombre minimal de répétitions strictes en une série.";
    formatTarget = threshold => `<strong>${threshold}</strong><small>répétitions</small>`;
  } else {
    note = `Chrono maximum pour le tableau ${options.sex === "Femme" ? "femmes" : "hommes"}.`;
    formatTarget = threshold => `<strong>${secondsToTime(threshold)}</strong><small>temps limite</small>`;
  }

  return `<details class="rank-targets">
    <summary>Objectifs des rangs</summary>
    <p class="rank-targets-note">${note}</p>
    <div class="rank-targets-scroll"><table class="rank-targets-table">
      <thead><tr><th scope="col">Rang</th><th scope="col">Niv. 1</th><th scope="col">Niv. 2</th><th scope="col">Niv. 3</th></tr></thead>
      <tbody>${RANKS.map((rank, rankIndex) => `<tr>
        <th scope="row"><span class="rank-target-name"><img src="${BASE_URL}badges/${rankSlug(rank)}-1.png" alt="" loading="lazy"><span style="color:${RANK_COLORS[rank]}">${escapeHtml(rank)}</span></span></th>
        ${thresholds[rankIndex].map(threshold => `<td>${formatTarget(threshold)}</td>`).join("")}
      </tr>`).join("")}</tbody>
    </table></div>
  </details>`;
}

function categoryPage(type) {
  const config = {
    musculation: { title:"Musculation", eyebrow:"Machines & haltères", cards: muscleExercises.map((e,i) => exerciseCard(`muscle:${i}:${e.name}`,e.name,e.icon,"muscle")) },
    powerlifting: { title:"Powerlifting", eyebrow:"SBD", cards:Object.entries(powerRows).map(([name],i) => exerciseCard(`power:${i}:${name}`,name,name==="Back Squat"?"SQ":name==="Bench Press"?"BP":"DL","power")) },
    calisthenie: { title:"Calisthénie", eyebrow:"Poids du corps", cards:Object.entries(calisthenicsRows).map(([name],i) => exerciseCard(`cal:${i}:${name}`,name,name==="Muscle-ups"?"MU":name==="Tractions"?"PU":name==="Pompes"?"P":"D","cal")) }
  };
  const page = config[type];
  return `<main class="main">
    <div class="page-head"><div><div class="eyebrow">${page.eyebrow}</div><h1>${page.title}</h1></div></div>
    <div class="warning" style="margin-bottom:16px">Les rangs et mentions « Top X % » sont des estimations indicatives, pas des statistiques scientifiques. Pour les machines, les performances varient selon le modèle.</div>
    <section class="grid exercise-grid">${page.cards.join("")}</section>
  </main>`;
}

function runningCard(name, index) {
  const key = `run:${index}:${name}`;
  const perfs = (state.performances[key] || []).filter(p => p.courseType !== "Trail");
  const best = [...perfs].sort((a,b) => Number(a.seconds) - Number(b.seconds))[0];
  const sex = best?.sex || state.profile.sex || "Homme";
  const result = best ? rankForRunning(name,best) : null;
  const table = sex === "Femme" ? effectiveFemaleRunningRows()[name] : runningMaleRows[name];
  const next = best ? getNextThreshold(Number(best.seconds),table,false) : null;
  const progress = best ? progressPercent(Number(best.seconds),table,false) : 0;
  const pace = best ? (Number(best.seconds) / ({ "5 km":5,"10 km":10,"Semi-marathon":21.0975,"Marathon":42.195 }[name])) : null;

  return `<article class="exercise-card running-card">
    <div class="exercise-card-head">${exerciseBadgeIcon("run", name)}<div><div class="muted small">${name}</div><h3>${name === "Semi-marathon" ? "HALF MARATHON" : name.toUpperCase()}</h3></div></div>
    <div class="performance-panel">
      <div class="performance-copy"><span class="muted small">MEILLEUR CHRONO · RANG</span><strong class="rank-name" style="color:${result ? RANK_COLORS[result.rank] : "#98a3ad"}">${rankLabel(result)}</strong><span class="muted small">${best ? `PB ${secondsToTime(best.seconds)} · Allure ${secondsToTime(pace)} /km` : "Aucun chrono routier enregistré"}</span>${result ? `<span class="percentile-label">${percentileLabel(result)}</span>` : ""}</div>
      ${earnedBadge(result)}
    </div>
    <div class="progress-track"><div class="progress-fill" style="width:${progress}%;background:${result ? RANK_COLORS[result.rank] : "#6f7d86"}"></div></div>
    <div class="exercise-actions"><span class="muted small">${next ? `Prochain: ${next.rank} ${next.division}` : "Grade maximal atteint"}</span><button class="text-btn" data-record="${escapeHtml(key)}">Saisir</button></div>
    ${rankTargetsHtml(table, "run", { sex })}
  </article>`;
}

function runningPage() {
  const cards = Object.keys(runningMaleRows).map((name,i) => runningCard(name,i)).join("");
  return `<main class="main">
    <div class="page-head"><div><div class="eyebrow">Course à pied</div><h1>Running</h1></div></div>
    <div class="warning" style="margin-bottom:16px">Classement principal sur route uniquement. Les temps sont nets et les tableaux sont distincts hommes/femmes. Les mentions « Top X % » sont indicatives, pas des statistiques mesurées.</div>
    <section class="grid running-grid">${cards}</section>
  </main>`;
}

function openProfileModal() {
  const p = state.profile;
  let selectedPhoto = null;
  modal(`Modifier le profil`, `
    <div class="form-grid">
      <div class="field"><label>Pseudonyme</label><input id="profile-nickname" value="${escapeHtml(p.nickname)}"></div>
      <div class="field"><label>Initiales (si aucune photo)</label><input id="profile-avatar" maxlength="4" value="${escapeHtml(p.avatar)}"></div>
      <div class="field full"><label>Photo de profil</label><div class="profile-photo-picker">
        <div class="avatar" id="profile-photo-preview" style="--avatar-border-color:${safeAvatarBorderColor(p.avatarBorderColor)}">${p.avatarPhoto ? `<img class="avatar-image" src="${escapeHtml(p.avatarPhoto)}" alt="Aperçu de la photo">` : escapeHtml(p.avatar || p.nickname?.[0] || "S")}</div>
        <input id="profile-photo" type="file" accept="image/*">
      </div></div>
      <div class="field"><label for="profile-avatar-border-color">Couleur du contour de la PP</label><input id="profile-avatar-border-color" type="color" value="${safeAvatarBorderColor(p.avatarBorderColor)}"></div>
      <div class="warning full">Les données sont enregistrées dans ce navigateur et restent après les mises à jour du site. Elles ne sont pas synchronisées entre appareils; télécharge une sauvegarde JSON régulièrement.</div>
      <div class="field full"><label>Sauvegarde des données</label><div class="data-backup-actions">
        <button class="secondary" type="button" id="export-data">Exporter en JSON</button>
        <label class="secondary import-backup-label">Importer une sauvegarde<input id="import-data" type="file" accept="application/json,.json"></label>
      </div></div>
      <div class="field"><label>Sexe</label><select id="profile-sex"><option ${p.sex==="Homme"?"selected":""}>Homme</option><option ${p.sex==="Femme"?"selected":""}>Femme</option><option ${p.sex==="Autre"?"selected":""}>Autre</option></select></div>
      <div class="field"><label>Âge facultatif</label><input id="profile-age" type="number" min="10" max="100" value="${escapeHtml(p.age)}"></div>
      <div class="field"><label>Poids actuel (kg)</label><input id="profile-weight" type="number" min="30" max="300" step="0.1" value="${p.weight}"></div>
      <div class="field"><label>Taille (cm)</label><input id="profile-height" type="number" min="120" max="250" value="${escapeHtml(p.height)}"></div>
    </div>
  `, async () => {
    const previousProfile = { ...state.profile };
    state.profile.nickname = document.querySelector("#profile-nickname").value.trim() || "Joueur";
    state.profile.avatar = document.querySelector("#profile-avatar").value.trim() || state.profile.nickname[0];
    state.profile.avatarBorderColor = document.querySelector("#profile-avatar-border-color").value;
    if (selectedPhoto) state.profile.avatarPhoto = selectedPhoto;
    state.profile.sex = document.querySelector("#profile-sex").value;
    state.profile.age = document.querySelector("#profile-age").value;
    state.profile.weight = Number(document.querySelector("#profile-weight").value);
    state.profile.height = Number(document.querySelector("#profile-height").value);
    if (!save()) {
      state.profile = previousProfile;
      return;
    }
    closeModal(); render();
  });
  document.querySelector("#export-data").addEventListener("click", exportBackup);
  document.querySelector("#import-data").addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try { await importBackup(file); }
    catch (error) { alert(`Sauvegarde invalide : ${error.message}`); }
    event.target.value = "";
  });
  document.querySelector("#profile-photo").addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      selectedPhoto = await resizeAvatar(file);
      document.querySelector("#profile-photo-preview").innerHTML = `<img class="avatar-image" src="${selectedPhoto}" alt="Aperçu de la photo">`;
    } catch (error) {
      event.target.value = "";
      alert(error.message);
    }
  });
  document.querySelector("#profile-avatar-border-color").addEventListener("input", event => {
    document.querySelector("#profile-photo-preview").style.setProperty("--avatar-border-color", safeAvatarBorderColor(event.target.value));
  });
}

function resizeAvatar(file) {
  if (!file.type.startsWith("image/")) return Promise.reject(new Error("Choisis un fichier image."));
  if (file.size > 10 * 1024 * 1024) return Promise.reject(new Error("La photo doit faire moins de 10 Mo."));
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Impossible de lire cette image."));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("Ce fichier image ne peut pas être ouvert."));
      image.onload = () => {
        const cropSize = Math.min(image.naturalWidth,image.naturalHeight);
        const sx = (image.naturalWidth - cropSize) / 2;
        const sy = (image.naturalHeight - cropSize) / 2;
        const canvas = document.createElement("canvas");
        canvas.width = 256;
        canvas.height = 256;
        const context = canvas.getContext("2d");
        if (!context) return reject(new Error("Impossible de préparer cette image."));
        context.drawImage(image,sx,sy,cropSize,cropSize,0,0,256,256);
        resolve(canvas.toDataURL("image/jpeg",0.86));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function modal(title, body, onSave) {
  const existing = document.querySelector(".modal-backdrop");
  if (existing) existing.remove();
  const div = document.createElement("div");
  div.className = "modal-backdrop";
  div.innerHTML = `<div class="modal"><div class="modal-head"><div><div class="eyebrow">Performance</div><h2>${escapeHtml(title)}</h2></div><button class="icon-btn" data-close-modal>×</button></div>${body}<div class="modal-actions"><button class="secondary" data-close-modal>Annuler</button><button class="primary" id="modal-save">Enregistrer</button></div></div>`;
  document.body.appendChild(div);
  div.querySelectorAll("[data-close-modal]").forEach(b => b.addEventListener("click", closeModal));
  div.querySelector("#modal-save").addEventListener("click", onSave);
  div.querySelectorAll("[data-delete-perf]").forEach(button => button.addEventListener("click", () => {
    const data = button.dataset.deletePerf;
    const lastColon = data.lastIndexOf(":");
    const key = data.slice(0,lastColon);
    const index = Number(data.slice(lastColon+1));
    const history = state.performances[key];
    if (!Array.isArray(history) || !Number.isInteger(index) || index < 0 || index >= history.length) return;
    const removed = history[index];
    history.splice(index,1);
    if (history.length === 0) delete state.performances[key];
    if (!save()) {
      const current = state.performances[key] || (state.performances[key] = []);
      current.splice(index,0,removed);
      return;
    }
    closeModal();
    render();
    openRecordModal(key);
  }));
  div.addEventListener("click", e => { if (e.target === div) closeModal(); });
}

function closeModal() { document.querySelector(".modal-backdrop")?.remove(); }

function openRecordModal(key) {
  const { type, name } = parseKey(key);
  const items = state.performances[key] || [];
  let fields = "";

  if (type === "muscle") {
    fields = `
      <div class="field"><label>Poids de corps (kg)</label><input id="rec-weight" type="number" step="0.1" value="${state.profile.weight}"></div>
      <div class="field"><label>Charge réalisée (kg)</label><input id="rec-charge" type="number" step="0.1" required></div>
      <div class="field"><label>Répétitions par série (6–15)</label><input id="rec-reps" type="number" min="6" max="15" required></div>
      <div class="field"><label>Séries</label><input value="3 séries obligatoires" disabled></div>
      <div class="field full"><label>Modèle de machine</label><input id="rec-machine" placeholder="Ex. Technogym Selection"></div>
      <div class="warning full">Amplitude complète, exécution propre, même charge et même nombre de répétitions sur les 3 séries.</div>`;
  } else if (type === "power") {
    fields = `
      <div class="field"><label>Poids de corps (kg)</label><input id="rec-weight" type="number" step="0.1" value="${state.profile.weight}"></div>
      <div class="field"><label>1RM (kg)</label><input id="rec-1rm" type="number" step="0.1" required></div>
      <div class="field full"><label>Statut du 1RM</label><select id="rec-1rm-status"><option>Estimé</option><option>Réel validé</option></select></div>
      <div class="warning full">Squat: profondeur réglementaire · Bench: pause poitrine recommandée · Deadlift: verrouillage complet.</div>`;
  } else if (type === "cal") {
    fields = `
      <div class="field"><label>Répétitions strictes</label><input id="rec-reps" type="number" min="0" required></div>
      <div class="warning full">Une seule série maximale, amplitude complète, sans pause prolongée, assistance, kip ou élan.</div>`;
  } else if (type === "run") {
    fields = `
      <div class="field"><label>Distance</label><input value="${escapeHtml(name)}" disabled></div>
      <div class="field"><label>Sexe de référence</label><select id="rec-sex"><option ${state.profile.sex==="Femme"?"selected":""}>Femme</option><option ${state.profile.sex!=="Femme"?"selected":""}>Homme</option></select></div>
      <div class="field"><label>Heures</label><input id="rec-h" type="number" min="0" max="24" value="0"></div>
      <div class="field"><label>Minutes</label><input id="rec-m" type="number" min="0" max="59" value="0"></div>
      <div class="field"><label>Secondes</label><input id="rec-s" type="number" min="0" max="59" value="0"></div>
      <div class="field"><label>Type de parcours</label><select id="rec-course"><option>Route</option><option>Piste</option><option>Trail</option></select></div>
      <div class="field"><label>Date</label><input id="rec-date" type="date" value="${new Date().toISOString().slice(0,10)}"></div>
      <div class="warning full">Course chronométrée officielle ou mesurée avec précision. Pour le classement principal, seul le parcours route est pris en compte.</div>`;
  }

  modal(name, `<div class="form-grid">${fields}</div>${historySection(key,items)}${chartSection(key,items,type)}`, () => {
    const date = document.querySelector("#rec-date")?.value || new Date().toISOString().slice(0,10);
    let perf = { date };
    if (type === "muscle") {
      const reps = Number(document.querySelector("#rec-reps").value);
      if (reps < 6 || reps > 15) return alert("Le nombre de répétitions doit être compris entre 6 et 15.");
      perf = {...perf,weight:Number(document.querySelector("#rec-weight").value),charge:Number(document.querySelector("#rec-charge").value),reps,series:3,machine:document.querySelector("#rec-machine").value};
    } else if (type === "power") {
      perf = {...perf,weight:Number(document.querySelector("#rec-weight").value),oneRM:Number(document.querySelector("#rec-1rm").value),status:document.querySelector("#rec-1rm-status").value};
    } else if (type === "cal") {
      perf = {...perf,reps:Number(document.querySelector("#rec-reps").value)};
    } else if (type === "run") {
      const h = Number(document.querySelector("#rec-h").value), m = Number(document.querySelector("#rec-m").value), s = Number(document.querySelector("#rec-s").value);
      perf = {...perf,sex:document.querySelector("#rec-sex").value,courseType:document.querySelector("#rec-course").value,seconds:h*3600+m*60+s};
    }
    const previous = state.performances[key] || [];
    state.performances[key] = [...previous,perf];
    if (!save()) {
      state.performances[key] = previous;
      return;
    }
    closeModal(); render();
  });
}

function openAdminModal() {
  const factors = { ...(state.femaleRunning?.factors || { "5 km":1.12,"10 km":1.12,"Semi-marathon":1.12,"Marathon":1.12 }) };
  modal("Seuils Running féminins", `
    <div class="warning" style="margin-bottom:14px">Facteurs préliminaires appliqués aux seuils hommes pour créer des tableaux femmes indépendants. Ils sont modifiables et doivent être recalibrés avec de vraies données.</div>
    <div class="form-grid">
      ${Object.keys(runningMaleRows).map(name => `<div class="field"><label>${escapeHtml(name)} — facteur</label><input id="factor-${name.replace(/[^a-z]/gi,"")}" type="number" min="1" max="2" step="0.01" value="${factors[name]}"></div>`).join("")}
    </div>
  `, () => {
    const next = {};
    for (const name of Object.keys(runningMaleRows)) {
      const id = `factor-${name.replace(/[^a-z]/gi,"")}`;
      const factor = Number(document.querySelector("#"+id).value);
      next[name] = runningMaleRows[name].map(rankRow => rankRow.map(seconds => Math.round(seconds * factor)));
    }
    const previous = state.femaleRunning;
    state.femaleRunning = { ...next, factors };
    for (const name of Object.keys(runningMaleRows)) {
      const id = `factor-${name.replace(/[^a-z]/gi,"")}`;
      factors[name] = Number(document.querySelector("#"+id).value);
    }
    state.femaleRunning.factors = factors;
    if (!save()) {
      state.femaleRunning = previous;
      return;
    }
    closeModal(); render();
  });
}

function historySection(key, items) {
  if (!items.length) return "";
  const sorted = [...items].sort((a,b) => new Date(b.date) - new Date(a.date));
  const { type } = parseKey(key);
  return `<div style="margin-top:18px"><div class="section-title"><h3>Historique</h3></div><div class="history-list">${sorted.map((p,i) => {
    const originalIndex = items.indexOf(p);
    let detail = performanceSummary(key,p);
    if (type === "muscle" && p.machine) detail += ` · ${escapeHtml(p.machine)}`;
    if (type === "power" && p.status) detail += ` · ${escapeHtml(p.status)}`;
    if (type === "run" && p.courseType) detail += ` · ${escapeHtml(p.courseType)} · ${escapeHtml(p.sex)}`;
    const result = rankForPerformance(key,p);
    return `<div class="history-row"><span class="muted small">${new Date(p.date).toLocaleDateString("fr-FR")}</span><strong>${escapeHtml(detail)}</strong><span class="muted small">${rankLabel(result)}<small class="percentile-label">${percentileLabel(result)}</small></span><button class="text-btn" data-delete-perf="${escapeHtml(key)}:${originalIndex}">Suppr.</button></div>`;
  }).join("")}</div></div>`;
}

function chartSection(key, items, type) {
  if (items.length < 2) return "";
  const sorted = [...items].sort((a,b) => new Date(a.date) - new Date(b.date));
  let values = sorted.map(p => {
    if (type === "muscle") return equivalentTo10(Number(p.charge),Number(p.reps))/Number(p.weight);
    if (type === "power") return Number(p.oneRM)/Number(p.weight);
    if (type === "cal") return Number(p.reps);
    if (type === "run") return Number(p.seconds)/60;
    return 0;
  });
  const min = Math.min(...values), max = Math.max(...values);
  const spread = max - min || 1;
  const points = values.map((v,i) => {
    const x = 20 + i * (560/(values.length-1));
    const y = 190 - ((v-min)/spread)*150;
    return `${x},${y}`;
  }).join(" ");
  return `<div class="chart"><svg viewBox="0 0 600 220" preserveAspectRatio="none"><polyline fill="none" stroke="#85b83f" stroke-width="3" points="${points}"/>${values.map((v,i) => {
    const x=20+i*(560/(values.length-1)); const y=190-((v-min)/spread)*150;
    return `<circle cx="${x}" cy="${y}" r="5" fill="#f2c14f"/>`;
  }).join("")}<line x1="20" y1="200" x2="580" y2="200" stroke="#39444d"/></svg></div>`;
}

function render() {
  let content = "";
  if (route === "musculation" || route === "powerlifting" || route === "calisthenie") content = categoryPage(route);
  else if (route === "running") content = runningPage();
  else content = dashboard();
  app.innerHTML = `<div class="shell">${topbar()}${content}</div>`;

  document.querySelectorAll("[data-route]").forEach(button => button.addEventListener("click", () => navigate(button.dataset.route)));
  document.querySelector("[data-open-profile]")?.addEventListener("click", openProfileModal);
  document.querySelector("[data-open-admin]")?.addEventListener("click", openAdminModal);
  document.querySelectorAll("[data-record]").forEach(button => button.addEventListener("click", () => openRecordModal(button.dataset.record)));
  document.querySelector("[data-install-app]")?.addEventListener("click", async () => {
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    render();
  });
}

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${BASE_URL}sw.js`, { scope: BASE_URL })
      .catch(error => console.error("Échec de l’installation hors ligne :", error));
  });
}

render();
