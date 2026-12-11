import { expect, test } from "vitest";
import { parseMetadata, captureTime, DEFAULT_ZONE, timeWarning } from "./capture-time";

test("keeps unzoned camera time and converts offsets and file times into project time", () => {
  const tags = { DateTimeOriginal: "2026:12:11 01:15:20" };
  expect(captureTime(tags, 0, DEFAULT_ZONE).time).toBe("2026-12-11 01:15:20");
  expect(captureTime({ ...tags, OffsetTimeOriginal: "+00:00" }, 0, DEFAULT_ZONE).time).toBe("2026-12-10 15:15:20");
  expect(captureTime({ DateTimeOriginal: "invalid" }, Date.parse("2026-12-11T01:15:20Z"), DEFAULT_ZONE)).toEqual({
    time: "2026-12-10 15:15:20",
    source: "File modified",
  });
  expect(timeWarning("2026-12-11 05:00:00", "2026-12-11 04:00:00")).toMatch(/earlier/);
  expect(timeWarning("2026-12-11 05:00:00", "2026-12-11 08:00:00")).toMatch(/hour/);
});

test("reads original time and explicit offset from a JPEG EXIF segment", async () => {
  const jpeg = Buffer.from(
    "/9j/4QBbRXhpZgAASUkqAAgAAAABAGmHBAABAAAAGgAAAAAAAAACAAOQAgAUAAAAOAAAABGQAgAHAAAATAAAAAAAAAAyMDI2OjEyOjExIDA1OjMwOjAwACswMDowMAD/2Q==",
    "base64",
  );
  expect(captureTime(await parseMetadata(Uint8Array.from(jpeg)), 0, DEFAULT_ZONE)).toEqual({
    time: "2026-12-10 19:30:00",
    source: "EXIF",
  });
});
