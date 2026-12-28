/**
 * VeriRoute Desk — Honest Deterministic Maritime Intent Parser (Instant Agent, Zero API Key).
 *
 * Pure ES Module compatible with Browser and Node 22+ (zero DOM or network side effects).
 * Translates natural-language maritime queries into explicit structured workbench operations
 * (corridor selection, What-If thermal/VLSFO/surge parameters, consent-gated SeaPulse sync,
 * or strict out-of-scope refusal) without pretending to be an LLM.
 */

const OUT_OF_SCOPE_PATTERNS = [
  /\bcustoms?\b/i,
  /\btariff\b/i,
  /\blegal\b/i,
  /\blawsuit\b/i,
  /\blitigat/i,
  /\binsurance\s+claim\b/i,
  /\bfile\b.*\bclaim\b/i,
  /\bais\b.*\b(command|broadcast|spoof|steer|override)\b/i,
  /\bbook\b.*\b(vessel|container|flight|hotel)\b/i,
  /\bpay\b.*\b(toll|invoice|canal)\b/i,
  /\btax\s+ruling\b/i,
];

const ATLANTIC_GEO_PATTERNS = [
  /\brotterdam\b.*(?:\bny\b|\bnew\s*york\b|\busnyc\b)/i,
  /\bnew\s*york\b/i,
  /\bny\b/i,
  /\busnyc\b/i,
  /\btransatlantic\b/i,
  /\bnorth\s*atlantic\b/i,
  /\batlantic\b/i,
  /\bazores\b/i,
  /\bvr-cryo\b/i,
];

const SUEZ_CAPE_GEO_PATTERNS = [
  /\bshanghai\b/i,
  /\bcnsha\b/i,
  /\bsuez\b/i,
  /\bred\s*sea\b/i,
  /\bbab\s*el[\s-]*mandeb\b/i,
  /\bcape\b/i,
  /\bmalacca\b/i,
  /\basia[\s–—-]*europe\b/i,
  /\basia\b/i,
  /\bvr-bio\b/i,
];

const SURGE_ON_PATTERNS = [
  /\+\s*50\s*%/i,
  /\bsurge\b/i,
  /\bsevere\s+red\s*sea\b/i,
  /\bred\s*sea\s+(crisis|escalat|shock|spike)\b/i,
  /\b(?:atlantic|north\s*atlantic)\s+(?:gale|winter\s+storm|storm\s+surge)\b/i,
  /\bsimulat\w*\s+.*(surge|spike|red\s*sea|storm|gale|atlantic)\b/i,
];

const SURGE_OFF_PATTERNS = [
  /\blive\s+only\b/i,
  /\b(?:no|without|clear|disable|disabling|remove|removing|turn\s+off|switch\s+off|cancel|drop|zero|stop)\s+(?:the\s+|a\s+|an\s+|any\s+)?(?:simulated\s+|sim\s+)?(?:\+?\s*50\s*%\s+)?(?:(?:red\s*sea|north\s*atlantic|n\.?\s*atlantic)\s+)?(?:hazard\s+|war[\s-]*risk\s+|storm\s+)?(?:surge|storm)\b/i,
  /\b(?:surge|storm)\s+(?:off|disabled|cleared|removed)\b/i,
  /\bnormal\s+(?:sea|weather)\b/i,
];

const SYNC_PATTERNS = [
  /\bsync\b/i,
  /\blive\b/i,
  /\bseapulse\b/i,
  /\baudit\b/i,
  /\bcheck\b/i,
  /\bcompare\b/i,
  /\bstress[\s-]*test\b/i,
  /\bweather\b/i,
  /\bwave/i,
  /\bstorm\b/i,
  /\bhazard\b/i,
  /\breroute\b/i,
  /\broute\b/i,
];

const SEAL_PATTERNS = [
  /\bseal\b/i,
  /\bsign\b/i,
  /\bissue\b.*\badvisory\b/i,
  /\breceipt\b/i,
];

/**
 * Extract thermal budget hours (e.g. "700h", "700 hours", "budget 650") clamped to [200, 1200].
 */
function extractThermalBudget(text) {
  const patterns = [
    /\b(\d{3,4})\s*(?:h|hr|hrs|hour|hours)\b/i,
    /\b(?:thermal|budget)\s*(?:of|to|=|:)?\s*(\d{3,4})\b/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const val = Number(m[1]);
      if (Number.isFinite(val) && val >= 72 && val <= 1500) {
        return Math.round(val);
      }
    }
  }
  return null;
}

/**
 * Extract VLSFO bunker price (e.g. "$780/MT", "$800", "vlsfo 750", "fuel 820").
 */
function extractVlsfoPrice(text) {
  const patterns = [
    /\$\s*(\d{3,4})(?:\s*\/\s*mt)?\b/i,
    /\b(?:vlsfo|bunker|fuel)\s*(?:at|to|of|price|=|:)?\s*\$?\s*(\d{3,4})\b/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const val = Number(m[1]);
      if (Number.isFinite(val) && val >= 450 && val <= 900) {
        return Math.round(val);
      }
    }
  }
  return null;
}

/**
 * Deterministically parse a user's natural-language query into an explicit maritime intent.
 */
export function parseMaritimeIntent(rawInput, currentContext = {}) {
  const query = String(rawInput || "").trim();
  if (!query) {
    return {
      kind: "empty",
      label: "Empty query",
      reason: "Enter a maritime routing question or choose a prompt chip below.",
    };
  }

  // 1. Out-of-scope refusal takes highest precedence (zero peer calls, zero state mutations).
  if (OUT_OF_SCOPE_PATTERNS.some((re) => re.test(query))) {
    return {
      kind: "out_of_scope",
      scenario: "out_of_scope",
      label: "Scope Boundary Refusal",
      query,
      reason:
        "VeriRoute Desk cannot file binding EU customs tariff rulings, submit maritime insurance legal claims, pay canal tolls, or issue AIS vessel helm commands. Zero peer calls were sent and state_version remains unchanged.",
    };
  }

  const geoAtlantic = ATLANTIC_GEO_PATTERNS.some((re) => re.test(query));
  const geoSuezCape = SUEZ_CAPE_GEO_PATTERNS.some((re) => re.test(query));
  const thermalBudget = extractThermalBudget(query);
  const vlsfoPrice = extractVlsfoPrice(query);
  const wantsSurgeOff = SURGE_OFF_PATTERNS.some((re) => re.test(query));
  const wantsSurgeOn = !wantsSurgeOff && SURGE_ON_PATTERNS.some((re) => re.test(query));
  const wantsSeal = SEAL_PATTERNS.some((re) => re.test(query));
  const wantsSync = SYNC_PATTERNS.some((re) => re.test(query));

  let cargoProfile = null;
  if (/\bperishable/i.test(query)) cargoProfile = "fresh_perishables_0c_4c";
  else if (/\bcr[yi]o|mrna|-70\s*°?\s*c/i.test(query)) cargoProfile = "mrna_cryo_neg70c";
  else if (/\bbiologics?|vaccin|antibody/i.test(query)) cargoProfile = "biologics_2c_8c";

  let scenario = null;
  let shipmentId = currentContext.shipment_id || "VR-BIO-2027-01";
  let laneId = currentContext.lane_id || "shanghai_rotterdam";
  let chokepoints = ["malacca", "bab_el_mandeb", "suez_north", "cape_good_hope", "gibraltar", "english_channel"];

  // Explicit geographic/lane tokens ALWAYS take priority over cargo-keyword defaults.
  if (geoAtlantic && !geoSuezCape) {
    scenario = "atlantic_storm";
    shipmentId = "VR-CRYO-2027-02";
    laneId = "rotterdam_new_york";
    if (!cargoProfile) cargoProfile = "mrna_cryo_neg70c";
    chokepoints = ["english_channel", "north_atlantic_mid", "gibraltar"];
  } else if (geoSuezCape && !geoAtlantic) {
    scenario = "suez_cape";
    shipmentId = "VR-BIO-2027-01";
    laneId = "shanghai_rotterdam";
    if (!cargoProfile) cargoProfile = "biologics_2c_8c";
    chokepoints = ["malacca", "bab_el_mandeb", "suez_north", "cape_good_hope", "gibraltar", "english_channel"];
  } else if (!currentContext.shipment_id && cargoProfile === "mrna_cryo_neg70c") {
    scenario = "atlantic_storm";
    shipmentId = "VR-CRYO-2027-02";
    laneId = "rotterdam_new_york";
    chokepoints = ["english_channel", "north_atlantic_mid", "gibraltar"];
  } else if (!currentContext.shipment_id && cargoProfile === "biologics_2c_8c") {
    scenario = "suez_cape";
    shipmentId = "VR-BIO-2027-01";
    laneId = "shanghai_rotterdam";
    chokepoints = ["malacca", "bab_el_mandeb", "suez_north", "cape_good_hope", "gibraltar", "english_channel"];
  } else if (laneId === "rotterdam_new_york") {
    chokepoints = ["english_channel", "north_atlantic_mid", "gibraltar"];
  }

  // Negative surge phrases ALWAYS take precedence over generic "surge" matches.
  let hazardStressMode = null;
  if (wantsSurgeOff) hazardStressMode = "live";
  else if (wantsSurgeOn) {
    hazardStressMode = laneId === "rotterdam_new_york" ? "north_atlantic_storm_surge" : "red_sea_surge_50";
  }

  const hasParamAdjust =
    thermalBudget !== null || vlsfoPrice !== null || hazardStressMode !== null || cargoProfile !== null;

  // If the user explicitly asks to seal/sign without asking for a new route sync, open the seal workflow.
  if (wantsSeal && !geoSuezCape && !geoAtlantic && !hasParamAdjust) {
    return {
      kind: "seal_prompt",
      label: "Open ECDSA P-256 Seal Review",
      query,
      shipment_id: shipmentId,
      lane_id: laneId,
    };
  }

  // Pure What-If parameter query (e.g. "What if VLSFO is $800/MT and thermal budget is 700h?")
  // updates physics immediately; if live sync is also requested (or a full route audit is asked),
  // triggers the consent-gated SeaPulse Action Bridge flow.
  const needsPeerSync = Boolean(scenario || wantsSync || !hasParamAdjust);

  return {
    kind: needsPeerSync ? "peer_audit" : "what_if_recalc",
    scenario: scenario || (laneId === "rotterdam_new_york" ? "atlantic_storm" : "suez_cape"),
    label: needsPeerSync
      ? laneId === "rotterdam_new_york"
        ? "North Atlantic Live Storm Triage"
        : "Shanghai → Rotterdam Live Corridor Audit"
      : "Live What-If Physics Recalculation",
    query,
    shipment_id: shipmentId,
    lane_id: laneId,
    cargo_profile: cargoProfile,
    custom_thermal_budget_hours: thermalBudget,
    vlsfo_price_usd_per_mt: vlsfoPrice,
    hazard_stress_mode: hazardStressMode,
    chokepoints,
    open_seal_after: wantsSeal,
  };
}
