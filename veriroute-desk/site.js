// VeriRoute Desk v3.1 — Live Cross-Site Agency, 4-Hop Relay & Animated Corridor Workbench
// Pure rAF What-If Slider Preview (zero stateVersion thrashing, zero SVG rebuild on drag),
// Always-Mounted Unmodified Cognizant Runtime, 0-Land-Crossing Cartography, Animated Vessel Reroute,
// Local 15s Zero-Network Walkthrough, Main-Stage 1-Byte Tamper Intercept, and Hardened Bridge.
import {
  ALLOWED_PEER_ORIGINS,
  App,
  DEFAULT_SEAPULSE_ORIGIN,
  isLoopbackHost,
  validatePeerOrigin,
  verifyTelemetryComparisonBatch,
} from "./script.js";
import {
  CARGO_PROFILES,
  TRADE_LANES,
  VLSFO_PRICE_USD_PER_MT,
  applyHazardStressOverlay,
  buildCorridorRationale,
  buildFallbackChokepointSnapshot,
  compareCorridorOptions,
  formatSignedHours,
  getStressModeForLane,
  previewCorridorWhatIf,
  roundTo,
} from "./src/route-physics.js";
import {
  COASTLINE_POLYGONS,
  REFERENCE_ISLANDS,
  buildSmoothRoutePath,
} from "./src/chart-geometry.js";
import { parseMaritimeIntent } from "./src/intent-parser.js";
import {
  generateAdvisoryKeyPair,
  sha256Hex,
  signAdvisoryReceipt,
  verifyAdvisoryReceipt,
} from "./src/crypto-receipt.js";
import {
  WALKTHROUGH_BEATS,
  buildAgentOutcomeSummary,
  checkSealAllowed,
  createOneByteTamperMutation,
  createRelayState,
  transitionRelayState,
} from "./src/agency-choreography.js";
import { sameOriginAsset } from "./runtime/action-transport.js";

export { ALLOWED_PEER_ORIGINS, buildCorridorRationale, isLoopbackHost, validatePeerOrigin };

const SVG_NS = "http://www.w3.org/2000/svg";
const MANIFEST_FETCH_TIMEOUT_MS = 8000;

function browserAllowsLoopback() {
  return typeof window !== "undefined" && isLoopbackHost(window.location?.hostname);
}

export function computeHeroDecisionKpis(comp) {
  if (!comp || !comp.primary || !comp.resilient || !comp.deltas) return null;
  const isPrimaryRec = comp.recommended_choice === "primary";
  const recOpt = isPrimaryRec ? comp.primary : comp.resilient;
  const altOpt = isPrimaryRec ? comp.resilient : comp.primary;

  let costLabel;
  let costVal;
  let costSub;
  let transitVal;
  let transitSub;

  if (isPrimaryRec) {
    const costAdvantage = comp.resilient.total_variable_cost_usd - comp.primary.total_variable_cost_usd;
    costLabel = costAdvantage >= 0 ? "Primary Cost Savings" : "Primary Cost Premium";
    costVal = formatUsdSigned(costAdvantage);
    costSub = `VLSFO $${recOpt.vlsfo_price_usd_per_mt}/MT · EU ETS €${recOpt.eu_ets_cost_eur.toLocaleString("en-US")}`;

    const transitDeltaVsAlt = roundTo(comp.primary.total_transit_days - comp.resilient.total_transit_days, 2);
    transitVal = `${transitDeltaVsAlt >= 0 ? "+" : ""}${transitDeltaVsAlt} days`;
    transitSub = `${comp.primary.total_transit_days}d vs ${comp.resilient.total_transit_days}d`;
  } else {
    const net = comp.deltas.net_cost_delta_usd;
    const warK = Math.round(comp.deltas.war_risk_savings_usd / 1000);
    costLabel = net >= 0 ? "Net Safety Premium" : "Net Cost Savings";
    costVal = formatUsdSigned(net);
    costSub =
      warK > 0
        ? `VLSFO $${recOpt.vlsfo_price_usd_per_mt}/MT · -$${warK}k war risk`
        : `VLSFO $${recOpt.vlsfo_price_usd_per_mt}/MT · EU ETS €${recOpt.eu_ets_cost_eur.toLocaleString("en-US")}`;

    const td = comp.deltas.transit_delta_days;
    transitVal = `${td >= 0 ? "+" : ""}${td} days`;
    transitSub = `${comp.resilient.total_transit_days}d vs ${comp.primary.total_transit_days}d`;
  }

  return {
    costLabel,
    costVal,
    costSub,
    transitLabel: "Transit Delta",
    transitVal,
    transitSub,
    hazardLabel: "Peak Hazard",
    hazardVal: `${recOpt.peak_hazard_score}/100`,
    hazardSub: `${Number(recOpt.max_wave_height_m).toFixed(1)}m wave · ${Math.round(recOpt.max_wind_speed_kt)}kt (vs ${altOpt.peak_hazard_score}/100)`,
  };
}

export function formatDraftStatusLine({
  state,
  isTamperedHere = false,
  isCurrentSealed = false,
  activeAdvSummary = null,
  auditedNow = false,
  inlineErrorMessage = "",
} = {}) {
  if (inlineErrorMessage) return inlineErrorMessage;
  if (isTamperedHere) {
    return `State v${state.state_version} · TAMPER BLOCKED — restore verified envelope before sealing.`;
  }
  if (state.current_comparison?.all_routes_unsafe) {
    return `State v${state.state_version} · NO SAFE ROUTE — both corridors breach ${state.current_comparison.primary.max_thermal_budget_hours}h cap (routine seal blocked).`;
  }
  if (isCurrentSealed && activeAdvSummary) {
    return `Sealed ${activeAdvSummary.advisory_id} · ECDSA P-256 Verified (bound v${activeAdvSummary.bound_state_version})`;
  }
  if (state.staged_draft) {
    return `Draft ${state.staged_draft.draft_id} staged (${state.staged_draft.selected_label}, v${state.staged_draft.state_version}).`;
  }
  if (!auditedNow) {
    return `State v${state.state_version} · Scheduled voyage unaudited — run cross-site agent or 15s local walkthrough.`;
  }
  return `State v${state.state_version} · ${state.active_shipment_id} verified and ready to seal.`;
}

export function formatPhysicsBreakdownSummary(laneId) {
  return laneId === "rotterdam_new_york"
    ? "Full Cost & Physics Breakdown (Direct vs Azores / Thermal Bars & CO₂)"
    : "Full Cost & Physics Breakdown (Suez vs Cape / Thermal Bars & CO₂)";
}

export function getLaneStressUiConfig(laneId) {
  if (laneId === "rotterdam_new_york") {
    return {
      stressMode: "north_atlantic_storm_surge",
      buttonLabel: "Sim N. Atlantic Storm",
      badgeText: "SIM N. ATLANTIC STORM",
      datumTag: "SIM N. ATLANTIC STORM",
      dialogBasis: "Simulated N. Atlantic Storm (What-If)",
      queryTag: " · Sim N. Atlantic Storm",
    };
  }
  return {
    stressMode: "red_sea_surge_50",
    buttonLabel: "Sim +50% Red Sea Surge",
    badgeText: "SIM +50% RED SEA",
    datumTag: "SIM +50% RED SEA SURGE",
    dialogBasis: "Simulated +50% Red Sea Surge (What-If)",
    queryTag: " · +50% Red Sea Surge",
  };
}

/**
 * Construct a structured peer-audit intent strictly from the active workbench parameters
 * (NEVER reparses hardcoded cargo keywords or overwrites Cryo mRNA / Perishables / What-If settings).
 */
export function buildActiveLanePeerAuditIntent(page = App.page) {
  const shipmentId = page.activeShipmentId;
  const laneId = page.activeLaneId;
  const cargoProfile = page.activeCargoProfile;
  const thermalBudget = page.customThermalBudgetHours;
  const vlsfoPrice = page.vlsfoPriceUsdPerMt;
  const stressMode = page.hazardStressMode;
  const lane = TRADE_LANES[laneId] || TRADE_LANES.shanghai_rotterdam;
  const cargo = CARGO_PROFILES[cargoProfile] || CARGO_PROFILES.biologics_2c_8c;
  const chokepoints = [...new Set([...lane.primary.chokepointIds, ...lane.resilient.chokepointIds])];
  const scenario = laneId === "rotterdam_new_york" ? "atlantic_storm" : "suez_cape";
  const label =
    laneId === "rotterdam_new_york"
      ? `North Atlantic Live Audit (${cargo.label})`
      : `Shanghai → Rotterdam Live Audit (${cargo.label})`;
  const stressCfg = getLaneStressUiConfig(laneId);
  const surgeTag = stressMode === stressCfg.stressMode ? stressCfg.queryTag : "";
  const query = `Audit ${lane.name} · ${cargo.label} (${thermalBudget}h cap · $${vlsfoPrice}/MT${surgeTag})`;

  return {
    kind: "peer_audit",
    preserve_active_state: true,
    scenario,
    label,
    query,
    shipment_id: shipmentId,
    lane_id: laneId,
    cargo_profile: cargoProfile,
    custom_thermal_budget_hours: thermalBudget,
    vlsfo_price_usd_per_mt: vlsfoPrice,
    hazard_stress_mode: stressMode,
    chokepoints,
    open_seal_after: false,
  };
}

/**
 * Honest telemetry sync status formatter — NEVER prints "Live" when liveCount === 0,
 * and explicitly reports mixed batches as `${liveCount}/${total} Live · ${fallbackCount}/${total} WMO Fallback`.
 */
export function formatTelemetrySyncLabel({
  verified = 0,
  total = 0,
  liveCount = 0,
  fallbackCount = null,
  isLocalReplay = false,
} = {}) {
  const fb = fallbackCount !== null && fallbackCount !== undefined
    ? Math.max(0, Number(fallbackCount))
    : Math.max(0, verified - liveCount);
  if (isLocalReplay && verified > 0) {
    return `${verified}/${total} Local Replay SHA-256`;
  }
  if (total > 0 && verified === total) {
    if (liveCount > 0 && fb > 0) {
      return `${liveCount}/${total} Live · ${fb}/${total} WMO Fallback`;
    }
    return liveCount > 0
      ? `${liveCount}/${total} SHA-256 Live`
      : `${verified}/${total} WMO Fallback SHA-256`;
  }
  if (verified > 0) {
    return `Partial ${verified}/${total} · Audit Needed`;
  }
  return "SeaPulse Idle · 0 calls";
}

export function resolvePeerBridgeUrl(originUrl, bridgeRel = "./bridge/action-bridge.html") {
  return sameOriginAsset(originUrl, bridgeRel || "./bridge/action-bridge.html");
}

export function formatManifestFingerprint(sha) {
  if (!sha || typeof sha !== "string") return "pending consent (0 peer requests sent)";
  const hex = sha.replace(/^sha256:/i, "");
  if (hex.length < 24) return sha;
  return `sha256:${hex.slice(0, 16)}…${hex.slice(-8)}`;
}

const LANE_VIEWPORTS = {
  shanghai_rotterdam: {
    lonMin: -28,
    lonMax: 136,
    latMax: 60,
    latMin: -44,
    majorLons: [-20, 0, 20, 40, 60, 80, 100, 120],
    majorLats: [45, 30, 15, 0, -15, -30],
    minorStep: 10,
    basins: [
      { label: "SOUTH ATLANTIC", lat: -19, lon: -10 },
      { label: "ARABIAN SEA", lat: 16.5, lon: 64.0 },
      { label: "INDIAN OCEAN", lat: -23.5, lon: 78 },
    ],
    datumText: "WGS-84 EQUIRECTANGULAR · EURASIA–AFRICA CORRIDOR",
  },
  rotterdam_new_york: {
    lonMin: -84,
    lonMax: 16,
    latMax: 60,
    latMin: 24,
    majorLons: [-80, -60, -40, -20, 0],
    majorLats: [55, 45, 35, 25],
    minorStep: 5,
    basins: [
      { label: "NORTH ATLANTIC OCEAN", lat: 53.6, lon: -36 },
      { label: "AZORES BASIN", lat: 30.8, lon: -31 },
      { label: "SARGASSO SEA", lat: 28.8, lon: -63 },
    ],
    datumText: "WGS-84 EQUIRECTANGULAR · NORTH ATLANTIC CORRIDOR",
  },
};

const PORT_LOCODES = {
  Shanghai: "CNSHA",
  Rotterdam: "NLRTM",
  "New York": "USNYC",
};

const PORT_LABEL_OFFSETS = {
  shanghai_rotterdam: {
    Shanghai: { dx: -26, dy: -22, anchor: "end" },
    Rotterdam: { dx: 44, dy: -11, anchor: "start" },
  },
  rotterdam_new_york: {
    Rotterdam: { dx: -22, dy: -15, anchor: "end" },
    "New York": { dx: 24, dy: -24, anchor: "start" },
  },
};

const CHOKEPOINT_COORDS = {
  malacca: { name: "Malacca", lat: 2.80, lon: 100.80 },
  bab_el_mandeb: { name: "Bab el-Mandeb", lat: 12.58, lon: 43.33 },
  suez_north: { name: "Suez North", lat: 31.40, lon: 32.30 },
  cape_good_hope: { name: "Cape of Good Hope", lat: -34.60, lon: 18.00 },
  gibraltar: { name: "Gibraltar", lat: 35.96, lon: -5.60 },
  english_channel: { name: "Dover Strait", lat: 51.05, lon: 1.45 },
  north_atlantic_mid: { name: "Mid-N. Atlantic", lat: 45.50, lon: -35.00 },
  panama_pacific: { name: "Panama", lat: 8.91, lon: -79.55 },
};

const CHOKE_LABEL_OFFSETS = {
  shanghai_rotterdam: {
    english_channel: { dx: -16, dy: 14, anchor: "end" },
    gibraltar: { dx: -20, dy: 26, anchor: "end" },
    suez_north: { dx: 22, dy: -22, anchor: "start" },
    bab_el_mandeb: { dx: 20, dy: 26, anchor: "start" },
    cape_good_hope: { dx: 26, dy: 18, anchor: "start" },
    malacca: { dx: 20, dy: 30, anchor: "start" },
  },
  rotterdam_new_york: {
    english_channel: { dx: 22, dy: 22, anchor: "start" },
    north_atlantic_mid: { dx: 0, dy: -30, anchor: "middle" },
    gibraltar: { dx: -22, dy: 26, anchor: "end" },
  },
};

function makeProjector(laneId) {
  const vp = LANE_VIEWPORTS[laneId] || LANE_VIEWPORTS.shanghai_rotterdam;
  const padX = 12;
  const padY = 10;
  const innerW = 960 - padX * 2;
  const innerH = 400 - padY * 2;
  return {
    vp,
    project(lat, lon) {
      const x = padX + ((lon - vp.lonMin) / (vp.lonMax - vp.lonMin)) * innerW;
      const y = padY + ((vp.latMax - lat) / (vp.latMax - vp.latMin)) * innerH;
      return [Number(x.toFixed(1)), Number(y.toFixed(1))];
    },
  };
}

export class AssistantMount {
  static GREETING =
    "I can compare Shanghai–Rotterdam and Rotterdam–New York cold-chain corridors, sync SHA-256 verified SeaPulse sea-state telemetry into the route physics engine (with your consent), stage reroute drafts, and hand over to our Risk Auditor to seal an ECDSA P-256 advisory receipt.";

  static alwaysAllowedOrigins = new Set();
  static onRuntimeStateChange = null;

  static DIALOGS = {
    issue_reroute_advisory: {
      title: "Seal and issue this maritime reroute advisory?",
      sentence:
        "This irreversible action binds the verified route metrics and state version into an ECDSA P-256 cryptographic advisory receipt.",
      confirm: "Seal ECDSA P-256 Advisory",
      decline: "Keep as draft",
    },
  };

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;
      const syncStatus = () => {
        const needsKey = AssistantMount.needsKey(booted.engine);
        if (status) {
          status.textContent = needsKey
            ? "Cognizant official runtime connected (5 site actions + SeaPulse peer) — add a key in ⚙ BYOK Settings or use the Instant Interactive Agent above."
            : "Live BYOK LLM active — agents share live App.page state, consent gates, and P-256 receipts.";
        }
        AssistantMount.onRuntimeStateChange?.(!needsKey);
      };
      syncStatus();
      if (!AssistantMount.needsKey(booted.engine)) {
        AssistantMount.greet();
      }
      const appRoot = document.querySelector("#agent-app");
      if (appRoot && typeof MutationObserver !== "undefined") {
        const mo = new MutationObserver(() => syncStatus());
        mo.observe(appRoot, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "open"] });
      }
      return booted.engine;
    } catch (error) {
      if (status) {
        status.textContent = "The BYOK assistant could not load. Use the Instant Interactive Agent and workbench above.";
      }
      console.error("VeriRoute assistant startup failed:", error?.message || String(error));
      return null;
    }
  }

  static needsKey(engine) {
    return !engine.mockLLM
      && !engine.publisherFundedLLM
      && (!engine.byokKey || engine.byokKey === "demo");
  }

  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) first.textContent = AssistantMount.GREETING;
  }

  static async review(items) {
    let confirmed = false;
    const pageOrigin = new URL(document.URL).origin;
    if (items.length > 1) {
      for (const item of items) {
        if (item.origin === pageOrigin && Object.hasOwn(AssistantMount.DIALOGS, item.action)) {
          throw new Error(
            `Nothing ran. "${AssistantMount.DIALOGS[item.action].confirm}" needs its own confirmation, so ask the assistant to do that on its own.`,
          );
        }
      }
    }
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) throw new Error(content.refusal);
      confirmed = await new Promise(AssistantMount.openDialog.bind(null, content));
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  static async consent(info) {
    const answer = AssistantMount.defaultConsent(info);
    AssistantMount.focusConsentCard();
    const decision = await answer;
    if (decision === "always" && info?.origin) {
      AssistantMount.alwaysAllowedOrigins.add(String(info.origin).replace(/\/$/, ""));
    }
    AssistantMount.keepFocusInChat();
    return decision;
  }

  static focusConsentCard() {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const card = cards[cards.length - 1];
    const title = card ? card.querySelector(".ns-consent-title") : null;
    if (!title) return;
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#agent-app")) return;
    title.tabIndex = -1;
    title.focus();
  }

  static dialogContent(item) {
    let details = {};
    try {
      details = AssistantMount.reviewDetails(item.action, item.arguments) || {};
    } catch (error) {
      console.error("Could not add details to confirmation dialog:", error?.message || String(error));
    }
    return {
      ...AssistantMount.DIALOGS[item.action],
      details,
      refusal: details.refusal,
      exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
    };
  }

  static reviewDetails(action, args) {
    if (action === "issue_reroute_advisory") {
      const check = App.page.precheckAdvisory(args);
      if (!check.ok) return { refusal: check.reason };
      const opt = check.chosen_option;
      const lane = TRADE_LANES[check.normalized.lane_id];
      const laneIds = lane
        ? [...new Set([...lane.primary.chokepointIds, ...lane.resilient.chokepointIds])]
        : [];
      const verifiedCount = laneIds.filter((id) => App.page.telemetryById[id]?.digest_verified).length;
      const liveCount = laneIds.filter((id) => App.page.telemetryById[id]?.source === "open_meteo_live").length;
      const fallbackCount = Math.max(0, verifiedCount - liveCount);
      const stressCfg = getLaneStressUiConfig(check.normalized.lane_id);
      let stressNote;
      if (check.comparison.hazard_stress_mode === stressCfg.stressMode) {
        stressNote = stressCfg.dialogBasis;
      } else if (liveCount > 0 && fallbackCount > 0) {
        stressNote = `${liveCount}/${laneIds.length} Live Open-Meteo · ${fallbackCount}/${laneIds.length} WMO Fallback`;
      } else if (liveCount > 0 && verifiedCount === laneIds.length) {
        stressNote = `Live Open-Meteo (${liveCount}/${laneIds.length} SHA-256 Verified)`;
      } else if (verifiedCount > 0 && liveCount === 0) {
        stressNote = "Deterministic WMO Fallback Baseline (Offline)";
      } else {
        stressNote = "Deterministic WMO Fallback Baseline (Offline)";
      }
      return {
        Shipment: `${check.normalized.shipment_id} (${check.normalized.vessel_name})`,
        Corridor: `${opt.short_label} (${opt.distance_nm.toLocaleString("en-US")} nm)`,
        "Transit & Thermal Reserve": `${opt.total_transit_days} days (${opt.total_transit_hours}h) · ${formatSignedHours(opt.thermal_margin_hours)} left (${opt.thermal_status})`,
        "VLSFO & EU ETS": `${opt.fuel_mt.toLocaleString("en-US")} MT ($${opt.fuel_cost_usd.toLocaleString("en-US")} @ $${opt.vlsfo_price_usd_per_mt}/MT) · EU ETS €${opt.eu_ets_cost_eur.toLocaleString("en-US")}`,
        "Hazard Basis": stressNote,
        "State Version": `v${check.normalized.expected_version} (verified current)`,
        Dispatcher: check.normalized.dispatcher_name,
        "Privacy Policy": "0 confidential sly_data fields embedded in signed receipt",
      };
    }
    return {};
  }

  static openDialog(content, resolve) {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    dialog.setAttribute("aria-labelledby", "assistant-review-title");
    const heading = document.createElement("h2");
    heading.id = "assistant-review-title";
    heading.textContent = content.title;
    heading.tabIndex = -1;
    heading.autofocus = true;
    const sentence = document.createElement("p");
    sentence.textContent = content.sentence;
    dialog.append(heading, sentence);

    const exact = document.createElement("details");
    const exactLabel = document.createElement("summary");
    exactLabel.textContent = "Technical details";
    const exactText = document.createElement("pre");
    exactText.textContent = content.exact;
    exact.append(exactLabel, exactText);

    const entries = Object.entries(content.details).filter(([k]) => k !== "refusal");
    if (entries.length) {
      const list = document.createElement("dl");
      for (const [label, value] of entries) {
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = String(value);
        list.append(term, description);
      }
      dialog.append(list);
    } else {
      exact.open = true;
    }

    const confirmButton = document.createElement("button");
    confirmButton.textContent = content.confirm;
    confirmButton.addEventListener("click", dialog.close.bind(dialog, "confirm"));
    const declineButton = document.createElement("button");
    declineButton.className = "assistant-decline";
    declineButton.textContent = content.decline;
    declineButton.addEventListener("click", dialog.close.bind(dialog, "decline"));

    dialog.addEventListener("close", AssistantMount.finishDialog.bind(null, dialog, resolve));
    dialog.append(exact, confirmButton, declineButton);
    document.body.append(dialog);
    dialog.showModal();
  }

  static finishDialog(dialog, resolve) {
    dialog.remove();
    resolve(dialog.returnValue === "confirm");
  }

  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }
}

function detectDefaultPeerOrigin() {
  const { hostname, port, protocol } = window.location;
  const allowLoopback = isLoopbackHost(hostname);
  const params = new URLSearchParams(window.location.search);
  const queryPeer = params.get("peer");
  if (queryPeer) {
    const check = validatePeerOrigin(queryPeer, { allowedPeers: ALLOWED_PEER_ORIGINS, allowLoopback });
    if (check.ok) return check.origin;
  }
  if (allowLoopback && port === "8101") return `${protocol}//${hostname}:8102`;
  return DEFAULT_SEAPULSE_ORIGIN;
}

function hazardColor(score) {
  if (score >= 75) return "#9c1b2e";
  if (score >= 50) return "#c9462d";
  if (score >= 25) return "#c58214";
  return "#19825c";
}

function hazardDotClass(band) {
  const b = String(band || "Low").toLowerCase();
  if (b === "severe") return "dot-severe";
  if (b === "high") return "dot-high";
  if (b === "moderate") return "dot-moderate";
  return "dot-low";
}

function formatUsdSigned(val) {
  const abs = Math.abs(Math.round(val)).toLocaleString("en-US");
  return val >= 0 ? `+$${abs}` : `-$${abs}`;
}

function getEffectiveChokepointDisplay(id, rawSnap, stressMode) {
  if (!rawSnap) return null;
  const overlaid = applyHazardStressOverlay(id, rawSnap, stressMode);
  return { ...overlaid, surged: Boolean(overlaid?.simulated_surge) };
}

/**
 * Live v3.2 visual choreography state (strictly UI-local; NEVER pollutes App.page.telemetryById).
 */
const agencyVisual = {
  relay: createRelayState(),
  lastRelayLaneId: null,
  lastRelayRouteLabel: null,
  lastRelaySealed: false,
  lastRelayLiveCount: -1,
  lastRelayFallbackCount: -1,
  sweepInProgress: false,
  revealedChokepoints: new Set(),
  replayLaneId: null,
  replayTelemetryById: {},
  replayComparison: null,
  activeVesselTrack: "primary", // "primary" | "resilient"
  vesselProgress: 0.28,
  vesselTransfer: null, // { fromX, fromY, startMs, durMs }
  resilientDrawAnim: null, // { startMs, durMs }
  tamper: {
    active: false,
    shipmentId: null,
    diffSummary: "",
    cleanReceipt: null,
    tamperedReceipt: null,
    trustedJwk: null,
    isEphemeralProbe: false,
  },
  ephemeralKeyBundlePromise: null,
  walkthroughRunId: 0,
  walkthroughRunning: false,
  walkthroughCompleted: false,
  vesselRafStarted: false,
  lastVesselTickMs: 0,
};

function getPrimaryRiskChokepoint(laneId) {
  return laneId === "rotterdam_new_york" ? "north_atlantic_mid" : "bab_el_mandeb";
}

export function getEffectiveTelemetryMap(laneId, page = App.page, visualState = agencyVisual) {
  const lane = TRADE_LANES[laneId];
  const ids = lane ? [...new Set([...lane.primary.chokepointIds, ...lane.resilient.chokepointIds])] : [];
  if (
    visualState.walkthroughRunning &&
    visualState.replayLaneId === laneId &&
    Object.keys(visualState.replayTelemetryById).length > 0
  ) {
    return { map: visualState.replayTelemetryById, isLocalReplay: true };
  }
  const hasFullLiveVerified = ids.length > 0 && ids.every((id) => page.telemetryById[id]?.digest_verified);
  if (hasFullLiveVerified) {
    return { map: page.telemetryById, isLocalReplay: false };
  }
  if (visualState.replayLaneId === laneId && Object.keys(visualState.replayTelemetryById).length > 0) {
    return { map: visualState.replayTelemetryById, isLocalReplay: true };
  }
  return { map: page.telemetryById, isLocalReplay: false };
}

export function isLaneAudited(state, { page = App.page, visualState = agencyVisual } = {}) {
  const lane = TRADE_LANES[state.active_lane_id];
  if (!lane) return false;
  const ids = [...new Set([...lane.primary.chokepointIds, ...lane.resilient.chokepointIds])];
  const { map: teleMap, isLocalReplay } = getEffectiveTelemetryMap(state.active_lane_id, page, visualState);
  if (!isLocalReplay) {
    const hasFullVerified = ids.length > 0 && ids.every((id) => teleMap[id]?.digest_verified);
    if (hasFullVerified && visualState.relay.auditMode !== "syncing") return true;
    return false;
  }
  if (
    visualState.replayLaneId === state.active_lane_id &&
    ids.length > 0 &&
    ids.every((id) => teleMap[id]?.digest_verified) &&
    (visualState.relay.auditMode === "audited_local_replay" || visualState.relay.auditMode === "tampered")
  ) {
    return true;
  }
  return false;
}

function getEffectiveComparison(state, page = App.page, visualState = agencyVisual) {
  const { map: teleMap, isLocalReplay } = getEffectiveTelemetryMap(state.active_lane_id, page, visualState);
  if (isLocalReplay) {
    return compareCorridorOptions({
      laneId: state.active_lane_id,
      cargoProfileId: state.active_cargo_profile,
      telemetryById: teleMap,
      customThermalBudgetHours: state.custom_thermal_budget_hours,
      vlsfoPriceUsdPerMt: state.vlsfo_price_usd_per_mt,
      hazardStressMode: state.hazard_stress_mode,
    });
  }
  return state.current_comparison;
}

/**
 * Single source of truth synchronizing the 4-Hop Agent Relay Strip with the active lane's
 * verified live telemetry vs local replay vs standby state. Eliminates any possibility of
 * "SIMULATED LOCAL REPLAY" coexisting with live SHA-256 telemetry after lane/mode switches.
 */
export function syncRelayStateForLane(state, { page = App.page, visualState = agencyVisual } = {}) {
  const laneId = state?.active_lane_id;
  const lane = TRADE_LANES[laneId];
  if (!lane) return { laneChanged: false, relay: visualState.relay };

  const laneChanged = visualState.lastRelayLaneId !== null && visualState.lastRelayLaneId !== laneId;
  visualState.lastRelayLaneId = laneId;

  if (laneChanged) {
    visualState.revealedChokepoints = new Set();
    visualState.vesselTransfer = null;
  }

  if (visualState.sweepInProgress || visualState.walkthroughRunning) {
    return { laneChanged, relay: visualState.relay };
  }

  const ids = [...new Set([...lane.primary.chokepointIds, ...lane.resilient.chokepointIds])];
  const { isLocalReplay: effectiveReplay } = getEffectiveTelemetryMap(laneId, page, visualState);
  const verified = ids.filter((id) => page.telemetryById[id]?.digest_verified).length;
  const liveCount = ids.filter((id) => page.telemetryById[id]?.source === "open_meteo_live").length;
  const fallbackCount = Math.max(0, verified - liveCount);
  const laneFullyVerified = ids.length > 0 && verified === ids.length;
  const effComp = getEffectiveComparison(state, page, visualState);
  const activeAdv = state.latest_advisory;
  const isCurrentSealed = Boolean(
    activeAdv && activeAdv.shipment_id === state.active_shipment_id && activeAdv.is_current,
  );
  const isTampered = page.isTamperedEnvelopeActive();

  if (isTampered) {
    visualState.relay.isLocalReplay = effectiveReplay;
    return { laneChanged, relay: visualState.relay };
  }

  if (!laneChanged && visualState.relay.auditMode === "syncing") {
    return { laneChanged, relay: visualState.relay };
  }

  if (!laneChanged && visualState.relay.nodes?.concierge?.status === "blocked" && !visualState.relay.isLocalReplay) {
    return { laneChanged, relay: visualState.relay };
  }

  if (laneFullyVerified) {
    const routeLabel = effComp?.recommended_label || lane.resilient.shortLabel;
    const alreadySynced =
      !laneChanged &&
      visualState.relay.auditMode === "audited_live" &&
      visualState.relay.isLocalReplay === false &&
      visualState.lastRelayRouteLabel === routeLabel &&
      visualState.lastRelaySealed === isCurrentSealed &&
      visualState.lastRelayLiveCount === liveCount &&
      visualState.lastRelayFallbackCount === fallbackCount;

    if (!alreadySynced) {
      let nextRelay = transitionRelayState(createRelayState(), {
        type: "RELAY_REROUTE_VERIFIED",
        localReplay: false,
        total: ids.length,
        liveCount,
        fallbackCount,
        routeLabel,
        sealed: isCurrentSealed,
        allRoutesUnsafe: Boolean(effComp?.all_routes_unsafe),
        primaryRetained: effComp?.recommended_choice === "primary",
      });
      if (isCurrentSealed && activeAdv?.advisory_id) {
        nextRelay = transitionRelayState(nextRelay, {
          type: "RELAY_SEALED",
          localReplay: false,
          advisoryId: activeAdv.advisory_id,
        });
      }
      visualState.relay = nextRelay;
      visualState.lastRelayRouteLabel = routeLabel;
      visualState.lastRelaySealed = isCurrentSealed;
      visualState.lastRelayLiveCount = liveCount;
      visualState.lastRelayFallbackCount = fallbackCount;
    }
    return { laneChanged, relay: visualState.relay };
  }

  if (effectiveReplay) {
    const routeLabel = effComp?.recommended_label || lane.resilient.shortLabel;
    const alreadyReplay =
      !laneChanged &&
      visualState.relay.auditMode === "audited_local_replay" &&
      visualState.relay.isLocalReplay === true &&
      visualState.lastRelayRouteLabel === routeLabel;
    if (!alreadyReplay) {
      visualState.relay = transitionRelayState(createRelayState(), {
        type: "RELAY_REROUTE_VERIFIED",
        localReplay: true,
        total: ids.length,
        liveCount: 0,
        fallbackCount: ids.length,
        routeLabel,
        sealed: false,
        allRoutesUnsafe: Boolean(effComp?.all_routes_unsafe),
        primaryRetained: effComp?.recommended_choice === "primary",
        caption: visualState.walkthroughCompleted
          ? "15s local walkthrough complete (0 external calls). Click Go Live → to execute the live cross-origin protocol!"
          : `Local replay verified: ${routeLabel} (0 external calls).`,
      });
      visualState.lastRelayRouteLabel = routeLabel;
      visualState.lastRelaySealed = false;
      visualState.lastRelayLiveCount = 0;
      visualState.lastRelayFallbackCount = ids.length;
    }
    return { laneChanged, relay: visualState.relay };
  }

  if (
    laneChanged ||
    visualState.relay.isLocalReplay ||
    visualState.relay.auditMode === "audited_local_replay" ||
    visualState.relay.auditMode === "audited_live"
  ) {
    visualState.relay = createRelayState();
    visualState.lastRelayRouteLabel = null;
    visualState.lastRelaySealed = false;
    visualState.lastRelayLiveCount = -1;
    visualState.lastRelayFallbackCount = -1;
  }
  return { laneChanged, relay: visualState.relay };
}

function isChokepointRevealed(id, teleMap) {
  if (agencyVisual.sweepInProgress) {
    return agencyVisual.revealedChokepoints.has(id);
  }
  if (agencyVisual.revealedChokepoints.size > 0) {
    return agencyVisual.revealedChokepoints.has(id);
  }
  return Boolean(teleMap[id]?.digest_verified);
}

/**
 * Lightweight SVG corridor emphasis update used during rAF slider previews
 * (updates ONLY stroke width/dasharray/opacity — ZERO DOM wipe or coastline rebuild!).
 */
function updateMapCorridorEmphasis(recommendedChoice) {
  const pLine = document.querySelector('#corridor-map-svg path[data-corridor-line="primary"]');
  const rLine = document.querySelector('#corridor-map-svg path[data-corridor-line="resilient"]');
  const rGlow = document.querySelector('#corridor-map-svg path[data-corridor-glow="resilient"]');
  if (!pLine || !rLine) return;
  const pRec = recommendedChoice === "primary";
  const rRec = recommendedChoice === "resilient";
  const isNoSafe = recommendedChoice === "NO_SAFE_ROUTE";
  pLine.setAttribute("stroke", isNoSafe ? "#b51f31" : "#c45a2d");
  pLine.setAttribute("stroke-width", pRec ? "3.6" : "2.2");
  pLine.setAttribute("stroke-opacity", pRec ? "1" : isNoSafe ? "0.78" : "0.48");
  if (pRec) pLine.removeAttribute("stroke-dasharray");
  else pLine.setAttribute("stroke-dasharray", "7 5");

  rLine.setAttribute("stroke", isNoSafe ? "#b51f31" : "#0f6b6b");
  rLine.setAttribute("stroke-width", rRec ? "3.8" : "2.1");
  rLine.setAttribute("stroke-opacity", rRec ? "1" : isNoSafe ? "0.78" : "0.45");
  if (rRec) rLine.removeAttribute("stroke-dasharray");
  else rLine.setAttribute("stroke-dasharray", "7 5");
  if (rGlow) rGlow.setAttribute("stroke-opacity", rRec ? "0.28" : "0");

  if (recommendedChoice === "primary" || recommendedChoice === "resilient") {
    agencyVisual.activeVesselTrack = recommendedChoice;
    const vg = document.querySelector("#map-vessel-group");
    if (vg) vg.setAttribute("data-vessel-corridor", recommendedChoice);
  }
}

function positionVesselOnSvg() {
  const svg = document.querySelector("#corridor-map-svg");
  const vesselG = svg?.querySelector("#map-vessel-group");
  if (!svg || !vesselG) return;
  const track = agencyVisual.activeVesselTrack === "resilient" ? "resilient" : "primary";
  const path = svg.querySelector(`path[data-corridor-line="${track}"]`);
  if (!path || typeof path.getTotalLength !== "function") return;
  const totalLen = path.getTotalLength();
  if (!Number.isFinite(totalLen) || totalLen < 10) return;

  const dist = Math.max(0.06, Math.min(0.94, agencyVisual.vesselProgress)) * totalLen;
  const pt = path.getPointAtLength(dist);
  const ptAhead = path.getPointAtLength(Math.min(totalLen, dist + 6));
  let vx = pt.x;
  let vy = pt.y;
  let angleDeg = (Math.atan2(ptAhead.y - pt.y, ptAhead.x - pt.x) * 180) / Math.PI;

  if (agencyVisual.vesselTransfer) {
    const tr = agencyVisual.vesselTransfer;
    const rawT = Math.min(1, (performance.now() - tr.startMs) / Math.max(1, tr.durMs));
    const ease = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - ((-2 * rawT + 2) ** 3) / 2;
    const curX = tr.fromX + (pt.x - tr.fromX) * ease;
    const curY = tr.fromY + (pt.y - tr.fromY) * ease;
    if (rawT < 0.92) {
      angleDeg = (Math.atan2(pt.y - tr.fromY, pt.x - tr.fromX) * 180) / Math.PI;
    }
    vx = curX;
    vy = curY;
    if (rawT >= 1) agencyVisual.vesselTransfer = null;
  }

  vesselG.setAttribute("transform", `translate(${vx.toFixed(1)}, ${vy.toFixed(1)}) rotate(${angleDeg.toFixed(1)})`);
  vesselG.setAttribute("data-vessel-corridor", track);
}

function startVesselAnimationLoop() {
  if (agencyVisual.vesselRafStarted || typeof window === "undefined") return;
  agencyVisual.vesselRafStarted = true;
  const reduceMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function step(now) {
    const dt = agencyVisual.lastVesselTickMs ? Math.min(0.08, (now - agencyVisual.lastVesselTickMs) / 1000) : 0.016;
    agencyVisual.lastVesselTickMs = now;

    if (!reduceMotion && !App.page.isTamperedEnvelopeActive()) {
      // Smooth steady maritime cruise along active track (~14s per full voyage pass)
      agencyVisual.vesselProgress += dt * 0.068;
      if (agencyVisual.vesselProgress > 0.91) agencyVisual.vesselProgress = 0.09;
    }

    // Animate resilient route stroke-dashoffset draw-in when triggered
    if (agencyVisual.resilientDrawAnim) {
      const rLine = document.querySelector('#corridor-map-svg path[data-corridor-line="resilient"]');
      const rGlow = document.querySelector('#corridor-map-svg path[data-corridor-glow="resilient"]');
      if (rLine && typeof rLine.getTotalLength === "function") {
        const len = rLine.getTotalLength();
        const anim = agencyVisual.resilientDrawAnim;
        const p = Math.min(1, (now - anim.startMs) / Math.max(1, anim.durMs));
        const ease = 1 - (1 - p) ** 3;
        const offset = len * (1 - ease);
        if (p < 1) {
          rLine.setAttribute("stroke-dasharray", `${len.toFixed(1)} ${len.toFixed(1)}`);
          rLine.setAttribute("stroke-dashoffset", offset.toFixed(1));
          if (rGlow) {
            rGlow.setAttribute("stroke-dasharray", `${len.toFixed(1)} ${len.toFixed(1)}`);
            rGlow.setAttribute("stroke-dashoffset", offset.toFixed(1));
          }
        } else {
          rLine.removeAttribute("stroke-dasharray");
          rLine.removeAttribute("stroke-dashoffset");
          if (rGlow) {
            rGlow.removeAttribute("stroke-dasharray");
            rGlow.removeAttribute("stroke-dashoffset");
          }
          agencyVisual.resilientDrawAnim = null;
        }
      } else {
        agencyVisual.resilientDrawAnim = null;
      }
    }

    positionVesselOnSvg();
    requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function triggerVesselRerouteTransition(nextTrack, { animateDraw = true } = {}) {
  const svg = document.querySelector("#corridor-map-svg");
  const prevTrack = agencyVisual.activeVesselTrack;
  const prevPath = svg?.querySelector(`path[data-corridor-line="${prevTrack}"]`);
  if (prevTrack !== nextTrack && prevPath && typeof prevPath.getTotalLength === "function") {
    const len = prevPath.getTotalLength();
    const pt = prevPath.getPointAtLength(Math.max(0.08, Math.min(0.9, agencyVisual.vesselProgress)) * len);
    agencyVisual.vesselTransfer = {
      fromX: pt.x,
      fromY: pt.y,
      startMs: performance.now(),
      durMs: 920,
    };
    agencyVisual.vesselProgress = 0.24;
  }
  agencyVisual.activeVesselTrack = nextTrack;
  if (animateDraw && nextTrack === "resilient") {
    agencyVisual.resilientDrawAnim = { startMs: performance.now(), durMs: 950 };
  }
}

function renderSvgMap(state) {
  const svg = document.querySelector("#corridor-map-svg");
  if (!svg) return;
  svg.textContent = "";

  const laneId = state.active_lane_id;
  const lane = TRADE_LANES[laneId];
  if (!lane) return;

  const { vp, project } = makeProjector(laneId);
  const comp = getEffectiveComparison(state);
  const audited = isLaneAudited(state);
  const tampered = App.page.isTamperedEnvelopeActive();
  const recChoice = audited ? (comp?.recommended_choice || "resilient") : "primary";
  const stressMode = state.hazard_stress_mode || "live";
  const { map: teleMap } = getEffectiveTelemetryMap(laneId);
  const primaryRiskId = getPrimaryRiskChokepoint(laneId);

  const makeEl = (tag, attrs = {}) => {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  };

  const defs = makeEl("defs");
  const grad = makeEl("linearGradient", { id: "ocean-chart-bg", x1: "0%", y1: "0%", x2: "0%", y2: "100%" });
  grad.append(
    makeEl("stop", { offset: "0%", "stop-color": "#edf4f8" }),
    makeEl("stop", { offset: "100%", "stop-color": "#e3eef4" }),
  );
  defs.append(grad);

  const hazardGrad = makeEl("radialGradient", { id: "hazard-zone-grad", cx: "50%", cy: "50%", r: "50%" });
  hazardGrad.append(
    makeEl("stop", { offset: "0%", "stop-color": "#dc2626", "stop-opacity": "0.34" }),
    makeEl("stop", { offset: "65%", "stop-color": "#d97706", "stop-opacity": "0.14" }),
    makeEl("stop", { offset: "100%", "stop-color": "#dc2626", "stop-opacity": "0" }),
  );
  defs.append(hazardGrad);

  const clip = makeEl("clipPath", { id: "chart-frame-clip" });
  clip.append(makeEl("rect", { x: 0, y: 0, width: 960, height: 400 }));
  defs.append(clip);
  svg.append(defs);

  // Full-bleed ocean fill inside single outer container border (zero double borders!)
  svg.append(makeEl("rect", { x: 0, y: 0, width: 960, height: 400, fill: "url(#ocean-chart-bg)" }));

  const chartLayer = makeEl("g", { "clip-path": "url(#chart-frame-clip)" });

  const minorGroup = makeEl("g", { stroke: "#c4d5df", "stroke-width": 0.55, "stroke-opacity": 0.32 });
  for (let lon = Math.ceil(vp.lonMin / vp.minorStep) * vp.minorStep; lon <= vp.lonMax; lon += vp.minorStep) {
    if (vp.majorLons.includes(lon)) continue;
    const [x] = project(0, lon);
    minorGroup.append(makeEl("line", { x1: x, y1: 0, x2: x, y2: 400 }));
  }
  for (let lat = Math.ceil(vp.latMin / vp.minorStep) * vp.minorStep; lat <= vp.latMax; lat += vp.minorStep) {
    if (vp.majorLats.includes(lat)) continue;
    const [, y] = project(lat, 0);
    minorGroup.append(makeEl("line", { x1: 0, y1: y, x2: 960, y2: y }));
  }
  chartLayer.append(minorGroup);

  const landGroup = makeEl("g", { fill: "#dfe3db", stroke: "#b8c4bc", "stroke-width": 1.0, "stroke-linejoin": "round" });
  for (const ring of COASTLINE_POLYGONS) {
    const pts = ring.map(([lon, lat]) => project(lat, lon).join(",")).join(" ");
    landGroup.append(makeEl("polygon", { points: pts }));
  }
  for (const isl of REFERENCE_ISLANDS) {
    const [ix, iy] = project(isl.lat, isl.lon);
    landGroup.append(makeEl("circle", { cx: ix, cy: iy, r: isl.r }));
  }
  chartLayer.append(landGroup);

  const gridGroup = makeEl("g");
  for (const lon of vp.majorLons) {
    const [x] = project(0, lon);
    const isPM = lon === 0;
    gridGroup.append(makeEl("line", {
      x1: x, y1: 0, x2: x, y2: 400,
      stroke: isPM ? "#9bb3c2" : "#b8ccd8", "stroke-width": isPM ? 0.9 : 0.7, "stroke-opacity": 0.38,
      ...(isPM ? { "stroke-dasharray": "4 4" } : {}),
    }));
    const lonLbl = makeEl("text", {
      x: x + 4, y: 390, "font-size": 8.5, "font-weight": 600,
      "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace", fill: "#69808f",
    });
    lonLbl.textContent = lon === 0 ? "0°" : `${Math.abs(lon)}°${lon > 0 ? "E" : "W"}`;
    gridGroup.append(lonLbl);
  }
  for (const lat of vp.majorLats) {
    const [, y] = project(lat, 0);
    const isEQ = lat === 0;
    gridGroup.append(makeEl("line", {
      x1: 0, y1: y, x2: 960, y2: y,
      stroke: isEQ ? "#9bb3c2" : "#b8ccd8", "stroke-width": isEQ ? 0.9 : 0.7, "stroke-opacity": 0.38,
      ...(isEQ ? { "stroke-dasharray": "4 4" } : {}),
    }));
    const latLbl = makeEl("text", {
      x: 10, y: y - 4, "font-size": 8.5, "font-weight": 600,
      "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace", fill: "#69808f",
    });
    latLbl.textContent = lat === 0 ? "0° EQ" : `${Math.abs(lat)}°${lat > 0 ? "N" : "S"}`;
    gridGroup.append(latLbl);
  }
  chartLayer.append(gridGroup);

  const basinGroup = makeEl("g");
  for (const b of vp.basins) {
    const [bx, by] = project(b.lat, b.lon);
    const txt = makeEl("text", {
      x: bx, y: by, "text-anchor": "middle", "font-size": 10.5, "font-weight": 700,
      "font-style": "italic", "letter-spacing": "0.18em", fill: "#5f7f93", opacity: 0.62,
    });
    txt.textContent = b.label;
    basinGroup.append(txt);
  }
  chartLayer.append(basinGroup);

  // Hazard Zone Halo (pulsing over Red Sea / Bab el-Mandeb or Mid-North Atlantic storm zone)
  const riskPt = CHOKEPOINT_COORDS[primaryRiskId];
  if (riskPt) {
    const [hx, hy] = project(
      laneId === "shanghai_rotterdam" ? 17.5 : riskPt.lat,
      laneId === "shanghai_rotterdam" ? 40.5 : riskPt.lon,
    );
    const haloGroup = makeEl("g", { id: "map-hazard-halo-layer" });
    haloGroup.append(
      makeEl("ellipse", {
        cx: hx,
        cy: hy,
        rx: laneId === "shanghai_rotterdam" ? 42 : 76,
        ry: laneId === "shanghai_rotterdam" ? 50 : 48,
        fill: "url(#hazard-zone-grad)",
        class: "hazard-zone-halo",
      }),
    );
    chartLayer.append(haloGroup);
  }

  function drawCorridor(key, waypoints, color, { emphasized, ghosted, dashed, showFlow, glowColor }) {
    const projected = waypoints.map((w) => project(w.lat, w.lon));
    const d = buildSmoothRoutePath(projected, 0.25);
    const width = emphasized ? 3.8 : ghosted ? 1.8 : 2.2;
    const opacity = emphasized ? 1 : ghosted ? 0.28 : 0.48;

    if (glowColor && emphasized) {
      chartLayer.append(makeEl("path", {
        d, fill: "none", stroke: glowColor, "stroke-width": 11.5,
        "stroke-opacity": 0.26, "stroke-linecap": "round", "stroke-linejoin": "round",
        "data-corridor-glow": key,
      }));
    } else if (key === "resilient") {
      chartLayer.append(makeEl("path", {
        d, fill: "none", stroke: "#2dc6d6", "stroke-width": 11.5,
        "stroke-opacity": 0, "stroke-linecap": "round", "stroke-linejoin": "round",
        "data-corridor-glow": key,
      }));
    }

    if (!ghosted) {
      chartLayer.append(makeEl("path", {
        d, fill: "none", stroke: "#ffffff", "stroke-width": width + 3.0,
        "stroke-opacity": emphasized ? 0.9 : 0.58, "stroke-linecap": "round", "stroke-linejoin": "round",
      }));
    }

    const lineAttrs = {
      d, fill: "none", stroke: color, "stroke-width": width, "stroke-opacity": opacity,
      "stroke-linecap": "round", "stroke-linejoin": "round", "data-corridor-line": key,
    };
    if (dashed) lineAttrs["stroke-dasharray"] = ghosted ? "4 6" : "7 5";
    chartLayer.append(makeEl("path", lineAttrs));

    if (showFlow) {
      chartLayer.append(makeEl("path", {
        d, fill: "none", stroke: "#ffffff", "stroke-width": 1.6,
        "stroke-opacity": 0.72, "stroke-dasharray": "4 10",
        "stroke-linecap": "round", class: "corridor-flow-overlay",
      }));
    }

    if (!ghosted) {
      for (let i = 1; i < projected.length - 1; i++) {
        const [wx, wy] = projected[i];
        chartLayer.append(makeEl("circle", {
          cx: wx, cy: wy, r: emphasized ? 2.0 : 1.4, fill: "#ffffff", stroke: color, "stroke-width": 1.15,
        }));
      }
    }
  }

  function buildElbowPath(x, y, edgeX, edgeY) {
    const dy = edgeY - y;
    const dx = edgeX - x;
    if (Math.abs(dx) < 6 || Math.abs(dy) < 4) return `M ${x} ${y} L ${edgeX} ${edgeY}`;
    const diag = Math.min(Math.abs(dy), Math.abs(dx) * 0.55);
    const kneeX = Number((x + Math.sign(dx) * diag).toFixed(1));
    return `M ${x} ${y} L ${kneeX} ${edgeY} L ${edgeX} ${edgeY}`;
  }

  const resilientBreach = comp?.resilient?.thermal_status === "EXCURSION_RISK";
  const allUnsafe = Boolean(comp?.all_routes_unsafe);
  const cargoId = state.active_cargo_profile || "biologics_2c_8c";
  const cargoProfile = CARGO_PROFILES[cargoId] || CARGO_PROFILES.biologics_2c_8c;
  const cargoContainerColor =
    cargoId === "mrna_cryo_neg70c" ? "#7c3aed" : cargoId === "fresh_perishables_0c_4c" ? "#16a34a" : "#38bdce";

  if (!audited) {
    // Pre-sync: Scheduled Primary Track is active (animated flow + vessel), Resilient shows breach crimson if cargo cannot survive it!
    drawCorridor("resilient", lane.resilient.waypoints, resilientBreach ? "#b51f31" : "#4f7c84", {
      emphasized: false, ghosted: !resilientBreach, dashed: true, showFlow: false,
    });
    drawCorridor("primary", lane.primary.waypoints, allUnsafe ? "#b51f31" : "#c45a2d", {
      emphasized: true, ghosted: false, dashed: allUnsafe, showFlow: !allUnsafe, glowColor: allUnsafe ? "#ef4444" : "#e6885c",
    });
  } else if (allUnsafe) {
    drawCorridor("resilient", lane.resilient.waypoints, "#b51f31", {
      emphasized: false, ghosted: false, dashed: true, showFlow: false,
    });
    drawCorridor("primary", lane.primary.waypoints, "#b51f31", {
      emphasized: false, ghosted: false, dashed: true, showFlow: false,
    });
  } else if (recChoice === "primary") {
    drawCorridor("resilient", lane.resilient.waypoints, resilientBreach ? "#b51f31" : "#0f6b6b", {
      emphasized: false, ghosted: false, dashed: true, showFlow: false,
    });
    drawCorridor("primary", lane.primary.waypoints, tampered ? "#a81c2c" : "#c45a2d", {
      emphasized: true, ghosted: false, dashed: tampered, showFlow: !tampered, glowColor: tampered ? "#ef4444" : "#e6885c",
    });
  } else {
    drawCorridor("primary", lane.primary.waypoints, "#c45a2d", {
      emphasized: false, ghosted: false, dashed: true, showFlow: false,
    });
    drawCorridor("resilient", lane.resilient.waypoints, tampered ? "#a81c2c" : "#0f6b6b", {
      emphasized: true, ghosted: false, dashed: tampered, showFlow: !tampered, glowColor: tampered ? "#ef4444" : "#2dc6d6",
    });
  }

  // Visual Cape/Resilient Cold-Chain Breach Callout directly on the map whenever selected cargo exceeds resilient thermal budget
  if (resilientBreach && comp?.resilient) {
    const anchorPt =
      laneId === "shanghai_rotterdam"
        ? { lat: -16.5, lon: 66.0 }
        : laneId === "rotterdam_new_york"
          ? { lat: 32.5, lon: -47.0 }
          : lane.resilient.waypoints[Math.floor(lane.resilient.waypoints.length * 0.45)];
    if (anchorPt) {
      const [bx, by] = project(anchorPt.lat, anchorPt.lon);
      const pillText = `${lane.resilient.shortLabel.toUpperCase()} BREACH ${formatSignedHours(comp.resilient.thermal_margin_hours)} (${cargoProfile.setpointC})`;
      const pillW = Math.min(312, Math.max(204, pillText.length * 5.9 + 18));
      const px = Math.max(12, Math.min(960 - pillW - 12, bx - pillW / 2));
      const py = Math.max(28, Math.min(368, by - 10));
      const breachG = makeEl("g", { id: "map-thermal-breach-badge" });
      breachG.append(
        makeEl("rect", {
          x: px, y: py, width: pillW, height: 21, rx: 5,
          fill: "#fdecef", stroke: "#b51f31", "stroke-width": 1.35,
        }),
      );
      const bt = makeEl("text", {
        x: px + pillW / 2, y: py + 14, "text-anchor": "middle", "font-size": 9.2, "font-weight": 800,
        "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace", fill: "#991b2b",
      });
      bt.textContent = pillText;
      breachG.append(bt);
      chartLayer.append(breachG);
    }
  }

  // Animated SVG Cargo Vessel (glides along scheduled track in presync, flips to recommended track on audit!)
  const vesselG = makeEl("g", {
    id: "map-vessel-group",
    "data-vessel-corridor": agencyVisual.activeVesselTrack,
  });
  const vesselAccent = tampered || allUnsafe ? "#a81c2c" : audited && recChoice === "resilient" ? "#0f6b6b" : "#c45a2d";
  vesselG.append(
    makeEl("circle", { cx: 0, cy: 0, r: 12, fill: "none", stroke: vesselAccent, "stroke-width": 1.6, class: "vessel-wake-ring" }),
    makeEl("path", {
      d: "M 13 0 L 6 -4.6 L -10.5 -4.6 L -12 0 L -10.5 4.6 L 6 4.6 Z",
      fill: "#13202a", stroke: "#ffffff", "stroke-width": 1.6, "stroke-linejoin": "round",
    }),
    makeEl("rect", { x: -7.5, y: -2.6, width: 4.2, height: 5.2, rx: 0.7, fill: vesselAccent }),
    makeEl("rect", { x: -2.2, y: -2.6, width: 4.2, height: 5.2, rx: 0.7, fill: cargoContainerColor }),
    makeEl("rect", { x: 3.1, y: -2.2, width: 2.6, height: 4.4, rx: 0.6, fill: "#ffffff" }),
  );
  chartLayer.append(vesselG);

  svg.append(chartLayer);

  const cx = laneId === "rotterdam_new_york" ? 904 : 54;
  const cy = laneId === "rotterdam_new_york" ? 350 : 346;
  const rose = makeEl("g", { opacity: "0.7" });
  rose.append(
    makeEl("circle", { cx, cy, r: 17, fill: "#ffffff", "fill-opacity": 0.65, stroke: "#9ab0bd", "stroke-width": 1 }),
    makeEl("line", { x1: cx, y1: cy - 20, x2: cx, y2: cy + 20, stroke: "#7a93a2", "stroke-width": 0.85 }),
    makeEl("line", { x1: cx - 20, y1: cy, x2: cx + 20, y2: cy, stroke: "#7a93a2", "stroke-width": 0.85 }),
    makeEl("path", { d: `M ${cx} ${cy - 15} L ${cx - 3} ${cy - 5} L ${cx + 3} ${cy - 5} Z`, fill: "#1b4d6b" }),
  );
  const northTag = makeEl("text", {
    x: cx, y: cy - 22, "text-anchor": "middle", "font-size": 8.5, "font-weight": 700,
    "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace", fill: "#1b4d6b",
  });
  northTag.textContent = "N";
  rose.append(northTag);
  svg.append(rose);

  const stressCfg = getLaneStressUiConfig(laneId);
  const capTag = comp?.resilient?.max_thermal_budget_hours ? `${cargoProfile.setpointC} · ${comp.resilient.max_thermal_budget_hours}h CAP` : cargoProfile.setpointC;
  const datumPlate = makeEl("text", {
    x: 946, y: 19, "text-anchor": "end", "font-size": 8.5, "font-weight": 600,
    "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace", fill: tampered || resilientBreach || allUnsafe ? "#a81c2c" : "#627a89",
  });
  datumPlate.textContent = tampered
    ? "REROUTE LOCKED · ECDSA P-256 SIGNATURE MISMATCH"
    : allUnsafe
      ? `${vp.datumText} · ${capTag} · NO SAFE ROUTE`
      : resilientBreach
        ? `${vp.datumText} · ${capTag} · ${lane.resilient.shortLabel.toUpperCase()} BREACH`
        : !audited
          ? `${vp.datumText} · ${capTag} · SCHEDULED PRIMARY (UNAUDITED)`
          : stressMode === stressCfg.stressMode
            ? `${vp.datumText} · ${capTag} · ${stressCfg.datumTag}`
            : `${vp.datumText} · ${capTag}`;
  svg.append(datumPlate);

  // Clean white-bordered port badges
  const endpoints = [lane.primary.waypoints[0], lane.primary.waypoints[lane.primary.waypoints.length - 1]];
  const portOffsets = PORT_LABEL_OFFSETS[laneId] || {};
  for (const port of endpoints) {
    const [x, y] = project(port.lat, port.lon);
    const off = portOffsets[port.name] || { dx: 18, dy: -16, anchor: "start" };
    const code = PORT_LOCODES[port.name];
    const portLabel = code ? `${port.name} (${code})` : port.name;
    const pillW = portLabel.length * 6.8 + 16;
    let lx = x + off.dx;
    const ly = Math.max(32, Math.min(378, y + off.dy));
    if (off.anchor === "start" && lx + pillW > 946) lx = 946 - pillW;
    if (off.anchor === "end" && lx - pillW < 64) lx = 64 + pillW;
    const rectX = off.anchor === "end" ? lx - pillW + 5 : off.anchor === "middle" ? lx - pillW / 2 : lx - 5;
    const edgeX = off.anchor === "end" ? rectX + pillW : off.anchor === "middle" ? lx : rectX;
    const edgeY = ly - 4;

    const g = makeEl("g");
    g.append(
      makeEl("path", { d: buildElbowPath(x, y, edgeX, edgeY), fill: "none", stroke: "#48606e", "stroke-width": 1.15 }),
      makeEl("circle", { cx: edgeX, cy: edgeY, r: 2.0, fill: "#48606e" }),
      makeEl("circle", { cx: x, cy: y, r: 8.5, fill: "#13202a", "fill-opacity": 0.14 }),
      makeEl("circle", { cx: x, cy: y, r: 4.8, fill: "#13202a", stroke: "#ffffff", "stroke-width": 2.0 }),
      makeEl("rect", { x: rectX, y: ly - 13, width: pillW, height: 19, rx: 5, fill: "#ffffff", "fill-opacity": 0.97, stroke: "#cbd6de", "stroke-width": 1.1 }),
    );
    const text = makeEl("text", { x: lx, y: ly, "text-anchor": off.anchor, "font-size": 10.5, "font-weight": 700, fill: "#13202a" });
    text.textContent = portLabel;
    g.append(text);
    svg.append(g);
  }

  const monitored = [...new Set([...lane.primary.chokepointIds, ...lane.resilient.chokepointIds])];
  const chokeOffsets = CHOKE_LABEL_OFFSETS[laneId] || {};
  let beaconIdx = 0;
  for (const id of monitored) {
    const pt = CHOKEPOINT_COORDS[id];
    if (!pt) continue;
    const idx = beaconIdx++;
    const [x, y] = project(pt.lat, pt.lon);
    const isRevealed = isChokepointRevealed(id, teleMap);
    const snap = isRevealed ? getEffectiveChokepointDisplay(id, teleMap[id], stressMode) : null;
    const isRiskAlertPreSync = !snap && id === primaryRiskId;
    const score = snap ? snap.hazard_score : null;
    const fill = score !== null ? hazardColor(score) : isRiskAlertPreSync ? "#d45529" : "#718796";
    const off = chokeOffsets[id] || { dx: 18, dy: 14, anchor: "start" };
    const labelText = snap
      ? `${pt.name} (${snap.metrics.wave_height_m.toFixed(1)}m · H${snap.hazard_score}${snap.surged ? " SIM" : ""} ✓)`
      : isRiskAlertPreSync
        ? laneId === "shanghai_rotterdam"
          ? `${pt.name} · UNAUDITED ($185k RISK)`
          : `${pt.name} · UNAUDITED (STORM RISK)`
        : `${pt.name} · Pending`;
    const estWidth = labelText.length * 6.2 + 15;
    let lx = x + off.dx;
    const ly = Math.max(36, Math.min(374, y + off.dy));
    if (off.anchor === "start" && lx + estWidth > 944) lx = 944 - estWidth;
    if (off.anchor === "end" && lx - estWidth < 72) lx = 72 + estWidth;
    const rectX = off.anchor === "end" ? lx - estWidth + 4 : off.anchor === "middle" ? lx - estWidth / 2 : lx - 4;
    const edgeX = off.anchor === "end" ? rectX + estWidth : off.anchor === "middle" ? lx : rectX;
    const edgeY = ly - 3;

    const g = makeEl("g", { class: "map-choke-beacon", "data-choke-id": id });
    g.append(
      makeEl("path", { d: buildElbowPath(x, y, edgeX, edgeY), fill: "none", stroke: isRiskAlertPreSync ? "#c45a2d" : "#5d7989", "stroke-width": 1.05 }),
      makeEl("circle", { cx: edgeX, cy: edgeY, r: 2.0, fill: isRiskAlertPreSync ? "#c45a2d" : "#5d7989" }),
      makeEl("circle", {
        cx: x, cy: y, r: 13, fill: "none", stroke: fill, "stroke-width": isRiskAlertPreSync ? 1.4 : 1.1,
        "stroke-opacity": isRiskAlertPreSync ? 0.65 : 0.44, "stroke-dasharray": "3 3",
        ...(snap || isRiskAlertPreSync ? { class: "beacon-live-ring", style: `animation-delay:${(idx * 0.35).toFixed(2)}s` } : {}),
      }),
      ...(snap || isRiskAlertPreSync
        ? [makeEl("circle", {
            cx: x, cy: y, r: isRiskAlertPreSync ? 11.5 : 9.5, fill: "none", stroke: fill, "stroke-width": 1.9,
            class: "beacon-radar-wave", style: `animation-delay:${(idx * 0.35).toFixed(2)}s`,
          })]
        : []),
      makeEl("circle", { cx: x, cy: y, r: 8.5, fill, "fill-opacity": isRiskAlertPreSync ? 0.28 : 0.2 }),
      makeEl("circle", { cx: x, cy: y, r: 4.8, fill, stroke: "#ffffff", "stroke-width": 1.8 }),
      makeEl("rect", {
        x: rectX, y: ly - 12, width: estWidth, height: 18, rx: 4,
        fill: isRiskAlertPreSync ? "#fff4ec" : snap?.surged ? "#fff7e0" : "#ffffff",
        "fill-opacity": 0.97,
        stroke: isRiskAlertPreSync ? "#d97343" : snap?.surged ? "#d97706" : snap ? "#8bc0a5" : "#b7c9d4",
        "stroke-width": isRiskAlertPreSync || snap?.surged ? 1.25 : 0.95,
      }),
    );
    const label = makeEl("text", {
      x: lx, y: ly, "text-anchor": off.anchor, "font-size": 9.8, "font-weight": isRiskAlertPreSync ? 700 : 600,
      fill: isRiskAlertPreSync ? "#982b18" : "#142029",
    });
    label.textContent = labelText;
    g.append(label);
    svg.append(g);
  }

  positionVesselOnSvg();
  startVesselAnimationLoop();
}

function fireChokepointPingBurst(chokeId) {
  const g = document.querySelector(`#corridor-map-svg .map-choke-beacon[data-choke-id="${chokeId}"]`);
  if (!g) return;
  const dot = g.querySelector('circle[r="4.8"]');
  if (!dot) return;
  const cx = dot.getAttribute("cx");
  const cy = dot.getAttribute("cy");
  const burst = document.createElementNS(SVG_NS, "circle");
  burst.setAttribute("cx", cx);
  burst.setAttribute("cy", cy);
  burst.setAttribute("r", "10");
  burst.setAttribute("fill", "none");
  burst.setAttribute("stroke", "#0f8a8a");
  burst.setAttribute("stroke-width", "2.6");
  burst.setAttribute("class", "choke-ping-burst");
  g.append(burst);
  setTimeout(() => burst.remove(), 900);
}

/**
 * Enforce strict mutually-exclusive Zero-CLS rendering inside #decision-status-stage.
 * Exactly ONE state panel is visible at any time:
 *   Priority 1: #main-tamper-banner (Tamper Intercepted)
 *   Priority 2: #sealed-inline-banner (ECDSA P-256 Sealed & Current)
 *   Priority 3: #agent-outcome-bar (Before -> After Outcome Bar)
 *   Priority 4: #presync-status-callout (Pre-Sync Unaudited Notice)
 */
function syncDecisionStatusStage({ tampered, isCurrentSealed, audited, outcomeSummary, comp }) {
  const tamperBanner = document.querySelector("#main-tamper-banner");
  const sealedBanner = document.querySelector("#sealed-inline-banner");
  const outcomeBar = document.querySelector("#agent-outcome-bar");
  const presyncCallout = document.querySelector("#presync-status-callout");
  const presyncCopy = document.querySelector("#presync-status-copy");

  if (presyncCopy && comp?.primary) {
    const laneLabel = comp.lane_id === "rotterdam_new_york" ? "North Atlantic" : "Red Sea & Cape";
    presyncCopy.textContent = `5 private sly_data fields locked locally (0 B outbound). Verify live ${laneLabel} SHA-256 sea-state proofs via SeaPulse or preview locally.`;
  }

  const showTamper = Boolean(tampered);
  const showSealed = !showTamper && Boolean(isCurrentSealed);
  const showOutcome = !showTamper && !showSealed && Boolean(audited && outcomeSummary);
  const showPresync = !showTamper && !showSealed && !showOutcome;

  if (tamperBanner) tamperBanner.hidden = !showTamper;
  if (sealedBanner) sealedBanner.hidden = !showSealed;
  if (outcomeBar) outcomeBar.hidden = !showOutcome;
  if (presyncCallout) presyncCallout.hidden = !showPresync;
}

/**
 * Pure Decision Card renderer shared by committed state updates, presync view, AND rAF preview drags!
 */
function renderDecisionMetrics(comp, { forceAuditedView = false, state = null } = {}) {
  if (!comp) return;
  const effectiveState = state || App.page.getState();
  const audited = forceAuditedView || isLaneAudited(effectiveState);
  const tampered = App.page.isTamperedEnvelopeActive();
  const activeAdv = effectiveState.latest_advisory;
  const isCurrentSealed = Boolean(
    activeAdv && activeAdv.shipment_id === effectiveState.active_shipment_id && activeAdv.is_current,
  );
  const { map: teleMap, isLocalReplay: effectiveReplay } = getEffectiveTelemetryMap(comp.lane_id);
  const isLocalReplay = effectiveReplay && audited;

  const recPill = document.querySelector("#recommended-pill");
  const replayInlineBadge = document.querySelector("#replay-inline-badge");
  const decisionTitle = document.querySelector("#decision-heading");
  const recCallout = document.querySelector("#recommendation-callout");
  const outcomeBar = document.querySelector("#agent-outcome-bar");
  const outcomeBeforeLabel = document.querySelector("#outcome-before-label");
  const outcomeBeforeText = document.querySelector("#outcome-before-text");
  const outcomeAfterLabel = document.querySelector("#outcome-after-label");
  const outcomeAfterText = document.querySelector("#outcome-after-text");
  const presyncCtaRow = document.querySelector("#presync-cta-row");
  const btnRunLiveAudit = document.querySelector("#btn-run-live-audit");
  const btnReviewSealTop = document.querySelector("#btn-review-seal-top");

  const kpiCostLabel = document.querySelector("#kpi-cost-label");
  const kpiCostVal = document.querySelector("#kpi-cost-val");
  const kpiCostSub = document.querySelector("#kpi-cost-sub");
  const kpiThermalLabel = document.querySelector("#kpi-thermal-label");
  const kpiThermalVal = document.querySelector("#kpi-thermal-val");
  const heroThermalFill = document.querySelector("#hero-thermal-fill");
  const kpiTransitLabel = document.querySelector("#kpi-transit-label");
  const kpiTransitVal = document.querySelector("#kpi-transit-val");
  const kpiTransitSub = document.querySelector("#kpi-transit-sub");
  const kpiHazardLabel = document.querySelector("#kpi-hazard-label");
  const kpiHazardVal = document.querySelector("#kpi-hazard-val");
  const kpiHazardSub = document.querySelector("#kpi-hazard-sub");
  const cardsGrid = document.querySelector("#route-cards-grid");
  const deltaStrip = document.querySelector("#delta-strip");

  const recOpt = comp.recommended_choice === "primary" ? comp.primary : comp.resilient;
  const altOpt = comp.recommended_choice === "primary" ? comp.resilient : comp.primary;
  const lane = TRADE_LANES[comp.lane_id];
  const monitoredIds = lane ? [...new Set([...lane.primary.chokepointIds, ...lane.resilient.chokepointIds])] : [];
  const verifiedCount = monitoredIds.filter((id) => isChokepointRevealed(id, teleMap) && teleMap[id]?.digest_verified).length;

  if (replayInlineBadge) {
    replayInlineBadge.hidden = !isLocalReplay;
  }
  // Zero-CLS Fixed 2-Row CTA Zone: NEVER hide #presync-cta-row; swap primary emphasis cleanly!
  if (presyncCtaRow) {
    presyncCtaRow.hidden = false;
  }
  if (btnRunLiveAudit) {
    btnRunLiveAudit.className = audited ? "btn btn-secondary btn-sm" : "btn btn-primary btn-sm";
    btnRunLiveAudit.textContent = audited ? "Re-Sync Live SeaPulse" : "Run Live Cross-Site Agent";
  }
  if (btnReviewSealTop) {
    btnReviewSealTop.className = audited ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm";
  }

  // Update immediate Cargo Profile & Cold-Chain Feasibility Strip right above the map
  const cargoStrip = document.querySelector("#cargo-profile-strip");
  const cargoTagEl = document.querySelector("#cargo-strip-tag");
  const cargoSpecsEl = document.querySelector("#cargo-strip-specs");
  const cargoVerdictEl = document.querySelector("#cargo-strip-verdict");
  if (cargoStrip && cargoTagEl && cargoSpecsEl && cargoVerdictEl && comp?.resilient && comp?.primary) {
    const cid = comp.cargo_profile_id || effectiveState.active_cargo_profile || "biologics_2c_8c";
    const cProf = CARGO_PROFILES[cid] || CARGO_PROFILES.biologics_2c_8c;
    const rOpt = comp.resilient;
    const pOpt = comp.primary;
    const toneClass =
      cid === "mrna_cryo_neg70c"
        ? "cargo-tone-cryo"
        : cid === "fresh_perishables_0c_4c"
          ? "cargo-tone-perishables"
          : "cargo-tone-biologics";
    const shortTag =
      cid === "mrna_cryo_neg70c"
        ? "-70°C Cryo mRNA"
        : cid === "fresh_perishables_0c_4c"
          ? "0°C–4°C Perishables"
          : "2°C–8°C Biologics";
    const isResBreach = rOpt.thermal_status === "EXCURSION_RISK";
    const isPrimBreach = pOpt.thermal_status === "EXCURSION_RISK";
    const isBothBreach = isResBreach && isPrimBreach;
    const isTight = !isResBreach && rOpt.thermal_status === "TIGHT";

    cargoStrip.className = `cargo-profile-strip ${toneClass}${isResBreach || isBothBreach ? " is-breach" : ""}`;
    cargoTagEl.textContent = shortTag;
    cargoSpecsEl.textContent = `Thermal Cap ${rOpt.max_thermal_budget_hours}h · Aux ${cProf.reeferAuxMtPerDay} MT/d`;
    if (isBothBreach) {
      cargoVerdictEl.className = "cargo-strip-verdict is-breach";
      cargoVerdictEl.textContent = `⚠ Both Corridors Breach Cap (${formatSignedHours(pOpt.thermal_margin_hours)} / ${formatSignedHours(rOpt.thermal_margin_hours)})`;
    } else if (isResBreach) {
      cargoVerdictEl.className = "cargo-strip-verdict is-breach";
      cargoVerdictEl.textContent = `⚠ ${rOpt.short_label} Breaches Cap (${formatSignedHours(rOpt.thermal_margin_hours)}) · ${pOpt.short_label} Required`;
    } else if (isPrimBreach) {
      cargoVerdictEl.className = "cargo-strip-verdict is-tight";
      cargoVerdictEl.textContent = `⚠ ${pOpt.short_label} Breach (${formatSignedHours(pOpt.thermal_margin_hours)})`;
    } else if (isTight) {
      cargoVerdictEl.className = "cargo-strip-verdict is-tight";
      cargoVerdictEl.textContent = `${rOpt.short_label} Tight Margin (${formatSignedHours(rOpt.thermal_margin_hours)})`;
    } else {
      cargoVerdictEl.className = "cargo-strip-verdict is-safe";
      cargoVerdictEl.textContent = `${rOpt.short_label} Safe (${formatSignedHours(rOpt.thermal_margin_hours)})`;
    }
  }

  if (!audited) {
    // HONEST PRE-SYNC STATE (ZERO SPOILER!)
    const p = comp.primary;
    const warK = Math.round((p.war_risk_surcharge_usd || 0) / 1000);
    if (recPill) {
      if (tampered) {
        recPill.textContent = "Tamper Blocked";
        recPill.className = "pill pill-tampered";
      } else {
        recPill.textContent = "Pending Cross-Site Audit";
        recPill.className = "pill pill-pending";
      }
    }
    if (decisionTitle) {
      decisionTitle.textContent = `Scheduled: ${p.short_label}`;
    }
    if (recCallout) {
      const rBreach = comp.resilient.thermal_status === "EXCURSION_RISK";
      const bothBreach = Boolean(comp.all_routes_unsafe);
      recCallout.classList.toggle("is-danger", rBreach || bothBreach);
      const breachNote = bothBreach
        ? ` Warning: Both corridors exceed this cargo's ${p.max_thermal_budget_hours}h thermal cap (${formatSignedHours(p.thermal_margin_hours)} / ${formatSignedHours(comp.resilient.thermal_margin_hours)}).`
        : rBreach
          ? ` Note: ${comp.resilient.short_label} exceeds this cargo's ${comp.resilient.max_thermal_budget_hours}h thermal cap (${formatSignedHours(comp.resilient.thermal_margin_hours)}).`
          : "";
      recCallout.textContent =
        warK > 0
          ? `Unaudited primary voyage via ${p.short_label} carries $${p.war_risk_surcharge_usd.toLocaleString("en-US")} Red Sea war-risk exposure.${breachNote} Run Live Cross-Site Agent (or 15s Local Walkthrough) to verify live sea state and evaluate resilient rerouting.`
          : `Unaudited primary voyage via ${p.short_label} faces potential North Atlantic storm head-seas.${breachNote} Run Live Cross-Site Agent (or 15s Local Walkthrough) to verify live sea state and evaluate storm-avoidance rerouting.`;
    }
    syncDecisionStatusStage({
      tampered,
      isCurrentSealed,
      audited: false,
      outcomeSummary: null,
      comp,
    });

    if (kpiCostLabel && kpiCostVal && kpiCostSub) {
      kpiCostLabel.textContent = warK > 0 ? "War-Risk Exposure" : "Storm Exposure";
      kpiCostVal.textContent = warK > 0 ? `$${p.war_risk_surcharge_usd.toLocaleString("en-US")}` : "Unaudited";
      kpiCostSub.textContent = warK > 0 ? `${p.short_label} · Unaudited` : `${p.short_label} · Pending Site B`;
    }
    if (kpiThermalLabel && kpiThermalVal && heroThermalFill) {
      kpiThermalLabel.textContent = "Scheduled Reserve";
      const rawPct = Math.round((p.thermal_margin_hours / p.max_thermal_budget_hours) * 100);
      const isExc = p.thermal_status === "EXCURSION_RISK";
      kpiThermalVal.textContent = isExc
        ? `${formatSignedHours(p.thermal_margin_hours)} BREACH`
        : `${formatSignedHours(p.thermal_margin_hours)} (${Math.max(0, rawPct)}%)`;
      const widthPct = isExc ? 100 : Math.max(6, Math.min(100, rawPct));
      heroThermalFill.style.width = `${widthPct}%`;
      heroThermalFill.className = `thermal-fill ${
        isExc ? "thermal-excursion" : p.thermal_status === "TIGHT" ? "thermal-tight" : "thermal-safe"
      }`;
    }
    if (kpiTransitLabel && kpiTransitVal && kpiTransitSub) {
      kpiTransitLabel.textContent = "Scheduled Transit";
      kpiTransitVal.textContent = `${p.total_transit_days} days`;
      kpiTransitSub.textContent = comp.all_routes_unsafe
        ? `Both corridors breach ${p.max_thermal_budget_hours}h cap`
        : comp.resilient.thermal_status === "EXCURSION_RISK"
          ? `${comp.resilient.short_label} breaches cap (${formatSignedHours(comp.resilient.thermal_margin_hours)})`
          : `${comp.resilient.short_label} awaiting audit`;
    }
    if (kpiHazardLabel && kpiHazardVal && kpiHazardSub) {
      kpiHazardLabel.textContent = "Live Sea State";
      kpiHazardVal.textContent = `${verifiedCount} / ${monitoredIds.length} Verified`;
      kpiHazardSub.textContent = agencyVisual.sweepInProgress
        ? `Verifying ${verifiedCount}/${monitoredIds.length} SHA-256 digests…`
        : verifiedCount > 0
          ? `Partial (${verifiedCount}/${monitoredIds.length}) · Run audit for full lane`
          : "0 peer calls sent · SeaPulse Idle";
    }
  } else {
    // VERIFIED / AUDITED / WHAT-IF STATE
    if (recPill) {
      if (tampered) {
        recPill.textContent = "Tamper Blocked";
        recPill.className = "pill pill-tampered";
      } else if (comp.all_routes_unsafe) {
        recPill.textContent = "No Safe Route";
        recPill.className = "pill pill-recommended is-danger";
      } else {
        recPill.textContent = "Recommended";
        recPill.className = "pill pill-recommended";
      }
    }
    if (decisionTitle) {
      decisionTitle.textContent = comp.all_routes_unsafe
        ? "Escalate Cold-Chain Contingency"
        : comp.recommended_label;
    }
    if (recCallout) {
      recCallout.textContent = comp.decision_rationale;
      recCallout.classList.toggle("is-danger", Boolean(comp.all_routes_unsafe));
    }

    const summary = buildAgentOutcomeSummary(comp, {
      isLocalReplay,
      verifiedCount,
      totalCount: monitoredIds.length || 6,
      sealed: isCurrentSealed,
    });
    if (outcomeBar && summary) {
      if (outcomeBeforeLabel) outcomeBeforeLabel.textContent = summary.beforeLabel;
      if (outcomeBeforeText) outcomeBeforeText.textContent = summary.beforeText;
      if (outcomeAfterLabel) outcomeAfterLabel.textContent = summary.afterLabel;
      if (outcomeAfterText) outcomeAfterText.textContent = summary.afterText;
      outcomeBar.classList.toggle("is-danger", summary.tone === "danger");
    }
    syncDecisionStatusStage({
      tampered,
      isCurrentSealed,
      audited: true,
      outcomeSummary: summary,
      comp,
    });

    // 4 Hero Metrics (100% real route-physics.js output!)
    const heroKpis = computeHeroDecisionKpis(comp);
    if (heroKpis && kpiCostLabel && kpiCostVal && kpiCostSub) {
      kpiCostLabel.textContent = heroKpis.costLabel;
      kpiCostVal.textContent = heroKpis.costVal;
      kpiCostSub.textContent = heroKpis.costSub;
    }
    if (kpiThermalLabel && kpiThermalVal && heroThermalFill) {
      kpiThermalLabel.textContent = "Thermal Reserve";
      const rawPct = Math.round((recOpt.thermal_margin_hours / recOpt.max_thermal_budget_hours) * 100);
      const isExc = recOpt.thermal_status === "EXCURSION_RISK";
      kpiThermalVal.textContent = isExc
        ? `${formatSignedHours(recOpt.thermal_margin_hours)} BREACH`
        : `${formatSignedHours(recOpt.thermal_margin_hours)} (${Math.max(0, rawPct)}%)`;
      const widthPct = isExc ? 100 : Math.max(6, Math.min(100, rawPct));
      heroThermalFill.style.width = `${widthPct}%`;
      heroThermalFill.className = `thermal-fill ${
        isExc ? "thermal-excursion" : recOpt.thermal_status === "TIGHT" ? "thermal-tight" : "thermal-safe"
      }`;
    }
    if (heroKpis && kpiTransitLabel && kpiTransitVal && kpiTransitSub) {
      kpiTransitLabel.textContent = heroKpis.transitLabel;
      kpiTransitVal.textContent = heroKpis.transitVal;
      kpiTransitSub.textContent = heroKpis.transitSub;
    }
    if (heroKpis && kpiHazardLabel && kpiHazardVal && kpiHazardSub) {
      kpiHazardLabel.textContent = heroKpis.hazardLabel;
      kpiHazardVal.textContent = heroKpis.hazardVal;
      kpiHazardSub.textContent = heroKpis.hazardSub;
    }
  }

  // Full Breakdown inside collapsed <details> (ZERO repeated "Recommended" badges!)
  if (cardsGrid) {
    cardsGrid.textContent = "";
    const pairs = [
      { key: "primary", data: comp.primary },
      { key: "resilient", data: comp.resilient },
    ];
    for (const item of pairs) {
      const opt = item.data;
      const isRec = comp.recommended_choice === item.key;
      const card = document.createElement("article");
      card.className = `route-card${isRec ? " is-recommended" : ""}`;

      const title = document.createElement("div");
      title.className = "route-card-title";
      title.textContent = opt.short_label;

      const dl = document.createElement("dl");
      dl.className = "route-metrics-list";
      const rows = [
        ["Distance", `${opt.distance_nm.toLocaleString("en-US")} nm`],
        ["Eff. Speed", `${opt.effective_speed_kt} kt (${(opt.effective_speed_factor * 100).toFixed(1)}%)`],
        ["Transit", `${opt.total_transit_days} d (${opt.total_transit_hours} h)`],
        ["VLSFO Burn", `${opt.fuel_mt.toLocaleString("en-US")} MT`],
        [`VLSFO ($${opt.vlsfo_price_usd_per_mt}/MT)`, `$${opt.fuel_cost_usd.toLocaleString("en-US")}`],
        ["EU ETS (50%)", `€${opt.eu_ets_cost_eur.toLocaleString("en-US")}`],
        ["War Risk", `$${opt.war_risk_surcharge_usd.toLocaleString("en-US")}`],
        ["Est. Variable", `$${opt.total_variable_cost_usd.toLocaleString("en-US")}`],
        ["Peak Hazard", `${opt.peak_hazard_score}/100 · ${Number(opt.max_wave_height_m).toFixed(1)}m`],
      ];
      for (const [k, v] of rows) {
        const dt = document.createElement("dt");
        dt.textContent = k;
        const dd = document.createElement("dd");
        dd.textContent = v;
        dl.append(dt, dd);
      }

      const gauge = document.createElement("div");
      gauge.className = "thermal-gauge";
      const gRow = document.createElement("div");
      gRow.className = "thermal-gauge-row";
      const gLabel = document.createElement("span");
      const rawRemPct = Math.round((opt.thermal_margin_hours / opt.max_thermal_budget_hours) * 100);
      const isExcursion = opt.thermal_status === "EXCURSION_RISK";
      gLabel.textContent = isExcursion ? "Excursion" : "Thermal Reserve";
      const gVal = document.createElement("span");
      gVal.className = "thermal-val";
      gVal.textContent = isExcursion
        ? `${formatSignedHours(opt.thermal_margin_hours)} / ${opt.max_thermal_budget_hours}h`
        : `${formatSignedHours(opt.thermal_margin_hours)} (${Math.max(0, rawRemPct)}%)`;
      gRow.append(gLabel, gVal);

      const track = document.createElement("div");
      track.className = "thermal-track";
      const fill = document.createElement("div");
      const remainingPct = isExcursion ? 100 : Math.max(6, Math.min(100, rawRemPct));
      fill.className = `thermal-fill ${isExcursion ? "thermal-excursion" : opt.thermal_status === "TIGHT" ? "thermal-tight" : "thermal-safe"}`;
      fill.style.width = `${remainingPct}%`;
      fill.dataset.remainingPct = String(remainingPct);
      track.append(fill);
      gauge.append(gRow, track);

      card.append(title, dl, gauge);
      cardsGrid.append(card);
    }
  }

  if (deltaStrip) {
    deltaStrip.textContent = "";
    const d = comp.deltas;
    const netLabel = d.net_cost_delta_usd >= 0 ? "Net Safety Premium" : "Net Cost Savings";
    const tiles = [
      ["Transit Delta", `${d.transit_delta_days >= 0 ? "+" : ""}${d.transit_delta_days} days`],
      ["VLSFO Delta", `${d.fuel_delta_mt >= 0 ? "+" : ""}${d.fuel_delta_mt} MT (${formatUsdSigned(d.fuel_cost_delta_usd)})`],
      ["War Risk Avoided", `$${d.war_risk_savings_usd.toLocaleString("en-US")}`],
      [netLabel, formatUsdSigned(d.net_cost_delta_usd)],
    ];
    for (const [k, v] of tiles) {
      const tile = document.createElement("div");
      tile.className = "delta-tile";
      const ke = document.createElement("div");
      ke.className = "delta-k";
      ke.textContent = k;
      const ve = document.createElement("div");
      ve.className = "delta-v";
      ve.textContent = v;
      tile.append(ke, ve);
      deltaStrip.append(tile);
    }
  }
}

function renderTelemetryStrip(state) {
  const telemetryStrip = document.querySelector("#telemetry-strip");
  const telemetrySummaryBadge = document.querySelector("#telemetry-summary-badge");
  const lane = TRADE_LANES[state.active_lane_id];
  const stressMode = state.hazard_stress_mode || "live";
  const ids = [...new Set([...lane.primary.chokepointIds, ...lane.resilient.chokepointIds])];
  const { map: teleMap, isLocalReplay } = getEffectiveTelemetryMap(state.active_lane_id);
  const primaryRiskId = getPrimaryRiskChokepoint(state.active_lane_id);
  let verifiedCount = 0;
  let liveCount = 0;

  if (telemetryStrip) {
    telemetryStrip.textContent = "";
    for (const id of ids) {
      const isRevealed = isChokepointRevealed(id, teleMap);
      const rawSnap = isRevealed ? teleMap[id] : null;
      const snap = getEffectiveChokepointDisplay(id, rawSnap, stressMode);
      if (rawSnap?.digest_verified) verifiedCount += 1;
      if (rawSnap?.source === "open_meteo_live") liveCount += 1;

      const isRiskAlertPreSync = !snap && id === primaryRiskId;
      const chip = document.createElement("span");
      chip.className = `choke-mini-chip${
        snap?.surged
          ? " is-surged"
          : snap
            ? " is-verified-flash"
            : isRiskAlertPreSync
              ? " is-alert-chip"
              : ""
      }`;
      const dot = document.createElement("span");
      dot.className = `band-dot ${
        snap ? hazardDotClass(snap.risk_band) : isRiskAlertPreSync ? "dot-alert" : "dot-pending"
      }`;
      const txt = document.createElement("span");
      txt.textContent = snap
        ? `${CHOKEPOINT_COORDS[id]?.name || id} H${snap.hazard_score} ✓`
        : isRiskAlertPreSync
          ? `${CHOKEPOINT_COORDS[id]?.name || id} · Risk?`
          : `${CHOKEPOINT_COORDS[id]?.name || id} · Pending`;
      chip.append(dot, txt);
      telemetryStrip.append(chip);
    }
  }

  if (telemetrySummaryBadge) {
    const fallbackCount = Math.max(0, verifiedCount - liveCount);
    if (verifiedCount === ids.length && ids.length > 0) {
      telemetrySummaryBadge.className = `status-badge ${
        isLocalReplay ? "status-neutral" : liveCount > 0 ? "status-live" : "status-warn"
      }`;
      telemetrySummaryBadge.textContent = isLocalReplay
        ? `${verifiedCount}/${ids.length} Local Replay SHA-256`
        : liveCount > 0 && fallbackCount > 0
          ? `${liveCount}/${ids.length} Live · ${fallbackCount}/${ids.length} WMO Fallback`
          : liveCount > 0
            ? `${liveCount}/${ids.length} Live SHA-256`
            : `${verifiedCount}/${ids.length} WMO Fallback SHA-256`;
    } else if (verifiedCount > 0) {
      telemetrySummaryBadge.className = "status-badge status-warn";
      telemetrySummaryBadge.textContent = agencyVisual.sweepInProgress
        ? `Verifying ${verifiedCount}/${ids.length} SHA-256…`
        : `Partial ${verifiedCount}/${ids.length} · Audit Needed`;
    } else {
      telemetrySummaryBadge.className = "status-badge status-warn";
      telemetrySummaryBadge.textContent = "Scheduled Primary · Unaudited";
    }
  }
}

function renderRelayStrip({ firewallFlash = false } = {}) {
  const relay = agencyVisual.relay;
  const captionEl = document.querySelector("#relay-caption");
  const modeBadgeEl = document.querySelector("#relay-mode-badge");
  const goLiveBtn = document.querySelector("#btn-walkthrough-go-live");

  if (captionEl) captionEl.textContent = relay.caption;
  if (modeBadgeEl) {
    modeBadgeEl.textContent = relay.badgeText;
    let cls = "relay-mode-badge";
    if (relay.auditMode === "tampered") cls += " is-tampered";
    else if (relay.auditMode === "audited_live") cls += " is-live";
    else if (relay.auditMode === "audited_local_replay") cls += " is-replay";
    else if (relay.auditMode === "syncing") cls += relay.isLocalReplay ? " is-replay" : " is-syncing";
    else cls += " is-standby";
    modeBadgeEl.className = cls;
  }
  if (goLiveBtn) {
    const lane = TRADE_LANES[App.page.activeLaneId];
    const ids = lane ? [...new Set([...lane.primary.chokepointIds, ...lane.resilient.chokepointIds])] : [];
    const hasFullLive = ids.length > 0 && ids.every((id) => App.page.telemetryById[id]?.digest_verified);
    goLiveBtn.hidden = !(
      agencyVisual.walkthroughCompleted &&
      !agencyVisual.walkthroughRunning &&
      !hasFullLive &&
      agencyVisual.replayLaneId === App.page.activeLaneId
    );
  }

  for (const id of ["concierge", "firewall", "seapulse", "seal"]) {
    const el = document.querySelector(`#relay-node-${id}`);
    const info = relay.nodes[id];
    if (!el || !info) continue;
    el.classList.remove("is-idle", "is-active", "is-verified", "is-tampered", "is-blocked", "is-firewall-flash");
    if (id === "firewall" && firewallFlash) {
      el.classList.add("is-firewall-flash");
    } else {
      el.classList.add(`is-${info.status || "idle"}`);
    }
    const det = el.querySelector(".relay-node-detail");
    if (det) det.textContent = info.detail;
  }

  const linkMap = [
    ["#relay-link-12", "12", relay.nodes.concierge.status === "verified"],
    ["#relay-link-23", "23", relay.nodes.seapulse.status === "verified"],
    ["#relay-link-34", "34", relay.nodes.seal.status === "verified"],
  ];
  for (const [sel, key, done] of linkMap) {
    const el = document.querySelector(sel);
    if (!el) continue;
    el.classList.toggle("is-flowing", relay.activeLink === key);
    el.classList.toggle("is-done", done && relay.activeLink !== key);
  }
}

function renderMainTamperBanner() {
  const diffEl = document.querySelector("#main-tamper-diff");
  if (App.page.isTamperedEnvelopeActive() && diffEl) {
    diffEl.textContent = `Corrupted byte: ${agencyVisual.tamper.diffSummary || App.page.tamperedEnvelopeReason || "1-byte tamper"} · Envelope SHA-256 MISMATCH · ECDSA P-256 verify() = false`;
  }
}

function renderVaultAndAudit() {
  const vaultGrid = document.querySelector("#sly-vault-grid");
  const auditEl = document.querySelector("#firewall-audit-log");
  if (vaultGrid) {
    vaultGrid.textContent = "";
    const runtimeByokActive = Boolean(AssistantMount.engine && !AssistantMount.needsKey(AssistantMount.engine));
    const summary = App.page.vault.getMaskedSummary({ runtimeByokActive });
    for (const [key, val] of Object.entries(summary)) {
      const card = document.createElement("div");
      card.className = "vault-card";
      const k = document.createElement("div");
      k.className = "vault-k";
      k.textContent = key;
      const v = document.createElement("div");
      v.className = "vault-v";
      v.textContent = val;
      card.append(k, v);
      vaultGrid.append(card);
    }
  }

  if (auditEl) {
    const events = App.page.vault.getAuditTrail();
    if (!events.length) return;
    auditEl.textContent = "";
    for (const ev of events.slice(0, 6)) {
      const row = document.createElement("div");
      row.className = "audit-entry";
      row.textContent =
        `[${ev.timestamp_utc.slice(11, 19)} UTC] ${ev.action} -> ${ev.target_origin} | status=${ev.status || "sent"} | policy=${ev.policy} | confidential_bytes=${ev.confidential_bytes} (outbound_sly_bytes=${ev.outbound_sly_bytes}) | blocked=[${ev.blocked_fields.join(", ")}]`;
      auditEl.append(row);
    }
  }
}

export function isCurrentPeerBinding(expectedBinding, page = App.page) {
  if (!expectedBinding || !page) return false;
  const live = page.getPeerBinding();
  return (
    live.peerEpoch === expectedBinding.peerEpoch &&
    live.origin === expectedBinding.origin &&
    live.manifestSha256 === expectedBinding.manifestSha256
  );
}

export function isCurrentContext(expectedContext, page = App.page) {
  if (!expectedContext || !page) return true;
  if (
    expectedContext.contextRevision !== undefined &&
    expectedContext.contextRevision !== null &&
    expectedContext.contextRevision !== page.contextRevision
  ) {
    return false;
  }
  if (expectedContext.shipmentId !== undefined && expectedContext.shipmentId !== page.activeShipmentId) {
    return false;
  }
  if (expectedContext.cargoProfile !== undefined && expectedContext.cargoProfile !== page.activeCargoProfile) {
    return false;
  }
  return true;
}

export async function buildDeterministicFallbackBatch(chokepointIds) {
  const nowIso = new Date().toISOString();
  const snapshots = await Promise.all(
    chokepointIds.map(async (id) => {
      const body = buildFallbackChokepointSnapshot(id, nowIso);
      const digest = `sha256:${await sha256Hex(body)}`;
      return { ...body, snapshot_digest: digest };
    }),
  );
  const compBody = { ok: true, compared_at_utc: nowIso, chokepoint_ids: chokepointIds, snapshots };
  return {
    transport: "local_resilience_fallback",
    catalogCount: 0,
    result: { ...compBody, comparison_digest: `sha256:${await sha256Hex(compBody)}` },
  };
}

export async function discoverAndPinPeerManifest(
  originUrl,
  {
    page = App.page,
    fetchImpl = globalThis.fetch,
    expectedBinding = null,
    expectedContext = null,
    allowedPeers = ALLOWED_PEER_ORIGINS,
    allowLoopback = browserAllowsLoopback(),
  } = {},
) {
  const check = validatePeerOrigin(originUrl ?? DEFAULT_SEAPULSE_ORIGIN, { allowedPeers, allowLoopback });
  if (!check.ok) {
    throw new Error(`peer_origin_rejected: ${check.reason}`);
  }
  const cleanOrigin = check.origin;
  const initialBinding = expectedBinding || page.getPeerBinding();
  const reqContext = expectedContext || page.getContextSnapshot?.() || null;
  if (!isCurrentPeerBinding(initialBinding, page)) {
    return { ok: false, stale: true, origin: cleanOrigin, manifest: null, manifestSha256: null, binding: null };
  }
  if (!isCurrentContext(reqContext, page)) {
    return {
      ok: false,
      stale: true,
      reason: "context_changed_during_audit",
      origin: cleanOrigin,
      manifest: null,
      manifestSha256: null,
      binding: null,
    };
  }

  const manifestUrl = `${cleanOrigin}/agent-manifest.json`;
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), MANIFEST_FETCH_TIMEOUT_MS) : null;
  let res;
  try {
    res = await fetchImpl(manifestUrl, { mode: "cors", ...(controller ? { signal: controller.signal } : {}) });
  } catch (error) {
    if (!isCurrentPeerBinding(initialBinding, page)) {
      return { ok: false, stale: true, reason: "manifest_error", origin: cleanOrigin, manifest: null, manifestSha256: null, binding: null };
    }
    if (!isCurrentContext(reqContext, page)) {
      return { ok: false, stale: true, reason: "context_changed_during_audit", origin: cleanOrigin, manifest: null, manifestSha256: null, binding: null };
    }
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (!isCurrentPeerBinding(initialBinding, page)) {
    return { ok: false, stale: true, reason: "manifest_success", origin: cleanOrigin, manifest: null, manifestSha256: null, binding: null };
  }
  if (!isCurrentContext(reqContext, page)) {
    return { ok: false, stale: true, reason: "context_changed_during_audit", origin: cleanOrigin, manifest: null, manifestSha256: null, binding: null };
  }
  if (res.url) {
    const finalOrigin = new URL(res.url).origin.replace(/\/$/, "");
    if (finalOrigin !== cleanOrigin) {
      throw new Error(`Cross-origin manifest redirect blocked (${cleanOrigin} -> ${finalOrigin}).`);
    }
  }
  if (!res.ok) throw new Error(`Peer manifest at ${manifestUrl} returned HTTP ${res.status}`);

  const rawText = await res.text();
  if (!isCurrentPeerBinding(initialBinding, page)) {
    return { ok: false, stale: true, reason: "manifest_success", origin: cleanOrigin, manifest: null, manifestSha256: null, binding: null };
  }
  if (!isCurrentContext(reqContext, page)) {
    return { ok: false, stale: true, reason: "context_changed_during_audit", origin: cleanOrigin, manifest: null, manifestSha256: null, binding: null };
  }
  const manifest = JSON.parse(rawText);
  const hashHex = await sha256Hex(rawText);
  const sha = `sha256:${hashHex}`;

  if (!isCurrentPeerBinding(initialBinding, page)) {
    return { ok: false, stale: true, reason: "manifest_success", origin: cleanOrigin, manifest: null, manifestSha256: null, binding: null };
  }
  if (!isCurrentContext(reqContext, page)) {
    return { ok: false, stale: true, reason: "context_changed_during_audit", origin: cleanOrigin, manifest: null, manifestSha256: null, binding: null };
  }
  const setRes = page.setPeerOrigin(cleanOrigin, {
    manifest_sha256: sha,
    isManifestPin: true,
    allowedPeers,
    allowLoopback,
  });
  if (setRes && setRes.ok === false) {
    throw new Error(setRes.reason || "Peer origin update rejected.");
  }
  return { ok: true, stale: false, origin: cleanOrigin, manifest, manifestSha256: sha, binding: page.getPeerBinding() };
}

export async function executePostConsentPeerWorkflow({
  targetOrigin,
  config,
  outboundSlyData,
  initialBinding,
  expectedContext = null,
  page = App.page,
  fetchImpl = globalThis.fetch,
  bridgeExec,
  fallbackExec = buildDeterministicFallbackBatch,
  allowedPeers = ALLOWED_PEER_ORIGINS,
  allowLoopback = browserAllowsLoopback(),
  ui = {},
}) {
  const originCheck = validatePeerOrigin(targetOrigin, { allowedPeers, allowLoopback });
  if (!originCheck.ok) {
    return { ok: false, stale: false, phase: "peer_origin_rejected", field: "peer_origin", reason: originCheck.reason };
  }
  const validatedOrigin = originCheck.origin;

  let activeBinding = initialBinding;
  const reqContext = expectedContext || page.getContextSnapshot?.() || null;
  const isCurrent = () => isCurrentPeerBinding(activeBinding, page);
  const isCtxCurrent = () => isCurrentContext(reqContext, page);
  const isAlive = () => isCurrent() && isCtxCurrent();
  const staleContextResult = () => ({
    ok: false,
    stale: true,
    phase: "context_changed_during_audit",
    reason: "context_changed_during_audit",
  });
  const setStep = (step, mode) => { if (!isAlive()) return false; ui.setStepState?.(step, mode); return true; };
  const trace = (msg) => { if (!isAlive()) return false; ui.appendTrace?.(msg); return true; };
  const setStatus = (cls, text) => { if (!isAlive()) return false; ui.setTransportStatus?.(cls, text); return true; };

  if (!isCurrent()) return { ok: false, stale: true, phase: "pre_pin" };
  if (!isCtxCurrent()) return staleContextResult();
  setStep("pin", "active");
  let pinned = null;
  try {
    pinned = await discoverAndPinPeerManifest(validatedOrigin, {
      page,
      fetchImpl,
      expectedBinding: activeBinding,
      expectedContext: reqContext,
      allowedPeers,
      allowLoopback,
    });
    if (pinned.stale) {
      return {
        ok: false,
        stale: true,
        phase: pinned.reason || "manifest_stale",
        ...(pinned.reason === "context_changed_during_audit" ? { reason: "context_changed_during_audit" } : {}),
      };
    }
    activeBinding = pinned.binding;
    if (!isCurrent()) return { ok: false, stale: true, phase: "manifest_post_pin" };
    if (!isCtxCurrent()) return staleContextResult();
    setStep("pin", "done");
    trace(`[Manifest Pin] Fetched and pinned ${pinned.origin}/agent-manifest.json (${formatManifestFingerprint(pinned.manifestSha256)}, peerEpoch=${activeBinding.peerEpoch}).`);
  } catch (error) {
    if (!isCurrent()) return { ok: false, stale: true, phase: "manifest_error" };
    if (!isCtxCurrent()) return staleContextResult();
    setStep("pin", "done");
    pinned = { origin: activeBinding.origin, manifest: null, manifestSha256: activeBinding.manifestSha256 };
    trace(`[Manifest Pin] Peer origin ${validatedOrigin} unreachable after approval (${error.message}); using exact WMO deterministic fallback.`);
  }

  if (!isCurrent()) return { ok: false, stale: true, phase: "pre_bridge" };
  if (!isCtxCurrent()) return staleContextResult();
  setStep("bridge", "active");
  trace(`[Action Bridge] Opening sandboxed iframe Action Bridge (nsdeploy-actions-v1) on ${pinned.origin}…`);

  let bridgeOutcome;
  try {
    if (pinned.manifest && typeof bridgeExec === "function") {
      bridgeOutcome = await bridgeExec(pinned.origin, pinned.manifest, config.chokepoints, outboundSlyData);
    } else {
      bridgeOutcome = await fallbackExec(config.chokepoints);
    }
  } catch (error) {
    if (!isCurrent()) return { ok: false, stale: true, phase: "bridge_error" };
    if (!isCtxCurrent()) return staleContextResult();
    trace(`[Action Bridge] Handshake fallback (${error.message}); applying exact WMO deterministic fallback.`);
    bridgeOutcome = await fallbackExec(config.chokepoints);
  }

  if (!isCurrent()) return { ok: false, stale: true, phase: "bridge_success" };
  if (!isCtxCurrent()) return staleContextResult();

  let batchCheck = await verifyTelemetryComparisonBatch(bridgeOutcome.result);
  if (!isCurrent()) return { ok: false, stale: true, phase: "verify_batch" };
  if (!isCtxCurrent()) return staleContextResult();

  let integrityWarning = false;
  if (!batchCheck.valid) {
    integrityWarning = true;
    trace(`[Integrity Guard] WARNING: ${batchCheck.reason} Rejected untrusted peer batch; falling back to exact WMO deterministic baseline.`);
    bridgeOutcome = await fallbackExec(config.chokepoints);
    if (!isCurrent()) return { ok: false, stale: true, phase: "fallback_after_integrity" };
    if (!isCtxCurrent()) return staleContextResult();
    batchCheck = await verifyTelemetryComparisonBatch(bridgeOutcome.result);
    if (!isCurrent()) return { ok: false, stale: true, phase: "verify_fallback" };
    if (!isCtxCurrent()) return staleContextResult();
  }

  const verifiedSnapshots = batchCheck.verified_snapshots;
  const ingestRes = page.ingestPeerTelemetry(verifiedSnapshots, {
    expected_peer_epoch: activeBinding.peerEpoch,
    expected_peer_origin: activeBinding.origin,
    expected_peer_manifest_sha256: activeBinding.manifestSha256,
    expected_context_revision: reqContext?.contextRevision,
    last_sync_mode: integrityWarning ? "integrity_fallback" : bridgeOutcome.transport,
    last_comparison_digest: bridgeOutcome.result.comparison_digest,
    last_comparison_digest_verified: batchCheck.valid,
  });
  if (ingestRes && ingestRes.ok === false) {
    return { ok: false, stale: Boolean(ingestRes.stale), phase: ingestRes.reason === "context_changed_during_audit" ? "context_changed_during_audit" : "ingest_rejected", reason: ingestRes.reason };
  }
  if (!isCurrent()) return { ok: false, stale: true, phase: "post_ingest" };
  if (!isCtxCurrent()) return staleContextResult();

  setStep("bridge", "done");
  const totalCount = verifiedSnapshots.length;
  const liveCount = verifiedSnapshots.filter((s) => s.source === "open_meteo_live").length;
  const fallbackCount = Math.max(0, totalCount - liveCount);
  const isAllLive =
    !integrityWarning &&
    bridgeOutcome.transport === "cross_origin_action_bridge" &&
    liveCount === totalCount &&
    liveCount > 0;
  const isMixedTelemetry =
    !integrityWarning &&
    bridgeOutcome.transport === "cross_origin_action_bridge" &&
    liveCount > 0 &&
    fallbackCount > 0;
  const isLiveTelemetry = isAllLive || isMixedTelemetry;
  setStatus(
    `status-badge ${isLiveTelemetry ? "status-live" : "status-warn"}`,
    integrityWarning
      ? "Integrity warning — rejected tampered batch"
      : isMixedTelemetry
        ? `Bridge Verified · ${liveCount}/${totalCount} Live · ${fallbackCount}/${totalCount} WMO Fallback`
        : isAllLive
          ? `Bridge Verified · ${liveCount}/${totalCount} Live SHA-256`
          : `${totalCount}/${totalCount} WMO Fallback SHA-256`,
  );
  trace(`[Action Bridge] Verified ${totalCount}/${totalCount} snapshot SHA-256 digests + outer comparison_digest via ${bridgeOutcome.transport} (live=${liveCount}, fallback=${fallbackCount}); state_version v${page.stateVersion}.`);

  if (!isCtxCurrent()) return staleContextResult();
  setStep("physics", "active");
  const recommendedChoice = page.currentComparison.all_routes_unsafe ? null : page.currentComparison.recommended_choice;
  if (!recommendedChoice) {
    setStep("physics", "blocked");
    trace("[Physics Engine] NO SAFE ROUTE: Both corridors breach cold-chain thermal budget.");
    return { ok: false, stale: false, phase: "no_safe_route" };
  }

  const telemetrySourcePhrase = isMixedTelemetry
    ? `mixed SeaPulse telemetry (${liveCount}/${totalCount} Live · ${fallbackCount}/${totalCount} WMO Fallback)`
    : isAllLive
      ? "live SeaPulse telemetry"
      : "deterministic WMO fallback telemetry";
  const resolvedNote =
    typeof config.buildNote === "function"
      ? config.buildNote({
          liveCount,
          fallbackCount,
          totalCount,
          transport: bridgeOutcome.transport,
          integrityWarning,
          isLiveTelemetry,
          isMixedTelemetry,
          telemetrySourcePhrase,
        })
      : config.note ||
        `${config.label || "Corridor audit"} for ${config.shipment_id} verified via ${telemetrySourcePhrase}.`;

  if (!isCtxCurrent()) return staleContextResult();
  const staged = page.stageRerouteDraft({
    shipment_id: config.shipment_id,
    lane_id: config.lane_id,
    cargo_profile: config.cargo_profile,
    ...(config.custom_thermal_budget_hours !== undefined && config.custom_thermal_budget_hours !== null
      ? { custom_thermal_budget_hours: config.custom_thermal_budget_hours }
      : {}),
    selected_corridor: recommendedChoice,
    dispatcher_note: resolvedNote,
  });
  if (!staged.ok) return { ok: false, stale: false, phase: "stage_failed", reason: staged.reason };

  setStep("physics", "done");
  setStep("seal", "active");
  ui.onStaged?.(staged, {
    liveCount,
    fallbackCount,
    totalCount,
    isFallback: !isLiveTelemetry,
    isMixed: isMixedTelemetry,
    transport: bridgeOutcome.transport,
    manifestSha: activeBinding.manifestSha256,
  });
  return {
    ok: true,
    stale: false,
    staged,
    liveCount,
    fallbackCount,
    totalCount,
    isFallback: !isLiveTelemetry,
    isMixed: isMixedTelemetry,
    transport: bridgeOutcome.transport,
  };
}

function initVeriRouteUI() {
  const peerOriginInput = document.querySelector("#peer-origin-input");
  const peerOriginDisplay = document.querySelector("#peer-origin-display");
  const peerOriginLink = document.querySelector("#peer-origin-link");
  const peerManifestHashEl = document.querySelector("#peer-manifest-hash");
  const peerTransportStatusEl = document.querySelector("#peer-transport-status");
  const stateVersionBadge = document.querySelector("#state-version-badge");
  const topbarLivePill = document.querySelector("#topbar-live-pill");
  const btnTopbarProofs = document.querySelector("#btn-topbar-proofs");

  const instantForm = document.querySelector("#instant-agent-form");
  const instantInput = document.querySelector("#instant-agent-input");

  const selectShipment = document.querySelector("#select-shipment");
  const selectCargo = document.querySelector("#select-cargo");
  const sliderThermal = document.querySelector("#slider-thermal-budget");
  const readoutThermal = document.querySelector("#readout-thermal-budget");
  const sliderVlsfo = document.querySelector("#slider-vlsfo-price");
  const readoutVlsfo = document.querySelector("#readout-vlsfo-price");
  const btnModeLive = document.querySelector("#btn-mode-live");
  const btnModeSurge = document.querySelector("#btn-mode-surge");
  const surgeActiveBadge = document.querySelector("#surge-active-badge");
  const previewIndicator = document.querySelector("#whatif-preview-indicator");

  const workflowStage = document.querySelector("#live-workflow-stage");
  const consentCard = document.querySelector("#consent-card-slot");
  const consentTitle = document.querySelector("#consent-card-title");
  const consentOriginPill = document.querySelector("#consent-origin-pill");
  const consentManifestSha = document.querySelector("#consent-manifest-sha");
  const consentRequestPreview = document.querySelector("#consent-request-preview");
  const consentBlockedList = document.querySelector("#consent-blocked-list");
  const refusalBanner = document.querySelector("#refusal-banner");
  const refusalBannerText = document.querySelector("#refusal-banner-text");
  const agentReplyCard = document.querySelector("#agent-reply-card");
  const agentReplyTag = document.querySelector("#agent-reply-tag");
  const agentReplyHeadline = document.querySelector("#agent-reply-headline");
  const agentReplyBody = document.querySelector("#agent-reply-body");
  const btnAgentSyncNow = document.querySelector("#btn-agent-sync-now");
  const traceList = document.querySelector("#protocol-trace-list");

  const trustPillPreconsent = document.querySelector("#trust-pill-preconsent");
  const trustPillSeapulse = document.querySelector("#trust-pill-seapulse");
  const trustPillCrypto = document.querySelector("#trust-pill-crypto");
  const btnToggleProofDrawer = document.querySelector("#btn-toggle-proof-drawer");
  const proofAuditDrawer = document.querySelector("#proof-audit-drawer");

  const draftStatus = document.querySelector("#staged-draft-status");
  const sealedInlineBanner = document.querySelector("#sealed-inline-banner");
  const sealedInlineText = document.querySelector("#sealed-inline-text");
  const receiptStandbyCard = document.querySelector("#receipt-standby-card");
  const standbyKeyIdEl = document.querySelector("#standby-key-id");
  const receiptPanel = document.querySelector("#receipt-panel");
  const receiptIdEl = document.querySelector("#receipt-advisory-id");
  const receiptVerifyBadge = document.querySelector("#receipt-verify-badge");
  const receiptVerifyReason = document.querySelector("#receipt-verify-reason");
  const receiptMetaDl = document.querySelector("#receipt-meta-dl");
  const receiptJsonPre = document.querySelector("#receipt-json-pre");
  const btnRestoreReceipt = document.querySelector("#btn-restore-receipt");
  const advisoryFormFeedback = document.querySelector("#advisory-form-feedback");
  const advisoryCorridorSelect = document.querySelector("#advisory-corridor-select");
  const advisoryRationaleInput = document.querySelector("#advisory-rationale");
  const mirrorStateSummary = document.querySelector("#mirror-state-summary");

  if (!selectShipment || !selectCargo) return;

  void App.page
    .getTrustedPublicKeyInfo()
    .then((info) => { if (standbyKeyIdEl) standbyKeyIdEl.textContent = info.key_id; })
    .catch(() => { if (standbyKeyIdEl) standbyKeyIdEl.textContent = "Web Crypto P-256 ready"; });

  const initialPeer = detectDefaultPeerOrigin();
  App.page.setPeerOrigin(initialPeer, {
    silentInit: true,
    allowedPeers: ALLOWED_PEER_ORIGINS,
    allowLoopback: isLoopbackHost(window.location.hostname),
  });
  if (peerOriginInput) peerOriginInput.value = initialPeer;
  if (peerOriginDisplay) peerOriginDisplay.textContent = initialPeer;
  if (peerOriginLink) peerOriginLink.href = `${initialPeer}/`;

  const initialState = App.page.getState();
  const SHIPMENT_LABELS = {
    "VR-BIO-2027-01": "Shanghai → Rotterdam · Asia–Europe",
    "VR-CRYO-2027-02": "Rotterdam → New York · Transatlantic",
  };
  for (const s of initialState.shipments) {
    const opt = document.createElement("option");
    opt.value = s.shipment_id;
    opt.textContent = SHIPMENT_LABELS[s.shipment_id] || s.shipment_id;
    selectShipment.append(opt);
  }
  const CARGO_SHORT_LABELS = {
    biologics_2c_8c: "Biologics (2°C–8°C)",
    mrna_cryo_neg70c: "Cryo mRNA (-70°C)",
    fresh_perishables_0c_4c: "Perishables (0°C–4°C)",
  };
  for (const c of initialState.cargo_profiles) {
    const opt = document.createElement("option");
    opt.value = c.id;
    opt.textContent = CARGO_SHORT_LABELS[c.id] || c.label;
    selectCargo.append(opt);
  }

  let displayedReceipt = null;
  let originalSealedReceipt = null;
  let lastRenderedAdvisoryKey = null;
  let lastAdvisorySyncKey = null;
  let userEditedRationale = false;
  let pendingConsentResolve = null;
  let pendingConsentAuditEvent = null;
  let traceInitialized = false;
  let previewRafId = null;
  let sliderDirty = false;

  advisoryRationaleInput?.addEventListener("input", () => {
    userEditedRationale = true;
  });

  advisoryCorridorSelect?.addEventListener("change", () => {
    setAdvisoryFeedback("");
    userEditedRationale = false;
    if (advisoryRationaleInput && App.page.currentComparison) {
      advisoryRationaleInput.value = buildCorridorRationale(
        App.page.currentComparison,
        advisoryCorridorSelect.value,
      );
    }
  });

  function setProofDrawerOpen(open, { scroll = false } = {}) {
    if (!proofAuditDrawer || !btnToggleProofDrawer) return;
    proofAuditDrawer.hidden = !open;
    btnToggleProofDrawer.setAttribute("aria-expanded", String(open));
    btnTopbarProofs?.setAttribute("aria-expanded", String(open));
    btnToggleProofDrawer.textContent = open
      ? "Hide Cryptographic Proof & 1-Byte Tamper Test ▴"
      : "Inspect Cryptographic Proof & 1-Byte Tamper Test ▾";
    if (btnTopbarProofs) {
      btnTopbarProofs.textContent = open ? "Protocol & Proofs ▴" : "Protocol & Proofs ▾";
    }
    if (open && scroll) {
      proofAuditDrawer.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  btnToggleProofDrawer?.addEventListener("click", () => setProofDrawerOpen(Boolean(proofAuditDrawer?.hidden)));
  btnTopbarProofs?.addEventListener("click", () => setProofDrawerOpen(Boolean(proofAuditDrawer?.hidden), { scroll: true }));
  document.querySelector("#btn-open-proof-from-banner")?.addEventListener("click", () => setProofDrawerOpen(true, { scroll: true }));

  function setJourneyStep(stepKey, mode) {
    const el = document.querySelector(`.journey-step[data-journey="${stepKey}"]`);
    if (!el) return;
    el.classList.remove("is-active", "is-done", "is-blocked");
    if (mode) el.classList.add(`is-${mode}`);
  }

  function mapStepToJourney(stepKey, mode) {
    if (stepKey === "consent" || stepKey === "pin" || stepKey === "bridge") {
      if (mode === "blocked") {
        setJourneyStep("ask", "blocked");
      } else if (stepKey === "bridge" && mode === "done") {
        setJourneyStep("ask", "done");
        setJourneyStep("sync", "done");
        setJourneyStep("seal", "active");
      } else {
        setJourneyStep("ask", "done");
        setJourneyStep("sync", "active");
      }
    } else if (stepKey === "physics") {
      setJourneyStep("ask", "done");
      setJourneyStep("sync", mode === "blocked" ? "blocked" : "done");
      setJourneyStep("seal", mode === "blocked" ? "blocked" : "active");
    } else if (stepKey === "seal") {
      if (mode === "done") {
        setJourneyStep("ask", "done");
        setJourneyStep("sync", "done");
        setJourneyStep("seal", "done");
      } else if (mode === "active") {
        setJourneyStep("seal", "active");
      }
    }
  }

  function syncWorkflowStageVisibility() {
    if (!workflowStage) return;
    const anyVisible = Boolean(
      (consentCard && !consentCard.hidden) ||
      (refusalBanner && !refusalBanner.hidden) ||
      (agentReplyCard && !agentReplyCard.hidden),
    );
    workflowStage.hidden = !anyVisible;
  }

  function showRefusalBanner(message) {
    if (!refusalBanner) return;
    if (refusalBannerText) refusalBannerText.textContent = message;
    else refusalBanner.textContent = message;
    refusalBanner.hidden = false;
    syncWorkflowStageVisibility();
  }

  function dismissFloatingWorkflowOverlays() {
    if (refusalBanner) refusalBanner.hidden = true;
    if (agentReplyCard) agentReplyCard.hidden = true;
    syncWorkflowStageVisibility();
  }

  document.querySelector("#btn-dismiss-refusal")?.addEventListener("click", () => {
    if (refusalBanner) refusalBanner.hidden = true;
    syncWorkflowStageVisibility();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (document.querySelector("dialog[open]")) return;
    const refusalOpen = Boolean(refusalBanner && !refusalBanner.hidden);
    const replyOpen = Boolean(agentReplyCard && !agentReplyCard.hidden);
    if (refusalOpen || replyOpen) {
      dismissFloatingWorkflowOverlays();
    }
  });

  function cancelPendingConsent(reason = "cancelled") {
    if (consentCard) consentCard.hidden = true;
    syncWorkflowStageVisibility();
    const ev = pendingConsentAuditEvent;
    pendingConsentAuditEvent = null;
    if (ev && ev.status === "pending_consent") {
      App.page.vault.setAuditEventStatus(ev, reason);
      renderVaultAndAudit();
    }
    const res = pendingConsentResolve;
    pendingConsentResolve = null;
    if (res) res(reason);
  }

  function appendTrace(message) {
    if (!traceList) return;
    if (!traceInitialized) {
      traceList.textContent = "";
      traceInitialized = true;
    }
    const safeMsg = App.page.vault.redact(message);
    const li = document.createElement("li");
    li.textContent = `[${new Date().toISOString().slice(11, 19)} UTC] ${safeMsg}`;
    traceList.append(li);
  }

  async function renderReceipt(receipt, verification = null) {
    if (!receiptPanel || !receipt) return;
    displayedReceipt = receipt;
    const trustedJwk = await App.page.getTrustedPublicJwk();
    const ver = verification || (await verifyAdvisoryReceipt(receipt, trustedJwk));
    if (receiptStandbyCard) receiptStandbyCard.hidden = true;
    receiptPanel.hidden = false;
    receiptPanel.classList.toggle("is-tampered", !ver.valid);
    if (receiptIdEl) receiptIdEl.textContent = receipt.payload?.advisory_id || "Advisory Receipt";
    if (receiptVerifyBadge) {
      receiptVerifyBadge.textContent = ver.valid ? "VERIFIED: ECDSA P-256 + SHA-256" : "TAMPER DETECTED: INVALID";
      receiptVerifyBadge.className = `verify-badge ${ver.valid ? "verify-ok" : "verify-fail"}`;
    }
    if (receiptVerifyReason) receiptVerifyReason.textContent = ver.reason;
    if (trustPillCrypto) {
      trustPillCrypto.className = `trust-item ${ver.valid ? "trust-item-ok" : "trust-item-warn"}`;
      trustPillCrypto.textContent = "";
      const icon = document.createElement("span");
      icon.className = ver.valid ? "trust-check" : "trust-item-warn";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = ver.valid ? "✓" : "✕";
      trustPillCrypto.append(icon, ver.valid ? " ECDSA P-256 Sealed" : " Tamper Detected");
    }
    if (receiptMetaDl) {
      receiptMetaDl.textContent = "";
      const rm = receipt.payload?.route_metrics;
      const distText = typeof rm?.distance_nm === "number" ? `${rm.distance_nm.toLocaleString("en-US")} nm` : "—";
      const rows = [
        ["Algorithm", receipt.algorithm],
        ["Schema", receipt.schema],
        ["Key ID", `${receipt.key_id} (Issuer Key Pinned)`],
        ["Signed At (UTC)", receipt.signed_at_utc],
        ["Bound State Version", `v${receipt.payload?.bound_state_version}`],
        ["Chosen Corridor", `${receipt.payload?.chosen_label} (${distText} · VLSFO $${rm?.fuel_cost_usd?.toLocaleString("en-US") ?? "—"})`],
        ["Envelope SHA-256", receipt.envelope_digest],
        ["Payload SHA-256", receipt.payload_digest],
        ["Computed Payload", ver.computed_digest || "—", !ver.valid],
        ["ECDSA Signature", `${String(receipt.signature_b64u).slice(0, 42)}…`],
        ["sly_data Excluded", (receipt.payload?.sly_data_isolation?.private_fields_excluded || []).join(", ")],
      ];
      for (const [k, v, mismatch] of rows) {
        const dt = document.createElement("dt");
        dt.textContent = k;
        const dd = document.createElement("dd");
        dd.textContent = String(v);
        if (mismatch) dd.className = "hash-mismatch";
        receiptMetaDl.append(dt, dd);
      }
    }
    if (receiptJsonPre) receiptJsonPre.textContent = JSON.stringify(receipt, null, 2);
  }

  let inlineErrorMessage = "";

  function setAdvisoryFeedback(message = "") {
    inlineErrorMessage = String(message || "").trim();
    if (advisoryFormFeedback) advisoryFormFeedback.textContent = inlineErrorMessage;
    if (draftStatus) {
      if (inlineErrorMessage) {
        draftStatus.textContent = inlineErrorMessage;
        draftStatus.title = inlineErrorMessage;
        draftStatus.classList.add("is-error");
      } else {
        draftStatus.classList.remove("is-error");
        draftStatus.title = "";
      }
    }
  }

  function syncUI(state) {
    sliderDirty = false;
    if (previewIndicator) previewIndicator.hidden = true;
    if (stateVersionBadge) stateVersionBadge.textContent = `v${state.state_version}`;
    selectShipment.value = state.active_shipment_id;
    selectCargo.value = state.active_cargo_profile;

    const budgetVal = Math.max(200, Math.min(1200, state.custom_thermal_budget_hours));
    if (sliderThermal) sliderThermal.value = String(budgetVal);
    if (readoutThermal) readoutThermal.textContent = `${state.custom_thermal_budget_hours} h`;

    const vlsfoVal = state.vlsfo_price_usd_per_mt || VLSFO_PRICE_USD_PER_MT;
    if (sliderVlsfo) sliderVlsfo.value = String(Math.max(450, Math.min(900, vlsfoVal)));
    if (readoutVlsfo) readoutVlsfo.textContent = `$${vlsfoVal}/MT`;

    const stressCfg = getLaneStressUiConfig(state.active_lane_id);
    const isSurge = state.hazard_stress_mode === stressCfg.stressMode;
    if (btnModeSurge) btnModeSurge.textContent = stressCfg.buttonLabel;
    btnModeLive?.classList.toggle("is-active", !isSurge);
    btnModeLive?.setAttribute("aria-pressed", String(!isSurge));
    btnModeSurge?.classList.toggle("is-active", isSurge);
    btnModeSurge?.setAttribute("aria-pressed", String(isSurge));
    if (surgeActiveBadge) {
      surgeActiveBadge.textContent = stressCfg.badgeText;
      surgeActiveBadge.hidden = !isSurge;
    }

    const fullPhysicsSummary = document.querySelector("#full-physics-summary");
    if (fullPhysicsSummary) {
      fullPhysicsSummary.textContent = formatPhysicsBreakdownSummary(state.active_lane_id);
    }

    const cleanOrigin = state.peer_oracle.page_url.replace(/\/$/, "");
    if (peerOriginDisplay) peerOriginDisplay.textContent = cleanOrigin;
    if (peerOriginLink) peerOriginLink.href = state.peer_oracle.page_url;
    if (peerManifestHashEl) peerManifestHashEl.textContent = formatManifestFingerprint(state.peer_oracle.manifest_sha256);

    const { laneChanged } = syncRelayStateForLane(state);
    const lane = TRADE_LANES[state.active_lane_id];
    const ids = [...new Set([...lane.primary.chokepointIds, ...lane.resilient.chokepointIds])];
    const verified = ids.filter((id) => App.page.telemetryById[id]?.digest_verified).length;
    const liveCount = ids.filter((id) => App.page.telemetryById[id]?.source === "open_meteo_live").length;
    const fallbackCount = Math.max(0, verified - liveCount);
    const laneFullyVerified = ids.length > 0 && verified === ids.length;
    const { isLocalReplay: effectiveReplay } = getEffectiveTelemetryMap(state.active_lane_id);
    const activeAdvSummary = state.latest_advisory;
    const isCurrentSealed = Boolean(activeAdvSummary && activeAdvSummary.shipment_id === state.active_shipment_id && activeAdvSummary.is_current);
    const isTamperedHere = Boolean(App.page.isTamperedEnvelopeActive());

    // Clear stale validation errors whenever lane changes or the blocking condition resolves
    if (
      inlineErrorMessage &&
      (laneChanged ||
        (!isTamperedHere && /tamper/i.test(inlineErrorMessage)) ||
        (!state.current_comparison?.all_routes_unsafe && /no_safe_route|excursion|breach/i.test(inlineErrorMessage)))
    ) {
      setAdvisoryFeedback("");
    }

    if (topbarLivePill) {
      if (isTamperedHere) {
        topbarLivePill.textContent = "Tamper Blocked";
        topbarLivePill.className = "pill pill-status-tampered";
      } else if (isCurrentSealed) {
        topbarLivePill.textContent = "P-256 Sealed";
        topbarLivePill.className = "pill pill-status-sealed";
      } else if (laneFullyVerified) {
        topbarLivePill.textContent = formatTelemetrySyncLabel({ verified, total: ids.length, liveCount, fallbackCount });
        topbarLivePill.className = liveCount > 0 ? "pill pill-status-verified" : "pill pill-status-idle";
      } else if (verified > 0) {
        topbarLivePill.textContent = formatTelemetrySyncLabel({ verified, total: ids.length, liveCount, fallbackCount });
        topbarLivePill.className = "pill pill-status-idle";
      } else if (effectiveReplay && agencyVisual.relay.auditMode !== "presync") {
        topbarLivePill.textContent = "Local Replay · 0 calls";
        topbarLivePill.className = "pill pill-status-idle";
      } else {
        topbarLivePill.textContent = "SeaPulse Idle · 0 calls";
        topbarLivePill.className = "pill pill-status-idle";
      }
    }

    function setTrustItem(el, ok, label) {
      if (!el) return;
      el.className = `trust-item ${ok ? "trust-item-ok" : "trust-item-neutral"}`;
      el.textContent = "";
      const icon = document.createElement("span");
      icon.className = ok ? "trust-check" : "trust-dot";
      icon.setAttribute("aria-hidden", "true");
      if (ok) icon.textContent = "✓";
      el.append(icon, ` ${label}`);
    }

    setTrustItem(trustPillPreconsent, true, verified > 0 ? "Consent-Gated Sync" : "0 Pre-Consent Calls");
    setTrustItem(
      trustPillSeapulse,
      laneFullyVerified,
      laneFullyVerified
        ? liveCount > 0 && fallbackCount > 0
          ? `${liveCount}/${ids.length} Live · ${fallbackCount}/${ids.length} WMO Fallback`
          : liveCount > 0
            ? `${liveCount}/${ids.length} Live SHA-256`
            : `${verified}/${ids.length} WMO Fallback SHA-256`
        : verified > 0
          ? `${verified}/${ids.length} Partial (Audit Needed)`
          : effectiveReplay && agencyVisual.relay.auditMode !== "presync"
            ? "Local Replay (0 Calls)"
            : "SeaPulse Standby",
    );
    if (trustPillCrypto && !receiptPanel?.classList.contains("is-tampered") && !isTamperedHere) {
      setTrustItem(trustPillCrypto, isCurrentSealed, isCurrentSealed ? "ECDSA P-256 Sealed" : "ECDSA P-256 Ready");
    }

    const advisorySyncKey = [
      state.active_shipment_id,
      state.active_lane_id,
      state.active_cargo_profile,
      state.custom_thermal_budget_hours,
      vlsfoVal,
      state.hazard_stress_mode,
      state.peer_oracle.last_comparison_digest || "",
      verified,
      liveCount,
    ].join("|");
    if (advisoryCorridorSelect && state.current_comparison) {
      const p = state.current_comparison.primary;
      const r = state.current_comparison.resilient;
      advisoryCorridorSelect.options[0].textContent =
        r.thermal_status === "EXCURSION_RISK"
          ? `${r.short_label} · Resilient (EXCURSION RISK)`
          : `${r.short_label} · Resilient`;
      advisoryCorridorSelect.options[1].textContent =
        p.thermal_status === "EXCURSION_RISK"
          ? `${p.short_label} · Primary (EXCURSION RISK)`
          : `${p.short_label} · Primary`;
    }
    if (advisorySyncKey !== lastAdvisorySyncKey && state.current_comparison) {
      lastAdvisorySyncKey = advisorySyncKey;
      userEditedRationale = false;
      const defaultCorridor =
        state.current_comparison.recommended_choice === "primary" ? "primary" : "resilient";
      if (advisoryCorridorSelect) {
        advisoryCorridorSelect.value = defaultCorridor;
      }
      if (advisoryRationaleInput) {
        advisoryRationaleInput.value = buildCorridorRationale(
          state.current_comparison,
          advisoryCorridorSelect?.value || defaultCorridor,
        );
      }
    }

    for (const sealBtn of [
      document.querySelector("#btn-review-seal-top"),
      document.querySelector("#btn-review-seal"),
      document.querySelector("#btn-jump-to-seal"),
    ]) {
      if (!sealBtn) continue;
      sealBtn.disabled = isTamperedHere;
      sealBtn.setAttribute("aria-disabled", String(isTamperedHere));
      sealBtn.title = isTamperedHere ? "Restore the verified envelope before sealing." : "";
    }

    const auditedNow = isLaneAudited(state);
    if (draftStatus) {
      const statusText = formatDraftStatusLine({
        state,
        isTamperedHere,
        isCurrentSealed,
        activeAdvSummary,
        auditedNow,
        inlineErrorMessage,
      });
      draftStatus.textContent = statusText;
      if (inlineErrorMessage) {
        draftStatus.title = inlineErrorMessage;
        draftStatus.classList.add("is-error");
      } else {
        draftStatus.classList.remove("is-error");
        draftStatus.title = "";
      }
    }

    if (mirrorStateSummary && state.current_comparison) {
      const syncText = laneFullyVerified
        ? liveCount > 0 && fallbackCount > 0
          ? `${liveCount}/${ids.length} Live · ${fallbackCount}/${ids.length} WMO Fallback`
          : liveCount > 0
            ? `SeaPulse ${liveCount}/${ids.length} SHA-256`
            : `WMO Fallback ${verified}/${ids.length} SHA-256`
        : verified > 0
          ? `SeaPulse ${verified}/${ids.length} Partial`
          : "SeaPulse Idle";
      const receiptText = isCurrentSealed
        ? `Sealed (${activeAdvSummary.advisory_id})`
        : state.staged_draft
          ? `Draft ${state.staged_draft.draft_id}`
          : "Standby";
      mirrorStateSummary.textContent = `State v${state.state_version} · ${state.active_shipment_id} · ${state.current_comparison.recommended_label} · $${vlsfoVal}/MT · ${syncText} · ${receiptText}`;
    }

    const activeRec = App.page.getActiveShipmentAdvisory(state.active_shipment_id);
    if (activeRec && isCurrentSealed) {
      const key = `${state.active_shipment_id}:${activeRec.advisory_id}:${activeRec.receipt?.envelope_digest || ""}`;
      if (key !== lastRenderedAdvisoryKey) {
        lastRenderedAdvisoryKey = key;
        originalSealedReceipt = structuredClone(activeRec.receipt);
        if (btnRestoreReceipt) btnRestoreReceipt.hidden = true;
        mapStepToJourney("seal", "done");
        agencyVisual.relay = transitionRelayState(agencyVisual.relay, {
          type: "RELAY_SEALED",
          localReplay: false,
          advisoryId: activeRec.advisory_id,
        });
        agencyVisual.lastRelaySealed = true;
        if (sealedInlineBanner && sealedInlineText) {
          sealedInlineText.textContent = `SEALED ${activeRec.advisory_id} · P-256 VERIFIED`;
        }
        const sealedInlineSub = document.querySelector("#sealed-inline-sub");
        if (sealedInlineSub && activeRec.receipt?.payload) {
          const pld = activeRec.receipt.payload;
          sealedInlineSub.textContent = `${pld.chosen_label || "Verified Corridor"} · State v${pld.bound_state_version} · 0 B private sly_data embedded`;
        }
        void renderReceipt(activeRec.receipt, activeRec.verification);
      }
    } else {
      lastRenderedAdvisoryKey = null;
      originalSealedReceipt = null;
      displayedReceipt = null;
      if (receiptPanel) {
        receiptPanel.hidden = true;
        receiptPanel.classList.remove("is-tampered");
      }
      if (btnRestoreReceipt) btnRestoreReceipt.hidden = true;
      if (receiptStandbyCard) receiptStandbyCard.hidden = false;
    }

    const effComp = getEffectiveComparison(state);
    if (auditedNow && effComp && (effComp.recommended_choice === "primary" || effComp.recommended_choice === "resilient")) {
      const nextTrack = effComp.recommended_choice;
      if (!laneChanged && agencyVisual.activeVesselTrack !== nextTrack && !agencyVisual.sweepInProgress) {
        triggerVesselRerouteTransition(nextTrack, { animateDraw: nextTrack === "resilient" });
      } else {
        agencyVisual.activeVesselTrack = nextTrack;
      }
    } else {
      agencyVisual.activeVesselTrack = "primary";
    }

    renderRelayStrip();
    renderMainTamperBanner();
    renderSvgMap(state);
    renderTelemetryStrip(state);
    renderDecisionMetrics(effComp, { state });
    renderVaultAndAudit();
  }

  AssistantMount.onRuntimeStateChange = () => renderVaultAndAudit();
  App.page.subscribe(syncUI);
  syncUI(initialState);

  // PURE rAF SLIDER PREVIEW (zero stateVersion bump, zero SVG rebuild, zero network calls!)
  function scheduleSliderPreview() {
    sliderDirty = true;
    if (previewRafId !== null) return;
    previewRafId = requestAnimationFrame(() => {
      previewRafId = null;
      const budget = Number(sliderThermal?.value || App.page.customThermalBudgetHours);
      const vlsfo = Number(sliderVlsfo?.value || App.page.vlsfoPriceUsdPerMt);
      if (readoutThermal) readoutThermal.textContent = `${budget} h`;
      if (readoutVlsfo) readoutVlsfo.textContent = `$${vlsfo}/MT`;
      const { map: teleMap } = getEffectiveTelemetryMap(App.page.activeLaneId);
      const previewComp = previewCorridorWhatIf({
        laneId: App.page.activeLaneId,
        cargoProfileId: App.page.activeCargoProfile,
        telemetryById: teleMap,
        customThermalBudgetHours: budget,
        vlsfoPriceUsdPerMt: vlsfo,
        hazardStressMode: App.page.hazardStressMode,
      });
      if (previewComp.ok) {
        renderDecisionMetrics(previewComp, { forceAuditedView: true });
        updateMapCorridorEmphasis(previewComp.recommended_choice);
        if (previewIndicator) {
          previewIndicator.textContent = `Preview · state v${App.page.stateVersion} unchanged`;
          previewIndicator.hidden = false;
        }
      }
    });
  }

  function commitSliderValues({ force = false } = {}) {
    if (previewRafId !== null) {
      cancelAnimationFrame(previewRafId);
      previewRafId = null;
    }
    if (!force && !sliderDirty) {
      if (previewIndicator) previewIndicator.hidden = true;
      return;
    }
    sliderDirty = false;
    const budget = Number(sliderThermal?.value);
    const vlsfo = Number(sliderVlsfo?.value);
    const changed =
      (Number.isFinite(budget) && budget !== App.page.customThermalBudgetHours) ||
      (Number.isFinite(vlsfo) && vlsfo !== App.page.vlsfoPriceUsdPerMt);
    if (previewIndicator) previewIndicator.hidden = true;
    if (!changed) return;
    setAdvisoryFeedback("");
    cancelPendingConsent("stale_discarded");
    App.page.selectCorridorComparison({
      shipment_id: App.page.activeShipmentId,
      ...(Number.isFinite(budget) && budget >= 200 && budget <= 1200 ? { custom_thermal_budget_hours: budget } : {}),
      ...(Number.isFinite(vlsfo) && vlsfo >= 450 && vlsfo <= 900 ? { vlsfo_price_usd_per_mt: vlsfo } : {}),
    });
  }

  sliderThermal?.addEventListener("input", scheduleSliderPreview);
  sliderThermal?.addEventListener("change", () => commitSliderValues({ force: true }));
  sliderVlsfo?.addEventListener("input", scheduleSliderPreview);
  sliderVlsfo?.addEventListener("change", () => commitSliderValues({ force: true }));

  // Official ActionBridgeClient + sameOriginAsset cross-origin execution
  async function executePeerBridgeCompare(originUrl, manifest, chokepointIds, outboundSlyData) {
    const { ActionBridgeClient } = await import("./runtime/action-transport.js");
    const bridgeRel = manifest?.actions?.bridge || "./bridge/action-bridge.html";
    const bridgeUrl = resolvePeerBridgeUrl(originUrl, bridgeRel);
    const client = new ActionBridgeClient(bridgeUrl, manifest?.brand || "SeaPulse Marine Oracle");
    try {
      await client.connect(false);
      const catalog = await client.request("catalog");
      const hasCompare = Array.isArray(catalog) && catalog.some((a) => a.name === "compare_chokepoints");
      if (!hasCompare) throw new Error("Peer bridge did not expose compare_chokepoints to this origin.");
      const requestId = `vr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const result = await client.request("execute", {
        name: "compare_chokepoints",
        args: { chokepoint_ids: chokepointIds },
        requestId,
        slyData: outboundSlyData,
      });
      return { transport: "cross_origin_action_bridge", catalogCount: catalog.length, result };
    } finally {
      client.dispose();
    }
  }

  async function fetchPinnedBridgeComparison({ origin, chokepointIds, outboundSlyData, expectedBinding, expectedContext }) {
    const pinned = await discoverAndPinPeerManifest(origin, {
      page: App.page,
      fetchImpl: globalThis.fetch,
      expectedBinding,
      expectedContext,
    });
    if (pinned.stale) return { stale: true, reason: pinned.reason };
    const outcome = await executePeerBridgeCompare(pinned.origin, pinned.manifest, chokepointIds, outboundSlyData);
    if (!isCurrentPeerBinding(pinned.binding, App.page)) return { stale: true };
    if (!isCurrentContext(expectedContext, App.page)) return { stale: true, reason: "context_changed_during_audit" };
    return { ...outcome, binding: pinned.binding };
  }

  function requestZeroKeyConsent({ origin, requestPreview, blockedFields, auditEvent = null }) {
    cancelPendingConsent("cancelled");
    return new Promise((resolve) => {
      pendingConsentResolve = resolve;
      pendingConsentAuditEvent = auditEvent;
      if (consentOriginPill) consentOriginPill.textContent = origin;
      if (consentManifestSha) consentManifestSha.textContent = "Pending approval — 0 requests sent to peer origin yet";
      if (consentRequestPreview) consentRequestPreview.textContent = requestPreview;
      if (consentBlockedList) {
        consentBlockedList.textContent = "";
        for (const f of blockedFields) {
          const li = document.createElement("li");
          li.textContent = `${f} · BLOCKED`;
          consentBlockedList.append(li);
        }
      }
      if (consentCard) {
        consentCard.hidden = false;
        syncWorkflowStageVisibility();
        consentTitle?.focus();
      }
    });
  }

  function requestModalConsent({ origin, requestPreview, blockedFields }) {
    return new Promise((resolve) => {
      const dialog = document.createElement("dialog");
      dialog.className = "assistant-review consent-dialog";
      const h = document.createElement("h2");
      h.textContent = "Allow VeriRoute Desk to contact SeaPulse Marine Oracle?";
      h.tabIndex = -1;
      h.autofocus = true;
      const p = document.createElement("p");
      p.textContent = `0 cross-origin requests sent yet. Approving pins ${origin}/agent-manifest.json via SHA-256 and executes read-only compare_chokepoints over the hidden Action Bridge.`;
      const dl = document.createElement("dl");
      for (const [k, v] of [
        ["Target Origin", origin],
        ["Bridge Action", "compare_chokepoints (read-only)"],
        ["Public Payload", requestPreview],
        ["Confidential sly_data", "0 bytes sent — 5 fields blocked locally"],
      ]) {
        const dt = document.createElement("dt");
        dt.textContent = k;
        const dd = document.createElement("dd");
        dd.textContent = v;
        dl.append(dt, dd);
      }
      const ul = document.createElement("ul");
      ul.className = "consent-dialog-pills";
      for (const f of blockedFields) {
        const li = document.createElement("li");
        li.textContent = `${f} · BLOCKED`;
        ul.append(li);
      }
      const allowOnce = document.createElement("button");
      allowOnce.textContent = "Allow once";
      allowOnce.addEventListener("click", () => dialog.close("allow"));
      const allowAlways = document.createElement("button");
      allowAlways.className = "assistant-decline";
      allowAlways.textContent = "Always allow this session";
      allowAlways.addEventListener("click", () => dialog.close("always"));
      const declineBtn = document.createElement("button");
      declineBtn.className = "assistant-decline";
      declineBtn.textContent = "Decline";
      declineBtn.addEventListener("click", () => dialog.close("decline"));

      dialog.addEventListener("close", () => {
        const rv = dialog.returnValue || "decline";
        dialog.remove();
        AssistantMount.keepFocusInChat();
        resolve(rv);
      });
      dialog.append(h, p, dl, ul, allowOnce, allowAlways, declineBtn);
      document.body.append(dialog);
      dialog.showModal();
    });
  }

  App.page.setPeerTelemetryFetcher(async ({ origin, chokepointIds, outboundSlyData, blockedFields, expectedBinding, expectedContext }) => {
    const cleanOrigin = String(origin || "").replace(/\/$/, "");
    const requestPreview = `Compare live sea state & hazard scores for [${chokepointIds.join(", ")}].`;
    let decision = AssistantMount.alwaysAllowedOrigins.has(cleanOrigin)
      ? "allow"
      : await requestModalConsent({ origin: cleanOrigin, requestPreview, blockedFields });
    if (decision === "always") {
      AssistantMount.alwaysAllowedOrigins.add(cleanOrigin);
      decision = "allow";
    }
    if (!isCurrentPeerBinding(expectedBinding, App.page)) return { stale: true };
    if (!isCurrentContext(expectedContext, App.page)) return { stale: true, reason: "context_changed_during_audit" };
    if (decision !== "allow") {
      if (peerTransportStatusEl) {
        peerTransportStatusEl.className = "status-badge status-warn";
        peerTransportStatusEl.textContent = "Declined — 0 peer requests sent";
      }
      renderVaultAndAudit();
      return { declined: true, reason: `Visitor declined contacting ${cleanOrigin}. 0 cross-origin requests sent.` };
    }
    const outcome = await fetchPinnedBridgeComparison({
      origin: cleanOrigin,
      chokepointIds,
      outboundSlyData,
      expectedBinding,
      expectedContext,
    });
    if (outcome.stale) return { stale: true, reason: outcome.reason };
    if (peerTransportStatusEl) {
      peerTransportStatusEl.className = "status-badge status-live";
      peerTransportStatusEl.textContent = "Bridge Verified · Synced via BYOK";
    }
    return outcome;
  });

  document.querySelector("#btn-consent-approve")?.addEventListener("click", () => {
    if (consentCard) consentCard.hidden = true;
    syncWorkflowStageVisibility();
    pendingConsentAuditEvent = null;
    const res = pendingConsentResolve;
    pendingConsentResolve = null;
    res?.("allow");
  });

  document.querySelector("#btn-consent-decline")?.addEventListener("click", () => {
    if (consentCard) consentCard.hidden = true;
    syncWorkflowStageVisibility();
    pendingConsentAuditEvent = null;
    const res = pendingConsentResolve;
    pendingConsentResolve = null;
    res?.("decline");
  });

  function showAgentBrief({ tag, headline, body, showSyncBtn = false }) {
    if (refusalBanner) refusalBanner.hidden = true;
    if (consentCard) consentCard.hidden = true;
    if (agentReplyTag) agentReplyTag.textContent = tag;
    if (agentReplyHeadline) agentReplyHeadline.textContent = headline;
    if (agentReplyBody) agentReplyBody.textContent = body;
    if (btnAgentSyncNow) btnAgentSyncNow.hidden = !showSyncBtn;
    if (agentReplyCard) agentReplyCard.hidden = false;
    syncWorkflowStageVisibility();
  }

  async function openAdvisorySealDialog() {
    commitSliderValues();
    setAdvisoryFeedback("");
    const sealGuard = checkSealAllowed({ tamperActive: App.page.isTamperedEnvelopeActive() });
    if (!sealGuard.ok) {
      setAdvisoryFeedback(sealGuard.reason);
      document.querySelector("#btn-main-restore-envelope")?.focus();
      return;
    }
    const comp = App.page.currentComparison;
    const corridorVal =
      advisoryCorridorSelect?.value ||
      (comp?.recommended_choice === "primary" ? "primary" : "resilient");
    const corridorRationale = buildCorridorRationale(comp, corridorVal);
    if (advisoryRationaleInput && (!userEditedRationale || !advisoryRationaleInput.value.trim())) {
      advisoryRationaleInput.value = corridorRationale;
    }
    const args = {
      shipment_id: App.page.activeShipmentId,
      chosen_corridor: corridorVal,
      dispatcher_name: document.querySelector("#advisory-dispatcher")?.value || "Capt. Elena Vance",
      rationale: advisoryRationaleInput?.value?.trim() || corridorRationale,
      expected_version: App.page.stateVersion,
    };

    const precheck = App.page.precheckAdvisory(args);
    if (!precheck.ok) {
      setAdvisoryFeedback(precheck.reason);
      return;
    }

    const content = AssistantMount.dialogContent({
      action: "issue_reroute_advisory",
      origin: window.location.origin,
      effect: "irreversible",
      arguments: args,
    });
    const confirmed = await new Promise(AssistantMount.openDialog.bind(null, content));
    if (!confirmed) {
      setAdvisoryFeedback("Issuance cancelled by dispatcher. State unchanged.");
      return;
    }

    const sealed = await App.page.issueRerouteAdvisory(args);
    if (!sealed.ok) {
      setAdvisoryFeedback(sealed.reason);
      return;
    }

    appendTrace(`[Web Crypto Seal] Sealed ${sealed.advisory_id} (${sealed.receipt.algorithm}, key ${sealed.receipt.key_id}, verified=${sealed.verification.valid}).`);
  }

  let lastIntentForSync = null;

  const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function setWalkthroughButtonState(mode) {
    const topBtn = document.querySelector("#btn-walkthrough-top");
    const cardBtn = document.querySelector("#btn-watch-walkthrough");
    const running = mode === "running";
    if (topBtn) {
      topBtn.classList.toggle("is-running", running);
      topBtn.textContent =
        mode === "running"
          ? "■ Stop 15s Replay (Local)"
          : mode === "completed"
            ? "↻ Replay 15s Walkthrough (Local)"
            : "▶ Watch 15s Walkthrough (Local)";
    }
    if (cardBtn) {
      cardBtn.classList.toggle("is-running", running);
      cardBtn.textContent =
        mode === "running"
          ? "■ Stop Local Replay"
          : mode === "completed"
            ? "↻ Replay 15s Walkthrough"
            : "▶ Watch 15s Walkthrough";
    }
  }

  function cancelWalkthrough() {
    agencyVisual.walkthroughRunId += 1;
    agencyVisual.walkthroughRunning = false;
    agencyVisual.sweepInProgress = false;
    setWalkthroughButtonState(agencyVisual.walkthroughCompleted ? "completed" : "idle");
  }

  async function buildEphemeralVerificationEnvelope() {
    if (!agencyVisual.ephemeralKeyBundlePromise) {
      agencyVisual.ephemeralKeyBundlePromise = generateAdvisoryKeyPair();
    }
    const bundle = await agencyVisual.ephemeralKeyBundlePromise;
    const state = App.page.getState();
    const comp = getEffectiveComparison(state) || state.current_comparison;
    const chosenKey = comp.recommended_choice === "primary" ? "primary" : "resilient";
    const opt = chosenKey === "resilient" ? comp.resilient : comp.primary;
    const payload = {
      advisory_id: `PROBE-${state.active_shipment_id}-V${state.state_version}`,
      issued_at_utc: new Date().toISOString(),
      bound_state_version: state.state_version,
      shipment_id: state.active_shipment_id,
      lane_id: state.active_lane_id,
      chosen_corridor: chosenKey,
      chosen_label: opt.short_label,
      route_metrics: {
        distance_nm: opt.distance_nm,
        fuel_mt: opt.fuel_mt,
        fuel_cost_usd: opt.fuel_cost_usd,
        thermal_margin_hours: opt.thermal_margin_hours,
        war_risk_surcharge_usd: opt.war_risk_surcharge_usd,
      },
      sly_data_isolation: {
        policy: "deny-by-default",
        private_fields_excluded: state.sly_data_isolation.protected_fields,
      },
    };
    const receipt = await signAdvisoryReceipt(payload, bundle);
    return { receipt, trustedJwk: bundle.publicJwk };
  }

  async function triggerMainStageTamper({
    isLocalReplay = getEffectiveTelemetryMap(App.page.activeLaneId).isLocalReplay,
  } = {}) {
    let baseReceipt = originalSealedReceipt;
    let trustedJwk = null;
    let isEphemeralProbe = false;

    if (baseReceipt) {
      trustedJwk = await App.page.getTrustedPublicJwk();
    } else {
      const probe = await buildEphemeralVerificationEnvelope();
      baseReceipt = probe.receipt;
      trustedJwk = probe.trustedJwk;
      isEphemeralProbe = true;
    }

    const mutation = createOneByteTamperMutation(baseReceipt);
    const ver = await verifyAdvisoryReceipt(mutation.tamperedReceipt, trustedJwk);
    agencyVisual.tamper = {
      active: !ver.valid,
      shipmentId: App.page.activeShipmentId,
      diffSummary: mutation.diffSummary,
      cleanReceipt: baseReceipt,
      tamperedReceipt: mutation.tamperedReceipt,
      trustedJwk,
      isEphemeralProbe,
    };
    App.page.setTamperedEnvelopeState(!ver.valid, mutation.diffSummary, App.page.activeShipmentId);
    agencyVisual.relay = transitionRelayState(agencyVisual.relay, {
      type: "RELAY_TAMPER_INTERCEPTED",
      localReplay: isLocalReplay,
      caption: `1-Byte Tamper Intercepted (${mutation.diffSummary}) — ECDSA P-256 signature invalid, reroute blocked!`,
    });

    if (originalSealedReceipt) {
      await renderReceipt(mutation.tamperedReceipt, ver);
      if (btnRestoreReceipt) btnRestoreReceipt.hidden = false;
    }
    if (trustPillCrypto) {
      trustPillCrypto.className = "trust-item trust-item-warn";
      trustPillCrypto.textContent = "✕ Tamper Intercepted";
    }
    appendTrace(`[Tamper Guard] 1-byte mutation injected (${mutation.diffSummary}) -> valid=${ver.valid} (${ver.reason}).`);
    syncUI(App.page.getState());
    return ver;
  }

  async function restoreMainStageEnvelope() {
    const clean = originalSealedReceipt || agencyVisual.tamper.cleanReceipt;
    if (!clean) {
      agencyVisual.tamper.active = false;
      agencyVisual.tamper.shipmentId = null;
      App.page.setTamperedEnvelopeState(false);
      syncUI(App.page.getState());
      return;
    }
    const trustedJwk = originalSealedReceipt
      ? await App.page.getTrustedPublicJwk()
      : agencyVisual.tamper.trustedJwk;
    const ver = await verifyAdvisoryReceipt(clean, trustedJwk);
    agencyVisual.tamper.active = false;
    agencyVisual.tamper.shipmentId = null;
    App.page.setTamperedEnvelopeState(false);
    agencyVisual.relay = transitionRelayState(agencyVisual.relay, {
      type: "RELAY_TAMPER_RESTORED",
      localReplay: getEffectiveTelemetryMap(App.page.activeLaneId).isLocalReplay,
      sealed: Boolean(originalSealedReceipt),
    });
    if (originalSealedReceipt) {
      if (btnRestoreReceipt) btnRestoreReceipt.hidden = true;
      await renderReceipt(structuredClone(originalSealedReceipt), ver);
    }
    if (inlineErrorMessage && /tamper/i.test(inlineErrorMessage)) {
      setAdvisoryFeedback("");
    }
    appendTrace(`[Tamper Guard] Original canonical envelope restored -> ECDSA P-256 verified=${ver.valid}.`);
    syncUI(App.page.getState());
  }

  /**
   * Animated Resolution Choreography shared by BOTH:
   * - Real Post-Consent Live Site B Sync (localReplay=false, ~2.4s crisp sweep + reroute)
   * - 15-Second Local Guided Walkthrough (localReplay=true, 0 external network calls!)
   */
  async function playResolutionChoreography({
    laneId,
    chokepointOrder,
    localReplay = false,
    liveCount = 0,
    fallbackCount = null,
    expectedContext = null,
    runId,
    stepDelayMs = 185,
    onComplete = null,
  }) {
    const isCancelled = () =>
      runId !== agencyVisual.walkthroughRunId ||
      (expectedContext ? !isCurrentContext(expectedContext, App.page) : false);
    const total = chokepointOrder.length;
    const resolvedFallback =
      fallbackCount !== null && fallbackCount !== undefined
        ? Math.max(0, Number(fallbackCount))
        : Math.max(0, total - liveCount);
    const isMixed = !localReplay && liveCount > 0 && resolvedFallback > 0;

    // Beat 1: Firewall strips 5 private fields & pulses packet to Site B
    agencyVisual.sweepInProgress = true;
    agencyVisual.revealedChokepoints = new Set();
    agencyVisual.relay = transitionRelayState(agencyVisual.relay, {
      type: "RELAY_FIREWALL_STRIP",
      localReplay,
      caption: localReplay
        ? WALKTHROUGH_BEATS[0].caption
        : "5 private sly_data fields stripped locally (0 B sent) — syncing SHA-256 verified SeaPulse telemetry…",
    });
    renderRelayStrip({ firewallFlash: true });
    await sleepMs(localReplay ? 950 : 420);
    if (isCancelled()) {
      agencyVisual.sweepInProgress = false;
      return false;
    }
    renderRelayStrip({ firewallFlash: false });

    // Beat 2: Sequential chokepoint radar sweep & SHA-256 lock-in
    for (let i = 0; i < total; i += 1) {
      if (isCancelled()) {
        agencyVisual.sweepInProgress = false;
        return false;
      }
      const cid = chokepointOrder[i];
      agencyVisual.revealedChokepoints.add(cid);
      const snapSource = App.page.telemetryById[cid]?.source;
      agencyVisual.relay = transitionRelayState(agencyVisual.relay, {
        type: "RELAY_BEACON_PROGRESS",
        done: i + 1,
        total,
        localReplay,
        isFallback: !localReplay && liveCount === 0,
        isMixed,
        caption: localReplay
          ? `Step 2/4 · Verified ${CHOKEPOINT_COORDS[cid]?.name || cid} (${i + 1}/${total} local WMO SHA-256)…`
          : isMixed
            ? `Verified ${CHOKEPOINT_COORDS[cid]?.name || cid} (${i + 1}/${total} · ${snapSource === "open_meteo_live" ? "Live" : "WMO Fallback"} SHA-256)…`
            : liveCount > 0
              ? `Verified ${CHOKEPOINT_COORDS[cid]?.name || cid} (${i + 1}/${total} live SHA-256 digests)…`
              : `Verified ${CHOKEPOINT_COORDS[cid]?.name || cid} (${i + 1}/${total} WMO fallback SHA-256 digests)…`,
      });
      const st = App.page.getState();
      renderRelayStrip();
      renderSvgMap(st);
      renderTelemetryStrip(st);
      renderDecisionMetrics(getEffectiveComparison(st), { state: st });
      fireChokepointPingBurst(cid);
      await sleepMs(stepDelayMs);
    }
    if (isCancelled()) {
      agencyVisual.sweepInProgress = false;
      return false;
    }

    // Beat 3: Animated Vessel Reroute Flip & Before -> After Outcome Stamp!
    agencyVisual.sweepInProgress = false;
    const stateNow = App.page.getState();
    const comp = getEffectiveComparison(stateNow);
    const nextTrack = comp?.recommended_choice === "resilient" ? "resilient" : "primary";
    const localBeat3Caption = comp?.all_routes_unsafe
      ? `Step 3/4 · Thermal breach verified on both corridors (${comp.primary.max_thermal_budget_hours}h cap) — routine reroute blocked!`
      : comp?.recommended_choice === "resilient"
        ? `Step 3/4 · Hazard verified — vessel detaches from ${comp.primary.short_label} onto ${comp.resilient.short_label}!`
        : comp?.resilient?.thermal_status === "EXCURSION_RISK"
          ? `Step 3/4 · Audit verified — vessel stays on ${comp.primary.short_label} (${comp.resilient.short_label} breaches thermal cap)!`
          : `Step 3/4 · Audit verified — vessel stays on ${comp.primary.short_label} (H${comp?.primary?.peak_hazard_score ?? 0} calm seas)!`;
    agencyVisual.relay = transitionRelayState(agencyVisual.relay, {
      type: "RELAY_REROUTE_VERIFIED",
      localReplay,
      total,
      liveCount,
      fallbackCount: resolvedFallback,
      routeLabel: comp?.recommended_label || "Cape of Good Hope",
      sealed: Boolean(stateNow.latest_advisory?.is_current),
      allRoutesUnsafe: Boolean(comp?.all_routes_unsafe),
      primaryRetained: comp?.recommended_choice === "primary",
      caption: localReplay
        ? localBeat3Caption
        : isMixed
          ? `Cross-site audit verified (${liveCount}/${total} Live · ${resolvedFallback}/${total} WMO Fallback) — vessel routed to ${comp?.recommended_label || "Cape of Good Hope"}!`
          : liveCount > 0
            ? `Cross-site audit verified (${liveCount}/${total} Live SHA-256) — vessel routed to ${comp?.recommended_label || "Cape of Good Hope"}!`
            : `Fallback audit verified (${total}/${total} WMO Fallback SHA-256) — vessel routed to ${comp?.recommended_label || "Cape of Good Hope"}.`,
    });
    agencyVisual.lastRelayRouteLabel = comp?.recommended_label || null;
    agencyVisual.lastRelaySealed = Boolean(stateNow.latest_advisory?.is_current);
    agencyVisual.lastRelayLiveCount = localReplay ? 0 : liveCount;
    agencyVisual.lastRelayFallbackCount = localReplay ? total : resolvedFallback;
    triggerVesselRerouteTransition(nextTrack, { animateDraw: nextTrack === "resilient" });
    syncUI(stateNow);
    onComplete?.();
    return true;
  }

  /**
   * 15-Second Guided Walkthrough (100% LOCAL · 0 EXTERNAL NETWORK CALLS).
   * Demonstrates all 4 beats + 1-Byte Tamper Intercept & Restore, then offers 1-click Live Site B Sync.
   */
  async function runLocalGuidedWalkthrough() {
    cancelPendingConsent("cancelled");
    dismissFloatingWorkflowOverlays();
    cancelWalkthrough();
    const runId = agencyVisual.walkthroughRunId;
    agencyVisual.walkthroughRunning = true;
    agencyVisual.walkthroughCompleted = false;
    setWalkthroughButtonState("running");

    const state = App.page.getState();
    const laneId = state.active_lane_id;
    const lane = TRADE_LANES[laneId];
    const chokepointOrder = [...new Set([...lane.primary.chokepointIds, ...lane.resilient.chokepointIds])];

    // Build genuine WMO deterministic snapshots + SHA-256 locally (ZERO network requests!)
    const localBatch = await buildDeterministicFallbackBatch(chokepointOrder);
    if (runId !== agencyVisual.walkthroughRunId) return;

    const replayMap = {};
    for (const snap of localBatch.result.snapshots) {
      replayMap[snap.chokepoint_id] = { ...snap, digest_verified: true };
    }
    agencyVisual.replayLaneId = laneId;
    agencyVisual.replayTelemetryById = replayMap;
    agencyVisual.replayComparison = compareCorridorOptions({
      laneId,
      cargoProfileId: state.active_cargo_profile,
      telemetryById: replayMap,
      customThermalBudgetHours: state.custom_thermal_budget_hours,
      vlsfoPriceUsdPerMt: state.vlsfo_price_usd_per_mt,
      hazardStressMode: state.hazard_stress_mode,
    });

    // Reset vessel to Scheduled Primary first so the viewer sees the full transition cleanly!
    agencyVisual.activeVesselTrack = "primary";
    agencyVisual.vesselProgress = 0.24;
    agencyVisual.revealedChokepoints = new Set();
    agencyVisual.relay = createRelayState();
    syncUI(state);
    await sleepMs(450);
    if (runId !== agencyVisual.walkthroughRunId) return;

    const ok = await playResolutionChoreography({
      laneId,
      chokepointOrder,
      localReplay: true,
      liveCount: 0,
      runId,
      stepDelayMs: 420,
    });
    if (!ok || runId !== agencyVisual.walkthroughRunId) return;

    // Let the glowing Cape reroute & animated cargo vessel shine cleanly (~2.8s)
    await sleepMs(2800);
    if (runId !== agencyVisual.walkthroughRunId) return;

    // Beat 4: Live 2.6s 1-Byte Tamper Intercept & Auto-Restore!
    await triggerMainStageTamper({ isLocalReplay: true });
    await sleepMs(2600);
    if (runId !== agencyVisual.walkthroughRunId) return;

    await restoreMainStageEnvelope();
    agencyVisual.walkthroughRunning = false;
    const postState = App.page.getState();
    const postLane = TRADE_LANES[postState.active_lane_id];
    const postIds = postLane ? [...new Set([...postLane.primary.chokepointIds, ...postLane.resilient.chokepointIds])] : [];
    const hasLiveNow = postIds.length > 0 && postIds.every((id) => App.page.telemetryById[id]?.digest_verified);
    if (hasLiveNow) {
      // Never contradict already-verified live telemetry after local replay finishes
      agencyVisual.replayLaneId = null;
      agencyVisual.replayTelemetryById = {};
      agencyVisual.replayComparison = null;
      agencyVisual.walkthroughCompleted = false;
    } else {
      agencyVisual.walkthroughCompleted = true;
      agencyVisual.relay = {
        ...agencyVisual.relay,
        badgeText: "SIMULATED LOCAL REPLAY · 0 NETWORK CALLS",
        caption: "15s local walkthrough complete (0 external calls). Click Go Live → to execute the live cross-origin protocol!",
      };
    }
    setWalkthroughButtonState("completed");
    syncUI(postState);
  }

  function launchLiveAuditForActiveLane() {
    commitSliderValues();
    cancelWalkthrough();
    const intent = buildActiveLanePeerAuditIntent(App.page);
    if (instantInput) instantInput.value = intent.query;
    void runParsedIntent(intent);
  }

  async function runParsedIntent(intent) {
    cancelPendingConsent("cancelled");
    cancelWalkthrough();
    if (intent.kind !== "seal_prompt" && intent.kind !== "out_of_scope") {
      setAdvisoryFeedback("");
    }
    for (const chip of document.querySelectorAll(".prompt-chip")) {
      chip.classList.toggle("is-active", chip.dataset.scenario === intent.scenario);
    }
    if (consentCard) consentCard.hidden = true;
    if (agentReplyCard) agentReplyCard.hidden = true;
    if (refusalBanner) refusalBanner.hidden = true;
    syncWorkflowStageVisibility();

    if (intent.kind === "empty") {
      showRefusalBanner(intent.reason);
      return;
    }

    if (intent.kind === "out_of_scope") {
      setJourneyStep("ask", "blocked");
      setJourneyStep("sync", "");
      setJourneyStep("seal", "");
      agencyVisual.relay = transitionRelayState(agencyVisual.relay, {
        type: "DECLINE_OR_REFUSE",
        badgeText: "OUT-OF-SCOPE REFUSED · 0 CALLS",
        nodeDetail: "Refused unsupported claim",
        caption: "Scope boundary enforced — 0 peer calls sent and state_version unchanged.",
      });
      renderRelayStrip();
      appendTrace(`[Scope Policy] Out-of-scope query refused: "${intent.query}"`);
      appendTrace(`[Scope Policy] 0 peer calls initiated. 0 state mutations (state_version remains v${App.page.stateVersion}).`);
      showRefusalBanner(`Scope Boundary Refusal: ${intent.reason}`);
      return;
    }

    if (intent.kind === "seal_prompt") {
      await openAdvisorySealDialog();
      return;
    }

    if (!intent.preserve_active_state) {
      const updateParams = {
        shipment_id: intent.shipment_id,
        lane_id: intent.lane_id,
        ...(intent.cargo_profile ? { cargo_profile: intent.cargo_profile } : {}),
        ...(intent.custom_thermal_budget_hours !== null && intent.custom_thermal_budget_hours !== undefined ? { custom_thermal_budget_hours: intent.custom_thermal_budget_hours } : {}),
        ...(intent.vlsfo_price_usd_per_mt !== null && intent.vlsfo_price_usd_per_mt !== undefined ? { vlsfo_price_usd_per_mt: intent.vlsfo_price_usd_per_mt } : {}),
        ...(intent.hazard_stress_mode ? { hazard_stress_mode: intent.hazard_stress_mode } : {}),
      };
      const needsUpdate =
        updateParams.shipment_id !== App.page.activeShipmentId ||
        updateParams.lane_id !== App.page.activeLaneId ||
        (updateParams.cargo_profile && updateParams.cargo_profile !== App.page.activeCargoProfile) ||
        (updateParams.custom_thermal_budget_hours !== undefined &&
          updateParams.custom_thermal_budget_hours !== App.page.customThermalBudgetHours) ||
        (updateParams.vlsfo_price_usd_per_mt !== undefined &&
          updateParams.vlsfo_price_usd_per_mt !== App.page.vlsfoPriceUsdPerMt) ||
        (updateParams.hazard_stress_mode && updateParams.hazard_stress_mode !== App.page.hazardStressMode);
      if (needsUpdate) {
        App.page.selectCorridorComparison(updateParams);
      }
    }
    appendTrace(`[Instant Agent] Parsed "${intent.query}" -> ${intent.label} (state v${App.page.stateVersion}).`);

    if (intent.kind === "what_if_recalc") {
      lastIntentForSync = { ...intent, kind: "peer_audit" };
      const comp = App.page.currentComparison;
      setJourneyStep("ask", "done");
      setJourneyStep("sync", "active");
      const laneIds = TRADE_LANES[App.page.activeLaneId];
      const monitored = [...new Set([...laneIds.primary.chokepointIds, ...laneIds.resilient.chokepointIds])];
      const synced = monitored.every((id) => App.page.telemetryById[id]?.digest_verified);
      renderDecisionMetrics(comp, { forceAuditedView: true });
      showAgentBrief({
        tag: "What-If Recalculated",
        headline: comp.all_routes_unsafe ? "NO SAFE ROUTE — Budget Exceeded" : `Recommended: ${comp.recommended_label}`,
        body: comp.decision_rationale,
        showSyncBtn: !synced,
      });
      return;
    }

    // Always validate committed peer origin through validatePeerOrigin() — NEVER blindly consume raw uncommitted #peer-origin-input text.
    const allowLoopback = isLoopbackHost(window.location.hostname);
    const peerValidation = validatePeerOrigin(App.page.peerMeta.origin, {
      allowedPeers: ALLOWED_PEER_ORIGINS,
      allowLoopback,
    });
    if (!peerValidation.ok) {
      mapStepToJourney("consent", "blocked");
      if (peerTransportStatusEl) {
        peerTransportStatusEl.className = "status-badge status-warn";
        peerTransportStatusEl.textContent = peerValidation.reason;
      }
      showRefusalBanner(`Peer Origin Blocked: ${peerValidation.reason}`);
      return;
    }
    const targetOrigin = peerValidation.origin;

    mapStepToJourney("consent", "active");
    agencyVisual.relay = transitionRelayState(agencyVisual.relay, { type: "START_CONSENT" });
    renderRelayStrip();

    const consentBinding = App.page.getPeerBinding();
    const reqContext = App.page.getContextSnapshot();
    const firewall = App.page.vault.preparePeerCall(targetOrigin, "compare_chokepoints", []);
    renderVaultAndAudit();
    const requestPreview = `Compare live sea state & hazard scores for [${intent.chokepoints.join(", ")}].`;
    appendTrace(`[Privacy Firewall] Blocked ${firewall.blocked_fields.length} confidential fields -> confidential_bytes=${firewall.audit_event.confidential_bytes}.`);
    appendTrace(`[Consent Gate] Paused before sending any HTTP request to ${targetOrigin} (0 requests sent).`);

    const decision = await requestZeroKeyConsent({
      origin: targetOrigin,
      requestPreview,
      blockedFields: firewall.blocked_fields,
      auditEvent: firewall.audit_event,
    });

    if (decision === "cancelled" || decision === "stale_discarded") return;
    if (!isCurrentPeerBinding(consentBinding, App.page) || !isCurrentContext(reqContext, App.page)) {
      App.page.vault.setAuditEventStatus(firewall.audit_event, "stale_discarded");
      renderVaultAndAudit();
      return { ok: false, stale: true, reason: "context_changed_during_audit" };
    }

    if (decision !== "allow") {
      App.page.vault.setAuditEventStatus(firewall.audit_event, "declined");
      renderVaultAndAudit();
      mapStepToJourney("consent", "blocked");
      agencyVisual.relay = transitionRelayState(agencyVisual.relay, {
        type: "DECLINE_OR_REFUSE",
        badgeText: "DECLINED · 0 EXTERNAL CALLS",
        nodeDetail: "Visitor declined peer call",
        caption: "0 cross-origin requests sent to SeaPulse. Scheduled voyage stays local.",
      });
      renderRelayStrip();
      if (peerTransportStatusEl) {
        peerTransportStatusEl.className = "status-badge status-warn";
        peerTransportStatusEl.textContent = "Declined — 0 peer requests sent";
      }
      appendTrace(`[Consent Gate] Visitor declined peer contact to ${targetOrigin}. 0 cross-origin requests sent.`);
      showRefusalBanner(`Peer Call Declined: 0 cross-origin requests were sent to ${targetOrigin}. Corridor physics remain grounded in local WMO baselines.`);
      return;
    }

    App.page.vault.setAuditEventStatus(firewall.audit_event, "sent");
    renderVaultAndAudit();

    // Clear any local replay cache and light Node 2 emerald Firewall flash immediately upon approval!
    agencyVisual.sweepInProgress = true;
    agencyVisual.replayLaneId = null;
    agencyVisual.replayTelemetryById = {};
    agencyVisual.replayComparison = null;
    agencyVisual.walkthroughCompleted = false;
    agencyVisual.revealedChokepoints = new Set();
    agencyVisual.relay = transitionRelayState(agencyVisual.relay, {
      type: "RELAY_FIREWALL_STRIP",
      localReplay: false,
      caption: "5 private fields stripped (0 B sent) — pinning SeaPulse manifest & verifying Action Bridge…",
    });
    renderRelayStrip({ firewallFlash: true });

    const config = {
      shipment_id: reqContext.shipmentId,
      lane_id: reqContext.laneId,
      cargo_profile: reqContext.cargoProfile,
      custom_thermal_budget_hours: reqContext.customThermalBudgetHours,
      chokepoints: intent.chokepoints,
      label: intent.label,
      buildNote: ({ telemetrySourcePhrase }) =>
        `${intent.label} for ${reqContext.shipmentId} verified via ${telemetrySourcePhrase}.`,
    };

    const liveRunId = agencyVisual.walkthroughRunId;
    const workflowOutcome = await executePostConsentPeerWorkflow({
      targetOrigin,
      config,
      outboundSlyData: firewall.outbound,
      initialBinding: consentBinding,
      expectedContext: reqContext,
      page: App.page,
      fetchImpl: globalThis.fetch,
      bridgeExec: executePeerBridgeCompare,
      fallbackExec: buildDeterministicFallbackBatch,
      allowedPeers: ALLOWED_PEER_ORIGINS,
      allowLoopback,
      ui: {
        setStepState: mapStepToJourney,
        appendTrace,
        setTransportStatus: (cls, text) => {
          if (peerTransportStatusEl) {
            peerTransportStatusEl.className = cls;
            peerTransportStatusEl.textContent = text;
          }
        },
        onStaged: (staged, meta) => {
          if (!isCurrentContext(reqContext, App.page)) return;
          userEditedRationale = false;
          if (advisoryCorridorSelect) advisoryCorridorSelect.value = staged.comparison.recommended_choice;
          if (advisoryRationaleInput) {
            advisoryRationaleInput.value = buildCorridorRationale(
              staged.comparison,
              staged.comparison.recommended_choice,
            );
          }
          const recOpt = staged.comparison.recommended_choice === "resilient" ? staged.comparison.resilient : staged.comparison.primary;
          const totalC = meta?.totalCount || 0;
          const liveC = meta?.liveCount || 0;
          const fbC = meta?.fallbackCount ?? Math.max(0, totalC - liveC);
          const briefConfig = {
            tag:
              liveC > 0 && fbC > 0
                ? `${liveC}/${totalC} Live · ${fbC}/${totalC} WMO Fallback`
                : liveC > 0
                  ? `${liveC}/${totalC} Live SHA-256`
                  : `${totalC}/${totalC} WMO Fallback SHA-256`,
            headline: `Draft ${staged.staged_draft.draft_id} staged → ${recOpt.short_label} (${formatSignedHours(recOpt.thermal_margin_hours)} reserve)`,
            body: staged.comparison.decision_rationale,
            showSyncBtn: false,
          };
          // Keep floating stage hidden during live 4-hop relay sweep, then show brief upon completion!
          void playResolutionChoreography({
            laneId: config.lane_id,
            chokepointOrder: config.chokepoints,
            localReplay: false,
            liveCount: liveC,
            fallbackCount: fbC,
            expectedContext: reqContext,
            runId: liveRunId,
            stepDelayMs: 195,
            onComplete: () => {
              if (isCurrentContext(reqContext, App.page)) {
                showAgentBrief(briefConfig);
              }
            },
          });
        },
      },
    });
    if (!workflowOutcome?.ok) {
      if (liveRunId === agencyVisual.walkthroughRunId) {
        agencyVisual.sweepInProgress = false;
      }
      if (!workflowOutcome?.stale || workflowOutcome?.reason === "context_changed_during_audit") {
        syncUI(App.page.getState());
      }
      return workflowOutcome;
    }
    return workflowOutcome;
  }

  instantForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const raw = (instantInput?.value || "").trim();
    void runParsedIntent(parseMaritimeIntent(raw, { shipment_id: App.page.activeShipmentId, lane_id: App.page.activeLaneId }));
  });

  for (const chip of document.querySelectorAll(".prompt-chip")) {
    chip.addEventListener("click", () => {
      const q = chip.dataset.query || chip.textContent.trim();
      if (instantInput) instantInput.value = q;
      void runParsedIntent(parseMaritimeIntent(q, { shipment_id: App.page.activeShipmentId, lane_id: App.page.activeLaneId }));
    });
  }

  document.querySelector("#btn-walkthrough-top")?.addEventListener("click", () => {
    if (agencyVisual.walkthroughRunning) {
      cancelWalkthrough();
    } else {
      void runLocalGuidedWalkthrough();
    }
  });
  document.querySelector("#btn-watch-walkthrough")?.addEventListener("click", () => {
    if (agencyVisual.walkthroughRunning) {
      cancelWalkthrough();
    } else {
      void runLocalGuidedWalkthrough();
    }
  });
  document.querySelector("#btn-run-live-audit")?.addEventListener("click", () => launchLiveAuditForActiveLane());
  document.querySelector("#btn-walkthrough-go-live")?.addEventListener("click", () => launchLiveAuditForActiveLane());
  document.querySelector("#btn-main-tamper")?.addEventListener("click", () => void triggerMainStageTamper());
  document.querySelector("#btn-main-restore-envelope")?.addEventListener("click", () => void restoreMainStageEnvelope());
  document.querySelector("#btn-main-open-drawer")?.addEventListener("click", () => setProofDrawerOpen(true, { scroll: true }));

  btnAgentSyncNow?.addEventListener("click", () => { if (lastIntentForSync) void runParsedIntent(lastIntentForSync); });
  document.querySelector("#btn-dismiss-stage")?.addEventListener("click", () => {
    cancelPendingConsent("cancelled");
    if (agentReplyCard) agentReplyCard.hidden = true;
    if (refusalBanner) refusalBanner.hidden = true;
    syncWorkflowStageVisibility();
  });
  document.querySelector("#btn-jump-to-seal")?.addEventListener("click", () => void openAdvisorySealDialog());
  document.querySelector("#btn-review-seal-top")?.addEventListener("click", () => void openAdvisorySealDialog());

  document.querySelector("#btn-apply-peer")?.addEventListener("click", () => {
    const raw = (peerOriginInput?.value || "").trim();
    if (!raw) return;
    const allowLoopback = isLoopbackHost(window.location.hostname);
    const check = validatePeerOrigin(raw, { allowedPeers: ALLOWED_PEER_ORIGINS, allowLoopback });
    if (!check.ok) {
      if (peerTransportStatusEl) {
        peerTransportStatusEl.className = "status-badge status-warn";
        peerTransportStatusEl.textContent = check.reason;
      }
      return;
    }
    cancelPendingConsent("stale_discarded");
    cancelWalkthrough();
    App.page.bumpContextRevision();
    agencyVisual.revealedChokepoints = new Set();
    agencyVisual.relay = createRelayState();
    const setRes = App.page.setPeerOrigin(check.origin, {
      manifest_sha256: null,
      last_sync_mode: "idle_pre_consent",
      allowedPeers: ALLOWED_PEER_ORIGINS,
      allowLoopback,
    });
    if (setRes && setRes.ok === false) {
      if (peerTransportStatusEl) {
        peerTransportStatusEl.className = "status-badge status-warn";
        peerTransportStatusEl.textContent = setRes.reason;
      }
      return;
    }
    if (peerOriginInput) peerOriginInput.value = check.origin;
    if (peerTransportStatusEl) {
      peerTransportStatusEl.className = "status-badge status-neutral";
      peerTransportStatusEl.textContent = "Target updated — 0 cross-origin requests sent";
    }
  });

  for (const btn of document.querySelectorAll(".quick-prompt-btn")) {
    btn.addEventListener("click", () => {
      const input = document.querySelector("#agent-app #ns-input");
      if (input) {
        input.value = btn.dataset.prompt || "";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.focus();
      }
    });
  }

  selectShipment.addEventListener("change", () => {
    setAdvisoryFeedback("");
    cancelPendingConsent("stale_discarded");
    dismissFloatingWorkflowOverlays();
    cancelWalkthrough();
    App.page.bumpContextRevision();
    agencyVisual.revealedChokepoints = new Set();
    const ship = App.page.shipments.get(selectShipment.value);
    if (ship) {
      App.page.selectCorridorComparison({
        shipment_id: ship.shipment_id,
        lane_id: ship.lane_id,
        cargo_profile: ship.cargo_profile,
        custom_thermal_budget_hours: ship.custom_thermal_budget_hours,
      });
    }
  });

  selectCargo.addEventListener("change", () => {
    setAdvisoryFeedback("");
    cancelPendingConsent("stale_discarded");
    dismissFloatingWorkflowOverlays();
    App.page.selectCorridorComparison({ shipment_id: selectShipment.value, cargo_profile: selectCargo.value });
  });

  btnModeLive?.addEventListener("click", () => {
    setAdvisoryFeedback("");
    cancelPendingConsent("stale_discarded");
    dismissFloatingWorkflowOverlays();
    App.page.selectCorridorComparison({ shipment_id: App.page.activeShipmentId, hazard_stress_mode: "live" });
  });
  btnModeSurge?.addEventListener("click", () => {
    setAdvisoryFeedback("");
    cancelPendingConsent("stale_discarded");
    dismissFloatingWorkflowOverlays();
    App.page.selectCorridorComparison({
      shipment_id: App.page.activeShipmentId,
      hazard_stress_mode: getStressModeForLane(App.page.activeLaneId),
    });
  });

  document.querySelector("#btn-stage-resilient")?.addEventListener("click", () => {
    commitSliderValues();
    setAdvisoryFeedback("");
    const state = App.page.getState();
    const res = App.page.stageRerouteDraft({
      shipment_id: state.active_shipment_id,
      lane_id: state.active_lane_id,
      cargo_profile: state.active_cargo_profile,
      selected_corridor: state.current_comparison.all_routes_unsafe ? undefined : state.current_comparison.recommended_choice,
      dispatcher_note: state.current_comparison.decision_rationale,
    });
    if (!res.ok) setAdvisoryFeedback(res.reason);
  });

  document.querySelector("#advisory-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    await openAdvisorySealDialog();
  });

  document.querySelector("#btn-verify-receipt")?.addEventListener("click", async () => { if (displayedReceipt) await renderReceipt(displayedReceipt); });
  document.querySelector("#btn-tamper-test")?.addEventListener("click", async () => {
    await triggerMainStageTamper();
  });
  btnRestoreReceipt?.addEventListener("click", async () => {
    await restoreMainStageEnvelope();
  });

  document.querySelector("#btn-open-runtime-settings")?.addEventListener("click", () => {
    const details = document.querySelector("#agent-app .ns-settings");
    if (details) {
      details.open = true;
      details.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    document.querySelector("#agent-app #ns-key")?.focus({ preventScroll: true });
  });
}

if (typeof window !== "undefined") {
  initVeriRouteUI();
  await AssistantMount.start();
}
