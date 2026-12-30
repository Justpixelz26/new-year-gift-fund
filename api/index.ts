import { getApp } from "../server/boot.js";
export const maxDuration = 60;

async function handle(req: Request) {
  const url = new URL(req.url, "https://localhost");
  const path = url.searchParams.get("__path") ?? url.pathname.replace(/^\/api\/?/, "");
  try {
    return await (await getApp())(req, path);
  } catch (e) {
    console.error("startup", (e as Error).message);
    return new Response(JSON.stringify({ error: "The gift fund's server isn't ready." }), { status: 503, headers: { "content-type": "application/json" } });
  }
}
export const GET = handle;
export const POST = handle;
