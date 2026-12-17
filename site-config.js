// ==========================================================
// STENOGYM GLOBAL SITE CONFIG & FUNNEL TRACKER (v1.1)
// Single Source of Truth for Social URLs, AdSense, PWA & GA4
// ==========================================================
(function () {
    "use strict";

    const STENOGYM_CONFIG = {
        brandName: "Stenogym",
        siteUrl: "https://stenogym.com",
        supportEmail: "stenogymsupport@gmail.com",
        ga4MeasurementId: "G-HH10S2KS46",
        // Paste your AdSense Publisher ID once approved (e.g. "ca-pub-1234567890123456")
        adsenseClientId: "",
        bundleDefaultPriceINR: 21,
        social: {
            telegram: "https://t.me/stenogym",
            facebook: "https://www.facebook.com/stenogym",
            youtube: "https://youtube.com/@stenogym",
            instagram: "https://www.instagram.com/stenogym"
        },
        editorialDesk: {
            authorName: "Stenogym Editorial Desk",
            sourcesNote: "Verified against PIB, RBI, Official Ministry Releases & Standard Exam References"
        }
    };

    window.STENOGYM_CONFIG = STENOGYM_CONFIG;

    // 1. Safe GA4 Funnel Event Tracker
    window.trackStenoEvent = function (eventName, params) {
        try {
            if (typeof window.gtag === "function") {
                window.gtag("event", eventName, Object.assign({
                    page_path: window.location.pathname
                }, params || {}));
            }
        } catch (e) {}
    };

    // 2. Non-Blocking Toast Helper (for Guest Bookmarks, Copy, etc.)
    window.showStenoToast = function (msg, actionText, actionHref) {
        try {
            let existing = document.getElementById("stenoGlobalToast");
            if (existing) existing.remove();

            const toast = document.createElement("div");
            toast.id = "stenoGlobalToast";
            toast.style.cssText =
                "position:fixed;bottom:84px;left:50%;transform:translateX(-50%);z-index:10050;" +
                "background:#0f172a;color:#f8fafc;border:1px solid rgba(99,102,241,0.5);" +
                "padding:10px 16px;border-radius:14px;box-shadow:0 12px 30px rgba(0,0,0,0.35);" +
                "font-size:12px;font-weight:700;display:flex;align-items:center;gap:10px;max-width:92vw;";

            const span = document.createElement("span");
            span.textContent = msg;
            toast.appendChild(span);

            if (actionText && actionHref) {
                const a = document.createElement("a");
                a.href = actionHref;
                a.textContent = actionText;
                a.style.cssText =
                    "background:#4f46e5;color:#fff;padding:4px 10px;border-radius:8px;" +
                    "text-decoration:none;white-space:nowrap;font-weight:800;";
                toast.appendChild(a);
            }

            document.body.appendChild(toast);
            setTimeout(() => {
                toast.style.opacity = "0";
                toast.style.transition = "opacity 0.3s ease";
                setTimeout(() => toast.remove(), 320);
            }, 3600);
        } catch (e) {}
    };

    // 3. Auto-Hydrate Links, Facebook Icons & Click Telemetry
    function hydrateBrandLinks() {
        const legacyTgPattern = /t\.me\/\+3EJOKkceGBA4YWE1/i;
        document.querySelectorAll("a[href]").forEach((a) => {
            const href = a.getAttribute("href") || "";
            if (legacyTgPattern.test(href)) {
                a.setAttribute("href", STENOGYM_CONFIG.social.telegram);
            }
        });

        // Ensure Facebook SVG icon exists inside Floating Assistive Menu if missing
        const fabMenu = document.getElementById("stenoFabMenu");
        if (fabMenu && !fabMenu.querySelector('a[href*="facebook.com"]')) {
            const fbFab = document.createElement("a");
            fbFab.href = STENOGYM_CONFIG.social.facebook;
            fbFab.target = "_blank";
            fbFab.rel = "noopener noreferrer";
            fbFab.className = "fab-item";
            fbFab.style.backgroundColor = "#1877F2";
            fbFab.title = "Facebook Page";
            fbFab.setAttribute("aria-label", "Follow Stenogym on Facebook");
            fbFab.innerHTML =
                '<svg class="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">' +
                '<path d="M22.675 0h-21.35c-.732 0-1.325.593-1.325 1.325v21.351c0 .731.593 1.324 1.325 1.324h11.495v-9.294h-3.128v-3.622h3.128v-2.671c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12v9.293h6.116c.73 0 1.323-.593 1.323-1.325v-21.35c0-.732-.593-1.325-1.325-1.325z"/>' +
                "</svg>";
            const shareBtn = fabMenu.querySelector("#fabShareBtn");
            if (shareBtn) fabMenu.insertBefore(fbFab, shareBtn);
            else fabMenu.appendChild(fbFab);
        }

        // Ensure Facebook icon exists in Footer social row if missing
        const footerSocialRow = document.querySelector("footer .flex.gap-4.pt-2");
        if (footerSocialRow && !footerSocialRow.querySelector('a[href*="facebook.com"]')) {
            const fbFoot = document.createElement("a");
            fbFoot.href = STENOGYM_CONFIG.social.facebook;
            fbFoot.target = "_blank";
            fbFoot.rel = "noopener noreferrer";
            fbFoot.title = "Facebook";
            fbFoot.setAttribute("aria-label", "Follow Stenogym on Facebook");
            fbFoot.className = "w-8 h-8 rounded-full bg-[#1877F2] flex items-center justify-center text-white transition shadow-sm hover:scale-110";
            fbFoot.innerHTML =
                '<svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">' +
                '<path d="M22.675 0h-21.35c-.732 0-1.325.593-1.325 1.325v21.351c0 .731.593 1.324 1.325 1.324h11.495v-9.294h-3.128v-3.622h3.128v-2.671c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12v9.293h6.116c.73 0 1.323-.593 1.323-1.325v-21.35c0-.732-.593-1.325-1.325-1.325z"/>' +
                "</svg>";
            const contactAnchor = footerSocialRow.querySelector('a[href="contact.html"]');
            if (contactAnchor) footerSocialRow.insertBefore(fbFoot, contactAnchor);
            else footerSocialRow.appendChild(fbFoot);
        }

        // Global delegated funnel click telemetry
        document.addEventListener("click", (e) => {
            const link = e.target.closest("a[href]");
            if (!link) return;
            const href = link.getAttribute("href") || "";
            if (/t\.me\/stenogym/i.test(href)) {
                window.trackStenoEvent("telegram_join_click", { link_location: link.closest("footer") ? "footer" : "body" });
            } else if (/youtube\.com\/@stenogym/i.test(href)) {
                window.trackStenoEvent("youtube_marathon_click", { link_url: href });
            } else if (/facebook\.com\/stenogym/i.test(href)) {
                window.trackStenoEvent("facebook_page_click", { link_url: href });
            } else if (/amzn\.to|amazon\.in|fkrt\.|flipkart\.|testbook\.|oliveboard\.|cuelinks\.|earnkaro\./i.test(href)) {
                window.trackStenoEvent("gear_affiliate_click", {
                    product_name: (link.getAttribute("data-product-name") || link.textContent || "").trim().slice(0, 80),
                    link_url: href
                });
            } else if (/razorpay\.|rzp\.io|cosmofeed\.com|topmate\.io/i.test(href)) {
                window.trackStenoEvent("bundle_21_click", { link_url: href });
            }
        });
    }

    // 4. Optional Auto-Load AdSense Script when adsenseClientId is configured
    function initAdSense() {
        if (!STENOGYM_CONFIG.adsenseClientId) return;
        if (document.querySelector('script[src*="pagead2.googlesyndication.com"]')) return;
        const s = document.createElement("script");
        s.async = true;
        s.crossOrigin = "anonymous";
        s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(STENOGYM_CONFIG.adsenseClientId)}`;
        document.head.appendChild(s);
    }

    // 5. Register Lightweight PWA Service Worker on HTTPS
    function registerPWA() {
        if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
            window.addEventListener("load", () => {
                navigator.serviceWorker.register("/sw.js").catch(() => {});
            });
        }
    }

    document.addEventListener("DOMContentLoaded", () => {
        hydrateBrandLinks();
        initAdSense();
    });
    registerPWA();
})();
