import { describe, expect, test, vi } from "vitest";
import { initDynamicSupabase, supabase } from "./supabase";

describe("supabase client initialization", () => {
  test("routes queries to the dynamically configured URL and ignores empty overrides", async () => {
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        requestedUrls.push(String(input));
        return Response.json([]);
      }),
    );

    initDynamicSupabase("https://custom-project.supabase.co", "custom-publishable-key");
    await supabase.from("cameras").select("*");
    expect(requestedUrls.at(-1)).toMatch(/^https:\/\/custom-project\.supabase\.co\/rest\/v1\/cameras/);

    initDynamicSupabase("", "");
    await supabase.from("cameras").select("*");
    expect(requestedUrls.at(-1)).toMatch(/^https:\/\/custom-project\.supabase\.co\/rest\/v1\/cameras/);
  });
});
