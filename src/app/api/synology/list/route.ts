import {
  getSynologyStatus,
  getSynologyUserMessage,
  isSynologyConfigError,
  listSynologyImages,
} from "@/lib/synology";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const folder = url.searchParams.get("folder") ?? "";
  const limit = Number(url.searchParams.get("limit") ?? 300);
  const offset = Number(url.searchParams.get("offset") ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 2000) {
    return NextResponse.json({ message: "Invalid image page." }, {status:400});
  }
  const status = getSynologyStatus();

  if (!status.configured) {
    return NextResponse.json({ ...status, images: [] });
  }

  try {
    const page = await listSynologyImages(folder || status.defaultFolder, limit, offset);
    return NextResponse.json({ ...status, ...page });
  } catch (error) {
    if (isSynologyConfigError(error)) {
      return NextResponse.json(
        { ...status, configured: false, images: [], message: error.message },
        { status: 400 },
      );
    }

    console.error(error);
    return NextResponse.json(
      { ...status, images: [], message: getSynologyUserMessage(error) },
      { status: 502 },
    );
  }
}
