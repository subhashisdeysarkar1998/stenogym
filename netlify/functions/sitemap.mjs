// netlify/functions/sitemap.mjs
// 100% Automatic Dynamic Sitemap for stenogym.com
// Combines Core Hub Pages + Every Monthly/Special/Weekly /topics/:slug + Recent 14 /daily/YYYY-MM-DD pages
// Cached across all Netlify edge nodes via durable cache (6h fresh + 12h SWR)

const PROJECT_ID = "stenogym";
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const SITE_URL = "https://stenogym.com";

function getISTDateString(offsetDays = 0) {
    const now = new Date(Date.now() + offsetDays * 86400000);
    const ist = new Date(now.getTime() + 5.5 * 3600 * 1000);
    const yyyy = ist.getUTCFullYear();
    const mm = String(ist.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(ist.getUTCDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
}

function escapeXml(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
}

function urlNode(loc, lastmod, changefreq, priority) {
    return `  <url>\n    <loc>${escapeXml(loc)}</loc>\n    <lastmod>${escapeXml(lastmod)}</lastmod>\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n  </url>`;
}

export default async (req) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
        return new Response("Method Not Allowed", { status: 405 });
    }

    const today = getISTDateString(0);
    const nodes = [
        urlNode(`${SITE_URL}/`, today, "daily", "1.0"),
        urlNode(`${SITE_URL}/current-affairs.html`, today, "daily", "1.0"),
        urlNode(`${SITE_URL}/gk.html`, today, "weekly", "0.9"),
        urlNode(`${SITE_URL}/app.html`, today, "weekly", "0.9"),
        urlNode(`${SITE_URL}/generator.html`, today, "weekly", "0.9"),
        urlNode(`${SITE_URL}/scanner.html`, today, "weekly", "0.9"),
        urlNode(`${SITE_URL}/blog.html`, today, "weekly", "0.8"),
        urlNode(`${SITE_URL}/gear.html`, today, "weekly", "0.8"),
        urlNode(`${SITE_URL}/about.html`, today, "monthly", "0.6"),
        urlNode(`${SITE_URL}/contact.html`, today, "monthly", "0.6"),
        urlNode(`${SITE_URL}/privacy.html`, today, "monthly", "0.5"),
        urlNode(`${SITE_URL}/terms.html`, today, "monthly", "0.5")
    ];

    // 1. Fetch all published Monthly / Special / Weekly decks from ca_drills (metadata only — super fast!)
    try {
        const res = await fetch(`${FIRESTORE_BASE}:runQuery`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                structuredQuery: {
                    select: {
                        fields: [
                            { fieldPath: "cadence" },
                            { fieldPath: "timestamp" }
                        ]
                    },
                    from: [{ collectionId: "ca_drills" }],
                    where: {
                        fieldFilter: {
                            field: { fieldPath: "docType" },
                            op: "EQUAL",
                            value: { stringValue: "summary" }
                        }
                    }
                }
            })
        });
        if (res.ok) {
            const rows = await res.json();
            if (Array.isArray(rows)) {
                for (const row of rows) {
                    if (!row.document || !row.document.name) continue;
                    const docId = row.document.name.split("/").pop();
                    if (!docId) continue;
                    const f = row.document.fields || {};
                    const cadence = f.cadence?.stringValue || "monthly";
                    const ts = f.timestamp?.timestampValue ? String(f.timestamp.timestampValue).slice(0, 10) : today;
                    const prio = cadence === "special" ? "0.9" : cadence === "monthly" ? "0.85" : "0.75";
                    nodes.push(urlNode(`${SITE_URL}/topics/${encodeURIComponent(docId)}`, ts, "weekly", prio));
                }
            }
        }
    } catch (e) {}

    // 2. Fetch distinct published dates from daily_news over the last 14 days
    try {
        const cutoff = getISTDateString(-14);
        const dRes = await fetch(`${FIRESTORE_BASE}:runQuery`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                structuredQuery: {
                    select: { fields: [{ fieldPath: "date" }] },
                    from: [{ collectionId: "daily_news" }],
                    where: {
                        compositeFilter: {
                            op: "AND",
                            filters: [
                                { fieldFilter: { field: { fieldPath: "date" }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: cutoff } } },
                                { fieldFilter: { field: { fieldPath: "date" }, op: "LESS_THAN_OR_EQUAL", value: { stringValue: today } } }
                            ]
                        }
                    }
                }
            })
        });
        if (dRes.ok) {
            const drows = await dRes.json();
            const dates = new Set();
            if (Array.isArray(drows)) {
                for (const r of drows) {
                    const dt = r.document?.fields?.date?.stringValue;
                    if (dt && /^\d{4}-\d{2}-\d{2}$/.test(dt)) dates.add(dt);
                }
            }
            const sortedDates = Array.from(dates).sort().reverse().slice(0, 14);
            for (const dt of sortedDates) {
                nodes.push(urlNode(`${SITE_URL}/daily/${dt}`, dt, "daily", "0.7"));
            }
        }
    } catch (e) {}

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${nodes.join("\n")}\n</urlset>\n`;

    return new Response(xml, {
        status: 200,
        headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=0, must-revalidate",
            "Netlify-CDN-Cache-Control": "public, durable, s-maxage=21600, stale-while-revalidate=43200",
            "Netlify-Vary": "query="
        }
    });
};
