// netlify/functions/seo-blog.mjs (v2.0)
// Crawlable Server-Rendered Bilingual Blog Articles at /blog/:slug
// Upgrades: Slug-first lookup with 301 redirect from legacy Doc IDs, native EN/HI switcher,
// structured Comparison Tables, Exam FAQs with FAQPage JSON-LD, Discover 16:9 image metadata,
// dateModified support, mobile + desktop TOC, and CLS-safe AdSense slots.

const PROJECT_ID = "stenogym";
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const SITE_URL = "https://stenogym.com";

const CACHE_OK_HEADERS = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=0, must-revalidate",
    "Netlify-CDN-Cache-Control": "public, durable, s-maxage=21600, stale-while-revalidate=86400",
    "Netlify-Vary": "query=",
    "X-Content-Type-Options": "nosniff"
};

const CACHE_404_HEADERS = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=0, must-revalidate",
    "Netlify-CDN-Cache-Control": "public, durable, s-maxage=600",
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
    return clean;
}

function buildTocAndInjectIds(html, prefix = "sec") {
    const headings = [];
    let idx = 0;
    const processed = html.replace(/<(h[23])([^>]*)>([\s\S]*?)<\/\1>/gi, (match, tag, attrs, inner) => {
        const text = stripTags(inner);
        if (!text) return match;
        const slug = `${prefix}-${idx++}-${text.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32)}`;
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
        const [{ post, matchedBy }, listRes] = await Promise.all([
            fetchBlogBySlugOrId(rawId),
            fetch(`${FIRESTORE_BASE}/blogs?pageSize=20`)
        ]);

        if (!post) {
            return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Guide Not Found | Stenogym</title><meta name="robots" content="noindex,follow"><script src="https://cdn.tailwindcss.com"></script></head><body class="bg-slate-50 min-h-screen flex items-center justify-center p-6 font-sans"><div class="bg-white border border-slate-200 rounded-3xl p-8 max-w-md text-center space-y-4"><div class="text-4xl">✍️</div><h1 class="text-xl font-black">Guide Not Found</h1><p class="text-sm text-slate-500">This guide may have moved. Browse all exam guides on our Blog Hub.</p><a href="/blog.html" class="inline-block bg-indigo-600 text-white font-black text-xs px-5 py-3 rounded-xl">Open Blog Hub &rarr;</a></div></body></html>`, { status: 404, headers: CACHE_404_HEADERS });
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

        const imgUrl = /^https?:\/\//i.test(post.image || "") ? post.image.trim() : "";

        const sanitizedEn = sanitizeServerHtml(rawBodyEn);
        const sanitizedHi = sanitizeServerHtml(rawBodyHi);
        const { html: bodyEnWithIds, headings: headingsEn } = buildTocAndInjectIds(sanitizedEn, "sec-en");
        const { html: bodyHiWithIds } = buildTocAndInjectIds(sanitizedHi, "sec-hi");

        const tableEnHtml = renderStructuredTableHtml(tableData, false, "sec-comparison-table");
        const tableHiHtml = renderStructuredTableHtml(tableData, true, "sec-comparison-table-hi");
        const faqsEnHtml = renderFaqsHtml(faqs, false, "sec-exam-faqs");
        const faqsHiHtml = renderFaqsHtml(faqs, true, "sec-exam-faqs-hi");

        const allTocHeadings = [...headingsEn];
        if (tableEnHtml) {
            allTocHeadings.push({ id: "sec-comparison-table", text: (tableData?.title || "Quick Reference Table"), isSub: false });
        }
        if (faqsEnHtml) {
            allTocHeadings.push({ id: "sec-exam-faqs", text: "Exam Doubts (FAQs)", isSub: false });
        }

        // Related posts: same category first
        let relatedPosts = [];
        if (listRes.ok) {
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
        }

        const tocDesktopHtml = allTocHeadings.length >= 2
            ? `<div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
                <h3 class="text-xs font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400 mb-3 pb-2 border-b border-slate-100 dark:border-slate-800">📑 Table of Contents</h3>
                <ul class="space-y-1.5 text-xs">
                    ${allTocHeadings.map((h) => `<li class="${h.isSub ? "pl-4" : "font-semibold"}"><a href="#${h.id}" class="text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 block py-0.5">${h.isSub ? "↳ " : "• "}${escapeHtml(h.text)}</a></li>`).join("")}
                </ul>
               </div>`
            : "";

        const tocMobileHtml = allTocHeadings.length >= 2
            ? `<details class="lg:hidden mb-6 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-4">
                <summary class="flex items-center justify-between cursor-pointer text-xs font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-400 list-none">
                    <span>📑 In This Guide (Jump to Section)</span>
                    <span class="faq-chev transition-transform duration-200">▼</span>
                </summary>
                <ul class="mt-3 pt-3 border-t border-slate-200 dark:border-slate-700 space-y-1.5 text-xs font-semibold">
                    ${allTocHeadings.map((h) => `<li class="${h.isSub ? "pl-4" : ""}"><a href="#${h.id}" class="text-slate-700 dark:text-slate-300 hover:text-indigo-600 block py-0.5">${h.isSub ? "↳ " : "• "}${escapeHtml(h.text)}</a></li>`).join("")}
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
                publisher: { "@type": "Organization", name: "Stenogym", url: `${SITE_URL}/` },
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
    <meta name="theme-color" content="#1e1b4b">

    <meta property="og:site_name" content="Stenogym">
    <meta property="og:type" content="article">
    <meta property="og:title" content="${escapeHtml(titleEn)} | Stenogym">
    <meta property="og:description" content="${escapeHtml(desc)}">
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
    <meta property="article:published_time" content="${escapeHtml(pubIso)}">
    <meta property="article:modified_time" content="${escapeHtml(modIso)}">
    <meta property="article:section" content="${escapeHtml(categoryEn)}">
    ${imgUrl ? `<meta property="og:image" content="${escapeHtml(imgUrl)}">\n    <meta property="og:image:width" content="1280">\n    <meta property="og:image:height" content="720">\n    <meta name="twitter:image" content="${escapeHtml(imgUrl)}">` : ""}
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHtml(titleEn)} | Stenogym">
    <meta name="twitter:description" content="${escapeHtml(desc)}">

    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">

    <script>
        if (localStorage.getItem('theme') === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
            document.documentElement.classList.add('dark');
        } else {
            document.documentElement.classList.remove('dark');
        }
    </script>
    <script src="https://cdn.tailwindcss.com"></script>
    <script>tailwind.config = { darkMode: 'class', theme: { extend: { fontFamily: { sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'] } } } };</script>
    <script defer src="/site-config.js?v=1.0"></script>
    <script async src="https://www.googletagmanager.com/gtag/js?id=G-HH10S2KS46"></script>
    <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-HH10S2KS46');</script>
    <script type="application/ld+json">${schemaJson}</script>

    <style>
        body { font-family: 'Inter', system-ui, -apple-system, sans-serif; }
        html { scroll-behavior: smooth; }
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
</head>
<body class="bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 font-sans min-h-screen flex flex-col pt-16 lg:pt-20 transition-colors duration-300">
    <!-- TOP READING PROGRESS BAR -->
    <div class="fixed top-16 lg:top-20 left-0 right-0 h-[3px] bg-slate-200/70 dark:bg-slate-800 z-40">
        <div id="readProgressBar" class="h-full bg-gradient-to-r from-indigo-600 via-blue-500 to-cyan-400 transition-[width] duration-100" style="width:0%;"></div>
    </div>

    <nav class="fixed top-0 left-0 right-0 z-50 bg-indigo-950 dark:bg-slate-950 border-b border-white/10 h-16 lg:h-20">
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

    <main class="flex-grow max-w-7xl mx-auto px-4 md:px-6 py-6 md:py-9 w-full flex flex-col lg:flex-row gap-8">
        <div class="w-full lg:w-2/3 flex flex-col">
            <nav aria-label="Breadcrumb" class="flex items-center justify-between gap-2 mb-5 text-xs font-bold text-slate-500 dark:text-slate-400">
                <div class="flex items-center gap-1.5 flex-wrap">
                    <a href="/index.html" class="hover:text-indigo-600">Home</a> <span>›</span>
                    <a href="/blog.html" class="hover:text-indigo-600">Blog</a> <span>›</span>
                    <span class="text-indigo-600 dark:text-indigo-400 font-black lang-en">${escapeHtml(categoryEn)}</span>
                    <span class="text-indigo-600 dark:text-indigo-400 font-black lang-hi hidden">${escapeHtml(categoryHi)}</span>
                </div>
                <a href="/blog.html" class="text-indigo-600 dark:text-indigo-400 hover:underline font-black">&larr; All Guides</a>
            </nav>

            <article class="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
                ${imgUrl
                    ? `<figure class="w-full aspect-[16/9] relative overflow-hidden bg-slate-900"><img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(titleEn)}" width="1280" height="720" fetchpriority="high" decoding="async" class="w-full h-full object-cover"></figure>`
                    : `<div class="w-full bg-gradient-to-r from-indigo-700 via-blue-700 to-cyan-600 p-6 md:p-8 text-white">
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
                    <h2 class="text-lg font-black text-slate-900 dark:text-white">Keep Reading</h2>
                    <a href="/blog.html" class="text-xs font-black text-indigo-600 dark:text-indigo-400 hover:underline">All Guides &rarr;</a>
                </div>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    ${relatedPosts.map((rp) => `<a href="/blog/${encodeURIComponent((rp.slug || "").trim() || rp.id)}" class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 rounded-2xl p-5 shadow-2xs transition block">
                        <span class="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-400">${escapeHtml(rp.category || "Guide")}</span>
                        <h3 class="text-sm md:text-base font-black text-slate-900 dark:text-white mt-1 mb-2 line-clamp-2">${escapeHtml(rp.title)}</h3>
                        <span class="text-xs font-black text-indigo-600 dark:text-indigo-400">Read Guide &rarr;</span>
                    </a>`).join("")}
                </div>
            </section>` : ""}
        </div>

        <aside class="w-full lg:w-1/3">
            <div class="lg:sticky lg:top-24 space-y-5">
                ${tocDesktopHtml}
                <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
                    <h3 class="text-xs font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400">⚡ Free Exam Toolkit</h3>
                    <div class="grid grid-cols-2 gap-2.5 text-xs font-black">
                        <a href="/current-affairs-archive" class="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-slate-900 dark:text-white hover:border-indigo-400 border border-indigo-100 dark:border-indigo-900">📚 2026 Archive</a>
                        <a href="/gk.html" class="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-slate-900 dark:text-white hover:border-emerald-400 border border-emerald-100 dark:border-emerald-900">📖 Static GK</a>
                        <a href="/app.html" class="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-slate-900 dark:text-white hover:border-blue-400 border border-blue-100 dark:border-blue-900">🎧 Steno Room</a>
                        <a href="/gear.html" class="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-slate-900 dark:text-white hover:border-amber-400 border border-amber-100 dark:border-amber-900">🛒 Books &amp; Gear</a>
                    </div>
                </div>
                <div class="rounded-2xl bg-gradient-to-br from-[#0088cc] to-indigo-700 text-white p-5 shadow-md space-y-2.5">
                    <h3 class="text-base font-black">Free Daily Revision PDFs</h3>
                    <p class="text-xs text-sky-100">Join Stenogym on Telegram for daily Current Affairs PDFs &amp; shorthand outlines.</p>
                    <a href="https://t.me/stenogym" target="_blank" rel="noopener noreferrer" class="inline-block w-full text-center bg-white text-[#0077b5] font-black text-xs py-2.5 rounded-xl">✈ Join t.me/stenogym &rarr;</a>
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

        window.addEventListener('scroll', () => {
            const bar = document.getElementById('readProgressBar');
            if (!bar) return;
            const d = document.documentElement;
            const total = d.scrollHeight - d.clientHeight;
            bar.style.width = (total > 0 ? Math.min(100, Math.max(0, (window.scrollY / total) * 100)) : 0) + '%';
        }, { passive: true });
    </script>
</body>
</html>`;

        return new Response(html, { status: 200, headers: CACHE_OK_HEADERS });
    } catch (err) {
        return new Response(`Temporary error loading article: ${escapeHtml(err.message)}`, { status: 500 });
    }
};
