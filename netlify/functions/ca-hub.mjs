// netlify/functions/ca-hub.mjs (v3.1 — Real Blog Cover Images + Read Time + Tinted Featured Gear Cards)
// Auto-Updating Master Current Affairs Hub (/current-affairs-archive)
// Upgrades: 4-col unclipped mobile jump bar, visible 3-month Daily pill bar + Older Months dropdown,
// zero-blank-gap tablet cards (sm:col-span-2 lg:col-span-1 on 3rd card), 12-cat 3-col Monthly Matrix
// with Year Tabs + Month Selector for 12-24+ months scaling, and 100% crawlable raw HTML.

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
        return { day: "01", monthShort: "NEW", monthFull: "Recent", year: "2026", weekday: "", monthKey: "Recent", display: dateStr, fullDisplay: dateStr };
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
        shortMonthKey: `${monthShort} ${y}`,
        display: `${String(d).padStart(2, "0")} ${monthShort} ${y}`,
        fullDisplay: `${String(d).padStart(2, "0")} ${monthFull} ${y}`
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

function extractFolderYear(name) {
    const m = String(name || "").match(/\b(20\d{2})\b/);
    return m ? m[1] : "Archive";
}

function extractShortMonthLabel(name) {
    const clean = String(name || "").replace(/\b20\d{2}\b/g, "").replace(/[-–—]/g, " ").trim();
    const firstWord = clean.split(/\s+/)[0] || name;
    return firstWord.length > 9 ? firstWord.slice(0, 3) : firstWord;
}

function getMonthlyCategoryMeta(title) {
    const lc = String(title || "").toLowerCase();
    if (lc.includes("bank") || lc.includes("econ") || lc.includes("rbi") || lc.includes("financ")) return { icon: "🏦", order: 1, pill: "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300" };
    if (lc.includes("national") || lc.includes("india") || lc.includes("polity")) return { icon: "🇮🇳", order: 2, pill: "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300" };
    if (lc.includes("internat") || lc.includes("global") || lc.includes("world") || lc.includes("summit")) return { icon: "🌍", order: 3, pill: "bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300" };
    if (lc.includes("appoint") || lc.includes("person") || lc.includes("resign")) return { icon: "👤", order: 4, pill: "bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300" };
    if (lc.includes("award") || lc.includes("honour") || lc.includes("prize")) return { icon: "🏅", order: 5, pill: "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300" };
    if (lc.includes("sport") || lc.includes("cricket") || lc.includes("olymp") || lc.includes("chess")) return { icon: "🏆", order: 6, pill: "bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300" };
    if (lc.includes("science") || lc.includes("tech") || lc.includes("isro") || lc.includes("space")) return { icon: "🚀", order: 7, pill: "bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300" };
    if (lc.includes("defenc") || lc.includes("militar") || lc.includes("exercis")) return { icon: "🛡️", order: 8, pill: "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300" };
    if (lc.includes("scheme") || lc.includes("yojana") || lc.includes("committ") || lc.includes("app")) return { icon: "📜", order: 9, pill: "bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300" };
    if (lc.includes("report") || lc.includes("index") || lc.includes("indices") || lc.includes("rank")) return { icon: "📊", order: 10, pill: "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300" };
    if (lc.includes("book") || lc.includes("day") || lc.includes("obituar") || lc.includes("theme")) return { icon: "📖", order: 11, pill: "bg-fuchsia-50 dark:bg-fuchsia-950/60 text-fuchsia-700 dark:text-fuchsia-300" };
    if (lc.includes("state") || lc.includes("envir") || lc.includes("gi tag") || lc.includes("park")) return { icon: "🌿", order: 12, pill: "bg-lime-50 dark:bg-lime-950/60 text-lime-700 dark:text-lime-300" };
    return { icon: "📌", order: 20, pill: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300" };
}

function getSpecialVisual(title, folder) {
    const lc = `${title} ${folder}`.toLowerCase();
    if (lc.includes("award") || lc.includes("honour") || lc.includes("padma")) return { icon: "🏅", grad: "from-violet-600 to-fuchsia-600" };
    if (lc.includes("sport") || lc.includes("olymp") || lc.includes("cricket")) return { icon: "🏆", grad: "from-amber-500 to-orange-600" };
    if (lc.includes("scheme") || lc.includes("yojana") || lc.includes("budget")) return { icon: "📜", grad: "from-emerald-600 to-teal-600" };
    if (lc.includes("defenc") || lc.includes("exercis") || lc.includes("militar")) return { icon: "🛡️", grad: "from-rose-600 to-pink-600" };
    if (lc.includes("isro") || lc.includes("science") || lc.includes("tech")) return { icon: "🚀", grad: "from-indigo-600 to-cyan-600" };
    if (lc.includes("bank") || lc.includes("rbi") || lc.includes("econ")) return { icon: "🏦", grad: "from-blue-600 to-indigo-700" };
    return { icon: "📊", grad: "from-fuchsia-600 to-purple-700" };
}

function getBlogVisual(cat) {
    const lc = String(cat || "").toLowerCase();
    if (lc.includes("speed") || lc.includes("steno") || lc.includes("shorthand")) return { emoji: "⚡", bg: "linear-gradient(135deg,#1e1b4b,#4338ca,#7c3aed)" };
    if (lc.includes("exam") || lc.includes("ssc") || lc.includes("gk")) return { emoji: "🎯", bg: "linear-gradient(135deg,#064e3b,#059669,#0d9488)" };
    if (lc.includes("bank") || lc.includes("ibps") || lc.includes("mock")) return { emoji: "🏦", bg: "linear-gradient(135deg,#0c4a6e,#0284c7,#4f46e5)" };
    return { emoji: "✍️", bg: "linear-gradient(135deg,#312e81,#6d28d9,#a21caf)" };
}

function estimateReadMins(htmlStr) {
    const plain = String(htmlStr || "").replace(/<[^>]*>?/gm, " ").trim();
    const words = plain ? plain.split(/\s+/).length : 600;
    return Math.max(2, Math.ceil(words / 200));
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
    const cutoff90 = getISTDateString(-90);
    const nowMs = Date.now();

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
                        { fieldFilter: { field: { fieldPath: "date" }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: cutoff90 } } },
                        { fieldFilter: { field: { fieldPath: "date" }, op: "LESS_THAN_OR_EQUAL", value: { stringValue: todayIst } } }
                    ]
                }
            }
        }),
        runFirestoreQuery({
            select: {
                fields: [
                    { fieldPath: "title" },
                    { fieldPath: "slug" },
                    { fieldPath: "category" },
                    { fieldPath: "image" },
                    { fieldPath: "content" },
                    { fieldPath: "createdAt" }
                ]
            },
            from: [{ collectionId: "blogs" }],
            limit: 12
        }),
        runFirestoreQuery({
            select: { fields: [{ fieldPath: "name" }, { fieldPath: "category" }, { fieldPath: "badge" }, { fieldPath: "note" }, { fieldPath: "image" }, { fieldPath: "link" }, { fieldPath: "featured" }] },
            from: [{ collectionId: "store_products" }],
            limit: 12
        })
    ]);

    // 1. Organize Daily Dates (Newest First, grouped by Month for Visible Month Bar)
    const dailyByDate = {};
    for (const item of dailyDocs) {
        const dt = String(item.date || "").trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dt)) continue;
        if (item.publishAt) {
            const pMs = Date.parse(item.publishAt);
            if (!isNaN(pMs) && pMs > nowMs) continue;
        }
        if (!dailyByDate[dt]) dailyByDate[dt] = { date: dt, items: [] };
        dailyByDate[dt].items.push(item);
    }

    const dailyList = Object.values(dailyByDate)
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((entry) => {
            const sortedItems = [...entry.items].sort((a, b) => (a.priority === "high" ? -1 : 1) - (b.priority === "high" ? -1 : 1));
            const top3 = sortedItems.slice(0, 3).map((x) => ({
                cat: stripEmojiAndMd(x.category || "News") || "News",
                text: stripEmojiAndMd(x.oneLiner || "")
            })).filter((x) => x.text);
            const cats = Array.from(new Set(sortedItems.map((x) => stripEmojiAndMd(x.category)).filter(Boolean)));
            const parts = parseDateParts(entry.date);
            return {
                date: entry.date,
                count: sortedItems.length,
                topHeadline: top3[0]?.text || `Exam-Verified Current Affairs & Quiz (${parts.display})`,
                top3,
                cats: cats.slice(0, 2),
                parts
            };
        });

    const latestDaily = dailyList[0] || null;
    const archiveDaily = dailyList.slice(1);
    const dailyMonthGroups = [];
    const dMap = {};
    for (const d of archiveDaily) {
        if (!dMap[d.parts.monthKey]) {
            dMap[d.parts.monthKey] = { key: d.parts.monthKey, short: d.parts.shortMonthKey, items: [] };
            dailyMonthGroups.push(dMap[d.parts.monthKey]);
        }
        dMap[d.parts.monthKey].items.push(d);
    }
    const defaultDailyMonthKey = dailyMonthGroups[0]?.key || "";
    const top3DailyMonths = dailyMonthGroups.slice(0, 3);
    const olderDailyMonths = dailyMonthGroups.slice(3);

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
    const recent3Weekly = weeklyDecks.slice(0, 3);
    const extraWeekly = weeklyDecks.slice(3);

    // Monthly Folders (All 12 Categories + Year Grouping for 12-24+ Months!)
    const monthlyFoldersMap = {};
    for (const m of monthlyDecks) {
        const key = m.folderName || "Recent Monthly Archive";
        if (!monthlyFoldersMap[key]) {
            monthlyFoldersMap[key] = {
                name: key,
                year: extractFolderYear(key),
                shortLabel: extractShortMonthLabel(key),
                decks: [],
                totalMcqs: 0,
                latestTs: 0,
                folderPdfEn: "",
                folderPdfHi: "",
                folderPdfLabel: "",
                hasPaid: false
            };
        }
        const f = monthlyFoldersMap[key];
        f.decks.push(m);
        f.totalMcqs += m.count;
        if (m.tsMs > f.latestTs) f.latestTs = m.tsMs;
        if (!f.folderPdfEn && m.folderPdfEn) f.folderPdfEn = m.folderPdfEn;
        if (!f.folderPdfHi && m.folderPdfHi) f.folderPdfHi = m.folderPdfHi;
        if (!f.folderPdfLabel && m.folderPdfLabel) f.folderPdfLabel = m.folderPdfLabel;
        if (m.isPaidBundle || isDirectCheckoutUrl(m.folderPdfEn)) f.hasPaid = true;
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

    const monthlyYears = Array.from(new Set(monthlyFolders.map((f) => f.year))).sort((a, b) => b.localeCompare(a));

    specialDecks.sort((a, b) => {
        const ca = parseCalendarSortScore(`${a.folderName} ${a.title} ${a.docId}`);
        const cb = parseCalendarSortScore(`${b.folderName} ${b.title} ${b.docId}`);
        return cb !== ca ? cb - ca : b.tsMs - a.tsMs;
    });
    const recent3Special = specialDecks.slice(0, 3);
    const extraSpecial = specialDecks.slice(3);

    const latestBlogs = [...blogDocs]
        .filter((b) => b.id && b.title)
        .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0))
        .slice(0, 3);

    const featuredGear = [...gearDocs]
        .filter((g) => g.name)
        .sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0))
        .slice(0, 3);

    // 3. Multi-Entity JSON-LD Schema
    const itemListElements = [];
    let pos = 1;
    for (const d of dailyList.slice(0, 10)) {
        itemListElements.push({ "@type": "ListItem", position: pos++, name: `Daily Current Affairs — ${d.parts.display}`, url: `${SITE_URL}/daily/${d.date}` });
    }
    for (const w of weeklyDecks.slice(0, 6)) {
        itemListElements.push({ "@type": "ListItem", position: pos++, name: w.title, url: `${SITE_URL}/topics/${encodeURIComponent(w.docId)}` });
    }
    for (const f of monthlyFolders.slice(0, 4)) {
        for (const dk of f.decks.slice(0, 12)) {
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
                name: "Current Affairs 2026–27 Master Archive — Daily, Weekly, 12-Category Monthly & Special | Stenogym",
                description: "Auto-updated Current Affairs archive for SSC CGL, CHSL, Stenographer, IBPS PO/Clerk, SBI & RRB NTPC. Daily digests, weekly drills, 12-category monthly folders, and special topic boosters 100% free.",
                url: `${SITE_URL}/current-affairs-archive`,
                inLanguage: ["en-IN", "hi-IN"],
                isPartOf: { "@type": "WebSite", name: "Stenogym", url: `${SITE_URL}/` },
                publisher: { "@type": "Organization", name: "Stenogym", url: `${SITE_URL}/`, logo: { "@type": "ImageObject", url: `${SITE_URL}/icon-512.png`, width: 512, height: 512 } }
            },
            { "@type": "ItemList", name: "Daily, Weekly, Monthly & Special Current Affairs Decks", numberOfItems: itemListElements.length, itemListElement: itemListElements },
            {
                "@type": "BreadcrumbList",
                itemListElement: [
                    { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
                    { "@type": "ListItem", position: 2, name: "Current Affairs Archive", item: `${SITE_URL}/current-affairs-archive` }
                ]
            },
            {
                "@type": "FAQPage",
                mainEntity: [
                    { "@type": "Question", name: "How often does the Stenogym Current Affairs 2026–27 Archive update?", acceptedAnswer: { "@type": "Answer", text: "Every morning at 6:00 AM IST automatically via Firestore REST API and Netlify Edge CDN caching." } },
                    { "@type": "Question", name: "What are the 12 categories inside each Monthly Current Affairs folder?", acceptedAnswer: { "@type": "Answer", text: "Banking & Economy, National Affairs, International Affairs, Appointments & Persons, Awards & Honours, Sports, Science & Tech, Defence & Exercises, Schemes & Committees, Reports & Indices, Books, Days & Obituaries, and State & Environment." } },
                    { "@type": "Question", name: "Are all online Current Affairs notes and quizzes completely free in English and Hindi?", acceptedAnswer: { "@type": "Answer", text: "Yes. Every online digest, 12-category monthly deck, interactive MCQ quiz, and flashcard set is 100% free in both English and Hindi." } },
                    { "@type": "Question", name: "How many months of Current Affairs should I revise for SSC CGL, Stenographer, IBPS & RRB?", acceptedAnswer: { "@type": "Answer", text: "Revising the last 6 to 8 months of Monthly Category Matrices plus Special Boosters covers over 85% of SSC and RRB questions; for IBPS/SBI PO Mains, focus deeply on the last 4 to 6 months of Banking & Economy." } }
                ]
            }
        ]
    });

    // 4. Component Renderers (Zero-Blank-Gap Tablet Cards!)
    const dailyStyles = [
        { border: "border-t-indigo-500", badge: "bg-indigo-600" },
        { border: "border-t-emerald-500", badge: "bg-emerald-600" },
        { border: "border-t-cyan-500", badge: "bg-cyan-600" },
        { border: "border-t-amber-500", badge: "bg-amber-500" },
        { border: "border-t-rose-500", badge: "bg-rose-600" },
        { border: "border-t-violet-500", badge: "bg-violet-600" }
    ];

    function renderDailyCard(d, idxInMonth, isDefaultMonth) {
        const st = dailyStyles[idxInMonth % dailyStyles.length];
        const isOverflow = idxInMonth >= 3;
        const hiddenCls = (!isDefaultMonth || isOverflow) ? "hidden" : "";
        const spanCls = idxInMonth === 2 ? "sm:col-span-2 lg:col-span-1" : "";
        const searchBlob = `${d.date} ${d.parts.display} ${d.parts.monthKey} ${d.topHeadline} ${d.cats.join(" ")}`.toLowerCase();
        return `
        <article class="searchable-item daily-month-card ${hiddenCls} ${spanCls} bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 border-t-4 ${st.border} shadow-xs hover:-translate-y-1 hover:shadow-lg hover:border-indigo-400 dark:hover:border-indigo-500 transition-all duration-200 flex flex-col justify-between overflow-hidden group" data-dmonth="${escapeHtml(d.parts.monthKey)}" data-didx="${idxInMonth}" data-search="${escapeHtml(searchBlob)}">
            <div class="p-4 sm:p-5">
                <div class="flex items-start justify-between gap-2 mb-3.5">
                    <div class="flex items-center gap-2.5">
                        <div class="px-2.5 py-1.5 rounded-xl ${st.badge} text-white text-center shadow-xs leading-none">
                            <div class="text-sm font-black">${escapeHtml(d.parts.day)}</div>
                            <div class="text-[9px] font-extrabold uppercase tracking-wider opacity-90 mt-0.5">${escapeHtml(d.parts.monthShort)}</div>
                        </div>
                        <span class="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold uppercase">${escapeHtml(d.parts.weekday)} · ${escapeHtml(d.parts.year)}</span>
                    </div>
                    <span class="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-black">${d.count} Cards · ${d.count} MCQs</span>
                </div>
                <h3 class="text-sm font-black text-slate-900 dark:text-white leading-snug line-clamp-2 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition">${escapeHtml(d.topHeadline)}</h3>
                ${d.cats.length ? `<div class="flex flex-wrap gap-1.5 mt-3">${d.cats.map((c) => {
                    const m = getMonthlyCategoryMeta(c);
                    return `<span class="px-2 py-0.5 rounded-md text-[10px] font-bold ${m.pill}">${m.icon} ${escapeHtml(c)}</span>`;
                }).join("")}</div>` : ""}
            </div>
            <div class="px-4 sm:px-5 py-3 bg-slate-50/90 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <a href="/daily/${d.date}" class="text-xs font-black text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 transition translation-el" data-en="📖 Read Notes &amp; Quiz →" data-hi="📖 नोट्स और क्विज़ →">📖 Read Notes &amp; Quiz →</a>
                <a href="/current-affairs.html?tab=daily&amp;date=${encodeURIComponent(d.date)}" class="px-3 py-1 rounded-lg bg-amber-100 dark:bg-amber-900/40 hover:bg-amber-200 dark:hover:bg-amber-900/70 text-amber-900 dark:text-amber-300 text-[11px] font-black transition translation-el" data-en="⚡ 3D Desk" data-hi="⚡ 3D डेस्क">⚡ 3D Desk</a>
            </div>
        </article>`;
    }

    function renderWeeklyCard(w, idx = 0, isTop3 = false) {
        const isQuiz = w.deckMode === "quiz_only";
        const spanCls = isTop3 && idx === 2 ? "sm:col-span-2 lg:col-span-1" : "";
        const searchBlob = `weekly ${w.title} ${w.docId}`.toLowerCase();
        return `
        <article class="searchable-item ${spanCls} bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 border-t-4 border-t-indigo-600 shadow-xs hover:-translate-y-1 hover:shadow-lg transition-all duration-200 flex flex-col justify-between overflow-hidden" data-search="${escapeHtml(searchBlob)}">
            <div class="p-5">
                <div class="flex items-center justify-between gap-2 mb-3">
                    <span class="px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase ${isQuiz ? "bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300" : "bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300"}">${isQuiz ? "⚡ Quiz-Only" : "📚 Study + Quiz"}</span>
                    <span class="text-xs font-black text-indigo-600 dark:text-indigo-400">${w.count} MCQs</span>
                </div>
                <h3 class="text-base font-black text-slate-900 dark:text-white leading-snug mb-1.5">${escapeHtml(w.title)}</h3>
                <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">High-yield weekly mixed MCQ drill compiled from verified Daily Current Affairs.</p>
            </div>
            <div class="px-5 py-3.5 bg-slate-50/90 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <a href="/topics/${encodeURIComponent(w.docId)}" class="text-xs font-black text-slate-700 dark:text-slate-200 hover:text-indigo-600 transition translation-el" data-en="📖 Read Notes →" data-hi="📖 नोट्स पढ़ें →">📖 Read Notes →</a>
                <a href="/current-affairs.html?topic=${encodeURIComponent(w.docId)}" class="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-black transition shadow-xs translation-el" data-en="⚡ Take Speed Drill" data-hi="⚡ स्पीड ड्रिल दें">⚡ Take Speed Drill</a>
            </div>
        </article>`;
    }

    function renderMonthlyPillarCard(f, idx) {
        const isLatest = idx === 0;
        const folderUrl = `/current-affairs.html?tab=monthly&folder=${encodeURIComponent(f.name)}`;
        const pdfUrl = sanitizeUrl(f.folderPdfEn || f.folderPdfHi) || "https://t.me/stenogym";
        const searchBlob = `monthly ${f.name} ${f.year} ${f.decks.map((d) => d.title).join(" ")}`.toLowerCase();
        return `
        <article class="searchable-item monthly-pillar-card ${isLatest ? "" : "hidden"} bg-white dark:bg-slate-900 rounded-3xl border-2 border-emerald-200/80 dark:border-emerald-900/60 shadow-sm hover:shadow-md transition overflow-hidden flex flex-col justify-between" data-mkey="${idx}" data-myear="${escapeHtml(f.year)}" data-search="${escapeHtml(searchBlob)}">
            <div>
                <div class="bg-emerald-50/90 dark:bg-emerald-950/50 border-b border-emerald-100 dark:border-emerald-900/60 p-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <div class="flex flex-wrap items-center gap-2 mb-1">
                            <span class="px-2.5 py-0.5 rounded-md bg-emerald-600 text-white text-[9px] font-black uppercase tracking-wider">${isLatest ? "LATEST MONTH" : "COMPLETE ARCHIVE"}</span>
                            <span class="text-xs font-bold text-emerald-800 dark:text-emerald-300">${f.decks.length} Categories · ${f.totalMcqs} Verified MCQs</span>
                        </div>
                        <h3 class="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">📁 ${escapeHtml(f.name)} Current Affairs</h3>
                    </div>
                    <a href="${escapeHtml(folderUrl)}" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-xs transition whitespace-nowrap translation-el" data-en="📂 Open Interactive Folder →" data-hi="📂 इंटरैक्टिव फ़ोल्डर खोलें →">📂 Open Interactive Folder →</a>
                </div>

                <div class="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    ${f.decks.map((dk) => {
                        const meta = getMonthlyCategoryMeta(dk.title);
                        return `
                        <a href="/topics/${encodeURIComponent(dk.docId)}" class="group flex items-center justify-between gap-2 px-3.5 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/50 text-xs font-bold text-slate-800 dark:text-slate-100 transition">
                            <span class="flex items-center gap-2 min-w-0">
                                <span class="text-base shrink-0">${meta.icon}</span>
                                <span class="truncate group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition">${escapeHtml(dk.title)}</span>
                            </span>
                            <span class="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 text-[10px] font-black shrink-0">${dk.count} Qs</span>
                        </a>`;
                    }).join("")}
                </div>
            </div>

            <div class="px-5 py-3.5 bg-slate-50/80 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <a href="${escapeHtml(folderUrl)}" class="text-xs font-black text-emerald-700 dark:text-emerald-400 hover:underline translation-el" data-en="⚡ Practice ${escapeHtml(f.name)} in 3D Flip &amp; Quiz Mode →" data-hi="⚡ ${escapeHtml(f.name)} क्विज़ मोड में अभ्यास करें →">⚡ Practice ${escapeHtml(f.name)} in 3D Flip &amp; Quiz Mode →</a>
                <a href="${escapeHtml(pdfUrl)}" target="_blank" rel="noopener noreferrer" class="px-3.5 py-1.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-slate-700 dark:text-slate-300 text-[11px] font-black transition">${escapeHtml(f.folderPdfLabel || "✈ Free Monthly PDF")}</a>
            </div>
        </article>`;
    }

    function renderSpecialCard(sp, idx = 0, isTop3 = false) {
        const vis = getSpecialVisual(sp.title, sp.folderName);
        const spanCls = isTop3 && idx === 2 ? "sm:col-span-2 lg:col-span-1" : "";
        const searchBlob = `special ${sp.folderName} ${sp.title} ${sp.docId}`.toLowerCase();
        return `
        <article class="searchable-item ${spanCls} bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs hover:-translate-y-1 hover:shadow-lg transition-all duration-200 overflow-hidden flex flex-col justify-between" data-search="${escapeHtml(searchBlob)}">
            <div>
                <div class="h-14 px-5 bg-gradient-to-r ${vis.grad} text-white flex items-center justify-between relative overflow-hidden">
                    <div class="absolute inset-0 dot-grid opacity-50"></div>
                    <div class="relative z-10 flex items-center gap-2 min-w-0">
                        <span class="w-8 h-8 rounded-xl bg-white/20 backdrop-blur border border-white/30 flex items-center justify-center text-base shrink-0">${vis.icon}</span>
                        <span class="text-[10px] font-black uppercase tracking-wider text-white/95 truncate">${escapeHtml(sp.folderName || "Special Booster")}</span>
                    </div>
                    <span class="relative z-10 px-2.5 py-0.5 rounded-full bg-black/25 backdrop-blur border border-white/20 text-[10px] font-black shrink-0">${sp.count} MCQs</span>
                </div>
                <div class="p-5">
                    <h3 class="text-base font-black text-slate-900 dark:text-white leading-snug">${escapeHtml(sp.title)}</h3>
                    <p class="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">Complete verified exam master list + rapid revision MCQs for SSC, IBPS &amp; RRB.</p>
                </div>
            </div>
            <div class="px-5 py-3.5 bg-slate-50/90 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <a href="/topics/${encodeURIComponent(sp.docId)}" class="text-xs font-black text-violet-700 dark:text-violet-400 hover:underline translation-el" data-en="📖 Study Booster →" data-hi="📖 बूस्टर पढ़ें →">📖 Study Booster →</a>
                <a href="/current-affairs.html?topic=${encodeURIComponent(sp.docId)}" class="px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-black transition translation-el" data-en="⚡ Rapid Quiz" data-hi="⚡ रैपिड क्विज़">⚡ Rapid Quiz</a>
            </div>
        </article>`;
    }

    // 5. Assemble Sections
    const spotlightHtml = latestDaily
        ? `
        <div class="searchable-item bg-white dark:bg-slate-900 rounded-3xl border border-indigo-200 dark:border-indigo-900/70 shadow-md overflow-hidden" data-search="${escapeHtml(`${latestDaily.date} ${latestDaily.parts.display} ${latestDaily.parts.monthKey} ${latestDaily.top3.map((x) => x.text).join(" ")}`).toLowerCase()}">
            <div class="bg-gradient-to-r from-indigo-950 via-indigo-900 to-slate-900 text-white p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div class="flex items-center gap-4">
                    <div class="w-16 h-16 rounded-2xl bg-white/10 border border-white/20 backdrop-blur flex flex-col items-center justify-center shrink-0 text-center">
                        <span class="text-[10px] font-black uppercase tracking-widest text-cyan-300">${escapeHtml(latestDaily.parts.monthShort)}</span>
                        <span class="text-2xl font-black leading-none text-white mt-0.5">${escapeHtml(latestDaily.parts.day)}</span>
                        <span class="text-[9px] font-bold text-indigo-200 mt-0.5 uppercase">${escapeHtml(latestDaily.parts.weekday)}</span>
                    </div>
                    <div class="space-y-1.5">
                        <div class="flex flex-wrap items-center gap-2">
                            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/50 text-rose-200 text-[10px] font-black uppercase tracking-wider">
                                <span class="w-1.5 h-1.5 rounded-full bg-rose-400 animate-ping"></span>
                                <span>LATEST • TODAY'S DIGEST</span>
                            </span>
                            <span class="px-2.5 py-0.5 rounded-full bg-white/10 text-cyan-200 text-[10px] font-bold">${latestDaily.count} Verified News &amp; MCQs</span>
                        </div>
                        <h3 class="text-lg sm:text-2xl font-black tracking-tight">${escapeHtml(latestDaily.parts.fullDisplay)} — Daily Current Affairs</h3>
                    </div>
                </div>
                <div class="flex flex-wrap gap-2.5 shrink-0">
                    <a href="/daily/${latestDaily.date}" class="px-4 py-2.5 rounded-xl bg-white hover:bg-indigo-50 text-indigo-950 font-black text-xs shadow-sm transition translation-el" data-en="📖 Read Full Digest →" data-hi="📖 पूरा डाइजेस्ट पढ़ें →">📖 Read Full Digest →</a>
                    <a href="/current-affairs.html?tab=daily&amp;date=${encodeURIComponent(latestDaily.date)}" class="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shadow-sm transition translation-el" data-en="⚡ Start Rapid Quiz" data-hi="⚡ रैपिड क्विज़ शुरू करें">⚡ Start Rapid Quiz</a>
                </div>
            </div>
            ${latestDaily.top3.length ? `<div class="p-5 sm:p-6 bg-slate-50/70 dark:bg-slate-900 grid grid-cols-1 md:grid-cols-3 gap-4">
                ${latestDaily.top3.map((h) => {
                    const m = getMonthlyCategoryMeta(h.cat);
                    return `<div class="p-3.5 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80">
                        <span class="inline-block px-2 py-0.5 rounded-md ${m.pill} text-[10px] font-black uppercase mb-1.5">${m.icon} ${escapeHtml(h.cat)}</span>
                        <p class="text-xs sm:text-sm text-slate-700 dark:text-slate-200 font-semibold leading-snug line-clamp-2">${escapeHtml(h.text)}</p>
                    </div>`;
                }).join("")}
            </div>` : ""}
        </div>`
        : "";

    const dailyMonthBarHtml = dailyMonthGroups.length > 0
        ? `<div class="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div class="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                ${top3DailyMonths.map((g, i) => `
                <button type="button" onclick="selectDailyMonth('${escapeHtml(g.key)}')" data-dmonth="${escapeHtml(g.key)}" class="dmonth-pill shrink-0 px-3.5 py-1.5 rounded-xl border text-xs font-black transition ${i === 0 ? "bg-indigo-600 text-white border-indigo-600 shadow-xs" : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400"}">
                    ${escapeHtml(g.key)} (${g.items.length})
                </button>`).join("")}
                ${olderDailyMonths.length > 0 ? `
                <select id="olderDailyMonthSelect" onchange="if(this.value) selectDailyMonth(this.value)" aria-label="Older Daily Months" class="shrink-0 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-black outline-none focus:border-indigo-500 cursor-pointer">
                    <option value="">📅 Older Months ▾</option>
                    ${olderDailyMonths.map((g) => `<option value="${escapeHtml(g.key)}">${escapeHtml(g.key)} (${g.items.length})</option>`).join("")}
                </select>` : ""}
            </div>
            <div class="flex items-center gap-2">
                <button type="button" id="btnToggleDailyOverflow" onclick="toggleDailyMonthExpand()" class="${(dailyMonthGroups[0]?.items.length || 0) > 3 ? "" : "hidden"} px-3.5 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-600 hover:text-white text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-black transition">
                    View All ${escapeHtml(dailyMonthGroups[0]?.short || "")} Dates (${dailyMonthGroups[0]?.items.length || 0}) ↓
                </button>
                <a href="/current-affairs.html?tab=daily" class="px-3 py-1.5 rounded-xl text-xs font-black text-slate-600 dark:text-slate-300 hover:text-indigo-600 transition whitespace-nowrap">Open Daily Desk →</a>
            </div>
           </div>`
        : "";

    const allDailyCardsGridHtml = dailyMonthGroups.length > 0
        ? `<div id="dailyCardsGrid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            ${dailyMonthGroups.map((g, gi) => g.items.map((d, di) => renderDailyCard(d, di, gi === 0)).join("")).join("")}
           </div>`
        : "";

    // Monthly Year Tabs + Month Selector Strip (Scales smoothly past 12–24+ months!)
    const monthlyArchiveBrowserHtml = monthlyFolders.length > 1
        ? `<div id="monthlyArchiveBrowser" class="hidden bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 rounded-2xl p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-[11px] font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-300 mr-1">Select Year:</span>
                    ${monthlyYears.map((yr, yi) => `
                    <button type="button" onclick="selectMonthlyYear('${escapeHtml(yr)}')" data-myear-tab="${escapeHtml(yr)}" class="myear-tab px-3 py-1 rounded-lg text-xs font-black transition ${yi === 0 ? "bg-emerald-600 text-white shadow-xs" : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-emerald-200 dark:border-slate-700 hover:border-emerald-500"}">
                        ${escapeHtml(yr)}
                    </button>`).join("")}
                </div>
                <span class="text-[11px] font-bold text-emerald-800/80 dark:text-emerald-300/80">${monthlyFolders.length} Total Months Indexed</span>
            </div>
            <div id="monthlySelectorStrip" class="flex items-center gap-1.5 flex-wrap">
                ${monthlyFolders.map((f, idx) => `
                <button type="button" onclick="selectMonthlyPillar(${idx})" data-mpill="${idx}" data-mpill-year="${escapeHtml(f.year)}" class="mpill-btn ${f.year === monthlyYears[0] ? "" : "hidden"} px-3 py-1.5 rounded-xl text-xs font-black transition ${idx === 0 ? "bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 shadow-xs" : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-emerald-500"}">
                    ${escapeHtml(f.shortLabel)} <span class="opacity-70 text-[10px]">(${f.decks.length})</span>
                </button>`).join("")}
            </div>
           </div>`
        : "";

    const extraWeeklyDrawerHtml = extraWeekly.length > 0
        ? `<div id="extraWeeklyWrap" class="hidden grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 pt-1">
            ${extraWeekly.map((w, i) => renderWeeklyCard(w, i, false)).join("")}
           </div>`
        : "";

    const extraSpecialDrawerHtml = extraSpecial.length > 0
        ? `<div id="extraSpecialWrap" class="hidden grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 pt-1">
            ${extraSpecial.map((s, i) => renderSpecialCard(s, i, false)).join("")}
           </div>`
        : "";

    const blogStripHtml = latestBlogs.length > 0
        ? `<div class="space-y-4">
            <div class="flex items-center justify-between gap-2">
                <h2 class="text-lg sm:text-xl font-black text-slate-900 dark:text-white translation-el" data-en="✍️ Latest Exam Strategy Guides" data-hi="✍️ नवीनतम परीक्षा रणनीति गाइड">✍️ Latest Exam Strategy Guides</h2>
                <a href="/blog.html" class="text-xs font-black text-indigo-600 dark:text-indigo-400 hover:underline translation-el" data-en="View All Guides →" data-hi="सभी गाइड देखें →">View All Guides →</a>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                ${latestBlogs.map((b, i) => {
                    const vis = getBlogVisual(b.category);
                    const spanCls = i === 2 ? "sm:col-span-2 lg:col-span-1" : "";
                    const imgUrl = sanitizeUrl(b.image);
                    const readMins = estimateReadMins(b.content);
                    return `
                    <a href="/blog/${encodeURIComponent((b.slug || "").trim() || b.id)}" class="${spanCls} bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs hover:-translate-y-1 hover:shadow-lg transition-all duration-200 overflow-hidden flex flex-col justify-between group">
                        <div class="h-36 relative overflow-hidden flex flex-col justify-between text-white" style="background:${vis.bg};">
                            ${imgUrl
                                ? `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(b.title)}" loading="lazy" onerror="this.remove();" class="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />`
                                : `<div class="absolute inset-0 dot-grid opacity-60"></div><div class="absolute -right-3 -bottom-4 text-7xl opacity-15 rotate-12 group-hover:scale-110 transition-transform">${vis.emoji}</div>`}
                            <div class="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-black/25 pointer-events-none"></div>
                            <div class="relative z-10 p-3.5 flex items-center justify-between gap-2">
                                <span class="px-2.5 py-0.5 rounded-full bg-black/45 backdrop-blur border border-white/20 text-[10px] font-black uppercase truncate">${escapeHtml(b.category || "Exam Guide")}</span>
                                <span class="px-2 py-0.5 rounded-full bg-black/45 backdrop-blur text-[10px] font-bold text-white/95 shrink-0">⏱ ${readMins} Min</span>
                            </div>
                            <div class="relative z-10 px-3.5 pb-3 flex items-center gap-2">
                                <span class="w-7 h-7 rounded-lg bg-white/20 backdrop-blur border border-white/30 flex items-center justify-center text-sm">${vis.emoji}</span>
                                <span class="text-[11px] font-extrabold text-white drop-shadow">Read Guide →</span>
                            </div>
                        </div>
                        <div class="p-4">
                            <h3 class="text-sm font-black text-slate-900 dark:text-white leading-snug group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition line-clamp-2">${escapeHtml(b.title)}</h3>
                        </div>
                    </a>`;
                }).join("")}
            </div>
           </div>`
        : "";

    const gearStripHtml = featuredGear.length > 0
        ? `<div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
            <div class="flex items-center justify-between gap-2">
                <div>
                    <h2 class="text-base sm:text-lg font-black text-slate-900 dark:text-white translation-el" data-en="🛒 Top Recommended Books &amp; Mock Passes" data-hi="🛒 शीर्ष अनुशंसित किताबें और मॉक पास">🛒 Top Recommended Books &amp; Mock Passes</h2>
                    <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 translation-el" data-en="Vetted by Stenogym Editorial Desk for SSC Steno, CGL &amp; IBPS." data-hi="SSC स्टेनो, CGL और IBPS के लिए स्टेनोजिम टीम द्वारा चुने गए।">Vetted by Stenogym Editorial Desk for SSC Steno, CGL &amp; IBPS.</p>
                </div>
                <a href="/gear.html" class="text-xs font-black text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap translation-el" data-en="Full Store →" data-hi="पूरा स्टोर →">Full Store →</a>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                ${featuredGear.map((g, i) => {
                    const isMock = /mock/i.test(g.category || "");
                    const spanCls = i === 2 ? "sm:col-span-2 lg:col-span-1" : "";
                    const linkUrl = sanitizeUrl(g.link) || "/gear.html";
                    const imgUrl = sanitizeUrl(g.image);
                    const code = extractCouponCode(g);
                    const cardTints = [
                        "bg-amber-50/55 dark:bg-amber-950/20 border-amber-200/90 dark:border-amber-800/70 hover:border-amber-400",
                        "bg-indigo-50/45 dark:bg-slate-800/60 border-indigo-200/80 dark:border-slate-700 hover:border-indigo-400",
                        "bg-emerald-50/45 dark:bg-slate-800/60 border-emerald-200/80 dark:border-slate-700 hover:border-emerald-400"
                    ];
                    const tintCls = isMock ? cardTints[0] : cardTints[i % cardTints.length];
                    const thumbBg = isMock ? "linear-gradient(135deg,#0f172a,#0e7490)" : (i === 2 ? "linear-gradient(135deg,#064e3b,#10b981)" : "linear-gradient(135deg,#581c4f,#9d174d)");
                    const fallbackThumb = `<div class="${imgUrl ? "hidden" : "flex"} w-full h-full flex-col items-center justify-center text-center p-1" style="background:${thumbBg};"><span class="text-[8px] font-black text-white/80">${isMock ? "PASS" : "BOOK"}</span><span class="text-base">${isMock ? "🎯" : "📘"}</span></div>`;
                    return `
                    <div class="${spanCls} p-4 rounded-2xl ${tintCls} border hover:shadow-md flex items-start gap-3.5 transition">
                        <div class="w-14 h-16 rounded-xl shrink-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 overflow-hidden flex items-center justify-center shadow-xs">
                            ${imgUrl ? `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(g.name)}" loading="lazy" onerror="this.classList.add('hidden');this.nextElementSibling.classList.remove('hidden');this.nextElementSibling.classList.add('flex');" class="w-full h-full object-contain p-1">${fallbackThumb}` : fallbackThumb}
                        </div>
                        <div class="min-w-0 flex-1">
                            <span class="inline-block text-[9px] font-black uppercase px-2 py-0.5 rounded ${isMock ? "bg-amber-400 text-slate-950" : "bg-rose-500 text-white"} mb-1">${escapeHtml(g.badge || (isMock ? "MOCK PASS" : "TOP PICK"))}</span>
                            <h3 class="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">${escapeHtml(g.name)}</h3>
                            ${g.note ? `<p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">${escapeHtml(g.note)}</p>` : ""}
                            <div class="mt-2.5 flex flex-wrap items-center gap-1.5">
                                ${code ? `<button type="button" onclick="copyHubCode('${escapeHtml(code)}')" class="px-2.5 py-1 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-dashed border-teal-400 text-teal-800 dark:text-teal-200 text-[10px] font-black hover:bg-teal-100 transition">📋 Copy: ${escapeHtml(code)}</button>` : ""}
                                <a href="${escapeHtml(linkUrl)}" target="_blank" rel="noopener noreferrer sponsored" class="px-3 py-1 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-indigo-600 text-white text-[10px] font-black transition">${isMock ? "Check Offer →" : "Check Price →"}</a>
                            </div>
                        </div>
                    </div>`;
                }).join("")}
            </div>
           </div>`
        : "";

    const html = `<!DOCTYPE html>
<html lang="en" class="light scroll-smooth">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Current Affairs 2026–27 Master Archive — Daily, Weekly, 12-Category Monthly &amp; Special | Stenogym</title>
    <meta name="description" content="Complete 2026–2027 Current Affairs Archive for SSC CGL, CHSL, Stenographer, IBPS PO/Clerk, SBI &amp; RRB NTPC. Daily digests, weekly drills, 12-category monthly folders, and special topic boosters 100% free." />
    <link rel="canonical" href="${SITE_URL}/current-affairs-archive" />
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <link rel="manifest" href="/manifest.json" />
    <link rel="icon" href="/favicon.ico" sizes="any">
    <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png">
    <link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png">
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
    <meta name="theme-color" content="#1e1b4b" />

    <meta property="og:site_name" content="Stenogym" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="Current Affairs 2026–27 Master Archive | Stenogym" />
    <meta property="og:description" content="100% Free Bilingual Current Affairs Archive: Daily digests, Weekly speed drills, 12-Category Monthly folders &amp; Special boosters." />
    <meta property="og:url" content="${SITE_URL}/current-affairs-archive" />
    <meta property="og:image" content="${SITE_URL}/og-banner.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:image" content="${SITE_URL}/og-banner.png" />
    <meta name="twitter:card" content="summary_large_image" />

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
    <script>
        tailwind.config = {
            darkMode: 'class',
            theme: { extend: { fontFamily: { sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'] } } }
        };
    </script>
    <script defer src="/site-config.js?v=1.1"></script>
    <script async src="https://www.googletagmanager.com/gtag/js?id=G-HH10S2KS46"></script>
    <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-HH10S2KS46');</script>
    <script type="application/ld+json">${schemaJson}</script>

    <style>
        body { font-family: 'Inter', system-ui, -apple-system, sans-serif; }
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        .dot-grid { background-image: radial-gradient(rgba(255, 255, 255, 0.14) 1px, transparent 1px); background-size: 16px 16px; }
        .section-anchor { scroll-margin-top: 8.5rem; }
        details summary::-webkit-details-marker { display: none; }
        details[open] .faq-chev { transform: rotate(180deg); }
        .jump-tab.active-jump { background-color: #4f46e5; color: #ffffff; border-color: #4f46e5; box-shadow: 0 4px 12px rgba(79, 70, 229, 0.25); }
        .dark .jump-tab.active-jump { background-color: #6366f1; border-color: #6366f1; }
        .ad-slot-wrapper { width: 100%; overflow: hidden; text-align: center; }
        .ad-slot-wrapper[data-ad-active="true"] { min-height: 100px; margin: 16px 0; padding: 8px 0; border-radius: 1rem; background: rgba(148,163,184,0.06); }
    </style>
</head>
<body class="bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 min-h-screen flex flex-col transition-colors duration-200">

    <!-- 1. MASTER STICKY NAVBAR -->
    <nav class="sticky top-0 z-50 bg-indigo-950 dark:bg-slate-950 border-b border-white/10 dark:border-slate-800 shadow-md h-16">
        <div class="max-w-7xl mx-auto px-4 md:px-6 h-full flex items-center justify-between text-white">
            <a href="/index.html" class="flex items-center gap-2 font-black tracking-wider text-lg md:text-2xl uppercase">
                <span class="text-yellow-400">✏️</span> STENOGYM
            </a>
            <div class="hidden lg:flex items-center gap-5 font-semibold text-sm">
                <div class="flex items-center gap-2 mr-1">
                    <button id="themeToggleBtn" type="button" onclick="toggleTheme()" aria-label="Toggle Dark Mode" class="p-2 rounded-xl bg-slate-900 border border-slate-700 text-amber-300 hover:text-white transition"><span id="themeIcon">🌙</span></button>
                    <div class="flex items-center bg-slate-900 border border-slate-700 rounded-xl p-1 text-xs font-bold">
                        <button id="btnLangEn" type="button" onclick="setLanguage('en')" class="px-2.5 py-1 rounded-lg bg-indigo-600 text-white transition">EN</button>
                        <button id="btnLangHi" type="button" onclick="setLanguage('hi')" class="px-2.5 py-1 rounded-lg text-slate-400 hover:text-white transition">हिन्दी</button>
                    </div>
                </div>
                <a href="/index.html" class="text-slate-300 hover:text-white transition font-bold translation-el" data-en="Home" data-hi="होम">Home</a>
                <a href="/current-affairs.html" class="text-slate-300 hover:text-white transition font-bold translation-el" data-en="Current Affairs" data-hi="करंट अफेयर्स">Current Affairs</a>
                <a href="/current-affairs-archive" class="text-cyan-300 font-black transition translation-el" data-en="Archive" data-hi="आर्काइव">Archive</a>
                <a href="/gk.html" class="text-slate-300 hover:text-white transition font-bold translation-el" data-en="Static GK" data-hi="स्टेटिक GK">Static GK</a>
                <a href="/app.html" class="text-slate-300 hover:text-white transition font-bold translation-el" data-en="Steno Room" data-hi="स्टेनो रूम">Steno Room</a>
                <a href="/blog.html" class="text-slate-300 hover:text-white transition font-bold translation-el" data-en="Blog" data-hi="ब्लॉग">Blog</a>
                <a href="/gear.html" class="text-amber-300 hover:text-amber-200 transition font-bold translation-el" data-en="🛒 Books &amp; Gear" data-hi="🛒 पुस्तकें और गियर">🛒 Books &amp; Gear</a>
            </div>
            <div class="flex items-center gap-2 lg:hidden">
                <div class="flex items-center bg-slate-900 border border-slate-700 rounded-xl p-0.5 text-xs font-bold">
                    <button id="btnLangEnMob" type="button" onclick="setLanguage('en')" class="px-2 py-1 rounded-lg bg-indigo-600 text-white">EN</button>
                    <button id="btnLangHiMob" type="button" onclick="setLanguage('hi')" class="px-2 py-1 rounded-lg text-slate-400">HI</button>
                </div>
                <button id="mobileThemeToggleBtn" type="button" onclick="toggleTheme()" class="text-lg text-amber-300 p-1.5">🌙</button>
                <button id="mobileMenuBtn" type="button" onclick="toggleMobileMenu()" class="text-white text-2xl p-1">☰</button>
            </div>
        </div>
        <div id="mobileMenu" class="hidden lg:hidden bg-indigo-900 dark:bg-slate-900 border-b border-indigo-800 shadow-xl px-5 py-4 space-y-3 text-sm font-bold">
            <a href="/index.html" class="block text-slate-200">🏠 Home</a>
            <a href="/current-affairs.html" class="block text-slate-200">🗞️ Interactive CA Desk</a>
            <a href="/current-affairs-archive" class="block text-cyan-300 font-black">📚 2026 Master Archive</a>
            <a href="/gk.html" class="block text-slate-200">📖 Static GK Vault</a>
            <a href="/app.html" class="block text-slate-200">🎧 Steno Room</a>
            <a href="/blog.html" class="block text-slate-200">✍️ Blog &amp; Guides</a>
            <a href="/gear.html" class="block text-amber-300">🛒 Books &amp; Gear</a>
        </div>
    </nav>

    <!-- 2. COMPACT, COLORFUL HERO BANNER -->
    <header id="top" class="relative bg-gradient-to-br from-indigo-950 via-indigo-900 to-slate-900 dark:from-slate-950 dark:via-indigo-950 dark:to-slate-900 text-white py-5 md:py-7 px-4 md:px-6 border-b border-indigo-500/30 overflow-hidden">
        <div class="absolute inset-0 dot-grid opacity-50 pointer-events-none"></div>
        <div class="absolute -top-16 right-10 w-72 h-72 bg-cyan-400/15 rounded-full blur-3xl pointer-events-none"></div>
        <div class="absolute -bottom-16 left-10 w-72 h-72 bg-indigo-500/15 rounded-full blur-3xl pointer-events-none"></div>

        <div class="max-w-7xl mx-auto relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div class="space-y-2 max-w-2xl">
                <div class="inline-flex items-center gap-2 px-3 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[11px] font-black tracking-wide">
                    <span class="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                    <span class="translation-el" data-en="Auto-Synced Live • PIB &amp; RBI Verified" data-hi="ऑटो-सिंक लाइव • PIB और RBI प्रमाणित">Auto-Synced Live • PIB &amp; RBI Verified</span>
                </div>
                <h1 class="text-2xl sm:text-3xl md:text-4xl font-black tracking-tight leading-tight translation-el" data-en="Current Affairs 2026–27 Master Archive" data-hi="करंट अफेयर्स 2026–27 मास्टर आर्काइव">Current Affairs 2026–27 Master Archive</h1>
                <p class="text-xs sm:text-sm text-indigo-200/90 leading-snug translation-el" data-en="Daily news digests, weekly drills, 12-category monthly folders &amp; topic boosters — 100% free." data-hi="दैनिक समाचार डाइजेस्ट, साप्ताहिक ड्रिल, 12-श्रेणी मासिक फ़ोल्डर और विषय बूस्टर — 100% मुफ़्त।">Daily news digests, weekly drills, 12-category monthly folders &amp; topic boosters — 100% free.</p>
            </div>

            <div class="w-full lg:w-[460px] shrink-0 space-y-2.5">
                <div class="relative">
                    <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-indigo-200 text-sm pointer-events-none">🔍</span>
                    <input id="hubSearchInput" type="text" oninput="handleHubSearch(this.value)" placeholder="Search any date, month, or topic (e.g., Awards, RBI, Nov)..." class="w-full pl-10 pr-24 py-2.5 rounded-xl bg-white/10 border border-white/25 text-white placeholder-indigo-200/80 text-xs sm:text-sm font-medium focus:outline-none focus:bg-white/15 focus:border-cyan-300 transition shadow-inner" />
                    <div class="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                        <span id="searchMatchBadge" class="hidden px-2 py-0.5 rounded-md bg-emerald-400 text-slate-950 text-[10px] font-black">0 found</span>
                        <button id="clearSearchBtn" type="button" onclick="clearHubSearch()" class="hidden px-1.5 py-0.5 rounded-md bg-white/15 hover:bg-white/25 text-white text-xs font-bold" aria-label="Clear search">✕</button>
                    </div>
                </div>
                <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-indigo-100/95">
                    <span class="px-2 py-0.5 rounded-lg bg-white/10 border border-white/15">📅 ${dailyList.length} Daily Sets</span>
                    <span class="text-indigo-400">·</span>
                    <span class="px-2 py-0.5 rounded-lg bg-white/10 border border-white/15">⚡ ${weeklyDecks.length} Weekly Drills</span>
                    <span class="text-indigo-400">·</span>
                    <span class="px-2 py-0.5 rounded-lg bg-white/10 border border-white/15">📁 ${monthlyFolders.length} Months</span>
                    <span class="text-indigo-400">·</span>
                    <span class="px-2 py-0.5 rounded-lg bg-white/10 border border-white/15">🎯 ${specialDecks.length} Specials</span>
                </div>
            </div>
        </div>
    </header>

    <!-- 3. STICKY 4-SECTION JUMP BAR (4-COL UNCLIPPED GRID ON MOBILE!) -->
    <div class="sticky top-16 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 shadow-xs">
        <div class="max-w-7xl mx-auto px-3 sm:px-4 md:px-6 py-2 flex items-center justify-between gap-3">
            <div class="grid grid-cols-4 sm:flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
                <a href="#sec-daily" data-jump="sec-daily" class="jump-tab active-jump text-center px-1.5 sm:px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] sm:text-xs font-black transition truncate"><span class="sm:hidden">📅 Daily</span><span class="hidden sm:inline translation-el" data-en="📅 Daily CA" data-hi="📅 दैनिक CA">📅 Daily CA</span></a>
                <a href="#sec-weekly" data-jump="sec-weekly" class="jump-tab text-center px-1.5 sm:px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-indigo-400 text-[11px] sm:text-xs font-black transition truncate"><span class="sm:hidden">⚡ Weekly</span><span class="hidden sm:inline translation-el" data-en="⚡ Weekly Drills" data-hi="⚡ साप्ताहिक ड्रिल">⚡ Weekly Drills</span></a>
                <a href="#sec-monthly" data-jump="sec-monthly" class="jump-tab text-center px-1.5 sm:px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-emerald-400 text-[11px] sm:text-xs font-black transition truncate"><span class="sm:hidden">📁 Monthly</span><span class="hidden sm:inline translation-el" data-en="📁 Monthly Matrix" data-hi="📁 मासिक मैट्रिक्स">📁 Monthly Matrix</span></a>
                <a href="#sec-special" data-jump="sec-special" class="jump-tab text-center px-1.5 sm:px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-violet-400 text-[11px] sm:text-xs font-black transition truncate"><span class="sm:hidden">🎯 Special</span><span class="hidden sm:inline translation-el" data-en="🎯 Special Boosters" data-hi="🎯 विशेष बूस्टर">🎯 Special Boosters</span></a>
            </div>
            <a href="/current-affairs.html" class="hidden md:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black shadow-xs transition shrink-0 translation-el" data-en="⚡ Interactive Quiz Desk →" data-hi="⚡ इंटरैक्टिव क्विज़ डेस्क →">⚡ Interactive Quiz Desk →</a>
        </div>
    </div>

    <!-- MAIN CONTENT -->
    <main class="flex-grow max-w-7xl mx-auto w-full px-4 md:px-6 py-8 md:py-10 space-y-14">

        <div id="globalEmptyState" class="hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-10 text-center max-w-md mx-auto shadow-sm">
            <div class="text-4xl mb-3">🔍</div>
            <h3 class="text-lg font-black text-slate-900 dark:text-white">No matching archive items found</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">Try searching for "RBI", "Awards", "November", or "Sports".</p>
            <button type="button" onclick="clearHubSearch()" class="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black transition">Reset Search</button>
        </div>

        <div class="ad-slot-wrapper" data-ad-slot="hub-top" data-ad-active="false"></div>

        <!-- SECTION 1: DAILY CURRENT AFFAIRS (SPOTLIGHT + VISIBLE MONTH BAR + 3 RECENT CARDS) -->
        <section id="sec-daily" class="section-anchor space-y-5">
            <div class="flex flex-wrap items-end justify-between gap-2 pb-2.5 border-b-2 border-indigo-100 dark:border-slate-800">
                <div>
                    <span class="text-[11px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400 translation-el" data-en="Updated Sharp at 6:00 AM IST" data-hi="सुबह 6:00 बजे अपडेट">Updated Sharp at 6:00 AM IST</span>
                    <h2 class="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight translation-el" data-en="📅 Daily Current Affairs 2026–27" data-hi="📅 दैनिक करंट अफेयर्स 2026–27">📅 Daily Current Affairs 2026–27</h2>
                </div>
                <span class="text-xs font-bold text-slate-500 dark:text-slate-400">${dailyList.length} Indexed Daily Digests</span>
            </div>

            ${spotlightHtml}
            ${dailyMonthBarHtml}
            ${allDailyCardsGridHtml}
        </section>

        <!-- SECTION 2: WEEKLY SPEED DRILLS (RECENT 3 + VIEW ALL) -->
        <section id="sec-weekly" class="section-anchor space-y-5">
            <div class="flex flex-wrap items-end justify-between gap-3 pb-2.5 border-b-2 border-indigo-100 dark:border-slate-800">
                <div>
                    <span class="text-[11px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400 translation-el" data-en="Sunday Rapid Revision • Calendar Sorted" data-hi="रविवार रैपिड रिवीजन • क्रमबद्ध">Sunday Rapid Revision • Calendar Sorted</span>
                    <h2 class="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight translation-el" data-en="⚡ Weekly Current Affairs Speed Drills" data-hi="⚡ साप्ताहिक करंट अफेयर्स स्पीड ड्रिल">⚡ Weekly Current Affairs Speed Drills</h2>
                </div>
                <div class="flex items-center gap-2">
                    ${extraWeekly.length > 0 ? `<button type="button" id="btnToggleExtraWeekly" onclick="toggleSectionDrawer('extraWeeklyWrap', this, 'View All Weekly (${weeklyDecks.length}) ↓', 'Show Less ↑')" class="px-3.5 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-600 hover:text-white text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-black transition">View All Weekly (${weeklyDecks.length}) ↓</button>` : ""}
                    <a href="/current-affairs.html?tab=weekly" class="px-3 py-1.5 rounded-xl text-xs font-black text-slate-600 dark:text-slate-300 hover:text-indigo-600 transition">Open Weekly Shelf →</a>
                </div>
            </div>

            ${recent3Weekly.length > 0
                ? `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">${recent3Weekly.map((w, i) => renderWeeklyCard(w, i, true)).join("")}</div>`
                : `<div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-sm text-slate-500">Weekly Sunday Speed Drills appear here automatically once published.</div>`}
            ${extraWeeklyDrawerHtml}
        </section>

        <!-- SECTION 3: MONTHLY MEGA ARCHIVE MATRIX (LATEST 1 MONTH + YEAR/MONTH SCALER FOR 12-24+ MONTHS) -->
        <section id="sec-monthly" class="section-anchor space-y-5">
            <div class="flex flex-wrap items-end justify-between gap-3 pb-2.5 border-b-2 border-emerald-200 dark:border-emerald-900/70">
                <div>
                    <span class="text-[11px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400 translation-el" data-en="1-Click Access • 12 Categories in 3 Columns" data-hi="1-क्लिक एक्सेस • 3 कॉलम में 12 श्रेणियाँ">1-Click Access • 12 Categories in 3 Columns</span>
                    <h2 class="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight translation-el" data-en="📁 Monthly Mega Archive Matrix 2026–27" data-hi="📁 मासिक मेगा आर्काइव मैट्रिक्स 2026–27">📁 Monthly Mega Archive Matrix 2026–27</h2>
                </div>
                <div class="flex items-center gap-2">
                    ${monthlyFolders.length > 1 ? `<button type="button" id="btnToggleMonthlyBrowser" onclick="toggleMonthlyBrowser(this)" class="px-3.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-600 hover:text-white text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-black transition">View All Months (${monthlyFolders.length}) ↓</button>` : ""}
                    <a href="/current-affairs.html?tab=monthly" class="px-3 py-1.5 rounded-xl text-xs font-black text-emerald-700 dark:text-emerald-400 hover:underline transition">Open Monthly Folders →</a>
                </div>
            </div>

            ${monthlyArchiveBrowserHtml}

            <div id="monthlyPillarsStack" class="space-y-6">
                ${monthlyFolders.length > 0
                    ? monthlyFolders.map((f, idx) => renderMonthlyPillarCard(f, idx)).join("")
                    : `<div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-sm text-slate-500">12-Category Monthly Current Affairs folders appear here automatically.</div>`}
            </div>
        </section>

        <div class="ad-slot-wrapper" data-ad-slot="hub-mid" data-ad-active="false"></div>

        <!-- SECTION 4: SPECIAL CATEGORY BOOSTERS (RECENT 3 + VIEW ALL) -->
        <section id="sec-special" class="section-anchor space-y-5">
            <div class="flex flex-wrap items-end justify-between gap-3 pb-2.5 border-b-2 border-violet-200 dark:border-violet-900/70">
                <div>
                    <span class="text-[11px] font-black uppercase tracking-widest text-violet-600 dark:text-violet-400 translation-el" data-en="High-Yield Exam Topic Packs" data-hi="हाई-यील्ड परीक्षा टॉपिक पैक">High-Yield Exam Topic Packs</span>
                    <h2 class="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight translation-el" data-en="🎯 Special Category Boosters 2026–27" data-hi="🎯 विशेष श्रेणी बूस्टर 2026–27">🎯 Special Category Boosters 2026–27</h2>
                </div>
                <div class="flex items-center gap-2">
                    ${extraSpecial.length > 0 ? `<button type="button" id="btnToggleExtraSpecial" onclick="toggleSectionDrawer('extraSpecialWrap', this, 'View All Specials (${specialDecks.length}) ↓', 'Show Less ↑')" class="px-3.5 py-1.5 rounded-xl bg-violet-50 dark:bg-violet-950/60 hover:bg-violet-600 hover:text-white text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800 text-xs font-black transition">View All Specials (${specialDecks.length}) ↓</button>` : ""}
                    <a href="/current-affairs.html?tab=special" class="px-3 py-1.5 rounded-xl text-xs font-black text-violet-700 dark:text-violet-400 hover:underline transition">Open Special Shelf →</a>
                </div>
            </div>

            ${recent3Special.length > 0
                ? `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">${recent3Special.map((s, i) => renderSpecialCard(s, i, true)).join("")}</div>`
                : `<div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-sm text-slate-500">Special Topic Boosters appear here automatically.</div>`}
            ${extraSpecialDrawerHtml}
        </section>

        <!-- SECTION 5: CROSS-SITE AUTHORITY + BOOKS & MOCKS + FAQ -->
        <section id="sec-authority" class="space-y-12 pt-6 border-t border-slate-200 dark:border-slate-800">
            ${blogStripHtml}
            ${gearStripHtml}

            <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-7 shadow-xs space-y-4">
                <div>
                    <span class="text-[10px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400">Aspirant Guide</span>
                    <h2 class="text-lg sm:text-xl font-black text-slate-900 dark:text-white mt-0.5 translation-el" data-en="❓ Frequently Asked Questions — Current Affairs 2026–27" data-hi="❓ अक्सर पूछे जाने वाले प्रश्न — करंट अफेयर्स 2026–27">❓ Frequently Asked Questions — Current Affairs 2026–27</h2>
                </div>
                <div class="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
                    <details class="py-3.5 group" open>
                        <summary class="flex items-center justify-between gap-3 cursor-pointer list-none font-bold text-slate-900 dark:text-white">
                            <span>How often does the Stenogym Current Affairs 2026–27 Archive update?</span>
                            <span class="faq-chev text-indigo-500 text-xs transition-transform duration-200 shrink-0">▼</span>
                        </summary>
                        <p class="text-slate-600 dark:text-slate-400 mt-2 leading-relaxed pr-6">Every morning at 6:00 AM IST automatically. Whenever a new Daily Digest, Weekly Speed Drill, Monthly 12-Category Deck, or Special Booster is published, this Master Archive refreshes automatically.</p>
                    </details>
                    <details class="py-3.5 group">
                        <summary class="flex items-center justify-between gap-3 cursor-pointer list-none font-bold text-slate-900 dark:text-white">
                            <span>What are the 12 categories inside each Monthly Current Affairs folder?</span>
                            <span class="faq-chev text-indigo-500 text-xs transition-transform duration-200 shrink-0">▼</span>
                        </summary>
                        <p class="text-slate-600 dark:text-slate-400 mt-2 leading-relaxed pr-6">Each Monthly Pillar organizes news into 12 focused decks: Banking &amp; Economy, National Affairs, International Affairs, Appointments &amp; Persons, Awards &amp; Honours, Sports, Science &amp; Tech, Defence &amp; Exercises, Schemes &amp; Committees, Reports &amp; Indices, Books, Days &amp; Obituaries, and State &amp; Environment.</p>
                    </details>
                    <details class="py-3.5 group">
                        <summary class="flex items-center justify-between gap-3 cursor-pointer list-none font-bold text-slate-900 dark:text-white">
                            <span>Are all online notes, flashcards, and quizzes free in English and Hindi?</span>
                            <span class="faq-chev text-indigo-500 text-xs transition-transform duration-200 shrink-0">▼</span>
                        </summary>
                        <p class="text-slate-600 dark:text-slate-400 mt-2 leading-relaxed pr-6">Yes! Every online Current Affairs digest, interactive MCQ quiz, Static GK sheet, and Steno Room dictation is 100% free in both English and Hindi, and daily PDFs are shared free on <a href="https://t.me/stenogym" target="_blank" rel="noopener noreferrer" class="text-indigo-600 dark:text-indigo-400 font-bold underline">t.me/stenogym</a>.</p>
                    </details>
                    <details class="py-3.5 group">
                        <summary class="flex items-center justify-between gap-3 cursor-pointer list-none font-bold text-slate-900 dark:text-white">
                            <span>How many months of Current Affairs are required for SSC CGL, Stenographer, IBPS &amp; RRB?</span>
                            <span class="faq-chev text-indigo-500 text-xs transition-transform duration-200 shrink-0">▼</span>
                        </summary>
                        <p class="text-slate-600 dark:text-slate-400 mt-2 leading-relaxed pr-6">For SSC CGL, CHSL, Stenographer, and RRB NTPC, revising the last 6 to 8 months covers over 85% of exam questions. For IBPS/SBI PO Mains, focus deeply on the last 4 to 6 months of Banking &amp; Economy.</p>
                    </details>
                </div>
            </div>
        </section>
    </main>

    <!-- 4-COLUMN DARK FOOTER -->
    <footer class="bg-slate-900 text-slate-300 pt-14 pb-8 border-t-4 border-indigo-600 mt-auto text-sm">
        <div class="max-w-7xl mx-auto px-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">
            <div class="space-y-3">
                <a href="/index.html" class="flex items-center gap-2 font-black tracking-wider text-xl text-white"><span class="text-yellow-400">✏️</span> STENOGYM</a>
                <p class="text-xs text-slate-400 leading-relaxed">India's 100% free AI-powered exam ecosystem for SSC Stenographer, CGL, IBPS Banking &amp; RRB aspirants.</p>
            </div>
            <div>
                <h4 class="text-white font-bold uppercase tracking-wider text-xs mb-4">The Platform</h4>
                <ul class="space-y-2 text-xs text-slate-400">
                    <li><a href="/app.html" class="hover:text-cyan-400 transition">Steno Practice Room</a></li>
                    <li><a href="/generator.html" class="hover:text-cyan-400 transition">AI Dictation Studio</a></li>
                    <li><a href="/scanner.html" class="hover:text-cyan-400 transition">Live Document Scanner</a></li>
                </ul>
            </div>
            <div>
                <h4 class="text-white font-bold uppercase tracking-wider text-xs mb-4">Resources</h4>
                <ul class="space-y-2 text-xs text-slate-400">
                    <li><a href="/current-affairs-archive" class="text-cyan-400 font-bold">2026–27 CA Master Archive</a></li>
                    <li><a href="/current-affairs.html" class="hover:text-cyan-400 transition">Interactive CA Desk</a></li>
                    <li><a href="/blog.html" class="hover:text-cyan-400 transition">Exam Strategy Blog</a></li>
                    <li><a href="/gear.html" class="hover:text-amber-300 transition">Books &amp; Mock Passes</a></li>
                </ul>
            </div>
            <div>
                <h4 class="text-white font-bold uppercase tracking-wider text-xs mb-4">Company &amp; Legal</h4>
                <ul class="space-y-2 text-xs text-slate-400">
                    <li><a href="/about.html" class="hover:text-cyan-400 transition">About Us</a></li>
                    <li><a href="/privacy.html" class="hover:text-cyan-400 transition">Privacy Policy</a></li>
                    <li><a href="/sitemap.xml" class="hover:text-cyan-400 transition">XML Sitemap</a></li>
                </ul>
            </div>
        </div>
        <div class="max-w-7xl mx-auto px-6 mt-10 pt-6 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
            <div>&copy; 2026 Stenogym. All rights reserved.</div>
            <div>Reader-supported. Affiliate links incur zero extra cost to you.</div>
        </div>
    </footer>

    <!-- TOAST -->
    <div id="copyToast" class="hidden fixed bottom-5 left-1/2 -translate-x-1/2 z-[80] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-black shadow-xl items-center gap-2">
        <span>✅</span>
        <span id="copyToastText">Copied!</span>
    </div>

    <script>
        // Theme
        function syncTheme() {
            const dark = document.documentElement.classList.contains('dark');
            const ic = dark ? '☀️' : '🌙';
            const t1 = document.getElementById('themeIcon');
            const t2 = document.getElementById('mobileThemeToggleBtn');
            if (t1) t1.textContent = ic;
            if (t2) t2.textContent = ic;
        }
        syncTheme();
        window.toggleTheme = function() {
            document.documentElement.classList.toggle('dark');
            localStorage.setItem('theme', document.documentElement.classList.contains('dark') ? 'dark' : 'light');
            syncTheme();
        };
        window.toggleMobileMenu = function() {
            document.getElementById('mobileMenu')?.classList.toggle('hidden');
        };

        // Bilingual UI Switcher
        let currentLang = localStorage.getItem('preferredLang') || 'en';
        window.setLanguage = function(lang) {
            currentLang = lang === 'hi' ? 'hi' : 'en';
            localStorage.setItem('preferredLang', currentLang);
            const enBtns = [document.getElementById('btnLangEn'), document.getElementById('btnLangEnMob')];
            const hiBtns = [document.getElementById('btnLangHi'), document.getElementById('btnLangHiMob')];
            if (currentLang === 'en') {
                enBtns.forEach(b => { if (b) b.className = 'px-2.5 py-1 rounded-lg bg-indigo-600 text-white transition'; });
                hiBtns.forEach(b => { if (b) b.className = 'px-2.5 py-1 rounded-lg text-slate-400 hover:text-white transition'; });
            } else {
                hiBtns.forEach(b => { if (b) b.className = 'px-2.5 py-1 rounded-lg bg-indigo-600 text-white transition'; });
                enBtns.forEach(b => { if (b) b.className = 'px-2.5 py-1 rounded-lg text-slate-400 hover:text-white transition'; });
            }
            document.querySelectorAll('.translation-el').forEach(el => {
                const txt = currentLang === 'hi' ? el.getAttribute('data-hi') : el.getAttribute('data-en');
                if (txt) el.innerHTML = txt;
            });
            const s = document.getElementById('hubSearchInput');
            if (s) s.placeholder = currentLang === 'hi' ? 'कोई भी तिथि, महीना या विषय खोजें (जैसे Awards, RBI, Nov)...' : 'Search any date, month, or topic (e.g., Awards, RBI, Nov)...';
        };
        if (currentLang === 'hi') setLanguage('hi');

        // Daily Month Switcher + Expand/Collapse Selected Month
        let activeDailyMonth = ${JSON.stringify(defaultDailyMonthKey)};
        let dailyMonthExpanded = false;

        function applyDailyMonthView() {
            const cards = document.querySelectorAll('.daily-month-card');
            let totalInMonth = 0;
            cards.forEach(c => {
                const isMatch = c.getAttribute('data-dmonth') === activeDailyMonth;
                const idx = parseInt(c.getAttribute('data-didx') || '0', 10);
                if (isMatch) totalInMonth++;
                const show = isMatch && (dailyMonthExpanded || idx < 3);
                c.classList.toggle('hidden', !show);
            });
            const btn = document.getElementById('btnToggleDailyOverflow');
            if (btn) {
                if (totalInMonth <= 3) {
                    btn.classList.add('hidden');
                } else {
                    btn.classList.remove('hidden');
                    const shortM = activeDailyMonth.split(' ')[0].slice(0, 3);
                    btn.textContent = dailyMonthExpanded ? 'Show Recent 3 ↑' : ('View All ' + shortM + ' Dates (' + totalInMonth + ') ↓');
                }
            }
        }

        window.selectDailyMonth = function(mk) {
            activeDailyMonth = mk;
            dailyMonthExpanded = false;
            document.querySelectorAll('.dmonth-pill').forEach(b => {
                const act = b.getAttribute('data-dmonth') === mk;
                b.className = act
                    ? 'dmonth-pill shrink-0 px-3.5 py-1.5 rounded-xl border text-xs font-black transition bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'dmonth-pill shrink-0 px-3.5 py-1.5 rounded-xl border text-xs font-black transition bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400';
            });
            const sel = document.getElementById('olderDailyMonthSelect');
            if (sel && sel.value !== mk) sel.value = '';
            applyDailyMonthView();
        };

        window.toggleDailyMonthExpand = function() {
            dailyMonthExpanded = !dailyMonthExpanded;
            applyDailyMonthView();
        };

        // Monthly Year Tabs + Month Selector Browser (Scales past 12+ months cleanly!)
        let activeMonthlyIdx = 0;
        let monthlyBrowserOpen = false;

        window.toggleMonthlyBrowser = function(btn) {
            const box = document.getElementById('monthlyArchiveBrowser');
            if (!box) return;
            monthlyBrowserOpen = !box.classList.toggle('hidden');
            btn.textContent = monthlyBrowserOpen ? 'Hide Month Picker ↑' : 'View All Months (${monthlyFolders.length}) ↓';
        };

        window.selectMonthlyYear = function(yr) {
            document.querySelectorAll('.myear-tab').forEach(b => {
                const act = b.getAttribute('data-myear-tab') === yr;
                b.className = act
                    ? 'myear-tab px-3 py-1 rounded-lg text-xs font-black transition bg-emerald-600 text-white shadow-xs'
                    : 'myear-tab px-3 py-1 rounded-lg text-xs font-black transition bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-emerald-200 dark:border-slate-700 hover:border-emerald-500';
            });
            let firstIdx = null;
            document.querySelectorAll('.mpill-btn').forEach(b => {
                const match = b.getAttribute('data-mpill-year') === yr;
                b.classList.toggle('hidden', !match);
                if (match && firstIdx === null) firstIdx = parseInt(b.getAttribute('data-mpill'), 10);
            });
            if (firstIdx !== null) selectMonthlyPillar(firstIdx);
        };

        window.selectMonthlyPillar = function(idx) {
            activeMonthlyIdx = idx;
            document.querySelectorAll('.mpill-btn').forEach(b => {
                const act = parseInt(b.getAttribute('data-mpill'), 10) === idx;
                b.className = b.classList.contains('hidden')
                    ? b.className
                    : (act
                        ? 'mpill-btn px-3 py-1.5 rounded-xl text-xs font-black transition bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 shadow-xs'
                        : 'mpill-btn px-3 py-1.5 rounded-xl text-xs font-black transition bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-emerald-500');
            });
            document.querySelectorAll('.monthly-pillar-card').forEach(c => {
                c.classList.toggle('hidden', parseInt(c.getAttribute('data-mkey'), 10) !== idx);
            });
        };

        // Expand / Collapse Weekly & Special Drawers
        window.toggleSectionDrawer = function(wrapId, btn, closedLabel, openLabel) {
            const el = document.getElementById(wrapId);
            if (!el) return;
            const isHidden = el.classList.toggle('hidden');
            btn.textContent = isHidden ? closedLabel : openLabel;
        };

        // Real-Time Search Across All Dates, Weeks, Months & Specials
        window.handleHubSearch = function(val) {
            const q = val.trim().toLowerCase();
            document.getElementById('clearSearchBtn')?.classList.toggle('hidden', !q);
            const badge = document.getElementById('searchMatchBadge');
            const emptyEl = document.getElementById('globalEmptyState');
            const drawers = ['extraWeeklyWrap', 'extraSpecialWrap'];

            if (q) {
                drawers.forEach(id => document.getElementById(id)?.classList.remove('hidden'));
                const items = document.querySelectorAll('.searchable-item');
                let matched = 0;
                items.forEach(el => {
                    const hay = el.getAttribute('data-search') || '';
                    const show = hay.includes(q);
                    el.classList.toggle('hidden', !show);
                    if (show) matched++;
                });
                ['sec-daily', 'sec-weekly', 'sec-monthly', 'sec-special'].forEach(secId => {
                    const sec = document.getElementById(secId);
                    if (!sec) return;
                    const vis = sec.querySelectorAll('.searchable-item:not(.hidden)').length;
                    sec.classList.toggle('hidden', vis === 0);
                });
                if (badge) { badge.textContent = matched + ' found'; badge.classList.remove('hidden'); }
                emptyEl?.classList.toggle('hidden', matched > 0);
            } else {
                drawers.forEach(id => document.getElementById(id)?.classList.add('hidden'));
                document.querySelectorAll('.searchable-item').forEach(el => el.classList.remove('hidden'));
                ['sec-daily', 'sec-weekly', 'sec-monthly', 'sec-special'].forEach(secId => document.getElementById(secId)?.classList.remove('hidden'));
                applyDailyMonthView();
                selectMonthlyPillar(activeMonthlyIdx);
                if (badge) badge.classList.add('hidden');
                emptyEl?.classList.add('hidden');
            }
        };

        window.clearHubSearch = function() {
            const inp = document.getElementById('hubSearchInput');
            if (inp) inp.value = '';
            handleHubSearch('');
        };

        // 1-Click Coupon Copy
        window.copyHubCode = async function(code) {
            try { if (navigator.clipboard) await navigator.clipboard.writeText(code); } catch (e) {}
            const t = document.getElementById('copyToast');
            document.getElementById('copyToastText').textContent = 'Copied "' + code + '"!';
            t.classList.remove('hidden'); t.classList.add('flex');
            setTimeout(() => { t.classList.add('hidden'); t.classList.remove('flex'); }, 2200);
        };

        // Sticky Jump Bar Scroll-Spy
        window.addEventListener('scroll', () => {
            const ids = ['sec-daily', 'sec-weekly', 'sec-monthly', 'sec-special'];
            let cur = 'sec-daily';
            ids.forEach(id => {
                const el = document.getElementById(id);
                if (el && !el.classList.contains('hidden') && el.getBoundingClientRect().top <= 190) cur = id;
            });
            document.querySelectorAll('.jump-tab').forEach(tab => {
                tab.classList.toggle('active-jump', tab.getAttribute('data-jump') === cur);
            });
        }, { passive: true });
    </script>
</body>
</html>`;

    return new Response(html, { status: 200, headers: CACHE_HEADERS });
};
