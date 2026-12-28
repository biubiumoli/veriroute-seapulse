// Registers SeaPulse Marine Oracle page-local site actions with the official runtime.
import { App } from "./script.js";

class SeaPulseSiteActions {
  static registerActions(actions) {
    actions.register(SeaPulseSiteActions.getOracleStateAction());
    actions.register(SeaPulseSiteActions.queryChokepointAction());
    actions.register(SeaPulseSiteActions.compareChokepointsAction());
  }

  static getOracleStateAction() {
    return {
      name: "get_oracle_state",
      description:
        "Read the SeaPulse Marine Oracle chokepoint catalog (8 global maritime chokepoints with coordinates), latest cached telemetry snapshots, page URL, and service metadata. Changes nothing. Call before answering about supported chokepoints or current oracle status.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => App.page.getState(),
    };
  }

  static queryChokepointAction() {
    return {
      name: "query_chokepoint_telemetry",
      description:
        "Fetch live Open-Meteo Marine wave/swell height and Forecast 10m wind/gust telemetry for one maritime chokepoint, computing Douglas Sea Scale (0-9), Beaufort Wind Scale (0-12), composite transit hazard score (0-100), naval speed-penalty factor, and SHA-256 snapshot digest. Read-only.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["chokepoint_id"],
        properties: {
          chokepoint_id: {
            type: "string",
            enum: App.page.chokepointIds(),
            description: "Maritime chokepoint ID from website_get_oracle_state.",
          },
        },
      },
      execute: (args) => App.page.queryChokepoint(args.chokepoint_id),
    };
  }

  static compareChokepointsAction() {
    return {
      name: "compare_chokepoints",
      description:
        "Fetch and compare live marine wave, wind, Douglas/Beaufort scales, composite hazard score (0-100), and speed-penalty factors across 2 to 8 maritime chokepoints in parallel. Returns ranked snapshots and a SHA-256 comparison digest. Read-only.",
      effect: "read",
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
              enum: App.page.chokepointIds(),
            },
            description: "List of 2 to 8 distinct maritime chokepoint IDs to compare side by side (duplicates are refused).",
          },
        },
      },
      execute: (args) => App.page.compareChokepoints(args.chokepoint_ids),
    };
  }
}

export const registerActions = SeaPulseSiteActions.registerActions;
