// netlify/functions/ca-hub.mjs
// Auto-Updating Master Current Affairs Hub (/current-affairs-archive)
// Queries Firestore via REST API, renders 100% crawlable SEO HTML + interactive UI,
// and caches at Netlify Durable CDN Edge (30m fresh + 24h SWR, Netlify-Vary: query=).

const PROJECT_ID = "stenogym";
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const SITE_URL = "https://stenogym.com";

const CACHE_HEADERS = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=0, must-revalidate",
    "Netlify-CDN-Cache-Control": "public, durable, s-maxage=1800, stale-while-revalidate=86400",
    "Netlify-Vary": "query=",
    "X-Content-Type-Options": "nosniff"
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

function sanitizeUrl(v) {
    const s = String(v || "").trim();
    return /^https?:\/\//i.test(s) ? s : "";
}

function getISTDateString(offsetDays = 0) {
    const now = new Date(Date.now() + offsetDays * 86400000);
    const ist = new Date(now.getTime() + 5.5 * 3600 * 1000);
    const yyyy = ist.getUTCFullYear();
    const mm = String(ist.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(ist.getUTCDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
}

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function parseDateParts(dateStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        return { day: "01", monthShort: "NEW", monthFull: "Recent", year: "2026", weekday: "", monthKey: "Recent", display: dateStr };
    }
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const monthShort = MONTHS_SHORT[(m - 1) % 12];
    const monthFull = MONTHS_FULL[(m - 1) % 12];
    const weekday = DAYS_SHORT[dt.getUTCDay()];
    return {
        day: String(d).padStart(2, "0"),
        monthShort,
        monthFull,
        year: String(y),
        weekday,
        monthKey: `${monthFull} ${y}`,
        display: `${String(d).padStart(2, "0")} ${monthShort} ${y}`
    };
}

const MONTH_NAME_MAP = {
    jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
    may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
    sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12
};

function parseCalendarSortScore(rawText) {
    const s = String(rawText || "").toLowerCase();
    const iso = s.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
    if (iso) return parseInt(iso[1], 10) * 10000 + parseInt(iso[2], 10) * 100 + parseInt(iso[3], 10);
    const yrs = s.match(/\b(20\d{2})\b/g);
    const year = yrs ? Math.max(...yrs.map((y) => parseInt(y, 10))) : 0;
    let maxMonth = 0;
    (s.match(/[a-z]+/g) || []).forEach((w) => {
        if (MONTH_NAME_MAP[w] && MONTH_NAME_MAP[w] > maxMonth) maxMonth = MONTH_NAME_MAP[w];
    });
    let subDay = 0;
    const wk = s.match(/week\s*[-#]?\s*([1-5])/i);
    if (wk) subDay = parseInt(wk[1], 10);
    else {
        const nums = s.match(/\b([0-2]?\d|3[01])\b/g);
        if (nums && maxMonth > 0) {
            const valid = nums.map((n) => parseInt(n, 10)).filter((n) => n >= 1 && n <= 31);
            if (valid.length) subDay = Math.max(...valid);
        }
    }
    if (year > 0 && maxMonth > 0) return year * 10000 + maxMonth * 100 + subDay;
    if (year > 0) return year * 10000;
    if (maxMonth > 0) return 2000 * 10000 + maxMonth * 100 + subDay;
    return 0;
}

// Smart Icon & Order Helper for All 12 Monthly Categories
function getMonthlyCategoryMeta(title) {
    const lc = String(title || "").toLowerCase();
    if (lc.includes("bank") || lc.includes("econ") || lc.includes("rbi") || lc.includes("financ")) return { icon: "🏦", order: 1 };
    if (lc.includes("national") || lc.includes("india") || lc.includes("polity")) return { icon: "🇮🇳", order: 2 };
    if (lc.includes("internat") || lc.includes("global") || lc.includes("world") || lc.includes("summit")) return { icon: "🌍", order: 3 };
    if (lc.includes("appoint") || lc.includes("person") || lc.includes("resign")) return { icon: "👤", order: 4 };
    if (lc.includes("award") || lc.includes("honour") || lc.includes("prize")) return { icon: "🏆", order: 5 };
    if (lc.includes("sport") || lc.includes("cricket") || lc.includes("olymp") || lc.includes("chess")) return { icon: "🏅", order: 6 };
    if (lc.includes("science") || lc.includes("tech") || lc.includes("isro") || lc.includes("space")) return { icon: "🚀", order: 7 };
    if (lc.includes("defenc") || lc.includes("militar") || lc.includes("exercis")) return { icon: "🛡️", order: 8 };
    if (lc.includes("scheme") || lc.includes("yojana") || lc.includes("committ") || lc.includes("app")) return { icon: "📋", order: 9 };
    if (lc.includes("report") || lc.includes("index") || lc.includes("indices") || lc.includes("rank")) return { icon: "📊", order: 10 };
    if (lc.includes("book") || lc.includes("day") || lc.includes("obituar") || lc.includes("theme")) return { icon: "📖", order: 11 };
    if (lc.includes("state") || lc.includes("envir") || lc.includes("gi tag") || lc.includes("park")) return { icon: "🌿", order: 12 };
    return { icon: "📌", order: 20 };
}

function getSpecialVisual(title, folder) {
    const lc = `${title} ${folder}`.toLowerCase();
    if (lc.includes("award") || lc.includes("honour") || lc.includes("padma")) return { icon: "🏆", grad: "from-amber-500 to-orange-600" };
    if (lc.includes("sport") || lc.includes("olymp") || lc.includes("cricket")) return { icon: "🏅", grad: "from-emerald-600 to-teal-700" };
    if (lc.includes("scheme") || lc.includes("yojana") || lc.includes("budget")) return { icon: "📋", grad: "from-indigo-600 to-blue-700" };
    if (lc.includes("defenc") || lc.includes("isro") || lc.includes("science") || lc.includes("exercis")) return { icon: "🚀", grad: "from-cyan-600 to-indigo-700" };
    if (lc.includes("bank") || lc.includes("rbi") || lc.includes("econ")) return { icon: "🏦", grad: "from-blue-600 to-indigo-800" };
    if (lc.includes("appoint") || lc.includes("person") || lc.includes("index") || lc.includes("summit")) return { icon: "🌍", grad: "from-violet-600 to-purple-800" };
    return { icon: "🎯", grad: "from-fuchsia-600 to-purple-700" };
}

function isDirectCheckoutUrl(url) {
    return /razorpay\.|rzp\.io|cosmofeed\.com|topmate\.io|instamojo\.com/i.test(String(url || ""));
}

function extractCouponCode(p) {
    const text = `${p.badge || ""} ${p.note || ""}`;
    const m = text.match(/(?:code|coupon)\s*[:\-]?\s*([A-Z0-9]{4,16})\b/i);
    return m ? m[1].toUpperCase() : "";
}

async function runFirestoreQuery(structuredQuery) {
    const res = await fetch(`${FIRESTORE_BASE}:runQuery`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ structuredQuery })
    });
    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    return rows.filter((r) => r.document).map((r) => formatFirestoreDoc(r.document));
}

export default async (req) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
        return new Response("Method Not Allowed", { status: 405 });
    }

    const todayIst = getISTDateString(0);
    const cutoff60 = getISTDateString(-60);
    const nowMs = Date.now();

    // Parallel REST Fetch: 1) ca_drills metadata, 2) last 60 days daily_news metadata, 3) latest blogs, 4) store picks
    const [drillsDocs, dailyDocs, blogDocs, gearDocs] = await Promise.all([
        runFirestoreQuery({
            select: {
                fields: [
                    { fieldPath: "date" },
                    { fieldPath: "cadence" },
                    { fieldPath: "count" },
                    { fieldPath: "folderName" },
                    { fieldPath: "displayTitle" },
                    { fieldPath: "deckMode" },
                    { fieldPath: "folderPdfUrl_en" },
                    { fieldPath: "folderPdfUrl_hi" },
                    { fieldPath: "folderPdfLabel" },
                    { fieldPath: "isPaidBundle" },
                    { fieldPath: "bundlePrice" },
                    { fieldPath: "timestamp" }
                ]
            },
            from: [{ collectionId: "ca_drills" }],
            where: { fieldFilter: { field: { fieldPath: "docType" }, op: "EQUAL", value: { stringValue: "summary" } } }
        }),
        runFirestoreQuery({
            select: {
                fields: [
                    { fieldPath: "date" },
                    { fieldPath: "category" },
                    { fieldPath: "oneLiner" },
                    { fieldPath: "priority" },
                    { fieldPath: "publishAt" }
                ]
            },
            from: [{ collectionId: "daily_news" }],
            where: {
                compositeFilter: {
                    op: "AND",
                    filters: [
                        { fieldFilter: { field: { fieldPath: "date" }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: cutoff60 } } },
                        { fieldFilter: { field: { fieldPath: "date" }, op: "LESS_THAN_OR_EQUAL", value: { stringValue: todayIst } } }
                    ]
                }
            }
        }),
        runFirestoreQuery({
            select: {
                fields: [
                    { fieldPath: "title" },
                    { fieldPath: "category" },
                    { fieldPath: "createdAt" }
                ]
            },
            from: [{ collectionId: "blogs" }],
            limit: 12
        }),
        runFirestoreQuery({
            select: {
                fields: [
                    { fieldPath: "name" },
                    { fieldPath: "category" },
                    { fieldPath: "badge" },
                    { fieldPath: "note" },
                    { fieldPath: "image" },
                    { fieldPath: "link" },
                    { fieldPath: "featured" }
                ]
            },
            from: [{ collectionId: "store_products" }],
            limit: 12
        })
    ]);

    // 1. Organize Daily Dates (Newest First)
    const dailyByDate = {};
    for (const item of dailyDocs) {
        const dt = String(item.date || "").trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dt)) continue;
        if (item.publishAt) {
            const pMs = Date.parse(item.publishAt);
            if (!isNaN(pMs) && pMs > nowMs) continue;
        }
        if (!dailyByDate[dt]) {
            dailyByDate[dt] = { date: dt, items: [] };
        }
        dailyByDate[dt].items.push(item);
    }

    const dailyList = Object.values(dailyByDate)
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((entry) => {
            const sortedItems = [...entry.items].sort((a, b) => (a.priority === "high" ? -1 : 1) - (b.priority === "high" ? -1 : 1));
            const headlines = sortedItems.map((x) => stripEmojiAndMd(x.oneLiner)).filter(Boolean);
            const cats = Array.from(new Set(sortedItems.map((x) => stripEmojiAndMd(x.category)).filter(Boolean)));
            const parts = parseDateParts(entry.date);
            return {
                date: entry.date,
                count: sortedItems.length,
                topHeadline: headlines[0] || `Exam-Verified Current Affairs & Quiz (${parts.display})`,
                top3Headlines: headlines.slice(0, 3),
                cats: cats.slice(0, 2),
                parts
            };
        });

    const latestDaily = dailyList[0] || null;
    const archiveDailyList = dailyList.slice(1);
    const dailyMonthKeys = Array.from(new Set(archiveDailyList.map((d) => d.parts.monthKey)));

    // 2. Organize Weekly, Monthly & Special Drills
    const weeklyDecks = [];
    const monthlyDecks = [];
    const specialDecks = [];

    for (const d of drillsDocs) {
        const docId = d.id;
        if (!docId) continue;
        const cleanTitle = stripEmojiAndMd(d.displayTitle) || docId.replace(/[-_]+/g, " ").trim();
        const folderName = String(d.folderName || "").trim();
        const cadence = String(d.cadence || "monthly").toLowerCase();
        const item = {
            docId,
            title: cleanTitle,
            folderName,
            cadence,
            count: Number(d.count) || 0,
            deckMode: d.deckMode || "study_quiz",
            folderPdfEn: d.folderPdfUrl_en || "",
            folderPdfHi: d.folderPdfUrl_hi || "",
            folderPdfLabel: (d.folderPdfLabel || "").trim(),
            isPaidBundle: Boolean(d.isPaidBundle),
            bundlePrice: Number(d.bundlePrice) || 21,
            tsMs: d.timestamp ? Date.parse(d.timestamp) || 0 : 0
        };
        if (cadence === "weekly") weeklyDecks.push(item);
        else if (cadence === "special") specialDecks.push(item);
        else monthlyDecks.push(item);
    }

    weeklyDecks.sort((a, b) => {
        const ca = parseCalendarSortScore(`${a.title} ${a.docId}`);
        const cb = parseCalendarSortScore(`${b.title} ${b.docId}`);
        return cb !== ca ? cb - ca : b.tsMs - a.tsMs;
    });

    // Group Monthly Decks into Folders (supporting all 12 categories cleanly!)
    const monthlyFoldersMap = {};
    const monthlyStandalone = [];
    for (const m of monthlyDecks) {
        if (m.folderName) {
            if (!monthlyFoldersMap[m.folderName]) {
                monthlyFoldersMap[m.folderName] = {
                    name: m.folderName,
                    decks: [],
                    totalMcqs: 0,
                    latestTs: 0,
                    folderPdfEn: "",
                    folderPdfHi: "",
                    folderPdfLabel: "",
                    hasPaid: false
                };
            }
            const f = monthlyFoldersMap[m.folderName];
            f.decks.push(m);
            f.totalMcqs += m.count;
            if (m.tsMs > f.latestTs) f.latestTs = m.tsMs;
            if (!f.folderPdfEn && m.folderPdfEn) f.folderPdfEn = m.folderPdfEn;
            if (!f.folderPdfHi && m.folderPdfHi) f.folderPdfHi = m.folderPdfHi;
            if (!f.folderPdfLabel && m.folderPdfLabel) f.folderPdfLabel = m.folderPdfLabel;
            if (m.isPaidBundle || isDirectCheckoutUrl(m.folderPdfEn)) f.hasPaid = true;
        } else {
            monthlyStandalone.push(m);
        }
    }

    const monthlyFolders = Object.values(monthlyFoldersMap).sort((a, b) => {
        const ca = parseCalendarSortScore(a.name);
        const cb = parseCalendarSortScore(b.name);
        return cb !== ca ? cb - ca : b.latestTs - a.latestTs;
    });

    for (const f of monthlyFolders) {
        f.decks.sort((a, b) => {
            const ma = getMonthlyCategoryMeta(a.title).order;
            const mb = getMonthlyCategoryMeta(b.title).order;
            return ma !== mb ? ma - mb : a.title.localeCompare(b.title);
        });
    }

    specialDecks.sort((a, b) => {
        const ca = parseCalendarSortScore(`${a.folderName} ${a.title} ${a.docId}`);
        const cb = parseCalendarSortScore(`${b.folderName} ${b.title} ${b.docId}`);
        return cb !== ca ? cb - ca : b.tsMs - a.tsMs;
    });

    const specialFolders = Array.from(new Set(specialDecks.map((s) => s.folderName).filter(Boolean)));

    // 3. Sort Latest Blogs & Featured Store Picks
    const latestBlogs = [...blogDocs]
        .filter((b) => b.id && b.title)
        .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0))
        .slice(0, 3);

    const featuredGear = [...gearDocs]
        .filter((g) => g.name)
        .sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0))
        .slice(0, 3);

    // 4. Build Multi-Entity JSON-LD Schema (CollectionPage + ItemList + BreadcrumbList + FAQPage)
    const itemListElements = [];
    let pos = 1;
    for (const d of dailyList.slice(0, 10)) {
        itemListElements.push({ "@type": "ListItem", position: pos++, name: `Daily Current Affairs — ${d.parts.display}`, url: `${SITE_URL}/daily/${d.date}` });
    }
    for (const w of weeklyDecks.slice(0, 6)) {
        itemListElements.push({ "@type": "ListItem", position: pos++, name: w.title, url: `${SITE_URL}/topics/${encodeURIComponent(w.docId)}` });
    }
    for (const f of monthlyFolders.slice(0, 4)) {
        for (const dk of f.decks.slice(0, 6)) {
            itemListElements.push({ "@type": "ListItem", position: pos++, name: `${f.name} ${dk.title} Current Affairs`, url: `${SITE_URL}/topics/${encodeURIComponent(dk.docId)}` });
        }
    }
    for (const sp of specialDecks.slice(0, 8)) {
        itemListElements.push({ "@type": "ListItem", position: pos++, name: sp.title, url: `${SITE_URL}/topics/${encodeURIComponent(sp.docId)}` });
    }

    const schemaJson = JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "CollectionPage",
                name: "Current Affairs 2026–2027 Master Archive — Daily, Weekly, Monthly & Special Topics | Stenogym",
                description: "Complete exam-verified Current Affairs archive for SSC CGL, CHSL, Stenographer, IBPS PO/Clerk, SBI & RRB NTPC. Read daily digests, weekly drills, 12-category monthly folders, and special topic boosters free.",
                url: `${SITE_URL}/current-affairs-archive`,
                inLanguage: ["en-IN", "hi-IN"],
                isPartOf: { "@type": "WebSite", name: "Stenogym", url: `${SITE_URL}/` },
                publisher: { "@type": "Organization", name: "Stenogym", url: `${SITE_URL}/` }
            },
            {
                "@type": "ItemList",
                name: "Latest Daily, Weekly, Monthly & Special Current Affairs Decks",
                numberOfItems: itemListElements.length,
                itemListElement: itemListElements
            },
            {
                "@type": "BreadcrumbList",
                itemListElement: [
                    { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
                    { "@type": "ListItem", position: 2, name: "Current Affairs", item: `${SITE_URL}/current-affairs.html` },
                    { "@type": "ListItem", position: 3, name: "Master Archive", item: `${SITE_URL}/current-affairs-archive` }
                ]
            },
            {
                "@type": "FAQPage",
                mainEntity: [
                    {
                        "@type": "Question",
                        name: "How many months of Current Affairs should I prepare for SSC CGL, Stenographer, IBPS, and RRB exams?",
                        acceptedAnswer: { "@type": "Answer", text: "For SSC CGL, CHSL, Stenographer, and RRB exams, focus heavily on the last 6 to 8 months of Current Affairs along with annual Special Boosters (Awards, Sports, Schemes, Appointments). For IBPS PO, SBI, and RBI exams, revise the last 4 to 6 months thoroughly with deep Banking & Economy coverage." }
                    },
                    {
                        "@type": "Question",
                        name: "Are all Daily, Weekly, Monthly, and Special Current Affairs notes and quizzes free on Stenogym?",
                        acceptedAnswer: { "@type": "Answer", text: "Yes. Every online Current Affairs note card, 12-category Monthly deck, interactive flashcard set, and Rapid Quiz on Stenogym is 100% free in both English and Hindi." }
                    },
                    {
                        "@type": "Question",
                        name: "What are the 12 categories covered inside Stenogym's Monthly Current Affairs folders?",
                        acceptedAnswer: { "@type": "Answer", text: "Each Monthly folder organizes exam news into 12 high-yield sections: Banking & Economy, National Affairs, International Affairs, Appointments & Persons, Awards & Honours, Sports, Science & Tech, Defence & Exercises, Schemes & Committees, Reports & Indices, Books, Days & Obituaries, and State & Environment." }
                    },
                    {
                        "@type": "Question",
                        name: "How does this Master Current Affairs Archive stay updated?",
                        acceptedAnswer: { "@type": "Answer", text: "This archive connects directly to Stenogym's verified editorial database and refreshes automatically every morning at 6:00 AM IST whenever new Daily, Weekly, Monthly, or Special decks are published." }
                    }
                ]
            }
        ]
    });

    // 5. Render Sections HTML
    const accentColors = ["border-t-indigo-600", "border-t-blue-600", "border-t-emerald-600", "border-t-violet-600", "border-t-cyan-600"];
    const badgeColors = [
        "bg-indigo-600 text-white",
        "bg-blue-600 text-white",
        "bg-emerald-600 text-white",
        "bg-violet-600 text-white",
        "bg-cyan-600 text-white"
    ];

    const latestSpotlightHtml = latestDaily
        ? `
        <div class="searchable-card bg-gradient-to-br from-indigo-50 via-white to-sky-50/70 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/40 border-2 border-indigo-200 dark:border-indigo-800/80 rounded-3xl p-5 md:p-6 shadow-sm mb-6" data-search="${escapeHtml(`${latestDaily.date} ${latestDaily.parts.display} ${latestDaily.parts.monthKey} ${latestDaily.top3Headlines.join(" ")}`).toLowerCase()}">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div class="flex items-center gap-2">
                    <span class="bg-emerald-600 text-white text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full">🟢 Latest Drop</span>
                    <span class="text-xs md:text-sm font-black text-indigo-700 dark:text-indigo-300">${escapeHtml(latestDaily.parts.display)} (${escapeHtml(latestDaily.parts.weekday)})</span>
                </div>
                <span class="text-xs font-black text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1 rounded-full">${latestDaily.count} Verified Cards</span>
            </div>
            <ul class="space-y-1.5 text-xs md:text-sm text-slate-700 dark:text-slate-200 font-semibold mb-4">
                ${latestDaily.top3Headlines.map((h) => `<li class="flex items-start gap-2"><span class="text-indigo-600 dark:text-indigo-400 font-black mt-0.5">•</span><span class="line-clamp-1">${escapeHtml(h)}</span></li>`).join("")}
            </ul>
            <div class="flex flex-wrap items-center gap-2.5 pt-3 border-t border-indigo-100 dark:border-slate-800">
                <a href="/daily/${latestDaily.date}" class="bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs px-4 py-2.5 rounded-xl shadow-xs transition">📖 Read Full Digest &amp; Notes &rarr;</a>
                <a href="/current-affairs.html?tab=daily&amp;date=${encodeURIComponent(latestDaily.date)}" class="bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-slate-700 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-slate-700 font-black text-xs px-4 py-2.5 rounded-xl transition">⚡ Interactive Rapid Quiz</a>
            </div>
        </div>`
        : "";

    const dailyMonthPillsHtml = dailyMonthKeys.length > 1
        ? `<div class="flex items-center gap-2 overflow-x-auto hide-scrollbar pb-1 mb-4">
            <button type="button" onclick="filterDailyMonth('all')" data-dmonth="all" class="dmonth-pill whitespace-nowrap px-3.5 py-1.5 rounded-xl text-xs font-black bg-indigo-600 text-white shadow-xs transition">All Recent (${archiveDailyList.length})</button>
            ${dailyMonthKeys.map((mk) => {
                const cnt = archiveDailyList.filter((d) => d.parts.monthKey === mk).length;
                return `<button type="button" onclick="filterDailyMonth('${escapeHtml(mk)}')" data-dmonth="${escapeHtml(mk)}" class="dmonth-pill whitespace-nowrap px-3.5 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400 transition">${escapeHtml(mk)} (${cnt})</button>`;
            }).join("")}
           </div>`
        : "";

    const dailyCardsHtml = archiveDailyList.length > 0
        ? `<div id="dailyArchiveGrid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            ${archiveDailyList.map((d, idx) => {
                const topAccent = accentColors[idx % accentColors.length];
                const calBadge = badgeColors[idx % badgeColors.length];
                const searchBlob = `${d.date} ${d.parts.display} ${d.parts.monthKey} ${d.topHeadline} ${d.cats.join(" ")}`.toLowerCase();
                return `
                <article class="searchable-card daily-date-card bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 border-t-4 ${topAccent} p-4 shadow-xs hover-lift flex flex-col justify-between" data-dmonth="${escapeHtml(d.parts.monthKey)}" data-search="${escapeHtml(searchBlob)}">
                    <div>
                        <div class="flex items-start justify-between gap-2.5 mb-3">
                            <div class="flex items-center gap-2.5">
                                <div class="w-11 h-12 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center flex-shrink-0 shadow-2xs">
                                    <span class="w-full text-center text-[9px] font-black uppercase py-0.5 ${calBadge}">${escapeHtml(d.parts.monthShort)}</span>
                                    <span class="text-sm font-black text-slate-900 dark:text-white leading-tight mt-0.5">${escapeHtml(d.parts.day)}</span>
                                    <span class="text-[9px] font-bold text-slate-400 leading-none">${escapeHtml(d.parts.weekday)}</span>
                                </div>
                                <div>
                                    <h3 class="text-sm font-black text-slate-900 dark:text-white leading-tight">${escapeHtml(d.parts.display)}</h3>
                                    <span class="inline-block mt-1 text-[10px] font-bold text-slate-500 dark:text-slate-400">${d.count} Verified Cards</span>
                                </div>
                            </div>
                        </div>
                        <p class="text-xs text-slate-600 dark:text-slate-300 font-semibold leading-relaxed line-clamp-2 mb-3">${escapeHtml(d.topHeadline)}</p>
                        ${d.cats.length ? `<div class="flex flex-wrap gap-1 mb-3.5">${d.cats.map((c) => `<span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">${escapeHtml(c)}</span>`).join("")}</div>` : ""}
                    </div>
                    <div class="flex items-center gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                        <a href="/daily/${d.date}" class="flex-grow text-center bg-slate-900 dark:bg-indigo-600 hover:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-black text-[11px] py-2 px-3 rounded-xl transition">📖 Read Notes &rarr;</a>
                        <a href="/current-affairs.html?tab=daily&amp;date=${encodeURIComponent(d.date)}" class="bg-indigo-50 dark:bg-slate-800 hover:bg-indigo-100 dark:hover:bg-slate-700 text-indigo-700 dark:text-indigo-300 font-black text-[11px] py-2 px-3 rounded-xl transition">⚡ Quiz</a>
                    </div>
                </article>`;
            }).join("")}
           </div>`
        : (!latestDaily ? `<div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-sm text-slate-500">Fresh Daily Current Affairs updates every morning at 6:00 AM IST.</div>` : "");

    const weeklyHtml = weeklyDecks.length > 0
        ? `<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            ${weeklyDecks.map((w) => {
                const isQuiz = w.deckMode === "quiz_only";
                const searchBlob = `weekly ${w.title} ${w.docId}`.toLowerCase();
                return `
                <article class="searchable-card bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 md:p-5 shadow-xs hover-lift flex flex-col justify-between" data-search="${escapeHtml(searchBlob)}">
                    <div>
                        <div class="flex items-center justify-between gap-2 mb-2.5">
                            <span class="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-md ${isQuiz ? "bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300" : "bg-indigo-100 dark:bg-indigo-900/50 text-indigo-800 dark:text-indigo-300"}">${isQuiz ? "⚡ Weekly Speed Mock" : "📚 Study + Quiz"}</span>
                            <span class="text-xs font-black text-slate-400">${w.count} MCQs</span>
                        </div>
                        <h3 class="text-base font-black text-slate-900 dark:text-white leading-snug mb-4">${escapeHtml(w.title)}</h3>
                    </div>
                    <div class="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                        <a href="/topics/${encodeURIComponent(w.docId)}" class="flex-grow text-center bg-slate-900 dark:bg-indigo-600 hover:bg-indigo-600 text-white font-black text-xs py-2.5 px-3 rounded-xl transition">📖 Read &amp; Review &rarr;</a>
                        <a href="/current-affairs.html?topic=${encodeURIComponent(w.docId)}" class="bg-amber-50 dark:bg-slate-800 hover:bg-amber-100 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-slate-700 font-black text-xs py-2.5 px-3 rounded-xl transition">⚡ Quiz</a>
                    </div>
                </article>`;
            }).join("")}
           </div>`
        : `<div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-sm text-slate-500">Weekly Sunday Speed Drills appear here automatically once published.</div>`;

    // Monthly 12-Category Matrix (Designed specifically so all 12 categories inside each month are clean, balanced, and 100% crawlable!)
    const monthJumpBarHtml = monthlyFolders.length > 1
        ? `<div class="flex items-center gap-2 overflow-x-auto hide-scrollbar pb-1 mb-5">
            <span class="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 whitespace-nowrap">Jump to Month:</span>
            ${monthlyFolders.map((f, idx) => `<a href="#month-card-${idx}" class="whitespace-nowrap px-3 py-1.5 rounded-xl text-xs font-black bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-600 hover:text-white transition">📁 ${escapeHtml(f.name)}</a>`).join("")}
           </div>`
        : "";

    const monthlyHtml = monthlyFolders.length > 0
        ? `<div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
            ${monthlyFolders.map((f, idx) => {
                const folderUrl = `/current-affairs.html?tab=monthly&folder=${encodeURIComponent(f.name)}`;
                const pdfUrl = sanitizeUrl(f.folderPdfEn || f.folderPdfHi);
                const searchBlob = `monthly ${f.name} ${f.decks.map((d) => d.title).join(" ")}`.toLowerCase();
                return `
                <section id="month-card-${idx}" class="searchable-card scroll-mt-24 bg-white dark:bg-slate-900 rounded-3xl border-2 border-emerald-200/80 dark:border-emerald-900/60 shadow-sm overflow-hidden flex flex-col justify-between" data-search="${escapeHtml(searchBlob)}">
                    <div>
                        <div class="bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-900 text-white p-4 md:p-5 flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <div class="flex items-center gap-2">
                                    <span class="text-[10px] font-black uppercase tracking-wider bg-white/15 px-2.5 py-0.5 rounded-full">📁 Monthly Pillar</span>
                                    <span class="text-[11px] font-bold text-emerald-200">${f.decks.length} Categories &bull; ${f.totalMcqs} Cards</span>
                                </div>
                                <h3 class="text-lg md:text-xl font-black text-white mt-1">${escapeHtml(f.name)} Current Affairs</h3>
                            </div>
                            <a href="${escapeHtml(folderUrl)}" class="bg-white hover:bg-emerald-50 text-emerald-950 font-black text-xs px-3.5 py-2 rounded-xl shadow-xs transition whitespace-nowrap">📂 Open Folder &rarr;</a>
                        </div>

                        <!-- 2-Column 12-Category Crawl Matrix (Every Category 1-Click Accessible!) -->
                        <div class="p-4 md:p-5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                            ${f.decks.map((dk) => {
                                const meta = getMonthlyCategoryMeta(dk.title);
                                return `
                                <a href="/topics/${encodeURIComponent(dk.docId)}" class="group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 border border-slate-200/80 dark:border-slate-700/80 hover:border-emerald-400 transition">
                                    <span class="flex items-center gap-2 min-w-0">
                                        <span class="text-sm flex-shrink-0">${meta.icon}</span>
                                        <span class="text-xs font-bold text-slate-800 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-300 truncate">${escapeHtml(dk.title)}</span>
                                    </span>
                                    <span class="text-[10px] font-black text-slate-400 group-hover:text-emerald-600 whitespace-nowrap flex-shrink-0">${dk.count} Qs &rarr;</span>
                                </a>`;
                            }).join("")}
                        </div>
                    </div>

                    ${pdfUrl ? `<div class="px-4 md:px-5 pb-4 pt-1">
                        <a href="${escapeHtml(pdfUrl)}" target="_blank" rel="noopener noreferrer" class="block w-full text-center py-2.5 px-4 rounded-xl text-xs font-black transition ${f.hasPaid ? "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-xs" : "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100"}">
                            ${escapeHtml(f.folderPdfLabel || (f.hasPaid ? `🔥 ${f.name} Print-Ready Mega PDF — ₹21` : `📥 Download ${f.name} Full Month PDF`))}
                        </a>
                    </div>` : ""}
                </section>`;
            }).join("")}
           </div>`
        : `<div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-sm text-slate-500">12-Category Monthly Current Affairs folders will populate here automatically.</div>`;

    const specialFilterBarHtml = specialFolders.length > 0
        ? `<div class="flex items-center gap-2 overflow-x-auto hide-scrollbar pb-1 mb-4">
            <button type="button" onclick="filterSpecialGroup('all')" data-spgroup="all" class="spgroup-pill whitespace-nowrap px-3.5 py-1.5 rounded-xl text-xs font-black bg-violet-600 text-white shadow-xs transition">All Specials (${specialDecks.length})</button>
            ${specialFolders.map((sf) => {
                const cnt = specialDecks.filter((s) => s.folderName === sf).length;
                return `<button type="button" onclick="filterSpecialGroup('${escapeHtml(sf)}')" data-spgroup="${escapeHtml(sf)}" class="spgroup-pill whitespace-nowrap px-3.5 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-violet-400 transition">📁 ${escapeHtml(sf)} (${cnt})</button>`;
            }).join("")}
           </div>`
        : "";

    const specialHtml = specialDecks.length > 0
        ? `<div id="specialBoostersGrid" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            ${specialDecks.map((sp) => {
                const vis = getSpecialVisual(sp.title, sp.folderName);
                const searchBlob = `special ${sp.folderName} ${sp.title} ${sp.docId}`.toLowerCase();
                return `
                <article class="searchable-card special-booster-card bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 md:p-5 shadow-xs hover-lift flex flex-col justify-between" data-spgroup="${escapeHtml(sp.folderName || "Standalone")}" data-search="${escapeHtml(searchBlob)}">
                    <div>
                        <div class="flex items-center justify-between gap-2 mb-3">
                            <div class="flex items-center gap-2 min-w-0">
                                <span class="w-8 h-8 rounded-xl bg-gradient-to-br ${vis.grad} text-white flex items-center justify-center text-sm shadow-xs flex-shrink-0">${vis.icon}</span>
                                <span class="text-[10px] font-black uppercase tracking-wider text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/60 px-2.5 py-1 rounded-md truncate">${escapeHtml(sp.folderName || "Special Booster")}</span>
                            </div>
                            <span class="text-xs font-black text-slate-400 whitespace-nowrap">${sp.count} Qs</span>
                        </div>
                        <h3 class="text-base font-black text-slate-900 dark:text-white leading-snug mb-4">${escapeHtml(sp.title)}</h3>
                    </div>
                    <div class="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                        <a href="/topics/${encodeURIComponent(sp.docId)}" class="flex-grow text-center bg-slate-900 dark:bg-violet-600 hover:bg-violet-600 text-white font-black text-xs py-2.5 px-3 rounded-xl transition">📖 Read Master List &rarr;</a>
                        <a href="/current-affairs.html?topic=${encodeURIComponent(sp.docId)}" class="bg-violet-50 dark:bg-slate-800 hover:bg-violet-100 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-slate-700 font-black text-xs py-2.5 px-3 rounded-xl transition">⚡ Quiz</a>
                    </div>
                </article>`;
            }).join("")}
           </div>`
        : `<div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-sm text-slate-500">Special Topic Boosters (Awards, Sports, Schemes, 6-Month Lists) appear here automatically.</div>`;

    const blogsCrossHtml = latestBlogs.length > 0
        ? `<section class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 md:p-6 shadow-xs">
            <div class="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                    <span class="text-[10px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400">Strategy &amp; Shorthand Guides</span>
                    <h2 class="text-base md:text-lg font-black text-slate-900 dark:text-white">✍️ Latest Exam Preparation Guides</h2>
                </div>
                <a href="/blog.html" class="text-xs font-black text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap">All Guides &rarr;</a>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                ${latestBlogs.map((b) => `
                <a href="/blog/${encodeURIComponent(b.id)}" class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 hover:border-indigo-400 transition flex flex-col justify-between gap-2">
                    <div>
                        <span class="inline-block text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-400 mb-1">${escapeHtml(b.category || "Exam Guide")}</span>
                        <h3 class="text-sm font-black text-slate-900 dark:text-white line-clamp-2 leading-snug">${escapeHtml(b.title)}</h3>
                    </div>
                    <span class="text-xs font-black text-indigo-600 dark:text-indigo-400">Read Guide &rarr;</span>
                </a>`).join("")}
            </div>
           </section>`
        : "";

    const gearCrossHtml = featuredGear.length > 0
        ? `<section class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 md:p-6 shadow-xs">
            <div class="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                    <span class="text-[10px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400">Vetted Study Shelf</span>
                    <h2 class="text-base md:text-lg font-black text-slate-900 dark:text-white">🛒 Recommended Exam Books &amp; Mock Passes</h2>
                </div>
                <a href="/gear.html" class="text-xs font-black text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap">Explore Store &rarr;</a>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                ${featuredGear.map((g) => {
                    const isMock = /mock/i.test(g.category || "");
                    const linkUrl = sanitizeUrl(g.link) || "/gear.html";
                    const code = extractCouponCode(g);
                    return `
                    <div class="p-4 rounded-2xl border ${isMock ? "bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/60" : "bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700"} flex flex-col justify-between gap-3">
                        <div>
                            <span class="inline-block text-[9px] font-black uppercase px-2 py-0.5 rounded ${isMock ? "bg-amber-400 text-slate-950" : "bg-rose-500 text-white"} mb-1.5">${escapeHtml(g.badge || g.category || "Top Pick")}</span>
                            <h3 class="text-sm font-black text-slate-900 dark:text-white line-clamp-2 leading-snug">${escapeHtml(g.name)}</h3>
                            ${g.note ? `<p class="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">${escapeHtml(g.note)}</p>` : ""}
                        </div>
                        <div class="flex items-center gap-2">
                            ${code ? `<button type="button" onclick="copyHubCode('${escapeHtml(code)}', this)" class="px-2.5 py-2 rounded-xl border border-dashed border-amber-500 bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 text-[10px] font-black hover:bg-amber-100 transition">📋 ${escapeHtml(code)}</button>` : ""}
                            <a href="${escapeHtml(linkUrl)}" target="_blank" rel="noopener noreferrer sponsored" class="flex-grow text-center py-2 px-3 rounded-xl text-xs font-black transition ${isMock ? "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950" : "bg-slate-900 dark:bg-indigo-600 hover:bg-indigo-600 text-white"}">${isMock ? "View Offer →" : "Check Price →"}</a>
                        </div>
                    </div>`;
                }).join("")}
            </div>
           </section>`
        : "";

    const html = `<!DOCTYPE html>
<html lang="en" class="light">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Current Affairs 2026–2027 Archive — Daily, Weekly, 12-Category Monthly &amp; Special | Stenogym</title>
    <meta name="description" content="Complete 2026–2027 Current Affairs Archive for SSC CGL, CHSL, Stenographer, IBPS PO/Clerk, SBI &amp; RRB NTPC. Browse daily digests, weekly drills, 12-category monthly folders, and special topic boosters 100% free.">
    <link rel="canonical" href="${SITE_URL}/current-affairs-archive">
    <meta name="robots" content="index, follow, max-image-preview:large">
    <link rel="manifest" href="/manifest.json">
    <meta name="theme-color" content="#1e1b4b">

    <meta property="og:site_name" content="Stenogym">
    <meta property="og:type" content="website">
    <meta property="og:title" content="Current Affairs 2026–2027 Archive — Daily, Weekly, Monthly &amp; Special | Stenogym">
    <meta property="og:description" content="100% Free Bilingual Current Affairs Archive: Daily digests, Weekly speed drills, 12-Category Monthly folders &amp; Special boosters for SSC, IBPS &amp; RRB.">
    <meta property="og:url" content="${SITE_URL}/current-affairs-archive">
    <meta name="twitter:card" content="summary_large_image">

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
        .hover-lift { transition: transform 0.2s ease, box-shadow 0.2s ease; }
        .hover-lift:hover { transform: translateY(-3px); box-shadow: 0 12px 24px -6px rgba(15, 23, 42, 0.14); }
        .dark .hover-lift:hover { box-shadow: 0 12px 24px -6px rgba(0, 0, 0, 0.45); }
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        details summary::-webkit-details-marker { display: none; }
        details[open] .faq-chev { transform: rotate(180deg); }
        .ad-slot-wrapper { width: 100%; overflow: hidden; text-align: center; }
        .ad-slot-wrapper[data-ad-active="true"] { min-height: 100px; margin: 16px 0; padding: 8px 0; border-radius: 1rem; background: rgba(148,163,184,0.06); }
    </style>
</head>
<body class="bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 font-sans min-h-screen flex flex-col pt-16 lg:pt-20 transition-colors duration-300">

    <!-- MASTER NAVBAR -->
    <nav class="fixed top-0 left-0 right-0 z-50 bg-indigo-950 dark:bg-slate-950 border-b border-white/10 dark:border-slate-800 shadow-sm h-16 lg:h-20">
        <div class="max-w-7xl mx-auto px-4 md:px-6 h-full flex justify-between items-center text-white">
            <a href="/index.html" class="flex items-center gap-2 font-black tracking-wider text-lg md:text-2xl uppercase">
                <span class="text-yellow-400">✏️</span> STENOGYM
            </a>
            <div class="hidden lg:flex items-center gap-6 font-semibold text-sm">
                <button id="themeToggleBtn" aria-label="Toggle Dark Mode" class="p-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-400 hover:text-white transition">
                    <span id="themeIcon">🌙</span>
                </button>
                <a href="/index.html" class="text-slate-300 hover:text-white font-bold">Home</a>
                <a href="/current-affairs.html" class="text-slate-300 hover:text-white font-bold">Live Quiz Desk</a>
                <a href="/current-affairs-archive" class="text-cyan-300 font-black">2026 Archive</a>
                <a href="/gk.html" class="text-slate-300 hover:text-white font-bold">Static GK</a>
                <a href="/app.html" class="text-slate-300 hover:text-white font-bold">Steno Room</a>
                <a href="/blog.html" class="text-slate-300 hover:text-white font-bold">Blog</a>
                <a href="/gear.html" class="text-amber-300 hover:text-amber-200 font-bold">🛒 Books &amp; Gear</a>
            </div>
            <div class="flex items-center gap-2.5 lg:hidden">
                <button id="mobileThemeToggleBtn" aria-label="Toggle Dark Mode" class="text-lg text-white p-1">🌙</button>
                <button id="mobileMenuBtn" aria-label="Open Menu" class="text-white text-2xl p-1.5">☰</button>
            </div>
        </div>
        <div id="mobileMenu" class="hidden lg:hidden bg-indigo-900 dark:bg-slate-900 border-b border-indigo-800 shadow-lg absolute w-full left-0 top-16">
            <div class="flex flex-col px-6 py-4 space-y-3.5 font-bold text-sm">
                <a href="/index.html" class="text-slate-200 hover:text-white">🏠 Home</a>
                <a href="/current-affairs.html" class="text-slate-200 hover:text-white">⚡ Live Current Affairs Desk</a>
                <a href="/current-affairs-archive" class="text-cyan-300">📚 2026 Master Archive</a>
                <a href="/gk.html" class="text-slate-200 hover:text-white">📖 Static GK Vault</a>
                <a href="/app.html" class="text-slate-200 hover:text-white">🎧 Free Steno Room</a>
                <a href="/blog.html" class="text-slate-200 hover:text-white">✍️ Strategy Blog</a>
                <a href="/gear.html" class="text-amber-300">🛒 Books &amp; Gear</a>
            </div>
        </div>
    </nav>

    <!-- SLIM EDITORIAL HERO BANNER -->
    <header class="bg-gradient-to-r from-indigo-950 via-indigo-900 to-slate-900 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 text-white py-5 md:py-7 px-4 border-b-2 border-indigo-500/80 relative overflow-hidden">
        <div class="absolute -top-12 right-1/4 w-80 h-44 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div class="max-w-7xl mx-auto relative z-10 space-y-3.5">
            <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                    <nav aria-label="Breadcrumb" class="text-[11px] font-bold text-indigo-300 mb-1 flex items-center gap-1.5">
                        <a href="/index.html" class="hover:text-white">Home</a> <span>›</span>
                        <a href="/current-affairs.html" class="hover:text-white">Current Affairs</a> <span>›</span>
                        <span class="text-cyan-300">Master Archive</span>
                    </nav>
                    <h1 class="text-xl sm:text-2xl md:text-3xl font-black tracking-tight text-white">Current Affairs 2026–2027: Complete Exam Archive</h1>
                    <p class="text-xs md:text-sm text-indigo-200 mt-1 max-w-2xl">Auto-updated index of Daily digests, Weekly speed drills, 12-Category Monthly folders &amp; Special boosters for SSC, IBPS &amp; RRB.</p>
                </div>
                <div class="w-full lg:w-80 flex-shrink-0">
                    <div class="relative">
                        <input type="text" id="hubSearchInput" oninput="filterHubItems()" placeholder="🔍 Search date, month, Awards, RBI..." aria-label="Search Current Affairs archive" class="w-full bg-white/10 focus:bg-white/15 border border-white/20 focus:border-cyan-400 rounded-xl pl-3.5 pr-9 py-2.5 text-xs md:text-sm font-semibold text-white placeholder-indigo-200/80 outline-none transition">
                        <button type="button" id="hubClearSearch" onclick="clearHubSearch()" class="hidden absolute right-2.5 top-1/2 -translate-y-1/2 text-indigo-200 hover:text-white text-xs font-black px-1">✕</button>
                    </div>
                </div>
            </div>

            <!-- Auto-Calculated Live Stat Chips -->
            <div class="flex flex-wrap items-center gap-2 text-[11px] font-black pt-1">
                <span class="bg-white/10 border border-white/15 px-3 py-1 rounded-full">📅 ${dailyList.length} Daily Sets</span>
                <span class="bg-white/10 border border-white/15 px-3 py-1 rounded-full">⚡ ${weeklyDecks.length} Weekly Drills</span>
                <span class="bg-white/10 border border-white/15 px-3 py-1 rounded-full">📁 ${monthlyFolders.length} Monthly Folders</span>
                <span class="bg-white/10 border border-white/15 px-3 py-1 rounded-full">🎯 ${specialDecks.length} Special Boosters</span>
                <span class="bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-3 py-1 rounded-full">✅ 100% Free Bilingual</span>
            </div>
        </div>
    </header>

    <!-- STICKY SECTION JUMP BAR -->
    <div class="sticky top-16 lg:top-20 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 shadow-2xs">
        <div class="max-w-7xl mx-auto px-4 md:px-6 py-2.5 flex items-center justify-between gap-3 overflow-x-auto hide-scrollbar">
            <div class="flex items-center gap-2 text-xs font-black">
                <a href="#sec-daily" class="whitespace-nowrap px-3.5 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-600 hover:text-white transition">📅 Daily CA</a>
                <a href="#sec-weekly" class="whitespace-nowrap px-3.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-500 hover:text-slate-950 transition">⚡ Weekly Drills</a>
                <a href="#sec-monthly" class="whitespace-nowrap px-3.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition">📁 Monthly 12-Cat</a>
                <a href="#sec-special" class="whitespace-nowrap px-3.5 py-1.5 rounded-xl bg-violet-50 dark:bg-violet-950/50 text-violet-800 dark:text-violet-300 hover:bg-violet-600 hover:text-white transition">🎯 Special Boosters</a>
            </div>
            <a href="/current-affairs.html" class="whitespace-nowrap text-xs font-black text-indigo-600 dark:text-indigo-400 hover:underline hidden sm:inline">Open Interactive Flashcards &rarr;</a>
        </div>
    </div>

    <!-- MAIN CONTENT -->
    <main class="flex-grow max-w-7xl mx-auto px-4 md:px-6 py-7 md:py-10 w-full space-y-12">

        <div id="hubSearchEmpty" class="hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 text-center space-y-3">
            <div class="text-4xl">🔍</div>
            <h2 class="text-base font-black text-slate-900 dark:text-white">No matching Current Affairs decks found</h2>
            <button type="button" onclick="clearHubSearch()" class="bg-indigo-600 text-white text-xs font-black px-5 py-2.5 rounded-xl">Reset Search</button>
        </div>

        <div class="ad-slot-wrapper" data-ad-slot="hub-top" data-ad-active="false"></div>

        <!-- 1. DAILY CURRENT AFFAIRS SECTION -->
        <section id="sec-daily" class="scroll-mt-32">
            <div class="flex flex-wrap items-end justify-between gap-2 mb-5 pb-3 border-b-2 border-indigo-100 dark:border-slate-800">
                <div>
                    <span class="text-[10px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400">Updated Daily at 6:00 AM IST</span>
                    <h2 class="text-xl md:text-2xl font-black text-slate-900 dark:text-white">📅 Daily Current Affairs 2026–2027</h2>
                </div>
                <a href="/current-affairs.html?tab=daily" class="text-xs font-black text-indigo-600 dark:text-indigo-400 hover:underline">Open Calendar Desk &rarr;</a>
            </div>
            ${latestSpotlightHtml}
            ${dailyMonthPillsHtml}
            ${dailyCardsHtml}
        </section>

        <!-- 2. WEEKLY SPEED DRILLS SECTION -->
        <section id="sec-weekly" class="scroll-mt-32">
            <div class="flex flex-wrap items-end justify-between gap-2 mb-5 pb-3 border-b-2 border-amber-100 dark:border-slate-800">
                <div>
                    <span class="text-[10px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400">Sunday Revision Packs</span>
                    <h2 class="text-xl md:text-2xl font-black text-slate-900 dark:text-white">⚡ Weekly Current Affairs Speed Drills</h2>
                </div>
                <a href="/current-affairs.html?tab=weekly" class="text-xs font-black text-amber-700 dark:text-amber-400 hover:underline">View Weekly Shelf &rarr;</a>
            </div>
            ${weeklyHtml}
        </section>

        <!-- 3. MONTHLY 12-CATEGORY ARCHIVE MATRIX -->
        <section id="sec-monthly" class="scroll-mt-32">
            <div class="flex flex-wrap items-end justify-between gap-2 mb-5 pb-3 border-b-2 border-emerald-100 dark:border-slate-800">
                <div>
                    <span class="text-[10px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">12 Exam Categories Per Month</span>
                    <h2 class="text-xl md:text-2xl font-black text-slate-900 dark:text-white">📁 Monthly Current Affairs 2026–2027 (Category-Wise)</h2>
                </div>
                <a href="/current-affairs.html?tab=monthly" class="text-xs font-black text-emerald-700 dark:text-emerald-400 hover:underline">Open Monthly Folders &rarr;</a>
            </div>
            ${monthJumpBarHtml}
            ${monthlyHtml}
        </section>

        <div class="ad-slot-wrapper" data-ad-slot="hub-mid" data-ad-active="false"></div>

        <!-- 4. SPECIAL CATEGORY BOOSTERS -->
        <section id="sec-special" class="scroll-mt-32">
            <div class="flex flex-wrap items-end justify-between gap-2 mb-5 pb-3 border-b-2 border-violet-100 dark:border-slate-800">
                <div>
                    <span class="text-[10px] font-black uppercase tracking-widest text-violet-600 dark:text-violet-400">High-Yield Exam Topics</span>
                    <h2 class="text-xl md:text-2xl font-black text-slate-900 dark:text-white">🎯 Special Topic Current Affairs Boosters</h2>
                </div>
                <a href="/current-affairs.html?tab=special" class="text-xs font-black text-violet-700 dark:text-violet-400 hover:underline">Explore All Boosters &rarr;</a>
            </div>
            ${specialFilterBarHtml}
            ${specialHtml}
        </section>

        <!-- 5. CROSS-SITE AUTHORITY & AFFILIATE SHELF -->
        ${blogsCrossHtml}
        ${gearCrossHtml}

        <!-- 6. EVERGREEN EXAM PREPARATION FAQ -->
        <section class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 md:p-7 shadow-xs space-y-4">
            <div class="border-b border-slate-100 dark:border-slate-800 pb-3">
                <span class="text-[10px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400">Aspirant Guide</span>
                <h2 class="text-lg md:text-xl font-black text-slate-900 dark:text-white mt-0.5">Current Affairs Preparation FAQ (SSC, IBPS &amp; RRB)</h2>
            </div>
            <div class="space-y-2.5 text-xs md:text-sm">
                <details class="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-4" open>
                    <summary class="flex items-center justify-between gap-3 cursor-pointer font-black text-slate-900 dark:text-white">
                        <span>1. How many months of Current Affairs are required for SSC CGL, Stenographer, IBPS &amp; RRB?</span>
                        <span class="faq-chev text-indigo-500 transition-transform text-xs">▼</span>
                    </summary>
                    <p class="text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">For SSC CGL, CHSL, Stenographer, and RRB NTPC, revise the <strong>last 6 to 8 months</strong> thoroughly alongside annual Special Boosters (Awards, Sports, Schemes, Appointments). For IBPS PO, SBI, and RBI exams, cover the last 4 to 6 months with special focus on Banking &amp; Economy.</p>
                </details>
                <details class="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-4">
                    <summary class="flex items-center justify-between gap-3 cursor-pointer font-black text-slate-900 dark:text-white">
                        <span>2. What are the 12 categories inside each Monthly Current Affairs folder?</span>
                        <span class="faq-chev text-indigo-500 transition-transform text-xs">▼</span>
                    </summary>
                    <p class="text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">Every Monthly folder organizes exam-relevant news into 12 focused decks: <strong>Banking &amp; Economy, National Affairs, International Affairs, Appointments &amp; Persons, Awards &amp; Honours, Sports, Science &amp; Tech, Defence &amp; Exercises, Schemes &amp; Committees, Reports &amp; Indices, Books, Days &amp; Obituaries, and State &amp; Environment</strong>.</p>
                </details>
                <details class="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-4">
                    <summary class="flex items-center justify-between gap-3 cursor-pointer font-black text-slate-900 dark:text-white">
                        <span>3. Are all notes, flashcards, and quizzes free in English and Hindi?</span>
                        <span class="faq-chev text-indigo-500 transition-transform text-xs">▼</span>
                    </summary>
                    <p class="text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">Yes. Every online digest, 12-category monthly deck, flashcard set, and timed Rapid Quiz on Stenogym is 100% free in both English and Hindi, and daily free PDFs are shared on our official Telegram channel (<a href="https://t.me/stenogym" target="_blank" rel="noopener noreferrer" class="text-indigo-600 dark:text-indigo-400 font-bold underline">t.me/stenogym</a>).</p>
                </details>
            </div>
        </section>

    </main>

    <!-- FOOTER -->
    <footer class="bg-slate-900 text-slate-300 pt-14 pb-8 border-t-4 border-indigo-600 font-sans mt-auto">
        <div class="max-w-7xl mx-auto px-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
            <div class="space-y-3">
                <a href="/index.html" class="flex items-center gap-2 font-black tracking-wider text-2xl text-white"><span class="text-yellow-400">✏️</span> STENOGYM</a>
                <p class="text-sm text-slate-400 leading-relaxed">India's premier AI-powered exam ecosystem for SSC Stenographer, CGL, IBPS &amp; RRB aspirants.</p>
            </div>
            <div>
                <h4 class="text-white font-bold uppercase text-sm mb-4">Current Affairs</h4>
                <ul class="space-y-2.5 text-sm font-medium">
                    <li><a href="/current-affairs.html?tab=daily" class="hover:text-cyan-400">Daily Current Affairs</a></li>
                    <li><a href="/current-affairs.html?tab=weekly" class="hover:text-cyan-400">Weekly Speed Drills</a></li>
                    <li><a href="/current-affairs.html?tab=monthly" class="hover:text-cyan-400">Monthly 12-Category Folders</a></li>
                    <li><a href="/current-affairs.html?tab=special" class="hover:text-cyan-400">Special Topic Boosters</a></li>
                </ul>
            </div>
            <div>
                <h4 class="text-white font-bold uppercase text-sm mb-4">Free Tools &amp; Store</h4>
                <ul class="space-y-2.5 text-sm font-medium">
                    <li><a href="/gk.html" class="hover:text-cyan-400">Static GK Vault</a></li>
                    <li><a href="/app.html" class="hover:text-cyan-400">Steno Practice Room</a></li>
                    <li><a href="/blog.html" class="hover:text-cyan-400">Exam Strategy Blog</a></li>
                    <li><a href="/gear.html" class="hover:text-cyan-400">Recommended Books &amp; Gear</a></li>
                </ul>
            </div>
            <div>
                <h4 class="text-white font-bold uppercase text-sm mb-4">Connect &amp; Legal</h4>
                <ul class="space-y-2.5 text-sm font-medium">
                    <li><a href="https://t.me/stenogym" target="_blank" rel="noopener noreferrer" class="hover:text-cyan-400">✈ Telegram Channel</a></li>
                    <li><a href="https://youtube.com/@stenogym" target="_blank" rel="noopener noreferrer" class="hover:text-cyan-400">▶ YouTube Marathons</a></li>
                    <li><a href="/about.html" class="hover:text-cyan-400">About &amp; Editorial Policy</a></li>
                    <li><a href="/privacy.html" class="hover:text-cyan-400">Privacy Policy</a></li>
                </ul>
            </div>
        </div>
        <div class="max-w-7xl mx-auto px-6 mt-10 pt-6 border-t border-slate-800 flex flex-col md:flex-row items-center justify-between gap-3 text-xs text-slate-500 font-semibold">
            <div>&copy; 2026 Stenogym. All rights reserved.</div>
            <div>Verified against PIB, RBI &amp; Official Releases.</div>
        </div>
    </footer>

    <script>
        // Dark Mode & Mobile Nav
        const htmlTag = document.documentElement;
        function syncThemeIcons() {
            const dark = htmlTag.classList.contains('dark');
            const t1 = document.getElementById('themeIcon');
            const t2 = document.getElementById('mobileThemeToggleBtn');
            if (t1) t1.textContent = dark ? '☀️' : '🌙';
            if (t2) t2.textContent = dark ? '☀️' : '🌙';
        }
        syncThemeIcons();
        function toggleTheme() {
            htmlTag.classList.toggle('dark');
            localStorage.setItem('theme', htmlTag.classList.contains('dark') ? 'dark' : 'light');
            syncThemeIcons();
        }
        document.getElementById('themeToggleBtn')?.addEventListener('click', toggleTheme);
        document.getElementById('mobileThemeToggleBtn')?.addEventListener('click', toggleTheme);
        document.getElementById('mobileMenuBtn')?.addEventListener('click', () => {
            document.getElementById('mobileMenu')?.classList.toggle('hidden');
        });

        // Instant Search Across All Sections
        window.filterHubItems = function() {
            const q = (document.getElementById('hubSearchInput')?.value || '').trim().toLowerCase();
            document.getElementById('hubClearSearch')?.classList.toggle('hidden', !q);
            const cards = document.querySelectorAll('.searchable-card');
            let visible = 0;
            cards.forEach(card => {
                const hay = card.getAttribute('data-search') || '';
                const show = !q || hay.includes(q);
                card.classList.toggle('hidden', !show);
                if (show) visible++;
            });
            document.getElementById('hubSearchEmpty')?.classList.toggle('hidden', visible > 0 || cards.length === 0);
        };

        window.clearHubSearch = function() {
            const inp = document.getElementById('hubSearchInput');
            if (inp) inp.value = '';
            filterHubItems();
        };

        // Daily Month Pill Filter
        window.filterDailyMonth = function(mk) {
            document.querySelectorAll('.dmonth-pill').forEach(btn => {
                const act = btn.getAttribute('data-dmonth') === mk;
                btn.className = act
                    ? 'dmonth-pill whitespace-nowrap px-3.5 py-1.5 rounded-xl text-xs font-black bg-indigo-600 text-white shadow-xs transition'
                    : 'dmonth-pill whitespace-nowrap px-3.5 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400 transition';
            });
            document.querySelectorAll('.daily-date-card').forEach(card => {
                const show = mk === 'all' || card.getAttribute('data-dmonth') === mk;
                card.classList.toggle('hidden', !show);
            });
        };

        // Special Folder Pill Filter
        window.filterSpecialGroup = function(grp) {
            document.querySelectorAll('.spgroup-pill').forEach(btn => {
                const act = btn.getAttribute('data-spgroup') === grp;
                btn.className = act
                    ? 'spgroup-pill whitespace-nowrap px-3.5 py-1.5 rounded-xl text-xs font-black bg-violet-600 text-white shadow-xs transition'
                    : 'spgroup-pill whitespace-nowrap px-3.5 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-violet-400 transition';
            });
            document.querySelectorAll('.special-booster-card').forEach(card => {
                const show = grp === 'all' || card.getAttribute('data-spgroup') === grp;
                card.classList.toggle('hidden', !show);
            });
        };

        // 1-Click Coupon Copy
        window.copyHubCode = async function(code, btn) {
            try {
                if (navigator.clipboard) await navigator.clipboard.writeText(code);
                const orig = btn.innerHTML;
                btn.innerHTML = '✅ ' + code;
                setTimeout(() => { btn.innerHTML = orig; }, 1600);
            } catch (e) { prompt('Copy code:', code); }
        };
    </script>
</body>
</html>`;

    return new Response(html, { status: 200, headers: CACHE_HEADERS });
};
