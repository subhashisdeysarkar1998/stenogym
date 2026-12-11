const ALLOWED_ORIGIN_RE = /^https?:\/\/(?:(?:www\.)?stenogym\.com|[a-z0-9-]+\.netlify\.app|localhost(?::\d+)?|127\.0\.0\.1(?::\d+)?)$/i;

function getSafeCorsHeaders(req) {
    const origin = req.headers.get("origin") || "";
    const allowed = origin && ALLOWED_ORIGIN_RE.test(origin) ? origin : "https://stenogym.com";
    return {
        "Access-Control-Allow-Origin": allowed,
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Vary": "Origin"
    };
}

function isOriginPermitted(req) {
    const origin = req.headers.get("origin") || "";
    const referer = req.headers.get("referer") || "";
    if (origin) return ALLOWED_ORIGIN_RE.test(origin);
    if (referer) {
        try {
            return ALLOWED_ORIGIN_RE.test(new URL(referer).origin);
        } catch {
            return false;
        }
    }
    return true;
}

// netlify/functions/upload-image.mjs
export default async (req) => {
    const cors = getSafeCorsHeaders(req);
    if (req.method === "OPTIONS") return new Response("", { status: 204, headers: cors });
    if (req.method !== "POST") return new Response("Method Not Allowed", { status: 405, headers: cors });
    if (!isOriginPermitted(req)) return new Response(JSON.stringify({ error: "Forbidden origin" }), { status: 403, headers: { ...cors, "Content-Type": "application/json" } });

    try {
        const body = await req.json();
        const apiKey = process.env.IMGBB_API_KEY;

        if (!apiKey) throw new Error("IMGBB_API_KEY is missing from Netlify environment variables.");

        // ImgBB accepts base64 image data via URLSearchParams
        const params = new URLSearchParams();
        params.append('image', body.image);

        const response = await fetch(`https://api.imgbb.com/1/upload?key=${apiKey}`, {
            method: 'POST',
            body: params
        });

        const data = await response.json();
        
        return new Response(JSON.stringify(data), {
            status: 200,
            headers: { ...cors, "Content-Type": "application/json" }
        });

    } catch (error) {
        console.error("Upload Error:", error);
        return new Response(JSON.stringify({ error: error.message }), { 
            status: 500,
            headers: { ...cors, "Content-Type": "application/json" }
        });
    }
};

export const config = { path: "/api/upload-image" };