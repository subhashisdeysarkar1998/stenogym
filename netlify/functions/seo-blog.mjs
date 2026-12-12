// netlify/functions/seo-blog.mjs
// Crawlable Server-Rendered Blog Articles at /blog/:id
// Delivers full HTML, styled tables, TOC, Article + BreadcrumbList JSON-LD, and rich Open Graph cards.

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
    // Wrap tables in responsive horizontal scroll wrapper
    clean = clean.replace(/<table\b/gi, '<div class="table-wrap"><table').replace(/<\/table>/gi, '</table></div>');
    return clean;
}

function buildTocAndInjectIds(html) {
    const headings = [];
    let idx = 0;
    const processed = html.replace(/<(h[23])([^>]*)>([\s\S]*?)<\/\1>/gi, (match, tag, attrs, inner) => {
        const text = stripTags(inner);
        if (!text) return match;
        const slug = `sec-${idx++}-${text.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32)}`;
        headings.push({ id: slug, text, isSub: tag.toLowerCase() === "h3" });
        const cleanAttrs = attrs.replace(/\sid\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
        return `<${tag}${cleanAttrs} id="${slug}">${inner}</${tag}>`;
    });
    return { html: processed, headings };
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
    if (!rawId || rawId.length > 140) {
        return new Response("Invalid Article ID", { status: 404, headers: CACHE_404_HEADERS });
    }

    try {
        const [postRes, listRes] = await Promise.all([
            fetch(`${FIRESTORE_BASE}/blogs/${encodeURIComponent(rawId)}`),
            fetch(`${FIRESTORE_BASE}/blogs?pageSize=6`)
        ]);

        if (!postRes.ok) {
            return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Guide Not Found | Stenogym</title><meta name="robots" content="noindex,follow"><script src="https://cdn.tailwindcss.com"></script></head><body class="bg-slate-50 min-h-screen flex items-center justify-center p-6 font-sans"><div class="bg-white border border-slate-200 rounded-3xl p-8 max-w-md text-center space-y-4"><div class="text-4xl">✍️</div><h1 class="text-xl font-black">Guide Not Found</h1><p class="text-sm text-slate-500">This guide may have moved. Browse all exam guides on our Blog Hub.</p><a href="/blog.html" class="inline-block bg-indigo-600 text-white font-black text-xs px-5 py-3 rounded-xl">Open Blog Hub &rarr;</a></div></body></html>`, { status: 404, headers: CACHE_404_HEADERS });
        }

        const post = formatFirestoreDoc(await postRes.json());
        const title = post.title || "Stenogym Exam Guide";
        const category = post.category || "Exam Guide";
        const rawBody = post.content || "";
        const plainText = stripTags(rawBody);
        const wordCount = plainText.split(/\s+/).filter(Boolean).length;
        const readMins = Math.max(1, Math.ceil(wordCount / 200));
        const desc = plainText.slice(0, 160) || title;
        const pubIso = post.createdAt && !isNaN(Date.parse(post.createdAt)) ? new Date(post.createdAt).toISOString() : new Date().toISOString();
        const dispDate = new Date(pubIso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
        const imgUrl = /^https?:\/\//i.test(post.image || "") ? post.image : "";
        const canonicalUrl = `${SITE_URL}/blog/${encodeURIComponent(rawId)}`;

        const sanitized = sanitizeServerHtml(rawBody);
        const { html: bodyWithIds, headings } = buildTocAndInjectIds(sanitized);

        let relatedPosts = [];
        if (listRes.ok) {
            const listJson = await listRes.json();
            if (Array.isArray(listJson.documents)) {
                relatedPosts = listJson.documents.map(formatFirestoreDoc).filter((p) => p.id && p.id !== rawId && p.title).slice(0, 2);
            }
        }

        const tocHtml = headings.length >= 2
            ? `<div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
                <h3 class="text-xs font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400 mb-3 pb-2 border-b border-slate-100 dark:border-slate-800">📑 Table of Contents</h3>
                <ul class="space-y-1.5 text-xs">
                    ${headings.map((h) => `<li class="${h.isSub ? "pl-4" : "font-semibold"}"><a href="#${h.id}" class="text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 block py-0.5">${h.isSub ? "↳ " : "• "}${escapeHtml(h.text)}</a></li>`).join("")}
                </ul>
               </div>`
            : "";

        const schemaJson = JSON.stringify({
            "@context": "https://schema.org",
            "@graph": [
                {
                    "@type": "Article",
                    headline: title,
                    description: desc,
                    articleSection: category,
                    wordCount,
                    inLanguage: "en-IN",
                    image: imgUrl ? [imgUrl] : undefined,
                    datePublished: pubIso,
                    dateModified: pubIso,
                    author: { "@type": "Organization", name: "Stenogym Editorial Desk", url: `${SITE_URL}/about.html` },
                    publisher: { "@type": "Organization", name: "Stenogym", url: `${SITE_URL}/` },
                    mainEntityOfPage: { "@type": "WebPage", "@id": canonicalUrl }
                },
                {
                    "@type": "BreadcrumbList",
                    itemListElement: [
                        { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
                        { "@type": "ListItem", position: 2, name: "Blog", item: `${SITE_URL}/blog.html` },
                        { "@type": "ListItem", position: 3, name: title, item: canonicalUrl }
                    ]
                }
            ]
        });

        const html = `<!DOCTYPE html>
<html lang="en" class="light">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(title)} | Stenogym Blog</title>
    <meta name="description" content="${escapeHtml(desc)}">
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
    <meta name="robots" content="index, follow, max-image-preview:large">
    <link rel="manifest" href="/manifest.json">
    <meta name="theme-color" content="#1e1b4b">

    <meta property="og:site_name" content="Stenogym">
    <meta property="og:type" content="article">
    <meta property="og:title" content="${escapeHtml(title)} | Stenogym">
    <meta property="og:description" content="${escapeHtml(desc)}">
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
    ${imgUrl ? `<meta property="og:image" content="${escapeHtml(imgUrl)}">` : ""}
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHtml(title)} | Stenogym">
    <meta name="twitter:description" content="${escapeHtml(desc)}">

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
        html { scroll-behavior: smooth; }
        .article-content p { margin-bottom: 1.45rem; line-height: 1.85; color: #334155; font-size: 1.0625rem; }
        .article-content h2 { font-size: 1.65rem; font-weight: 900; color: #0f172a; margin-top: 2.3rem; margin-bottom: 1rem; scroll-margin-top: 96px; padding-bottom: 0.4rem; border-bottom: 2px solid #e2e8f0; }
        .article-content h3 { font-size: 1.25rem; font-weight: 800; color: #1e293b; margin-top: 1.8rem; margin-bottom: 0.7rem; scroll-margin-top: 96px; }
        .article-content ul { list-style-type: disc; padding-left: 1.65rem; margin-bottom: 1.45rem; color: #334155; }
        .article-content ol { list-style-type: decimal; padding-left: 1.65rem; margin-bottom: 1.45rem; color: #334155; }
        .article-content li { margin-bottom: 0.55rem; line-height: 1.75; }
        .article-content strong, .article-content b { color: #0f172a; font-weight: 800; }
        .article-content a { color: #4f46e5; font-weight: 700; text-decoration: underline; }
        .article-content blockquote { border-left: 4px solid #10b981; color: #1e293b; margin: 1.5rem 0; background: #ecfdf5; padding: 1rem 1.25rem; border-radius: 0 0.85rem 0.85rem 0; }
        .article-content .table-wrap { width: 100%; overflow-x: auto; margin: 1.5rem 0; border-radius: 0.9rem; border: 1px solid #cbd5e1; }
        .article-content table { width: 100%; border-collapse: collapse; font-size: 0.92rem; text-align: left; }
        .article-content thead th, .article-content tr:first-child th { background: #1e1b4b; color: #fff; font-weight: 800; padding: 0.75rem 1rem; }
        .article-content td, .article-content tbody th { padding: 0.7rem 1rem; border-top: 1px solid #e2e8f0; }
        .dark .article-content p, .dark .article-content ul, .dark .article-content ol, .dark .article-content li { color: #cbd5e1; }
        .dark .article-content h2 { color: #f8fafc; border-bottom-color: #1e293b; }
        .dark .article-content h3 { color: #f1f5f9; }
        .dark .article-content strong, .dark .article-content b { color: #fff; }
        .dark .article-content a { color: #818cf8; }
        .dark .article-content blockquote { background: rgba(6, 78, 59, 0.35); color: #d1fae5; }
        .dark .article-content .table-wrap { border-color: #334155; }
        .dark .article-content td { border-top-color: #1e293b; color: #cbd5e1; }
    </style>
</head>
<body class="bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 font-sans min-h-screen flex flex-col pt-16 lg:pt-20 transition-colors duration-300">
    <nav class="fixed top-0 left-0 right-0 z-50 bg-indigo-950 dark:bg-slate-950 border-b border-white/10 h-16 lg:h-20">
        <div class="max-w-7xl mx-auto px-4 md:px-6 h-full flex justify-between items-center text-white">
            <a href="/index.html" class="flex items-center gap-2 font-black tracking-wider text-lg md:text-2xl uppercase"><span class="text-yellow-400">✏️</span> STENOGYM</a>
            <div class="flex items-center gap-4 md:gap-6 font-bold text-xs md:text-sm">
                <button id="themeToggleBtn" aria-label="Toggle Dark Mode" class="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white"><span id="themeIcon">🌙</span></button>
                <a href="/current-affairs-archive" class="text-slate-300 hover:text-white hidden sm:inline">2026 Archive</a>
                <a href="/current-affairs.html" class="text-slate-300 hover:text-white hidden md:inline">Current Affairs</a>
                <a href="/gk.html" class="text-slate-300 hover:text-white hidden md:inline">Static GK</a>
                <a href="/blog.html" class="text-cyan-300">Blog</a>
                <a href="/gear.html" class="text-amber-300 hover:text-white">🛒 Books &amp; Gear</a>
            </div>
        </div>
    </nav>

    <main class="flex-grow max-w-7xl mx-auto px-4 md:px-6 py-6 md:py-9 w-full flex flex-col lg:flex-row gap-8">
        <div class="w-full lg:w-2/3 flex flex-col">
            <nav aria-label="Breadcrumb" class="flex items-center justify-between gap-2 mb-5 text-xs font-bold text-slate-500">
                <div class="flex items-center gap-1.5 flex-wrap">
                    <a href="/index.html" class="hover:text-indigo-600">Home</a> <span>›</span>
                    <a href="/blog.html" class="hover:text-indigo-600">Blog</a> <span>›</span>
                    <span class="text-indigo-600 dark:text-indigo-400 font-black">${escapeHtml(category)}</span>
                </div>
                <a href="/article.html?id=${encodeURIComponent(rawId)}&amp;lang=hi" class="text-indigo-600 dark:text-indigo-400 hover:underline font-black">हिन्दी में पढ़ें &rarr;</a>
            </nav>

            <article class="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
                ${imgUrl
                    ? `<div class="w-full h-56 md:h-80 relative overflow-hidden bg-slate-900"><img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(title)}" class="w-full h-full object-cover"></div>`
                    : `<div class="w-full bg-gradient-to-r from-indigo-700 via-blue-700 to-cyan-600 p-6 md:p-8 text-white">
                        <span class="inline-block bg-white/20 text-[11px] font-black uppercase px-3 py-1 rounded-full mb-2">${escapeHtml(category)}</span>
                        <div class="text-xs font-bold text-indigo-100">STENOGYM EDITORIAL GUIDE &bull; ⏱️ ${readMins} Min Read</div>
                       </div>`}

                <div class="p-5 sm:p-8 md:p-10">
                    <div class="mb-6 border-b border-slate-100 dark:border-slate-800 pb-5">
                        <div class="flex flex-wrap items-center gap-2.5 mb-3">
                            <span class="bg-indigo-50 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 font-black text-[11px] px-3 py-1 rounded-full uppercase">${escapeHtml(category)}</span>
                            <span class="text-xs font-bold text-slate-400">⏱️ ${readMins} Min Read &bull; ${escapeHtml(dispDate)}</span>
                        </div>
                        <h1 class="text-2xl sm:text-3xl md:text-4xl font-black text-slate-900 dark:text-white leading-tight">${escapeHtml(title)}</h1>
                    </div>

                    <div class="article-content">${bodyWithIds}</div>

                    <div class="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl">
                        <div>
                            <div class="text-xs font-black uppercase text-indigo-600 dark:text-indigo-400">✍️ Stenogym Editorial Desk</div>
                            <p class="text-xs text-slate-600 dark:text-slate-400 mt-1">Exam-verified guides for SSC Stenographer, SSC CGL, IBPS &amp; RRB aspirants.</p>
                        </div>
                        <a href="https://t.me/stenogym" target="_blank" rel="noopener noreferrer" class="bg-[#0088cc] hover:bg-[#0077b5] text-white text-xs font-black px-4 py-2.5 rounded-xl whitespace-nowrap">✈ Join Free Telegram</a>
                    </div>
                </div>
            </article>

            ${relatedPosts.length > 0 ? `<section class="mt-8">
                <h2 class="text-lg font-black text-slate-900 dark:text-white mb-4">Keep Reading</h2>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    ${relatedPosts.map((rp) => `<a href="/blog/${encodeURIComponent(rp.id)}" class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 rounded-2xl p-5 shadow-2xs transition block">
                        <span class="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-400">${escapeHtml(rp.category || "Guide")}</span>
                        <h3 class="text-sm md:text-base font-black text-slate-900 dark:text-white mt-1 mb-2 line-clamp-2">${escapeHtml(rp.title)}</h3>
                        <span class="text-xs font-black text-indigo-600 dark:text-indigo-400">Read Guide &rarr;</span>
                    </a>`).join("")}
                </div>
            </section>` : ""}
        </div>

        <aside class="w-full lg:w-1/3">
            <div class="lg:sticky lg:top-24 space-y-5">
                ${tocHtml}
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
        </div>
        <p>&copy; 2026 Stenogym. All rights reserved.</p>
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
    </script>
</body>
</html>`;

        return new Response(html, { status: 200, headers: CACHE_OK_HEADERS });
    } catch (err) {
        return new Response(`Temporary error loading article: ${escapeHtml(err.message)}`, { status: 500 });
    }
};
