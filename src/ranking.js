export const RANKS = [
  "Zombie", "Piglin", "Blaze", "Evoker",
  "Elder Guardian", "Warden", "Wither", "Ender Dragon"
];

export const RANK_COLORS = {
  Zombie: "#79a94b",
  Piglin: "#d06b58",
  Blaze: "#f4aa44",
  Evoker: "#9b79b8",
  "Elder Guardian": "#58b8bd",
  Warden: "#31b8a6",
  Wither: "#c5ccd6",
  "Ender Dragon": "#a678d1"
};

export const RANK_PERCENTILE_BANDS = [
  [70, 100],
  [50, 70],
  [30, 50],
  [15, 30],
  [5, 15],
  [1, 5],
  [0.1, 1],
  [0.1, 0.1]
];

export function getEstimatedTopPercentile(result) {
  if (!result) return null;
  const rankIndex = RANKS.indexOf(result.rank);
  if (rankIndex < 0 || result.division < 1 || result.division > 3) return null;
  if (rankIndex === RANKS.length - 1) return { value: 0.1, upperBound: true };
  const [best, worst] = RANK_PERCENTILE_BANDS[rankIndex];
  return {
    value: worst + (best - worst) * ((result.division - 1) / 2),
    upperBound: false
  };
}

export function getRankAtThresholds(value, thresholds, descending = true) {
  let found = null;
  for (let rankIndex = 0; rankIndex < RANKS.length; rankIndex++) {
    for (let division = 0; division < 3; division++) {
      const threshold = thresholds[rankIndex]?.[division];
      if (threshold == null) continue;
      const reached = descending ? value >= threshold : value <= threshold;
      if (reached) found = { rankIndex, division: division + 1, rank: RANKS[rankIndex], threshold };
    }
  }
  return found;
}

export function flattenIndex(rankIndex, division) {
  return rankIndex * 3 + division - 1;
}

export function getNextThreshold(value, thresholds, descending = true) {
  for (let rankIndex = 0; rankIndex < RANKS.length; rankIndex++) {
    for (let division = 0; division < 3; division++) {
      const threshold = thresholds[rankIndex][division];
      const reached = descending ? value >= threshold : value <= threshold;
      if (!reached) return { rankIndex, division: division + 1, rank: RANKS[rankIndex], threshold };
    }
  }
  return null;
}

export function equivalentTo10(weight, reps) {
  return weight * (1 + reps / 30) / (1 + 10 / 30);
}

export function kgToLb(kg) { return kg * 2.2046226218; }
export function lbToKg(lb) { return lb / 2.2046226218; }

export function secondsToTime(totalSeconds) {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "--";
  totalSeconds = Math.round(totalSeconds);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

export function timeToSeconds(text) {
  if (!text) return NaN;
  const parts = String(text).trim().split(":").map(Number);
  if (parts.some(Number.isNaN)) return NaN;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return NaN;
}
