// Registers VeriRoute Desk site actions with the official Open Agentic Web runtime.
import { App } from "./script.js";

class VeriRouteSiteActions {
  static registerActions(actions) {
    actions.register(VeriRouteSiteActions.getShipmentStateAction());
    actions.register(VeriRouteSiteActions.syncVerifiedPeerTelemetryAction());
    actions.register(VeriRouteSiteActions.selectCorridorAction());
    actions.register(VeriRouteSiteActions.stageRerouteDraftAction());
    actions.register(VeriRouteSiteActions.issueRerouteAdvisoryAction());
  }

  static getShipmentStateAction() {
    return {
      name: "get_shipment_state",
      description:
        "Read the public VeriRoute Desk shipment catalog, active trade lane comparison (distance nm, speed loss, transit hours, cold-chain thermal margin, VLSFO fuel MT/USD, EU ETS EUR/USD, Net Safety Premium), staged draft, latest advisory receipt summary, SeaPulse Marine Oracle link, and current state_version. Excludes confidential sly_data. Call before answering about shipments or metrics, and again in the same turn before issuing an advisory.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => App.page.getState(),
    };
  }

  static syncVerifiedPeerTelemetryAction() {
    return {
      name: "sync_verified_peer_telemetry",
      description:
        "Fetch live chokepoint telemetry over SeaPulse Marine Oracle's cross-origin Action Bridge (after explicit visitor consent and manifest SHA-256 pinning), locally re-verify outer comparison_digest and every snapshot SHA-256 fail-closed, update page route physics, and bump state_version. Never accepts raw telemetry values. Reversible; does not issue an advisory.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          lane_id: {
            type: "string",
            enum: App.page.laneIds(),
            description: "Optional trade lane ID whose monitored chokepoints should be synced.",
          },
          chokepoint_ids: {
            type: "array",
            minItems: 2,
            maxItems: 8,
            "x-uniqueItems": true,
            items: {
              type: "string",
              enum: App.page.chokepointIds(),
            },
            description: "Optional list of 2 to 8 distinct chokepoint IDs to sync from SeaPulse.",
          },
        },
      },
      execute: (args) => App.page.syncVerifiedPeerTelemetry(args),
    };
  }

  static selectCorridorAction() {
    return {
      name: "select_corridor_comparison",
      description:
        "Call only when the visitor asks to switch or inspect a trade lane, shipment, cargo thermal profile, or thermal budget on the page. Recomputes deterministic Primary vs Resilient route physics and increments state_version. Reversible; does not issue an advisory.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          shipment_id: {
            type: "string",
            enum: App.page.shipmentIds(),
            description: "Shipment ID from website_get_shipment_state.",
          },
          lane_id: {
            type: "string",
            enum: App.page.laneIds(),
            description: "Trade lane ID: shanghai_rotterdam or rotterdam_new_york.",
          },
          cargo_profile: {
            type: "string",
            enum: App.page.cargoProfileIds(),
            description: "Cargo thermal profile ID.",
          },
          custom_thermal_budget_hours: {
            type: "integer",
            minimum: 72,
            maximum: 1500,
            description: "Optional cold-chain thermal budget in hours (72-1500).",
          },
        },
      },
      execute: (args) => App.page.selectCorridorComparison(args),
    };
  }

  static stageRerouteDraftAction() {
    return {
      name: "stage_reroute_draft",
      description:
        "Call only when the visitor asks to prepare or stage a reroute draft. Runs deterministic route physics with current SeaPulse telemetry to create a reviewable draft without finalizing or signing an advisory. Returns the staged draft and updated state_version.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["shipment_id", "selected_corridor"],
        properties: {
          shipment_id: {
            type: "string",
            enum: App.page.shipmentIds(),
            description: "Shipment ID from website_get_shipment_state.",
          },
          lane_id: {
            type: "string",
            enum: App.page.laneIds(),
            description: "Optional trade lane ID matching the shipment.",
          },
          cargo_profile: {
            type: "string",
            enum: App.page.cargoProfileIds(),
            description: "Optional cargo thermal profile ID.",
          },
          custom_thermal_budget_hours: {
            type: "integer",
            minimum: 72,
            maximum: 1500,
            description: "Optional cold-chain thermal budget in hours (72-1500); omits to keep the shipment's selected budget.",
          },
          selected_corridor: {
            type: "string",
            enum: [
              "primary",
              "resilient",
              "suez_red_sea",
              "cape_good_hope",
              "north_atlantic_direct",
              "southern_azores_track",
            ],
            description: "Proposed corridor: primary, resilient, or explicit corridor ID.",
          },
          dispatcher_note: {
            type: "string",
            minLength: 4,
            maxLength: 400,
            description: "Short technical rationale summarizing marine hazards and cold-chain thermal reserve.",
          },
        },
      },
      execute: (args) => App.page.stageRerouteDraft(args),
    };
  }

  static issueRerouteAdvisoryAction() {
    return {
      name: "issue_reroute_advisory",
      description:
        "Irreversibly issue and cryptographically seal (Web Crypto ECDSA P-256 + SHA-256) an official maritime reroute advisory. First ask for dispatcher_name and rationale if missing. In the turn you call it, first call website_get_shipment_state and pass its exact state_version as expected_version. The browser opens a confirmation dialog before sealing. Refuses stale expected_version without mutating state. Returns a transient non-confidential advisory_seal_id in sly_data for upstream agent handoff (not stored in the confidential shipper vault).",
      effect: "irreversible",
      slyData: {
        reads: [],
        writes: ["advisory_seal_id"],
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["shipment_id", "chosen_corridor", "dispatcher_name", "rationale", "expected_version"],
        properties: {
          shipment_id: {
            type: "string",
            enum: App.page.shipmentIds(),
            description: "Shipment ID from website_get_shipment_state.",
          },
          chosen_corridor: {
            type: "string",
            enum: [
              "primary",
              "resilient",
              "suez_red_sea",
              "cape_good_hope",
              "north_atlantic_direct",
              "southern_azores_track",
            ],
            description: "Corridor choice to seal: primary, resilient, or exact corridor ID.",
          },
          dispatcher_name: {
            type: "string",
            minLength: 2,
            maxLength: 80,
            description: "Name or callsign of the authorizing maritime dispatcher.",
          },
          rationale: {
            type: "string",
            minLength: 8,
            maxLength: 400,
            description: "Operational rationale bound into the ECDSA P-256 receipt.",
          },
          expected_version: {
            type: "integer",
            minimum: 1,
            description: "Exact state_version read in this turn from website_get_shipment_state or website_stage_reroute_draft.",
          },
        },
      },
      execute: (args) => App.page.issueRerouteAdvisory(args),
    };
  }
}

export const registerActions = VeriRouteSiteActions.registerActions;
