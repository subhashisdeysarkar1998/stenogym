// STENOGYM CURRENT AFFAIRS DESK ENGINE (v5.3 — Instant 1-Page One-Liner PDF + QR + Screen-Only Promo, Homepage-Style Gear Cards with Images & Coupons)
// ==========================================

// ==========================================
// 1. ZEN-MODE SCROLL & BACK-TO-TOP
// ==========================================
const secondaryNav = document.getElementById("secondaryNavBar");
const compHeader = document.getElementById("compilationHeader");

window.addEventListener(
    "scroll",
    () => {
        const currentScrollY = window.scrollY;
        const btnTop = document.getElementById("scrollToTopBtn");

        if (btnTop) {
            if (currentScrollY > 350) {
                btnTop.classList.remove("opacity-0", "translate-y-5", "pointer-events-none");
                btnTop.classList.add("opacity-100", "translate-y-0", "pointer-events-auto");
            } else {
                btnTop.classList.add("opacity-0", "translate-y-5", "pointer-events-none");
                btnTop.classList.remove("opacity-100", "translate-y-0", "pointer-events-auto");
            }
        }

        if (currentScrollY > 150) {
            secondaryNav?.classList.add("-translate-y-[150%]", "opacity-0");
            compHeader?.classList.add("-translate-y-[150%]", "opacity-0");
        } else {
            secondaryNav?.classList.remove("-translate-y-[150%]", "opacity-0");
            compHeader?.classList.remove("-translate-y-[150%]", "opacity-0");
        }
    },
    { passive: true }
);

// ==========================================
// 2. ZERO-LAG DRAG-TO-SCROLL (PC ONLY)
// ==========================================
const isMobileDevice = window.innerWidth < 768 || "ontouchstart" in window;

if (!isMobileDevice) {
    let activeScrollZone = null;
    let isDragging = false;
    let startY = 0;
    let scrollTopTarget = 0;

    document.addEventListener("mousedown", (e) => {
        const scrollZone = e.target.closest(".drag-scroll-zone");
        if (!scrollZone) return;
        isDragging = true;
        activeScrollZone = scrollZone;
        startY = e.pageY - activeScrollZone.offsetTop;
        scrollTopTarget = activeScrollZone.scrollTop;
        activeScrollZone.classList.add("is-dragging");
    });

    document.addEventListener("mousemove", (e) => {
        if (!isDragging || !activeScrollZone) return;
        e.preventDefault();
        const y = e.pageY - activeScrollZone.offsetTop;
        const walk = (y - startY) * 1.5;
        window.requestAnimationFrame(() => {
            if (activeScrollZone) activeScrollZone.scrollTop = scrollTopTarget - walk;
        });
    });

    document.addEventListener("mouseup", () => {
        if (activeScrollZone) {
            activeScrollZone.classList.remove("is-dragging");
            activeScrollZone = null;
        }
        isDragging = false;
    });
}

// ==========================================
// 3. FIREBASE INIT (LONG POLLING + REST + 5m CACHE)
// ==========================================
const FIREBASE_PROJECT_ID = "stenogym";
const FIRESTORE_REST_BASE = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents`;
const CA_SESSION_TTL = 5 * 60 * 1000;

function readSessionCache(key) {
    try {
        const raw = sessionStorage.getItem(key);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (Date.now() - parsed.ts > CA_SESSION_TTL) return null;
        return parsed.data;
    } catch (e) {
        return null;
    }
}

function writeSessionCache(key, data) {
    try {
        sessionStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
    } catch (e) {}
}

const firebaseConfig = {
    apiKey: "AIzaSyCilbp4K3EXNZbG2a4R-CeZQk7ijtqQh10",
    authDomain: "stenogym.firebaseapp.com",
    projectId: FIREBASE_PROJECT_ID
};

if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}

const db = firebase.firestore();
try {
    db.settings({ experimentalForceLongPolling: true });
} catch (e) {}

db.enablePersistence().catch((err) => {
    if (err.code !== "failed-precondition" && err.code !== "unimplemented") {
        console.warn("Persistence note:", err);
    }
});

let activeUser = null;
const urlParams = new URLSearchParams(window.location.search);
let activeView = urlParams.get("tab") || sessionStorage.getItem("lastActiveTab") || "daily";
let activeMonthlyFolder = urlParams.get("folder") || null;
let activeSpecialFolderFilter = "all";
let savedBookmarks = JSON.parse(localStorage.getItem("stenoBookmarks") || "[]");

firebase.auth().onAuthStateChanged((user) => {
    activeUser = user;
    if (user) {
        document.getElementById("desktopLoginBtn")?.classList.add("hidden");
        document.getElementById("mobileLoginBtn")?.classList.add("hidden");
        document.getElementById("navDashboard")?.classList.remove("hidden");
        document.getElementById("navDashboardMob")?.classList.remove("hidden");
        document.getElementById("btnLogout")?.classList.remove("hidden");
        document.getElementById("mobileLogoutBtn")?.classList.remove("hidden");

        const logoutHandler = () => firebase.auth().signOut().then(() => window.location.reload());
        const btnLogout = document.getElementById("btnLogout");
        const mobLogout = document.getElementById("mobileLogoutBtn");
        if (btnLogout) btnLogout.onclick = logoutHandler;
        if (mobLogout) mobLogout.onclick = logoutHandler;

        const wm = document.getElementById("forensicWatermark");
        if (wm) wm.innerHTML = Array(30).fill(`<span>${escapeHtml(user.email)}</span>`).join("");

        const localBookmarks = JSON.parse(localStorage.getItem("stenoBookmarks") || "[]");
        const userRef = db.collection("users").doc(user.uid);

        userRef
            .get()
            .then((doc) => {
                const cloudBookmarks = doc.exists && Array.isArray(doc.data().bookmarks) ? doc.data().bookmarks : [];
                const mergedBookmarks = [...new Set([...localBookmarks, ...cloudBookmarks])];
                userRef.set({ bookmarks: mergedBookmarks }, { merge: true }).catch(() => {});
                localStorage.setItem("stenoBookmarks", JSON.stringify(mergedBookmarks));
                savedBookmarks = mergedBookmarks;

                if (activeView === "daily") renderDailyView();
                if (activeView === "compilationActive") renderCompilationPage(currentCompilationPage);
            })
            .catch(() => {});
    } else {
        document.getElementById("desktopLoginBtn")?.classList.remove("hidden");
        document.getElementById("mobileLoginBtn")?.classList.remove("hidden");
        document.getElementById("navDashboard")?.classList.add("hidden");
        document.getElementById("navDashboardMob")?.classList.add("hidden");
        document.getElementById("btnLogout")?.classList.add("hidden");
        document.getElementById("mobileLogoutBtn")?.classList.add("hidden");
        const wm = document.getElementById("forensicWatermark");
        if (wm) wm.innerHTML = "";
    }
});

window.addEventListener("keydown", (e) => {
    if (["input", "textarea", "select"].includes(document.activeElement?.tagName?.toLowerCase())) return;
    if (activeView === "daily") {
        if (e.key === "ArrowLeft") document.getElementById("btnPrevDay")?.click();
        else if (e.key === "ArrowRight") document.getElementById("btnNextDay")?.click();
    }
});

function requireLogin(e) {
    if (!activeUser) {
        if (e) e.preventDefault();
        document.getElementById("premiumModal")?.classList.remove("hidden");
        return false;
    }
    return true;
}

window.closePremiumModal = () => document.getElementById("premiumModal")?.classList.add("hidden");
window.closeTgModal = () => document.getElementById("telegramGrowthModal")?.classList.add("hidden");

// ==========================================
// 4. TELEGRAM SOFT GATE & SMART PDF ROUTING
// ==========================================
function isDirectCheckoutUrl(url) {
    if (!url) return false;
    return /razorpay\.|rzp\.io|cosmofeed\.com|topmate\.io|instamojo\.com/i.test(url);
}

window.triggerTelegramDownload = function (e, type = "daily", urlEn = null, urlHi = null, deckTitle = "") {
    if (e) e.preventDefault();
    const targetUrl = currentLang === "hi" ? urlHi || urlEn : urlEn || urlHi;

    if (type === "compilation" && isDirectCheckoutUrl(targetUrl)) {
        if (typeof window.trackStenoEvent === "function") {
            window.trackStenoEvent("bundle_21_click", { deck_title: deckTitle || currentCompId || "bundle", checkout_url: targetUrl });
        }
        window.open(targetUrl, "_blank", "noopener,noreferrer");
        return;
    }

    const hasJoined = localStorage.getItem("hasJoinedTelegram");
    if (!hasJoined) {
        window.pendingDownload = { type, urlEn, urlHi, deckTitle };
        document.getElementById("telegramGrowthModal")?.classList.remove("hidden");
    } else {
        executeDownload(type, urlEn, urlHi, deckTitle);
    }
};

window.acceptTelegramAndDownload = function () {
    localStorage.setItem("hasJoinedTelegram", "true");
    closeTgModal();
    setTimeout(() => {
        if (window.pendingDownload) {
            executeDownload(window.pendingDownload.type, window.pendingDownload.urlEn, window.pendingDownload.urlHi, window.pendingDownload.deckTitle);
        }
    }, 900);
};

function executeDownload(type, urlEn, urlHi, deckTitle = "") {
    if (type === "daily") {
        generateDailyPDF();
    } else if (type === "compilation") {
        const targetUrl = currentLang === "hi" ? urlHi || urlEn : urlEn || urlHi;
        if (typeof window.trackStenoEvent === "function") {
            window.trackStenoEvent("compilation_pdf_click", { deck_title: deckTitle || currentCompId || "compilation" });
        }
        if (targetUrl) window.open(targetUrl, "_blank", "noopener,noreferrer");
    }
}

// ==========================================
// 5. THEME & BILINGUAL LANGUAGE ENGINE
// ==========================================
const htmlTag = document.documentElement;
const themeBtn = document.getElementById("themeToggleBtn");
const themeIcon = document.getElementById("themeIcon");
const mobileThemeBtn = document.getElementById("mobileThemeToggleBtn");

function syncThemeIcons() {
    const isDark = htmlTag.classList.contains("dark");
    if (themeIcon) themeIcon.textContent = isDark ? "☀️" : "🌙";
    if (mobileThemeBtn) mobileThemeBtn.textContent = isDark ? "☀️" : "🌙";
}
syncThemeIcons();

function toggleTheme() {
    if (htmlTag.classList.contains("dark")) {
        htmlTag.classList.remove("dark");
        localStorage.setItem("theme", "light");
    } else {
        htmlTag.classList.add("dark");
        localStorage.setItem("theme", "dark");
    }
    syncThemeIcons();
}
themeBtn?.addEventListener("click", toggleTheme);
mobileThemeBtn?.addEventListener("click", toggleTheme);

let currentLang = localStorage.getItem("preferredLang") || "en";

const MOBILE_CAT_OPTIONS = {
    en: {
        all: "🌟 Filter: All News",
        "Banking & Economy": "🏦 Banking & Economy",
        "National & Global": "🌍 National & Global",
        "Science & Defence": "🚀 Science & Defence",
        "Persons in News": "👤 Persons in News",
        Sports: "🏆 Sports",
        "Awards & Honours": "🏅 Awards & Honours"
    },
    hi: {
        all: "🌟 फ़िल्टर: सभी समाचार",
        "Banking & Economy": "🏦 बैंकिंग और अर्थव्यवस्था",
        "National & Global": "🌍 राष्ट्रीय और वैश्विक",
        "Science & Defence": "🚀 विज्ञान और रक्षा",
        "Persons in News": "👤 चर्चा में रहे व्यक्ति",
        Sports: "🏆 खेल जगत",
        "Awards & Honours": "🏅 पुरस्कार और सम्मान"
    }
};

function applyStaticTranslations() {
    document.querySelectorAll(".translation-el").forEach((el) => {
        if (currentLang === "hi" && el.hasAttribute("data-hi")) el.innerHTML = el.getAttribute("data-hi");
        else if (el.hasAttribute("data-en")) el.innerHTML = el.getAttribute("data-en");
    });

    const mobSel = document.getElementById("mobileCategorySelect");
    if (mobSel) {
        const labels = MOBILE_CAT_OPTIONS[currentLang] || MOBILE_CAT_OPTIONS.en;
        Array.from(mobSel.options).forEach((opt) => {
            if (labels[opt.value]) opt.textContent = labels[opt.value];
        });
    }
}

window.setLanguage = function (lang) {
    currentLang = lang;
    localStorage.setItem("preferredLang", lang);

    const btnsEn = [document.getElementById("btnLangEn"), document.getElementById("btnLangEnMob")];
    const btnsHi = [document.getElementById("btnLangHi"), document.getElementById("btnLangHiMob")];
    if (lang === "en") {
        btnsEn.forEach((b) => {
            if (b) {
                b.classList.add("bg-indigo-600", "text-white");
                b.classList.remove("text-slate-400");
            }
        });
        btnsHi.forEach((b) => {
            if (b) {
                b.classList.remove("bg-indigo-600", "text-white");
                b.classList.add("text-slate-400");
            }
        });
    } else {
        btnsHi.forEach((b) => {
            if (b) {
                b.classList.add("bg-indigo-600", "text-white");
                b.classList.remove("text-slate-400");
            }
        });
        btnsEn.forEach((b) => {
            if (b) {
                b.classList.remove("bg-indigo-600", "text-white");
                b.classList.add("text-slate-400");
            }
        });
    }
    applyStaticTranslations();
    syncQuizSoundButtons();
    hydrateCaFeaturedGear();

    if (activeView === "daily") {
        renderDailyView();
        updateProgress();
    } else if (activeView === "compilationActive") {
        renderCompilationPage(currentCompilationPage);
    } else if (["weekly", "monthly", "special"].includes(activeView)) {
        renderCurrentShelf(activeView);
    }
};

// ==========================================
// 6. REST PARSER & DATE / STRING HELPERS
// ==========================================
function formatRestDocument(doc) {
    function parseValue(val) {
        if (!val || typeof val !== "object") return null;
        if (val.stringValue !== undefined) return val.stringValue;
        if (val.booleanValue !== undefined) return val.booleanValue;
        if (val.integerValue !== undefined) return parseInt(val.integerValue, 10);
        if (val.doubleValue !== undefined) return parseFloat(val.doubleValue);
        if (val.timestampValue !== undefined) return val.timestampValue;
        if (val.arrayValue !== undefined) return val.arrayValue.values ? val.arrayValue.values.map(parseValue) : [];
        if (val.mapValue !== undefined && val.mapValue.fields) {
            const mapObj = {};
            for (const [k, v] of Object.entries(val.mapValue.fields)) {
                mapObj[k] = parseValue(v);
            }
            return mapObj;
        }
        return null;
    }
    const data = {};
    if (doc && doc.fields) {
        for (const [key, val] of Object.entries(doc.fields)) {
            data[key] = parseValue(val);
        }
    }
    return { id: doc?.name ? doc.name.split("/").pop() : "", ...data };
}

async function restGetDoc(collectionName, docId) {
    const url = `${FIRESTORE_REST_BASE}/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const json = await res.json();
    return formatRestDocument(json);
}

function getISTDateObj(dateObj = new Date()) {
    const utc = dateObj.getTime() + dateObj.getTimezoneOffset() * 60000;
    return new Date(utc + 3600000 * 5.5);
}

function getISTDateString(dateObj = new Date()) {
    const istDate = getISTDateObj(dateObj);
    const yyyy = istDate.getFullYear();
    const mm = String(istDate.getMonth() + 1).padStart(2, "0");
    const dd = String(istDate.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
}

function formatISTDisplay(dateStr) {
    if (!dateStr || !dateStr.includes("-")) return dateStr || "";
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function escapeHtml(v) {
    const d = document.createElement("div");
    d.textContent = v ?? "";
    return d.innerHTML;
}

function escapeJsStr(v) {
    return String(v ?? "")
        .replace(/\\/g, "\\\\")
        .replace(/'/g, "\\'")
        .replace(/"/g, "&quot;");
}

function stripBoldMarkers(str) {
    return String(str ?? "")
        .replace(/\*\*\*(.+?)\*\*\*/g, "$1")
        .replace(/\*\*(.+?)\*\*(?!\*)/g, "$1")
        .replace(/(^|[\s(\['"“‘—–:\/\-])\*([^*\n]+?)\*/g, (_, pre, txt) => `${pre}${txt.trim()}`);
}

function formatUIText(str) {
    if (!str) return "";
    return escapeHtml(str)
        .replace(/\*\*\*(.+?)\*\*\*/g, "**$1**")
        .replace(
            /\*\*(.+?)\*\*(?!\*)/g,
            '<span class="bg-yellow-200 dark:bg-yellow-900/40 px-1 rounded text-slate-900 dark:text-yellow-100 font-bold">$1</span>'
        )
        .replace(/(^|[\s(\['"“‘>—–:\/\-])\*([^*\n]+?)\*/g, (_, pre, txt) => `${pre}${txt.trim()}`);
}

function getCleanDeckTitle(ed) {
    if (ed.displayTitle && ed.displayTitle.trim()) return ed.displayTitle.trim();
    const raw = ed.date || ed.id || "Deck";
    return raw.replace(/[-_]+/g, " ").trim();
}

function getTimestampMs(ts) {
    if (!ts) return 0;
    if (typeof ts === "string") {
        const ms = Date.parse(ts);
        return isNaN(ms) ? 0 : ms;
    }
    if (typeof ts === "object" && ts.seconds) return ts.seconds * 1000;
    return 0;
}

// ==========================================
// 6B. QUIZ AUDIO CHIME + HAPTIC VIBRATION + CALENDAR CHRONOLOGICAL SORT
// ==========================================
let quizSoundEnabled = localStorage.getItem("stenoQuizSound") !== "off";
let stenoAudioCtx = null;

function syncQuizSoundButtons() {
    document.querySelectorAll(".quiz-sound-btn").forEach((btn) => {
        btn.textContent = quizSoundEnabled ? "🔊" : "🔇";
        btn.title = quizSoundEnabled ? "Sound & Haptics ON (Click to Mute)" : "Sound Muted (Click to Unmute)";
    });
}

window.toggleQuizSound = function () {
    quizSoundEnabled = !quizSoundEnabled;
    localStorage.setItem("stenoQuizSound", quizSoundEnabled ? "on" : "off");
    syncQuizSoundButtons();
    if (quizSoundEnabled) playQuizFeedback(true);
};

function playQuizFeedback(isCorrect) {
    try {
        if (navigator.vibrate) {
            navigator.vibrate(isCorrect ? [18, 30, 18] : [38]);
        }
    } catch (e) {}

    if (!quizSoundEnabled) return;
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!stenoAudioCtx) stenoAudioCtx = new AudioCtx();
        if (stenoAudioCtx.state === "suspended") stenoAudioCtx.resume();

        const now = stenoAudioCtx.currentTime;
        const osc = stenoAudioCtx.createOscillator();
        const gain = stenoAudioCtx.createGain();
        osc.connect(gain);
        gain.connect(stenoAudioCtx.destination);

        if (isCorrect) {
            osc.type = "sine";
            osc.frequency.setValueAtTime(523.25, now);
            osc.frequency.setValueAtTime(659.25, now + 0.085);
            gain.gain.setValueAtTime(0.085, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
            osc.start(now);
            osc.stop(now + 0.32);
        } else {
            osc.type = "triangle";
            osc.frequency.setValueAtTime(195, now);
            osc.frequency.exponentialRampToValueAtTime(135, now + 0.16);
            gain.gain.setValueAtTime(0.075, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
            osc.start(now);
            osc.stop(now + 0.19);
        }
    } catch (e) {}
}

window.shareQuizScore = async function (mode) {
    let text = "";
    if (mode === "daily") {
        const saved = JSON.parse(localStorage.getItem(getDailyQuizStorageKey()) || '{"correct":0,"attempted":0}');
        const pct = saved.attempted ? Math.round((saved.correct / saved.attempted) * 100) : 0;
        text = `I scored ${saved.correct}/${saved.attempted} (${pct}%) on Stenogym Daily Current Affairs Quiz (${formatISTDisplay(selectedDateStr)})! Test yourself free: ${window.location.href}`;
    } else {
        const saved = JSON.parse(localStorage.getItem(`quiz_prog_${currentCompId}`) || '{"correct":0,"attempted":0}');
        const pct = saved.attempted ? Math.round((saved.correct / saved.attempted) * 100) : 0;
        const title = compilationsData[currentCompId]?.displayTitle || "Current Affairs Drill";
        text = `I scored ${saved.correct}/${saved.attempted} (${pct}%) on Stenogym "${title}" Quiz! Practice free: ${window.location.href}`;
    }
    try {
        if (navigator.share) {
            await navigator.share({ title: document.title, text, url: window.location.href });
        } else {
            await navigator.clipboard.writeText(text);
            if (typeof window.showStenoToast === "function") window.showStenoToast("Quiz score copied! Paste in WhatsApp or Telegram.");
            else alert("Score copied to clipboard!");
        }
    } catch (e) {}
};

const MONTH_NAME_MAP = {
    jan: 1, january: 1,
    feb: 2, february: 2,
    mar: 3, march: 3,
    apr: 4, april: 4,
    may: 5,
    jun: 6, june: 6,
    jul: 7, july: 7,
    aug: 8, august: 8,
    sep: 9, sept: 9, september: 9,
    oct: 10, october: 10,
    nov: 11, november: 11,
    dec: 12, december: 12
};

function parseCalendarSortScore(rawText) {
    const s = String(rawText || "").toLowerCase();
    const iso = s.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
    if (iso) {
        return parseInt(iso[1], 10) * 10000 + parseInt(iso[2], 10) * 100 + parseInt(iso[3], 10);
    }
    const yearMatches = s.match(/\b(20\d{2})\b/g);
    const year = yearMatches ? Math.max(...yearMatches.map((y) => parseInt(y, 10))) : 0;

    let maxMonth = 0;
    const words = s.match(/[a-z]+/g) || [];
    words.forEach((w) => {
        if (MONTH_NAME_MAP[w] && MONTH_NAME_MAP[w] > maxMonth) {
            maxMonth = MONTH_NAME_MAP[w];
        }
    });

    let subDay = 0;
    const wk = s.match(/week\s*[-#]?\s*([1-5])/i);
    if (wk) subDay = parseInt(wk[1], 10);
    else {
        const dayNums = s.match(/\b([0-2]?\d|3[01])\b/g);
        if (dayNums && maxMonth > 0) {
            const validDays = dayNums.map((n) => parseInt(n, 10)).filter((n) => n >= 1 && n <= 31);
            if (validDays.length) subDay = Math.max(...validDays);
        }
    }

    if (year > 0 && maxMonth > 0) return year * 10000 + maxMonth * 100 + subDay;
    if (year > 0) return year * 10000;
    if (maxMonth > 0) return 2000 * 10000 + maxMonth * 100 + subDay;
    return 0;
}

function extractGearCoupon(p) {
    const m = `${p.badge || ""} ${p.note || ""}`.match(/(?:code|coupon)\s*[:\-]?\s*([A-Z0-9]{4,16})\b/i);
    return m ? m[1].toUpperCase() : "";
}

window.copyCaGearCode = async function (e, code) {
    if (e) {
        e.preventDefault();
        e.stopPropagation();
    }
    try {
        if (navigator.clipboard) await navigator.clipboard.writeText(code);
    } catch (err) {}
    if (typeof window.showStenoToast === "function") {
        window.showStenoToast(`Copied "${code}" — paste at checkout!`);
    } else {
        alert(`Copied "${code}"!`);
    }
};

async function hydrateCaFeaturedGear() {
    const grid = document.getElementById("caLiveGearGrid");
    if (!grid) return;
    try {
        let items = readSessionCache("sg_ca_gear_v3");
        if (!items) {
            const res = await fetch(`${FIRESTORE_REST_BASE}/store_products?pageSize=100`);
            if (!res.ok) return;
            const json = await res.json();
            if (!Array.isArray(json.documents) || json.documents.length === 0) return;
            items = json.documents
                .map((doc) => formatRestDocument(doc))
                .filter((p) => p && p.name)
                .sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
            writeSessionCache("sg_ca_gear_v3", items);
        }
        const picks = items.slice(0, 3);
        if (picks.length === 0) return;

        const cardTints = [
            "bg-amber-50/55 dark:bg-amber-950/20 border-amber-200/90 dark:border-amber-800/70 hover:border-amber-400",
            "bg-indigo-50/45 dark:bg-slate-800/60 border-indigo-200/80 dark:border-slate-700 hover:border-indigo-400",
            "bg-emerald-50/45 dark:bg-slate-800/60 border-emerald-200/80 dark:border-slate-700 hover:border-emerald-400"
        ];
        const fallbackBgs = [
            "linear-gradient(135deg,#0f172a,#0e7490)",
            "linear-gradient(135deg,#581c4f,#9d174d)",
            "linear-gradient(135deg,#064e3b,#10b981)"
        ];

        grid.innerHTML = picks
            .map((p, idx) => {
                const isMock = /mock/i.test(p.category || "");
                const safeUrl = /^https?:\/\//i.test(p.link || "") ? p.link : "gear.html";
                const safeImg = /^https?:\/\//i.test(p.image || "") ? p.image : "";
                const code = extractGearCoupon(p);
                const spanCls = idx === 2 ? "sm:col-span-2 lg:col-span-1" : "";
                const tintCls = isMock ? cardTints[0] : cardTints[idx % cardTints.length];
                const fbBg = isMock ? fallbackBgs[0] : fallbackBgs[idx % fallbackBgs.length];
                const badgeCls = isMock ? "bg-amber-400 text-slate-950" : (idx === 2 ? "bg-emerald-600 text-white" : "bg-rose-500 text-white");
                const fbThumb = `<div class="${safeImg ? "hidden" : "flex"} w-full h-full flex-col items-center justify-center text-center p-1" style="background:${fbBg};"><span class="text-[8px] font-black text-white/85 tracking-wider">${isMock ? "PASS" : "BOOK"}</span><span class="text-base leading-none mt-0.5">${isMock ? "🎯" : "📘"}</span></div>`;

                return `<div class="${spanCls} p-3.5 rounded-2xl ${tintCls} border hover:shadow-md transition flex items-start gap-3">
                    <div class="w-14 h-16 rounded-xl shrink-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 overflow-hidden flex items-center justify-center shadow-xs">
                        ${safeImg ? `<img src="${escapeHtml(safeImg)}" alt="${escapeHtml(p.name)}" loading="lazy" onerror="this.classList.add('hidden');this.nextElementSibling.classList.remove('hidden');this.nextElementSibling.classList.add('flex');" class="w-full h-full object-contain p-1">${fbThumb}` : fbThumb}
                    </div>
                    <div class="min-w-0 flex-1">
                        <span class="inline-block text-[9px] font-black uppercase px-2 py-0.5 rounded ${badgeCls} mb-1">${escapeHtml(p.badge || (isMock ? "MOCK PASS" : "TOP PICK"))}</span>
                        <h4 class="text-xs sm:text-[13px] font-black text-slate-900 dark:text-white leading-snug line-clamp-1">${escapeHtml(p.name)}</h4>
                        ${p.note ? `<p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">${escapeHtml(p.note)}</p>` : ""}
                        <div class="mt-2.5 flex flex-wrap items-center gap-1.5">
                            ${code ? `<button type="button" onclick="copyCaGearCode(event, '${escapeJsStr(code)}')" class="px-2 py-1 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-dashed border-teal-400 text-teal-800 dark:text-teal-200 text-[10px] font-black hover:bg-teal-100 transition">📋 Copy: ${escapeHtml(code)}</button>` : ""}
                            <a href="${escapeHtml(safeUrl)}" data-product-name="${escapeHtml(p.name)}" target="_blank" rel="noopener noreferrer sponsored" class="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-indigo-600 text-white text-[10px] font-black transition">${isMock ? "Check Offer &rarr;" : "Check Price &rarr;"}</a>
                        </div>
                    </div>
                </div>`;
            })
            .join("");
    } catch (e) {}
}

// ==========================================
// 7. STUDY STREAK, DATE & AUDIO BRIEF
// ==========================================
let selectedDateStr = urlParams.get("date") || getISTDateString();
let allArticlesCache = [];
let activeCategoryFilter = "all";
let dailyMode = "notes";
let readArticlesSet = new Set();

const dateInput = document.getElementById("selectedDateInput");
if (dateInput) dateInput.value = selectedDateStr;

// Fixed: tracks both correct AND attempted counts accurately for dashboard.html
window.updateLocalStudyTracker = function (isDailyMcq = false, isCorrect = false) {
    const todayIST = getISTDateObj();
    const todayStr = getISTDateString(todayIST);
    const lastStudyDate = localStorage.getItem("lastStudyDate");
    let currentStreak = parseInt(localStorage.getItem("studyStreak") || "0", 10);

    if (lastStudyDate !== todayStr) {
        if (lastStudyDate) {
            const yesterdayIST = new Date(todayIST.getTime() - 86400000);
            const yesterdayStr = getISTDateString(yesterdayIST);
            currentStreak = lastStudyDate === yesterdayStr ? currentStreak + 1 : 1;
        } else {
            currentStreak = 1;
        }
        localStorage.setItem("studyStreak", currentStreak.toString());
        localStorage.setItem("lastStudyDate", todayStr);
    }

    if (isDailyMcq) {
        const dailyProg = JSON.parse(localStorage.getItem("quiz_prog_daily") || '{"correct":0,"attempted":0,"answers":{},"lastUpdated":0}');
        dailyProg.attempted = (Number(dailyProg.attempted) || 0) + 1;
        if (isCorrect) dailyProg.correct = (Number(dailyProg.correct) || 0) + 1;
        dailyProg.lastUpdated = Date.now();
        localStorage.setItem("quiz_prog_daily", JSON.stringify(dailyProg));
    }
};

function updateUrlAndLoad(dateStr) {
    window.history.pushState({ path: window.location.href }, "", `?tab=daily&date=${dateStr}`);
    loadNewsForDate(dateStr);
}

window.addEventListener("popstate", () => {
    const params = new URLSearchParams(window.location.search);
    const topicParam = params.get("topic");
    const folderParam = params.get("folder");
    selectedDateStr = params.get("date") || getISTDateString();
    if (dateInput) dateInput.value = selectedDateStr;
    const newTab = params.get("tab") || "daily";

    if (topicParam) {
        triggerTopicRouter(topicParam);
        return;
    }
    if (newTab === "daily") setCadence(tabDaily, dailyFeedView, "daily", false);
    else if (newTab === "weekly") setCadence(tabWeekly, weeklyDrillView, "weekly", false);
    else if (newTab === "monthly") {
        activeMonthlyFolder = folderParam || null;
        setCadence(tabMonthly, monthlyPdfView, "monthly", false);
    } else if (newTab === "special") {
        activeSpecialFolderFilter = folderParam || "all";
        setCadence(tabSpecial, specialTopicView, "special", false);
    }
});

dateInput?.addEventListener("change", (e) => {
    selectedDateStr = e.target.value;
    updateUrlAndLoad(selectedDateStr);
});

document.getElementById("btnPrevDay")?.addEventListener("click", () => {
    const [y, m, d] = selectedDateStr.split("-").map(Number);
    const dt = new Date(y, m - 1, d - 1);
    selectedDateStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    if (dateInput) dateInput.value = selectedDateStr;
    updateUrlAndLoad(selectedDateStr);
});

document.getElementById("btnNextDay")?.addEventListener("click", () => {
    const [y, m, d] = selectedDateStr.split("-").map(Number);
    const dt = new Date(y, m - 1, d + 1);
    selectedDateStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    if (dateInput) dateInput.value = selectedDateStr;
    updateUrlAndLoad(selectedDateStr);
});

const audioSynth = window.speechSynthesis;
let isAudioPlaying = false;

window.toggleAudioBrief = function () {
    const btnIcon = document.getElementById("audioIcon");
    const btnLabel = document.getElementById("audioLabel");

    if (isAudioPlaying) {
        audioSynth.cancel();
        isAudioPlaying = false;
        if (btnIcon) btnIcon.textContent = "🎧";
        if (btnLabel) btnLabel.textContent = currentLang === "hi" ? "2 मिनट" : "2m Brief";
        return;
    }

    if (allArticlesCache.length === 0) return alert("No news available for audio brief.");

    let textToRead = currentLang === "hi" ? "आज के करेंट अफेयर्स। " : "Here is your Stenogym Daily Brief. ";
    allArticlesCache.forEach((item, idx) => {
        const headline = currentLang === "hi" ? item.oneLiner_hi || item.oneLiner || "" : item.oneLiner || "";
        textToRead += `News item ${idx + 1}. ${stripBoldMarkers(headline)}. `;
    });

    const utterance = new SpeechSynthesisUtterance(textToRead);
    utterance.lang = currentLang === "hi" ? "hi-IN" : "en-US";
    utterance.rate = 1.0;

    utterance.onend = () => {
        isAudioPlaying = false;
        if (btnIcon) btnIcon.textContent = "🎧";
        if (btnLabel) btnLabel.textContent = currentLang === "hi" ? "2 मिनट" : "2m Brief";
    };

    audioSynth.speak(utterance);
    isAudioPlaying = true;
    if (btnIcon) btnIcon.textContent = "⏹️";
    if (btnLabel) btnLabel.textContent = currentLang === "hi" ? "रोकें" : "Stop";
};

// ==========================================
// 8. 4-TAB CADENCE ROUTER & CATEGORY SYNC
// ==========================================
const tabDaily = document.getElementById("tabDaily");
const tabWeekly = document.getElementById("tabWeekly");
const tabMonthly = document.getElementById("tabMonthly");
const tabSpecial = document.getElementById("tabSpecial");

const dailyFeedView = document.getElementById("dailyFeedView");
const weeklyDrillView = document.getElementById("weeklyDrillView");
const monthlyPdfView = document.getElementById("monthlyPdfView");
const specialTopicView = document.getElementById("specialTopicView");
const compilationWorkspace = document.getElementById("compilationWorkspace");
const dateControlBar = document.getElementById("dateControlBar");
const headerCategorySection = document.getElementById("headerCategorySection");

function highlightActiveTab(activeTabBtn) {
    [tabDaily, tabWeekly, tabMonthly, tabSpecial].forEach((t) => {
        if (!t) return;
        t.classList.remove("bg-indigo-600", "text-white", "shadow-sm");
        t.classList.add("text-slate-500", "dark:text-slate-400");
    });
    if (activeTabBtn) {
        activeTabBtn.classList.remove("text-slate-500", "dark:text-slate-400");
        activeTabBtn.classList.add("bg-indigo-600", "text-white", "shadow-sm");
    }
}

function setHeaderCategoryVisibility(show) {
    if (!headerCategorySection) return;
    headerCategorySection.classList.toggle("hidden", !show);
}

function setActiveCategory(cat, shouldRender = true) {
    activeCategoryFilter = cat || "all";

    document.querySelectorAll(".cat-pill").forEach((p) => {
        const isMatch = p.getAttribute("data-cat") === activeCategoryFilter;
        p.className = isMatch
            ? "cat-pill active bg-indigo-600 text-white px-3 py-2 rounded-xl font-bold text-xs whitespace-nowrap shadow-md transition translation-el"
            : "cat-pill bg-slate-800 text-slate-300 hover:bg-slate-700 px-3 py-2 rounded-xl font-bold text-xs whitespace-nowrap transition translation-el";
    });

    const mobSel = document.getElementById("mobileCategorySelect");
    if (mobSel && mobSel.value !== activeCategoryFilter) mobSel.value = activeCategoryFilter;

    if (!shouldRender) return;
    if (activeView === "daily") renderDailyView();
    if (activeView === "compilationActive") {
        currentCompilationPage = 1;
        renderCompilationPage(1);
    }
}

document.querySelectorAll(".cat-pill").forEach((btn) => {
    btn.addEventListener("click", () => setActiveCategory(btn.getAttribute("data-cat")));
});

document.getElementById("mobileCategorySelect")?.addEventListener("change", (e) => {
    setActiveCategory(e.target.value);
});

function setCadence(activeTab, viewElement, cadenceVal, updateHistory = true) {
    activeView = cadenceVal;
    highlightActiveTab(activeTab);

    [dailyFeedView, weeklyDrillView, monthlyPdfView, specialTopicView, compilationWorkspace, document.getElementById("emptyFeedState"), document.getElementById("dailyQuizStatusBar")].forEach(
        (v) => v?.classList.add("hidden")
    );
    viewElement?.classList.remove("hidden");

    const isDaily = cadenceVal === "daily";
    if (dateControlBar) dateControlBar.style.display = isDaily ? "flex" : "none";
    const pw = document.getElementById("progressWidget");
    if (pw) pw.style.display = isDaily ? "" : "none";

    setHeaderCategoryVisibility(isDaily);
    sessionStorage.setItem("lastActiveTab", cadenceVal);

    if (cadenceVal === "weekly" || cadenceVal === "monthly" || cadenceVal === "special") {
        if (updateHistory) {
            let targetUrl = `?tab=${cadenceVal}`;
            if (cadenceVal === "monthly" && activeMonthlyFolder) targetUrl += `&folder=${encodeURIComponent(activeMonthlyFolder)}`;
            window.history.replaceState({}, "", targetUrl);
        }
        loadCompilationShelf(cadenceVal);
    } else {
        if (updateHistory) {
            window.history.replaceState({}, "", `?tab=daily&date=${selectedDateStr}`);
        }
        loadNewsForDate(selectedDateStr);
    }
}

tabDaily?.addEventListener("click", () => setCadence(tabDaily, dailyFeedView, "daily"));
tabWeekly?.addEventListener("click", () => setCadence(tabWeekly, weeklyDrillView, "weekly"));
tabMonthly?.addEventListener("click", () => {
    activeMonthlyFolder = null;
    setCadence(tabMonthly, monthlyPdfView, "monthly");
});
tabSpecial?.addEventListener("click", () => {
    activeSpecialFolderFilter = "all";
    setCadence(tabSpecial, specialTopicView, "special");
});

// ==========================================
// 9. BOOKMARKS, PROGRESS & SCROLL HIGHLIGHT
// ==========================================
window.toggleBookmark = function (e, docId, btnId) {
    if (e) e.preventDefault();
    const btn = document.getElementById(btnId);
    const idx = savedBookmarks.indexOf(docId);
    let wasAdded = false;

    if (idx > -1) {
        savedBookmarks.splice(idx, 1);
        btn?.classList.remove("bg-indigo-100", "dark:bg-indigo-900/50", "text-indigo-700", "dark:text-indigo-400");
        if (btn) btn.innerHTML = currentLang === "hi" ? "🔖 सहेजें" : "🔖 Save";
    } else {
        savedBookmarks.push(docId);
        wasAdded = true;
        btn?.classList.add("bg-indigo-100", "dark:bg-indigo-900/50", "text-indigo-700", "dark:text-indigo-400");
        if (btn) btn.innerHTML = currentLang === "hi" ? "🔖 सहेजा गया" : "🔖 Saved";
    }
    localStorage.setItem("stenoBookmarks", JSON.stringify(savedBookmarks));

    if (activeUser) {
        db.collection("users").doc(activeUser.uid).set({ bookmarks: savedBookmarks }, { merge: true }).catch(() => {});
    } else if (wasAdded && typeof window.showStenoToast === "function") {
        window.showStenoToast("Bookmark saved on this device! Sign in free anytime to sync.", "Free Login", "login.html");
    }
};

window.markAsRead = function (cardId, uiIndex) {
    const cardFront = document.getElementById(`cardContainer-${uiIndex}`);
    const btn = document.getElementById(`btnRead-${uiIndex}`);
    if (readArticlesSet.has(cardId)) {
        readArticlesSet.delete(cardId);
        cardFront?.classList.remove("card-completed");
        if (btn) {
            btn.innerHTML = currentLang === "hi" ? "पढ़ा हुआ चिह्नित करें" : "Mark as Read";
            btn.className =
                "flex-1 justify-center flex items-center gap-1.5 border font-bold text-xs px-4 py-2.5 rounded-xl shadow-sm transition bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600 hover:bg-slate-200 dark:hover:bg-slate-700";
        }
    } else {
        readArticlesSet.add(cardId);
        cardFront?.classList.add("card-completed");
        if (btn) {
            btn.innerHTML = currentLang === "hi" ? "✅ पूर्ण" : "✅ Completed";
            btn.className =
                "flex-1 justify-center flex items-center gap-1.5 border font-bold text-xs px-4 py-2.5 rounded-xl shadow-sm transition bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-400 border-emerald-300 dark:border-emerald-700";
        }
    }
    updateProgress();
};

function updateProgress() {
    const total = allArticlesCache.length;
    const readCount = readArticlesSet.size;
    const filler = document.getElementById("progressBarFiller");
    const txt = document.getElementById("progressText");
    if (filler) filler.style.width = `${total === 0 ? 0 : (readCount / total) * 100}%`;
    if (txt) txt.innerText = currentLang === "hi" ? `${readCount}/${total} पढ़े गए` : `${readCount}/${total} Read`;
}

function scrollToAndHighlight(docId, isComp = false) {
    if (!docId) return;
    let targetEl = document.querySelector(`[data-docid="${CSS.escape(docId)}"]`);

    if (!targetEl && isComp && workingCompilationCards.length > 0) {
        const rawTarget = docId.replace(/^comp_/, "");
        const matchIdx = workingCompilationCards.findIndex((c) => c.id === docId || c.id === rawTarget);
        if (matchIdx > -1) {
            const targetPage = Math.floor(matchIdx / COMPILATION_PER_PAGE) + 1;
            if (targetPage !== currentCompilationPage) {
                currentCompilationPage = targetPage;
                renderCompilationPage(targetPage);
            }
            targetEl = document.querySelector(`[data-docid="${CSS.escape(workingCompilationCards[matchIdx].id)}"]`);
        }
    }

    if (targetEl) {
        targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
        targetEl.classList.add("bookmark-highlight-ring");
        setTimeout(() => targetEl.classList.remove("bookmark-highlight-ring"), 3000);
    }
}

// ==========================================
// 10. DAILY CA FETCHER + 6:00 AM SCHEDULE LOCK
// ==========================================
async function fetchDailyNews(dateStr) {
    const cleanDate = (dateStr || "").trim();
    const queryPayload = {
        structuredQuery: {
            from: [{ collectionId: "daily_news" }],
            where: { fieldFilter: { field: { fieldPath: "date" }, op: "EQUAL", value: { stringValue: cleanDate } } }
        }
    };
    const url = `${FIRESTORE_REST_BASE}:runQuery`;
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 7000);
        const response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(queryPayload),
            signal: controller.signal
        });
        clearTimeout(timeoutId);
        if (!response.ok) throw new Error("REST API Network Error");
        const json = await response.json();

        if (!json || json.length === 0 || (json.length === 1 && !json[0].document)) {
            return { empty: true, docs: [], error: false };
        }
        const cleanDocs = json
            .filter((item) => item.document)
            .map((item) => ({
                id: item.document.name.split("/").pop(),
                data: () => formatRestDocument(item.document)
            }));
        return { empty: cleanDocs.length === 0, docs: cleanDocs, error: false };
    } catch (error) {
        console.error("Network Drop Detected:", error);
        return { empty: true, docs: [], error: true };
    }
}

async function loadNewsForDate(dateStr) {
    document.getElementById("feedLoading")?.classList.remove("hidden");
    dailyFeedView?.classList.add("hidden");
    document.getElementById("dailyQuizStatusBar")?.classList.add("hidden");
    document.getElementById("emptyFeedState")?.classList.add("hidden");
    const badge = document.getElementById("displayDateBadge");
    if (badge) badge.innerText = formatISTDisplay(dateStr);

    try {
        const snapshot = await fetchDailyNews(dateStr);
        const rawArticles = !snapshot.empty && snapshot.docs ? snapshot.docs.map((d) => d.data()) : [];

        const nowMs = Date.now();
        const scheduledFutureArticles = rawArticles.filter((item) => {
            if (!item.publishAt) return false;
            const pubMs = Date.parse(item.publishAt);
            return !isNaN(pubMs) && pubMs > nowMs;
        });
        allArticlesCache = rawArticles.filter((item) => {
            if (!item.publishAt) return true;
            const pubMs = Date.parse(item.publishAt);
            return isNaN(pubMs) || pubMs <= nowMs;
        });

        document.getElementById("feedLoading")?.classList.add("hidden");

        if (allArticlesCache.length === 0) {
            const emptyFeedState = document.getElementById("emptyFeedState");
            const todayStr = getISTDateString();
            const currentHour = getISTDateObj().getHours();
            const isHindi = currentLang === "hi";
            emptyFeedState.classList.remove("hidden");

            if (snapshot.error) {
                emptyFeedState.innerHTML = `
                    <div class="text-4xl mb-4 animate-bounce">📡</div>
                    <h3 class="text-xl font-bold text-slate-800 dark:text-white mb-2">${isHindi ? "कनेक्शन त्रुटि" : "Connection Error"}</h3>
                    <p class="text-slate-500 text-sm mb-4">${isHindi ? "दैनिक करेंट अफेयर्स लोड नहीं हो सका। कृपया पेज को रीफ्रेश करें।" : "The Daily CA could not be loaded. Please refresh the page."}</p>
                    <button onclick="location.reload()" class="bg-indigo-600 text-white px-6 py-2 rounded-xl font-semibold shadow hover:bg-indigo-700 transition">🔄 ${isHindi ? "रीफ्रेश करें" : "Refresh Page"}</button>`;
            } else if (scheduledFutureArticles.length > 0 || (dateStr === todayStr && currentHour < 6)) {
                emptyFeedState.innerHTML = `
                    <div class="text-4xl mb-4">🌅</div>
                    <h3 class="text-xl font-bold text-slate-800 dark:text-white mb-2">${isHindi ? "सुबह 6:00 बजे लाइव होगा" : "Scheduled for 6:00 AM"}</h3>
                    <p class="text-slate-500 text-sm mb-4">${isHindi ? "आज का करेंट अफेयर्स संकलित हो चुका है और सुबह 6:00 बजे (IST) लाइव होगा।" : "Today's Current Affairs digest is ready and unlocks sharp at 6:00 AM IST."}</p>
                    <button onclick="document.getElementById('btnPrevDay').click()" class="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline">📖 ${isHindi ? "कल का पढ़ें" : "Read Yesterday's Digest"}</button>`;
            } else if (dateStr === todayStr) {
                emptyFeedState.innerHTML = `
                    <div class="text-4xl mb-4">⏳</div>
                    <h3 class="text-xl font-bold text-slate-800 dark:text-white mb-2">${isHindi ? "संकलन जारी है" : "Compiling..."}</h3>
                    <p class="text-slate-500 text-sm mb-4">${isHindi ? "आज का करेंट अफेयर्स अभी अपलोड नहीं हुआ है। हमारी टीम इसे संकलित कर रही है!" : "Today's news hasn't been uploaded yet. Our team is compiling it!"}</p>
                    <button onclick="location.reload()" class="bg-indigo-600 text-white px-6 py-2 rounded-xl font-semibold shadow hover:bg-indigo-700 transition">🔄 ${isHindi ? "रीफ्रेश करें" : "Refresh Feed"}</button>`;
            } else {
                emptyFeedState.innerHTML = `
                    <div class="text-4xl mb-4">📭</div>
                    <h3 class="text-xl font-bold text-slate-800 dark:text-white mb-2">${isHindi ? "कोई खबर नहीं" : "Archive Empty"}</h3>
                    <p class="text-slate-500 text-sm mb-4">${isHindi ? "इस विशिष्ट तिथि के लिए कोई खबर दर्ज नहीं की गई थी।" : "No news was filed for this specific date."}</p>
                    <button onclick="document.getElementById('selectedDateInput').value='${todayStr}'; document.getElementById('selectedDateInput').dispatchEvent(new Event('change'))" class="bg-slate-800 text-white px-6 py-2 rounded-xl font-semibold shadow hover:bg-slate-900 transition">📅 ${isHindi ? "आज पर जाएं" : "Jump to Today"}</button>`;
            }
            return;
        }

        const topNews = stripBoldMarkers(allArticlesCache[0].oneLiner || "Daily Exam Updates");
        document.title = `${formatISTDisplay(dateStr)} Current Affairs PDF & Quiz: ${topNews.substring(0, 60)}... | Stenogym`;
        document
            .querySelector('meta[name="description"]')
            ?.setAttribute("content", `Daily Current Affairs for ${formatISTDisplay(dateStr)}. Top News: ${topNews}. Free interactive notes & MCQs for SSC CGL, RRB NTPC, and IBPS PO.`);

        readArticlesSet.clear();
        updateProgress();
        renderDailyView();
        dailyFeedView?.classList.remove("hidden");
    } catch (err) {
        console.error("News load error:", err);
        document.getElementById("feedLoading")?.classList.add("hidden");
        const emptyFeedState = document.getElementById("emptyFeedState");
        emptyFeedState.classList.remove("hidden");
        emptyFeedState.innerHTML = `<div class="text-base text-rose-500 font-bold py-8">Critical Load Error: Please refresh the page.</div>`;
    }
}

// ==========================================
// 11. DAILY NOTES + DAILY RAPID QUIZ ENGINE
// ==========================================
window.setDailyMode = function (mode) {
    dailyMode = mode === "quiz" ? "quiz" : "notes";
    const btnNotes = document.getElementById("btnDailyModeNotes");
    const btnQuiz = document.getElementById("btnDailyModeQuiz");

    if (btnNotes) {
        btnNotes.className =
            dailyMode === "notes"
                ? "px-2.5 sm:px-3 py-1.5 bg-indigo-600 text-white rounded-lg shadow-xs transition translation-el"
                : "px-2.5 sm:px-3 py-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg transition translation-el";
    }
    if (btnQuiz) {
        btnQuiz.className =
            dailyMode === "quiz"
                ? "px-2.5 sm:px-3 py-1.5 bg-indigo-600 text-white rounded-lg shadow-xs transition translation-el"
                : "px-2.5 sm:px-3 py-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg transition translation-el";
    }

    if (activeView === "daily") renderDailyView();
};

function getDailyQuizStorageKey() {
    return `quiz_prog_daily_${selectedDateStr}`;
}

window.retakeDailyQuiz = function () {
    if (!confirm("Reset your Daily Rapid Quiz score for this date?")) return;
    localStorage.removeItem(getDailyQuizStorageKey());
    renderDailyView();
};

function renderDailyView() {
    const statusBar = document.getElementById("dailyQuizStatusBar");
    if (allArticlesCache.length === 0) {
        statusBar?.classList.add("hidden");
        return;
    }

    if (dailyMode === "quiz") {
        statusBar?.classList.remove("hidden");
        renderDailyRapidQuiz();
    } else {
        statusBar?.classList.add("hidden");
        renderFeedCards();
    }
}

function renderDailyRapidQuiz() {
    const feedContainer = document.getElementById("dailyFeedView");
    feedContainer.innerHTML = "";
    const filtered = activeCategoryFilter === "all" ? allArticlesCache : allArticlesCache.filter((item) => item.category === activeCategoryFilter);

    const saved = JSON.parse(localStorage.getItem(getDailyQuizStorageKey()) || '{"correct":0,"attempted":0,"answers":{}}');
    const scoreBadge = document.getElementById("dailyQuizScoreBadge");
    const subEl = document.getElementById("dailyQuizSubtitle");
    if (scoreBadge) scoreBadge.textContent = `Score: ${saved.correct}/${saved.attempted}`;
    if (subEl) subEl.textContent = `${formatISTDisplay(selectedDateStr)} • ${filtered.length} ${currentLang === "hi" ? "प्रश्न" : "Questions"}`;

    if (filtered.length === 0) {
        feedContainer.innerHTML = `<div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-3xl p-10 text-center max-w-md mx-auto shadow-sm my-6"><div class="text-4xl mb-3">📂</div><h3 class="text-lg font-black text-slate-800 dark:text-white">${currentLang === "hi" ? "इस श्रेणी में कोई प्रश्न नहीं है।" : "No questions available for this category."}</h3></div>`;
        return;
    }

    let html = "";
    filtered.forEach((card, idx) => {
        const docId = card.id ? `daily_news_${card.id}` : `daily_news_temp-${idx}`;
        const displayCat = currentLang === "hi" ? card.category_hi || card.category || "" : card.category || "";
        const mcqData = currentLang === "hi" ? card.mcq_hi || card.mcq || {} : card.mcq || {};
        const safeExp = encodeURIComponent(mcqData?.explanation || "").replace(/'/g, "%27");
        const correctIdx = Number(mcqData?.correctIndex) || 0;

        html += `
        <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-5 md:p-6 rounded-2xl shadow-sm" id="dailyQuizCard-${idx}" data-docid="${escapeHtml(docId)}">
            <div class="mb-3 flex items-center justify-between gap-2 flex-wrap">
                <span class="text-[10px] font-black uppercase text-indigo-700 dark:text-indigo-400 bg-indigo-100 dark:bg-indigo-900/50 px-2 py-0.5 rounded">Q${idx + 1} of ${filtered.length}</span>
                ${displayCat ? `<span class="text-[10px] font-bold uppercase text-slate-400">${escapeHtml(displayCat)}</span>` : ""}
            </div>
            <h4 class="font-black text-slate-900 dark:text-white text-sm md:text-base mb-4 leading-snug">${formatUIText(mcqData.question || card.oneLiner)}</h4>
            <div class="space-y-2" id="dailyQuizOptions-${idx}">
                ${(mcqData.options || [])
                    .map(
                        (opt, oIdx) => `
                    <button onclick="handleDailyRapidAnswer(event, '${escapeJsStr(docId)}', ${idx}, ${oIdx}, ${correctIdx}, '${safeExp}')" class="w-full text-left bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 hover:border-indigo-400 text-slate-700 dark:text-slate-300 font-bold text-xs md:text-sm p-3 rounded-xl transition flex items-center justify-between shadow-xs daily-q-opt-${idx} disabled:cursor-not-allowed">
                        <span>${String.fromCharCode(65 + oIdx)}. ${formatUIText(opt)}</span><span class="status-marker text-xs font-black"></span>
                    </button>`
                    )
                    .join("")}
            </div>
            <div id="dailyQuizExp-${idx}" class="hidden mt-3.5 p-3 rounded-xl text-xs leading-relaxed font-semibold"></div>
        </div>`;
    });

    feedContainer.innerHTML = html;

    filtered.forEach((card, idx) => {
        const docId = card.id ? `daily_news_${card.id}` : `daily_news_temp-${idx}`;
        const pastAns = saved.answers?.[docId];
        if (pastAns !== undefined) {
            const mcqData = currentLang === "hi" ? card.mcq_hi || card.mcq || {} : card.mcq || {};
            const safeExp = encodeURIComponent(mcqData?.explanation || "").replace(/'/g, "%27");
            restoreDailyRapidAnswerUI(idx, pastAns, Number(mcqData?.correctIndex) || 0, safeExp);
        }
    });
}

window.handleDailyRapidAnswer = function (e, docId, uiIdx, selIdx, corIdx, encodedExp) {
    const btns = document.querySelectorAll(`.daily-q-opt-${uiIdx}`);
    if (!btns.length || btns[0].disabled) return;

    const isRight = selIdx === corIdx;
    const saved = JSON.parse(localStorage.getItem(getDailyQuizStorageKey()) || '{"correct":0,"attempted":0,"answers":{}}');
    if (saved.answers[docId] === undefined) {
        saved.attempted++;
        if (isRight) saved.correct++;
        saved.answers[docId] = selIdx;
        saved.lastUpdated = Date.now();
        localStorage.setItem(getDailyQuizStorageKey(), JSON.stringify(saved));
    }

    const scoreBadge = document.getElementById("dailyQuizScoreBadge");
    if (scoreBadge) scoreBadge.textContent = `Score: ${saved.correct}/${saved.attempted}`;
    playQuizFeedback(isRight);
    updateLocalStudyTracker(true, isRight);
    restoreDailyRapidAnswerUI(uiIdx, selIdx, corIdx, encodedExp);
    if (typeof window.trackStenoEvent === "function" && saved.attempted === allArticlesCache.length) {
        window.trackStenoEvent("quiz_completed", { quiz_type: "daily_rapid", date: selectedDateStr, score: saved.correct, total: saved.attempted });
    }

    if (!readArticlesSet.has(docId)) {
        readArticlesSet.add(docId);
        updateProgress();
    }
};

function restoreDailyRapidAnswerUI(uiIdx, selIdx, corIdx, encodedExp) {
    const btns = document.querySelectorAll(`.daily-q-opt-${uiIdx}`);
    const expContainer = document.getElementById(`dailyQuizExp-${uiIdx}`);
    if (!btns.length || !expContainer) return;

    btns.forEach((b) => {
        b.disabled = true;
        b.classList.add("opacity-50");
    });

    const correctText = currentLang === "hi" ? "✅ सही" : "✅ Correct";
    const incorrectText = currentLang === "hi" ? "❌ गलत" : "❌ Incorrect";

    if (selIdx === corIdx) {
        btns[selIdx].classList.remove("opacity-50");
        btns[selIdx].className = `w-full text-left font-bold text-xs md:text-sm p-3 rounded-xl transition flex items-center justify-between shadow-xs border border-emerald-500 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-900 dark:text-emerald-300 daily-q-opt-${uiIdx} disabled:cursor-not-allowed`;
        btns[selIdx].querySelector(".status-marker").textContent = correctText;
        expContainer.className = "mt-3.5 p-3 rounded-xl text-xs leading-relaxed font-semibold bg-emerald-50 dark:bg-emerald-900/30 text-emerald-900 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 block";
    } else {
        btns[selIdx].classList.remove("opacity-50");
        btns[selIdx].className = `w-full text-left font-bold text-xs md:text-sm p-3 rounded-xl transition flex items-center justify-between shadow-xs border border-rose-500 bg-rose-50 dark:bg-rose-900/30 text-rose-900 dark:text-rose-300 daily-q-opt-${uiIdx} disabled:cursor-not-allowed`;
        btns[selIdx].querySelector(".status-marker").textContent = incorrectText;

        if (btns[corIdx]) {
            btns[corIdx].classList.remove("opacity-50");
            btns[corIdx].className = `w-full text-left font-bold text-xs md:text-sm p-3 rounded-xl transition flex items-center justify-between shadow-xs border border-emerald-500 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-900 dark:text-emerald-300 daily-q-opt-${uiIdx} disabled:cursor-not-allowed`;
            btns[corIdx].querySelector(".status-marker").textContent = correctText;
        }
        expContainer.className = "mt-3.5 p-3 rounded-xl text-xs leading-relaxed font-semibold bg-rose-50 dark:bg-rose-900/30 text-rose-900 dark:text-rose-300 border border-rose-200 dark:border-rose-800 block";
    }
    expContainer.innerHTML = formatUIText(decodeURIComponent(encodedExp));
}

function renderFeedCards() {
    const feedContainer = document.getElementById("dailyFeedView");
    feedContainer.innerHTML = "";
    const filtered = activeCategoryFilter === "all" ? allArticlesCache : allArticlesCache.filter((item) => item.category === activeCategoryFilter);

    if (filtered.length === 0 && allArticlesCache.length > 0) {
        feedContainer.innerHTML = `<div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-3xl p-10 text-center max-w-md mx-auto shadow-sm my-6"><div class="text-4xl mb-3">📂</div><h3 class="text-lg font-black text-slate-800 dark:text-white">${currentLang === "hi" ? "इस श्रेणी में कोई समाचार नहीं है।" : "No news available for this category."}</h3></div>`;
        return;
    }

    const impactLabel = currentLang === "hi" ? "💡 प्रभाव:" : "💡 Impact:";
    const staticContextLabel = currentLang === "hi" ? "स्थैतिक संदर्भ (Static Context)" : "Static Context Box";
    const testFactLabel = currentLang === "hi" ? "तथ्य का परीक्षण करें" : "Test Fact";
    const liveVerifLabel = currentLang === "hi" ? "लाइव सत्यापन क्विज़" : "Live Verification Quiz";
    const backToNotesLabel = currentLang === "hi" ? "नोट्स पर वापस जाएं" : "Read Notes";
    const tryAgainLabel = currentLang === "hi" ? "पुनः प्रयास करें" : "Try Again";

    let html = "";
    filtered.forEach((card, idx) => {
        const docId = card.id ? `daily_news_${card.id}` : `daily_news_temp-${idx}`;
        const dailyIndex = idx + 1;

        const displayCat = currentLang === "hi" ? card.category_hi || card.category || "" : card.category || "";
        const displaySub = currentLang === "hi" ? card.subCategory_hi || card.subCategory || "" : card.subCategory || "";
        const displayHeadline = currentLang === "hi" ? card.oneLiner_hi || card.oneLiner || "" : card.oneLiner || "";
        const displayImpact = currentLang === "hi" ? card.impact_hi || card.impact || "" : card.impact || "";
        const displayBullets = (currentLang === "hi" ? card.contextBullets_hi || card.contextBullets || [] : card.contextBullets || []).filter((b) => b.trim() !== "");
        const mcqData = currentLang === "hi" ? card.mcq_hi || card.mcq || {} : card.mcq || {};
        const staticBoxText = currentLang === "hi" ? card.staticBox_hi?.facts || card.staticBox?.facts || "" : card.staticBox?.facts || "";

        const safeEmoji = card.emoji || "📰";
        const exams = card.targetExams ? card.targetExams.join(" • ") : "SSC • Banking • Railways";
        const safeExp = encodeURIComponent(mcqData?.explanation || "").replace(/'/g, "%27");
        const correctIdx = Number(mcqData?.correctIndex) || 0;

        const isRead = readArticlesSet.has(docId);
        const btnClass = isRead
            ? "bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-400 border-emerald-300 dark:border-emerald-700"
            : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600 hover:bg-slate-200 dark:hover:bg-slate-700";
        const readBtnText = isRead ? (currentLang === "hi" ? "✅ पूर्ण" : "✅ Completed") : currentLang === "hi" ? "पढ़ा हुआ चिह्नित करें" : "Mark as Read";

        const isBkmrk = savedBookmarks.includes(docId);
        const bkmrkClass = isBkmrk ? "bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-400" : "text-slate-600 dark:text-slate-400";
        const bkmrkText = isBkmrk ? (currentLang === "hi" ? "🔖 सहेजा गया" : "🔖 Saved") : currentLang === "hi" ? "🔖 सहेजें" : "🔖 Save";

        const bulletsHtml = displayBullets
            .map((b) => `<li class="flex items-start gap-2 text-slate-700 dark:text-slate-300 text-xs md:text-sm leading-relaxed font-medium"><span class="text-indigo-500 font-black mt-0.5">📌</span><span>${formatUIText(b)}</span></li>`)
            .join("");

        let dataTableHtml = "";
        if (card.dataTable && Array.isArray(card.dataTable) && card.dataTable.length > 0) {
            dataTableHtml = `<div class="mt-3 overflow-x-auto border border-slate-200 dark:border-slate-700 rounded-lg"><table class="w-full text-left text-xs bg-white dark:bg-slate-800">`;
            card.dataTable.forEach((row, rIdx) => {
                const bg = rIdx === 0 ? "bg-indigo-600 text-white font-black" : rIdx % 2 === 0 ? "bg-slate-50 dark:bg-slate-800/50" : "bg-transparent";
                const textC = rIdx === 0 ? "text-white" : "text-slate-700 dark:text-slate-300";
                dataTableHtml += `<tr class="${bg} ${textC} border-b border-slate-200 dark:border-slate-700 last:border-0">`;
                Object.values(row).forEach((val) => {
                    dataTableHtml += `<td class="p-2 whitespace-nowrap">${formatUIText(val)}</td>`;
                });
                dataTableHtml += `</tr>`;
            });
            dataTableHtml += `</table></div>`;
        }

        const staticBoxHtml = staticBoxText
            ? `<div class="mt-3.5 bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-800/60 rounded-xl p-3 flex items-start gap-2.5 shadow-xs"><span class="text-indigo-600 dark:text-indigo-400 text-base mt-0.5 flex-shrink-0">🧠</span><div class="flex-grow"><span class="text-[9px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300 block mb-0.5">${staticContextLabel}</span><p class="text-xs font-semibold text-slate-700 dark:text-slate-200 leading-snug">${formatUIText(staticBoxText)}</p></div></div>`
            : "";

        html += `
        <div class="perspective-1000 w-full transition-all duration-300 ${isRead ? "card-completed" : ""}" id="cardContainer-${idx}" data-docid="${escapeHtml(docId)}">
            <div class="flip-card-inner relative w-full transform-style-3d bg-transparent rounded-3xl transition-all duration-500">
                <div class="flip-card-front bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-3xl flex flex-col justify-between min-h-[400px] max-h-[540px] shadow-sm hover:shadow-md transition">
                    <div class="flex-grow drag-scroll-zone hide-scrollbar p-5 md:p-6 pb-2">
                        <div class="flex flex-wrap items-center justify-between gap-2 mb-3 border-b border-slate-100 dark:border-slate-700/80 pb-2.5">
                            <div class="flex items-center gap-2">
                                <span class="bg-indigo-600 text-white text-[10px] font-black px-2 py-1 rounded-md">CARD #${dailyIndex}</span>
                                <span class="text-xl hidden md:inline">${safeEmoji}</span>
                                <div class="flex flex-col">
                                    <span class="text-slate-900 dark:text-white font-black text-xs uppercase tracking-tight">${escapeHtml(displayCat)}</span>
                                    <span class="text-indigo-600 dark:text-indigo-400 text-[10px] font-bold uppercase tracking-wider">${escapeHtml(displaySub)}</span>
                                </div>
                            </div>
                            <div class="flex items-center gap-2">
                                <span class="text-slate-500 dark:text-slate-400 text-[9px] font-black tracking-widest bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-0.5 rounded-full uppercase">🎯 ${escapeHtml(exams)}</span>
                                <button id="btnBookmark-${idx}" onclick="event.stopPropagation(); toggleBookmark(event, '${escapeJsStr(docId)}', 'btnBookmark-${idx}');" class="text-[10px] font-bold border border-slate-200 dark:border-slate-600 px-2 py-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700 transition ${bkmrkClass} cursor-pointer">${bkmrkText}</button>
                            </div>
                        </div>
                        ${displayImpact ? `<div class="bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-bold px-2.5 py-1 rounded-lg inline-block mb-3">${impactLabel} ${escapeHtml(displayImpact)}</div>` : ""}
                        <h3 class="text-base md:text-lg font-black text-slate-900 dark:text-white leading-snug mb-3">${formatUIText(displayHeadline)}</h3>
                        <ul class="space-y-2 mb-2">${bulletsHtml}</ul>
                        ${dataTableHtml}
                        ${staticBoxHtml}
                    </div>
                    <div class="flex-shrink-0 border-t border-slate-100 dark:border-slate-700/80 p-4 md:p-5 flex items-center justify-between gap-2 cursor-pointer bg-slate-50/50 dark:bg-slate-800 rounded-b-3xl" onclick="flipCard(${idx})">
                        <div class="flex gap-2 w-full">
                            <button class="flex-1 justify-center flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-sm transition"><span>🔄</span> ${testFactLabel}</button>
                            <button id="btnRead-${idx}" onclick="event.stopPropagation(); markAsRead('${escapeJsStr(docId)}', ${idx});" class="flex-1 justify-center flex items-center gap-1.5 border font-bold text-xs px-4 py-2.5 rounded-xl shadow-sm transition ${btnClass}">${readBtnText}</button>
                        </div>
                    </div>
                </div>

                <div class="flip-card-back bg-slate-50 dark:bg-slate-900 border border-indigo-200 dark:border-slate-700 rounded-3xl shadow-sm flex flex-col justify-between min-h-[400px] max-h-[540px] hover:shadow-md transition">
                    <div class="flex-grow drag-scroll-zone hide-scrollbar p-5 md:p-6 pb-2">
                        <div class="flex justify-between items-center mb-3 border-b border-indigo-100 dark:border-indigo-800 pb-2">
                            <span class="text-[9px] font-black uppercase tracking-widest text-indigo-700 dark:text-indigo-400 bg-indigo-100 dark:bg-indigo-900/50 px-2 py-1 rounded-md">${liveVerifLabel} #${dailyIndex}</span>
                        </div>
                        <h4 class="font-black text-slate-900 dark:text-white text-sm md:text-base mb-3 leading-snug">${formatUIText(mcqData?.question)}</h4>
                        <div id="mcqOptions-${idx}" class="space-y-2">
                            ${(mcqData?.options || [])
                                .map(
                                    (opt, oIdx) =>
                                        `<button onclick="handleOptionSelect(event, '${escapeJsStr(docId)}', ${idx}, ${oIdx}, ${correctIdx}, '${safeExp}')" class="w-full text-left bg-white dark:bg-slate-800 border-2 border-slate-100 dark:border-slate-600 hover:border-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 text-slate-700 dark:text-slate-300 font-bold text-xs md:text-sm p-3 rounded-xl transition flex items-center justify-between shadow-xs cursor-pointer disabled:cursor-not-allowed"><span>${String.fromCharCode(65 + oIdx)}. ${formatUIText(opt)}</span><span class="status-marker text-xs font-black"></span></button>`
                                )
                                .join("")}
                        </div>
                        <div id="mcqFeedback-${idx}" class="hidden mt-3 p-3 rounded-xl text-xs md:text-sm leading-relaxed font-semibold shadow-inner flex-col gap-1.5 items-start"><div id="mcqFeedbackText-${idx}"></div></div>
                    </div>
                    <div class="flex-shrink-0 border-t border-indigo-100 dark:border-indigo-800 p-4 md:p-5 flex items-center justify-between w-full gap-2 cursor-pointer bg-slate-100/50 dark:bg-slate-900 rounded-b-3xl" onclick="flipCard(${idx})">
                        <button id="btnTryAgain-${idx}" onclick="event.stopPropagation(); resetQuiz(${idx});" class="hidden flex-1 justify-center items-center gap-1 bg-white dark:bg-slate-800 hover:bg-slate-100 text-slate-800 dark:text-slate-200 px-4 py-2.5 rounded-xl text-xs font-bold transition shadow-xs border border-slate-200 dark:border-slate-700 cursor-pointer"><span>🔄</span> ${tryAgainLabel}</button>
                        <button class="flex-1 justify-center items-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-xs font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 shadow-xs px-4 py-2.5 rounded-xl transition">&larr; ${backToNotesLabel}</button>
                    </div>
                </div>
            </div>
        </div>`;
    });

    feedContainer.innerHTML = "";
    const tempDiv = document.createElement("div");
    tempDiv.innerHTML = html;
    const allNewCards = Array.from(tempDiv.children);
    let chunkIndex = 0;
    function renderChunk() {
        const end = Math.min(chunkIndex + 5, allNewCards.length);
        for (let i = chunkIndex; i < end; i++) feedContainer.appendChild(allNewCards[i]);
        chunkIndex += 5;
        if (chunkIndex < allNewCards.length) requestAnimationFrame(renderChunk);
    }
    requestAnimationFrame(renderChunk);
}

window.flipCard = function (idx) {
    document.getElementById(`cardContainer-${idx}`)?.querySelector(".flip-card-inner")?.classList.toggle("rotate-y-180");
};

window.handleOptionSelect = function (e, docId, uiIdx, selIdx, corIdx, encodedExp) {
    const container = document.getElementById(`mcqOptions-${uiIdx}`);
    const buttons = container.querySelectorAll("button");
    const feedback = document.getElementById(`mcqFeedback-${uiIdx}`);
    const feedbackText = document.getElementById(`mcqFeedbackText-${uiIdx}`);
    if (buttons[0].disabled) return;

    buttons.forEach((b) => {
        b.disabled = true;
        b.classList.add("opacity-50");
    });

    const correctText = currentLang === "hi" ? "✅ सही" : "✅ Correct";
    const incorrectText = currentLang === "hi" ? "❌ गलत" : "❌ Incorrect";
    const expCorrectPrefix = currentLang === "hi" ? "शानदार!" : "Excellent!";
    const expIncorrectPrefix = currentLang === "hi" ? "गलत।" : "Incorrect.";
    const isRight = selIdx === corIdx;

    playQuizFeedback(isRight);
    if (isRight) {
        buttons[selIdx].classList.remove("opacity-50");
        buttons[selIdx].classList.replace("border-slate-100", "border-emerald-500");
        buttons[selIdx].classList.replace("dark:border-slate-600", "dark:border-emerald-500");
        buttons[selIdx].classList.add("bg-emerald-50", "dark:bg-emerald-900/30", "text-emerald-900", "dark:text-emerald-400");
        buttons[selIdx].querySelector(".status-marker").textContent = correctText;
        feedback.className = "mt-3 p-3 rounded-xl text-xs md:text-sm leading-relaxed font-semibold flex flex-col gap-1.5 items-start bg-emerald-100 dark:bg-emerald-900/50 text-emerald-900 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-700 shadow-inner";
        feedbackText.innerHTML = `<strong class="text-emerald-700 dark:text-emerald-400 block mb-1">${expCorrectPrefix}</strong> ${formatUIText(decodeURIComponent(encodedExp))}`;
    } else {
        buttons[selIdx].classList.remove("opacity-50");
        buttons[selIdx].classList.replace("border-slate-100", "border-rose-500");
        buttons[selIdx].classList.replace("dark:border-slate-600", "dark:border-rose-500");
        buttons[selIdx].classList.add("bg-rose-50", "dark:bg-rose-900/30", "text-rose-900", "dark:text-rose-400");
        buttons[selIdx].querySelector(".status-marker").textContent = incorrectText;

        buttons[corIdx].classList.remove("opacity-50");
        buttons[corIdx].classList.replace("border-slate-100", "border-emerald-500");
        buttons[corIdx].classList.replace("dark:border-slate-600", "dark:border-emerald-500");
        buttons[corIdx].classList.add("bg-emerald-50", "dark:bg-emerald-900/30", "text-emerald-900", "dark:text-emerald-400");
        buttons[corIdx].querySelector(".status-marker").textContent = correctText;

        feedback.className = "mt-3 p-3 rounded-xl text-xs md:text-sm leading-relaxed font-semibold flex flex-col gap-1.5 items-start bg-rose-100 dark:bg-rose-900/50 text-rose-900 dark:text-rose-400 border border-rose-300 dark:border-rose-700 shadow-inner";
        feedbackText.innerHTML = `<strong class="text-rose-700 dark:text-rose-400 block mb-1">${expIncorrectPrefix}</strong> ${formatUIText(decodeURIComponent(encodedExp))}`;
    }

    updateLocalStudyTracker(true, isRight);
    const btnTryAgain = document.getElementById(`btnTryAgain-${uiIdx}`);
    if (btnTryAgain) {
        btnTryAgain.classList.remove("hidden");
        btnTryAgain.classList.add("flex");
    }
    if (!readArticlesSet.has(docId)) markAsRead(docId, uiIdx);
};

window.resetQuiz = function (uiIdx) {
    const container = document.getElementById(`mcqOptions-${uiIdx}`);
    const buttons = container.querySelectorAll("button");
    const feedback = document.getElementById(`mcqFeedback-${uiIdx}`);
    buttons.forEach((b) => {
        b.disabled = false;
        b.classList.remove("opacity-50", "bg-emerald-50", "bg-rose-50", "dark:bg-emerald-900/30", "dark:bg-rose-900/30", "text-emerald-900", "text-rose-900", "dark:text-emerald-400", "dark:text-rose-400", "border-emerald-500", "dark:border-emerald-500", "border-rose-500", "dark:border-rose-500");
        b.classList.add("bg-white", "dark:bg-slate-800", "border-slate-100", "dark:border-slate-600", "text-slate-700", "dark:text-slate-300");
        b.querySelector(".status-marker").textContent = "";
    });
    feedback.classList.add("hidden");
    feedback.classList.remove("flex");
    const btnTryAgain = document.getElementById(`btnTryAgain-${uiIdx}`);
    if (btnTryAgain) {
        btnTryAgain.classList.remove("flex");
        btnTryAgain.classList.add("hidden");
    }
};

// ==========================================
// 12. INSTANT 1-PAGE ONE-LINER VECTOR PDF STUDIO (ZERO MODAL GATE + QR + SCREEN-ONLY PROMO)
// ==========================================
window.generateDailyOneLinerPDF = function () {
    if (allArticlesCache.length === 0) return alert(currentLang === "hi" ? "PDF बनाने के लिए कोई समाचार उपलब्ध नहीं है।" : "No news available to generate One-Liner PDF.");
    if (typeof window.trackStenoEvent === "function") {
        window.trackStenoEvent("daily_oneliner_pdf_open", { date: selectedDateStr, lang: currentLang, cards: allArticlesCache.length });
    }

    const win = window.open("", "_blank");
    if (!win) {
        alert("Pop-up blocked! Please allow pop-ups for stenogym.com to open your instant One-Liner PDF.");
        return;
    }

    const isHi = currentLang === "hi";
    const cfg = window.STENOGYM_CONFIG || {
        siteUrl: "https://stenogym.com",
        social: {
            telegram: "https://t.me/stenogym",
            facebook: "https://www.facebook.com/stenogym",
            youtube: "https://youtube.com/@stenogym",
            instagram: "https://www.instagram.com/stenogym"
        }
    };
    const logoDataUrl = typeof stenogymLogoBase64 !== "undefined" ? stenogymLogoBase64 : "";

    const formatHighlight = (text) => {
        if (!text) return "";
        return escapeHtml(text)
            .replace(/\*\*\*(.+?)\*\*\*/g, "**$1**")
            .replace(/\*\*(.+?)\*\*(?!\*)/g, (_, p1) => {
                const c = p1.replace(/\*/g, "").trim();
                const isNum = /^[\₹\$€£]?\d+[\d.,]*%?(st|nd|rd|th)?(\s*(Crore|Lakh|Million|Billion))?$/i.test(c) || !isNaN(parseFloat(c));
                return `<span class="${isNum ? "kw-rose" : "kw-blue"}">${p1}</span>`;
            })
            .replace(/(^|[\s(\['"“‘>—–:\/\-])\*([^*\n]+?)\*/g, (_, pre, txt) => `${pre}${txt.trim()}`);
    };

    const groupedData = allArticlesCache.reduce((acc, item) => {
        const c = (isHi ? item.category_hi : item.category) || item.category || "General";
        if (!acc[c]) acc[c] = [];
        acc[c].push(item);
        return acc;
    }, {});
    const sortedCategories = Object.keys(groupedData).sort();
    const palette = [
        { hex: "#059669", numBg: "#d1fae5", numTxt: "#065f46" },
        { hex: "#4f46e5", numBg: "#e0e7ff", numTxt: "#3730a3" },
        { hex: "#e11d48", numBg: "#ffe4e6", numTxt: "#9f1239" },
        { hex: "#d97706", numBg: "#fef3c7", numTxt: "#92400e" },
        { hex: "#7c3aed", numBg: "#ede9fe", numTxt: "#5b21b6" },
        { hex: "#0284c7", numBg: "#e0f2fe", numTxt: "#075985" }
    ];

    const liveQuizUrl = `${cfg.siteUrl}/daily/${encodeURIComponent(selectedDateStr)}`;
    const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=140x140&margin=2&color=0f172a&bgcolor=ffffff&data=${encodeURIComponent(liveQuizUrl)}`;
    const displayDate = formatISTDisplay(selectedDateStr);

    let runningNum = 1;
    let sectionsHtml = "";
    sortedCategories.forEach((cat, sIdx) => {
        const p = palette[sIdx % palette.length];
        const items = groupedData[cat];
        const secEmoji = items[0]?.emoji || "📌";
        sectionsHtml += `
        <div class="cat-bar" style="background:${p.hex};">
            <span>${sIdx + 1}. ${secEmoji} ${escapeHtml(cat)}</span>
            <span class="cat-count">${items.length} ${isHi ? "वन-लाइनर" : (items.length === 1 ? "One-Liner" : "One-Liners")}</span>
        </div>
        <ul class="ol-list">`;

        items.forEach((card) => {
            const hLine = isHi ? card.oneLiner_hi || card.oneLiner || "" : card.oneLiner || "";
            if (!hLine.trim()) return;
            sectionsHtml += `
            <li class="ol-item atomic-unit">
                <span class="ol-num" style="background:${p.numBg};color:${p.numTxt};">${runningNum++}</span>
                <span class="ol-text">${formatHighlight(hLine)}</span>
            </li>`;
        });
        sectionsHtml += `</ul>`;
    });

    win.document.title = `Stenogym_OneLiner_CA_${selectedDateStr}_${isHi ? "HI" : "EN"}`;
    const styleEl = win.document.createElement("style");
    styleEl.textContent = `
        @page { size: A4; margin: 7.5mm 8mm 10mm 8mm; @bottom-right { content: "Page " counter(page) " of " counter(pages); font-family: 'Segoe UI', Arial, sans-serif; font-size: 7.8pt; font-weight: 800; color: #334155; padding-right: 1mm; padding-top: 1mm; } }
        * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        body { font-family: 'Segoe UI', system-ui, -apple-system, 'Noto Sans Devanagari', Arial, sans-serif; color: #0f172a; margin: 0; padding: 0; background: #e2e8f0; }
        .atomic-unit { page-break-inside: avoid; break-inside: avoid; }
        .toolbar { position: sticky; top: 0; background: #0f172a; color: #fff; padding: 10px 18px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; z-index: 999; font-size: 12px; border-bottom: 2px solid #4f46e5; box-shadow: 0 4px 16px rgba(15, 23, 42, 0.25); }
        .toolbar-left { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
        .toolbar-badge { background: rgba(16, 185, 129, 0.18); color: #6ee7b7; border: 1px solid rgba(16, 185, 129, 0.4); padding: 3px 9px; border-radius: 999px; font-size: 10px; font-weight: 900; letter-spacing: 0.5px; text-transform: uppercase; }
        .btn-print { background: #10b981; color: #0f172a; border: none; padding: 8px 18px; border-radius: 8px; font-weight: 900; cursor: pointer; font-size: 13px; white-space: nowrap; box-shadow: 0 2px 10px rgba(16, 185, 129, 0.35); }
        .btn-print:hover { background: #34d399; }
        .screen-only-promo { max-width: 820px; margin: 16px auto 0 auto; background: linear-gradient(135deg, #1e1b4b 0%, #312e81 55%, #0f172a 100%); color: #ffffff; border-radius: 16px; padding: 14px 16px; border: 1px solid rgba(129, 140, 248, 0.35); box-shadow: 0 10px 25px rgba(15, 23, 42, 0.16); }
        .promo-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
        .promo-kicker { font-size: 11px; font-weight: 900; letter-spacing: 0.4px; color: #fde68a; }
        .promo-note { font-size: 10px; font-weight: 700; color: #a5b4fc; background: rgba(255, 255, 255, 0.08); padding: 3px 9px; border-radius: 999px; }
        .promo-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
        @media (max-width: 720px) { .promo-grid { grid-template-columns: 1fr; } .screen-only-promo { margin: 12px 10px 0 10px; } }
        .promo-card { background: rgba(255, 255, 255, 0.09); border: 1px solid rgba(255, 255, 255, 0.16); border-radius: 12px; padding: 11px 12px; display: flex; flex-direction: column; justify-content: space-between; gap: 8px; }
        .promo-card-title { font-size: 12px; font-weight: 900; color: #ffffff; line-height: 1.3; }
        .promo-card-desc { font-size: 10.5px; color: #cbd5e1; line-height: 1.4; margin-top: 3px; }
        .promo-card-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
        .promo-btn { display: inline-block; text-decoration: none; font-size: 10.5px; font-weight: 900; padding: 6px 10px; border-radius: 8px; cursor: pointer; border: none; }
        .promo-btn-amber { background: #fbbf24; color: #0f172a; }
        .promo-btn-copy { background: rgba(20, 184, 166, 0.22); color: #99f6e4; border: 1px dashed #2dd4bf; }
        .promo-btn-sky { background: #0284c7; color: #ffffff; }
        .page-watermark { position: fixed; top: 52%; left: 50%; transform: translate(-50%, -50%) rotate(-24deg); pointer-events: none; z-index: 40; opacity: 0.045; font-size: 62px; font-weight: 900; letter-spacing: 8px; color: #1e1b4b; }
        .wm-logo { width: 240px; height: 240px; object-fit: contain; }
        .page-border, .page-footer { display: none; }
        .wrap { max-width: 820px; margin: 16px auto 34px auto; background: #ffffff; border: 2px solid #0f172a; box-shadow: 0 12px 35px rgba(15, 23, 42, 0.14); }
        .print-layout { width: 100%; border-collapse: collapse; }
        .content-cell { padding: 18px 22px 20px 22px; }
        .sheet-header { display: flex; justify-content: space-between; align-items: center; gap: 14px; border-bottom: 2.5px solid #0f172a; padding-bottom: 11px; margin-bottom: 10px; }
        .hdr-left { border-left: 6px solid #4f46e5; padding-left: 12px; }
        .hdr-brand { font-size: 11px; font-weight: 900; letter-spacing: 1.5px; color: #4f46e5; text-transform: uppercase; }
        .hdr-title { font-size: 20px; font-weight: 900; color: #0f172a; margin: 2px 0 3px 0; letter-spacing: -0.3px; }
        .hdr-meta { font-size: 10px; font-weight: 700; color: #475569; }
        .hdr-meta strong { color: #0f172a; }
        .qr-card { display: flex; align-items: center; gap: 8px; background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 6px 8px; flex-shrink: 0; text-decoration: none; color: #0f172a; }
        .qr-img-box { width: 54px; height: 54px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 6px; display: flex; align-items: center; justify-content: center; overflow: hidden; flex-shrink: 0; }
        .qr-img-box img { width: 52px; height: 52px; display: block; }
        .qr-text { font-size: 9px; line-height: 1.3; max-width: 96px; }
        .qr-text strong { display: block; font-size: 9.5px; color: #1e1b4b; font-weight: 900; margin-bottom: 2px; }
        .qr-text span { color: #475569; font-weight: 700; }
        .quiz-cta-strip { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; background: #eef2ff; border: 1.2px solid #c7d2fe; border-radius: 8px; padding: 7px 12px; margin-bottom: 12px; font-size: 10.2px; font-weight: 800; }
        .quiz-cta-link { display: inline-flex; align-items: center; gap: 5px; background: #4f46e5; color: #ffffff; text-decoration: none; padding: 4px 10px; border-radius: 6px; font-size: 10px; font-weight: 900; }
        .tg-top-link { color: #0369a1; text-decoration: none; font-weight: 900; font-size: 10px; }
        .cat-bar { display: flex; justify-content: space-between; align-items: center; color: #ffffff; padding: 5px 11px; border-radius: 5px; font-size: 10.8px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.4px; margin: 11px 0 6px 0; page-break-after: avoid; }
        .cat-count { background: rgba(255, 255, 255, 0.22); padding: 1.5px 7px; border-radius: 999px; font-size: 9px; }
        .ol-list { list-style: none; margin: 0 0 6px 0; padding: 0; }
        .ol-item { display: flex; align-items: flex-start; gap: 8px; padding: 6px 9px; border-bottom: 1px solid #e2e8f0; font-size: 10.8px; line-height: 1.48; color: #1e293b; }
        .ol-item:nth-child(even) { background: #f8fafc; }
        .ol-item:last-child { border-bottom: none; }
        .ol-num { min-width: 19px; height: 19px; border-radius: 5px; font-size: 9.5px; font-weight: 900; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 1px; }
        .ol-text { flex: 1; font-weight: 600; }
        .kw-blue { color: #1d4ed8; font-weight: 800; }
        .kw-rose { color: #e11d48; font-weight: 800; }
        .upgrade-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 14px; }
        @media (max-width: 640px) { .upgrade-grid { grid-template-columns: 1fr; } .sheet-header { flex-direction: column; align-items: flex-start; } }
        .upgrade-box { border-radius: 9px; padding: 10px 12px; display: flex; flex-direction: column; justify-content: space-between; gap: 6px; }
        .upgrade-tg { background: #f0f9ff; border: 1.5px solid #7dd3fc; border-left: 4px solid #0284c7; }
        .upgrade-paid { background: #fffbeb; border: 1.5px solid #fcd34d; border-left: 4px solid #d97706; }
        .upgrade-kicker { font-size: 9px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.6px; }
        .upgrade-title { font-size: 11px; font-weight: 900; color: #0f172a; margin: 1px 0 2px 0; }
        .upgrade-desc { font-size: 9.5px; color: #334155; line-height: 1.4; }
        .upgrade-cta { display: inline-block; width: max-content; text-decoration: none; font-size: 9.8px; font-weight: 900; padding: 4px 10px; border-radius: 6px; margin-top: 2px; }
        .upgrade-cta-tg { background: #0284c7; color: #ffffff; }
        .upgrade-cta-paid { background: #d97706; color: #ffffff; }
        .gear-pdf-strip { margin-top: 9px; padding: 8px 12px; background: #f8fafc; border: 1px dashed #94a3b8; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 9.8px; font-weight: 700; color: #1e293b; }
        .gear-pdf-strip a { color: #4f46e5; font-weight: 900; text-decoration: none; }
        .code-chip { background: #fef3c7; color: #92400e; border: 1px solid #f59e0b; padding: 1px 6px; border-radius: 4px; font-weight: 900; font-family: monospace; }
        .social-signoff { margin-top: 8px; text-align: center; font-size: 9.3px; font-weight: 800; color: #475569; }
        .social-signoff a { color: #1e293b; text-decoration: none; margin: 0 5px; }
        .toast { display: none; position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%); background: #0f172a; color: #fff; padding: 10px 16px; border-radius: 10px; font-size: 12px; font-weight: 800; box-shadow: 0 10px 25px rgba(0, 0, 0, 0.25); z-index: 10000; }
        .toast.show { display: block; }
        @media print {
            body { background: #ffffff; }
            .toolbar, .screen-only-promo, .toast { display: none !important; }
            .wrap { max-width: 100%; margin: 0; border: none; box-shadow: none; }
            .page-border { display: block !important; position: fixed; top: 0; left: 0; right: 0; bottom: 9mm; border: 1.6px solid #0f172a; pointer-events: none; z-index: 50; }
            .page-footer { display: flex !important; position: fixed; left: 0; right: 26mm; bottom: 1.5mm; height: 6mm; padding: 0 1.5mm; align-items: center; justify-content: flex-start; background: #ffffff; z-index: 99; font-size: 7.6pt; font-weight: 800; }
            .page-footer a { text-decoration: none; color: #0f172a; margin-right: 9px; }
            .head-sp { height: 4mm; }
            .foot-sp { height: 14mm; }
            .content-cell { padding: 0 5.5mm; }
        }
    `;
    win.document.head.appendChild(styleEl);

    win.document.body.innerHTML = `
        <div class="toolbar">
            <div class="toolbar-left">
                <span class="toolbar-badge">⚡ ${isHi ? "त्वरित वन-लाइनर PDF" : "Instant One-Liner PDF"}</span>
                <span>${isHi ? "सेव करने से पहले <strong>Background graphics</strong> चालू करें और <strong>Headers and footers</strong> बंद करें" : "Enable <strong>Background graphics</strong> &amp; disable <strong>Headers and footers</strong> before saving"}</span>
            </div>
            <button class="btn-print" onclick="window.print()">🖨️ ${isHi ? "PDF सेव करें" : "Save as PDF"}</button>
        </div>

        <div class="screen-only-promo">
            <div class="promo-head">
                <span class="promo-kicker">⭐ ${isHi ? "त्वरित परीक्षा बूस्टर और विस्तृत PDF" : "Quick Exam Boosters &amp; Full Detailed PDF"}</span>
                <span class="promo-note">${isHi ? "प्रिंट/PDF सेव करते समय यह बॉक्स अपने-आप छिप जाएगा" : "Auto-hidden when saving/printing PDF — zero ink wasted"}</span>
            </div>
            <div class="promo-grid">
                <div class="promo-card">
                    <div>
                        <div class="promo-card-title">✈ ${isHi ? "पूरा विस्तृत PDF चाहिए?" : "Want the Complete Detailed PDF?"}</div>
                        <div class="promo-card-desc">${isHi ? "संपूर्ण विवरण, स्टेटिक GK बॉक्स, MCQs और Trap Alerts रोज़ मुफ़्त हमारे Telegram पर।" : "Full context bullets, Static GK boxes, MCQs &amp; Trap Alerts are posted free daily on Telegram."}</div>
                    </div>
                    <div class="promo-card-actions">
                        <a href="${cfg.social.telegram}" target="_blank" class="promo-btn promo-btn-sky">Join t.me/stenogym &rarr;</a>
                    </div>
                </div>
                <div class="promo-card">
                    <div>
                        <div class="promo-card-title">🔥 ${isHi ? "मासिक 12-श्रेणी मेगा PDF — ₹21" : "Monthly 12-Category Mega PDF — ₹21"}</div>
                        <div class="promo-card-desc">${isHi ? "पूरे महीने की खबरें 12 परीक्षा श्रेणियों में एक प्रिंट-रेडी बुक में।" : "All 30 days compiled into 12 exam categories in one print-ready revision book."}</div>
                    </div>
                    <div class="promo-card-actions">
                        <a href="${cfg.siteUrl}/current-affairs-archive" target="_blank" class="promo-btn promo-btn-amber">${isHi ? "आर्काइव देखें" : "Explore Archive"} &rarr;</a>
                    </div>
                </div>
                <div class="promo-card">
                    <div>
                        <div class="promo-card-title">🎯 ${isHi ? "टेस्टबुक पास प्रो — अतिरिक्त 10% छूट" : "Testbook Pass Pro — Extra 10% Off"}</div>
                        <div class="promo-card-desc">${isHi ? "SSC, बैंकिंग और RRB के 70,000+ फुल-लेंथ PYQ मॉक टेस्ट।" : "70,000+ SSC Stenographer, CGL, IBPS &amp; RRB timed PYQ mock tests."}</div>
                    </div>
                    <div class="promo-card-actions">
                        <button type="button" class="promo-btn promo-btn-copy" onclick="copyPdfCode('STENO10')">📋 Copy: STENO10</button>
                        <a href="${cfg.siteUrl}/gear.html#mocks" target="_blank" class="promo-btn promo-btn-amber">${isHi ? "ऑफ़र देखें" : "Check Offer"} &rarr;</a>
                    </div>
                </div>
            </div>
        </div>

        <div class="page-border" aria-hidden="true"></div>
        <div class="page-footer">
            <div>
                <a href="${cfg.siteUrl}" target="_blank">STENOGYM.COM</a>
                <a href="${cfg.social.telegram}" target="_blank" style="color:#0284c7;">✈ t.me/stenogym</a>
                <a href="${cfg.social.youtube}" target="_blank" style="color:#dc2626;">▶ @stenogym</a>
                <a href="${cfg.social.facebook}" target="_blank" style="color:#1877F2;">📘 /stenogym</a>
            </div>
        </div>
        <div class="page-watermark" aria-hidden="true">${logoDataUrl ? `<img src="${logoDataUrl}" class="wm-logo" />` : "STENOGYM"}</div>

        <div class="wrap">
            <table class="print-layout">
                <thead><tr><td><div class="head-sp"></div></td></tr></thead>
                <tfoot><tr><td><div class="foot-sp"></div></td></tr></tfoot>
                <tbody>
                    <tr>
                        <td class="content-cell">
                            <div class="sheet-header atomic-unit">
                                <div class="hdr-left">
                                    <div class="hdr-brand">✏️ STENOGYM &bull; ${isHi ? "दैनिक वन-लाइनर रिवीजन शीट" : "DAILY ONE-LINER REVISION SHEET"}</div>
                                    <h1 class="hdr-title">${escapeHtml(displayDate)} — ${isHi ? "करंट अफेयर्स" : "Current Affairs"}</h1>
                                    <div class="hdr-meta">
                                        <strong>${allArticlesCache.length} ${isHi ? "सत्यापित वन-लाइनर" : "Verified One-Liners"}</strong> &bull; SSC CGL, CHSL, Stenographer, IBPS PO/Clerk &amp; RRB NTPC &bull; PIB &amp; RBI
                                    </div>
                                </div>
                                <a href="${liveQuizUrl}" target="_blank" class="qr-card" title="Scan for Live Rapid Quiz & 2-Minute Audio Brief">
                                    <div class="qr-img-box">
                                        <img src="${qrImgUrl}" alt="QR Code for Live Quiz" onerror="this.style.display='none';this.nextElementSibling.style.display='block';" />
                                        <svg style="display:none;width:44px;height:44px;" viewBox="0 0 24 24" fill="#0f172a"><path d="M3 3h7v7H3V3zm2 2v3h3V5H5zm9-2h7v7h-7V3zm2 2v3h3V5h-3zM3 14h7v7H3v-7zm2 2v3h3v-3H5zm11 0h2v2h-2v-2zm-3-3h2v2h-2v-2zm5 0h3v3h-2v-1h-1v-2zm-5 5h3v3h-3v-3zm5 1h3v2h-3v-2z"/></svg>
                                    </div>
                                    <div class="qr-text">
                                        <strong>${isHi ? "क्विज़ स्कैन करें" : "Scan for Quiz"}</strong>
                                        <span>${isHi ? "लाइव MCQs व 2-मिनट ऑडियो" : "Live MCQs &amp; 2-Min Audio Brief"}</span>
                                    </div>
                                </a>
                            </div>

                            <div class="quiz-cta-strip atomic-unit">
                                <a href="${liveQuizUrl}" target="_blank" class="quiz-cta-link">
                                    ⚡ ${isHi ? "तैयारी जाँचें: आज का 2-मिनट रैपिड क्विज़ लाइव दें" : "Test Your Recall: Take Today's 2-Min Rapid Quiz Live"} &rarr;
                                </a>
                                <a href="${cfg.social.telegram}" target="_blank" class="tg-top-link">
                                    ✈ ${isHi ? "मुफ़्त विस्तृत PDF Telegram पर (t.me/stenogym)" : "Free Complete Detailed PDF on Telegram (t.me/stenogym)"} &rarr;
                                </a>
                            </div>

                            ${sectionsHtml}

                            <div class="upgrade-grid atomic-unit">
                                <div class="upgrade-box upgrade-tg">
                                    <div>
                                        <div class="upgrade-kicker" style="color:#0369a1;">✈ ${isHi ? "मुफ़्त दैनिक अपग्रेड" : "FREE DAILY UPGRADE"}</div>
                                        <div class="upgrade-title">${isHi ? "क्या आपको पूरा विस्तृत PDF चाहिए?" : "Want the Complete Detailed PDF?"}</div>
                                        <div class="upgrade-desc">${isHi ? "संपूर्ण संदर्भ बुलेट्स, स्टेटिक GK बॉक्स, परीक्षा MCQs और Trap Alerts हर सुबह हमारे आधिकारिक Telegram चैनल पर मुफ़्त पाएँ।" : "Get full Context Bullets, Static GK Boxes, Exam MCQs &amp; Trap Alerts free every morning on our official Telegram channel."}</div>
                                    </div>
                                    <a href="${cfg.social.telegram}" target="_blank" class="upgrade-cta upgrade-cta-tg">Join t.me/stenogym (Free) &rarr;</a>
                                </div>

                                <div class="upgrade-box upgrade-paid">
                                    <div>
                                        <div class="upgrade-kicker" style="color:#b45309;">🔥 ${isHi ? "प्रिंट-रेडी मासिक पैक" : "PRINT-READY MONTHLY PACK"}</div>
                                        <div class="upgrade-title">${isHi ? "पूरे 30 दिन, 12 श्रेणियों में — ₹21" : "All 30 Days in 12 Categories — ₹21"}</div>
                                        <div class="upgrade-desc">${isHi ? "SSC, IBPS और RRB परीक्षा से पहले 12 श्रेणियों में व्यवस्थित संपूर्ण मासिक प्रिंट-रेडी डाइजेस्ट से समय बचाएँ।" : "Save hours before SSC, IBPS &amp; RRB exams with our complete monthly print-ready digest organized into 12 focused sections."}</div>
                                    </div>
                                    <a href="${cfg.siteUrl}/current-affairs-archive" target="_blank" class="upgrade-cta upgrade-cta-paid">${isHi ? "2026–27 आर्काइव देखें" : "Explore 2026–27 Archive"} &rarr;</a>
                                </div>
                            </div>

                            <div class="gear-pdf-strip atomic-unit">
                                <span>🎯 <strong>${isHi ? "अनुशंसित मॉक पास और SSC/बैंकिंग पुस्तकें:" : "Recommended Mock Passes &amp; SSC/Banking Books:"}</strong> ${isHi ? "अतिरिक्त 10% छूट कोड" : "Extra 10% Off with Code"} <span class="code-chip">STENO10</span></span>
                                <a href="${cfg.siteUrl}/gear.html#mocks" target="_blank">${isHi ? "stenogym.com/gear पर देखें" : "View Vetted Shelf at stenogym.com/gear"} &rarr;</a>
                            </div>

                            <div class="social-signoff atomic-unit">
                                Follow Stenogym:
                                <a href="${liveQuizUrl}" target="_blank" style="color:#4f46e5;">🌐 stenogym.com</a> &bull;
                                <a href="${cfg.social.telegram}" target="_blank" style="color:#0284c7;">✈ Telegram</a> &bull;
                                <a href="${cfg.social.youtube}" target="_blank" style="color:#dc2626;">▶ YouTube</a> &bull;
                                <a href="${cfg.social.facebook}" target="_blank" style="color:#1877F2;">📘 Facebook</a> &bull;
                                <a href="${cfg.social.instagram}" target="_blank" style="color:#be1888;">📷 Instagram</a>
                            </div>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
        <div id="pdfToast" class="toast"></div>
    `;

    const helperScript = win.document.createElement("script");
    helperScript.textContent = `
        function copyPdfCode(code) {
            try { if (navigator.clipboard) navigator.clipboard.writeText(code); } catch (e) {}
            var t = document.getElementById('pdfToast');
            if (!t) return;
            t.textContent = '✅ Copied "' + code + '" — paste at checkout for extra 10% off!';
            t.classList.add('show');
            setTimeout(function() { t.classList.remove('show'); }, 2400);
        }
    `;
    win.document.body.appendChild(helperScript);
};
window.generateDailyPDF = window.generateDailyOneLinerPDF;

// ==========================================
// 13. COMPILATIONS SHELF (REST + 5m CACHE)
// ==========================================
let allDrillsSummaryCache = null;
let compilationsData = {};
let workingCompilationCards = [];
let currentCompilationPage = 1;
const COMPILATION_PER_PAGE = 20;
let compilationMode = "flip";
let currentCompIsQuizOnly = false;
let currentCompId = null;

async function fetchAllDrillsSummary(forceRefresh = false) {
    if (allDrillsSummaryCache && !forceRefresh) return allDrillsSummaryCache;
    if (!forceRefresh) {
        const cached = readSessionCache("sg_ca_drills_summary_v1");
        if (Array.isArray(cached) && cached.length > 0) {
            allDrillsSummaryCache = cached;
            return cached;
        }
    }
    const url = `${FIRESTORE_REST_BASE}:runQuery`;
    const payload = {
        structuredQuery: {
            select: {
                fields: [
                    { fieldPath: "date" },
                    { fieldPath: "cadence" },
                    { fieldPath: "count" },
                    { fieldPath: "folderName" },
                    { fieldPath: "displayTitle" },
                    { fieldPath: "deckMode" },
                    { fieldPath: "pdfEmbedUrl" },
                    { fieldPath: "pdfEmbedUrl_en" },
                    { fieldPath: "pdfEmbedUrl_hi" },
                    { fieldPath: "pdfLabel" },
                    { fieldPath: "folderPdfUrl_en" },
                    { fieldPath: "folderPdfUrl_hi" },
                    { fieldPath: "folderPdfLabel" },
                    { fieldPath: "isPaidBundle" },
                    { fieldPath: "bundlePrice" },
                    { fieldPath: "youtubeUrl" },
                    { fieldPath: "timestamp" }
                ]
            },
            from: [{ collectionId: "ca_drills" }],
            where: { fieldFilter: { field: { fieldPath: "docType" }, op: "EQUAL", value: { stringValue: "summary" } } }
        }
    };
    const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error("Failed to load archive summary.");
    const json = await res.json();

    const editions = [];
    if (Array.isArray(json)) {
        json.filter((item) => item.document).forEach((item) => {
            const data = formatRestDocument(item.document);
            editions.push({
                docId: data.id,
                tag: data.date || data.id,
                cadence: data.cadence || "weekly",
                count: Number(data.count) || 0,
                folderName: (data.folderName || "").trim(),
                displayTitle: (data.displayTitle || "").trim(),
                deckMode: data.deckMode || "study_quiz",
                pdfEmbedUrl_en: data.pdfEmbedUrl_en || data.pdfEmbedUrl || "",
                pdfEmbedUrl_hi: data.pdfEmbedUrl_hi || "",
                pdfLabel: (data.pdfLabel || "").trim(),
                folderPdfUrl_en: data.folderPdfUrl_en || "",
                folderPdfUrl_hi: data.folderPdfUrl_hi || "",
                folderPdfLabel: (data.folderPdfLabel || "").trim(),
                isPaidBundle: Boolean(data.isPaidBundle),
                bundlePrice: Number(data.bundlePrice) || 21,
                youtubeUrl: (data.youtubeUrl || "").trim(),
                tsMs: getTimestampMs(data.timestamp)
            });
        });
    }
    allDrillsSummaryCache = editions;
    writeSessionCache("sg_ca_drills_summary_v1", editions);
    return editions;
}

function sortEditionsNewestFirst(list) {
    return [...list].sort((a, b) => {
        const ca = parseCalendarSortScore(`${a.folderName || ""} ${a.displayTitle || ""} ${a.tag || ""} ${a.docId || ""}`);
        const cb = parseCalendarSortScore(`${b.folderName || ""} ${b.displayTitle || ""} ${b.tag || ""} ${b.docId || ""}`);
        if (cb !== ca) return cb - ca;
        if (b.tsMs !== a.tsMs) return b.tsMs - a.tsMs;
        return (b.tag || b.docId).localeCompare(a.tag || a.docId);
    });
}

function renderDeckCardHtml(ed, badgeText, badgeColorClass) {
    const title = getCleanDeckTitle(ed);
    const countDisplay = ed.count ? `${ed.count} MCQs` : "Practice Pack";
    const pdfEn = ed.pdfEmbedUrl_en || "";
    const pdfHi = ed.pdfEmbedUrl_hi || "";
    const hasPdf = Boolean(pdfEn || pdfHi);
    const safeUrlId = encodeURIComponent(ed.docId);
    const safeJsId = escapeJsStr(ed.docId);
    const isQuizOnly = ed.deckMode === "quiz_only";

    const openBtnLabel = isQuizOnly
        ? currentLang === "hi"
            ? "⚡ रैपिड क्विज़ शुरू करें"
            : "⚡ Start Rapid Quiz"
        : currentLang === "hi"
        ? "📖 डेक खोलें"
        : "📖 Open Deck";

    const isPaid = Boolean(ed.isPaidBundle || isDirectCheckoutUrl(pdfEn) || isDirectCheckoutUrl(pdfHi));
    const priceTag = ed.bundlePrice || 21;
    const defaultPdfLabel = isPaid
        ? (currentLang === "hi" ? `🔥 प्रिंट-रेडी मेगा PDF — ₹${priceTag}` : `🔥 Print-Ready Mega PDF — ₹${priceTag}`)
        : (currentLang === "hi" ? "📥 मुफ़्त PDF (Telegram)" : "📥 Free PDF (Telegram)");
    const pdfBtnLabel = ed.pdfLabel || defaultPdfLabel;
    const pdfBtnStyle = isPaid
        ? "bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-black text-xs px-4 py-2.5 rounded-xl shadow-sm transition w-full"
        : "bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-bold text-xs px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-600 transition w-full";

    return `
    <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 md:p-5 shadow-sm hover:shadow-md transition flex flex-col justify-between">
        <div>
            <div class="flex flex-wrap justify-between items-center gap-2 mb-2.5">
                <span class="${badgeColorClass} text-[10px] font-black uppercase px-2.5 py-1 rounded-md">${escapeHtml(badgeText)}</span>
                <div class="flex items-center gap-1.5">
                    ${isQuizOnly ? '<span class="bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 text-[9px] font-black uppercase px-2 py-0.5 rounded">⚡ Quiz Only</span>' : ""}
                    <span class="text-xs font-bold text-slate-400">${escapeHtml(countDisplay)}</span>
                </div>
            </div>
            <h3 class="font-black text-base md:text-lg text-slate-900 dark:text-white mb-4 leading-snug">${escapeHtml(title)}</h3>
        </div>
        <div class="flex flex-col gap-2">
            <a href="?topic=${safeUrlId}" onclick="event.preventDefault(); window.history.pushState({}, '', '?topic=${safeUrlId}'); openCompilation('${safeJsId}');" class="${
        isQuizOnly ? "bg-indigo-600 hover:bg-indigo-500" : "bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
    } text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-sm transition text-center inline-block w-full">
                ${openBtnLabel}
            </a>
            ${
                hasPdf
                    ? `<button onclick="triggerTelegramDownload(event, 'compilation', '${escapeJsStr(pdfEn)}', '${escapeJsStr(pdfHi)}', '${escapeJsStr(title)}')" class="${pdfBtnStyle}">
                        ${escapeHtml(pdfBtnLabel)}
                    </button>${ed.youtubeUrl ? `<a href="${escapeHtml(ed.youtubeUrl)}" target="_blank" rel="noopener noreferrer" class="bg-rose-50 dark:bg-rose-900/30 hover:bg-rose-100 text-rose-700 dark:text-rose-300 font-bold text-xs px-4 py-2 rounded-xl border border-rose-200 dark:border-rose-800 transition text-center block w-full">▶ Watch Full YouTube Marathon</a>` : ""}`
                    : ""
            }
        </div>
    </div>`;
}

async function loadCompilationShelf(cadence) {
    const loadingHtml = `<div class="col-span-full text-center text-slate-400 font-bold py-10 animate-pulse">${currentLang === "hi" ? "संग्रह लोड हो रहा है..." : "Loading Archive..."}</div>`;
    if (cadence === "weekly") document.getElementById("weeklyShelfGrid").innerHTML = loadingHtml;
    else if (cadence === "monthly") {
        document.getElementById("monthlyFoldersOverview").classList.remove("hidden");
        document.getElementById("monthlyFolderDetailView").classList.add("hidden");
        document.getElementById("monthlyShelfGrid").innerHTML = loadingHtml;
    } else if (cadence === "special") {
        document.getElementById("specialFolderPills").innerHTML = "";
        document.getElementById("specialShelfGrid").innerHTML = loadingHtml;
    }

    try {
        await fetchAllDrillsSummary(false);
        renderCurrentShelf(cadence);
    } catch (err) {
        const errHtml = `<div class="col-span-full text-center p-8 bg-white dark:bg-slate-800 rounded-3xl shadow-sm border border-slate-200 dark:border-slate-700"><div class="text-3xl mb-2">📦</div><h3 class="text-lg font-black text-slate-800 dark:text-white">Error loading data. Please refresh.</h3></div>`;
        if (cadence === "weekly") document.getElementById("weeklyShelfGrid").innerHTML = errHtml;
        else if (cadence === "monthly") document.getElementById("monthlyShelfGrid").innerHTML = errHtml;
        else if (cadence === "special") document.getElementById("specialShelfGrid").innerHTML = errHtml;
    }
}

function renderCurrentShelf(cadence) {
    if (!allDrillsSummaryCache) return;
    const editions = allDrillsSummaryCache.filter((ed) => ed.cadence === cadence);

    if (cadence === "weekly") renderWeeklyShelf(editions);
    else if (cadence === "monthly") {
        if (activeMonthlyFolder) openMonthlyFolder(activeMonthlyFolder, false);
        else renderMonthlyFoldersShelf(editions);
    } else if (cadence === "special") renderSpecialShelves(editions);
    applyStaticTranslations();
}

function renderWeeklyShelf(editions) {
    const grid = document.getElementById("weeklyShelfGrid");
    const sorted = sortEditionsNewestFirst(editions);
    if (sorted.length === 0) {
        grid.innerHTML = `<div class="col-span-full text-center p-8 bg-white dark:bg-slate-800 rounded-3xl shadow-sm border border-slate-200 dark:border-slate-700"><div class="text-3xl mb-2">⚡</div><h3 class="text-lg font-black text-slate-800 dark:text-white">${currentLang === "hi" ? "अभी कोई साप्ताहिक ड्रिल प्रकाशित नहीं हुई है।" : "No Weekly Speed Drills published yet."}</h3><p class="text-slate-500 text-sm mt-1">${currentLang === "hi" ? "रविवार के अगले संकलन के लिए जल्द वापस आएं!" : "Check back soon for the next Sunday Speed Drill!"}</p></div>`;
        return;
    }
    grid.innerHTML = sorted
        .map((ed) =>
            renderDeckCardHtml(
                ed,
                currentLang === "hi" ? "साप्ताहिक स्पीड ड्रिल" : "Weekly Speed Drill",
                "bg-indigo-100 dark:bg-indigo-900/50 text-indigo-800 dark:text-indigo-300"
            )
        )
        .join("");
}

function renderMonthlyFoldersShelf(editions) {
    document.getElementById("monthlyFoldersOverview").classList.remove("hidden");
    document.getElementById("monthlyFolderDetailView").classList.add("hidden");
    const grid = document.getElementById("monthlyShelfGrid");

    if (editions.length === 0) {
        grid.innerHTML = `<div class="col-span-full text-center p-8 bg-white dark:bg-slate-800 rounded-3xl shadow-sm border border-slate-200 dark:border-slate-700"><div class="text-3xl mb-2">📥</div><h3 class="text-lg font-black text-slate-800 dark:text-white">${currentLang === "hi" ? "अभी कोई मासिक संकलन प्रकाशित नहीं हुआ है।" : "No Monthly Digests published yet."}</h3></div>`;
        return;
    }

    const folderMap = {};
    const standalone = [];

    editions.forEach((ed) => {
        if (ed.folderName) {
            if (!folderMap[ed.folderName]) {
                folderMap[ed.folderName] = {
                    name: ed.folderName,
                    decks: [],
                    totalMcqs: 0,
                    latestTs: 0,
                    folderPdfEn: "",
                    folderPdfHi: "",
                    folderPdfLabel: ""
                };
            }
            const f = folderMap[ed.folderName];
            f.decks.push(ed);
            f.totalMcqs += ed.count || 0;
            if (ed.tsMs > f.latestTs) f.latestTs = ed.tsMs;
            if (!f.folderPdfEn && ed.folderPdfUrl_en) f.folderPdfEn = ed.folderPdfUrl_en;
            if (!f.folderPdfHi && ed.folderPdfUrl_hi) f.folderPdfHi = ed.folderPdfUrl_hi;
            if (!f.folderPdfLabel && ed.folderPdfLabel) f.folderPdfLabel = ed.folderPdfLabel;
        } else {
            standalone.push(ed);
        }
    });

    const folders = Object.values(folderMap).sort((a, b) => {
        const ca = parseCalendarSortScore(a.name);
        const cb = parseCalendarSortScore(b.name);
        if (cb !== ca) return cb - ca;
        if (b.latestTs !== a.latestTs) return b.latestTs - a.latestTs;
        return b.name.localeCompare(a.name);
    });

    let html = "";
    folders.forEach((folder) => {
        const safeFolderJs = escapeJsStr(folder.name);
        const sortedDecks = [...folder.decks].sort((a, b) => getCleanDeckTitle(a).localeCompare(getCleanDeckTitle(b)));
        const previewPills = sortedDecks
            .slice(0, 4)
            .map((d) => `<span class="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[10px] font-bold px-2 py-0.5 rounded-md">${escapeHtml(getCleanDeckTitle(d))}</span>`)
            .join("");
        const extraCount = sortedDecks.length > 4 ? `<span class="text-[10px] font-black text-emerald-600 dark:text-emerald-400 px-1.5 py-0.5">+${sortedDecks.length - 4} more</span>` : "";
        const hasFolderPdf = Boolean(folder.folderPdfEn || folder.folderPdfHi);
        const isPaidFolder = isDirectCheckoutUrl(folder.folderPdfEn) || isDirectCheckoutUrl(folder.folderPdfHi);
        const defaultLbl = isPaidFolder
            ? (currentLang === "hi" ? "🔥 संपूर्ण मासिक प्रिंट PDF — ₹21" : "🔥 Full Month Print-Ready PDF — ₹21")
            : (currentLang === "hi" ? "📥 संपूर्ण मासिक मेगा PDF" : "📥 Download Full Month Mega PDF");
        const folderBtnLbl = folder.folderPdfLabel || defaultLbl;
        const folderPdfBtnCls = isPaidFolder
            ? "bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-black text-xs px-4 py-2.5 rounded-xl shadow-sm transition w-full"
            : "bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-bold text-xs px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 transition w-full";

        html += `
        <div class="bg-white dark:bg-slate-800 border-2 border-emerald-100 dark:border-emerald-900/50 rounded-3xl p-5 md:p-6 shadow-sm hover:shadow-md hover:border-emerald-400 dark:hover:border-emerald-600 transition flex flex-col justify-between">
            <div>
                <div class="flex items-center justify-between gap-2 mb-3">
                    <span class="bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-[10px] font-black uppercase px-2.5 py-1 rounded-md">📁 ${currentLang === "hi" ? "मासिक फ़ोल्डर" : "Month Archive"}</span>
                    <span class="text-xs font-black text-slate-500 dark:text-slate-400">${folder.decks.length} ${currentLang === "hi" ? "श्रेणियाँ" : "Categories"} &bull; ${folder.totalMcqs} MCQs</span>
                </div>
                <h3 class="font-black text-xl text-slate-900 dark:text-white mb-3">${escapeHtml(folder.name)}</h3>
                <div class="flex flex-wrap gap-1.5 mb-5">${previewPills}${extraCount}</div>
            </div>
            <div class="flex flex-col gap-2">
                <button onclick="openMonthlyFolder('${safeFolderJs}', true)" class="bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs px-4 py-3 rounded-xl shadow-sm transition w-full flex items-center justify-center gap-2">
                    <span>📂</span> ${currentLang === "hi" ? "मासिक डेक खोलें" : "Open Month Folder"} (${folder.decks.length})
                </button>
                ${
                    hasFolderPdf
                        ? `<button onclick="triggerTelegramDownload(event, 'compilation', '${escapeJsStr(folder.folderPdfEn)}', '${escapeJsStr(folder.folderPdfHi)}', '${escapeJsStr(folder.name)}')" class="${folderPdfBtnCls}">
                            ${escapeHtml(folderBtnLbl)}
                        </button>`
                        : ""
                }
            </div>
        </div>`;
    });

    if (standalone.length > 0) {
        const sortedStandalone = sortEditionsNewestFirst(standalone);
        if (folders.length > 0) {
            html += `<div class="col-span-full pt-3 border-t border-slate-200 dark:border-slate-700"><h3 class="text-xs font-black uppercase tracking-widest text-slate-400">${currentLang === "hi" ? "📦 अन्य मासिक संकलन" : "📦 Standalone Monthly Digests"}</h3></div>`;
        }
        html += sortedStandalone
            .map((ed) =>
                renderDeckCardHtml(
                    ed,
                    currentLang === "hi" ? "मासिक मेगा संकलन" : "Monthly Mega Digest",
                    "bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300"
                )
            )
            .join("");
    }

    grid.innerHTML = html;
}

window.openMonthlyFolder = function (folderName, pushUrl = true) {
    if (!allDrillsSummaryCache) return;
    const decks = allDrillsSummaryCache
        .filter((ed) => ed.cadence === "monthly" && ed.folderName === folderName)
        .sort((a, b) => getCleanDeckTitle(a).localeCompare(getCleanDeckTitle(b)));

    if (decks.length === 0) {
        activeMonthlyFolder = null;
        renderMonthlyFoldersShelf(allDrillsSummaryCache.filter((ed) => ed.cadence === "monthly"));
        return;
    }

    activeMonthlyFolder = folderName;
    if (pushUrl) window.history.pushState({}, "", `?tab=monthly&folder=${encodeURIComponent(folderName)}`);

    document.getElementById("monthlyFoldersOverview").classList.add("hidden");
    document.getElementById("monthlyFolderDetailView").classList.remove("hidden");

    const totalMcqs = decks.reduce((sum, d) => sum + (d.count || 0), 0);
    document.getElementById("monthlyFolderHeading").textContent = `📁 ${folderName}`;
    document.getElementById("monthlyFolderStats").textContent = `${decks.length} ${currentLang === "hi" ? "श्रेणियाँ" : "Category Decks"} • ${totalMcqs} MCQs`;

    const pdfEn = decks.find((d) => d.folderPdfUrl_en)?.folderPdfUrl_en || "";
    const pdfHi = decks.find((d) => d.folderPdfUrl_hi)?.folderPdfUrl_hi || "";
    const customLabel = decks.find((d) => d.folderPdfLabel)?.folderPdfLabel || "";
    const fullPdfBtn = document.getElementById("btnDownloadFullMonthPdf");
    if (pdfEn || pdfHi) {
        fullPdfBtn.textContent = customLabel || (currentLang === "hi" ? "📥 संपूर्ण मासिक PDF" : "📥 Full Month Mega PDF");
        fullPdfBtn.classList.remove("hidden");
        fullPdfBtn.onclick = (e) => triggerTelegramDownload(e, "compilation", pdfEn, pdfHi);
    } else {
        fullPdfBtn.classList.add("hidden");
    }

    document.getElementById("monthlyFolderDecksGrid").innerHTML = decks
        .map((ed) => renderDeckCardHtml(ed, folderName, "bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300"))
        .join("");
    window.scrollTo({ top: 0, behavior: "smooth" });
};

window.closeMonthlyFolder = function () {
    activeMonthlyFolder = null;
    window.history.pushState({}, "", "?tab=monthly");
    if (allDrillsSummaryCache) {
        renderMonthlyFoldersShelf(allDrillsSummaryCache.filter((ed) => ed.cadence === "monthly"));
    }
};

function renderSpecialShelves(editions) {
    const pillsWrap = document.getElementById("specialFolderPills");
    const grid = document.getElementById("specialShelfGrid");

    if (editions.length === 0) {
        pillsWrap.innerHTML = "";
        grid.innerHTML = `<div class="text-center p-8 bg-white dark:bg-slate-800 rounded-3xl shadow-sm border border-slate-200 dark:border-slate-700"><div class="text-3xl mb-2">🎯</div><h3 class="text-lg font-black text-slate-800 dark:text-white">${currentLang === "hi" ? "अभी कोई विशेष विषय बूस्टर प्रकाशित नहीं हुआ है।" : "No Special Topic Boosters published yet."}</h3></div>`;
        return;
    }

    const STANDALONE_KEY = "__standalone__";
    const groups = {};
    editions.forEach((ed) => {
        const key = ed.folderName || STANDALONE_KEY;
        if (!groups[key]) {
            groups[key] = {
                key,
                label: ed.folderName || (currentLang === "hi" ? "✨ विशेष संकलन" : "✨ Standalone Specials"),
                decks: [],
                latestTs: 0
            };
        }
        groups[key].decks.push(ed);
        if (ed.tsMs > groups[key].latestTs) groups[key].latestTs = ed.tsMs;
    });

    const orderedGroups = Object.values(groups).sort((a, b) => {
        if (a.key === STANDALONE_KEY) return 1;
        if (b.key === STANDALONE_KEY) return -1;
        return b.latestTs - a.latestTs;
    });

    if (orderedGroups.length > 1) {
        let pillsHtml = `<button onclick="setSpecialFolderFilter('all')" class="px-3.5 py-2 rounded-xl text-xs font-black transition ${
            activeSpecialFolderFilter === "all"
                ? "bg-violet-600 text-white shadow-sm"
                : "bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
        }">🌟 ${currentLang === "hi" ? "सभी विशेष" : "All Special"} (${editions.length})</button>`;
        orderedGroups.forEach((g) => {
            const isActive = activeSpecialFolderFilter === g.key;
            pillsHtml += `<button onclick="setSpecialFolderFilter('${escapeJsStr(g.key)}')" class="px-3.5 py-2 rounded-xl text-xs font-black transition ${
                isActive
                    ? "bg-violet-600 text-white shadow-sm"
                    : "bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
            }">${escapeHtml(g.label)} (${g.decks.length})</button>`;
        });
        pillsWrap.innerHTML = pillsHtml;
    } else {
        pillsWrap.innerHTML = "";
    }

    const visibleGroups = activeSpecialFolderFilter === "all" ? orderedGroups : orderedGroups.filter((g) => g.key === activeSpecialFolderFilter);

    grid.innerHTML = visibleGroups
        .map((g) => {
            const sortedDecks = sortEditionsNewestFirst(g.decks);
            const sectionPdfEn = sortedDecks.find((d) => d.folderPdfUrl_en)?.folderPdfUrl_en || "";
            const sectionPdfHi = sortedDecks.find((d) => d.folderPdfUrl_hi)?.folderPdfUrl_hi || "";
            const sectionLabel = sortedDecks.find((d) => d.folderPdfLabel)?.folderPdfLabel || "📥 Combined Bundle PDF";

            return `
            <section class="space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-700">
                    <h3 class="text-sm md:text-base font-black text-slate-800 dark:text-white flex items-center gap-2">
                        <span>${g.key === STANDALONE_KEY ? "" : "📁 "}</span>
                        <span>${escapeHtml(g.label)}</span>
                        <span class="text-[11px] font-bold text-slate-400">(${sortedDecks.length} ${sortedDecks.length === 1 ? "Deck" : "Decks"})</span>
                    </h3>
                    ${
                        sectionPdfEn || sectionPdfHi
                            ? `<button onclick="triggerTelegramDownload(event, 'compilation', '${escapeJsStr(sectionPdfEn)}', '${escapeJsStr(sectionPdfHi)}')" class="text-[11px] font-black text-violet-700 dark:text-violet-300 bg-violet-100 dark:bg-violet-900/40 hover:bg-violet-200 px-3 py-1.5 rounded-lg transition">
                                ${escapeHtml(sectionLabel)}
                            </button>`
                            : ""
                    }
                </div>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5">
                    ${sortedDecks
                        .map((ed) =>
                            renderDeckCardHtml(
                                ed,
                                ed.folderName || (currentLang === "hi" ? "विशेष विषय मॉक" : "Special Topic Mock"),
                                "bg-violet-100 dark:bg-violet-900/50 text-violet-800 dark:text-violet-300"
                            )
                        )
                        .join("")}
                </div>
            </section>`;
        })
        .join("");
}

window.setSpecialFolderFilter = function (key) {
    activeSpecialFolderFilter = key;
    if (allDrillsSummaryCache) {
        renderSpecialShelves(allDrillsSummaryCache.filter((ed) => ed.cadence === "special"));
    }
};

// ==========================================
// 14. COMPILATION WORKSPACE & PAGINATION
// ==========================================
function injectFaqSchema(cards, deckTitle = "Current Affairs Revision Deck") {
    const existing = document.getElementById("dynamic-faq-schema");
    if (existing) existing.remove();
    const cleanTitle = stripBoldMarkers(deckTitle || document.title);
    const schemaData = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "LearningResource",
                name: cleanTitle,
                description: `Free interactive Current Affairs notes, flashcards, and ${cards.length} verified MCQs for SSC CGL, IBPS PO/Clerk, and RRB NTPC.`,
                educationalLevel: "Indian Competitive Exams (SSC, Banking, Railways)",
                isAccessibleForFree: true,
                inLanguage: currentLang === "hi" ? "hi-IN" : "en-IN",
                author: { "@type": "Organization", name: "Stenogym Editorial Desk", url: "https://stenogym.com/about.html" },
                provider: { "@type": "Organization", name: "Stenogym", url: "https://stenogym.com" },
                url: window.location.href
            },
            {
                "@type": "BreadcrumbList",
                itemListElement: [
                    { "@type": "ListItem", position: 1, name: "Home", item: "https://stenogym.com/" },
                    { "@type": "ListItem", position: 2, name: "Current Affairs", item: "https://stenogym.com/current-affairs.html" },
                    { "@type": "ListItem", position: 3, name: cleanTitle, item: window.location.href }
                ]
            }
        ]
    };
    const script = document.createElement("script");
    script.id = "dynamic-faq-schema";
    script.type = "application/ld+json";
    script.text = JSON.stringify(schemaData);
    document.head.appendChild(script);
}

async function loadAndRenderBundle(compId, bkmkParam = null) {
    currentCompId = compId;
    document.getElementById("compilationCardsContainer").innerHTML =
        '<div class="p-8 text-center text-indigo-500 font-bold bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 animate-pulse">Loading Deck Data...</div>';
    document.getElementById("compilationPagination").classList.add("hidden");

    activeView = "compilationActive";
    [dailyFeedView, document.getElementById("emptyFeedState"), document.getElementById("dailyQuizStatusBar"), weeklyDrillView, monthlyPdfView, specialTopicView].forEach((v) =>
        v?.classList.add("hidden")
    );
    compilationWorkspace?.classList.remove("hidden");
    if (dateControlBar) dateControlBar.style.display = "none";
    const pw = document.getElementById("progressWidget");
    if (pw) pw.style.display = "none";

    try {
        workingCompilationCards = [];
        const d = await restGetDoc("ca_drills", compId);
        if (!d || !Array.isArray(d.cards)) throw new Error("Drill not found.");

        const drillCadence = d.cadence || "weekly";
        const folderName = (d.folderName || "").trim();
        const displayTitle = getCleanDeckTitle({ displayTitle: d.displayTitle, date: d.date, id: compId });
        const pdfEn = d.pdfEmbedUrl_en || d.pdfEmbedUrl || "";
        const pdfHi = d.pdfEmbedUrl_hi || "";
        const pdfLabel = (d.pdfLabel || "").trim();

        workingCompilationCards = d.cards.map((c, i) => ({ id: `${compId}_${i}`, ...c }));

        const uniqueCats = new Set(workingCompilationCards.map((c) => c.category).filter(Boolean));
        setHeaderCategoryVisibility(uniqueCats.size > 1);

        const hasAnyNotes = workingCompilationCards.some(
            (c) => (c.oneLiner && c.oneLiner.trim() !== "") || (Array.isArray(c.contextBullets) && c.contextBullets.length > 0)
        );
        currentCompIsQuizOnly = d.deckMode === "quiz_only" || (workingCompilationCards.length > 0 && !hasAnyNotes);

        compilationsData[compId] = {
            id: compId,
            cadence: drillCadence,
            folderName,
            displayTitle,
            deckMode: currentCompIsQuizOnly ? "quiz_only" : "study_quiz",
            pdfUrl_en: pdfEn,
            pdfUrl_hi: pdfHi,
            pdfLabel,
            cards: workingCompilationCards
        };

        if (drillCadence === "monthly") highlightActiveTab(tabMonthly);
        else if (drillCadence === "special") highlightActiveTab(tabSpecial);
        else highlightActiveTab(tabWeekly);

        setActiveCategory("all", false);

        const deckBanner = document.getElementById("compilationDeckBanner");
        const folderPill = document.getElementById("compDeckFolderPill");
        document.getElementById("compDeckTitleText").textContent = displayTitle;
        document.getElementById("compDeckCountPill").textContent = `${workingCompilationCards.length} ${currentCompIsQuizOnly ? "MCQs" : "Cards"}`;
        if (folderName) {
            folderPill.textContent = `📁 ${folderName}`;
            folderPill.classList.remove("hidden");
        } else {
            folderPill.classList.add("hidden");
        }
        deckBanner.classList.remove("hidden");

        const toggleWrap = document.getElementById("compModeToggleWrap");
        const quizOnlyBadge = document.getElementById("compQuizOnlyBadge");
        if (currentCompIsQuizOnly) {
            toggleWrap.classList.add("hidden");
            quizOnlyBadge.classList.remove("hidden");
            quizOnlyBadge.classList.add("flex");
        } else {
            toggleWrap.classList.remove("hidden");
            quizOnlyBadge.classList.add("hidden");
            quizOnlyBadge.classList.remove("flex");
        }

        const dlBtn = document.getElementById("btnDownloadCompilation");
        if (dlBtn) {
            if (pdfEn || pdfHi) {
                dlBtn.textContent = pdfLabel || (currentLang === "hi" ? "📥 PDF डाउनलोड" : "📥 Download PDF");
                dlBtn.classList.remove("hidden");
                dlBtn.classList.add("flex");
                dlBtn.onclick = (e) => triggerTelegramDownload(e, "compilation", pdfEn, pdfHi);
            } else {
                dlBtn.classList.add("hidden");
                dlBtn.classList.remove("flex");
            }
        }

        let cadencePrefix = "Weekly Speed Drill";
        if (drillCadence === "monthly") cadencePrefix = folderName ? `${folderName} Digest` : "Monthly Mega Digest";
        if (drillCadence === "special") cadencePrefix = "Special Topic Booster";
        document.title = `${displayTitle} (${cadencePrefix}) MCQs | Stenogym`;
        document
            .querySelector('meta[name="description"]')
            ?.setAttribute("content", `Interactive practice deck for ${displayTitle} (${cadencePrefix}). Master high-yield MCQs for SSC CGL, RRB NTPC, and Banking exams.`);
        injectFaqSchema(workingCompilationCards, displayTitle);

        currentCompilationPage = 1;
        setCompilationMode(currentCompIsQuizOnly ? "quiz" : "flip");
        applyStaticTranslations();

        if (bkmkParam) setTimeout(() => scrollToAndHighlight(bkmkParam, true), 450);
        else window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
        console.error("Drill Load Error:", e);
        document.getElementById("compilationDeckBanner")?.classList.add("hidden");
        document.getElementById("compilationCardsContainer").innerHTML =
            '<div class="p-8 text-center text-rose-500 font-bold bg-rose-50 border border-rose-200 dark:bg-rose-900/20 dark:border-rose-800 rounded-2xl">Error: Drill Data Not Found. It may have been moved or deleted.</div>';
    }
}

window.openCompilation = function (compId) {
    loadAndRenderBundle(compId, null);
};
async function triggerTopicRouter(topicParam, bkmkParam = null) {
    await loadAndRenderBundle(topicParam, bkmkParam);
}

window.closeCompilation = function () {
    compilationWorkspace?.classList.add("hidden");
    const meta = compilationsData[currentCompId] || {};
    const targetCadence = meta.cadence || "weekly";

    if (targetCadence === "monthly") {
        activeMonthlyFolder = meta.folderName || null;
        const url = activeMonthlyFolder ? `?tab=monthly&folder=${encodeURIComponent(activeMonthlyFolder)}` : "?tab=monthly";
        window.history.pushState({}, "", url);
        setCadence(tabMonthly, monthlyPdfView, "monthly", false);
    } else if (targetCadence === "special") {
        window.history.pushState({}, "", "?tab=special");
        setCadence(tabSpecial, specialTopicView, "special", false);
    } else {
        window.history.pushState({}, "", "?tab=weekly");
        setCadence(tabWeekly, weeklyDrillView, "weekly", false);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
};

window.retakeCompilationQuiz = function () {
    if (!confirm("Reset your score and restart this drill?")) return;
    localStorage.removeItem(`quiz_prog_${currentCompId}`);
    document.getElementById("compilationScoreBadge").textContent = "Score: 0/0";
    currentCompilationPage = 1;
    renderCompilationPage(1);
};

window.setCompilationMode = function (mode) {
    if (currentCompIsQuizOnly) mode = "quiz";
    compilationMode = mode;

    document.getElementById("btnModeFlip").className =
        mode === "flip"
            ? "px-3.5 py-1.5 bg-indigo-600 text-white rounded-lg shadow-sm transition translation-el"
            : "px-3.5 py-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-white transition translation-el";
    document.getElementById("btnModeQuiz").className =
        mode === "quiz"
            ? "px-3.5 py-1.5 bg-indigo-600 text-white rounded-lg shadow-sm transition translation-el"
            : "px-3.5 py-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-white transition translation-el";

    document.getElementById("compilationScoreBadge").style.display = mode === "quiz" ? "inline-block" : "none";
    document.getElementById("btnRetakeCompQuiz").style.display = mode === "quiz" ? "inline-flex" : "none";
    const shareCompBtn = document.getElementById("btnShareCompScore");
    if (shareCompBtn) shareCompBtn.style.display = mode === "quiz" ? "inline-flex" : "none";

    if (mode === "quiz") {
        const saved = JSON.parse(localStorage.getItem(`quiz_prog_${currentCompId}`) || '{"correct":0,"attempted":0,"answers":{}}');
        document.getElementById("compilationScoreBadge").textContent = `Score: ${saved.correct}/${saved.attempted}`;
    }

    currentCompilationPage = 1;
    renderCompilationPage(1);
};

window.changeCompPage = function (direction) {
    goToCompPage(currentCompilationPage + direction);
};

window.goToCompPage = function (pageNum) {
    const filtered = activeCategoryFilter === "all" ? workingCompilationCards : workingCompilationCards.filter((c) => c.category === activeCategoryFilter);
    const totalPages = Math.max(1, Math.ceil(filtered.length / COMPILATION_PER_PAGE));
    const clamped = Math.max(1, Math.min(pageNum, totalPages));
    currentCompilationPage = clamped;
    renderCompilationPage(clamped);
    window.scrollTo({ top: 0, behavior: "smooth" });
};

function buildPaginationPages(current, total) {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const pages = [1];
    if (current > 3) pages.push("...");
    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);
    for (let p = start; p <= end; p++) pages.push(p);
    if (current < total - 2) pages.push("...");
    pages.push(total);
    return pages;
}

function renderPaginationBar(targetPage, totalPages, filteredCards) {
    const pagContainer = document.getElementById("compilationPagination");
    const numsContainer = document.getElementById("compilationPageNumbers");
    const rangeText = document.getElementById("compilationRangeText");

    if (totalPages <= 1) {
        pagContainer.classList.add("hidden");
        return;
    }
    pagContainer.classList.remove("hidden");

    const prevBtn = document.getElementById("btnCompPrev");
    const nextBtn = document.getElementById("btnCompNext");
    prevBtn.disabled = targetPage === 1;
    prevBtn.style.opacity = targetPage === 1 ? "0.45" : "1";
    nextBtn.disabled = targetPage === totalPages;
    nextBtn.style.opacity = targetPage === totalPages ? "0.45" : "1";

    const savedQuiz = compilationMode === "quiz" ? JSON.parse(localStorage.getItem(`quiz_prog_${currentCompId}`) || '{"answers":{}}') : null;

    const items = buildPaginationPages(targetPage, totalPages);
    numsContainer.innerHTML = items
        .map((item) => {
            if (item === "...") return '<span class="px-1.5 text-slate-400 font-black text-xs select-none">&hellip;</span>';
            const isActive = item === targetPage;
            let isPageDone = false;
            if (savedQuiz && savedQuiz.answers) {
                const pStart = (item - 1) * COMPILATION_PER_PAGE;
                const pSlice = filteredCards.slice(pStart, pStart + COMPILATION_PER_PAGE);
                isPageDone = pSlice.length > 0 && pSlice.every((c) => savedQuiz.answers[`${currentCompId}_${c.id}`] !== undefined);
            }
            const baseClasses = isActive
                ? "bg-indigo-600 text-white border-indigo-600 shadow-md scale-105"
                : isPageDone
                ? "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100"
                : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-600 hover:border-indigo-400 hover:text-indigo-600";
            const dotHtml = isPageDone && !isActive ? '<span class="absolute -top-1 -right-1 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-white dark:border-slate-800"></span>' : "";
            return `<button onclick="goToCompPage(${item})" class="relative min-w-[34px] h-9 px-2 rounded-xl border font-black text-xs transition ${baseClasses}" aria-label="Go to page ${item}">${item}${dotHtml}</button>`;
        })
        .join("");

    const startIdx = (targetPage - 1) * COMPILATION_PER_PAGE + 1;
    const endIdx = Math.min(targetPage * COMPILATION_PER_PAGE, filteredCards.length);
    rangeText.textContent = `Page ${targetPage} of ${totalPages} • Showing ${startIdx}–${endIdx} of ${filteredCards.length}`;
}

window.toggleCompCard = function (idx) {
    document.getElementById(`compCardContainer-${idx}`)?.querySelector(".flip-card-inner")?.classList.toggle("rotate-y-180");
};

function renderCompilationPage(targetPage = currentCompilationPage) {
    const container = document.getElementById("compilationCardsContainer");
    const pagContainer = document.getElementById("compilationPagination");

    let filtered = workingCompilationCards;
    if (activeCategoryFilter !== "all") filtered = filtered.filter((c) => c.category === activeCategoryFilter);

    if (filtered.length === 0) {
        container.innerHTML = `<div class="p-8 text-center text-slate-400 font-bold bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700">${currentLang === "hi" ? "इस श्रेणी में कोई प्रश्न नहीं है।" : "No questions in this category."}</div>`;
        pagContainer.classList.add("hidden");
        return;
    }

    const totalPages = Math.ceil(filtered.length / COMPILATION_PER_PAGE);
    if (targetPage > totalPages) {
        targetPage = totalPages;
        currentCompilationPage = totalPages;
    }
    renderPaginationBar(targetPage, totalPages, filtered);

    const startIndex = (targetPage - 1) * COMPILATION_PER_PAGE;
    const endIndex = Math.min(startIndex + COMPILATION_PER_PAGE, filtered.length);
    const batch = filtered.slice(startIndex, endIndex);

    const tryAgainLabel = currentLang === "hi" ? "पुनः प्रयास करें" : "Try Again";
    const backToNotesLabel = currentLang === "hi" ? "नोट्स पर वापस जाएं" : "Read Notes";
    const testFactLabel = currentLang === "hi" ? "तथ्य का परीक्षण करें" : "Test Fact";

    let html = "";
    if (compilationMode === "flip") {
        batch.forEach((card, idx) => {
            const globalIndex = startIndex + idx + 1;
            const docId = card.id;
            const displayCat = currentLang === "hi" ? card.category_hi || card.category || "" : card.category || "";
            const displaySub = currentLang === "hi" ? card.subCategory_hi || card.subCategory || "" : card.subCategory || "";
            const displayHeadline = currentLang === "hi" ? card.oneLiner_hi || card.oneLiner || "" : card.oneLiner || "";
            const displayImpact = currentLang === "hi" ? card.impact_hi || card.impact || "" : card.impact || "";
            const staticBoxText = currentLang === "hi" ? card.staticBox_hi?.facts || card.staticBox?.facts || "" : card.staticBox?.facts || "";
            const mcqData = currentLang === "hi" ? card.mcq_hi || card.mcq || {} : card.mcq || {};
            const safeExp = encodeURIComponent(mcqData?.explanation || "").replace(/'/g, "%27");
            const correctIdx = Number(mcqData?.correctIndex) || 0;
            const isBkmrk = savedBookmarks.includes(docId);
            const bkmrkClass = isBkmrk ? "bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-400" : "text-slate-600 dark:text-slate-400";
            const bkmrkText = isBkmrk ? (currentLang === "hi" ? "🔖 सहेजा गया" : "🔖 Saved") : currentLang === "hi" ? "🔖 सहेजें" : "🔖 Save";
            const safeEmoji = card.emoji || "📰";
            const exams = card.targetExams ? card.targetExams.join(" • ") : "SSC • Banking • Railways";
            const impactLabel = currentLang === "hi" ? "💡 प्रभाव:" : "💡 Impact:";
            const staticContextLabel = currentLang === "hi" ? "स्थैतिक संदर्भ (Static Context)" : "Static Context Box";

            const bulletsHtml = (currentLang === "hi" ? card.contextBullets_hi || card.contextBullets || [] : card.contextBullets || [])
                .filter((b) => b.trim() !== "")
                .map((b) => `<li class="flex items-start gap-2 text-slate-700 dark:text-slate-300 text-xs md:text-sm font-medium"><span class="text-indigo-500 font-black mt-0.5">📌</span><span>${formatUIText(b)}</span></li>`)
                .join("");

            const staticBoxHtml = staticBoxText
                ? `<div class="mt-4 bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-800/60 rounded-xl p-3 flex items-start gap-2.5 shadow-xs"><span class="text-indigo-600 dark:text-indigo-400 text-base mt-0.5 flex-shrink-0">🧠</span><div class="flex-grow"><span class="text-[9px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300 block mb-0.5">${staticContextLabel}</span><p class="text-xs font-semibold text-slate-700 dark:text-slate-200 leading-snug">${formatUIText(staticBoxText)}</p></div></div>`
                : "";

            html += `
            <div class="perspective-1000 w-full" id="compCardContainer-${idx}" data-docid="${escapeHtml(docId)}">
                <div class="flip-card-inner relative w-full transform-style-3d rounded-3xl transition-all duration-500">
                    <div class="flip-card-front flex flex-col justify-between min-h-[400px] max-h-[540px] md:max-h-[600px] overflow-hidden bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-3xl shadow-sm hover:shadow-md transition">
                        <div class="flex-grow min-h-0 drag-scroll-zone hide-scrollbar p-5 md:p-6 pb-2">
                            <div class="flex flex-wrap justify-between items-center mb-3 pb-2.5 border-b border-slate-100 dark:border-slate-700/80 gap-2">
                                <div class="flex items-center gap-2">
                                    <span class="bg-indigo-600 text-white text-[10px] font-black px-2 py-1 rounded-md">CARD #${globalIndex}</span>
                                    <span class="text-xl hidden md:inline">${safeEmoji}</span>
                                    <div class="flex flex-col">
                                        <span class="text-slate-900 dark:text-white font-black text-xs uppercase">${escapeHtml(displayCat)}</span>
                                        <span class="text-indigo-600 dark:text-indigo-400 text-[10px] font-bold uppercase tracking-wider">${escapeHtml(displaySub)}</span>
                                    </div>
                                </div>
                                <div class="flex items-center gap-2">
                                    <span class="text-slate-500 dark:text-slate-400 text-[9px] font-black tracking-widest bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-0.5 rounded-full uppercase">🎯 ${escapeHtml(exams)}</span>
                                    <button id="btnBookmarkComp-${idx}" onclick="event.stopPropagation(); toggleBookmark(event, '${escapeJsStr(docId)}', 'btnBookmarkComp-${idx}');" class="text-[10px] font-bold border border-slate-200 dark:border-slate-600 px-2 py-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700 transition ${bkmrkClass} cursor-pointer">${bkmrkText}</button>
                                </div>
                            </div>
                            ${displayImpact ? `<div class="bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-bold px-2.5 py-1 rounded-lg inline-block mb-3">${impactLabel} ${escapeHtml(displayImpact)}</div>` : ""}
                            <h3 class="text-base md:text-lg font-black text-slate-900 dark:text-white leading-snug mb-3">${formatUIText(displayHeadline)}</h3>
                            <ul class="space-y-2 mb-2">${bulletsHtml}</ul>
                            ${staticBoxHtml}
                        </div>
                        <div class="flex-shrink-0 border-t border-slate-100 dark:border-slate-700/80 text-center w-full p-4 md:p-5 cursor-pointer bg-slate-50/50 dark:bg-slate-800 rounded-b-3xl" onclick="toggleCompCard(${idx})">
                            <button class="bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-sm transition"><span>🔄</span> ${testFactLabel}</button>
                        </div>
                    </div>

                    <div class="flip-card-back flex flex-col justify-between min-h-[400px] max-h-[540px] md:max-h-[600px] overflow-hidden bg-slate-50 dark:bg-slate-900 border border-indigo-200 dark:border-indigo-700 rounded-3xl shadow-sm hover:shadow-md transition">
                        <div class="flex-grow min-h-0 drag-scroll-zone hide-scrollbar p-5 md:p-6 pb-2">
                            <span class="text-[9px] font-black uppercase tracking-widest text-indigo-700 dark:text-indigo-400 bg-indigo-100 dark:bg-indigo-900/50 px-2 py-1 rounded-md mb-3 block w-max">Verification Quiz #${globalIndex}</span>
                            <h4 class="font-black text-slate-900 dark:text-white text-sm md:text-base mb-3 leading-snug">${formatUIText(mcqData?.question)}</h4>
                            <div id="compMcqOptions-${idx}" class="space-y-2">
                                ${(mcqData?.options || [])
                                    .map(
                                        (opt, oIdx) => `
                                    <button onclick="handleCompFlipAnswer(event, '${escapeJsStr(docId)}', ${idx}, ${oIdx}, ${correctIdx}, '${safeExp}')" class="w-full text-left bg-white dark:bg-slate-800 border-2 border-slate-100 dark:border-slate-600 hover:border-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 font-bold text-xs md:text-sm p-3 rounded-xl transition flex items-center justify-between shadow-xs cursor-pointer disabled:cursor-not-allowed">
                                        <span>${String.fromCharCode(65 + oIdx)}. ${formatUIText(opt)}</span><span class="status-marker text-xs font-black"></span>
                                    </button>`
                                    )
                                    .join("")}
                            </div>
                            <div id="compMcqFeedback-${idx}" class="hidden mt-3 p-3 rounded-xl text-xs md:text-sm leading-relaxed font-semibold shadow-inner flex-col gap-1.5 items-start bg-indigo-50 border border-indigo-100 dark:border-indigo-800"><div id="compMcqFeedbackText-${idx}"></div></div>
                        </div>
                        <div class="flex-shrink-0 border-t border-indigo-100 dark:border-indigo-800 p-4 md:p-5 flex items-center justify-between w-full gap-2 cursor-pointer bg-slate-100/50 dark:bg-slate-900 rounded-b-3xl" onclick="toggleCompCard(${idx})">
                            <button id="btnTryAgainComp-${idx}" onclick="event.stopPropagation(); resetCompFlipQuiz(${idx});" class="hidden flex-1 justify-center items-center gap-1 bg-white dark:bg-slate-800 hover:bg-slate-100 text-slate-800 dark:text-slate-200 px-4 py-2.5 rounded-xl text-xs font-bold transition shadow-xs border border-slate-200 dark:border-slate-700 cursor-pointer"><span>🔄</span> ${tryAgainLabel}</button>
                            <button class="flex-1 justify-center items-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-xs font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 shadow-xs px-4 py-2.5 rounded-xl transition">&larr; ${backToNotesLabel}</button>
                        </div>
                    </div>
                </div>
            </div>`;
        });
    } else {
        batch.forEach((card, idx) => {
            const globalIndex = startIndex + idx + 1;
            const docId = card.id;
            const displayCat = currentLang === "hi" ? card.category_hi || card.category || "" : card.category || "";
            const mcqData = currentLang === "hi" ? card.mcq_hi || card.mcq || {} : card.mcq || {};
            const safeExp = encodeURIComponent(mcqData?.explanation || "").replace(/'/g, "%27");
            const correctIdx = Number(mcqData?.correctIndex) || 0;

            html += `
            <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-5 md:p-6 rounded-2xl shadow-sm" id="quizCard-${idx}" data-docid="${escapeHtml(docId)}">
                <div class="mb-3 flex items-center justify-between gap-2 flex-wrap">
                    <span class="text-[10px] font-black uppercase text-indigo-700 dark:text-indigo-400 bg-indigo-100 dark:bg-indigo-900/50 px-2 py-0.5 rounded">Question ${globalIndex} of ${filtered.length}</span>
                    ${displayCat ? `<span class="text-[10px] font-bold uppercase text-slate-400">${escapeHtml(displayCat)}</span>` : ""}
                </div>
                <h4 class="font-black text-slate-900 dark:text-white text-sm md:text-base mb-4 leading-snug">${formatUIText(mcqData.question)}</h4>
                <div class="space-y-2" id="quizOptions-${idx}">
                    ${(mcqData.options || [])
                        .map(
                            (opt, oIdx) => `
                        <button onclick="handleCompQuizAnswer(event, '${escapeJsStr(docId)}', ${idx}, ${oIdx}, ${correctIdx}, '${safeExp}')" class="w-full text-left bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 hover:border-indigo-400 text-slate-700 dark:text-slate-300 font-bold text-xs md:text-sm p-3 rounded-xl transition flex items-center justify-between shadow-xs comp-opt-${idx} disabled:cursor-not-allowed">
                            <span>${String.fromCharCode(65 + oIdx)}. ${formatUIText(opt)}</span><span class="status-marker text-xs font-black"></span>
                        </button>`
                        )
                        .join("")}
                </div>
                <div id="quizExp-${idx}" class="hidden mt-3.5 p-3 rounded-xl text-xs leading-relaxed font-semibold"></div>
            </div>`;
        });
    }

    container.innerHTML = html;

    if (compilationMode === "quiz") {
        const saved = JSON.parse(localStorage.getItem(`quiz_prog_${currentCompId}`) || '{"correct":0,"attempted":0,"answers":{}}');
        batch.forEach((card, idx) => {
            const pastAnswer = saved.answers[`${currentCompId}_${card.id}`];
            if (pastAnswer !== undefined) {
                const mcqData = currentLang === "hi" ? card.mcq_hi || card.mcq || {} : card.mcq || {};
                const safeExp = encodeURIComponent(mcqData?.explanation || "").replace(/'/g, "%27");
                restoreCompQuizAnswerUI(idx, pastAnswer, Number(mcqData?.correctIndex) || 0, safeExp);
            }
        });
    }
}

window.handleCompFlipAnswer = function (e, cardId, uiIdx, selIdx, corIdx, encodedExp) {
    const container = document.getElementById(`compMcqOptions-${uiIdx}`);
    const buttons = container.querySelectorAll("button");
    const feedback = document.getElementById(`compMcqFeedback-${uiIdx}`);
    const feedbackText = document.getElementById(`compMcqFeedbackText-${uiIdx}`);
    if (buttons[0].disabled) return;

    buttons.forEach((b) => {
        b.disabled = true;
        b.classList.add("opacity-50");
    });

    const correctText = currentLang === "hi" ? "✅ सही" : "✅ Correct";
    const incorrectText = currentLang === "hi" ? "❌ गलत" : "❌ Incorrect";
    const expCorrectPrefix = currentLang === "hi" ? "शानदार!" : "Excellent!";
    const expIncorrectPrefix = currentLang === "hi" ? "गलत।" : "Incorrect.";

    playQuizFeedback(selIdx === corIdx);
    if (selIdx === corIdx) {
        buttons[selIdx].classList.remove("opacity-50");
        buttons[selIdx].classList.replace("border-slate-100", "border-emerald-500");
        buttons[selIdx].classList.replace("dark:border-slate-600", "dark:border-emerald-500");
        buttons[selIdx].classList.add("bg-emerald-50", "dark:bg-emerald-900/30", "text-emerald-900", "dark:text-emerald-400");
        buttons[selIdx].querySelector(".status-marker").textContent = correctText;
        feedback.className = "mt-3 p-3 rounded-xl text-xs md:text-sm font-semibold bg-emerald-100 dark:bg-emerald-900/50 text-emerald-900 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-700 shadow-inner flex flex-col gap-1.5 items-start";
        feedbackText.innerHTML = `<strong class="text-emerald-700 dark:text-emerald-400 block mb-1">${expCorrectPrefix}</strong> ${formatUIText(decodeURIComponent(encodedExp))}`;
    } else {
        buttons[selIdx].classList.remove("opacity-50");
        buttons[selIdx].classList.replace("border-slate-100", "border-rose-500");
        buttons[selIdx].classList.replace("dark:border-slate-600", "dark:border-rose-500");
        buttons[selIdx].classList.add("bg-rose-50", "dark:bg-rose-900/30", "text-rose-900", "dark:text-rose-400");
        buttons[selIdx].querySelector(".status-marker").textContent = incorrectText;

        buttons[corIdx].classList.remove("opacity-50");
        buttons[corIdx].classList.replace("border-slate-100", "border-emerald-500");
        buttons[corIdx].classList.replace("dark:border-slate-600", "dark:border-emerald-500");
        buttons[corIdx].classList.add("bg-emerald-50", "dark:bg-emerald-900/30", "text-emerald-900", "dark:text-emerald-400");
        buttons[corIdx].querySelector(".status-marker").textContent = correctText;

        feedback.className = "mt-3 p-3 rounded-xl text-xs md:text-sm font-semibold bg-rose-100 dark:bg-rose-900/50 text-rose-900 dark:text-rose-400 border border-rose-300 dark:border-rose-700 shadow-inner flex flex-col gap-1.5 items-start";
        feedbackText.innerHTML = `<strong class="text-rose-700 dark:text-rose-400 block mb-1">${expIncorrectPrefix}</strong> ${formatUIText(decodeURIComponent(encodedExp))}`;
    }

    updateLocalStudyTracker(false, false);
    const btnTryAgain = document.getElementById(`btnTryAgainComp-${uiIdx}`);
    if (btnTryAgain) {
        btnTryAgain.classList.remove("hidden");
        btnTryAgain.classList.add("flex");
    }
};

window.resetCompFlipQuiz = function (uiIdx) {
    const container = document.getElementById(`compMcqOptions-${uiIdx}`);
    const buttons = container.querySelectorAll("button");
    const feedback = document.getElementById(`compMcqFeedback-${uiIdx}`);
    buttons.forEach((b) => {
        b.disabled = false;
        b.classList.remove("opacity-50", "bg-emerald-50", "bg-rose-50", "dark:bg-emerald-900/30", "dark:bg-rose-900/30", "text-emerald-900", "text-rose-900", "dark:text-emerald-400", "dark:text-rose-400", "border-emerald-500", "dark:border-emerald-500", "border-rose-500", "dark:border-rose-500");
        b.classList.add("bg-white", "dark:bg-slate-800", "border-slate-100", "dark:border-slate-600", "text-slate-700", "dark:text-slate-300");
        b.querySelector(".status-marker").textContent = "";
    });
    feedback.classList.add("hidden");
    feedback.classList.remove("flex");
    const btnTryAgain = document.getElementById(`btnTryAgainComp-${uiIdx}`);
    if (btnTryAgain) {
        btnTryAgain.classList.remove("flex");
        btnTryAgain.classList.add("hidden");
    }
};

window.handleCompQuizAnswer = function (e, cardId, uiIdx, selIdx, corIdx, encodedExp) {
    const btns = document.querySelectorAll(`.comp-opt-${uiIdx}`);
    if (!btns.length || btns[0].disabled) return;

    const saved = JSON.parse(localStorage.getItem(`quiz_prog_${currentCompId}`) || '{"correct":0,"attempted":0,"answers":{}}');
    saved.attempted++;
    if (selIdx === corIdx) saved.correct++;
    saved.answers[`${currentCompId}_${cardId}`] = selIdx;
    saved.lastUpdated = Date.now();
    localStorage.setItem(`quiz_prog_${currentCompId}`, JSON.stringify(saved));

    document.getElementById("compilationScoreBadge").textContent = `Score: ${saved.correct}/${saved.attempted}`;
    playQuizFeedback(selIdx === corIdx);
    updateLocalStudyTracker(false, false);
    restoreCompQuizAnswerUI(uiIdx, selIdx, corIdx, encodedExp);
    if (typeof window.trackStenoEvent === "function" && saved.attempted > 0 && (saved.attempted % 10 === 0 || saved.attempted === workingCompilationCards.length)) {
        window.trackStenoEvent("quiz_completed", { quiz_type: "compilation", comp_id: currentCompId, score: saved.correct, total: saved.attempted });
    }

    const filtered = activeCategoryFilter === "all" ? workingCompilationCards : workingCompilationCards.filter((c) => c.category === activeCategoryFilter);
    renderPaginationBar(currentCompilationPage, Math.ceil(filtered.length / COMPILATION_PER_PAGE), filtered);
};

function restoreCompQuizAnswerUI(uiIdx, selIdx, corIdx, encodedExp) {
    const btns = document.querySelectorAll(`.comp-opt-${uiIdx}`);
    const expContainer = document.getElementById(`quizExp-${uiIdx}`);
    if (!btns.length || !expContainer) return;

    btns.forEach((b) => {
        b.disabled = true;
        b.classList.add("opacity-50");
    });

    const correctText = currentLang === "hi" ? "✅ सही" : "✅ Correct";
    const incorrectText = currentLang === "hi" ? "❌ गलत" : "❌ Incorrect";

    if (selIdx === corIdx) {
        btns[selIdx].classList.remove("opacity-50");
        btns[selIdx].className = `w-full text-left font-bold text-xs md:text-sm p-3 rounded-xl transition flex items-center justify-between shadow-xs border border-emerald-500 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-900 dark:text-emerald-300 comp-opt-${uiIdx} disabled:cursor-not-allowed`;
        btns[selIdx].querySelector(".status-marker").textContent = correctText;
        expContainer.className = "mt-3.5 p-3 rounded-xl text-xs leading-relaxed font-semibold bg-emerald-50 dark:bg-emerald-900/30 text-emerald-900 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 block";
    } else {
        btns[selIdx].classList.remove("opacity-50");
        btns[selIdx].className = `w-full text-left font-bold text-xs md:text-sm p-3 rounded-xl transition flex items-center justify-between shadow-xs border border-rose-500 bg-rose-50 dark:bg-rose-900/30 text-rose-900 dark:text-rose-300 comp-opt-${uiIdx} disabled:cursor-not-allowed`;
        btns[selIdx].querySelector(".status-marker").textContent = incorrectText;

        if (btns[corIdx]) {
            btns[corIdx].classList.remove("opacity-50");
            btns[corIdx].className = `w-full text-left font-bold text-xs md:text-sm p-3 rounded-xl transition flex items-center justify-between shadow-xs border border-emerald-500 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-900 dark:text-emerald-300 comp-opt-${uiIdx} disabled:cursor-not-allowed`;
            btns[corIdx].querySelector(".status-marker").textContent = correctText;
        }
        expContainer.className = "mt-3.5 p-3 rounded-xl text-xs leading-relaxed font-semibold bg-rose-50 dark:bg-rose-900/30 text-rose-900 dark:text-rose-300 border border-rose-200 dark:border-rose-800 block";
    }
    expContainer.innerHTML = formatUIText(decodeURIComponent(encodedExp));
}

// ==========================================
// 15. INITIALIZATION, REST BOOKMARK ROUTER, FAB & NAV
// ==========================================
document.addEventListener("DOMContentLoaded", async () => {
    // 1. Mobile Menu & Steno Accordion
    document.getElementById("mobileMenuBtn")?.addEventListener("click", () => {
        document.getElementById("mobileMenu")?.classList.toggle("hidden");
    });
    document.getElementById("mobileStenoToggle")?.addEventListener("click", () => {
        const stenoMenu = document.getElementById("mobileStenoMenu");
        stenoMenu?.classList.toggle("hidden");
        stenoMenu?.classList.toggle("flex");
        const chev = document.getElementById("stenoChevron");
        if (chev && stenoMenu) chev.textContent = stenoMenu.classList.contains("hidden") ? "▼" : "▲";
    });

    // 2. Active Navbar Link Highlight
    let currentPath = window.location.pathname.split("?")[0].split("#")[0].replace(/\/$/, "").split("/").pop().replace(".html", "");
    if (!currentPath) currentPath = "index";
    document.querySelectorAll("nav a").forEach((link) => {
        const href = link.getAttribute("href");
        if (href && !href.startsWith("http") && !href.startsWith("mailto")) {
            const targetFile = href.split("?")[0].split("#")[0].split("/").pop().replace(".html", "") || "index";
            if (targetFile === currentPath) {
                link.classList.remove("text-slate-300", "text-cyan-300", "text-slate-400");
                link.classList.add("active-nav");
            }
        }
    });

    // 3. Floating Assistive FAB
    const fabContainer = document.getElementById("stenoFabContainer");
    const fabMain = document.getElementById("stenoFabMain");
    const fabMenu = document.getElementById("stenoFabMenu");
    const shareBtn = document.getElementById("fabShareBtn");

    if (fabContainer && fabMain && fabMenu) {
        let isDragging = false;
        let hasDragged = false;
        let startX = 0;
        let startY = 0;
        let initialX = 0;
        let initialY = 0;
        const fabSize = 52;

        if (isMobileDevice) {
            fabMain.addEventListener("click", (e) => {
                e.stopPropagation();
                fabMenu.classList.toggle("active");
            });
        } else {
            const savedX = localStorage.getItem("stenoFabX");
            const savedY = localStorage.getItem("stenoFabY");
            if (savedX !== null && savedY !== null) {
                const x = parseInt(savedX, 10);
                const y = parseInt(savedY, 10);
                if (x >= 0 && x <= window.innerWidth - fabSize && y >= 0 && y <= window.innerHeight - fabSize) {
                    fabContainer.style.left = x + "px";
                    fabContainer.style.top = y + "px";
                    fabContainer.style.right = "auto";
                    fabContainer.style.bottom = "auto";
                }
            }

            fabMain.addEventListener("mousedown", (e) => {
                if (e.target.closest("#stenoFabMenu")) return;
                isDragging = true;
                hasDragged = false;
                startX = e.clientX;
                startY = e.clientY;
                initialX = fabContainer.offsetLeft;
                initialY = fabContainer.offsetTop;
                document.body.style.userSelect = "none";
            });

            document.addEventListener("mousemove", (e) => {
                if (!isDragging) return;
                const dx = e.clientX - startX;
                const dy = e.clientY - startY;
                if (Math.abs(dx) > 12 || Math.abs(dy) > 12) hasDragged = true;
                if (!hasDragged) return;
                fabMenu.classList.remove("active");
                const newX = Math.max(0, Math.min(initialX + dx, window.innerWidth - fabSize));
                const newY = Math.max(0, Math.min(initialY + dy, window.innerHeight - fabSize));
                fabContainer.style.left = newX + "px";
                fabContainer.style.top = newY + "px";
                fabContainer.style.right = "auto";
                fabContainer.style.bottom = "auto";
            });

            document.addEventListener("mouseup", () => {
                if (!isDragging) return;
                isDragging = false;
                document.body.style.userSelect = "auto";
                if (hasDragged) {
                    const currentX = fabContainer.offsetLeft;
                    const targetX = currentX < window.innerWidth / 2 ? 10 : window.innerWidth - (fabSize + 10);
                    fabContainer.style.transition = "left 0.3s ease-out";
                    fabContainer.style.left = targetX + "px";
                    localStorage.setItem("stenoFabX", targetX);
                    localStorage.setItem("stenoFabY", fabContainer.offsetTop);
                    setTimeout(() => {
                        fabContainer.style.transition = "";
                    }, 300);
                } else {
                    fabMenu.classList.toggle("active");
                }
            });
        }
        document.addEventListener("click", (e) => {
            if (!fabContainer.contains(e.target)) fabMenu.classList.remove("active");
        });
        shareBtn?.addEventListener("click", async (e) => {
            e.preventDefault();
            const shareData = { title: document.title, text: "Check out this Stenogym resource!", url: window.location.href };
            try {
                if (navigator.share) await navigator.share(shareData);
                else {
                    await navigator.clipboard.writeText(window.location.href);
                    alert("Link copied to clipboard!");
                }
            } catch (err) {}
        });
    }

    // 4. Initial Language UI State + Sound Sync + Featured Gear Hydration (FIXED!)
    const btnsEn = [document.getElementById("btnLangEn"), document.getElementById("btnLangEnMob")];
    const btnsHi = [document.getElementById("btnLangHi"), document.getElementById("btnLangHiMob")];
    if (currentLang === "hi") {
        btnsHi.forEach((b) => {
            if (b) {
                b.classList.add("bg-indigo-600", "text-white");
                b.classList.remove("text-slate-400");
            }
        });
        btnsEn.forEach((b) => {
            if (b) {
                b.classList.remove("bg-indigo-600", "text-white");
                b.classList.add("text-slate-400");
            }
        });
    }
    applyStaticTranslations();
    syncQuizSoundButtons();
    hydrateCaFeaturedGear();

    // 5. Smart Deep-Link & REST Bookmark Router
    const bkmkParam = urlParams.get("bookmark");
    const topicParam = urlParams.get("topic");
    const folderParam = urlParams.get("folder");
    const tabParam = urlParams.get("tab") || sessionStorage.getItem("lastActiveTab") || "daily";

    if (bkmkParam) {
        if (bkmkParam.startsWith("daily_news_")) {
            const docIdRaw = bkmkParam.replace("daily_news_", "");
            try {
                const docData = await restGetDoc("daily_news", docIdRaw);
                if (docData && docData.date) {
                    selectedDateStr = docData.date;
                    if (dateInput) dateInput.value = selectedDateStr;
                    window.history.replaceState({}, "", `?tab=daily&date=${selectedDateStr}&bookmark=${encodeURIComponent(bkmkParam)}`);
                }
            } catch (e) {}
            setCadence(tabDaily, dailyFeedView, "daily", false);
            setTimeout(() => scrollToAndHighlight(bkmkParam, false), 700);
        } else if (bkmkParam.startsWith("comp_")) {
            const docIdRaw = bkmkParam.replace("comp_", "");
            try {
                const docData = await restGetDoc("ca_drills", docIdRaw);
                if (docData) {
                    const compKey = docData.id || docData.date;
                    window.history.replaceState({}, "", `?topic=${encodeURIComponent(compKey)}&bookmark=${encodeURIComponent(bkmkParam)}`);
                    await triggerTopicRouter(compKey, bkmkParam);
                } else {
                    setCadence(tabDaily, dailyFeedView, "daily", false);
                }
            } catch (e) {
                setCadence(tabDaily, dailyFeedView, "daily", false);
            }
        } else if (bkmkParam.includes("_")) {
            const lastUnderscore = bkmkParam.lastIndexOf("_");
            const compIdGuess = bkmkParam.substring(0, lastUnderscore);
            if (compIdGuess) {
                window.history.replaceState({}, "", `?topic=${encodeURIComponent(compIdGuess)}&bookmark=${encodeURIComponent(bkmkParam)}`);
                await triggerTopicRouter(compIdGuess, bkmkParam);
            } else {
                setCadence(tabDaily, dailyFeedView, "daily", false);
            }
        } else {
            setCadence(tabDaily, dailyFeedView, "daily", false);
        }
    } else if (topicParam) {
        await triggerTopicRouter(topicParam);
    } else if (tabParam === "weekly") {
        setCadence(tabWeekly, weeklyDrillView, "weekly", false);
    } else if (tabParam === "monthly") {
        activeMonthlyFolder = folderParam || null;
        setCadence(tabMonthly, monthlyPdfView, "monthly", false);
    } else if (tabParam === "special") {
        activeSpecialFolderFilter = folderParam || "all";
        setCadence(tabSpecial, specialTopicView, "special", false);
    } else {
        setCadence(tabDaily, dailyFeedView, "daily", false);
    }
});
