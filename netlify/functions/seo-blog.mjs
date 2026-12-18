// netlify/functions/seo-blog.mjs (v2.2)
// Crawlable Server-Rendered Bilingual Blog Articles at /blog/:slug
// Upgrades (v2.2): Core Web Vitals optimization — hero image preconnect + high-priority preload,
// non-blocking Google Fonts, critical above-the-fold layout CSS to eliminate Desktop CLS,
// explicit dimensions on all images, lazy-loading for in-article images, and non-blocking GA4 placement.

const PROJECT_ID = "stenogym";
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const SITE_URL = "https://stenogym.com";

const CACHE_OK_HEADERS = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=0, must-revalidate",
    "Netlify-CDN-Cache-Control": "public, durable, s-maxage=60, stale-while-revalidate=120",
    "Netlify-Vary": "query=",
    "X-Content-Type-Options": "nosniff"
};

const CACHE_404_HEADERS = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=0, must-revalidate",
    "Netlify-CDN-Cache-Control": "public, durable, s-maxage=120",
    "Netlify-Vary": "query="
};

function parseFirestoreVal(val) {
    if (!val || typeof val !== "object") return null;
    if (val.stringValue !== undefined) return val.stringValue;
    if (val.booleanValue !== undefined) return val.booleanValue;
    if (val.integerValue !== undefined) return parseInt(val.integerValue, 10);
    if (val.doubleValue !== undefined) return parseFloat(val.doubleValue);
    if (val.timestampValue !== undefined) return val.timestampValue;
    if (val.arrayValue !== undefined) {
        return Array.isArray(val.arrayValue.values) ? val.arrayValue.values.map(parseFirestoreVal) : [];
    }
    if (val.mapValue !== undefined && val.mapValue.fields) {
        const out = {};
        for (const [k, v] of Object.entries(val.mapValue.fields)) out[k] = parseFirestoreVal(v);
        return out;
    }
    return null;
}

function formatFirestoreDoc(doc) {
    const out = {};
    if (doc && doc.fields) {
        for (const [k, v] of Object.entries(doc.fields)) out[k] = parseFirestoreVal(v);
    }
    return { id: doc?.name ? doc.name.split("/").pop() : "", ...out };
}

function escapeHtml(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function escapeJsStr(str) {
    return String(str ?? "")
        .replace(/\\/g, "\\\\")
        .replace(/'/g, "\\'")
        .replace(/"/g, "&quot;");
}

function sanitizeHttpUrl(url) {
    const raw = String(url || "").trim();
    return /^https?:\/\//i.test(raw) ? raw : "";
}

function getOriginSafe(url) {
    try {
        return url ? new URL(url).origin : "";
    } catch (e) {
        return "";
    }
}

function stripTags(html) {
    return String(html || "").replace(/<[^>]*>?/gm, " ").replace(/\s+/g, " ").trim();
}

function sanitizeServerHtml(html) {
    let clean = String(html || "")
        .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
        .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, "")
        .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, "")
        .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
        .replace(/javascript:/gi, "");
    clean = clean.replace(/<table\b/gi, '<div class="table-wrap"><table').replace(/<\/table>/gi, '</table></div>');
    // Ensure any inline body images are lazy-loaded and async-decoded so they never compete with the LCP cover
    clean = clean.replace(/<img\b(?![^>]*\bloading=)/gi, '<img loading="lazy" decoding="async"');
    return clean;
}

function getCategoryVisual(catName) {
    const lc = String(catName || "").toLowerCase();
    if (lc.includes("speed") || lc.includes("steno") || lc.includes("shorthand")) {
        return { grad: "from-indigo-700 via-blue-700 to-cyan-600", icon: "⚡", tag: "SPEED & STENO" };
    }
    if (lc.includes("exam") || lc.includes("ssc") || lc.includes("strategy") || lc.includes("prep")) {
        return { grad: "from-emerald-700 via-teal-700 to-cyan-600", icon: "🎯", tag: "EXAM STRATEGY" };
    }
    if (lc.includes("fundamental") || lc.includes("pitman") || lc.includes("basic") || lc.includes("grammar")) {
        return { grad: "from-violet-700 via-purple-700 to-fuchsia-600", icon: "✏️", tag: "FUNDAMENTALS" };
    }
    if (lc.includes("bank") || lc.includes("ibps") || lc.includes("rbi") || lc.includes("econ")) {
        return { grad: "from-amber-600 via-orange-600 to-rose-600", icon: "🏦", tag: "BANKING & GK" };
    }
    if (lc.includes("notif") || lc.includes("result") || lc.includes("cutoff") || lc.includes("alert")) {
        return { grad: "from-rose-700 via-pink-700 to-indigo-700", icon: "📢", tag: "EXAM UPDATE" };
    }
    return { grad: "from-slate-800 via-indigo-900 to-blue-800", icon: "📘", tag: "STUDY GUIDE" };
}

function extractCouponCode(p) {
    const text = `${p.badge || ""} ${p.note || ""}`;
    const m = text.match(/(?:code|coupon)\s*[:\-]?\s*([A-Z0-9]{4,16})\b/i);
    return m ? m[1].toUpperCase() : "";
}

function buildTocAndInjectIds(html, prefix = "sec") {
    const headings = [];
    let idx = 0;
    const processed = html.replace(/<(h[23])([^>]*)>([\s\S]*?)<\/\1>/gi, (match, tag, attrs, inner) => {
        const text = stripTags(inner);
        if (!text) return match;
        const slug = `${prefix}-${idx++}-${text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "section"}`;
        headings.push({ id: slug, text, isSub: tag.toLowerCase() === "h3" });
        const cleanAttrs = attrs.replace(/\sid\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
        return `<${tag}${cleanAttrs} id="${slug}">${inner}</${tag}>`;
    });
    return { html: processed, headings };
}

function extractTableRows(rows) {
    if (!Array.isArray(rows)) return [];
    return rows
        .map((r) => (Array.isArray(r) ? r : Array.isArray(r?.cells) ? r.cells : []))
        .filter((cells) => cells.length > 0 && cells.some((c) => String(c || "").trim() !== ""));
}

function renderStructuredTableHtml(tableData, isHi = false, headingId = "sec-comparison-table") {
    if (!tableData || typeof tableData !== "object") return "";
    const headers = isHi && Array.isArray(tableData.headers_hi) && tableData.headers_hi.length
        ? tableData.headers_hi
        : (Array.isArray(tableData.headers) ? tableData.headers : []);
    const rows = extractTableRows(isHi && Array.isArray(tableData.rows_hi) && tableData.rows_hi.length ? tableData.rows_hi : tableData.rows);
    if (headers.length === 0 || rows.length === 0) return "";
    const tblTitle = (isHi ? (tableData.title_hi || tableData.title) : tableData.title) || (isHi ? "त्वरित तुलना तालिका" : "Quick Reference Table");
    return `
        <section class="mt-8">
            <h2 id="${escapeHtml(headingId)}" class="text-xl sm:text-2xl font-black text-slate-900 dark:text-white pb-2 mb-4 border-b-2 border-slate-200 dark:border-slate-800 scroll-mt-24">${escapeHtml(tblTitle)}</h2>
            <div class="table-wrap">
                <table>
                    <thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead>
                    <tbody>
                        ${rows.map((cells) => `<tr>${headers.map((_, ci) => `<td>${escapeHtml(cells[ci] ?? "")}</td>`).join("")}</tr>`).join("")}
                    </tbody>
                </table>
            </div>
        </section>`;
}

function renderFaqsHtml(faqs, isHi = false, headingId = "sec-exam-faqs") {
    if (!Array.isArray(faqs) || faqs.length === 0) return "";
    const valid = faqs.filter((f) => f && String(f.q || "").trim() && String(f.a || "").trim());
    if (valid.length === 0) return "";
    return `
        <section class="mt-9 pt-2">
            <h2 id="${escapeHtml(headingId)}" class="text-xl sm:text-2xl font-black text-slate-900 dark:text-white pb-2 mb-4 border-b-2 border-slate-200 dark:border-slate-800 scroll-mt-24">
                ${isHi ? "❓ अक्सर पूछे जाने वाले प्रश्न (Exam FAQs)" : "❓ Frequently Asked Questions (Exam Doubts)"}
            </h2>
            <div class="space-y-3">
                ${valid.map((f, idx) => {
                    const qText = isHi ? (f.q_hi || f.q) : f.q;
                    const aText = isHi ? (f.a_hi || f.a) : f.a;
                    return `
                    <details class="group bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-4" ${idx === 0 ? "open" : ""}>
                        <summary class="flex items-center justify-between gap-3 cursor-pointer list-none font-black text-sm sm:text-base text-slate-900 dark:text-white">
                            <span>${idx + 1}. ${escapeHtml(qText)}</span>
                            <span class="faq-chev text-indigo-600 dark:text-indigo-400 text-xs transition-transform duration-200 shrink-0">▼</span>
                        </summary>
                        <p class="mt-2.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${escapeHtml(aText)}</p>
                    </details>`;
                }).join("")}
            </div>
        </section>`;
}

function renderSidebarGearHtml(gearProducts) {
    if (!Array.isArray(gearProducts) || gearProducts.length === 0) {
        return `
            <a href="/gear.html#mocks" class="block p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/60 hover:border-amber-400 transition">
                <div class="text-[10px] font-black uppercase text-amber-700 dark:text-amber-300 mb-1">🎯 MOCK PASSES</div>
                <div class="font-black text-sm text-slate-900 dark:text-white">Testbook &amp; Oliveboard Passes</div>
                <p class="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">Timed SSC &amp; Banking PYQ mocks &rarr;</p>
            </a>
            <a href="/gear.html#gk" class="block p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 hover:border-indigo-400 transition">
                <div class="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-400 mb-1">📚 TOP BOOKS</div>
                <div class="font-black text-sm text-slate-900 dark:text-white">Best SSC Steno &amp; GK Books</div>
                <p class="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">Curated Pitman, PYQ &amp; GK shelf &rarr;</p>
            </a>`;
    }

    const featured = gearProducts.filter((p) => p.featured);
    const picks = (featured.length >= 2 ? featured : gearProducts).slice(0, 2);

    return picks.map((p) => {
        const isMock = /mock/i.test(p.category || "");
        const nameEn = p.name || "Recommended Pick";
        const nameHi = (p.name_hi || "").trim() || nameEn;
        const imgUrl = sanitizeHttpUrl(p.image || "");
        const linkUrl = sanitizeHttpUrl(p.link || "") || "/gear.html";
        const badge = p.badge || (isMock ? "MOCK PASS" : "TOP PICK");
        const code = extractCouponCode(p);

        const thumbFallback = `<div class="${imgUrl ? "hidden" : "flex"} w-full h-full items-center justify-center text-xl ${isMock ? "bg-amber-100 dark:bg-amber-900/40" : "bg-indigo-50 dark:bg-indigo-900/40"}">${isMock ? "🎯" : "📘"}</div>`;
        const thumbHtml = imgUrl
            ? `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(nameEn)}" width="56" height="64" loading="lazy" decoding="async" onerror="this.classList.add('hidden'); this.nextElementSibling.classList.remove('hidden'); this.nextElementSibling.classList.add('flex');" class="w-full h-full object-contain p-1 mix-blend-multiply dark:mix-blend-normal">${thumbFallback}`
            : thumbFallback;

        return `
            <div class="p-3 rounded-xl border ${isMock ? "bg-amber-50/70 dark:bg-amber-900/15 border-amber-200 dark:border-amber-800/60" : "bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700"} hover:border-indigo-400 transition">
                <div class="flex gap-3 items-start">
                    <div class="w-14 h-16 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 overflow-hidden flex-shrink-0 flex items-center justify-center">
                        ${thumbHtml}
                    </div>
                    <div class="min-w-0 flex-grow">
                        <span class="inline-block text-[9px] font-black uppercase px-2 py-0.5 rounded ${isMock ? "bg-amber-400 text-slate-950" : "bg-rose-500 text-white"} mb-1">${escapeHtml(badge)}</span>
                        <a href="${escapeHtml(linkUrl)}" target="_blank" rel="noopener noreferrer sponsored" class="block font-black text-xs text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 line-clamp-2 leading-snug">
                            <span class="lang-en">${escapeHtml(nameEn)}</span>
                            <span class="lang-hi hidden">${escapeHtml(nameHi)}</span>
                        </a>
                        ${p.note ? `<p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">${escapeHtml(p.note)}</p>` : ""}
                    </div>
                </div>
                <div class="mt-2.5 flex items-center gap-2">
                    ${code ? `<button type="button" onclick="copySidebarCoupon(event, '${escapeJsStr(code)}', this)" class="px-2.5 py-1.5 rounded-lg border border-dashed border-amber-500 bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 text-[10px] font-black hover:bg-amber-100 transition">📋 ${escapeHtml(code)}</button>` : ""}
                    <a href="${escapeHtml(linkUrl)}" target="_blank" rel="noopener noreferrer sponsored" class="flex-grow text-center py-1.5 px-3 rounded-lg text-[11px] font-black transition ${isMock ? "bg-amber-400 hover:bg-amber-300 text-slate-950" : "bg-slate-900 dark:bg-indigo-600 hover:bg-indigo-600 text-white"}">
                        <span class="lang-en">${isMock ? "View Offer →" : "Check Price →"}</span>
                        <span class="lang-hi hidden">${isMock ? "ऑफ़र देखें →" : "कीमत देखें →"}</span>
                    </a>
                </div>
            </div>`;
    }).join("");
}

function renderRelatedCardHtml(rp) {
    const rpTitleEn = rp.title || "Untitled Guide";
    const rpTitleHi = (rp.title_hi || "").trim() || rpTitleEn;
    const rpCatEn = rp.category || "Guide";
    const rpCatHi = (rp.category_hi || "").trim() || rpCatEn;
    const rpSlug = (rp.slug || "").trim() || rp.id;
    const rpImg = sanitizeHttpUrl(rp.image || "");
    const rpVis = getCategoryVisual(rp.category);
    const rpWords = stripTags(rp.content || "").split(/\s+/).filter(Boolean).length;
    const rpMins = Math.max(1, Math.ceil(rpWords / 200));

    const fallbackCover = `
        <div class="${rpImg ? "hidden" : "flex"} absolute inset-0 bg-gradient-to-br ${rpVis.grad} cover-dot-grid flex-col justify-between p-4">
            <div class="absolute -right-5 -bottom-5 text-8xl opacity-15 select-none pointer-events-none rotate-12 group-hover:scale-110 transition-transform duration-500">${rpVis.icon}</div>
            <div class="relative z-10 flex items-center justify-between gap-2">
                <span class="bg-white/20 backdrop-blur-md border border-white/25 text-white font-black text-[10px] px-2.5 py-1 rounded-full uppercase tracking-wider">
                    <span class="lang-en">${escapeHtml(rpCatEn)}</span>
                    <span class="lang-hi hidden">${escapeHtml(rpCatHi)}</span>
                </span>
                <span class="bg-slate-950/35 backdrop-blur-md text-white font-bold text-[10px] px-2.5 py-1 rounded-full">
                    <span class="lang-en">⏱️ ${rpMins} Min</span>
                    <span class="lang-hi hidden">⏱️ ${rpMins} मिनट</span>
                </span>
            </div>
            <div class="relative z-10 mt-auto w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md border border-white/30 flex items-center justify-center text-xl shadow-md">${rpVis.icon}</div>
        </div>`;

    const coverHtml = rpImg
        ? `<img src="${escapeHtml(rpImg)}" alt="${escapeHtml(rpTitleEn)}" width="640" height="360" loading="lazy" decoding="async" onerror="this.classList.add('hidden'); this.nextElementSibling.classList.add('hidden'); this.nextElementSibling.nextElementSibling.classList.remove('hidden'); this.nextElementSibling.nextElementSibling.classList.add('flex');" class="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"><div class="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-slate-900/20 to-transparent p-4 flex items-start justify-between"><span class="bg-slate-950/65 backdrop-blur-md text-white font-black text-[10px] px-2.5 py-1 rounded-full uppercase"><span class="lang-en">${escapeHtml(rpCatEn)}</span><span class="lang-hi hidden">${escapeHtml(rpCatHi)}</span></span><span class="bg-slate-950/65 backdrop-blur-md text-white font-bold text-[10px] px-2.5 py-1 rounded-full"><span class="lang-en">⏱️ ${rpMins} Min</span><span class="lang-hi hidden">⏱️ ${rpMins} मिनट</span></span></div>${fallbackCover}`
        : fallbackCover;

    return `
        <a href="/blog/${encodeURIComponent(rpSlug)}" class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden hover-lift flex flex-col group">
            <div class="relative aspect-[16/9] w-full overflow-hidden bg-slate-900" style="aspect-ratio:16/9;">${coverHtml}</div>
            <div class="p-4 md:p-5 flex flex-col flex-grow">
                <h3 class="text-sm md:text-base font-black text-slate-900 dark:text-white leading-snug group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition line-clamp-2 mb-3 flex-grow">
                    <span class="lang-en">${escapeHtml(rpTitleEn)}</span>
                    <span class="lang-hi hidden">${escapeHtml(rpTitleHi)}</span>
                </h3>
                <span class="text-xs font-black text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1">
                    <span class="lang-en">Read Guide &rarr;</span>
                    <span class="lang-hi hidden">गाइड पढ़ें &rarr;</span>
                </span>
            </div>
        </a>`;
}

async function fetchBlogBySlugOrId(rawKey) {
    // 1. Primary lookup by clean SEO slug
    try {
        const slugRes = await fetch(`${FIRESTORE_BASE}:runQuery`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                structuredQuery: {
                    from: [{ collectionId: "blogs" }],
                    where: { fieldFilter: { field: { fieldPath: "slug" }, op: "EQUAL", value: { stringValue: rawKey } } },
                    limit: 1
                }
            })
        });
        if (slugRes.ok) {
            const rows = await slugRes.json();
            if (Array.isArray(rows) && rows[0]?.document) {
                return { post: formatFirestoreDoc(rows[0].document), matchedBy: "slug" };
            }
        }
    } catch (e) {}

    // 2. Fallback lookup by Firestore Document ID (backward compatible with legacy URLs)
    const idRes = await fetch(`${FIRESTORE_BASE}/blogs/${encodeURIComponent(rawKey)}`);
    if (idRes.ok) {
        return { post: formatFirestoreDoc(await idRes.json()), matchedBy: "id" };
    }
    return { post: null, matchedBy: null };
}

export default async (req) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
        return new Response("Method Not Allowed", { status: 405 });
    }

    const url = new URL(req.url);
    const pathname = url.pathname.replace(/\/+$/, "");
    const match = pathname.match(/^\/blog\/([^/]+)$/i);
    if (!match) {
        return Response.redirect(`${SITE_URL}/blog.html`, 302);
    }

    const rawId = decodeURIComponent(match[1]).replace(/\.html$/i, "").trim();
    if (!rawId || rawId.length > 160) {
        return new Response("Invalid Article Slug", { status: 404, headers: CACHE_404_HEADERS });
    }

    try {
        const [{ post, matchedBy }, listRes, gearRes] = await Promise.all([
            fetchBlogBySlugOrId(rawId),
            fetch(`${FIRESTORE_BASE}/blogs?pageSize=20`).catch(() => ({ ok: false })),
            fetch(`${FIRESTORE_BASE}/store_products?pageSize=20`).catch(() => ({ ok: false }))
        ]);

        if (!post) {
            return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Guide Not Found | Stenogym</title><meta name="robots" content="noindex,follow"><link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png"><script src="https://cdn.tailwindcss.com"></script></head><body class="bg-slate-50 min-h-screen flex items-center justify-center p-6 font-sans"><div class="bg-white border border-slate-200 rounded-3xl p-8 max-w-md text-center space-y-4"><div class="text-4xl">✍️</div><h1 class="text-xl font-black">Guide Not Found</h1><p class="text-sm text-slate-500">This guide may have moved. Browse all exam guides on our Blog Hub.</p><a href="/blog.html" class="inline-block bg-indigo-600 text-white font-black text-xs px-5 py-3 rounded-xl">Open Blog Hub &rarr;</a></div></body></html>`, { status: 404, headers: CACHE_404_HEADERS });
        }

        // Permanent 301 redirect from legacy /blog/<docId> to clean /blog/<slug>
        const cleanSlug = String(post.slug || "").trim();
        if (matchedBy === "id" && cleanSlug && cleanSlug !== rawId) {
            return new Response(null, {
                status: 301,
                headers: {
                    "Location": `${SITE_URL}/blog/${encodeURIComponent(cleanSlug)}`,
                    "Cache-Control": "public, max-age=3600",
                    "Netlify-CDN-Cache-Control": "public, durable, s-maxage=86400"
                }
            });
        }

        const canonicalSlug = cleanSlug || post.id || rawId;
        const canonicalUrl = `${SITE_URL}/blog/${encodeURIComponent(canonicalSlug)}`;

        const titleEn = post.title || "Stenogym Exam Guide";
        const titleHi = (post.title_hi || "").trim() || titleEn;
        const categoryEn = post.category || "Exam Guide";
        const categoryHi = (post.category_hi || "").trim() || categoryEn;
        const rawBodyEn = post.content || "";
        const rawBodyHi = (post.content_hi || "").trim() && post.content_hi !== "<p><br></p>" ? post.content_hi : rawBodyEn;
        const hasHindi = Boolean((post.title_hi && post.title_hi !== post.title) || (post.content_hi && post.content_hi !== "<p><br></p>"));

        const tableData = post.tableData && typeof post.tableData === "object" ? post.tableData : null;
        const faqs = Array.isArray(post.faqs) ? post.faqs.filter((f) => f && String(f.q || "").trim() && String(f.a || "").trim()) : [];

        const tableWords = tableData
            ? [...(tableData.headers || []), ...extractTableRows(tableData.rows).flat()].join(" ")
            : "";
        const faqWords = faqs.map((f) => `${f.q} ${f.a}`).join(" ");
        const plainTextEn = `${stripTags(rawBodyEn)} ${tableWords} ${faqWords}`.trim();
        const wordCount = plainTextEn.split(/\s+/).filter(Boolean).length;
        const readMins = Math.max(1, Math.ceil(wordCount / 200));

        const desc = (post.meta || "").trim() || stripTags(rawBodyEn).slice(0, 160) || titleEn;
        const pubIso = post.createdAt && !isNaN(Date.parse(post.createdAt)) ? new Date(post.createdAt).toISOString() : new Date().toISOString();
        const modIso = post.updatedAt && !isNaN(Date.parse(post.updatedAt)) ? new Date(post.updatedAt).toISOString() : pubIso;
        const dispDate = new Date(pubIso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
        const dispModDate = new Date(modIso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
        const showUpdated = modIso.slice(0, 10) !== pubIso.slice(0, 10);

        const imgUrl = sanitizeHttpUrl(post.image || "");
        const imgOrigin = getOriginSafe(imgUrl);

        const sanitizedEn = sanitizeServerHtml(rawBodyEn);
        const sanitizedHi = sanitizeServerHtml(rawBodyHi);
        const { html: bodyEnWithIds, headings: headingsEn } = buildTocAndInjectIds(sanitizedEn, "sec-en");
        const { html: bodyHiWithIds, headings: headingsHi } = buildTocAndInjectIds(sanitizedHi, "sec-hi");

        const tableEnHtml = renderStructuredTableHtml(tableData, false, "sec-comparison-table");
        const tableHiHtml = renderStructuredTableHtml(tableData, true, "sec-comparison-table-hi");
        const faqsEnHtml = renderFaqsHtml(faqs, false, "sec-exam-faqs");
        const faqsHiHtml = renderFaqsHtml(faqs, true, "sec-exam-faqs-hi");

        const allTocEn = [...headingsEn];
        if (tableEnHtml) allTocEn.push({ id: "sec-comparison-table", text: (tableData?.title || "Quick Reference Table"), isSub: false });
        if (faqsEnHtml) allTocEn.push({ id: "sec-exam-faqs", text: "Exam Doubts (FAQs)", isSub: false });

        const allTocHi = [...headingsHi];
        if (tableHiHtml) allTocHi.push({ id: "sec-comparison-table-hi", text: (tableData?.title_hi || tableData?.title || "त्वरित तुलना तालिका"), isSub: false });
        if (faqsHiHtml) allTocHi.push({ id: "sec-exam-faqs-hi", text: "अक्सर पूछे जाने वाले प्रश्न (FAQs)", isSub: false });

        // Related posts: same category first
        let relatedPosts = [];
        if (listRes && listRes.ok) {
            try {
                const listJson = await listRes.json();
                if (Array.isArray(listJson.documents)) {
                    const others = listJson.documents
                        .map(formatFirestoreDoc)
                        .filter((p) => p.id && p.id !== post.id && p.title)
                        .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
                    const sameCat = others.filter((p) => (p.category || "").toLowerCase() === categoryEn.toLowerCase());
                    const diffCat = others.filter((p) => (p.category || "").toLowerCase() !== categoryEn.toLowerCase());
                    relatedPosts = [...sameCat, ...diffCat].slice(0, 4);
                }
            } catch (e) {}
        }

        // Live Store Products for Sidebar
        let gearProducts = [];
        if (gearRes && gearRes.ok) {
            try {
                const gearJson = await gearRes.json();
                if (Array.isArray(gearJson.documents)) {
                    gearProducts = gearJson.documents.map(formatFirestoreDoc);
                }
            } catch (e) {}
        }
        const sidebarGearHtml = renderSidebarGearHtml(gearProducts);

        const tocDesktopHtml = (allTocEn.length >= 2 || allTocHi.length >= 2)
            ? `<div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                <h3 class="text-xs font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400 mb-3 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span class="lang-en">📑 Table of Contents</span>
                    <span class="lang-hi hidden">📑 विषय सूची</span>
                </h3>
                <ul class="lang-en space-y-1.5 text-xs">
                    ${allTocEn.map((h) => `<li class="${h.isSub ? "pl-4" : "font-semibold"}"><a href="#${h.id}" class="text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 block py-0.5">${h.isSub ? "↳ " : "• "}${escapeHtml(h.text)}</a></li>`).join("")}
                </ul>
                <ul class="lang-hi hidden space-y-1.5 text-xs">
                    ${(allTocHi.length ? allTocHi : allTocEn).map((h) => `<li class="${h.isSub ? "pl-4" : "font-semibold"}"><a href="#${h.id}" class="text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 block py-0.5">${h.isSub ? "↳ " : "• "}${escapeHtml(h.text)}</a></li>`).join("")}
                </ul>
               </div>`
            : "";

        const tocMobileHtml = (allTocEn.length >= 2 || allTocHi.length >= 2)
            ? `<details class="lg:hidden mb-6 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-4">
                <summary class="flex items-center justify-between cursor-pointer text-xs font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-400 list-none">
                    <span class="lang-en">📑 In This Guide (Jump to Section)</span>
                    <span class="lang-hi hidden">📑 इस गाइड में (सेक्शन पर जाएं)</span>
                    <span class="faq-chev transition-transform duration-200">▼</span>
                </summary>
                <ul class="lang-en mt-3 pt-3 border-t border-slate-200 dark:border-slate-700 space-y-1.5 text-xs font-semibold">
                    ${allTocEn.map((h) => `<li class="${h.isSub ? "pl-4" : ""}"><a href="#${h.id}" class="text-slate-700 dark:text-slate-300 hover:text-indigo-600 block py-0.5">${h.isSub ? "↳ " : "• "}${escapeHtml(h.text)}</a></li>`).join("")}
                </ul>
                <ul class="lang-hi hidden mt-3 pt-3 border-t border-slate-200 dark:border-slate-700 space-y-1.5 text-xs font-semibold">
                    ${(allTocHi.length ? allTocHi : allTocEn).map((h) => `<li class="${h.isSub ? "pl-4" : ""}"><a href="#${h.id}" class="text-slate-700 dark:text-slate-300 hover:text-indigo-600 block py-0.5">${h.isSub ? "↳ " : "• "}${escapeHtml(h.text)}</a></li>`).join("")}
                </ul>
               </details>`
            : "";

        // Build JSON-LD Graph: Article + BreadcrumbList + optional FAQPage
        const schemaGraph = [
            {
                "@type": "Article",
                headline: titleEn,
                description: desc,
                articleSection: categoryEn,
                keywords: post.tags || undefined,
                wordCount,
                inLanguage: hasHindi ? ["en-IN", "hi-IN"] : "en-IN",
                image: imgUrl ? [{ "@type": "ImageObject", url: imgUrl, width: 1280, height: 720 }] : undefined,
                datePublished: pubIso,
                dateModified: modIso,
                author: { "@type": "Organization", name: "Stenogym Editorial Desk", url: `${SITE_URL}/about.html` },
                publisher: { "@type": "Organization", name: "Stenogym", url: `${SITE_URL}/`, logo: { "@type": "ImageObject", url: `${SITE_URL}/icon-512.png`, width: 512, height: 512 } },
                mainEntityOfPage: { "@type": "WebPage", "@id": canonicalUrl }
            },
            {
                "@type": "BreadcrumbList",
                itemListElement: [
                    { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
                    { "@type": "ListItem", position: 2, name: "Blog", item: `${SITE_URL}/blog.html` },
                    { "@type": "ListItem", position: 3, name: titleEn, item: canonicalUrl }
                ]
            }
        ];

        if (faqs.length > 0) {
            schemaGraph.push({
                "@type": "FAQPage",
                mainEntity: faqs.map((f) => ({
                    "@type": "Question",
                    name: f.q,
                    acceptedAnswer: { "@type": "Answer", text: f.a }
                }))
            });
        }

        const schemaJson = JSON.stringify({ "@context": "https://schema.org", "@graph": schemaGraph });

        const imgPreloadHints = imgUrl
            ? `${imgOrigin && imgOrigin !== SITE_URL ? `<link rel="preconnect" href="${escapeHtml(imgOrigin)}" crossorigin>\n    <link rel="dns-prefetch" href="${escapeHtml(imgOrigin)}">\n    ` : ""}<link rel="preload" as="image" href="${escapeHtml(imgUrl)}" fetchpriority="high">`
            : "";

        const html = `<!DOCTYPE html>
<html lang="en" class="light scroll-smooth">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(titleEn)} | Stenogym Blog</title>
    <meta name="description" content="${escapeHtml(desc)}">
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
    <meta name="robots" content="index, follow, max-image-preview:large">
    <link rel="manifest" href="/manifest.json">
    <link rel="icon" href="/favicon.ico" sizes="any">
    <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png">
    <link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png">
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
    <meta name="theme-color" content="#1e1b4b">

    <meta property="og:site_name" content="Stenogym">
    <meta property="og:type" content="article">
    <meta property="og:title" content="${escapeHtml(titleEn)} | Stenogym">
    <meta property="og:description" content="${escapeHtml(desc)}">
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
    <meta property="article:published_time" content="${escapeHtml(pubIso)}">
    <meta property="article:modified_time" content="${escapeHtml(modIso)}">
    <meta property="article:section" content="${escapeHtml(categoryEn)}">
    ${imgUrl ? `<meta property="og:image" content="${escapeHtml(imgUrl)}">\n    <meta property="og:image:width" content="1280">\n    <meta property="og:image:height" content="720">\n    <meta name="twitter:image" content="${escapeHtml(imgUrl)}">` : `<meta property="og:image" content="${SITE_URL}/og-banner.png">\n    <meta property="og:image:width" content="1200">\n    <meta property="og:image:height" content="630">\n    <meta name="twitter:image" content="${SITE_URL}/og-banner.png">`}
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHtml(titleEn)} | Stenogym">
    <meta name="twitter:description" content="${escapeHtml(desc)}">

    ${imgPreloadHints}
    <link rel="preconnect" href="https://cdn.tailwindcss.com" crossorigin>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link rel="preload" as="style" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800;900&display=swap">
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800;900&display=swap" rel="stylesheet" media="print" onload="this.media='all'">
    <noscript><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800;900&display=swap" rel="stylesheet"></noscript>

    <style>
        /* Critical above-the-fold layout CSS — prevents CLS before Tailwind JIT compiles */
        *, *::before, *::after { box-sizing: border-box; }
        html { scroll-behavior: smooth; }
        body { margin: 0; font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding-top: 4rem; background-color: #f8fafc; color: #1e293b; }
        .dark body { background-color: #020617; color: #e2e8f0; }
        .hidden { display: none; }
        .site-nav { position: fixed; top: 0; left: 0; right: 0; z-index: 50; height: 4rem; background-color: #1e1b4b; }
        .blog-shell { max-width: 80rem; margin-left: auto; margin-right: auto; width: 100%; display: flex; flex-direction: column; gap: 2rem; }
        .blog-main-col, .blog-side-col { width: 100%; }
        .hero-cover-frame { position: relative; width: 100%; aspect-ratio: 16 / 9; overflow: hidden; background-color: #0f172a; margin: 0; }
        .hero-cover-img { width: 100%; height: 100%; object-fit: cover; display: block; }
        @media (min-width: 1024px) {
            body { padding-top: 5rem; }
            .site-nav { height: 5rem; }
            .blog-shell { flex-direction: row; }
            .blog-main-col { width: 66.666667%; }
            .blog-side-col { width: 33.333333%; }
        }
        .hover-lift { transition: transform 0.22s ease, box-shadow 0.22s ease; }
        .hover-lift:hover { transform: translateY(-3px); box-shadow: 0 14px 28px -8px rgba(15, 23, 42, 0.16); }
        .dark .hover-lift:hover { box-shadow: 0 14px 28px -8px rgba(0, 0, 0, 0.45); }
        .cover-dot-grid { background-image: radial-gradient(rgba(255,255,255,0.22) 1px, transparent 1px); background-size: 16px 16px; }
        details summary::-webkit-details-marker { display: none; }
        details[open] .faq-chev { transform: rotate(180deg); }
        .article-content p { margin-bottom: 1.4rem; line-height: 1.78; color: #334155; font-size: 1.0625rem; }
        .article-content h2 { font-size: 1.55rem; font-weight: 900; color: #0f172a; margin-top: 2.2rem; margin-bottom: 0.95rem; scroll-margin-top: 96px; padding-bottom: 0.4rem; border-bottom: 2px solid #e2e8f0; line-height: 1.3; }
        .article-content h3 { font-size: 1.22rem; font-weight: 800; color: #1e293b; margin-top: 1.7rem; margin-bottom: 0.65rem; scroll-margin-top: 96px; line-height: 1.35; }
        .article-content ul { list-style-type: disc; padding-left: 1.6rem; margin-bottom: 1.4rem; color: #334155; }
        .article-content ol { list-style-type: decimal; padding-left: 1.6rem; margin-bottom: 1.4rem; color: #334155; }
        .article-content li { margin-bottom: 0.55rem; line-height: 1.72; font-size: 1.03rem; }
        .article-content strong, .article-content b { color: #0f172a; font-weight: 800; }
        .article-content a { color: #4f46e5; font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
        .article-content blockquote { border-left: 4px solid #10b981; color: #1e293b; margin: 1.5rem 0; background: #ecfdf5; padding: 1rem 1.25rem; border-radius: 0 0.85rem 0.85rem 0; }
        .article-content img { border-radius: 1rem; max-width: 100%; height: auto; margin: 1.4rem auto; display: block; }
        .table-wrap { width: 100%; overflow-x: auto; margin: 1.25rem 0; border-radius: 0.9rem; border: 1px solid #cbd5e1; }
        .table-wrap table { width: 100%; border-collapse: collapse; font-size: 0.92rem; text-align: left; }
        .table-wrap thead th, .table-wrap tr:first-child th { background: #1e1b4b; color: #fff; font-weight: 800; padding: 0.78rem 1rem; white-space: nowrap; }
        .table-wrap td, .table-wrap tbody th { padding: 0.72rem 1rem; border-top: 1px solid #e2e8f0; color: #334155; vertical-align: top; }
        .table-wrap tbody tr:nth-child(even) { background: #f8fafc; }
        .dark .article-content p, .dark .article-content ul, .dark .article-content ol, .dark .article-content li { color: #cbd5e1; }
        .dark .article-content h2 { color: #f8fafc; border-bottom-color: #1e293b; }
        .dark .article-content h3 { color: #f1f5f9; }
        .dark .article-content strong, .dark .article-content b { color: #fff; }
        .dark .article-content a { color: #818cf8; }
        .dark .article-content blockquote { background: rgba(6, 78, 59, 0.35); color: #d1fae5; }
        .dark .table-wrap { border-color: #334155; }
        .dark .table-wrap thead th, .dark .table-wrap tr:first-child th { background: #312e81; }
        .dark .table-wrap td { border-top-color: #1e293b; color: #cbd5e1; }
        .dark .table-wrap tbody tr:nth-child(even) { background: rgba(30, 41, 59, 0.55); }
        .ad-slot-wrapper { width: 100%; overflow: hidden; text-align: center; }
        .ad-slot-wrapper[data-ad-active="true"] { min-height: 100px; margin: 18px 0; padding: 8px 0; border-radius: 1rem; background: rgba(148,163,184,0.06); }
    </style>

    <script>
        if (localStorage.getItem('theme') === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
            document.documentElement.classList.add('dark');
        } else {
            document.documentElement.classList.remove('dark');
        }
    </script>
    <script src="https://cdn.tailwindcss.com"></script>
    <script>tailwind.config = { darkMode: 'class', theme: { extend: { fontFamily: { sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'] } } } };</script>
    <script defer src="/site-config.js?v=1.1"></script>
    <script type="application/ld+json">${schemaJson}</script>
</head>
<body class="bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 font-sans min-h-screen flex flex-col pt-16 lg:pt-20 transition-colors duration-300">
    <!-- TOP READING PROGRESS BAR -->
    <div class="fixed top-16 lg:top-20 left-0 right-0 h-[3px] bg-slate-200/70 dark:bg-slate-800 z-40">
        <div id="readProgressBar" class="h-full bg-gradient-to-r from-indigo-600 via-blue-500 to-cyan-400 transition-[width] duration-100" style="width:0%;"></div>
    </div>

    <nav class="site-nav fixed top-0 left-0 right-0 z-50 bg-indigo-950 dark:bg-slate-950 border-b border-white/10 h-16 lg:h-20">
        <div class="max-w-7xl mx-auto px-4 md:px-6 h-full flex justify-between items-center text-white">
            <a href="/index.html" class="flex items-center gap-2 font-black tracking-wider text-lg md:text-2xl uppercase"><span class="text-yellow-400">✏️</span> STENOGYM</a>
            <div class="flex items-center gap-2.5 md:gap-5 font-bold text-xs md:text-sm">
                <div class="flex items-center bg-slate-900 border border-slate-700 rounded-xl p-0.5 text-[11px] font-bold">
                    <button id="btnLangEn" type="button" onclick="setBlogLang('en')" class="px-2 py-1 rounded-lg bg-indigo-600 text-white transition">EN</button>
                    <button id="btnLangHi" type="button" onclick="setBlogLang('hi')" class="px-2 py-1 rounded-lg text-slate-400 hover:text-white transition">हिन्दी</button>
                </div>
                <button id="themeToggleBtn" type="button" aria-label="Toggle Dark Mode" class="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-amber-300 hover:text-white"><span id="themeIcon">🌙</span></button>
                <a href="/current-affairs-archive" class="text-emerald-300 hover:text-white hidden sm:inline">2026 Archive</a>
                <a href="/current-affairs.html" class="text-slate-300 hover:text-white hidden md:inline">Current Affairs</a>
                <a href="/gk.html" class="text-slate-300 hover:text-white hidden md:inline">Static GK</a>
                <a href="/app.html" class="text-slate-300 hover:text-white hidden lg:inline">Steno Room</a>
                <a href="/blog.html" class="text-cyan-300">Blog</a>
                <a href="/gear.html" class="text-amber-300 hover:text-white hidden sm:inline">🛒 Books &amp; Gear</a>
            </div>
        </div>
    </nav>

    <main class="blog-shell flex-grow max-w-7xl mx-auto px-4 md:px-6 py-6 md:py-9 w-full flex flex-col lg:flex-row gap-8">
        <div class="blog-main-col w-full lg:w-2/3 flex flex-col">
            <nav aria-label="Breadcrumb" class="flex items-center justify-between gap-2 mb-5 text-xs font-bold text-slate-500 dark:text-slate-400">
                <div class="flex items-center gap-1.5 flex-wrap">
                    <a href="/index.html" class="hover:text-indigo-600">Home</a> <span>›</span>
                    <a href="/blog.html" class="hover:text-indigo-600">Blog</a> <span>›</span>
                    <span class="text-indigo-600 dark:text-indigo-400 font-black lang-en">${escapeHtml(categoryEn)}</span>
                    <span class="text-indigo-600 dark:text-indigo-400 font-black lang-hi hidden">${escapeHtml(categoryHi)}</span>
                </div>
                <a href="/blog.html" class="text-indigo-600 dark:text-indigo-400 hover:underline font-black">&larr; All Guides</a>
            </nav>

            <article class="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                ${imgUrl
                    ? `<figure class="hero-cover-frame w-full aspect-[16/9] relative overflow-hidden bg-slate-900"><img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(titleEn)}" width="1280" height="720" loading="eager" fetchpriority="high" decoding="sync" class="hero-cover-img w-full h-full object-cover"></figure>`
                    : `<div class="w-full bg-gradient-to-r from-indigo-700 via-blue-700 to-cyan-600 cover-dot-grid p-6 md:p-8 text-white">
                        <span class="inline-block bg-white/20 text-[11px] font-black uppercase px-3 py-1 rounded-full mb-2">${escapeHtml(categoryEn)}</span>
                        <div class="text-xs font-bold text-indigo-100">STENOGYM EDITORIAL GUIDE &bull; ⏱️ ${readMins} Min Read</div>
                       </div>`}

                <div class="p-5 sm:p-8 md:p-10">
                    <header class="mb-6 border-b border-slate-100 dark:border-slate-800 pb-5">
                        <div class="flex flex-wrap items-center gap-2.5 mb-3">
                            <span class="bg-indigo-50 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 font-black text-[11px] px-3 py-1 rounded-full uppercase">
                                <span class="lang-en">${escapeHtml(categoryEn)}</span>
                                <span class="lang-hi hidden">${escapeHtml(categoryHi)}</span>
                            </span>
                            <span class="text-xs font-bold text-slate-400">⏱️ ${readMins} Min Read &bull; Published ${escapeHtml(dispDate)}${showUpdated ? ` &bull; Updated ${escapeHtml(dispModDate)}` : ""}</span>
                        </div>
                        <h1 class="text-2xl sm:text-3xl md:text-4xl font-black text-slate-900 dark:text-white leading-tight mb-4">
                            <span class="lang-en">${escapeHtml(titleEn)}</span>
                            <span class="lang-hi hidden">${escapeHtml(titleHi)}</span>
                        </h1>
                        <div class="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                            <a href="/about.html" class="flex items-center gap-2 group">
                                <span class="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-black">✍️</span>
                                <div>
                                    <div class="font-black text-slate-900 dark:text-white group-hover:text-indigo-600 transition">Stenogym Editorial Desk</div>
                                    <div class="text-[11px] text-slate-400">Exam-Verified Guide · SSC, IBPS &amp; RRB</div>
                                </div>
                            </a>
                            <div class="flex items-center gap-2">
                                <a href="https://wa.me/?text=${encodeURIComponent(titleEn + ' ' + canonicalUrl)}" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-black">WhatsApp</a>
                                <a href="https://t.me/share/url?url=${encodeURIComponent(canonicalUrl)}&amp;text=${encodeURIComponent(titleEn)}" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-[11px] font-black">Telegram</a>
                                <button type="button" onclick="copyBlogUrl(this)" class="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[11px] font-black">🔗 Copy</button>
                            </div>
                        </div>
                    </header>

                    ${tocMobileHtml}

                    <div class="ad-slot-wrapper" data-ad-slot="blog-ssr-top" data-ad-active="false" aria-label="Advertisement"></div>

                    <div class="article-content lang-en">${bodyEnWithIds}${tableEnHtml}${faqsEnHtml}</div>
                    <div class="article-content lang-hi hidden">${bodyHiWithIds}${tableHiHtml}${faqsHiHtml}</div>

                    <div class="ad-slot-wrapper" data-ad-slot="blog-ssr-bottom" data-ad-active="false" aria-label="Advertisement"></div>

                    <div class="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-50 dark:bg-slate-800/60 p-4 md:p-5 rounded-2xl">
                        <div>
                            <div class="text-xs font-black uppercase text-indigo-600 dark:text-indigo-400">✍️ Stenogym Editorial Desk</div>
                            <p class="text-xs text-slate-600 dark:text-slate-400 mt-1">Exam-verified guides for SSC Stenographer, SSC CGL, IBPS &amp; RRB aspirants. <a href="/about.html" class="text-indigo-600 dark:text-indigo-400 font-bold hover:underline">Editorial Standards &rarr;</a></p>
                        </div>
                        <a href="https://t.me/stenogym" target="_blank" rel="noopener noreferrer" class="bg-[#0088cc] hover:bg-[#0077b5] text-white text-xs font-black px-4 py-2.5 rounded-xl whitespace-nowrap">✈ Join Free Telegram</a>
                    </div>
                </div>
            </article>

            ${relatedPosts.length > 0 ? `<section class="mt-8">
                <div class="flex items-center justify-between mb-4">
                    <h2 class="text-lg md:text-xl font-black text-slate-900 dark:text-white">
                        <span class="lang-en">Keep Reading</span>
                        <span class="lang-hi hidden">अन्य गाइड पढ़ें</span>
                    </h2>
                    <a href="/blog.html" class="text-xs font-black text-indigo-600 dark:text-indigo-400 hover:underline">
                        <span class="lang-en">View All Guides &rarr;</span>
                        <span class="lang-hi hidden">सभी गाइड देखें &rarr;</span>
                    </a>
                </div>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
                    ${relatedPosts.map(renderRelatedCardHtml).join("")}
                </div>
            </section>` : ""}
        </div>

        <aside class="blog-side-col w-full lg:w-1/3">
            <div class="lg:sticky lg:top-24 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-5">
                ${tocDesktopHtml ? `<div class="md:col-span-2 lg:col-span-1">${tocDesktopHtml}</div>` : ""}

                <!-- Card 1: Free Exam Toolkit (Matched to blog.html Bento Style) -->
                <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                    <div class="flex items-center justify-between mb-3.5 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                        <h3 class="text-xs font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
                            <span class="lang-en">⚡ Free Exam Toolkit</span>
                            <span class="lang-hi hidden">⚡ मुफ़्त परीक्षा टूलकिट</span>
                        </h3>
                        <span class="text-[10px] font-black bg-emerald-50 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded-full">100% FREE</span>
                    </div>
                    <div class="grid grid-cols-2 gap-2.5 text-xs">
                        <a href="/current-affairs.html" class="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/60 hover:border-indigo-400 transition group">
                            <div class="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center text-sm mb-2 shadow-xs group-hover:scale-105 transition-transform">🗞️</div>
                            <div class="font-black text-slate-900 dark:text-white leading-tight"><span class="lang-en">Daily CA</span><span class="lang-hi hidden">दैनिक CA</span></div>
                            <div class="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5"><span class="lang-en">Notes &amp; Quiz</span><span class="lang-hi hidden">नोट्स और क्विज़</span></div>
                        </a>
                        <a href="/gk.html" class="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/60 hover:border-emerald-400 transition group">
                            <div class="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center text-sm mb-2 shadow-xs group-hover:scale-105 transition-transform">📚</div>
                            <div class="font-black text-slate-900 dark:text-white leading-tight"><span class="lang-en">Static GK</span><span class="lang-hi hidden">स्टेटिक GK</span></div>
                            <div class="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5"><span class="lang-en">Cheat Sheets</span><span class="lang-hi hidden">चीट शीट्स</span></div>
                        </a>
                        <a href="/app.html" class="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/60 hover:border-blue-400 transition group">
                            <div class="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center text-sm mb-2 shadow-xs group-hover:scale-105 transition-transform">🎧</div>
                            <div class="font-black text-slate-900 dark:text-white leading-tight"><span class="lang-en">Steno Room</span><span class="lang-hi hidden">स्टेनो रूम</span></div>
                            <div class="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">80–120 WPM</div>
                        </a>
                        <a href="/generator.html" class="p-3 rounded-xl bg-fuchsia-50/70 dark:bg-fuchsia-950/40 border border-fuchsia-100 dark:border-fuchsia-900/60 hover:border-fuchsia-400 transition group">
                            <div class="w-8 h-8 rounded-lg bg-fuchsia-600 text-white flex items-center justify-center text-sm mb-2 shadow-xs group-hover:scale-105 transition-transform">🧠</div>
                            <div class="font-black text-slate-900 dark:text-white leading-tight"><span class="lang-en">AI Studio</span><span class="lang-hi hidden">AI स्टूडियो</span></div>
                            <div class="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5"><span class="lang-en">Fresh Audio</span><span class="lang-hi hidden">नए डिक्टेशन</span></div>
                        </a>
                        <a href="/scanner.html" class="col-span-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 hover:border-indigo-400 transition flex items-center justify-between gap-2">
                            <div class="flex items-center gap-2.5">
                                <span class="w-7 h-7 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white flex items-center justify-center text-xs shrink-0">📄</span>
                                <div>
                                    <div class="font-black text-slate-900 dark:text-white leading-tight"><span class="lang-en">Live OCR Document Scanner</span><span class="lang-hi hidden">लाइव OCR डॉक्यूमेंट स्कैनर</span></div>
                                    <div class="text-[10px] text-slate-500 dark:text-slate-400"><span class="lang-en">Turn any magazine page into spoken dictation</span><span class="lang-hi hidden">किसी भी प्रिंटेड पेज को ऑडियो डिक्टेशन में बदलें</span></div>
                                </div>
                            </div>
                            <span class="text-indigo-600 dark:text-indigo-400 font-black">&rarr;</span>
                        </a>
                    </div>
                </div>

                <!-- Card 2: Live Top Books & Mock Passes (Synced from Firestore store_products) -->
                <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                    <div class="flex items-center justify-between mb-3.5 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                        <h3 class="text-xs font-black uppercase tracking-widest text-amber-600 dark:text-amber-400">
                            <span class="lang-en">🛒 Top Books &amp; Mock Passes</span>
                            <span class="lang-hi hidden">🛒 शीर्ष पुस्तकें और मॉक पास</span>
                        </h3>
                        <a href="/gear.html" class="text-[11px] font-black text-indigo-600 dark:text-indigo-400 hover:underline">
                            <span class="lang-en">View All &rarr;</span>
                            <span class="lang-hi hidden">सभी देखें &rarr;</span>
                        </a>
                    </div>
                    <div class="space-y-3">
                        ${sidebarGearHtml}
                    </div>
                </div>

                <!-- Card 3: High-Contrast Telegram Community Banner -->
                <div class="md:col-span-2 lg:col-span-1 rounded-2xl bg-gradient-to-br from-[#0088cc] via-[#0284c7] to-indigo-700 text-white p-5 shadow-md relative overflow-hidden">
                    <div class="absolute -right-4 -bottom-4 text-7xl opacity-15 pointer-events-none select-none">✈</div>
                    <div class="relative z-10">
                        <span class="inline-block text-[10px] font-black uppercase tracking-wider bg-white/20 px-2.5 py-0.5 rounded-full mb-2.5">
                            <span class="lang-en">Free Student Channel</span>
                            <span class="lang-hi hidden">मुफ़्त छात्र चैनल</span>
                        </span>
                        <h3 class="text-base font-black leading-snug mb-1.5">
                            <span class="lang-en">Get Daily Printable PDFs &amp; Exam Alerts</span>
                            <span class="lang-hi hidden">दैनिक प्रिंटेबल PDF और परीक्षा अलर्ट पाएं</span>
                        </h3>
                        <p class="text-xs text-sky-100 leading-relaxed mb-4">
                            <span class="lang-en">Join Stenogym on Telegram for daily Current Affairs PDFs, shorthand outlines, and SSC/Banking notifications.</span>
                            <span class="lang-hi hidden">दैनिक करंट अफेयर्स PDF, शॉर्टहैंड आउटलाइन और परीक्षा नोटिफिकेशन के लिए स्टेनोजिम टेलीग्राम से जुड़ें।</span>
                        </p>
                        <a href="https://t.me/stenogym" target="_blank" rel="noopener noreferrer" class="inline-flex items-center justify-center gap-2 w-full bg-white hover:bg-sky-50 text-[#0077b5] font-black text-xs py-2.5 px-4 rounded-xl shadow-sm transition">
                            <span class="lang-en">✈ Join t.me/stenogym Free &rarr;</span>
                            <span class="lang-hi hidden">✈ मुफ़्त टेलीग्राम से जुड़ें &rarr;</span>
                        </a>
                    </div>
                </div>
            </div>
        </aside>
    </main>

    <footer class="bg-slate-900 text-slate-400 py-8 px-6 text-center text-xs space-y-2 border-t-4 border-indigo-600 mt-auto">
        <div class="flex flex-wrap justify-center gap-4 font-bold text-slate-300">
            <a href="/index.html">Home</a>
            <a href="/current-affairs-archive">2026 Master Archive</a>
            <a href="/current-affairs.html">Current Affairs</a>
            <a href="/gk.html">Static GK</a>
            <a href="/blog.html">Blog</a>
            <a href="/gear.html">Books &amp; Gear</a>
            <a href="/about.html">About</a>
            <a href="/privacy.html">Privacy Policy</a>
        </div>
        <p>&copy; 2026 Stenogym. All rights reserved. Reader-supported via display ads and exam resource affiliate links.</p>
    </footer>

    <script>
        const htmlTag = document.documentElement;
        const themeIcon = document.getElementById('themeIcon');
        if (themeIcon) themeIcon.textContent = htmlTag.classList.contains('dark') ? '☀️' : '🌙';
        document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
            htmlTag.classList.toggle('dark');
            localStorage.setItem('theme', htmlTag.classList.contains('dark') ? 'dark' : 'light');
            if (themeIcon) themeIcon.textContent = htmlTag.classList.contains('dark') ? '☀️' : '🌙';
        });

        window.setBlogLang = function(lang) {
            const isHi = lang === 'hi';
            localStorage.setItem('preferredLang', isHi ? 'hi' : 'en');
            const bEn = document.getElementById('btnLangEn');
            const bHi = document.getElementById('btnLangHi');
            if (bEn && bHi) {
                bEn.className = !isHi ? 'px-2 py-1 rounded-lg bg-indigo-600 text-white transition' : 'px-2 py-1 rounded-lg text-slate-400 hover:text-white transition';
                bHi.className = isHi ? 'px-2 py-1 rounded-lg bg-indigo-600 text-white transition' : 'px-2 py-1 rounded-lg text-slate-400 hover:text-white transition';
            }
            document.querySelectorAll('.lang-en').forEach(el => el.classList.toggle('hidden', isHi));
            document.querySelectorAll('.lang-hi').forEach(el => el.classList.toggle('hidden', !isHi));
        };
        const qp = new URLSearchParams(window.location.search);
        if (qp.get('lang') === 'hi' || (!qp.get('lang') && localStorage.getItem('preferredLang') === 'hi')) {
            setBlogLang('hi');
        }

        window.copyBlogUrl = async function(btn) {
            try {
                if (navigator.clipboard) await navigator.clipboard.writeText(window.location.href);
                const orig = btn.innerHTML;
                btn.innerHTML = '✅ Copied';
                setTimeout(() => { btn.innerHTML = orig; }, 1600);
            } catch (e) {}
        };

        window.copySidebarCoupon = async function(e, code, btnEl) {
            e.preventDefault();
            e.stopPropagation();
            try {
                if (navigator.clipboard) await navigator.clipboard.writeText(code);
                const orig = btnEl.innerHTML;
                btnEl.innerHTML = '✅ ' + code;
                setTimeout(() => { btnEl.innerHTML = orig; }, 1600);
            } catch (err) {
                prompt('Copy code:', code);
            }
        };

        window.addEventListener('scroll', () => {
            const bar = document.getElementById('readProgressBar');
            if (!bar) return;
            const d = document.documentElement;
            const total = d.scrollHeight - d.clientHeight;
            bar.style.width = (total > 0 ? Math.min(100, Math.max(0, (window.scrollY / total) * 100)) : 0) + '%';
        }, { passive: true });
    </script>
    <script async src="https://www.googletagmanager.com/gtag/js?id=G-HH10S2KS46"></script>
    <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-HH10S2KS46');</script>
</body>
</html>`;

        return new Response(html, { status: 200, headers: CACHE_OK_HEADERS });
    } catch (err) {
        return new Response(`Temporary error loading article: ${escapeHtml(err.message)}`, { status: 500 });
    }
};
