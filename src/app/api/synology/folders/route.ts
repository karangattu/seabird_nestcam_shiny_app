import { NextResponse } from "next/server";
import {
  buildSynologyBaseUrl,
  getSynologyUserMessage,
  getSynologyWorkarounds,
  isSynologyConfigError,
  listSynologyFolders,
} from "@/lib/synology";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const folder = new URL(request.url).searchParams.get("folder") ?? "";
    return NextResponse.json(await listSynologyFolders(folder));
  } catch (error) {
    if (isSynologyConfigError(error)) {
      return NextResponse.json({ message: error.message }, { status: 400 });
    }
    const targetUrl = buildSynologyBaseUrl({
      baseUrl: process.env.SYNOLOGY_BASE_URL,
      port: process.env.SYNOLOGY_PORT,
    });
    return NextResponse.json(
      {
        message: getSynologyUserMessage(error, { targetUrl, context: "folders" }),
        workarounds: getSynologyWorkarounds(error, "folders"),
      },
      { status: 502 },
    );
  }
}
