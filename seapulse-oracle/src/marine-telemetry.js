/**
 * SeaPulse Marine Oracle — Live Maritime Chokepoint Telemetry Engine.
 *
 * Pure ES Module compatible with both Browser and Node 22+ (zero npm dependencies).
 * Fetches live 72-hour Open-Meteo Marine and Forecast data with a 4s timeout,
 * strict null/range validation, partial-source tracking, and deterministic
 * climatological fallback when offline or unavailable.
 */

export const CHOKEPOINTS = Object.freeze({
  malacca: Object.freeze({
    id: "malacca",
    name: "Strait of Malacca",
    region: "Southeast Asia",
    lat: 1.43,
    lon: 102.89,
    tradeCorridor: "East Asia ↔ Indian Ocean / Europe",
    advisoryNote: "High-density traffic separation scheme; equatorial squalls and shallow banks.",
    climatology: Object.freeze({
      waveHeightM: 0.9,
      swellHeightM: 0.6,
      wavePeriodS: 6.2,
      windSpeedKt: 12.5,
      windGustKt: 17.0,
      windDirectionDeg: 215,
    }),
  }),
  bab_el_mandeb: Object.freeze({
    id: "bab_el_mandeb",
    name: "Bab el-Mandeb / Red Sea",
    region: "Red Sea & Gulf of Aden",
    lat: 12.58,
    lon: 43.33,
    tradeCorridor: "Asia ↔ Europe (Suez Corridor)",
    advisoryNote: "Funneled strait winds, cross-swell, and active corridor diversion advisories.",
    climatology: Object.freeze({
      waveHeightM: 2.4,
      swellHeightM: 1.8,
      wavePeriodS: 8.1,
      windSpeedKt: 23.0,
      windGustKt: 31.0,
      windDirectionDeg: 145,
    }),
  }),
  suez_north: Object.freeze({
    id: "suez_north",
    name: "Port Said / Suez Approach",
    region: "Eastern Mediterranean",
    lat: 31.26,
    lon: 32.30,
    tradeCorridor: "Suez Canal Northbound / Southbound",
    advisoryNote: "Anchorage convoy staging; Mediterranean northerly fetch during winter fronts.",
    climatology: Object.freeze({
      waveHeightM: 1.3,
      swellHeightM: 0.9,
      wavePeriodS: 6.8,
      windSpeedKt: 15.5,
      windGustKt: 21.0,
      windDirectionDeg: 325,
    }),
  }),
  cape_good_hope: Object.freeze({
    id: "cape_good_hope",
    name: "Cape of Good Hope",
    region: "South Atlantic / Indian Ocean",
    lat: -34.36,
    lon: 18.47,
    tradeCorridor: "Asia ↔ Europe (Cape Resilient Reroute)",
    advisoryNote: "Long-period Southern Ocean swell interacting with the Agulhas boundary current.",
    climatology: Object.freeze({
      waveHeightM: 3.2,
      swellHeightM: 2.7,
      wavePeriodS: 12.4,
      windSpeedKt: 22.5,
      windGustKt: 30.5,
      windDirectionDeg: 240,
    }),
  }),
  gibraltar: Object.freeze({
    id: "gibraltar",
    name: "Strait of Gibraltar",
    region: "Western Mediterranean",
    lat: 35.96,
    lon: -5.60,
    tradeCorridor: "Mediterranean ↔ North Atlantic",
    advisoryNote: "Levante and Poniente strait gap winds with strong tidal surface shear.",
    climatology: Object.freeze({
      waveHeightM: 1.7,
      swellHeightM: 1.2,
      wavePeriodS: 7.6,
      windSpeedKt: 18.5,
      windGustKt: 25.0,
      windDirectionDeg: 85,
    }),
  }),
  english_channel: Object.freeze({
    id: "english_channel",
    name: "Dover Strait / English Channel",
    region: "Northern Europe",
    lat: 51.05,
    lon: 1.45,
    tradeCorridor: "Rotterdam / North Sea ↔ Atlantic",
    advisoryNote: "Dense shipping lane crossings, tidal streams, and rapid Atlantic frontal passages.",
    climatology: Object.freeze({
      waveHeightM: 2.1,
      swellHeightM: 1.4,
      wavePeriodS: 7.0,
      windSpeedKt: 22.0,
      windGustKt: 29.5,
      windDirectionDeg: 250,
    }),
  }),
  panama_pacific: Object.freeze({
    id: "panama_pacific",
    name: "Panama Canal Pacific Approach",
    region: "Eastern Pacific",
    lat: 8.91,
    lon: -79.55,
    tradeCorridor: "Americas ↔ Asia-Pacific",
    advisoryNote: "Long-period Pacific anchorage swell and canal transit slot sensitivity.",
    climatology: Object.freeze({
      waveHeightM: 1.1,
      swellHeightM: 0.8,
      wavePeriodS: 10.5,
      windSpeedKt: 11.0,
      windGustKt: 15.5,
      windDirectionDeg: 195,
    }),
  }),
  north_atlantic_mid: Object.freeze({
    id: "north_atlantic_mid",
    name: "Mid-North Atlantic Corridor",
    region: "North Atlantic",
    lat: 45.50,
    lon: -35.00,
    tradeCorridor: "Rotterdam ↔ New York (Great Circle)",
    advisoryNote: "Primary extratropical storm track with steep head seas and gale gusts.",
    climatology: Object.freeze({
      waveHeightM: 4.6,
      swellHeightM: 3.8,
      wavePeriodS: 11.8,
      windSpeedKt: 34.0,
      windGustKt: 45.5,
      windDirectionDeg: 280,
    }),
  }),
});

export const CHOKEPOINT_IDS = Object.freeze(Object.keys(CHOKEPOINTS));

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
 * Strictly parse an observed numeric telemetry value before passing to classifiers.
 * Rejects null, undefined, empty strings, booleans, NaN/Infinity, and out-of-range values.
 */
export function parseStrictMetric(raw, min, max) {
  if (raw === null || raw === undefined || typeof raw === "boolean") return null;
  if (typeof raw === "string" && raw.trim() === "") return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

/**
 * Classify significant wave height (meters) on the WMO Douglas Sea Scale (0-9).
 */
export function classifyDouglasScale(waveHeightM) {
  if (waveHeightM === null || waveHeightM === undefined || typeof waveHeightM === "boolean") {
    throw new RangeError(`waveHeightM must be a non-negative finite number, received ${waveHeightM}`);
  }
  const hs = Number(waveHeightM);
  if (!Number.isFinite(hs) || hs < 0) {
    throw new RangeError(`waveHeightM must be a non-negative finite number, received ${waveHeightM}`);
  }
  if (hs === 0) {
    return { degree: 0, label: DOUGLAS_TABLE[0].label, waveHeightM: 0 };
  }
  for (let i = 1; i < DOUGLAS_TABLE.length; i += 1) {
    if (hs <= DOUGLAS_TABLE[i].maxMeters) {
      return {
        degree: DOUGLAS_TABLE[i].degree,
        label: DOUGLAS_TABLE[i].label,
        waveHeightM: roundTo(hs, 2),
      };
    }
  }
  return { degree: 9, label: DOUGLAS_TABLE[9].label, waveHeightM: roundTo(hs, 2) };
}

/**
 * Classify 10m sustained wind speed (knots) on the WMO Beaufort Wind Scale (0-12).
 */
export function classifyBeaufortScale(windSpeedKt) {
  if (windSpeedKt === null || windSpeedKt === undefined || typeof windSpeedKt === "boolean") {
    throw new RangeError(`windSpeedKt must be a non-negative finite number, received ${windSpeedKt}`);
  }
  const kt = Number(windSpeedKt);
  if (!Number.isFinite(kt) || kt < 0) {
    throw new RangeError(`windSpeedKt must be a non-negative finite number, received ${windSpeedKt}`);
  }
  for (const row of BEAUFORT_TABLE) {
    if (kt < row.maxKnots) {
      return {
        force: row.force,
        label: row.label,
        windSpeedKt: roundTo(kt, 1),
      };
    }
  }
  return { force: 12, label: BEAUFORT_TABLE[12].label, windSpeedKt: roundTo(kt, 1) };
}

/**
 * Compute deterministic composite transit hazard score (0-100) from marine observables.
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
 * Naval quadratic speed-retention factor (0.45-1.00) inspired by Kwon/ISO 15016 curves.
 */
export function computeSpeedPenaltyFactor({ waveHeightM, windSpeedKt }) {
  const hs = Math.max(0, Number(waveHeightM) || 0);
  const ws = Math.max(0, Number(windSpeedKt) || 0);
  const waveLoss = 0.0065 * hs * hs + 0.006 * hs;
  const effectiveWind = Math.max(0, ws - 10);
  const windLoss = 0.00008 * effectiveWind * effectiveWind;
  const factor = Math.max(0.45, Math.min(1.0, 1.0 - (waveLoss + windLoss)));
  return roundTo(factor, 4);
}

/**
 * Deterministic canonical JSON serialization with sorted keys.
 */
export function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
}

/**
 * Compute SHA-256 hex digest using standard globalThis.crypto.subtle (Browser & Node 22+).
 */
export async function sha256Hex(input) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto subtle API is unavailable in this environment.");
  }
  const text = typeof input === "string" ? input : canonicalJson(input);
  const bytes = new TextEncoder().encode(text);
  const digest = await subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Independently verify a telemetry snapshot or comparison object's SHA-256 integrity digest.
 * Note: SHA-256 provides content integrity verification (digest-verified), not asymmetric signing.
 */
export async function verifyTelemetryDigest(record) {
  if (!record || typeof record !== "object") {
    return { valid: false, expected_digest: null, computed_digest: null };
  }
  const digestKey = Object.hasOwn(record, "snapshot_digest")
    ? "snapshot_digest"
    : Object.hasOwn(record, "comparison_digest")
      ? "comparison_digest"
      : null;
  if (!digestKey || typeof record[digestKey] !== "string") {
    return { valid: false, expected_digest: null, computed_digest: null };
  }
  const copy = { ...record };
  const expected = copy[digestKey];
  delete copy[digestKey];
  delete copy.digest_verified;
  const computed = `sha256:${await sha256Hex(copy)}`;
  return {
    valid: computed === expected,
    expected_digest: expected,
    computed_digest: computed,
  };
}

/**
 * Fetch JSON with an AbortController timeout (default 4000ms).
 */
async function fetchJsonWithTimeout(url, fetchImpl, timeoutMs = 4000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} from ${new URL(url).host}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function cleanHourlySeries(arr, min, max) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const item of arr) {
    const parsed = parseStrictMetric(item, min, max);
    if (parsed !== null) out.push(parsed);
  }
  return out;
}

function summarize72hPeak(marineHourly, forecastHourly, fallback) {
  const waves = cleanHourlySeries(marineHourly?.wave_height, 0, 30);
  const winds = cleanHourlySeries(forecastHourly?.wind_speed_10m, 0, 150);
  const gusts = cleanHourlySeries(forecastHourly?.wind_gusts_10m, 0, 180);
  return {
    peakWaveHeightM: roundTo(waves.length ? Math.max(...waves) : fallback.waveHeightM * 1.18, 2),
    peakWindSpeedKt: roundTo(winds.length ? Math.max(...winds) : fallback.windSpeedKt * 1.15, 1),
    peakWindGustKt: roundTo(gusts.length ? Math.max(...gusts) : fallback.windGustKt * 1.15, 1),
    horizonHours: 72,
  };
}

/**
 * Query live marine + wind telemetry for one maritime chokepoint.
 * Strictly rejects null/undefined/NaN/out-of-range API fields and substitutes climatological
 * baseline ONLY for missing fields, transparently marking source & fallback_fields.
 */
export async function fetchChokepointTelemetry(
  chokepointId,
  { fetchImpl = globalThis.fetch, timeoutMs = 4000, forceFallback = false, nowIso = null } = {},
) {
  const station = CHOKEPOINTS[chokepointId];
  if (!station) {
    return {
      ok: false,
      field: "chokepoint_id",
      reason: `Unknown maritime chokepoint "${chokepointId}". Valid IDs: ${CHOKEPOINT_IDS.join(", ")}.`,
    };
  }

  const timestamp = nowIso || new Date().toISOString();
  const base = station.climatology;
  let source = "deterministic-fallback";
  let fallbackReason = null;
  const fallbackFields = [];

  let waveHeightM = base.waveHeightM;
  let swellHeightM = base.swellHeightM;
  let wavePeriodS = base.wavePeriodS;
  let windSpeedKt = base.windSpeedKt;
  let windGustKt = base.windGustKt;
  let windDirectionDeg = base.windDirectionDeg;
  let forecast72h = summarize72hPeak(null, null, base);

  if (!forceFallback && typeof fetchImpl === "function") {
    const marineUrl =
      `https://marine-api.open-meteo.com/v1/marine?latitude=${station.lat}&longitude=${station.lon}` +
      `&current=wave_height,wave_period,swell_wave_height&hourly=wave_height,wave_period,swell_wave_height` +
      `&forecast_days=3&timezone=UTC`;
    const forecastUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${station.lat}&longitude=${station.lon}` +
      `&current=wind_speed_10m,wind_gusts_10m,wind_direction_10m&hourly=wind_speed_10m,wind_gusts_10m` +
      `&wind_speed_unit=kn&forecast_days=3&timezone=UTC`;

    const [marineRes, windRes] = await Promise.allSettled([
      fetchJsonWithTimeout(marineUrl, fetchImpl, timeoutMs),
      fetchJsonWithTimeout(forecastUrl, fetchImpl, timeoutMs),
    ]);

    const marineCurrent = marineRes.status === "fulfilled" ? marineRes.value?.current : null;
    const windCurrent = windRes.status === "fulfilled" ? windRes.value?.current : null;

    const obsWave = marineCurrent ? parseStrictMetric(marineCurrent.wave_height, 0, 30) : null;
    const obsSwell = marineCurrent ? parseStrictMetric(marineCurrent.swell_wave_height, 0, 30) : null;
    const obsPeriod = marineCurrent ? parseStrictMetric(marineCurrent.wave_period, 0.5, 30) : null;
    const obsWind = windCurrent ? parseStrictMetric(windCurrent.wind_speed_10m, 0, 150) : null;
    const obsGust = windCurrent ? parseStrictMetric(windCurrent.wind_gusts_10m, 0, 180) : null;
    const obsDir = windCurrent ? parseStrictMetric(windCurrent.wind_direction_10m, 0, 360) : null;

    let liveValidCount = 0;

    if (obsWave !== null) {
      waveHeightM = obsWave;
      liveValidCount += 1;
    } else {
      fallbackFields.push("wave_height_m");
    }

    if (obsSwell !== null) {
      swellHeightM = obsSwell;
      liveValidCount += 1;
    } else {
      fallbackFields.push("swell_height_m");
    }

    if (obsPeriod !== null) {
      wavePeriodS = obsPeriod;
      liveValidCount += 1;
    } else {
      fallbackFields.push("wave_period_s");
    }

    if (obsWind !== null) {
      windSpeedKt = obsWind;
      liveValidCount += 1;
    } else {
      fallbackFields.push("wind_speed_kt");
    }

    if (obsGust !== null) {
      windGustKt = Math.max(windSpeedKt, obsGust);
      liveValidCount += 1;
    } else {
      windGustKt = Math.max(windSpeedKt, base.windGustKt);
      fallbackFields.push("wind_gust_kt");
    }

    if (obsDir !== null) {
      windDirectionDeg = obsDir;
      liveValidCount += 1;
    } else {
      fallbackFields.push("wind_direction_deg");
    }

    if (liveValidCount === 6) {
      source = "open_meteo_live";
      forecast72h = summarize72hPeak(marineRes.value.hourly, windRes.value.hourly, base);
    } else if (liveValidCount > 0) {
      source = "open-meteo-partial";
      fallbackReason = `Partial Open-Meteo telemetry: substituted climatological baseline for [${fallbackFields.join(", ")}].`;
      forecast72h = summarize72hPeak(
        marineRes.status === "fulfilled" ? marineRes.value?.hourly : null,
        windRes.status === "fulfilled" ? windRes.value?.hourly : null,
        base,
      );
    } else {
      source = "deterministic-fallback";
      const mErr = marineRes.status === "rejected" ? String(marineRes.reason?.message || marineRes.reason) : "null/invalid observables";
      fallbackReason = `Open-Meteo live feed unavailable or invalid (${mErr}); returned deterministic climatological baseline.`;
    }
  } else {
    fallbackFields.push(
      "wave_height_m",
      "swell_height_m",
      "wave_period_s",
      "wind_speed_kt",
      "wind_gust_kt",
      "wind_direction_deg",
    );
    fallbackReason = forceFallback
      ? "Deterministic meteorological baseline requested."
      : "No fetch implementation available; used deterministic climatological baseline.";
  }

  const douglas = classifyDouglasScale(waveHeightM);
  const beaufort = classifyBeaufortScale(windSpeedKt);
  const hazard = computeHazardScore({ waveHeightM, swellHeightM, windSpeedKt, windGustKt });
  const speedPenaltyFactor = computeSpeedPenaltyFactor({ waveHeightM, windSpeedKt });

  const payload = {
    ok: true,
    chokepoint_id: station.id,
    name: station.name,
    region: station.region,
    coordinates: { lat: station.lat, lon: station.lon },
    trade_corridor: station.tradeCorridor,
    advisory_note: station.advisoryNote,
    observed_at_utc: timestamp,
    source,
    fallback_fields: fallbackFields,
    fallback_reason: fallbackReason,
    metrics: {
      wave_height_m: roundTo(waveHeightM, 2),
      swell_height_m: roundTo(swellHeightM, 2),
      wave_period_s: roundTo(wavePeriodS, 1),
      wind_speed_kt: roundTo(windSpeedKt, 1),
      wind_gust_kt: roundTo(windGustKt, 1),
      wind_direction_deg: Math.round(windDirectionDeg),
    },
    forecast_72h: forecast72h,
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

  const digestHex = await sha256Hex(payload);
  return {
    ...payload,
    snapshot_digest: `sha256:${digestHex}`,
  };
}

/**
 * Compare multiple distinct maritime chokepoints in parallel and rank them from lowest to highest hazard.
 * Deduplicates first and strictly enforces 2 <= uniqueIds.length <= 8 (refuses duplicate-padded inputs).
 */
export async function compareChokepointsTelemetry(chokepointIds, options = {}) {
  if (!Array.isArray(chokepointIds)) {
    return {
      ok: false,
      field: "chokepoint_ids",
      reason: "chokepoint_ids must be an array of 2 to 8 distinct maritime chokepoint IDs.",
    };
  }
  const uniqueIds = [...new Set(chokepointIds)];
  if (uniqueIds.length !== chokepointIds.length) {
    return {
      ok: false,
      field: "chokepoint_ids",
      reason: "Duplicate chokepoint IDs are not allowed. Provide 2 to 8 distinct maritime chokepoint IDs.",
    };
  }
  if (uniqueIds.length < 2 || uniqueIds.length > 8) {
    return {
      ok: false,
      field: "chokepoint_ids",
      reason: `Provide between 2 and 8 distinct maritime chokepoint IDs to compare (received ${uniqueIds.length}).`,
    };
  }
  for (const id of uniqueIds) {
    if (!CHOKEPOINTS[id]) {
      return {
        ok: false,
        field: "chokepoint_ids",
        reason: `Unknown maritime chokepoint "${id}". Valid IDs: ${CHOKEPOINT_IDS.join(", ")}.`,
      };
    }
  }

  const snapshots = await Promise.all(
    uniqueIds.map((id) => fetchChokepointTelemetry(id, options)),
  );
  const ranked = [...snapshots].sort((a, b) => a.hazard_score - b.hazard_score);
  const safest = ranked[0];
  const highestRisk = ranked[ranked.length - 1];

  const comparisonPayload = {
    ok: true,
    compared_at_utc: options.nowIso || new Date().toISOString(),
    chokepoint_ids: uniqueIds,
    safest_chokepoint: safest.chokepoint_id,
    highest_risk_chokepoint: highestRisk.chokepoint_id,
    hazard_spread: highestRisk.hazard_score - safest.hazard_score,
    snapshots,
  };
  const digestHex = await sha256Hex(comparisonPayload);
  return {
    ...comparisonPayload,
    comparison_digest: `sha256:${digestHex}`,
  };
}
