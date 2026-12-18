import { CORS } from "@/lib/api";
import { openapi } from "@/lib/openapi";

export function GET() {
  return new Response(JSON.stringify(openapi(), null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=3600", ...CORS },
  });
}
