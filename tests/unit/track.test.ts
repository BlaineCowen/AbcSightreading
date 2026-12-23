import { afterEach, describe, expect, test } from "bun:test";
import { trackOnce, trackStep } from "../../src/lib/track";

const g = globalThis as Record<string, unknown>;
const had = { window: g.window, localStorage: g.localStorage };
afterEach(() => {
  for (const [k, v] of Object.entries(had)) v === undefined ? delete g[k] : (g[k] = v);
});

/** A page with or without the analytics (Layout leaves `va` out for a student). */
function page(withAnalytics: boolean) {
  const sent: unknown[][] = [];
  const m = new Map<string, string>();
  g.localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  g.window = withAnalytics ? { va: (...a: unknown[]) => sent.push(a) } : {};
  return { sent, stored: m };
}

describe("steps counted", () => {
  test("a student's page sends nothing and remembers nothing", () => {
    const { sent, stored } = page(false);
    trackStep("limit_reached", { tier: "free" });
    trackOnce("first_exercise", { page: "/sightreading" });
    expect(sent).toEqual([]);
    expect(stored.size).toBe(0);
  });

  test("the first exercise counts once", () => {
    const { sent } = page(true);
    trackOnce("first_exercise", { page: "/sightreading" });
    trackOnce("first_exercise", { page: "/choral-sightreading" });
    expect(sent).toEqual([["event", { name: "first_exercise", data: { page: "/sightreading" } }]]);
  });

  test("on the server, nothing breaks", () => {
    delete g.window;
    expect(() => { trackStep("sign_up"); trackOnce("first_exercise"); }).not.toThrow();
  });
});
