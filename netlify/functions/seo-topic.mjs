// netlify/functions/seo-topic.mjs
// Crawlable SEO Pages for /topics/:slug and /daily/:date
// Now includes: 12-Category Sibling Interlinking, Prev/Next Day Navigation, Master Archive Breadcrumb,
// Self-Test Answer Blur Toggle, Dark Mode, and Netlify Durable CDN Cache.

const PROJECT_ID = "stenogym";
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const SITE_URL = "https://stenogym.com";

const CACHE_OK_HEADERS = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=0, must-revalidate",
    "Netlify-CDN-Cache-Control": "public, durable, s-maxage=43200, stale-while-revalidate=86400",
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
        for (const [k, v] of Object.entries(val.mapValue.fields)) {
            out[k] = parseFirestoreVal(v);
        }
        return out;
    }
    return null;
}

function formatFirestoreDoc(doc) {
    const out = {};
    if (doc && doc.fields) {
        for (const [k, v] of Object.entries(doc.fields)) {
            out[k] = parseFirestoreVal(v);
        }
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

function stripEmojiAndMd(str) {
    return String(str || "")
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{200D}]/gu, "")
        .replace(/\*\*(.+?)\*\*/g, "$1")
        .replace(/\s+/g, " ")
        .trim();
}

function formatHighlight(str) {
    return escapeHtml(String(str || ""))
        .replace(/\*\*\*(.+?)\*\*\*/g, "**$1**")
        .replace(/\*\*(.+?)\*\*/g, '<strong class="text-indigo-700 dark:text-amber-300 font-extrabold">$1</strong>');
}

function getISTDateString(now = new Date()) {
    const ist = new Date(now.getTime() + 5.5 * 3600 * 1000);
    const yyyy = ist.getUTCFullYear();
    const mm = String(ist.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(ist.getUTCDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
}

function shiftDateString(dateStr, deltaDays) {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function formatDisplayDate(dateStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
    const [y, m, d] = dateStr.split("-").map(Number);
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return `${String(d).padStart(2, "0")} ${months[(m - 1) % 12]} ${y}`;
}

function isDirectCheckoutUrl(url) {
    return /razorpay\.|rzp\.io|cosmofeed\.com|topmate\.io/i.test(String(url || ""));
}

function renderNotFoundPage(label) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Study Deck Not Found | Stenogym</title>
    <meta name="robots" content="noindex, follow">
    <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-slate-50 text-slate-800 min-h-screen flex items-center justify-center p-6 font-sans">
    <div class="bg-white border border-slate-200 rounded-3xl p-8 max-w-md w-full text-center shadow-sm space-y-4">
        <div class="text-5xl">🗞️</div>
        <h1 class="text-xl font-black text-slate-900">Deck Not Found</h1>
        <p class="text-sm text-slate-500">We couldn't find published notes for <strong>${escapeHtml(label)}</strong> yet. Browse all available Current Affairs sets in our Master Archive.</p>
        <div class="flex flex-col gap-2 pt-2">
            <a href="/current-affairs-archive" class="bg-indigo-600 hover:bg-indigo-700 text-white font-black text-sm py-3 rounded-xl">📚 Open 2026 Master Archive</a>
            <a href="/current-affairs.html" class="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm py-2.5 rounded-xl">⚡ Open Live Quiz Desk</a>
        </div>
    </div>
</body>
</html>`;
}

function renderSeoHtmlPage({
    title,
    subtitle,
    canonicalUrl,
    publishedDate,
    cards,
    practiceUrl,
    youtubeUrl = "",
    pdfUrl = "https://t.me/stenogym",
    isPaid = false,
    bundlePrice = 21,
    relatedBlockHtml = ""
}) {
    const cleanTitle = stripEmojiAndMd(title) || "Current Affairs Revision Digest";
    const metaDesc = `${cleanTitle} — ${cards.length} verified Current Affairs notes, Static GK facts, and exam MCQs for SSC CGL, CHSL, Stenographer, IBPS PO/Clerk & RRB NTPC on Stenogym.`;

    const grouped = {};
    for (const c of cards) {
        const cat = stripEmojiAndMd(c.category || "Current Affairs") || "Current Affairs";
        if (!grouped[cat]) grouped[cat] = [];
        grouped[cat].push(c);
    }

    let bodySections = "";
    let qCounter = 0;
    for (const [cat, list] of Object.entries(grouped)) {
        bodySections += `<section class="space-y-4">
            <h2 class="text-xl md:text-2xl font-black text-slate-900 dark:text-white border-b-2 border-indigo-600 pb-2">${escapeHtml(cat)} (${list.length})</h2>`;
        for (const c of list) {
            qCounter++;
            const mcq = c.mcq || {};
            const opts = Array.isArray(mcq.options) ? mcq.options : [];
            const ansIdx = Number(mcq.correctIndex) || 0;
            const ansChar = String.fromCharCode(65 + ansIdx);
            const ansTxt = opts[ansIdx] || "";
            const bullets = (Array.isArray(c.contextBullets) ? c.contextBullets : []).filter((b) => String(b || "").trim());
            const staticTxt = c.staticBox?.facts || "";
            const subCat = stripEmojiAndMd(c.subCategory || cat);

            bodySections += `<article class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 md:p-6 shadow-xs space-y-3">
                <div class="text-xs font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400">#${qCounter} &bull; ${escapeHtml(subCat)}</div>
                ${c.oneLiner ? `<h3 class="text-base md:text-lg font-black text-slate-900 dark:text-white leading-snug">${formatHighlight(c.oneLiner)}</h3>` : ""}
                ${bullets.length ? `<ul class="list-disc pl-5 space-y-1.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${bullets.map((b) => `<li>${formatHighlight(b)}</li>`).join("")}</ul>` : ""}
                ${staticTxt ? `<div class="bg-indigo-50 dark:bg-indigo-950/40 border-l-4 border-indigo-600 p-3 rounded-r-xl text-xs md:text-sm text-slate-700 dark:text-slate-200"><strong>Static GK:</strong> ${formatHighlight(staticTxt)}</div>` : ""}
                ${mcq.question ? `<div class="bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl p-4 text-sm space-y-2">
                    <p class="font-bold text-slate-900 dark:text-white">Q${qCounter}. ${formatHighlight(mcq.question)}</p>
                    ${opts.length ? `<p class="text-xs text-slate-700 dark:text-slate-300">${opts.map((o, oi) => `<strong>${String.fromCharCode(65 + oi)}.</strong> ${escapeHtml(stripEmojiAndMd(o))}`).join(" &nbsp;|&nbsp; ")}</p>` : ""}
                    <div class="ans-reveal transition-all">
                        <p class="text-xs font-black text-emerald-800 dark:text-emerald-300">Answer: Option ${ansChar}${ansTxt ? ` (${escapeHtml(stripEmojiAndMd(ansTxt))})` : ""}</p>
                        ${mcq.explanation ? `<p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-1">${formatHighlight(mcq.explanation)}</p>` : ""}
                    </div>
                </div>` : ""}
            </article>`;
        }
        bodySections += `</section>`;
    }

    const paidActive = Boolean(isPaid || isDirectCheckoutUrl(pdfUrl));
    const safePdfUrl = /^https?:\/\//i.test(pdfUrl || "") ? pdfUrl : "https://t.me/stenogym";
    const pdfBtnHtml = paidActive
        ? `<a href="${escapeHtml(safePdfUrl)}" target="_blank" rel="noopener noreferrer" class="bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-black text-xs px-5 py-3 rounded-xl shadow-md transition">🔥 Print-Ready Mega PDF — ₹${bundlePrice}</a>`
        : `<a href="${escapeHtml(safePdfUrl)}" target="_blank" rel="noopener noreferrer" class="bg-[#0088cc] hover:bg-[#0077b5] text-white font-black text-xs px-5 py-3 rounded-xl shadow-md transition">✈ Free Daily PDF on Telegram</a>`;

    const ytBtnHtml = /^https?:\/\//i.test(youtubeUrl || "")
        ? `<a href="${escapeHtml(youtubeUrl)}" target="_blank" rel="noopener noreferrer" class="bg-rose-600 hover:bg-rose-700 text-white font-black text-xs px-5 py-3 rounded-xl shadow-md transition">▶ Watch Full YouTube Marathon</a>`
        : "";

    const schemaJson = JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "LearningResource",
                name: cleanTitle,
                description: metaDesc,
                datePublished: publishedDate,
                dateModified: publishedDate,
                isAccessibleForFree: true,
                educationalLevel: "SSC CGL, CHSL, Stenographer, IBPS PO/Clerk, RRB NTPC",
                author: { "@type": "Organization", name: "Stenogym Editorial Desk", url: `${SITE_URL}/about.html` },
                provider: { "@type": "Organization", name: "Stenogym", url: `${SITE_URL}/` },
                url: canonicalUrl
            },
            {
                "@type": "BreadcrumbList",
                itemListElement: [
                    { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
                    { "@type": "ListItem", position: 2, name: "Current Affairs Archive", item: `${SITE_URL}/current-affairs-archive` },
                    { "@type": "ListItem", position: 3, name: cleanTitle, item: canonicalUrl }
                ]
            }
        ]
    });

    return `<!DOCTYPE html>
<html lang="en" class="light">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(cleanTitle)} — Verified Notes &amp; MCQs | Stenogym</title>
    <meta name="description" content="${escapeHtml(metaDesc)}">
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
    <meta name="robots" content="index, follow, max-image-preview:large">
    <link rel="manifest" href="/manifest.json">
    <meta name="theme-color" content="#1e1b4b">
    <meta property="og:site_name" content="Stenogym">
    <meta property="og:type" content="article">
    <meta property="og:title" content="${escapeHtml(cleanTitle)} | Stenogym">
    <meta property="og:description" content="${escapeHtml(metaDesc)}">
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHtml(cleanTitle)} | Stenogym">
    <meta name="twitter:description" content="${escapeHtml(metaDesc)}">
    <script>
        if (localStorage.getItem('theme') === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
            document.documentElement.classList.add('dark');
        } else {
            document.documentElement.classList.remove('dark');
        }
    </script>
    <script src="https://cdn.tailwindcss.com"></script>
    <script>tailwind.config = { darkMode: 'class' };</script>
    <script defer src="/site-config.js?v=1.0"></script>
    <script async src="https://www.googletagmanager.com/gtag/js?id=G-HH10S2KS46"></script>
    <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-HH10S2KS46');</script>
    <script type="application/ld+json">${schemaJson}</script>
    <style>
        body.self-test .ans-reveal { filter: blur(6px); user-select: none; cursor: pointer; }
        body.self-test .ans-reveal:hover { filter: blur(0); }
        .ad-slot-wrapper { width: 100%; overflow: hidden; text-align: center; }
        .ad-slot-wrapper[data-ad-active="true"] { min-height: 100px; margin: 16px 0; padding: 8px 0; border-radius: 1rem; background: rgba(148,163,184,0.06); }
    </style>
</head>
<body class="bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 font-sans min-h-screen flex flex-col transition-colors duration-300">
    <nav class="bg-indigo-950 dark:bg-slate-950 text-white shadow-md sticky top-0 z-50 border-b border-white/10">
        <div class="max-w-6xl mx-auto px-4 md:px-6 h-16 flex justify-between items-center">
            <a href="/index.html" class="font-black tracking-wider text-xl uppercase"><span class="text-yellow-400">✏️</span> STENOGYM</a>
            <div class="flex items-center gap-3 md:gap-5 text-xs md:text-sm font-bold">
                <button id="themeToggleBtn" aria-label="Toggle Dark Mode" class="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white"><span id="themeIcon">🌙</span></button>
                <a href="/current-affairs-archive" class="text-cyan-300 hover:text-white">📚 2026 Archive</a>
                <a href="/current-affairs.html" class="text-slate-300 hover:text-white hidden sm:inline">Live Quiz Desk</a>
                <a href="/gk.html" class="text-slate-300 hover:text-white hidden md:inline">Static GK</a>
                <a href="/blog.html" class="text-slate-300 hover:text-white hidden md:inline">Blog</a>
                <a href="/gear.html" class="text-amber-300 hover:text-white">🛒 Books &amp; Gear</a>
            </div>
        </div>
    </nav>

    <header class="bg-slate-900 text-white py-8 px-4 border-b-4 border-indigo-600">
        <div class="max-w-4xl mx-auto space-y-3.5">
            <nav aria-label="Breadcrumb" class="text-[11px] font-bold text-indigo-300 flex flex-wrap items-center gap-1.5">
                <a href="/index.html" class="hover:text-white">Home</a> <span>›</span>
                <a href="/current-affairs-archive" class="hover:text-white">Current Affairs Archive</a> <span>›</span>
                <span class="text-cyan-300">${escapeHtml(cleanTitle)}</span>
            </nav>
            <div class="text-xs font-black uppercase tracking-wider text-emerald-400">✅ Stenogym Editorial Desk &bull; PIB, RBI &amp; Official Sources &bull; Updated ${escapeHtml(publishedDate)}</div>
            <h1 class="text-2xl md:text-4xl font-black leading-tight">${escapeHtml(cleanTitle)}</h1>
            <p class="text-sm md:text-base text-slate-300">${escapeHtml(subtitle || `${cards.length} verified Current Affairs notes, Static GK facts, and PYQ-style MCQs for SSC, IBPS & RRB.`)}</p>
            <div class="flex flex-wrap items-center gap-2.5 pt-2">
                <a href="${escapeHtml(practiceUrl)}" class="bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs px-5 py-3 rounded-xl shadow-md transition">⚡ Practice Free Interactive Quiz &rarr;</a>
                ${pdfBtnHtml}
                ${ytBtnHtml}
                <button type="button" onclick="toggleSelfTest(this)" class="bg-white/10 hover:bg-white/20 border border-white/20 text-white font-black text-xs px-4 py-3 rounded-xl transition">👁️ Hide Answers (Self-Test)</button>
            </div>
        </div>
    </header>

    <main class="flex-grow max-w-4xl mx-auto w-full px-4 md:px-6 py-8 space-y-8">
        <div class="ad-slot-wrapper" data-ad-slot="seo-top" data-ad-active="false"></div>
        ${bodySections}
        <div class="ad-slot-wrapper" data-ad-slot="seo-bottom" data-ad-active="false"></div>

        ${relatedBlockHtml}

        <section class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 text-center space-y-3 shadow-xs">
            <h2 class="text-lg font-black text-slate-900 dark:text-white">Ready to Test Your Retention?</h2>
            <p class="text-xs md:text-sm text-slate-500 dark:text-slate-400">Practice all ${cards.length} verified questions in interactive Flip &amp; Learn and Rapid Quiz mode — 100% free on Stenogym.</p>
            <div class="flex flex-wrap justify-center gap-2.5 pt-1">
                <a href="${escapeHtml(practiceUrl)}" class="bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs px-5 py-2.5 rounded-xl">⚡ Open Interactive Quiz</a>
                <a href="/current-affairs-archive" class="bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white font-black text-xs px-5 py-2.5 rounded-xl">📚 Browse 2026 Master Archive</a>
                <a href="https://t.me/stenogym" target="_blank" rel="noopener noreferrer" class="bg-[#0088cc] text-white font-black text-xs px-5 py-2.5 rounded-xl">✈ Official Telegram</a>
                <a href="/gear.html#mocks" class="bg-amber-100 text-amber-900 font-black text-xs px-5 py-2.5 rounded-xl">🎯 Best Mock Passes &amp; Books</a>
            </div>
        </section>
    </main>

    <footer class="bg-slate-900 text-slate-400 py-8 px-6 text-center text-xs space-y-3 border-t-4 border-indigo-600">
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
        <div class="flex justify-center gap-4 pt-1 font-bold">
            <a href="https://t.me/stenogym" target="_blank" rel="noopener noreferrer" class="text-sky-400">Telegram</a>
            <a href="https://youtube.com/@stenogym" target="_blank" rel="noopener noreferrer" class="text-rose-400">YouTube</a>
            <a href="https://www.facebook.com/stenogym" target="_blank" rel="noopener noreferrer" class="text-blue-400">Facebook</a>
            <a href="https://www.instagram.com/stenogym" target="_blank" rel="noopener noreferrer" class="text-pink-400">Instagram</a>
        </div>
        <p>&copy; 2026 Stenogym. All rights reserved. 100% Free Online Study Platform.</p>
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
        window.toggleSelfTest = function(btn) {
            const active = document.body.classList.toggle('self-test');
            btn.textContent = active ? '👀 Show All Answers' : '👁️ Hide Answers (Self-Test)';
        };
    </script>
</body>
</html>`;
}

export default async (req) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
        return new Response("Method Not Allowed", { status: 405 });
    }

    const url = new URL(req.url);
    const pathname = url.pathname.replace(/\/+$/, "");

    try {
        // Branch 1: /topics/:slug -> Reads ca_drills/{slug} + sibling topics in same folder
        const topicMatch = pathname.match(/^\/topics\/([^/]+)$/i);
        if (topicMatch) {
            const rawSlug = decodeURIComponent(topicMatch[1]).replace(/\.html$/i, "").trim();
            if (!rawSlug || rawSlug.length > 140) {
                return new Response(renderNotFoundPage(rawSlug || "Invalid Topic"), { status: 404, headers: CACHE_404_HEADERS });
            }

            const res = await fetch(`${FIRESTORE_BASE}/ca_drills/${encodeURIComponent(rawSlug)}`);
            if (!res.ok) {
                return new Response(renderNotFoundPage(rawSlug), { status: 404, headers: CACHE_404_HEADERS });
            }
            const docJson = await res.json();
            const deck = formatFirestoreDoc(docJson);
            const cards = Array.isArray(deck.cards) ? deck.cards : [];
            if (cards.length === 0) {
                return new Response(renderNotFoundPage(rawSlug), { status: 404, headers: CACHE_404_HEADERS });
            }

            // Fetch sibling decks in the same folder (if folderName is set) for 12-category internal linking
            let relatedBlockHtml = "";
            if (deck.folderName) {
                try {
                    const sibRes = await fetch(`${FIRESTORE_BASE}:runQuery`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            structuredQuery: {
                                select: { fields: [{ fieldPath: "displayTitle" }, { fieldPath: "count" }] },
                                from: [{ collectionId: "ca_drills" }],
                                where: {
                                    compositeFilter: {
                                        op: "AND",
                                        filters: [
                                            { fieldFilter: { field: { fieldPath: "docType" }, op: "EQUAL", value: { stringValue: "summary" } } },
                                            { fieldFilter: { field: { fieldPath: "folderName" }, op: "EQUAL", value: { stringValue: deck.folderName } } }
                                        ]
                                    }
                                }
                            }
                        })
                    });
                    if (sibRes.ok) {
                        const sRows = await sibRes.json();
                        const siblings = (Array.isArray(sRows) ? sRows : [])
                            .filter((r) => r.document)
                            .map((r) => formatFirestoreDoc(r.document))
                            .filter((s) => s.id && s.id !== rawSlug);

                        if (siblings.length > 0) {
                            relatedBlockHtml = `
                            <section class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 md:p-6 shadow-xs space-y-3">
                                <div class="flex items-center justify-between gap-2">
                                    <h2 class="text-base md:text-lg font-black text-slate-900 dark:text-white">📁 More Categories in ${escapeHtml(deck.folderName)}</h2>
                                    <a href="/current-affairs-archive#sec-monthly" class="text-xs font-black text-indigo-600 dark:text-indigo-400 hover:underline">All Months &rarr;</a>
                                </div>
                                <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                                    ${siblings.map((s) => {
                                        const sTitle = stripEmojiAndMd(s.displayTitle) || s.id.replace(/[-_]+/g, " ");
                                        return `<a href="/topics/${encodeURIComponent(s.id)}" class="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 border border-slate-200 dark:border-slate-700 hover:border-indigo-400 transition text-xs font-bold text-slate-800 dark:text-slate-100">
                                            <span class="truncate">${escapeHtml(sTitle)}</span>
                                            <span class="text-[10px] font-black text-indigo-600 dark:text-indigo-400 whitespace-nowrap">${Number(s.count) || ""} Qs &rarr;</span>
                                        </a>`;
                                    }).join("")}
                                </div>
                            </section>`;
                        }
                    }
                } catch (e) {}
            }

            const title = deck.displayTitle || rawSlug.replace(/[-_]+/g, " ");
            const folderPrefix = deck.folderName ? `${deck.folderName} • ` : "";
            const publishedDate = deck.timestamp ? String(deck.timestamp).slice(0, 10) : getISTDateString();

            const html = renderSeoHtmlPage({
                title: deck.folderName && !title.toLowerCase().includes(deck.folderName.toLowerCase()) ? `${title} (${deck.folderName})` : title,
                subtitle: `${folderPrefix}${cards.length} Verified Exam Notes, Static GK Facts & MCQs for SSC, IBPS & RRB`,
                canonicalUrl: `${SITE_URL}/topics/${encodeURIComponent(rawSlug)}`,
                publishedDate,
                cards,
                practiceUrl: `/current-affairs.html?topic=${encodeURIComponent(rawSlug)}`,
                youtubeUrl: deck.youtubeUrl || "",
                pdfUrl: deck.pdfEmbedUrl_en || deck.pdfEmbedUrl || deck.folderPdfUrl_en || "https://t.me/stenogym",
                isPaid: Boolean(deck.isPaidBundle),
                bundlePrice: Number(deck.bundlePrice) || 21,
                relatedBlockHtml
            });
            return new Response(html, { status: 200, headers: CACHE_OK_HEADERS });
        }

        // Branch 2: /daily/YYYY-MM-DD -> Queries daily_news + Prev/Next Day Links
        const dailyMatch = pathname.match(/^\/daily\/(\d{4}-\d{2}-\d{2})$/i);
        if (dailyMatch) {
            const dateStr = dailyMatch[1];
            const todayIst = getISTDateString();
            if (dateStr > todayIst) {
                return new Response(renderNotFoundPage(dateStr), { status: 404, headers: CACHE_404_HEADERS });
            }

            const qRes = await fetch(`${FIRESTORE_BASE}:runQuery`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    structuredQuery: {
                        from: [{ collectionId: "daily_news" }],
                        where: { fieldFilter: { field: { fieldPath: "date" }, op: "EQUAL", value: { stringValue: dateStr } } }
                    }
                })
            });
            if (!qRes.ok) {
                return new Response(renderNotFoundPage(dateStr), { status: 404, headers: CACHE_404_HEADERS });
            }
            const rows = await qRes.json();
            const nowMs = Date.now();
            const cards = (Array.isArray(rows) ? rows : [])
                .filter((r) => r.document)
                .map((r) => formatFirestoreDoc(r.document))
                .filter((c) => {
                    if (c.publishAt) {
                        const pMs = Date.parse(c.publishAt);
                        if (!isNaN(pMs) && pMs > nowMs) return false;
                    }
                    return true;
                });

            if (cards.length === 0) {
                return new Response(renderNotFoundPage(formatDisplayDate(dateStr)), { status: 404, headers: CACHE_404_HEADERS });
            }

            const prevDate = shiftDateString(dateStr, -1);
            const nextDate = shiftDateString(dateStr, 1);
            const canShowNext = nextDate <= todayIst;

            const relatedBlockHtml = `
            <nav aria-label="Daily Digest Navigation" class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <a href="/daily/${prevDate}" class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 rounded-2xl p-4 text-left transition shadow-2xs">
                    <div class="text-[10px] font-black uppercase text-slate-400">&larr; Previous Day</div>
                    <div class="text-sm font-black text-slate-900 dark:text-white mt-0.5">${formatDisplayDate(prevDate)}</div>
                </a>
                <a href="/current-affairs-archive" class="bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 rounded-2xl p-4 text-center transition">
                    <div class="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-400">All Dates &amp; Months</div>
                    <div class="text-sm font-black text-indigo-900 dark:text-white mt-0.5">📚 2026 Master Archive</div>
                </a>
                ${canShowNext
                    ? `<a href="/daily/${nextDate}" class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 rounded-2xl p-4 text-right transition shadow-2xs">
                        <div class="text-[10px] font-black uppercase text-slate-400">Next Day &rarr;</div>
                        <div class="text-sm font-black text-slate-900 dark:text-white mt-0.5">${formatDisplayDate(nextDate)}</div>
                       </a>`
                    : `<a href="/current-affairs.html?tab=monthly" class="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl p-4 text-right transition">
                        <div class="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400">Monthly Revision &rarr;</div>
                        <div class="text-sm font-black text-emerald-900 dark:text-white mt-0.5">📁 12-Category Decks</div>
                       </a>`}
            </nav>`;

            const dispDate = formatDisplayDate(dateStr);
            const html = renderSeoHtmlPage({
                title: `Daily Current Affairs — ${dispDate}`,
                subtitle: `${cards.length} Exam-Verified News Cards, Static GK Facts & Rapid MCQs for SSC CGL, IBPS PO & RRB NTPC`,
                canonicalUrl: `${SITE_URL}/daily/${dateStr}`,
                publishedDate: dateStr,
                cards,
                practiceUrl: `/current-affairs.html?tab=daily&date=${encodeURIComponent(dateStr)}`,
                youtubeUrl: "",
                pdfUrl: "https://t.me/stenogym",
                isPaid: false,
                relatedBlockHtml
            });
            return new Response(html, { status: 200, headers: CACHE_OK_HEADERS });
        }

        return new Response(renderNotFoundPage(pathname), { status: 404, headers: CACHE_404_HEADERS });
    } catch (err) {
        return new Response(`Temporary error loading study page: ${escapeHtml(err.message)}`, { status: 500 });
    }
};
