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

export default async (req) => {
    const cors = getSafeCorsHeaders(req);
    if (req.method === "OPTIONS") return new Response("", { status: 204, headers: cors });
    if (req.method !== "POST") return new Response("Method Not Allowed", { status: 405, headers: cors });
    if (!isOriginPermitted(req)) return new Response(JSON.stringify({ error: "Forbidden origin" }), { status: 403, headers: { ...cors, "Content-Type": "application/json" } });
    try {
        const body = await req.json();
        const apiKey = process.env.GROQ_API_KEY;
        const url = `https://api.groq.com/openai/v1/chat/completions`;

        const prompt = `You are a Static GK expert for Indian SSC exams. 
Generate a comprehensive cheat sheet and 1 flashcard for the topic: "${body.prompt}".
Return ONLY a valid JSON object with this exact structure:
{
  "notesHtml": "<h3>Core Facts</h3><ul><li>Fact 1</li></ul>",
  "flashcardFront": "Question",
  "flashcardBack": "Answer",
  "flashcardContext": "Brief context"
}`;

        const response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` },
            body: JSON.stringify({ 
                model: "openai/gpt-oss-20b", 
                messages: [{ role: "user", content: prompt }],
                response_format: { type: "json_object" }
            })
        });

        const data = await response.json();
        return new Response(data.choices[0].message.content, {
            status: 200, headers: { ...cors, "Content-Type": "application/json" }
        });
    } catch (error) {
        return new Response(JSON.stringify({ error: error.message }), { status: 500 });
    }
};
export const config = { path: "/api/generate-gk" };