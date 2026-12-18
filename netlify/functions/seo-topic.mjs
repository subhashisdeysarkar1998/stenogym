// netlify/functions/seo-topic.mjs (v3)
// Interactive, Bilingual & Colorful SEO Study Pages for /topics/:slug and /daily/:date
// Upgrades: Clean bracket-free Topic hero heading + folder badge, compact Jump Date picker on /daily/*,
// clickable A/B/C/D MCQs + live score + audio/haptics, EN/HI switcher, and 3-col sibling categories.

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
        .replace(/\*\*(.+?)\*\*/g, '<strong class="bg-amber-100/90 dark:bg-amber-900/40 text-slate-900 dark:text-amber-200 px-1 rounded font-extrabold">$1</strong>');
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

function formatFullDisplayDate(dateStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
    const [y, m, d] = dateStr.split("-").map(Number);
    const monthsFull = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    return `${String(d).padStart(2, "0")} ${monthsFull[(m - 1) % 12]} ${y}`;
}

function isDirectCheckoutUrl(url) {
    return /razorpay\.|rzp\.io|cosmofeed\.com|topmate\.io/i.test(String(url || ""));
}

function getCatTheme(cat) {
    const lc = String(cat || "").toLowerCase();
    if (lc.includes("bank") || lc.includes("econ") || lc.includes("rbi")) return { icon: "🏦", border: "border-t-emerald-500", banner: "from-emerald-700 to-teal-700", badge: "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300" };
    if (lc.includes("sport") || lc.includes("chess") || lc.includes("olymp")) return { icon: "🏆", border: "border-t-amber-500", banner: "from-amber-600 to-orange-600", badge: "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300" };
    if (lc.includes("award") || lc.includes("honour") || lc.includes("prize")) return { icon: "🏅", border: "border-t-violet-500", banner: "from-violet-700 to-fuchsia-700", badge: "bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300" };
    if (lc.includes("science") || lc.includes("defenc") || lc.includes("isro") || lc.includes("space")) return { icon: "🚀", border: "border-t-cyan-500", banner: "from-cyan-700 to-blue-700", badge: "bg-cyan-50 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-300" };
    if (lc.includes("person") || lc.includes("appoint")) return { icon: "👤", border: "border-t-fuchsia-500", banner: "from-fuchsia-700 to-purple-700", badge: "bg-fuchsia-50 dark:bg-fuchsia-950/60 text-fuchsia-700 dark:text-fuchsia-300" };
    return { icon: "🌍", border: "border-t-indigo-600", banner: "from-indigo-700 to-blue-700", badge: "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300" };
}

function renderNotFoundPage(label) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Study Deck Not Found | Stenogym</title>
    <meta name="robots" content="noindex, follow">
    <link rel="icon" href="/favicon.ico" sizes="any">
    <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png">
    <link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png">
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
    <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-slate-50 text-slate-800 min-h-screen flex items-center justify-center p-6 font-sans">
    <div class="bg-white border border-slate-200 rounded-3xl p-8 max-w-md w-full text-center shadow-sm space-y-4">
        <div class="text-5xl">🗞️</div>
        <h1 class="text-xl font-black text-slate-900">Deck Not Found</h1>
        <p class="text-sm text-slate-500">We couldn't find published notes for <strong>${escapeHtml(label)}</strong> yet. Browse all available sets in our Master Archive.</p>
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
    folderBadge = "",
    subtitle,
    canonicalUrl,
    publishedDate,
    cards,
    practiceUrl,
    youtubeUrl = "",
    pdfUrl = "https://t.me/stenogym",
    isPaid = false,
    bundlePrice = 21,
    relatedBlockHtml = "",
    dailyJumpDate = "",
    maxDateIst = "",
    isThinNotice = false
}) {
    const cleanTitle = stripEmojiAndMd(title) || "Current Affairs Revision Digest";
    const topHeadlines = cards
        .map((c) => stripEmojiAndMd(c.oneLiner || ""))
        .filter(Boolean)
        .slice(0, 2)
        .join(" | ");
    const metaDesc = topHeadlines
        ? `${cleanTitle}: ${topHeadlines}`.slice(0, 158)
        : `${cleanTitle} — ${cards.length} verified Current Affairs notes, Static GK facts, and interactive exam MCQs for SSC CGL, CHSL, Stenographer, IBPS PO/Clerk & RRB NTPC on Stenogym.`;
    const robotsDirective = isThinNotice ? "noindex, follow" : "index, follow, max-image-preview:large";

    const grouped = {};
    for (const c of cards) {
        const cat = stripEmojiAndMd(c.category || "Current Affairs") || "Current Affairs";
        if (!grouped[cat]) grouped[cat] = [];
        grouped[cat].push(c);
    }

    const totalMcqs = cards.filter((c) => c.mcq && c.mcq.question).length;
    const catKeys = Object.keys(grouped);

    const catJumpBarHtml = catKeys.length > 1
        ? `<div class="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            ${catKeys.map((cat, idx) => {
                const th = getCatTheme(cat);
                return `<a href="#cat-sec-${idx}" class="shrink-0 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-xs font-black text-slate-700 dark:text-slate-200 transition shadow-2xs">${th.icon} ${escapeHtml(cat)} (${grouped[cat].length})</a>`;
            }).join("")}
           </div>`
        : "";

    const dateJumpPickerHtml = dailyJumpDate
        ? `<div class="flex items-center gap-1.5 shrink-0">
            <label for="jumpDateInput" class="sr-only">Jump to Daily Date</label>
            <input id="jumpDateInput" type="date" value="${escapeHtml(dailyJumpDate)}" max="${escapeHtml(maxDateIst)}" onchange="if(this.value) window.location.href='/daily/'+this.value;" title="Jump to another date" class="px-2 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-black text-slate-700 dark:text-slate-200 outline-none focus:border-indigo-500 cursor-pointer [color-scheme:light] dark:[color-scheme:dark]" />
           </div>`
        : "";

    let bodySections = "";
    let qCounter = 0;

    catKeys.forEach((cat, sIdx) => {
        const list = grouped[cat];
        const th = getCatTheme(cat);
        bodySections += `
        <section id="cat-sec-${sIdx}" class="scroll-mt-28 space-y-5">
            <div class="bg-gradient-to-r ${th.banner} text-white rounded-2xl px-5 py-3.5 shadow-sm flex items-center justify-between gap-2 relative overflow-hidden">
                <div class="absolute inset-0 dot-grid opacity-40 pointer-events-none"></div>
                <h2 class="relative z-10 text-base sm:text-lg font-black tracking-tight flex items-center gap-2">
                    <span>${th.icon}</span>
                    <span>${escapeHtml(cat)}</span>
                </h2>
                <span class="relative z-10 px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur text-[11px] font-black">${list.length} ${list.length === 1 ? "Card" : "Cards"}</span>
            </div>`;

        for (const c of list) {
            qCounter++;
            const mcqEn = c.mcq || {};
            const mcqHi = c.mcq_hi || {};
            const optsEn = Array.isArray(mcqEn.options) ? mcqEn.options : [];
            const optsHi = Array.isArray(mcqHi.options) ? mcqHi.options : [];
            const ansIdx = Number(mcqEn.correctIndex) || 0;
            const ansChar = String.fromCharCode(65 + ansIdx);
            const ansTxtEn = optsEn[ansIdx] || "";
            const ansTxtHi = optsHi[ansIdx] || ansTxtEn;

            const bulletsEn = (Array.isArray(c.contextBullets) ? c.contextBullets : []).filter((b) => String(b || "").trim());
            const bulletsHi = (Array.isArray(c.contextBullets_hi) ? c.contextBullets_hi : []).filter((b) => String(b || "").trim());
            const staticEn = c.staticBox?.facts || "";
            const staticHi = c.staticBox_hi?.facts || staticEn;
            const impactEn = c.impact || "";
            const impactHi = c.impact_hi || impactEn;
            const subCat = stripEmojiAndMd(c.subCategory || cat);
            const exams = Array.isArray(c.targetExams) && c.targetExams.length ? c.targetExams.slice(0, 3).join(" • ") : "SSC • IBPS • RRB";

            const enOneLiner = c.oneLiner || "";
            const hiOneLiner = c.oneLiner_hi || enOneLiner;

            bodySections += `
            <article class="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 border-t-4 ${th.border} p-5 sm:p-6 shadow-xs space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                    <div class="flex flex-wrap items-center gap-2">
                        <span class="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-black tracking-wider">CARD #${qCounter}</span>
                        <span class="px-2.5 py-1 rounded-lg ${th.badge} text-[10px] font-black uppercase tracking-wider">${escapeHtml(subCat)}</span>
                    </div>
                    <span class="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-full">🎯 ${escapeHtml(exams)}</span>
                </div>

                ${impactEn ? `<div class="bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 text-xs font-bold px-3 py-1.5 rounded-xl inline-block">
                    <span class="lang-en">💡 <strong>Exam Impact:</strong> ${escapeHtml(impactEn)}</span>
                    <span class="lang-hi hidden">💡 <strong>परीक्षा महत्व:</strong> ${escapeHtml(impactHi)}</span>
                </div>` : ""}

                ${enOneLiner ? `<h3 class="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-snug">
                    <span class="lang-en">${formatHighlight(enOneLiner)}</span>
                    <span class="lang-hi hidden">${formatHighlight(hiOneLiner)}</span>
                </h3>` : ""}

                ${bulletsEn.length ? `
                <ul class="lang-en space-y-2 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    ${bulletsEn.map((b) => `<li class="flex items-start gap-2.5"><span class="text-indigo-500 font-black mt-0.5 shrink-0">📌</span><span>${formatHighlight(b)}</span></li>`).join("")}
                </ul>
                <ul class="lang-hi hidden space-y-2 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    ${(bulletsHi.length ? bulletsHi : bulletsEn).map((b) => `<li class="flex items-start gap-2.5"><span class="text-indigo-500 font-black mt-0.5 shrink-0">📌</span><span>${formatHighlight(b)}</span></li>`).join("")}
                </ul>` : ""}

                ${staticEn ? `<div class="bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800/60 border-l-4 border-l-indigo-600 p-3.5 rounded-2xl flex items-start gap-2.5">
                    <span class="text-lg shrink-0">🧠</span>
                    <div class="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                        <span class="text-[10px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300 block mb-0.5">Static GK Context</span>
                        <span class="lang-en">${formatHighlight(staticEn)}</span>
                        <span class="lang-hi hidden">${formatHighlight(staticHi)}</span>
                    </div>
                </div>` : ""}

                ${mcqEn.question ? `
                <div class="bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3" data-quiz-card="${qCounter}" data-correct="${ansIdx}">
                    <div class="flex items-center justify-between gap-2">
                        <span class="text-[10px] font-black uppercase tracking-widest text-emerald-700 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-950/70 px-2.5 py-0.5 rounded-md">⚡ Interactive Verification MCQ #${qCounter}</span>
                        <span class="quiz-status text-[11px] font-black text-slate-400">Tap an option to check</span>
                    </div>
                    <p class="font-black text-sm sm:text-base text-slate-900 dark:text-white leading-snug">
                        <span class="lang-en">Q${qCounter}. ${formatHighlight(mcqEn.question)}</span>
                        <span class="lang-hi hidden">प्र.${qCounter}. ${formatHighlight(mcqHi.question || mcqEn.question)}</span>
                    </p>
                    ${optsEn.length ? `
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        ${optsEn.map((opt, oi) => {
                            const letter = String.fromCharCode(65 + oi);
                            const optHi = optsHi[oi] || opt;
                            return `
                            <button type="button" onclick="checkMcqOption(this, ${qCounter}, ${oi}, ${ansIdx})" class="mcq-opt-btn text-left w-full p-3 rounded-xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 hover:border-indigo-500 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/40 text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 transition flex items-center justify-between gap-2 shadow-2xs disabled:cursor-not-allowed">
                                <span class="flex items-start gap-2">
                                    <span class="opt-letter w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-black text-xs flex items-center justify-center shrink-0">${letter}</span>
                                    <span class="lang-en pt-0.5">${escapeHtml(stripEmojiAndMd(opt))}</span>
                                    <span class="lang-hi hidden pt-0.5">${escapeHtml(stripEmojiAndMd(optHi))}</span>
                                </span>
                                <span class="opt-badge text-xs font-black shrink-0"></span>
                            </button>`;
                        }).join("")}
                    </div>` : ""}

                    <details class="mcq-exp-details bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 rounded-xl px-4 py-2.5 text-xs">
                        <summary class="cursor-pointer font-black text-emerald-800 dark:text-emerald-300 flex items-center justify-between list-none">
                            <span>✅ Show Verified Answer &amp; Explanation</span>
                            <span class="text-[10px] opacity-75">▼</span>
                        </summary>
                        <div class="mt-2.5 pt-2.5 border-t border-emerald-200/70 dark:border-emerald-800/60 space-y-1.5">
                            <p class="font-black text-emerald-800 dark:text-emerald-300">
                                <span class="lang-en">Correct Answer: Option ${ansChar}${ansTxtEn ? ` — ${escapeHtml(stripEmojiAndMd(ansTxtEn))}` : ""}</span>
                                <span class="lang-hi hidden">सही उत्तर: विकल्प ${ansChar}${ansTxtHi ? ` — ${escapeHtml(stripEmojiAndMd(ansTxtHi))}` : ""}</span>
                            </p>
                            ${mcqEn.explanation ? `
                            <p class="lang-en text-slate-700 dark:text-slate-300 leading-relaxed">${formatHighlight(mcqEn.explanation)}</p>
                            <p class="lang-hi hidden text-slate-700 dark:text-slate-300 leading-relaxed">${formatHighlight(mcqHi.explanation || mcqEn.explanation)}</p>` : ""}
                        </div>
                    </details>
                </div>` : ""}
            </article>`;
        }
        bodySections += `</section>`;
    });

    const paidActive = Boolean(isPaid || isDirectCheckoutUrl(pdfUrl));
    const safePdfUrl = /^https?:\/\//i.test(pdfUrl || "") ? pdfUrl : "https://t.me/stenogym";
    const pdfBtnHtml = paidActive
        ? `<a href="${escapeHtml(safePdfUrl)}" target="_blank" rel="noopener noreferrer" class="bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-black text-xs px-4 py-2.5 rounded-xl shadow-md transition">🔥 Print-Ready Mega PDF — ₹${bundlePrice}</a>`
        : `<a href="${escapeHtml(safePdfUrl)}" target="_blank" rel="noopener noreferrer" class="bg-[#0088cc] hover:bg-[#0077b5] text-white font-black text-xs px-4 py-2.5 rounded-xl shadow-md transition">✈ Free PDF on Telegram</a>`;

    const ytBtnHtml = /^https?:\/\//i.test(youtubeUrl || "")
        ? `<a href="${escapeHtml(youtubeUrl)}" target="_blank" rel="noopener noreferrer" class="bg-rose-600 hover:bg-rose-700 text-white font-black text-xs px-4 py-2.5 rounded-xl shadow-md transition">▶ Watch YouTube Marathon</a>`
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
                provider: { "@type": "Organization", name: "Stenogym", url: `${SITE_URL}/`, logo: { "@type": "ImageObject", url: `${SITE_URL}/icon-512.png`, width: 512, height: 512 } },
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
<html lang="en" class="light scroll-smooth">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(cleanTitle)} — Verified Notes &amp; Interactive Quiz | Stenogym</title>
    <meta name="description" content="${escapeHtml(metaDesc)}">
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
    <meta name="robots" content="${robotsDirective}">
    <link rel="manifest" href="/manifest.json">
    <link rel="icon" href="/favicon.ico" sizes="any">
    <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png">
    <link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png">
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
    <meta name="theme-color" content="#1e1b4b">

    <meta property="og:site_name" content="Stenogym">
    <meta property="og:type" content="article">
    <meta property="og:title" content="${escapeHtml(cleanTitle)} | Stenogym">
    <meta property="og:description" content="${escapeHtml(metaDesc)}">
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
    <meta property="og:image" content="${SITE_URL}/og-banner.png">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta name="twitter:image" content="${SITE_URL}/og-banner.png">
    <meta name="twitter:card" content="summary_large_image">

    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet" />

    <script>
        if (localStorage.getItem('theme') === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
            document.documentElement.classList.add('dark');
        } else {
            document.documentElement.classList.remove('dark');
        }
    </script>
    <script src="https://cdn.tailwindcss.com"></script>
    <script>tailwind.config = { darkMode: 'class', theme: { extend: { fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] } } } };</script>
    <script defer src="/site-config.js?v=1.1"></script>
    <script async src="https://www.googletagmanager.com/gtag/js?id=G-HH10S2KS46"></script>
    <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-HH10S2KS46');</script>
    <script type="application/ld+json">${schemaJson}</script>

    <style>
        body { font-family: 'Inter', system-ui, -apple-system, sans-serif; }
        .dot-grid { background-image: radial-gradient(rgba(255, 255, 255, 0.14) 1px, transparent 1px); background-size: 16px 16px; }
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        details summary::-webkit-details-marker { display: none; }
        .ad-slot-wrapper { width: 100%; overflow: hidden; text-align: center; }
        .ad-slot-wrapper[data-ad-active="true"] { min-height: 100px; margin: 16px 0; padding: 8px 0; border-radius: 1rem; background: rgba(148,163,184,0.06); }
    </style>
</head>
<body class="bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 font-sans min-h-screen flex flex-col transition-colors duration-200">

    <!-- STICKY NAVBAR -->
    <nav class="sticky top-0 z-50 bg-indigo-950 dark:bg-slate-950 text-white shadow-md border-b border-white/10 h-16">
        <div class="max-w-6xl mx-auto px-4 md:px-6 h-full flex justify-between items-center">
            <a href="/index.html" class="font-black tracking-wider text-lg md:text-xl uppercase flex items-center gap-2"><span class="text-yellow-400">✏️</span> STENOGYM</a>
            <div class="flex items-center gap-2.5 md:gap-5 text-xs md:text-sm font-bold">
                <div class="flex items-center bg-slate-900 border border-slate-700 rounded-xl p-0.5 text-[11px] font-bold">
                    <button id="btnLangEn" type="button" onclick="setPageLang('en')" class="px-2 py-1 rounded-lg bg-indigo-600 text-white transition">EN</button>
                    <button id="btnLangHi" type="button" onclick="setPageLang('hi')" class="px-2 py-1 rounded-lg text-slate-400 hover:text-white transition">हिन्दी</button>
                </div>
                <button id="themeToggleBtn" type="button" aria-label="Toggle Dark Mode" class="p-1.5 rounded-xl bg-slate-900 border border-slate-700 text-amber-300 hover:text-white"><span id="themeIcon">🌙</span></button>
                <a href="/current-affairs-archive" class="text-cyan-300 hover:text-white font-black">📚 Archive</a>
                <a href="/current-affairs.html" class="text-slate-300 hover:text-white hidden sm:inline">3D Quiz Desk</a>
                <a href="/gk.html" class="text-slate-300 hover:text-white hidden md:inline">Static GK</a>
                <a href="/blog.html" class="text-slate-300 hover:text-white hidden md:inline">Blog</a>
                <a href="/gear.html" class="text-amber-300 hover:text-white hidden sm:inline">🛒 Books &amp; Gear</a>
            </div>
        </div>
    </nav>

    <!-- VIBRANT COMPACT HERO HEADER (BRACKET-FREE HEADING) -->
    <header class="relative bg-gradient-to-br from-indigo-950 via-indigo-900 to-slate-900 text-white py-6 sm:py-8 px-4 border-b-2 border-indigo-500/70 overflow-hidden">
        <div class="absolute inset-0 dot-grid opacity-50 pointer-events-none"></div>
        <div class="max-w-4xl mx-auto relative z-10 space-y-3.5">
            <nav aria-label="Breadcrumb" class="text-[11px] font-bold text-indigo-300 flex flex-wrap items-center gap-1.5">
                <a href="/index.html" class="hover:text-white">Home</a> <span>›</span>
                <a href="/current-affairs-archive" class="hover:text-white">Master Archive</a> <span>›</span>
                <span class="text-cyan-300">${escapeHtml(cleanTitle)}</span>
            </nav>
            <div class="flex flex-wrap items-center gap-2 text-[11px] font-black">
                ${folderBadge ? `<span class="px-2.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-emerald-200">📁 ${escapeHtml(folderBadge)}</span>` : ""}
                <span class="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300">✅ PIB &amp; RBI Verified</span>
                <span class="px-2.5 py-0.5 rounded-full bg-white/10 text-indigo-100">📅 ${escapeHtml(publishedDate)}</span>
                <span class="px-2.5 py-0.5 rounded-full bg-white/10 text-cyan-200">⚡ ${cards.length} Cards · ${totalMcqs} Interactive MCQs</span>
            </div>
            <h1 class="text-2xl sm:text-3xl md:text-4xl font-black leading-tight tracking-tight">${escapeHtml(cleanTitle)}</h1>
            <p class="text-xs sm:text-sm text-indigo-200/90 max-w-2xl">${escapeHtml(subtitle || `${cards.length} verified Current Affairs notes, Static GK facts, and interactive MCQs for SSC, IBPS & RRB.`)}</p>
            <div class="flex flex-wrap items-center gap-2.5 pt-1">
                <a href="${escapeHtml(practiceUrl)}" class="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs px-4 py-2.5 rounded-xl shadow-md transition">⚡ Open 3D Flip &amp; Audio Desk &rarr;</a>
                ${pdfBtnHtml}
                ${ytBtnHtml}
                <button type="button" onclick="toggleAllAnswers(this)" class="bg-white/10 hover:bg-white/20 border border-white/20 text-white font-black text-xs px-4 py-2.5 rounded-xl transition">📖 Reveal All Answers</button>
            </div>
        </div>
    </header>

    <!-- LIVE SCORE, CATEGORY JUMP & DAILY DATE PICKER BAR -->
    <div class="sticky top-16 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 shadow-2xs">
        <div class="max-w-4xl mx-auto px-4 py-2.5 flex items-center justify-between gap-2.5">
            <div class="flex items-center gap-2 min-w-0 overflow-x-auto no-scrollbar">
                ${catJumpBarHtml || `<span class="text-xs font-black text-indigo-600 dark:text-indigo-400 truncate">Tap any MCQ option below to test your recall</span>`}
            </div>
            <div class="flex items-center gap-2 shrink-0">
                ${dateJumpPickerHtml}
                <span id="liveScorePill" class="px-3 py-1 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-black whitespace-nowrap">🏆 0/${totalMcqs}</span>
                <button type="button" onclick="resetPageQuiz()" title="Retake Quiz" class="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-xs font-black transition">🔄</button>
            </div>
        </div>
    </div>

    <main class="flex-grow max-w-4xl mx-auto w-full px-4 md:px-6 py-7 space-y-8">
        <div class="ad-slot-wrapper" data-ad-slot="seo-top" data-ad-active="false"></div>
        ${bodySections}
        <div class="ad-slot-wrapper" data-ad-slot="seo-bottom" data-ad-active="false"></div>

        ${relatedBlockHtml}

        <section class="bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-950 text-white border border-indigo-500/30 rounded-3xl p-6 text-center space-y-3 shadow-md">
            <h2 class="text-lg font-black">Want 3D Flashcards, 2-Min Audio Brief &amp; Vector PDF?</h2>
            <p class="text-xs sm:text-sm text-indigo-200">Open this exact deck inside Stenogym's full interactive study workspace — 100% free.</p>
            <div class="flex flex-wrap justify-center gap-2.5 pt-1">
                <a href="${escapeHtml(practiceUrl)}" class="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs px-5 py-2.5 rounded-xl shadow-xs transition">⚡ Open 3D Flip &amp; Audio Desk</a>
                <a href="/current-affairs-archive" class="bg-white/10 hover:bg-white/20 border border-white/20 text-white font-black text-xs px-5 py-2.5 rounded-xl transition">📚 2026 Master Archive</a>
                <a href="https://t.me/stenogym" target="_blank" rel="noopener noreferrer" class="bg-[#0088cc] hover:bg-[#0077b5] text-white font-black text-xs px-5 py-2.5 rounded-xl transition">✈ Free Daily PDFs</a>
                <a href="/gear.html#mocks" class="bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/30 text-emerald-200 font-black text-xs px-5 py-2.5 rounded-xl transition">🎯 Mock Passes &amp; Books</a>
            </div>
        </section>
    </main>

    <footer class="bg-slate-900 text-slate-400 py-8 px-6 text-center text-xs space-y-3 border-t-4 border-indigo-600 mt-auto">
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

        window.setPageLang = function(lang) {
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
        if (localStorage.getItem('preferredLang') === 'hi') setPageLang('hi');

        let scoreCorrect = 0;
        let scoreTotal = ${totalMcqs};
        let audioCtx = null;

        function playTone(ok) {
            try { if (navigator.vibrate) navigator.vibrate(ok ? [15, 25, 15] : [35]); } catch (e) {}
            try {
                const Ctx = window.AudioContext || window.webkitAudioContext;
                if (!Ctx) return;
                if (!audioCtx) audioCtx = new Ctx();
                if (audioCtx.state === 'suspended') audioCtx.resume();
                const now = audioCtx.currentTime;
                const osc = audioCtx.createOscillator();
                const g = audioCtx.createGain();
                osc.connect(g); g.connect(audioCtx.destination);
                osc.type = ok ? 'sine' : 'triangle';
                osc.frequency.setValueAtTime(ok ? 523.25 : 190, now);
                if (ok) osc.frequency.setValueAtTime(659.25, now + 0.08);
                g.gain.setValueAtTime(0.07, now);
                g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
                osc.start(now); osc.stop(now + 0.25);
            } catch (e) {}
        }

        window.checkMcqOption = function(btn, cardNum, selIdx, corIdx) {
            const box = btn.closest('[data-quiz-card]');
            if (!box || box.getAttribute('data-answered') === '1') return;
            box.setAttribute('data-answered', '1');

            const btns = box.querySelectorAll('.mcq-opt-btn');
            const statusEl = box.querySelector('.quiz-status');
            const expDetails = box.querySelector('.mcq-exp-details');

            btns.forEach(b => { b.disabled = true; b.classList.add('opacity-55'); });

            const isRight = selIdx === corIdx;
            if (isRight) {
                scoreCorrect++;
                btn.classList.remove('opacity-55', 'border-slate-200', 'dark:border-slate-700');
                btn.classList.add('border-emerald-500', 'bg-emerald-50', 'dark:bg-emerald-950/50', 'text-emerald-900', 'dark:text-emerald-200');
                btn.querySelector('.opt-badge').textContent = '✅';
                if (statusEl) { statusEl.textContent = '✅ Correct!'; statusEl.className = 'quiz-status text-[11px] font-black text-emerald-600 dark:text-emerald-400'; }
            } else {
                btn.classList.remove('opacity-55', 'border-slate-200', 'dark:border-slate-700');
                btn.classList.add('border-rose-500', 'bg-rose-50', 'dark:bg-rose-950/50', 'text-rose-900', 'dark:text-rose-200');
                btn.querySelector('.opt-badge').textContent = '❌';
                const rightBtn = btns[corIdx];
                if (rightBtn) {
                    rightBtn.classList.remove('opacity-55', 'border-slate-200', 'dark:border-slate-700');
                    rightBtn.classList.add('border-emerald-500', 'bg-emerald-50', 'dark:bg-emerald-950/50', 'text-emerald-900', 'dark:text-emerald-200');
                    rightBtn.querySelector('.opt-badge').textContent = '✅';
                }
                if (statusEl) { statusEl.textContent = '❌ Check Answer'; statusEl.className = 'quiz-status text-[11px] font-black text-rose-600 dark:text-rose-400'; }
            }

            playTone(isRight);
            if (expDetails) expDetails.open = true;
            const pill = document.getElementById('liveScorePill');
            if (pill) pill.textContent = '🏆 ' + scoreCorrect + '/' + scoreTotal;
        };

        window.resetPageQuiz = function() {
            scoreCorrect = 0;
            const pill = document.getElementById('liveScorePill');
            if (pill) pill.textContent = '🏆 0/' + scoreTotal;
            document.querySelectorAll('[data-quiz-card]').forEach(box => {
                box.removeAttribute('data-answered');
                const statusEl = box.querySelector('.quiz-status');
                if (statusEl) { statusEl.textContent = 'Tap an option to check'; statusEl.className = 'quiz-status text-[11px] font-black text-slate-400'; }
                const exp = box.querySelector('.mcq-exp-details');
                if (exp) exp.open = false;
                box.querySelectorAll('.mcq-opt-btn').forEach(b => {
                    b.disabled = false;
                    b.className = 'mcq-opt-btn text-left w-full p-3 rounded-xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 hover:border-indigo-500 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/40 text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 transition flex items-center justify-between gap-2 shadow-2xs disabled:cursor-not-allowed';
                    b.querySelector('.opt-badge').textContent = '';
                });
            });
            window.scrollTo({ top: 0, behavior: 'smooth' });
        };

        let allRevealed = false;
        window.toggleAllAnswers = function(btn) {
            allRevealed = !allRevealed;
            document.querySelectorAll('.mcq-exp-details').forEach(d => { d.open = allRevealed; });
            btn.textContent = allRevealed ? '🙈 Hide All Answers' : '📖 Reveal All Answers';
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
        // Branch 1: /topics/:slug -> Bracket-free heading + folder badge + 3-col siblings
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
                            <section class="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
                                <div class="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                                    <h2 class="text-base sm:text-lg font-black text-slate-900 dark:text-white">📁 More Categories in ${escapeHtml(deck.folderName)}</h2>
                                    <a href="/current-affairs-archive#sec-monthly" class="text-xs font-black text-emerald-700 dark:text-emerald-400 hover:underline">All Months &rarr;</a>
                                </div>
                                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                    ${siblings.map((s) => {
                                        const sTitle = stripEmojiAndMd(s.displayTitle) || s.id.replace(/[-_]+/g, " ");
                                        return `<a href="/topics/${encodeURIComponent(s.id)}" class="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 transition text-xs font-bold text-slate-800 dark:text-slate-100">
                                            <span class="truncate">${escapeHtml(sTitle)}</span>
                                            <span class="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 text-[10px] font-black shrink-0">${Number(s.count) || ""} Qs</span>
                                        </a>`;
                                    }).join("")}
                                </div>
                            </section>`;
                        }
                    }
                } catch (e) {}
            }

            const baseTitle = deck.displayTitle || rawSlug.replace(/[-_]+/g, " ");
            const folderName = String(deck.folderName || "").trim();
            const headingTitle = folderName && !baseTitle.toLowerCase().includes(folderName.toLowerCase())
                ? `${baseTitle} — ${folderName}`
                : baseTitle;
            const publishedDate = deck.timestamp ? String(deck.timestamp).slice(0, 10) : getISTDateString();

            const html = renderSeoHtmlPage({
                title: headingTitle,
                folderBadge: folderName,
                subtitle: `${folderName ? `${folderName} • ` : ""}${cards.length} Verified Exam Notes, Static GK Facts & Interactive MCQs for SSC, IBPS & RRB`,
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

        // Branch 2: /daily/YYYY-MM-DD -> Jump Date Picker + Prev/Next Day Links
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
                    : `<a href="/current-affairs-archive#sec-monthly" class="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl p-4 text-right transition">
                        <div class="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400">Monthly Revision &rarr;</div>
                        <div class="text-sm font-black text-emerald-900 dark:text-white mt-0.5">📁 12-Category Matrix</div>
                       </a>`}
            </nav>`;

            const fullDispDate = formatFullDisplayDate(dateStr);
            const html = renderSeoHtmlPage({
                title: `Daily Current Affairs — ${fullDispDate}`,
                subtitle: `${cards.length} Exam-Verified News Cards, Static GK Facts & Interactive MCQs for SSC CGL, IBPS PO & RRB NTPC`,
                canonicalUrl: `${SITE_URL}/daily/${dateStr}`,
                publishedDate: dateStr,
                cards,
                practiceUrl: `/current-affairs.html?tab=daily&date=${encodeURIComponent(dateStr)}`,
                youtubeUrl: "",
                pdfUrl: "https://t.me/stenogym",
                isPaid: false,
                relatedBlockHtml,
                dailyJumpDate: dateStr,
                maxDateIst: todayIst,
                isThinNotice: cards.length < 3
            });
            return new Response(html, { status: 200, headers: CACHE_OK_HEADERS });
        }

        return new Response(renderNotFoundPage(pathname), { status: 404, headers: CACHE_404_HEADERS });
    } catch (err) {
        return new Response(`Temporary error loading study page: ${escapeHtml(err.message)}`, { status: 500 });
    }
};
