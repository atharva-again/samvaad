import { expect, it } from "vite-plus/test";
import { isSourceAllowed, useUIStore as store } from "./useUIStore";

it("reports a source as disabled after toggling it from all sources allowed", () => {
  store.setState({
    sources: [
      { id: 1, name: "Notes", type: "txt", size: "1 KB", uploadedAt: "", status: "synced" },
    ],
    allowedSourceIds: null,
  });
  const allowed = () => isSourceAllowed(store.getState().allowedSourceIds, "1");
  expect(allowed()).toBe(true);
  store.getState().toggleAllowedSource("1");
  expect(allowed()).toBe(false);
  store.getState().toggleAllowedSource("1");
  expect(allowed()).toBe(true);
});
