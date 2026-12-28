// Cross-origin Action Bridge for SeaPulse Marine Oracle.
// Shares all 3 public read-only marine telemetry actions with any Open Agentic Web site
// via callerOrigins: ["*"]. Runs inside a hidden iframe on SeaPulse's origin without DOM access.
import {
  CHOKEPOINTS,
  CHOKEPOINT_IDS,
  compareChokepointsTelemetry,
  fetchChokepointTelemetry,
} from "../src/marine-telemetry.js";

class SeaPulseBridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register(SeaPulseBridgeActions.getOracleStateAction());
    actions.register(SeaPulseBridgeActions.queryChokepointAction());
    actions.register(SeaPulseBridgeActions.compareChokepointsAction());
  }

  static getOracleStateAction() {
    return {
      name: "get_oracle_state",
      description:
        "Read the SeaPulse Marine Oracle catalog of 8 global maritime chokepoints, coordinates, and public telemetry metadata. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: SeaPulseBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => ({
        service: "SeaPulse Marine Oracle",
        protocol_profile: "Open Agentic Web MVP Profile 0.3",
        page_url: new URL("../", import.meta.url).href,
        bridge_policy: "Public read-only telemetry shared via callerOrigins ['*']",
        chokepoints: CHOKEPOINT_IDS.map((id) => {
          const s = CHOKEPOINTS[id];
          return {
            id: s.id,
            name: s.name,
            region: s.region,
            coordinates: { lat: s.lat, lon: s.lon },
            trade_corridor: s.tradeCorridor,
          };
        }),
      }),
    };
  }

  static queryChokepointAction() {
    return {
      name: "query_chokepoint_telemetry",
      description:
        "Fetch live Open-Meteo Marine and Forecast telemetry for one maritime chokepoint with Douglas Sea Scale (0-9), Beaufort Wind Scale (0-12), composite hazard score (0-100), speed-penalty factor, and SHA-256 digest.",
      effect: "read",
      availability: "bridge",
      callerOrigins: SeaPulseBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["chokepoint_id"],
        properties: {
          chokepoint_id: {
            type: "string",
            enum: [...CHOKEPOINT_IDS],
            description: "Maritime chokepoint ID to inspect.",
          },
        },
      },
      execute: (args) => fetchChokepointTelemetry(args.chokepoint_id),
    };
  }

  static compareChokepointsAction() {
    return {
      name: "compare_chokepoints",
      description:
        "Fetch and compare live marine wave/wind telemetry, Douglas/Beaufort scales, composite hazard scores (0-100), and speed-penalty factors across 2 to 8 maritime chokepoints.",
      effect: "read",
      availability: "bridge",
      callerOrigins: SeaPulseBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["chokepoint_ids"],
        properties: {
          chokepoint_ids: {
            type: "array",
            minItems: 2,
            maxItems: 8,
            "x-uniqueItems": true,
            items: {
              type: "string",
              enum: [...CHOKEPOINT_IDS],
            },
            description: "List of 2 to 8 distinct maritime chokepoint IDs to compare (duplicates are refused).",
          },
        },
      },
      execute: (args) => compareChokepointsTelemetry(args.chokepoint_ids),
    };
  }
}

export const registerActions = SeaPulseBridgeActions.registerActions;
