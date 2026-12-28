// SeaPulse Marine Oracle v3.1 — Live Sonar 8-Chokepoint Global Map, Cross-Origin Telemetry Listener,
// Scannable 8-Chokepoint Subgrid, Collapsed Action Bridge Drawer, and Official Runtime Mount.
import { App } from "./script.js";
import { CHOKEPOINTS, CHOKEPOINT_IDS, sha256Hex, verifyTelemetryDigest } from "./src/marine-telemetry.js";
import {
  WORLD_COASTLINE_POLYGONS,
  WORLD_VIEWPORT,
  projectWorldPoint,
} from "./src/world-coastlines.js";

const SVG_NS = "http://www.w3.org/2000/svg";

const MAP_VIEWPORT = Object.freeze({ ...WORLD_VIEWPORT, height: 385, padY: 12 });

const MAP_LABEL_OFFSETS = {
  panama_pacific: { label: "Panama", dx: -16, dy: 22, anchor: "end" },
  north_atlantic_mid: { label: "Mid-N. Atlantic", dx: -18, dy: -20, anchor: "end" },
  english_channel: { label: "Dover Strait", dx: 18, dy: -22, anchor: "start" },
  gibraltar: { label: "Gibraltar", dx: -18, dy: 22, anchor: "end" },
  suez_north: { label: "Suez North", dx: 18, dy: -20, anchor: "start" },
  bab_el_mandeb: { label: "Bab el-Mandeb", dx: 22, dy: 20, anchor: "start" },
  cape_good_hope: { label: "Cape of Good Hope", dx: 22, dy: 14, anchor: "start" },
  malacca: { label: "Malacca", dx: 18, dy: 22, anchor: "start" },
};

export class AssistantMount {
  static GREETING =
    "I can read live marine wave height, swell, 10m wind, Douglas/Beaufort sea-state ratings, hazard scores, and speed-penalty factors across 8 global maritime chokepoints.";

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
      const needsKey = AssistantMount.needsKey(booted.engine);
      if (status) {
        status.textContent = needsKey
          ? "Cognizant official runtime connected (3 read-only bridge actions). Configure ⚙ AI model settings for live BYOK chat."
          : "Assistant connected to SeaPulse Marine Oracle.";
      }
      if (!needsKey) AssistantMount.greet();
      return booted.engine;
    } catch (error) {
      if (status) status.textContent = "The assistant could not load. You can still use the live telemetry map above.";
      console.error("SeaPulse assistant startup failed:", error?.message || String(error));
      return null;
    }
  }

  static needsKey(engine) {
    return !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
  }

  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) first.textContent = AssistantMount.GREETING;
  }

  static async review(items) {
    const confirmed = await AssistantMount.defaultReview(items);
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  static async consent(info) {
    const answer = AssistantMount.defaultConsent(info);
    AssistantMount.focusConsentCard();
    const decision = await answer;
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

  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }
}

function bandClass(band) {
  const key = String(band || "Low").toLowerCase();
  if (key === "severe") return "severe";
  if (key === "high") return "high";
  if (key === "moderate") return "moderate";
  return "low";
}

function hazardColor(score) {
  if (score >= 75) return "#9c1b2e";
  if (score >= 50) return "#c9462d";
  if (score >= 25) return "#c58214";
  return "#556673";
}

function formatCoord(lat, lon) {
  return `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? "E" : "W"}`;
}

function cleanScaleLabel(label) {
  return String(label || "").replace(/\s*\(([^)]+)\)/g, ", $1").trim();
}

function shortDigest(digest) {
  if (!digest || digest.length < 28) return digest || "awaiting live digest…";
  return `${digest.slice(0, 23)}…${digest.slice(-8)}`;
}

function initSeaPulseUI() {
  const mapSvg = document.querySelector("#seapulse-global-map-svg");
  const grid = document.querySelector("#chokepoint-grid");
  const compareSelector = document.querySelector("#compare-selector");
  const compareOutput = document.querySelector("#compare-output");
  const compareSummaryMeta = document.querySelector("#compare-summary-meta");
  const inspectorDrawer = document.querySelector("#bridge-inspector-drawer");
  const inspectorSummaryMeta = document.querySelector("#inspector-summary-meta");
  const inspectorSummaryPill = document.querySelector("#inspector-summary-pill");
  const btnTopbarDev = document.querySelector("#btn-topbar-dev");
  const payloadBox = document.querySelector("#latest-payload-json");
  const feedStatus = document.querySelector("#oracle-feed-status");
  const topbarFeedPill = document.querySelector("#topbar-feed-pill");
  const oracleListenerText = document.querySelector("#oracle-listener-text");
  const networkUrlEl = document.querySelector("#oracle-network-url");
  const manifestHashEl = document.querySelector("#oracle-manifest-hash");
  const hoconSnippetEl = document.querySelector("#peer-hocon-snippet");

  const focusedRiskChip = document.querySelector("#focused-risk-chip");
  const focusedName = document.querySelector("#focused-name");
  const focusedCoords = document.querySelector("#focused-coords");
  const focusedSourceTag = document.querySelector("#focused-source-tag");
  const focusedScales = document.querySelector("#focused-scales");
  const focusedDigest = document.querySelector("#focused-digest");
  const btnCopyFocusedDigest = document.querySelector("#btn-copy-focused-digest");
  const focusedMetricsRow = document.querySelector("#focused-metrics-row");
  const btnFocusedRefresh = document.querySelector("#btn-focused-refresh");

  if (!grid || !compareSelector) return;

  let copyResetTimer = null;
  btnCopyFocusedDigest?.addEventListener("click", async () => {
    const fullDigest = focusedDigest?.dataset?.fullDigest || "";
    if (!fullDigest) return;
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(fullDigest);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      const ta = document.createElement("textarea");
      ta.value = fullDigest;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.append(ta);
      ta.select();
      try {
        copied = document.execCommand("copy");
      } catch {
        copied = false;
      }
      ta.remove();
    }
    if (copyResetTimer) clearTimeout(copyResetTimer);
    btnCopyFocusedDigest.textContent = copied ? "Copied ✓" : "Copy Failed";
    btnCopyFocusedDigest.classList.toggle("is-copied", copied);
    copyResetTimer = setTimeout(() => {
      btnCopyFocusedDigest.textContent = "Copy SHA-256";
      btnCopyFocusedDigest.classList.remove("is-copied");
    }, 1600);
  });

  function syncInspectorToggleLabels() {
    if (!inspectorDrawer) return;
    const open = Boolean(inspectorDrawer.open);
    if (btnTopbarDev) {
      btnTopbarDev.setAttribute("aria-expanded", String(open));
      btnTopbarDev.textContent = open ? "Developer & Action Bridge ▴" : "Developer & Action Bridge ▾";
    }
    if (inspectorSummaryPill) {
      inspectorSummaryPill.textContent = open ? "Action Bridge · CORS * ▴" : "Action Bridge · CORS * ▾";
    }
  }

  btnTopbarDev?.addEventListener("click", () => {
    if (!inspectorDrawer) return;
    inspectorDrawer.open = !inspectorDrawer.open;
    syncInspectorToggleLabels();
    if (inspectorDrawer.open) inspectorDrawer.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  inspectorDrawer?.addEventListener("toggle", () => {
    syncInspectorToggleLabels();
  });

  const baseUrl = new URL("./", window.location.href).href.replace(/\/$/, "");
  const liveNetworkUrl = `${baseUrl}/seapulse_oracle`;
  if (networkUrlEl) networkUrlEl.textContent = liveNetworkUrl;
  if (hoconSnippetEl) {
    hoconSnippetEl.textContent =
      `"tools": [\n  "${liveNetworkUrl}"\n]\n"link_labels": {\n  "${liveNetworkUrl}": "SeaPulse Marine Oracle"\n}`;
  }

  fetch("./agent-manifest.json")
    .then((r) => r.text())
    .then((txt) => sha256Hex(txt))
    .then((hex) => {
      if (manifestHashEl) manifestHashEl.textContent = `sha256:${hex.slice(0, 16)}…${hex.slice(-8)}`;
    })
    .catch(() => {
      if (manifestHashEl) manifestHashEl.textContent = "unavailable";
    });

  const selectedCompare = new Set(["bab_el_mandeb", "cape_good_hope", "north_atlantic_mid"]);
  compareSelector.textContent = "";
  for (const id of CHOKEPOINT_IDS) {
    const st = CHOKEPOINTS[id];
    const label = document.createElement("label");
    label.className = "check-pill";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = id;
    input.checked = selectedCompare.has(id);
    input.addEventListener("change", () => {
      if (input.checked) selectedCompare.add(id);
      else selectedCompare.delete(id);
    });
    const span = document.createElement("span");
    span.textContent = st.name;
    label.append(input, span);
    compareSelector.append(label);
  }

  function renderGlobalMap(state) {
    if (!mapSvg) return;
    mapSvg.textContent = "";
    const vp = MAP_VIEWPORT;
    const proj = (lat, lon) => projectWorldPoint(lat, lon, vp);

    const makeEl = (tag, attrs = {}) => {
      const el = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
      return el;
    };

    const defs = makeEl("defs");
    const grad = makeEl("linearGradient", { id: "sp-ocean-bg", x1: "0%", y1: "0%", x2: "0%", y2: "100%" });
    grad.append(
      makeEl("stop", { offset: "0%", "stop-color": "#edf4f8" }),
      makeEl("stop", { offset: "100%", "stop-color": "#e3eef4" }),
    );
    defs.append(grad);

    const clip = makeEl("clipPath", { id: "sp-map-clip" });
    clip.append(makeEl("rect", { x: 0, y: 0, width: 1120, height: 385 }));
    defs.append(clip);
    mapSvg.append(defs);

    mapSvg.append(makeEl("rect", { x: 0, y: 0, width: 1120, height: 385, fill: "url(#sp-ocean-bg)" }));

    const layer = makeEl("g", { "clip-path": "url(#sp-map-clip)" });
    const landGroup = makeEl("g", { fill: "#dfe3db", stroke: "#b8c4bc", "stroke-width": 0.95, "stroke-linejoin": "round" });
    for (const ring of WORLD_COASTLINE_POLYGONS) {
      const pts = ring.map(([lon, lat]) => proj(lat, lon).join(",")).join(" ");
      landGroup.append(makeEl("polygon", { points: pts }));
    }
    layer.append(landGroup);

    const gridGroup = makeEl("g");
    for (const lon of vp.majorLons) {
      const [x] = proj(0, lon);
      const isPM = lon === 0;
      gridGroup.append(makeEl("line", {
        x1: x, y1: 0, x2: x, y2: 385,
        stroke: isPM ? "#9bb3c2" : "#b8ccd8", "stroke-width": isPM ? 0.9 : 0.65, "stroke-opacity": 0.38,
        ...(isPM ? { "stroke-dasharray": "4 4" } : {}),
      }));
      const lbl = makeEl("text", { x: x + 4, y: 376, "font-size": 8.5, "font-weight": 600, "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace", fill: "#69808f" });
      lbl.textContent = lon === 0 ? "0°" : `${Math.abs(lon)}°${lon > 0 ? "E" : "W"}`;
      gridGroup.append(lbl);
    }
    for (const lat of vp.majorLats) {
      const [, y] = proj(lat, 0);
      const isEQ = lat === 0;
      gridGroup.append(makeEl("line", {
        x1: 0, y1: y, x2: 1120, y2: y,
        stroke: isEQ ? "#9bb3c2" : "#b8ccd8", "stroke-width": isEQ ? 0.9 : 0.65, "stroke-opacity": 0.38,
        ...(isEQ ? { "stroke-dasharray": "4 4" } : {}),
      }));
      const lbl = makeEl("text", { x: 10, y: y - 4, "font-size": 8.5, "font-weight": 600, "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace", fill: "#69808f" });
      lbl.textContent = lat === 0 ? "0° EQ" : `${Math.abs(lat)}°${lat > 0 ? "N" : "S"}`;
      gridGroup.append(lbl);
    }
    layer.append(gridGroup);

    for (const b of vp.basins) {
      const [bx, by] = proj(b.lat, b.lon);
      const txt = makeEl("text", { x: bx, y: by, "text-anchor": "middle", "font-size": 10, "font-weight": 700, "font-style": "italic", "letter-spacing": "0.18em", fill: "#5f7f93", opacity: 0.6 });
      txt.textContent = b.label;
      layer.append(txt);
    }

    // Subtle sonar telemetry coverage rings around each monitored chokepoint (strictly marine radar aesthetic)
    const rangeGroup = makeEl("g", { fill: "none", stroke: "#1b4d6b", "stroke-width": 0.85, "stroke-opacity": 0.18, "stroke-dasharray": "3 4" });
    for (const id of CHOKEPOINT_IDS) {
      const pt = CHOKEPOINTS[id];
      const [rx, ry] = proj(pt.lat, pt.lon);
      rangeGroup.append(makeEl("circle", { cx: rx, cy: ry, r: 22 }));
    }
    layer.append(rangeGroup);

    mapSvg.append(layer);

    const datumText = makeEl("text", { x: 1106, y: 20, "text-anchor": "end", "font-size": 8.5, "font-weight": 600, "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace", fill: "#627a89" });
    datumText.textContent = "WGS-84 GLOBAL MARITIME NETWORK · 8 LIVE OPEN-METEO BEACONS";
    mapSvg.append(datumText);

    function buildElbow(x, y, edgeX, edgeY) {
      const dy = edgeY - y;
      const dx = edgeX - x;
      if (Math.abs(dx) < 6 || Math.abs(dy) < 4) return `M ${x} ${y} L ${edgeX} ${edgeY}`;
      const diag = Math.min(Math.abs(dy), Math.abs(dx) * 0.55);
      const kneeX = Number((x + Math.sign(dx) * diag).toFixed(1));
      return `M ${x} ${y} L ${kneeX} ${edgeY} L ${edgeX} ${edgeY}`;
    }

    const radarLayer = makeEl("g", { class: "map-radar-layer", "pointer-events": "none" });
    mapSvg.append(radarLayer);

    let idx = 0;
    for (const item of state.chokepoints) {
      const snap = item.latest_snapshot;
      const isSelected = state.selected_chokepoint === item.id;
      const [x, y] = proj(item.coordinates.lat, item.coordinates.lon);
      const fill = snap ? hazardColor(snap.hazard_score) : "#1b4d6b";
      const off = MAP_LABEL_OFFSETS[item.id] || { label: item.name, dx: 18, dy: 18, anchor: "start" };
      const labelText = snap ? `${off.label} · H${snap.hazard_score}` : off.label;
      const estW = labelText.length * 6.5 + 16;
      let lx = x + off.dx;
      const ly = Math.max(38, Math.min(354, y + off.dy));
      if (off.anchor === "start" && lx + estW > 1096) lx = 1096 - estW;
      if (off.anchor === "end" && lx - estW < 24) lx = 24 + estW;
      const rectX = off.anchor === "end" ? lx - estW + 5 : lx - 5;
      const edgeX = off.anchor === "end" ? rectX + estW : rectX;
      const edgeY = ly - 3;

      radarLayer.append(
        makeEl("circle", {
          cx: x, cy: y, r: isSelected ? 12 : 9.5, fill: "none", stroke: fill, "stroke-width": 1.7,
          class: "beacon-radar-wave", style: `animation-delay:${(idx * 0.34).toFixed(2)}s`,
        }),
        makeEl("circle", {
          cx: x, cy: y, r: isSelected ? 11 : 8.5, fill: "none", stroke: fill, "stroke-width": 1.1,
          class: "beacon-sonar-echo", style: `animation-delay:${(idx * 0.34 + 0.85).toFixed(2)}s`,
        }),
      );

      const g = makeEl("g", {
        class: `map-beacon${isSelected ? " is-selected" : ""}`,
        role: "button",
        tabindex: "0",
        "data-chokepoint": item.id,
        "aria-label": `${item.name}${snap ? `, hazard score ${snap.hazard_score}, wave ${snap.metrics.wave_height_m}m` : ""}`,
      });
      g.append(
        makeEl("path", { d: buildElbow(x, y, edgeX, edgeY), fill: "none", stroke: isSelected ? "#13202a" : "#627d8e", "stroke-width": isSelected ? 1.5 : 1.05, "pointer-events": "none" }),
        makeEl("circle", { cx: edgeX, cy: edgeY, r: 2.0, fill: isSelected ? "#13202a" : "#627d8e", "pointer-events": "none" }),
        makeEl("circle", { cx: x, cy: y, r: 14, fill: "transparent", class: "beacon-hit-dot" }),
        makeEl("circle", { cx: x, cy: y, r: isSelected ? 11.5 : 8.5, fill, "fill-opacity": isSelected ? 0.28 : 0.2, "pointer-events": "none" }),
        makeEl("circle", { cx: x, cy: y, r: isSelected ? 6.2 : 5.0, fill, stroke: "#ffffff", "stroke-width": 2, "pointer-events": "none" }),
        makeEl("rect", { class: "beacon-pill-rect", x: rectX, y: ly - 13, width: estW, height: 19, rx: 5, fill: "#ffffff", "fill-opacity": 0.96, stroke: "#b5c8d4", "stroke-width": 1 }),
      );
      const textEl = makeEl("text", { class: "beacon-pill-text", x: lx, y: ly, "text-anchor": off.anchor, "font-size": 10.5, "font-weight": 700, fill: "#13202a" });
      textEl.textContent = labelText;
      g.append(textEl);

      const selectThis = () => App.page.selectChokepoint(item.id);
      g.addEventListener("click", selectThis);
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectThis(); } });
      mapSvg.append(g);
      idx += 1;
    }
  }

  function renderFocusedStation(state) {
    const active = state.chokepoints.find((c) => c.id === state.selected_chokepoint) || state.chokepoints[0];
    if (!active) return;
    const snap = active.latest_snapshot;
    const bClass = snap ? bandClass(snap.risk_band) : "low";

    if (focusedRiskChip) {
      focusedRiskChip.className = `band-chip band-${bClass}`;
      focusedRiskChip.textContent = snap ? `${snap.risk_band} ${snap.hazard_score}` : "Syncing";
    }
    if (focusedName) focusedName.textContent = active.name;
    if (focusedCoords) focusedCoords.textContent = `${formatCoord(active.coordinates.lat, active.coordinates.lon)} · ${active.region}`;
    if (focusedSourceTag) {
      focusedSourceTag.className = `source-tag${snap?.source === "open_meteo_live" ? " is-live" : ""}`;
      focusedSourceTag.textContent = snap ? (snap.source === "open_meteo_live" ? "OPEN-METEO LIVE" : snap.source.toUpperCase()) : "SYNCING";
    }
    if (focusedScales) {
      focusedScales.textContent = snap
        ? `Douglas ${snap.scales.douglas_degree} (${cleanScaleLabel(snap.scales.douglas_label)}) · Beaufort ${snap.scales.beaufort_force} (${cleanScaleLabel(snap.scales.beaufort_label)})`
        : "Fetching live Douglas / Beaufort sea state…";
    }
    if (focusedDigest) {
      const digestLabel = shortDigest(snap?.snapshot_digest);
      focusedDigest.textContent = snap
        ? active.digest_verified
          ? `${digestLabel} ✓`
          : `${digestLabel} (MISMATCH)`
        : digestLabel;
      focusedDigest.title = snap?.snapshot_digest || "";
      focusedDigest.dataset.fullDigest = snap?.snapshot_digest || "";
      focusedDigest.dataset.digestVerified = String(Boolean(active.digest_verified));
    }
    if (focusedMetricsRow) {
      focusedMetricsRow.textContent = "";
      for (const [k, v] of [
        ["Wave Hs", snap ? `${snap.metrics.wave_height_m} m` : "—"],
        ["Wind 10m", snap ? `${snap.metrics.wind_speed_kt} kt` : "—"],
        ["Swell", snap ? `${snap.metrics.swell_height_m} m` : "—"],
        ["Speed Factor", snap ? `${(snap.speed_penalty_factor * 100).toFixed(1)}%` : "—"],
        ["72h Peak", snap ? `${snap.forecast_72h.peakWaveHeightM} m` : "—"],
      ]) {
        const div = document.createElement("div");
        div.className = "focused-metric";
        const ke = document.createElement("span");
        ke.className = "focused-metric-k";
        ke.textContent = k;
        const ve = document.createElement("span");
        ve.className = "focused-metric-v";
        ve.textContent = v;
        div.append(ke, ve);
        focusedMetricsRow.append(div);
      }
    }
  }

  function renderGrid(state) {
    grid.textContent = "";
    let liveCount = 0;
    let totalLoaded = 0;
    let verifiedCount = 0;

    for (const item of state.chokepoints) {
      const snap = item.latest_snapshot;
      const digestVerified = Boolean(snap && item.digest_verified === true);
      if (snap) {
        totalLoaded += 1;
        if (snap.source === "open_meteo_live") liveCount += 1;
        if (digestVerified) verifiedCount += 1;
      }

      const card = document.createElement("article");
      card.className = `station-card${state.selected_chokepoint === item.id ? " is-selected" : ""}`;
      card.dataset.chokepoint = item.id;
      card.dataset.digest = snap ? snap.snapshot_digest : "";
      card.dataset.digestVerified = String(digestVerified);
      card.addEventListener("click", () => App.page.selectChokepoint(item.id));

      const top = document.createElement("div");
      top.className = "station-top";
      const titleWrap = document.createElement("div");
      const nameEl = document.createElement("div");
      nameEl.className = "station-name";
      nameEl.textContent = item.name;
      const regionEl = document.createElement("div");
      regionEl.className = "station-region";
      regionEl.textContent = item.region;
      titleWrap.append(nameEl, regionEl);

      const bClass = snap ? bandClass(snap.risk_band) : "low";
      const chip = document.createElement("span");
      chip.className = `band-chip band-${bClass}`;
      chip.textContent = snap ? `${snap.risk_band} ${snap.hazard_score}` : "Syncing";
      top.append(titleWrap, chip);

      const metrics = document.createElement("div");
      metrics.className = "station-metrics";
      const pair = document.createElement("span");
      pair.className = "station-metrics-pair";
      pair.textContent = snap ? `${snap.metrics.wave_height_m}m · ${snap.metrics.wind_speed_kt}kt` : "—";
      const speed = document.createElement("span");
      speed.className = "station-speed";
      speed.textContent = snap ? `${(snap.speed_penalty_factor * 100).toFixed(1)}% spd` : "";
      metrics.append(pair, speed);

      const track = document.createElement("div");
      track.className = "hazard-bar-track";
      const fill = document.createElement("div");
      fill.className = `hazard-bar-fill fill-${bClass}`;
      fill.style.width = `${snap ? snap.hazard_score : 0}%`;
      track.append(fill);

      card.append(top, metrics, track);
      grid.append(card);
    }

    if (totalLoaded > 0) {
      const fallbackCount = totalLoaded - liveCount;
      if (feedStatus) {
        feedStatus.className = `status-badge ${liveCount > 0 ? "status-live" : "status-fallback"}`;
        feedStatus.textContent =
          liveCount > 0 && fallbackCount > 0
            ? `${liveCount}/${totalLoaded} Live · ${fallbackCount}/${totalLoaded} WMO Fallback`
            : liveCount > 0
              ? `${liveCount}/${totalLoaded} Live Open-Meteo`
              : `${totalLoaded}/${totalLoaded} WMO Fallback`;
      }
      if (topbarFeedPill) {
        topbarFeedPill.className = `pill ${liveCount > 0 ? "pill-status-live" : "pill-status-neutral"}`;
        topbarFeedPill.textContent =
          liveCount > 0 && fallbackCount > 0
            ? `${liveCount}/${totalLoaded} Live · ${fallbackCount} WMO`
            : liveCount > 0
              ? `${liveCount}/${totalLoaded} Live`
              : `${totalLoaded}/${CHOKEPOINT_IDS.length} WMO`;
      }
      if (oracleListenerText) {
        const latestObs = state.chokepoints.find((c) => c.latest_snapshot?.observed_at_utc)?.latest_snapshot?.observed_at_utc;
        const utcStamp = latestObs ? `${latestObs.slice(11, 19)} UTC` : "live";
        const failedCount = totalLoaded - verifiedCount;
        oracleListenerText.textContent =
          failedCount === 0
            ? `Listening for Verified Cross-Origin Queries · ${verifiedCount}/${CHOKEPOINT_IDS.length} SHA-256 Digest Verified (${utcStamp})`
            : `Listening for Verified Cross-Origin Queries · ${verifiedCount}/${totalLoaded} SHA-256 Digest Verified (${failedCount} failed · ${utcStamp})`;
      }
    }
  }

  function renderComparison(comparison) {
    if (!compareOutput || !comparison) return;
    compareOutput.textContent = "";

    const table = document.createElement("table");
    table.className = "compare-table";
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    for (const heading of ["Chokepoint", "Wave / Wind", "Douglas / Beaufort", "Hazard", "Speed Penalty"]) {
      const th = document.createElement("th");
      th.textContent = heading;
      hr.append(th);
    }
    thead.append(hr);

    const tbody = document.createElement("tbody");
    const sorted = [...comparison.snapshots].sort((a, b) => a.hazard_score - b.hazard_score);
    for (const s of sorted) {
      const tr = document.createElement("tr");
      const c1 = document.createElement("td"); c1.textContent = s.name;
      const c2 = document.createElement("td"); c2.textContent = `${s.metrics.wave_height_m}m / ${s.metrics.wind_speed_kt}kt`;
      const c3 = document.createElement("td"); c3.textContent = `D${s.scales.douglas_degree} ${cleanScaleLabel(s.scales.douglas_label)} · B${s.scales.beaufort_force}`;
      const c4 = document.createElement("td");
      const badge = document.createElement("span");
      badge.className = `band-chip band-${bandClass(s.risk_band)}`;
      badge.textContent = `${s.risk_band} ${s.hazard_score}`;
      c4.append(badge);
      const c5 = document.createElement("td"); c5.textContent = `-${s.speed_loss_pct}% (${(s.speed_penalty_factor * 100).toFixed(1)}%)`;
      tr.append(c1, c2, c3, c4, c5);
      tbody.append(tr);
    }
    table.append(thead, tbody);

    const digestBar = document.createElement("div");
    digestBar.className = "compare-digest-bar";
    digestBar.textContent = `Safest: ${comparison.safest_chokepoint} | Highest Risk: ${comparison.highest_risk_chokepoint} | Spread: ${comparison.hazard_spread} pts | Digest: ${comparison.comparison_digest}`;

    compareOutput.append(table, digestBar);
    if (compareSummaryMeta) compareSummaryMeta.textContent = `Compared ${comparison.snapshots.length} stations at ${comparison.compared_at_utc.slice(11, 19)} UTC`;
    if (inspectorSummaryMeta) inspectorSummaryMeta.textContent = `Latest digest: ${shortDigest(comparison.comparison_digest)} · Safest: ${comparison.safest_chokepoint} vs Highest: ${comparison.highest_risk_chokepoint}`;
    if (payloadBox) payloadBox.textContent = JSON.stringify(comparison, null, 2);
  }

  App.page.subscribe((state) => {
    renderGlobalMap(state);
    renderFocusedStation(state);
    renderGrid(state);
    if (state.last_comparison) renderComparison(state.last_comparison);
  });

  btnFocusedRefresh?.addEventListener("click", async () => {
    const id = App.page.selectedId;
    btnFocusedRefresh.disabled = true;
    btnFocusedRefresh.textContent = "Fetching…";
    try {
      const res = await App.page.queryChokepoint(id);
      if (payloadBox) payloadBox.textContent = JSON.stringify(res, null, 2);
    } finally {
      btnFocusedRefresh.disabled = false;
      btnFocusedRefresh.textContent = "Refresh Station";
    }
  });

  document.querySelector("#btn-refresh-all")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = "Syncing…";
    try {
      const snaps = await App.page.refreshAll();
      if (payloadBox) {
        payloadBox.textContent = JSON.stringify({
          refreshed_stations: snaps.length,
          snapshots: snaps.map((s) => ({ chokepoint_id: s.chokepoint_id, source: s.source, hazard_score: s.hazard_score, snapshot_digest: s.snapshot_digest })),
        }, null, 2);
      }
    } finally {
      btn.disabled = false;
      btn.textContent = "Refresh All 8";
    }
  });

  async function runComparePreset(ids, { openDrawer = false } = {}) {
    selectedCompare.clear();
    for (const id of ids) selectedCompare.add(id);
    for (const cb of compareSelector.querySelectorAll("input[type='checkbox']")) {
      cb.checked = selectedCompare.has(cb.value);
    }
    const res = await App.page.compareChokepoints(ids);
    if (res.ok) {
      const compVer = await verifyTelemetryDigest(res);
      if (!compVer.valid && compareSummaryMeta) {
        compareSummaryMeta.textContent = "SHA-256 comparison digest verification failed.";
      }
      renderComparison(res);
      if (openDrawer && inspectorDrawer) {
        inspectorDrawer.open = true;
        inspectorDrawer.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  }

  document.querySelector("#btn-compare-suez-cape")?.addEventListener("click", () => void runComparePreset(["bab_el_mandeb", "suez_north", "cape_good_hope"], { openDrawer: true }));
  document.querySelector("#btn-compare-atlantic")?.addEventListener("click", () => void runComparePreset(["north_atlantic_mid", "english_channel", "gibraltar"], { openDrawer: true }));
  document.querySelector("#btn-run-compare")?.addEventListener("click", async () => {
    const ids = [...selectedCompare];
    if (ids.length < 2) { if (compareSummaryMeta) compareSummaryMeta.textContent = "Select at least 2 chokepoints."; return; }
    const res = await App.page.compareChokepoints(ids);
    if (res.ok) renderComparison(res);
  });

  const initState = App.page.getState();
  renderGlobalMap(initState);
  renderFocusedStation(initState);
  renderGrid(initState);
  void (async () => {
    await App.page.refreshAll();
    await runComparePreset(["bab_el_mandeb", "cape_good_hope", "north_atlantic_mid"], { openDrawer: false });
  })();
}

if (typeof window !== "undefined") {
  initSeaPulseUI();
  await AssistantMount.start();
}
