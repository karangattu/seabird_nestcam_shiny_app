import { describe, expect, test, vi } from "vitest";
// @ts-expect-error ESM script without declaration file
import { PING_TABLE, pingSupabase } from "./ping-supabase.mjs";

function mockClient(result: { data: unknown[] | null; error: { message: string } | null }) {
  const limit = vi.fn().mockResolvedValue(result);
  const select = vi.fn().mockReturnValue({ limit });
  const from = vi.fn().mockReturnValue({ select });
  return { client: { from } as any, from, select, limit };
}

describe("supabase daily ping", () => {
  test("reads one row from the ping table", async () => {
    const { client, from, select, limit } = mockClient({ data: [{ id: "1" }], error: null });

    await expect(pingSupabase(client)).resolves.toBe(1);
    expect(from).toHaveBeenCalledWith(PING_TABLE);
    expect(select).toHaveBeenCalledWith("id");
    expect(limit).toHaveBeenCalledWith(1);
  });

  test("throws when Supabase returns an error", async () => {
    const { client } = mockClient({ data: null, error: { message: "project is paused" } });

    await expect(pingSupabase(client)).rejects.toThrow("project is paused");
  });
});
