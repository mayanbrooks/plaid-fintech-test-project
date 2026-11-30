import { NextRequest, NextResponse } from "next/server";
import { configured, session } from "../../../lib/supabase";

export async function GET(request: NextRequest) {
  const token_hash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  if (configured() && token_hash && (type === "email" || type === "recovery")) {
    const { error } = await (await session(true)).auth.verifyOtp({ token_hash, type });
    if (!error) return NextResponse.redirect(new URL(type === "recovery" ? "/?view=password" : "/?view=app", request.url));
  }
  return NextResponse.redirect(new URL("/?view=login&status=expired", request.url));
}
