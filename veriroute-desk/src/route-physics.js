/**
 * VeriRoute Desk — Deterministic Maritime Route Physics & Cold-Chain Engine.
 *
 * Pure ES Module compatible with Browser and Node 22+ (zero npm dependencies).
 * LLMs NEVER perform route distance, speed-loss, thermal-margin, fuel, or EU ETS arithmetic:
 * all calculations run deterministically here.
 */

const EARTH_RADIUS_NM = 3440.065;
const VLSFO_CO2_FACTOR = 3.114; // IMO Fourth GHG Study: 3.114 tCO2 per metric ton VLSFO
export const VLSFO_PRICE_USD_PER_MT = 620; // Reference VLSFO marine bunker benchmark ($620/MT)
const EUA_PRICE_EUR_PER_TON = 78.0; // Reference EU ETS allowance price (EUR/tCO2, 2026-2027 100% phase-in)
const EUR_TO_USD = 1.09;

export const CARGO_PROFILES = Object.freeze({
  biologics_2c_8c: Object.freeze({
    id: "biologics_2c_8c",
    label: "Biologics Cold-Chain (2°C–8°C)",
    setpointC: "2°C to 8°C",
    thermalMultiplier: 1.0,
    reeferAuxMtPerDay: 8.5,
  }),
  mrna_cryo_neg70c: Object.freeze({
    id: "mrna_cryo_neg70c",
    label: "Cryo mRNA Therapeutics (-70°C)",
    setpointC: "-70°C ± 3°C",
    thermalMultiplier: 0.88,
    reeferAuxMtPerDay: 11.2,
  }),
  fresh_perishables_0c_4c: Object.freeze({
    id: "fresh_perishables_0c_4c",
    label: "High-Value Perishables (0°C–4°C)",
    setpointC: "0°C to 4°C",
    thermalMultiplier: 0.84,
    reeferAuxMtPerDay: 7.4,
  }),
});

export const TRADE_LANES = Object.freeze({
  shanghai_rotterdam: Object.freeze({
    id: "shanghai_rotterdam",
    name: "Shanghai (CNSHA) → Rotterdam (NLRTM)",
    vesselClass: "14,000 TEU Reefer-Capable ULCV",
    baseServiceSpeedKt: 19.5,
    basePropulsionMtPerDay: 92.0,
    baseThermalBudgetHours: 860,
    euEtsScopeFactor: 0.5, // Extra-EU voyage calling at EU port: 50% of emissions covered (100% phase-in 2026+)
    primary: Object.freeze({
      id: "suez_red_sea",
      label: "Primary: Suez Canal / Red Sea Corridor",
      shortLabel: "Suez / Red Sea",
      chokepointIds: Object.freeze(["malacca", "bab_el_mandeb", "suez_north", "gibraltar", "english_channel"]),
      canalAndSecurityWaitHours: 64, // Suez convoy + Bab el-Mandeb naval escort / disruption staging
      warRiskSurchargeUsd: 185000,
      disruptionAdvisory: "Elevated Bab el-Mandeb transit disruption & war-risk hull surcharge active.",
      waypoints: Object.freeze([
        { name: "Shanghai", lat: 31.23, lon: 121.47 },
        { name: "East China Sea Offshore", lat: 28.20, lon: 123.00 },
        { name: "Taiwan Strait", lat: 24.50, lon: 119.90 },
        { name: "South China Sea", lat: 12.00, lon: 113.00 },
        { name: "Singapore Strait", lat: 1.12, lon: 103.55 },
        { name: "Strait of Malacca", lat: 2.80, lon: 100.80 },
        { name: "Aceh Head / Andaman Exit", lat: 6.20, lon: 94.80 },
        { name: "Sri Lanka South", lat: 5.40, lon: 80.50 },
        { name: "Arabian Sea", lat: 10.50, lon: 62.00 },
        { name: "Gulf of Aden", lat: 12.20, lon: 48.00 },
        { name: "Bab el-Mandeb", lat: 12.58, lon: 43.33 },
        { name: "Red Sea Mid", lat: 20.50, lon: 38.50 },
        { name: "Suez South", lat: 29.85, lon: 32.56 },
        { name: "Port Said / Suez North", lat: 31.40, lon: 32.30 },
        { name: "Crete South", lat: 34.30, lon: 24.50 },
        { name: "Sicily Strait", lat: 36.60, lon: 13.80 },
        { name: "Pantelleria / Sardinia South", lat: 37.80, lon: 10.60 },
        { name: "Alboran Sea", lat: 36.35, lon: -2.50 },
        { name: "Strait of Gibraltar", lat: 35.96, lon: -5.60 },
        { name: "Cape St. Vincent", lat: 36.80, lon: -9.80 },
        { name: "Cape Finisterre", lat: 43.30, lon: -9.90 },
        { name: "Ushant / Western Approaches", lat: 48.70, lon: -5.80 },
        { name: "Mid-Channel", lat: 50.25, lon: -2.00 },
        { name: "Dover Strait", lat: 51.05, lon: 1.45 },
        { name: "Hoek van Holland Offshore", lat: 52.00, lon: 3.40 },
        { name: "Rotterdam", lat: 51.92, lon: 4.48 },
      ]),
    }),
    resilient: Object.freeze({
      id: "cape_good_hope",
      label: "Resilient Reroute: Cape of Good Hope Track",
      shortLabel: "Cape of Good Hope",
      chokepointIds: Object.freeze(["malacca", "cape_good_hope", "english_channel"]),
      canalAndSecurityWaitHours: 6,
      warRiskSurchargeUsd: 0,
      disruptionAdvisory: "Avoids Red Sea war-risk zone; monitor Southern Ocean swell around Cape of Good Hope.",
      waypoints: Object.freeze([
        { name: "Shanghai", lat: 31.23, lon: 121.47 },
        { name: "East China Sea Offshore", lat: 28.20, lon: 123.00 },
        { name: "Taiwan Strait", lat: 24.50, lon: 119.90 },
        { name: "South China Sea", lat: 12.00, lon: 113.00 },
        { name: "Singapore Strait", lat: 1.12, lon: 103.55 },
        { name: "Strait of Malacca", lat: 2.80, lon: 100.80 },
        { name: "Aceh Head / Andaman Exit", lat: 5.95, lon: 94.90 },
        { name: "Indian Ocean Mid", lat: -12.50, lon: 73.00 },
        { name: "Madagascar South", lat: -26.50, lon: 46.80 },
        { name: "Agulhas Offshore", lat: -35.40, lon: 21.80 },
        { name: "Cape of Good Hope", lat: -34.60, lon: 18.00 },
        { name: "South Atlantic", lat: -10.00, lon: 0.50 },
        { name: "Gulf of Guinea West", lat: 3.50, lon: -12.50 },
        { name: "Cape Verde Approach", lat: 10.80, lon: -17.90 },
        { name: "Dakar Offshore", lat: 14.80, lon: -18.20 },
        { name: "Canary Islands", lat: 28.20, lon: -16.80 },
        { name: "Cape St. Vincent", lat: 36.80, lon: -9.80 },
        { name: "Cape Finisterre", lat: 43.30, lon: -9.90 },
        { name: "Ushant / Western Approaches", lat: 48.70, lon: -5.80 },
        { name: "Mid-Channel", lat: 50.25, lon: -2.00 },
        { name: "Dover Strait", lat: 51.05, lon: 1.45 },
        { name: "Hoek van Holland Offshore", lat: 52.00, lon: 3.40 },
        { name: "Rotterdam", lat: 51.92, lon: 4.48 },
      ]),
    }),
  }),
  rotterdam_new_york: Object.freeze({
    id: "rotterdam_new_york",
    name: "Rotterdam (NLRTM) → New York (USNYC)",
    vesselClass: "5,500 TEU North Atlantic Reefer Express",
    baseServiceSpeedKt: 18.5,
    basePropulsionMtPerDay: 58.0,
    baseThermalBudgetHours: 286,
    euEtsScopeFactor: 0.5, // Extra-EU voyage departing EU port: 50% of emissions covered under EU ETS
    primary: Object.freeze({
      id: "north_atlantic_direct",
      label: "Primary: North Atlantic Direct Great-Circle Track",
      shortLabel: "North Atlantic Direct",
      chokepointIds: Object.freeze(["english_channel", "north_atlantic_mid"]),
      canalAndSecurityWaitHours: 4,
      warRiskSurchargeUsd: 0,
      disruptionAdvisory: "Shortest track; high exposure to Mid-North Atlantic extratropical storm head-seas.",
      waypoints: Object.freeze([
        { name: "Rotterdam", lat: 51.92, lon: 4.48 },
        { name: "Hoek van Holland Offshore", lat: 52.00, lon: 3.40 },
        { name: "Dover Strait", lat: 51.05, lon: 1.45 },
        { name: "Mid-Channel", lat: 50.25, lon: -2.00 },
        { name: "Land's End", lat: 49.55, lon: -6.00 },
        { name: "Mid-North Atlantic", lat: 45.50, lon: -35.00 },
        { name: "Grand Banks", lat: 42.50, lon: -52.00 },
        { name: "New York Approach", lat: 40.20, lon: -71.80 },
        { name: "Ambrose Channel", lat: 40.38, lon: -73.65 },
        { name: "New York", lat: 40.68, lon: -74.04 },
      ]),
    }),
    resilient: Object.freeze({
      id: "southern_azores_track",
      label: "Resilient Reroute: Southern Azores Storm-Avoidance Track",
      shortLabel: "Southern Azores Track",
      chokepointIds: Object.freeze(["english_channel", "gibraltar"]),
      canalAndSecurityWaitHours: 4,
      warRiskSurchargeUsd: 0,
      disruptionAdvisory: "Adds ~770 nm southward arc to bypass North Atlantic gale waves and preserve hull & reefer stability.",
      waypoints: Object.freeze([
        { name: "Rotterdam", lat: 51.92, lon: 4.48 },
        { name: "Hoek van Holland Offshore", lat: 52.00, lon: 3.40 },
        { name: "Dover Strait", lat: 51.05, lon: 1.45 },
        { name: "Mid-Channel", lat: 50.25, lon: -2.00 },
        { name: "Ushant / Western Approaches", lat: 48.70, lon: -5.80 },
        { name: "Cape Finisterre", lat: 43.30, lon: -9.90 },
        { name: "Iberian Offshore", lat: 37.90, lon: -13.50 },
        { name: "Azores South", lat: 36.40, lon: -28.00 },
        { name: "Bermuda North", lat: 36.80, lon: -54.00 },
        { name: "Cape Hatteras Offshore", lat: 38.20, lon: -70.80 },
        { name: "Ambrose Channel", lat: 40.38, lon: -73.65 },
        { name: "New York", lat: 40.68, lon: -74.04 },
      ]),
    }),
  }),
});

export const TRADE_LANE_IDS = Object.freeze(Object.keys(TRADE_LANES));
export const CARGO_PROFILE_IDS = Object.freeze(Object.keys(CARGO_PROFILES));
export const HAZARD_STRESS_MODES = Object.freeze(["live", "red_sea_surge_50", "north_atlantic_storm_surge"]);

export function getStressModeForLane(laneId) {
  return laneId === "rotterdam_new_york" ? "north_atlantic_storm_surge" : "red_sea_surge_50";
}

export function normalizeHazardStressMode(mode) {
  if (mode === "red_sea_surge_50" || mode === "north_atlantic_storm_surge") return mode;
  return "live";
}

const DOUGLAS_TABLE = Object.freeze([
  { degree: 0, maxMeters: 0, label: "Calm (glassy)" },
  { degree: 1, maxMeters: 0.1, label: "Calm (rippled)" },
  { degree: 2, maxMeters: 0.5, label: "Smooth" },
  { degree: 3, maxMeters: 1.25, label: "Slight" },
  { degree: 4, maxMeters: 2.5, label: "Moderate" },
  { degree: 5, maxMeters: 4.0, label: "Rough" },
  { degree: 6, maxMeters: 6.0, label: "Very rough" },
  { degree: 7, maxMeters: 9.0, label: "High" },
  { degree: 8, maxMeters: 14.0, label: "Very high" },
  { degree: 9, maxMeters: Infinity, label: "Phenomenal" },
]);

const BEAUFORT_TABLE = Object.freeze([
  { force: 0, maxKnots: 1, label: "Calm" },
  { force: 1, maxKnots: 4, label: "Light air" },
  { force: 2, maxKnots: 7, label: "Light breeze" },
  { force: 3, maxKnots: 11, label: "Gentle breeze" },
  { force: 4, maxKnots: 17, label: "Moderate breeze" },
  { force: 5, maxKnots: 22, label: "Fresh breeze" },
  { force: 6, maxKnots: 28, label: "Strong breeze" },
  { force: 7, maxKnots: 34, label: "Near gale" },
  { force: 8, maxKnots: 41, label: "Gale" },
  { force: 9, maxKnots: 48, label: "Strong gale" },
  { force: 10, maxKnots: 56, label: "Storm" },
  { force: 11, maxKnots: 64, label: "Violent storm" },
  { force: 12, maxKnots: Infinity, label: "Hurricane force" },
]);

export function roundTo(value, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}

/**
 * Format signed thermal reserve hours cleanly without ever producing "+-".
 */
export function formatSignedHours(hours) {
  const rounded = roundTo(hours, 1);
  return rounded >= 0 ? `+${rounded}h` : `${rounded}h`;
}

/**
 * Exact WMO Douglas Sea Scale (0-9) matching SeaPulse Marine Oracle.
 */
export function classifyDouglasScale(waveHeightM) {
  const hs = Number(waveHeightM);
  if (!Number.isFinite(hs) || hs < 0) {
    throw new RangeError(`waveHeightM must be a non-negative finite number, received ${waveHeightM}`);
  }
  if (hs === 0) return { degree: 0, label: DOUGLAS_TABLE[0].label, waveHeightM: 0 };
  for (let i = 1; i < DOUGLAS_TABLE.length; i += 1) {
    if (hs <= DOUGLAS_TABLE[i].maxMeters) {
      return { degree: DOUGLAS_TABLE[i].degree, label: DOUGLAS_TABLE[i].label, waveHeightM: roundTo(hs, 2) };
    }
  }
  return { degree: 9, label: DOUGLAS_TABLE[9].label, waveHeightM: roundTo(hs, 2) };
}

/**
 * Exact WMO Beaufort Wind Scale (0-12) matching SeaPulse Marine Oracle.
 */
export function classifyBeaufortScale(windSpeedKt) {
  const kt = Number(windSpeedKt);
  if (!Number.isFinite(kt) || kt < 0) {
    throw new RangeError(`windSpeedKt must be a non-negative finite number, received ${windSpeedKt}`);
  }
  for (const row of BEAUFORT_TABLE) {
    if (kt < row.maxKnots) {
      return { force: row.force, label: row.label, windSpeedKt: roundTo(kt, 1) };
    }
  }
  return { force: 12, label: BEAUFORT_TABLE[12].label, windSpeedKt: roundTo(kt, 1) };
}

/**
 * Compute great-circle distance in nautical miles between two {lat, lon} coordinates.
 */
export function haversineNm(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return EARTH_RADIUS_NM * c;
}

/**
 * Sum Haversine leg distances across an ordered waypoint array (nautical miles).
 */
export function routeDistanceNm(waypoints) {
  if (!Array.isArray(waypoints) || waypoints.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < waypoints.length - 1; i += 1) {
    total += haversineNm(waypoints[i], waypoints[i + 1]);
  }
  return roundTo(total, 1);
}

/**
 * Naval quadratic wave + wind speed retention factor (0.45 to 1.00).
 * Matches SeaPulse Marine Oracle's Kwon/ISO 15016 curve for cross-origin consistency.
 */
export function computeNavalSpeedFactor(waveHeightM, windSpeedKt) {
  const hs = Math.max(0, Number(waveHeightM) || 0);
  const ws = Math.max(0, Number(windSpeedKt) || 0);
  const waveLoss = 0.0065 * hs * hs + 0.006 * hs;
  const effectiveWind = Math.max(0, ws - 10);
  const windLoss = 0.00008 * effectiveWind * effectiveWind;
  return roundTo(Math.max(0.45, Math.min(1.0, 1.0 - (waveLoss + windLoss))), 4);
}

/**
 * Exact 8-chokepoint climatological baselines matching SeaPulse Marine Oracle 1:1.
 */
export const FALLBACK_CHOKEPOINT_BASELINES = Object.freeze({
  malacca: Object.freeze({
    name: "Strait of Malacca",
    waveHeightM: 0.9,
    swellHeightM: 0.6,
    wavePeriodS: 6.2,
    windSpeedKt: 12.5,
    windGustKt: 17.0,
    windDirectionDeg: 215,
  }),
  bab_el_mandeb: Object.freeze({
    name: "Bab el-Mandeb / Red Sea",
    waveHeightM: 2.4,
    swellHeightM: 1.8,
    wavePeriodS: 8.1,
    windSpeedKt: 23.0,
    windGustKt: 31.0,
    windDirectionDeg: 145,
  }),
  suez_north: Object.freeze({
    name: "Port Said / Suez Approach",
    waveHeightM: 1.3,
    swellHeightM: 0.9,
    wavePeriodS: 6.8,
    windSpeedKt: 15.5,
    windGustKt: 21.0,
    windDirectionDeg: 325,
  }),
  cape_good_hope: Object.freeze({
    name: "Cape of Good Hope",
    waveHeightM: 3.2,
    swellHeightM: 2.7,
    wavePeriodS: 12.4,
    windSpeedKt: 22.5,
    windGustKt: 30.5,
    windDirectionDeg: 240,
  }),
  gibraltar: Object.freeze({
    name: "Strait of Gibraltar",
    waveHeightM: 1.7,
    swellHeightM: 1.2,
    wavePeriodS: 7.6,
    windSpeedKt: 18.5,
    windGustKt: 25.0,
    windDirectionDeg: 85,
  }),
  english_channel: Object.freeze({
    name: "Dover Strait / English Channel",
    waveHeightM: 2.1,
    swellHeightM: 1.4,
    wavePeriodS: 7.0,
    windSpeedKt: 22.0,
    windGustKt: 29.5,
    windDirectionDeg: 250,
  }),
  panama_pacific: Object.freeze({
    name: "Panama Canal Pacific Approach",
    waveHeightM: 1.1,
    swellHeightM: 0.8,
    wavePeriodS: 10.5,
    windSpeedKt: 11.0,
    windGustKt: 15.5,
    windDirectionDeg: 195,
  }),
  north_atlantic_mid: Object.freeze({
    name: "Mid-North Atlantic Corridor",
    waveHeightM: 4.6,
    swellHeightM: 3.8,
    wavePeriodS: 11.8,
    windSpeedKt: 34.0,
    windGustKt: 45.5,
    windDirectionDeg: 280,
  }),
});

/**
 * Exact composite transit hazard score (0-100) matching SeaPulse Marine Oracle 1:1,
 * including exact wave, swell, sustained wind, and gust contributions.
 */
export function computeHazardScore({ waveHeightM, swellHeightM = 0, windSpeedKt, windGustKt = windSpeedKt }) {
  const hs = Math.max(0, Number(waveHeightM) || 0);
  const sw = Math.max(0, Number(swellHeightM) || 0);
  const ws = Math.max(0, Number(windSpeedKt) || 0);
  const wg = Math.max(ws, Number(windGustKt) || ws);

  const wavePts = Math.min(50, (hs / 7.5) * 50);
  const swellPts = Math.min(10, sw * 2.2);
  const windPts = Math.min(30, (ws / 50) * 30);
  const gustPts = Math.min(10, ((wg - ws) / 25) * 10);

  const score = Math.max(0, Math.min(100, Math.round(wavePts + swellPts + windPts + gustPts)));
  let riskBand = "Low";
  if (score >= 75) riskBand = "Severe";
  else if (score >= 50) riskBand = "High";
  else if (score >= 25) riskBand = "Moderate";

  return { score, riskBand };
}

/**
 * Build an exact WMO deterministic fallback snapshot for one chokepoint (1:1 parity with SeaPulse).
 */
export function buildFallbackChokepointSnapshot(chokepointId, nowIso = null) {
  const base = FALLBACK_CHOKEPOINT_BASELINES[chokepointId] || FALLBACK_CHOKEPOINT_BASELINES.malacca;
  const douglas = classifyDouglasScale(base.waveHeightM);
  const beaufort = classifyBeaufortScale(base.windSpeedKt);
  const hazard = computeHazardScore({
    waveHeightM: base.waveHeightM,
    swellHeightM: base.swellHeightM,
    windSpeedKt: base.windSpeedKt,
    windGustKt: base.windGustKt,
  });
  const speedPenaltyFactor = computeNavalSpeedFactor(base.waveHeightM, base.windSpeedKt);

  return {
    chokepoint_id: chokepointId,
    name: base.name,
    source: "deterministic-fallback",
    observed_at_utc: nowIso || new Date().toISOString(),
    metrics: {
      wave_height_m: roundTo(base.waveHeightM, 2),
      swell_height_m: roundTo(base.swellHeightM, 2),
      wave_period_s: roundTo(base.wavePeriodS, 1),
      wind_speed_kt: roundTo(base.windSpeedKt, 1),
      wind_gust_kt: roundTo(base.windGustKt, 1),
      wind_direction_deg: Math.round(base.windDirectionDeg),
    },
    scales: {
      douglas_degree: douglas.degree,
      douglas_label: douglas.label,
      beaufort_force: beaufort.force,
      beaufort_label: beaufort.label,
    },
    hazard_score: hazard.score,
    risk_band: hazard.riskBand,
    speed_penalty_factor: speedPenaltyFactor,
    speed_loss_pct: roundTo((1 - speedPenaltyFactor) * 100, 1),
  };
}

function defaultSnapshotFor(chokepointId) {
  return buildFallbackChokepointSnapshot(chokepointId);
}

/**
 * Apply optional What-If corridor storm/hazard stress overlay cleanly without mutating stored telemetry.
 * - "red_sea_surge_50": amplifies Bab el-Mandeb & Suez North (+50% wave/swell/wind/gust)
 * - "north_atlantic_storm_surge": amplifies Mid-North Atlantic to realistic winter gale (Douglas 7 / Beaufort 9, >=6.2m / >=44kt)
 */
export function applyHazardStressOverlay(chokepointId, snap, hazardStressMode) {
  if (!snap) return snap;
  if (hazardStressMode === "red_sea_surge_50") {
    if (chokepointId !== "bab_el_mandeb" && chokepointId !== "suez_north") return snap;
    const baseWave = Number(snap.metrics?.wave_height_m) || 0;
    const baseSwell = Number(snap.metrics?.swell_height_m) || 0;
    const baseWind = Number(snap.metrics?.wind_speed_kt) || 0;
    const baseGust = Number(snap.metrics?.wind_gust_kt) || baseWind;

    const waveHeightM = roundTo(baseWave * 1.5, 2);
    const swellHeightM = roundTo(baseSwell * 1.5, 2);
    const windSpeedKt = roundTo(baseWind * 1.5, 1);
    const windGustKt = roundTo(baseGust * 1.5, 1);
    const douglas = classifyDouglasScale(waveHeightM);
    const beaufort = classifyBeaufortScale(windSpeedKt);
    const hazard = computeHazardScore({ waveHeightM, swellHeightM, windSpeedKt, windGustKt });
    const speedPenaltyFactor = computeNavalSpeedFactor(waveHeightM, windSpeedKt);

    return {
      ...snap,
      simulated_surge: true,
      metrics: {
        ...snap.metrics,
        wave_height_m: waveHeightM,
        swell_height_m: swellHeightM,
        wind_speed_kt: windSpeedKt,
        wind_gust_kt: windGustKt,
      },
      scales: {
        douglas_degree: douglas.degree,
        douglas_label: douglas.label,
        beaufort_force: beaufort.force,
        beaufort_label: beaufort.label,
      },
      hazard_score: hazard.score,
      risk_band: hazard.riskBand,
      speed_penalty_factor: speedPenaltyFactor,
      speed_loss_pct: roundTo((1 - speedPenaltyFactor) * 100, 1),
    };
  }

  if (hazardStressMode === "north_atlantic_storm_surge") {
    if (chokepointId !== "north_atlantic_mid") return snap;
    const baseWave = Number(snap.metrics?.wave_height_m) || 0;
    const baseSwell = Number(snap.metrics?.swell_height_m) || 0;
    const baseWind = Number(snap.metrics?.wind_speed_kt) || 0;
    const baseGust = Number(snap.metrics?.wind_gust_kt) || baseWind;

    const waveHeightM = roundTo(Math.max(6.2, baseWave * 1.5), 2);
    const swellHeightM = roundTo(Math.max(4.2, baseSwell * 1.5), 2);
    const windSpeedKt = roundTo(Math.max(44.0, baseWind * 1.5), 1);
    const windGustKt = roundTo(Math.max(56.0, baseGust * 1.5, windSpeedKt + 12.0), 1);
    const douglas = classifyDouglasScale(waveHeightM);
    const beaufort = classifyBeaufortScale(windSpeedKt);
    const hazard = computeHazardScore({ waveHeightM, swellHeightM, windSpeedKt, windGustKt });
    const speedPenaltyFactor = computeNavalSpeedFactor(waveHeightM, windSpeedKt);

    return {
      ...snap,
      simulated_surge: true,
      metrics: {
        ...snap.metrics,
        wave_height_m: waveHeightM,
        swell_height_m: swellHeightM,
        wind_speed_kt: windSpeedKt,
        wind_gust_kt: windGustKt,
      },
      scales: {
        douglas_degree: douglas.degree,
        douglas_label: douglas.label,
        beaufort_force: beaufort.force,
        beaufort_label: beaufort.label,
      },
      hazard_score: hazard.score,
      risk_band: hazard.riskBand,
      speed_penalty_factor: speedPenaltyFactor,
      speed_loss_pct: roundTo((1 - speedPenaltyFactor) * 100, 1),
    };
  }

  return snap;
}

/**
 * Evaluate a single corridor option deterministically from waypoints, cargo profile, and telemetry map.
 */
export function evaluateCorridorOption({
  lane,
  corridor,
  cargoProfile,
  telemetryById = {},
  customThermalBudgetHours = null,
  vlsfoPriceUsdPerMt = VLSFO_PRICE_USD_PER_MT,
  hazardStressMode = "live",
}) {
  const effectiveVlsfoPrice =
    Number.isFinite(Number(vlsfoPriceUsdPerMt)) && Number(vlsfoPriceUsdPerMt) >= 200 && Number(vlsfoPriceUsdPerMt) <= 2000
      ? Math.round(Number(vlsfoPriceUsdPerMt))
      : VLSFO_PRICE_USD_PER_MT;
  const isRedSeaSurge = hazardStressMode === "red_sea_surge_50";
  const isAtlanticStorm = hazardStressMode === "north_atlantic_storm_surge";
  const hasRedSeaExposure =
    corridor.chokepointIds.includes("bab_el_mandeb") || corridor.chokepointIds.includes("suez_north");
  const hasAtlanticExposure = corridor.chokepointIds.includes("north_atlantic_mid");

  const distanceNm = routeDistanceNm(corridor.waypoints);
  const snapshots = corridor.chokepointIds.map((id) =>
    applyHazardStressOverlay(id, telemetryById[id] || defaultSnapshotFor(id), hazardStressMode),
  );

  const factors = snapshots.map((s) =>
    Number.isFinite(Number(s.speed_penalty_factor))
      ? Number(s.speed_penalty_factor)
      : computeNavalSpeedFactor(s.metrics?.wave_height_m, s.metrics?.wind_speed_kt),
  );
  const hazards = snapshots.map((s) => Number(s.hazard_score) || 0);
  const waves = snapshots.map((s) => Number(s.metrics?.wave_height_m) || 0);
  const winds = snapshots.map((s) => Number(s.metrics?.wind_speed_kt) || 0);

  const minFactor = Math.min(...factors);
  const avgFactor = factors.reduce((sum, f) => sum + f, 0) / factors.length;
  // Route speed retention weights the worst corridor choke heavily (55%) + corridor mean (45%).
  const effectiveSpeedFactor = roundTo(Math.max(0.45, Math.min(1.0, 0.55 * minFactor + 0.45 * avgFactor)), 4);
  const effectiveSpeedKt = roundTo(lane.baseServiceSpeedKt * effectiveSpeedFactor, 2);

  const canalWaitHours =
    isRedSeaSurge && hasRedSeaExposure
      ? Math.round(corridor.canalAndSecurityWaitHours * 1.5)
      : corridor.canalAndSecurityWaitHours;
  const warRiskSurchargeUsd =
    isRedSeaSurge && hasRedSeaExposure
      ? Math.round(corridor.warRiskSurchargeUsd * 1.5)
      : corridor.warRiskSurchargeUsd;

  const steamingHours = distanceNm / effectiveSpeedKt;
  const totalTransitHours = roundTo(steamingHours + canalWaitHours, 1);
  const totalTransitDays = roundTo(totalTransitHours / 24, 2);

  const maxThermalBudgetHours =
    Number.isFinite(Number(customThermalBudgetHours)) && Number(customThermalBudgetHours) > 0
      ? Number(customThermalBudgetHours)
      : Math.round(lane.baseThermalBudgetHours * cargoProfile.thermalMultiplier);

  const thermalMarginHours = roundTo(maxThermalBudgetHours - totalTransitHours, 1);
  let thermalStatus = "SAFE";
  if (thermalMarginHours < 0) thermalStatus = "EXCURSION_RISK";
  else if (thermalMarginHours < 48) thermalStatus = "TIGHT";

  // Fuel burn model: base propulsion burn scaled by steaming days + added weather resistance penalty + reefer aux.
  const weatherBurnMultiplier = 1 + (1 / effectiveSpeedFactor - 1) * 0.65;
  const propulsionFuelMt = (steamingHours / 24) * lane.basePropulsionMtPerDay * weatherBurnMultiplier;
  const reeferAuxFuelMt = (totalTransitHours / 24) * cargoProfile.reeferAuxMtPerDay;
  const totalFuelMt = roundTo(propulsionFuelMt + reeferAuxFuelMt, 1);

  const co2TotalMt = roundTo(totalFuelMt * VLSFO_CO2_FACTOR, 1);
  const euEtsCoveredCo2Mt = roundTo(co2TotalMt * lane.euEtsScopeFactor, 1);
  const euEtsCostEur = Math.round(euEtsCoveredCo2Mt * EUA_PRICE_EUR_PER_TON);
  const euEtsCostUsd = Math.round(euEtsCostEur * EUR_TO_USD);
  const fuelCostUsd = Math.round(totalFuelMt * effectiveVlsfoPrice);
  const totalVariableCostUsd = fuelCostUsd + euEtsCostUsd + warRiskSurchargeUsd;

  const peakHazardScore = Math.max(...hazards);
  const avgHazardScore = Math.round(hazards.reduce((sum, h) => sum + h, 0) / hazards.length);
  const maxWaveHeightM = roundTo(Math.max(...waves), 2);
  const maxWindSpeedKt = roundTo(Math.max(...winds), 1);

  return {
    option_id: corridor.id,
    label: corridor.label,
    short_label: corridor.shortLabel,
    chokepoint_ids: [...corridor.chokepointIds],
    distance_nm: distanceNm,
    base_speed_kt: lane.baseServiceSpeedKt,
    effective_speed_factor: effectiveSpeedFactor,
    effective_speed_kt: effectiveSpeedKt,
    steaming_hours: roundTo(steamingHours, 1),
    canal_and_security_wait_hours: canalWaitHours,
    total_transit_hours: totalTransitHours,
    total_transit_days: totalTransitDays,
    max_thermal_budget_hours: maxThermalBudgetHours,
    thermal_margin_hours: thermalMarginHours,
    thermal_status: thermalStatus,
    cold_chain_safe: thermalStatus !== "EXCURSION_RISK",
    coldChainSafe: thermalStatus !== "EXCURSION_RISK",
    fuel_mt: totalFuelMt,
    propulsion_fuel_mt: roundTo(propulsionFuelMt, 1),
    reefer_aux_fuel_mt: roundTo(reeferAuxFuelMt, 1),
    vlsfo_price_usd_per_mt: effectiveVlsfoPrice,
    fuel_cost_usd: fuelCostUsd,
    co2_total_mt: co2TotalMt,
    eu_ets_scope_pct: Math.round(lane.euEtsScopeFactor * 100),
    eu_ets_covered_co2_mt: euEtsCoveredCo2Mt,
    eu_ets_cost_eur: euEtsCostEur,
    eu_ets_cost_usd: euEtsCostUsd,
    war_risk_surcharge_usd: warRiskSurchargeUsd,
    total_variable_cost_usd: totalVariableCostUsd,
    peak_hazard_score: peakHazardScore,
    avg_hazard_score: avgHazardScore,
    max_wave_height_m: maxWaveHeightM,
    max_wind_speed_kt: maxWindSpeedKt,
    simulated_surge_applied: (isRedSeaSurge && hasRedSeaExposure) || (isAtlanticStorm && hasAtlanticExposure),
    disruption_advisory: corridor.disruptionAdvisory,
  };
}

/**
 * Deterministic Primary vs Resilient Reroute comparator.
 */
export function compareCorridorOptions({
  laneId,
  cargoProfileId = "biologics_2c_8c",
  telemetryById = {},
  customThermalBudgetHours = null,
  vlsfoPriceUsdPerMt = VLSFO_PRICE_USD_PER_MT,
  hazardStressMode = "live",
}) {
  const lane = TRADE_LANES[laneId];
  if (!lane) {
    return {
      ok: false,
      field: "lane_id",
      reason: `Unknown trade lane "${laneId}". Valid lanes: ${TRADE_LANE_IDS.join(", ")}.`,
    };
  }
  const cargoProfile = CARGO_PROFILES[cargoProfileId];
  if (!cargoProfile) {
    return {
      ok: false,
      field: "cargo_profile",
      reason: `Unknown cargo profile "${cargoProfileId}". Valid profiles: ${CARGO_PROFILE_IDS.join(", ")}.`,
    };
  }

  const effectiveStressMode = normalizeHazardStressMode(hazardStressMode);
  const effectiveVlsfoPrice =
    Number.isFinite(Number(vlsfoPriceUsdPerMt)) && Number(vlsfoPriceUsdPerMt) >= 200 && Number(vlsfoPriceUsdPerMt) <= 2000
      ? Math.round(Number(vlsfoPriceUsdPerMt))
      : VLSFO_PRICE_USD_PER_MT;

  const primary = evaluateCorridorOption({
    lane,
    corridor: lane.primary,
    cargoProfile,
    telemetryById,
    customThermalBudgetHours,
    vlsfoPriceUsdPerMt: effectiveVlsfoPrice,
    hazardStressMode: effectiveStressMode,
  });
  const resilient = evaluateCorridorOption({
    lane,
    corridor: lane.resilient,
    cargoProfile,
    telemetryById,
    customThermalBudgetHours,
    vlsfoPriceUsdPerMt: effectiveVlsfoPrice,
    hazardStressMode: effectiveStressMode,
  });

  const deltas = {
    distance_delta_nm: roundTo(resilient.distance_nm - primary.distance_nm, 1),
    transit_delta_hours: roundTo(resilient.total_transit_hours - primary.total_transit_hours, 1),
    transit_delta_days: roundTo(resilient.total_transit_days - primary.total_transit_days, 2),
    thermal_margin_delta_hours: roundTo(resilient.thermal_margin_hours - primary.thermal_margin_hours, 1),
    fuel_delta_mt: roundTo(resilient.fuel_mt - primary.fuel_mt, 1),
    fuel_cost_delta_usd: resilient.fuel_cost_usd - primary.fuel_cost_usd,
    co2_delta_mt: roundTo(resilient.co2_total_mt - primary.co2_total_mt, 1),
    eu_ets_delta_eur: resilient.eu_ets_cost_eur - primary.eu_ets_cost_eur,
    eu_ets_delta_usd: resilient.eu_ets_cost_usd - primary.eu_ets_cost_usd,
    war_risk_savings_usd: primary.war_risk_surcharge_usd - resilient.war_risk_surcharge_usd,
    net_cost_delta_usd: resilient.total_variable_cost_usd - primary.total_variable_cost_usd,
    peak_hazard_delta: resilient.peak_hazard_score - primary.peak_hazard_score,
  };

  let recommendedKey = "primary";
  let recommendedOptionId = primary.option_id;
  let recommendedLabel = primary.short_label;
  let allRoutesUnsafe = false;
  let rationale = "";
  const surgeApplied = primary.simulated_surge_applied || resilient.simulated_surge_applied;
  const surgeTag = !surgeApplied
    ? ""
    : effectiveStressMode === "north_atlantic_storm_surge"
      ? " [Simulated N. Atlantic Storm]"
      : effectiveStressMode === "red_sea_surge_50"
        ? " [Simulated +50% Red Sea Surge]"
        : "";

  const primarySafe = primary.thermal_status !== "EXCURSION_RISK";
  const resilientSafe = resilient.thermal_status !== "EXCURSION_RISK";

  if (!primarySafe && !resilientSafe) {
    allRoutesUnsafe = true;
    recommendedKey = "NO_SAFE_ROUTE";
    recommendedOptionId = "NO_SAFE_ROUTE";
    recommendedLabel = "NO SAFE ROUTE — Escalate Contingency";
    rationale = `NO SAFE ROUTE${surgeTag}: Both Primary (${primary.short_label}, ${formatSignedHours(primary.thermal_margin_hours)}) and Resilient (${resilient.short_label}, ${formatSignedHours(resilient.thermal_margin_hours)}) breach the ${primary.max_thermal_budget_hours}h cold-chain thermal budget. Routine reroute advisory is blocked; escalate for air-freight transfer, active coolant replenishment, or port-of-refuge contingency.`;
  } else if (!primarySafe && resilientSafe) {
    recommendedKey = "resilient";
    recommendedOptionId = resilient.option_id;
    recommendedLabel = resilient.short_label;
    rationale = `Resilient reroute (${resilient.short_label})${surgeTag} prevents cold-chain thermal excursion (${formatSignedHours(resilient.thermal_margin_hours)} reserve vs ${formatSignedHours(primary.thermal_margin_hours)} on Primary).`;
  } else if (primarySafe && !resilientSafe) {
    recommendedKey = "primary";
    recommendedOptionId = primary.option_id;
    recommendedLabel = primary.short_label;
    rationale = `Primary corridor (${primary.short_label})${surgeTag} retains ${formatSignedHours(primary.thermal_margin_hours)} cold-chain thermal reserve, whereas ${resilient.short_label} breaches the ${resilient.max_thermal_budget_hours}h thermal budget (${formatSignedHours(resilient.thermal_margin_hours)}).`;
  } else if (
    resilientSafe &&
    (primary.peak_hazard_score >= 50 || primary.war_risk_surcharge_usd >= 100000) &&
    (resilient.peak_hazard_score <= primary.peak_hazard_score + 8 || primary.war_risk_surcharge_usd >= 100000)
  ) {
    recommendedKey = "resilient";
    recommendedOptionId = resilient.option_id;
    recommendedLabel = resilient.short_label;
    if (primary.war_risk_surcharge_usd >= 100000) {
      const fuelSign = deltas.fuel_cost_delta_usd >= 0 ? "+" : "-";
      const etsSign = deltas.eu_ets_delta_eur >= 0 ? "+" : "-";
      const netSign = deltas.net_cost_delta_usd >= 0 ? "+" : "-";
      const netLabel = deltas.net_cost_delta_usd >= 0 ? "Net Safety Premium" : "Net Voyage Savings";
      rationale = `Resilient reroute (${resilient.short_label})${surgeTag} avoids $${primary.war_risk_surcharge_usd.toLocaleString("en-US")} Red Sea war-risk exposure while retaining ${formatSignedHours(resilient.thermal_margin_hours)} cold-chain reserve — at a ${netLabel} of ${netSign}$${Math.abs(deltas.net_cost_delta_usd).toLocaleString("en-US")} (${fuelSign}$${Math.abs(deltas.fuel_cost_delta_usd).toLocaleString("en-US")} VLSFO at $${effectiveVlsfoPrice}/MT, ${etsSign}€${Math.abs(deltas.eu_ets_delta_eur).toLocaleString("en-US")} EU ETS, minus $${deltas.war_risk_savings_usd.toLocaleString("en-US")} war risk avoided).`;
    } else {
      const netSign = deltas.net_cost_delta_usd >= 0 ? "+" : "-";
      const netLabel = deltas.net_cost_delta_usd >= 0 ? "Net Safety Premium" : "Net Cost Savings";
      rationale = `Resilient reroute (${resilient.short_label})${surgeTag} cuts peak marine hazard from ${primary.peak_hazard_score} to ${resilient.peak_hazard_score} (avoiding ${primary.max_wave_height_m}m seas / ${primary.max_wind_speed_kt}kt winds) while retaining ${formatSignedHours(resilient.thermal_margin_hours)} cold-chain thermal reserve (${netLabel} ${netSign}$${Math.abs(deltas.net_cost_delta_usd).toLocaleString("en-US")} including VLSFO at $${effectiveVlsfoPrice}/MT).`;
    }
  } else {
    recommendedKey = "primary";
    recommendedOptionId = primary.option_id;
    recommendedLabel = primary.short_label;
    rationale = `Primary corridor (${primary.short_label})${surgeTag} stays within acceptable marine hazard (${primary.peak_hazard_score}/100) with ${formatSignedHours(primary.thermal_margin_hours)} thermal reserve and saves ${Math.abs(deltas.fuel_delta_mt)} MT fuel.`;
  }

  return {
    ok: true,
    lane_id: lane.id,
    lane_name: lane.name,
    vessel_class: lane.vesselClass,
    cargo_profile_id: cargoProfile.id,
    cargo_profile_label: cargoProfile.label,
    cargo_setpoint: cargoProfile.setpointC,
    vlsfo_price_usd_per_mt: effectiveVlsfoPrice,
    hazard_stress_mode: effectiveStressMode,
    primary,
    resilient,
    deltas,
    all_routes_unsafe: allRoutesUnsafe,
    allRoutesUnsafe,
    recommended_choice: recommendedKey,
    recommended_option_id: recommendedOptionId,
    recommendedRouteId: recommendedOptionId,
    recommended_label: recommendedLabel,
    decision_rationale: rationale,
  };
}

/**
 * Build an accurate, corridor-specific operational rationale strictly for the chosen corridor.
 * Guarantees the rationale cites the CHOSEN corridor's name, thermal reserve, and economics,
 * never opening with or describing the opposite corridor as the chosen route.
 */
export function buildCorridorRationale(comparison, corridorId) {
  if (!comparison || !comparison.primary || !comparison.resilient || !comparison.deltas) {
    return "";
  }
  const primary = comparison.primary;
  const resilient = comparison.resilient;
  const deltas = comparison.deltas;

  let chosenKey = String(corridorId || "").trim();
  if (chosenKey === primary.option_id) chosenKey = "primary";
  else if (chosenKey === resilient.option_id) chosenKey = "resilient";
  if (chosenKey !== "primary" && chosenKey !== "resilient") {
    chosenKey = comparison.recommended_choice === "primary" ? "primary" : "resilient";
  }

  if (!comparison.all_routes_unsafe && chosenKey === comparison.recommended_choice && comparison.decision_rationale) {
    return comparison.decision_rationale;
  }

  const surgeApplied = primary.simulated_surge_applied || resilient.simulated_surge_applied;
  const surgeTag = !surgeApplied
    ? ""
    : comparison.hazard_stress_mode === "north_atlantic_storm_surge"
      ? " [Simulated N. Atlantic Storm]"
      : comparison.hazard_stress_mode === "red_sea_surge_50"
        ? " [Simulated +50% Red Sea Surge]"
        : "";

  if (chosenKey === "primary") {
    if (primary.thermal_status === "EXCURSION_RISK") {
      return `Primary corridor (${primary.short_label})${surgeTag} breaches the ${primary.max_thermal_budget_hours}h cold-chain thermal budget (${formatSignedHours(primary.thermal_margin_hours)}, EXCURSION_RISK) over ${primary.total_transit_days}d transit ($${primary.total_variable_cost_usd.toLocaleString("en-US")} est. variable @ $${primary.vlsfo_price_usd_per_mt}/MT VLSFO).`;
    }
    const warNote =
      primary.war_risk_surcharge_usd > 0
        ? `, war risk $${primary.war_risk_surcharge_usd.toLocaleString("en-US")}`
        : "";
    return `Primary corridor (${primary.short_label})${surgeTag} retains ${formatSignedHours(primary.thermal_margin_hours)} cold-chain thermal reserve (${primary.total_transit_days}d transit, peak hazard ${primary.peak_hazard_score}/100, VLSFO $${primary.fuel_cost_usd.toLocaleString("en-US")} @ $${primary.vlsfo_price_usd_per_mt}/MT, EU ETS €${primary.eu_ets_cost_eur.toLocaleString("en-US")}${warNote}; saves ${Math.abs(deltas.fuel_delta_mt)} MT fuel vs ${resilient.short_label}).`;
  }

  if (resilient.thermal_status === "EXCURSION_RISK") {
    return `Resilient reroute (${resilient.short_label})${surgeTag} breaches the ${resilient.max_thermal_budget_hours}h cold-chain thermal budget (${formatSignedHours(resilient.thermal_margin_hours)}, EXCURSION_RISK) over ${resilient.total_transit_days}d transit ($${resilient.total_variable_cost_usd.toLocaleString("en-US")} est. variable @ $${resilient.vlsfo_price_usd_per_mt}/MT VLSFO).`;
  }
  const netSign = deltas.net_cost_delta_usd >= 0 ? "+" : "-";
  const netLabel = deltas.net_cost_delta_usd >= 0 ? "Net Safety Premium" : "Net Voyage Savings";
  const warAvoidNote =
    deltas.war_risk_savings_usd > 0
      ? `, avoids $${deltas.war_risk_savings_usd.toLocaleString("en-US")} war risk`
      : "";
  return `Resilient reroute (${resilient.short_label})${surgeTag} retains ${formatSignedHours(resilient.thermal_margin_hours)} cold-chain thermal reserve (${resilient.total_transit_days}d transit, peak hazard ${resilient.peak_hazard_score}/100, VLSFO $${resilient.fuel_cost_usd.toLocaleString("en-US")} @ $${resilient.vlsfo_price_usd_per_mt}/MT, EU ETS €${resilient.eu_ets_cost_eur.toLocaleString("en-US")}${warAvoidNote}; ${netLabel} ${netSign}$${Math.abs(deltas.net_cost_delta_usd).toLocaleString("en-US")}).`;
}

/**
 * Pure, read-only What-If preview helper for high-frequency slider drags (rAF).
 * Performs ZERO state mutation, ZERO state_version bumps, and ZERO network requests.
 */
export function previewCorridorWhatIf({
  laneId,
  cargoProfileId = "biologics_2c_8c",
  telemetryById = {},
  customThermalBudgetHours = null,
  vlsfoPriceUsdPerMt = VLSFO_PRICE_USD_PER_MT,
  hazardStressMode = "live",
}) {
  const result = compareCorridorOptions({
    laneId,
    cargoProfileId,
    telemetryById,
    customThermalBudgetHours,
    vlsfoPriceUsdPerMt,
    hazardStressMode,
  });
  return { ...result, is_preview: true };
}
