// Stenogym Master Command Center Engine (v3.0 — Hybrid Firestore REST Reads + SDK Writes)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { initializeFirestore, collection, addDoc, serverTimestamp, doc, deleteDoc, updateDoc } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

const FIREBASE_PROJECT_ID = "stenogym";
const FIRESTORE_REST_BASE = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents`;
const firebaseConfig = { apiKey: "AIzaSyCilbp4K3EXNZbG2a4R-CeZQk7ijtqQh10", authDomain: "stenogym.firebaseapp.com", projectId: FIREBASE_PROJECT_ID };
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, { experimentalForceLongPolling: true });

// =========================================================
// HYBRID FIRESTORE REST API READ HELPERS (PAGINATED + AUTH)
// =========================================================
function parseRestValue(val) {
    if (!val || typeof val !== "object") return null;
    if (val.stringValue !== undefined) return val.stringValue;
    if (val.booleanValue !== undefined) return val.booleanValue;
    if (val.integerValue !== undefined) return parseInt(val.integerValue, 10);
    if (val.doubleValue !== undefined) return parseFloat(val.doubleValue);
    if (val.timestampValue !== undefined) return val.timestampValue;
    if (val.arrayValue !== undefined) {
        return Array.isArray(val.arrayValue.values) ? val.arrayValue.values.map(parseRestValue) : [];
    }
    if (val.mapValue !== undefined && val.mapValue.fields) {
        const obj = {};
        for (const [k, v] of Object.entries(val.mapValue.fields)) obj[k] = parseRestValue(v);
        return obj;
    }
    return null;
}

function formatRestDoc(docObj) {
    const data = {};
    if (docObj && docObj.fields) {
        for (const [k, v] of Object.entries(docObj.fields)) data[k] = parseRestValue(v);
    }
    const id = docObj?.name ? docObj.name.split("/").pop() : "";
    return { id, _createTime: docObj?.createTime || null, _updateTime: docObj?.updateTime || null, ...data };
}

function parseTimestampMs(val) {
    if (!val) return 0;
    if (typeof val === "number") return val;
    if (typeof val === "string") {
        const ms = Date.parse(val);
        return isNaN(ms) ? 0 : ms;
    }
    if (typeof val === "object") {
        if (typeof val.toDate === "function") return val.toDate().getTime();
        if (typeof val.seconds === "number") return val.seconds * 1000;
    }
    return 0;
}

function formatAnyDate(val, fallback = "Just now") {
    const ms = parseTimestampMs(val);
    return ms ? new Date(ms).toLocaleDateString() : fallback;
}

async function getRestAuthHeaders() {
    const headers = {};
    try {
        if (auth.currentUser) {
            const token = await auth.currentUser.getIdToken();
            if (token) headers["Authorization"] = `Bearer ${token}`;
        }
    } catch (e) {}
    return headers;
}

async function restListCollection(collectionName, { pageSize = 300, maskFields = null, maxPages = 25 } = {}) {
    const headers = await getRestAuthHeaders();
    const docs = [];
    let pageToken = "";
    let page = 0;

    while (page < maxPages) {
        page++;
        const params = new URLSearchParams();
        params.set("pageSize", String(pageSize));
        if (pageToken) params.set("pageToken", pageToken);
        if (Array.isArray(maskFields)) {
            maskFields.forEach((f) => params.append("mask.fieldPaths", f));
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);
        try {
            const url = `${FIRESTORE_REST_BASE}/${encodeURIComponent(collectionName)}?${params.toString()}`;
            const res = await fetch(url, { headers, signal: controller.signal });
            if (!res.ok) {
                let errDetail = `HTTP ${res.status}`;
                try {
                    const errJson = await res.json();
                    if (errJson?.error?.message) errDetail = errJson.error.message;
                } catch (e) {}
                throw new Error(`REST read failed (${errDetail})`);
            }
            const json = await res.json();
            if (Array.isArray(json.documents)) {
                json.documents.forEach((d) => docs.push(formatRestDoc(d)));
            }
            if (!json.nextPageToken) break;
            pageToken = json.nextPageToken;
        } finally {
            clearTimeout(timer);
        }
    }
    return docs;
}

async function verifyRestConnection() {
    const stat = document.getElementById('dbStatus');
    if (stat) stat.innerHTML = '<span class="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse"></span> Verifying REST DB...';
    try {
        await restListCollection("blogs", { pageSize: 1, maskFields: ["slug"], maxPages: 1 });
        if (stat) stat.innerHTML = '<span class="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> Live DB (REST + LP)';
    } catch (err) {
        console.error("REST Health Check Failed:", err);
        if (stat) stat.innerHTML = '<span class="w-2.5 h-2.5 rounded-full bg-rose-500"></span> REST DB Error';
    }
}

// Security Bouncer
let authResolved = false;
setTimeout(() => {
    if (!authResolved) {
        const sub = document.getElementById('authOverlaySub');
        if (sub) sub.textContent = "Still waiting for Firebase Auth... check internet connection or refresh.";
    }
}, 7000);

onAuthStateChanged(auth, (user) => {
    authResolved = true;
    if (user && user.email === "subhashisdeysarkar1998@gmail.com") {
        document.getElementById('securityOverlay').style.opacity = '0';
        setTimeout(() => { document.getElementById('securityOverlay').classList.add('hidden'); document.body.classList.remove('overflow-hidden'); }, 500);
        verifyRestConnection();
    } else { window.location.href = "login.html"; }
});

// Navigation Logic
const navBtns = document.querySelectorAll('.nav-btn');
const contents = document.querySelectorAll('.tab-content');
const headerTitle = document.getElementById('headerTitle');
const sidebar = document.getElementById('megaSidebar');
const overlay = document.getElementById('sidebarOverlay');

function closeSidebar() { sidebar.classList.add('-translate-x-full'); overlay.classList.add('hidden'); }
document.getElementById('mobileMenuBtn').addEventListener('click', () => { sidebar.classList.remove('-translate-x-full'); overlay.classList.remove('hidden'); });
document.getElementById('closeSidebarBtn').addEventListener('click', closeSidebar);
overlay.addEventListener('click', closeSidebar);

navBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        navBtns.forEach(b => { b.classList.remove('active', 'bg-indigo-600', 'text-white', 'shadow-sm'); b.classList.add('text-slate-400'); });
        btn.classList.add('active', 'bg-indigo-600', 'text-white', 'shadow-sm'); btn.classList.remove('text-slate-400');
        
        contents.forEach(c => c.classList.remove('active'));
        const target = document.getElementById(btn.getAttribute('data-target'));
        target.classList.add('active');
        headerTitle.textContent = btn.textContent.replace(/[^a-zA-Z\s]/g, '').trim();
        closeSidebar();
        
        if(target.id === 'tab-gk-manage') fetchGKManage();
        if(target.id === 'tab-library') fetchLibrary();
        if(target.id === 'tab-blog-manage') fetchBlogs();
        if(target.id === 'tab-store') fetchStoreProducts();
        if(target.id === 'tab-analytics') fetchAnalytics();
    });
});

window.escapeHtml = (val) => { const d = document.createElement('div'); d.textContent = val ?? ''; return d.innerHTML; };

// PDF SMART HIGHLIGHTING UTILITY
function formatPDFText(str) {
    if(!str) return "";
    let clean = escapeHtml(str); 
    
    clean = clean.replace(/\*\*(.*?)\*\*/g, '$$B$$$1$$/B$$');
    clean = clean.replace(/\b(First|Highest|Gold|Silver|Bronze|Winner|Champion|Top|Largest|Maiden)\b/gi, '$$G$$$1$$/G$$');
    
    clean = clean.replace(/\$\$B\$\$(.*?)\$\$\/B\$\$/g, '<span style="background-color: #fef08a; padding: 1px 4px; border-radius: 4px; font-weight: 900; color: #0f172a;">$1</span>');
    clean = clean.replace(/\$\$G\$\$(.*?)\$\$\/G\$\$/g, '<span style="color: #059669; font-weight: 900;">$1</span>');
    
    return clean;
}

/* ========================================================= */
/* 2. TRANSLATION ENGINE & QUILL EDITORS                     */
/* ========================================================= */
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function translatePlainTextEnToHi(text) {
    const raw = String(text || "");
    if (!raw.trim()) return raw;

    const fetchChunk = async (part) => {
        if (!part.trim()) return part;
        try {
            const res = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=hi&dt=t&q=${encodeURIComponent(part)}`);
            if (!res.ok) throw new Error("HTTP " + res.status);
            const data = await res.json();
            if (Array.isArray(data?.[0])) {
                return data[0].map(item => item?.[0] || "").join('');
            }
            return part;
        } catch (e) {
            console.error("Translation Error:", e);
            return part;
        }
    };

    if (raw.length <= 1000) {
        await delay(140);
        return await fetchChunk(raw);
    }

    // Safely chunk long plain text along sentence/newline boundaries
    const sentences = raw.match(/[^.!?\n]+[.!?\n]*\s*/g) || [raw];
    let out = "";
    let buf = "";
    for (const s of sentences) {
        if ((buf + s).length > 900 && buf.trim()) {
            await delay(180);
            out += await fetchChunk(buf);
            buf = s;
        } else {
            buf += s;
        }
    }
    if (buf.trim()) {
        await delay(180);
        out += await fetchChunk(buf);
    }
    return out || raw;
}

async function translateHtmlEnToHi(html) {
    if (!html || !String(html).trim()) return "";
    const container = document.createElement('div');
    container.innerHTML = html;

    const textNodes = [];
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
            const parentTag = node.parentElement ? node.parentElement.tagName : '';
            if (['SCRIPT', 'STYLE', 'CODE', 'PRE'].includes(parentTag)) return NodeFilter.FILTER_REJECT;
            if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
            return NodeFilter.FILTER_ACCEPT;
        }
    });
    while (walker.nextNode()) textNodes.push(walker.currentNode);

    // Translate visible text nodes in small throttled batches — zero HTML tags ever sent!
    const BATCH_SIZE = 3;
    for (let i = 0; i < textNodes.length; i += BATCH_SIZE) {
        const batch = textNodes.slice(i, i + BATCH_SIZE);
        await Promise.all(batch.map(async (node) => {
            const orig = node.nodeValue || "";
            const m = orig.match(/^(\s*)([\s\S]*?)(\s*)$/);
            if (!m || !m[2].trim()) return;
            const translated = await translatePlainTextEnToHi(m[2]);
            if (translated && translated.trim()) {
                node.nodeValue = m[1] + translated + m[3];
            }
        }));
        if (i + BATCH_SIZE < textNodes.length) await delay(160);
    }
    return container.innerHTML;
}

async function translateEnToHi(text) {
    if (!text || String(text).trim() === "") return "";
    const str = String(text);
    if (/<\/?(p|div|h[1-6]|ul|ol|li|blockquote|strong|b|em|i|u|a|br|span|table|tr|td|th)\b[^>]*>/i.test(str)) {
        return await translateHtmlEnToHi(str);
    }
    return await translatePlainTextEnToHi(str);
}

const qOptions = { theme: 'snow', modules: { toolbar: [[{'header': [1,2,3,false]}], ['bold','italic','underline'], [{'list': 'ordered'},{'list': 'bullet'}], ['blockquote', 'link', 'clean']] } };
window.quillGkEn = new Quill('#quillGkEn', { ...qOptions, placeholder: 'Write or paste English notes here...' });
window.quillGkHi = new Quill('#quillGkHi', { ...qOptions, placeholder: 'यहाँ हिंदी नोट्स लिखें...' });
window.quillBlogEn = new Quill('#quillBlogEn', { ...qOptions, placeholder: 'Write English article...' });
window.quillBlogHi = new Quill('#quillBlogHi', { ...qOptions, placeholder: 'यहाँ हिंदी लेख लिखें...' });

window.quillEditBlogEn = new Quill('#quillEditBlogEn', { ...qOptions, placeholder: 'Edit English article...' });
window.quillEditBlogHi = new Quill('#quillEditBlogHi', { ...qOptions, placeholder: 'हिंदी लेख संपादित करें...' });

let activeImageQuill = null;
let savedCursorIndex = 0;
 
window.triggerImageUpload = function(editorStr) {
    if(editorStr === 'gk_en') activeImageQuill = window.quillGkEn;
    if(editorStr === 'gk_hi') activeImageQuill = window.quillGkHi;
    if(editorStr === 'blog_en') activeImageQuill = window.quillBlogEn;
    if(editorStr === 'blog_hi') activeImageQuill = window.quillBlogHi;
    
    const range = activeImageQuill.getSelection(true);
    savedCursorIndex = range ? range.index : activeImageQuill.getLength();
    document.getElementById('globalImageUploader').click();
};

document.getElementById('globalImageUploader').addEventListener('change', async (e) => {
    const file = e.target.files[0]; 
    if (!file || !activeImageQuill) return;

    try {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = async () => {
            const base64Image = reader.result.split(',')[1]; 

            const res = await fetch("/api/upload-image", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ image: base64Image })
            });
            
            const data = await res.json();
            
            if (data.success && data.data?.url) {
                activeImageQuill.insertEmbed(savedCursorIndex, 'image', data.data.url);
                alert("Image uploaded and inserted successfully!");
            } else { 
                throw new Error(data.error?.message || "ImgBB upload failed."); 
            }
        };
    } catch (err) { 
        alert("Upload error: " + err.message); 
    } finally { 
        e.target.value = ''; 
    }
});

/* ========================================================= */
/* 3. STATIC GK INGESTION & AUTHORING ENGINE                 */
/* ========================================================= */
window.switchGkEditor = function(m) {
    ['notes','flashcards','practice','mcqs'].forEach(k => {
        document.getElementById('btn-edit-'+k).classList.remove('active', 'text-indigo-600');
        document.getElementById('btn-edit-'+k).classList.add('text-slate-500');
        document.getElementById('editor-'+k).classList.add('hidden');
    });
    document.getElementById('btn-edit-'+m).classList.add('active', 'text-indigo-600');
    document.getElementById('btn-edit-'+m).classList.remove('text-slate-500');
    document.getElementById('editor-'+m).classList.remove('hidden');
};

window.updateGKCounts = function() {
    document.getElementById('countGkFlashcards').textContent = document.querySelectorAll('.fc-entry').length;
    document.getElementById('countGkPractice').textContent = document.querySelectorAll('.practice-entry').length;
    document.getElementById('countGkMcqs').textContent = document.querySelectorAll('.mcq-entry').length;
};

window.openGKPasteModal = () => document.getElementById('jsonGkPasteModal').classList.remove('hidden');
window.closeGKPasteModal = () => document.getElementById('jsonGkPasteModal').classList.add('hidden');

window.ingestGKFromClipboard = async () => {
    try {
        const text = await navigator.clipboard.readText();
        if (!text) throw new Error("Clipboard is empty.");
        parseAndPopulateGK(text);
    } catch (err) {
        alert("Cannot read clipboard automatically. Opening Manual Paste Box.");
        openGKPasteModal();
    }
};

window.processPastedGKJson = () => {
    const raw = document.getElementById('rawGkJsonInput').value;
    parseAndPopulateGK(raw);
    closeGKPasteModal();
};

function parseAndPopulateGK(rawText) {
    try {
        let clean = rawText.trim();
        const start = clean.indexOf('{');
        const end = clean.lastIndexOf('}');
        if (start !== -1 && end !== -1) clean = clean.substring(start, end + 1);

        const data = JSON.parse(clean);

        if (data.subjectKey) {
            const subjSelect = document.getElementById('gkSubject');
            if (subjSelect.querySelector(`option[value="${data.subjectKey}"]`)) {
                subjSelect.value = data.subjectKey;
            }
        }
        if (data.topicTitle) document.getElementById('gkTopicTitle').value = data.topicTitle;
        if (data.topicTitle_hi) document.getElementById('gkTopicTitle_hi').value = data.topicTitle_hi;

        if (data.notesHtml || data.notes) {
            window.quillGkEn.clipboard.dangerouslyPasteHTML(data.notesHtml || data.notes);
        }
        if (data.notesHtml_hi || data.notes_hi) {
            window.quillGkHi.clipboard.dangerouslyPasteHTML(data.notesHtml_hi || data.notes_hi);
        }

        if (Array.isArray(data.flashcards) && data.flashcards.length > 0) {
            document.getElementById('flashcardsContainer').innerHTML = "";
            const hiCards = Array.isArray(data.flashcards_hi) ? data.flashcards_hi : [];
            data.flashcards.forEach((fc, idx) => {
                const hFc = hiCards[idx] || {};
                addFlashcardUI(fc.front || "", fc.back || "", fc.context || "", hFc.front || "", hFc.back || "", hFc.context || "");
            });
        }
        
        if (Array.isArray(data.practiceQs) && data.practiceQs.length > 0) {
            document.getElementById('practiceContainer').innerHTML = "";
            const hiPracs = Array.isArray(data.practiceQs_hi) ? data.practiceQs_hi : [];
            data.practiceQs.forEach((pq, idx) => {
                const hPq = hiPracs[idx] || {};
                addPracticeUI(
                    pq.question || "", pq.options?.[0] || "", pq.options?.[1] || "", pq.options?.[2] || "", pq.options?.[3] || "", pq.explanation || "", pq.correctIndex ?? 0, pq.sourceExam || "Concept Check",
                    hPq.question || "", hPq.options?.[0] || "", hPq.options?.[1] || "", hPq.options?.[2] || "", hPq.options?.[3] || "", hPq.explanation || ""
                );
            });
        }

        if (Array.isArray(data.mcqs) && data.mcqs.length > 0) {
            document.getElementById('mcqsContainer').innerHTML = "";
            const hiMcqs = Array.isArray(data.mcqs_hi) ? data.mcqs_hi : [];
            data.mcqs.forEach((mq, idx) => {
                const hMq = hiMcqs[idx] || {};
                addMcqUI(
                    mq.question || "", mq.options?.[0] || "", mq.options?.[1] || "", mq.options?.[2] || "", mq.options?.[3] || "", mq.explanation || "", mq.correctIndex ?? 0, mq.sourceExam || "SSC CGL",
                    hMq.question || "", hMq.options?.[0] || "", hMq.options?.[1] || "", hMq.options?.[2] || "", hMq.options?.[3] || "", hMq.explanation || ""
                );
            });
        }

        updateGKCounts();
        alert(`✅ Successfully loaded topic: ${data.topicTitle || 'New Topic'} with ${(data.flashcards||[]).length} flashcards, ${(data.practiceQs||[]).length} Practice Qs & ${(data.mcqs||[]).length} MCQs!`);
    } catch (err) {
        alert("Failed to parse Static GK JSON: " + err.message);
    }
}

window.addFlashcardUI = function(fen="", bken="", cen="", fhi="", bkhi="", chi="") {
    const html = `
        <div class="fc-entry bg-slate-50 border border-slate-200 p-4 rounded-2xl relative grid grid-cols-1 md:grid-cols-2 gap-4 shadow-sm">
            <button onclick="this.parentElement.remove(); updateGKCounts();" class="absolute -top-2 -right-2 bg-rose-500 hover:bg-rose-600 text-white rounded-full w-6 h-6 leading-none shadow-md z-10 font-bold">&times;</button>
            <div class="space-y-2">
                <span class="text-[10px] font-black uppercase text-indigo-700 tracking-wider">English Card</span>
                <input class="fc-en-f w-full border border-slate-200 rounded-lg p-2 text-xs font-bold bg-white" placeholder="Front (Active Recall Question)" value="${escapeHtml(fen)}">
                <input class="fc-en-b w-full border border-slate-200 rounded-lg p-2 text-xs font-semibold bg-white" placeholder="Back (Precise Fact Answer)" value="${escapeHtml(bken)}">
                <input class="fc-en-c w-full border border-slate-200 rounded-lg p-2 text-xs bg-white text-slate-600" placeholder="Context / Exam Trap Link" value="${escapeHtml(cen)}">
            </div>
            <div class="space-y-2 bg-emerald-50/40 p-3 rounded-xl border border-emerald-100">
                <span class="text-[10px] font-black uppercase text-emerald-800 tracking-wider">Hindi Card (हिंदी)</span>
                <input class="fc-hi-f w-full border border-emerald-200 rounded-lg p-2 text-xs font-bold bg-white" placeholder="सामने (प्रश्न)" value="${escapeHtml(fhi)}">
                <input class="fc-hi-b w-full border border-emerald-200 rounded-lg p-2 text-xs font-semibold bg-white" placeholder="पीछे (उत्तर)" value="${escapeHtml(bkhi)}">
                <input class="fc-hi-c w-full border border-emerald-200 rounded-lg p-2 text-xs bg-white text-slate-600" placeholder="संदर्भ" value="${escapeHtml(chi)}">
            </div>
        </div>`;
    document.getElementById('flashcardsContainer').insertAdjacentHTML('beforeend', html);
    updateGKCounts();
};

window.addPracticeUI = function(
    qEn="", o1En="", o2En="", o3En="", o4En="", expEn="", ansIdx=0, src="Concept Check",
    qHi="", o1Hi="", o2Hi="", o3Hi="", o4Hi="", expHi=""
) {
    const html = `
        <div class="practice-entry bg-slate-50 border border-slate-200 p-4 rounded-2xl relative shadow-sm">
            <button onclick="this.parentElement.remove(); updateGKCounts();" class="absolute -top-2 -right-2 bg-rose-500 hover:bg-rose-600 text-white rounded-full w-6 h-6 leading-none shadow-md z-10 font-bold">&times;</button>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div class="space-y-2">
                    <span class="text-[10px] font-black uppercase text-sky-700 tracking-wider">English Practice Q</span>
                    <input class="prac-en-q w-full border border-slate-200 rounded-lg p-2 font-bold text-xs bg-white" placeholder="Question" value="${escapeHtml(qEn)}">
                    <div class="grid grid-cols-2 gap-2">
                        <input class="prac-en-o1 border rounded-lg p-1.5 text-xs bg-white" placeholder="Opt A" value="${escapeHtml(o1En)}">
                        <input class="prac-en-o2 border rounded-lg p-1.5 text-xs bg-white" placeholder="Opt B" value="${escapeHtml(o2En)}">
                        <input class="prac-en-o3 border rounded-lg p-1.5 text-xs bg-white" placeholder="Opt C" value="${escapeHtml(o3En)}">
                        <input class="prac-en-o4 border rounded-lg p-1.5 text-xs bg-white" placeholder="Opt D" value="${escapeHtml(o4En)}">
                    </div>
                    <input class="prac-en-exp w-full border border-slate-200 rounded-lg p-2 text-xs bg-white text-slate-600" placeholder="Explanation" value="${escapeHtml(expEn)}">
                </div>
                <div class="space-y-2 bg-emerald-50/40 p-3 rounded-xl border border-emerald-100">
                    <span class="text-[10px] font-black uppercase text-emerald-800 tracking-wider">Hindi Practice Q (हिंदी)</span>
                    <input class="prac-hi-q w-full border border-emerald-200 rounded-lg p-2 font-bold text-xs bg-white" placeholder="प्रश्न (हिंदी)" value="${escapeHtml(qHi)}">
                    <div class="grid grid-cols-2 gap-2">
                        <input class="prac-hi-o1 border border-emerald-200 rounded-lg p-1.5 text-xs bg-white" placeholder="विकल्प A" value="${escapeHtml(o1Hi)}">
                        <input class="prac-hi-o2 border border-emerald-200 rounded-lg p-1.5 text-xs bg-white" placeholder="विकल्प B" value="${escapeHtml(o2Hi)}">
                        <input class="prac-hi-o3 border border-emerald-200 rounded-lg p-1.5 text-xs bg-white" placeholder="विकल्प C" value="${escapeHtml(o3Hi)}">
                        <input class="prac-hi-o4 border border-emerald-200 rounded-lg p-1.5 text-xs bg-white" placeholder="विकल्प D" value="${escapeHtml(o4Hi)}">
                    </div>
                    <input class="prac-hi-exp w-full border border-emerald-200 rounded-lg p-2 text-xs bg-white text-slate-600" placeholder="व्याख्या (हिंदी)" value="${escapeHtml(expHi)}">
                </div>
            </div>
            <div class="mt-3 pt-3 border-t border-slate-200 flex flex-wrap items-center gap-4 text-xs font-bold text-slate-700">
                <div class="flex items-center gap-2">
                    <span>Correct Index (0-3):</span>
                    <input type="number" class="prac-ans w-14 border rounded-lg p-1 text-center font-mono font-bold bg-white" value="${ansIdx}" min="0" max="3">
                </div>
                <div class="flex items-center gap-2">
                    <span>Source Tag:</span>
                    <input type="text" class="prac-src border rounded-lg p-1 text-xs bg-white w-40" placeholder="e.g. Concept Check" value="${escapeHtml(src)}">
                </div>
            </div>
        </div>`;
    document.getElementById('practiceContainer').insertAdjacentHTML('beforeend', html);
    updateGKCounts();
};

window.addMcqUI = function(
    qEn="", o1En="", o2En="", o3En="", o4En="", expEn="", ansIdx=0, src="SSC CGL",
    qHi="", o1Hi="", o2Hi="", o3Hi="", o4Hi="", expHi=""
) {
    const html = `
        <div class="mcq-entry bg-slate-50 border border-slate-200 p-4 rounded-2xl relative shadow-sm">
            <button onclick="this.parentElement.remove(); updateGKCounts();" class="absolute -top-2 -right-2 bg-rose-500 hover:bg-rose-600 text-white rounded-full w-6 h-6 leading-none shadow-md z-10 font-bold">&times;</button>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div class="space-y-2">
                    <span class="text-[10px] font-black uppercase text-indigo-700 tracking-wider">English PYQ / Drill</span>
                    <input class="mq-en-q w-full border border-slate-200 rounded-lg p-2 font-bold text-xs bg-white" placeholder="Question" value="${escapeHtml(qEn)}">
                    <div class="grid grid-cols-2 gap-2">
                        <input class="mq-en-o1 border rounded-lg p-1.5 text-xs bg-white" placeholder="Opt A" value="${escapeHtml(o1En)}">
                        <input class="mq-en-o2 border rounded-lg p-1.5 text-xs bg-white" placeholder="Opt B" value="${escapeHtml(o2En)}">
                        <input class="mq-en-o3 border rounded-lg p-1.5 text-xs bg-white" placeholder="Opt C" value="${escapeHtml(o3En)}">
                        <input class="mq-en-o4 border rounded-lg p-1.5 text-xs bg-white" placeholder="Opt D" value="${escapeHtml(o4En)}">
                    </div>
                    <input class="mq-en-exp w-full border border-slate-200 rounded-lg p-2 text-xs bg-white text-slate-600" placeholder="Explanation" value="${escapeHtml(expEn)}">
                </div>
                <div class="space-y-2 bg-emerald-50/40 p-3 rounded-xl border border-emerald-100">
                    <span class="text-[10px] font-black uppercase text-emerald-800 tracking-wider">Hindi PYQ / Drill (हिंदी)</span>
                    <input class="mq-hi-q w-full border border-emerald-200 rounded-lg p-2 font-bold text-xs bg-white" placeholder="प्रश्न (हिंदी)" value="${escapeHtml(qHi)}">
                    <div class="grid grid-cols-2 gap-2">
                        <input class="mq-hi-o1 border border-emerald-200 rounded-lg p-1.5 text-xs bg-white" placeholder="विकल्प A" value="${escapeHtml(o1Hi)}">
                        <input class="mq-hi-o2 border border-emerald-200 rounded-lg p-1.5 text-xs bg-white" placeholder="विकल्प B" value="${escapeHtml(o2Hi)}">
                        <input class="mq-hi-o3 border border-emerald-200 rounded-lg p-1.5 text-xs bg-white" placeholder="विकल्प C" value="${escapeHtml(o3Hi)}">
                        <input class="mq-hi-o4 border border-emerald-200 rounded-lg p-1.5 text-xs bg-white" placeholder="विकल्प D" value="${escapeHtml(o4Hi)}">
                    </div>
                    <input class="mq-hi-exp w-full border border-emerald-200 rounded-lg p-2 text-xs bg-white text-slate-600" placeholder="व्याख्या (हिंदी)" value="${escapeHtml(expHi)}">
                </div>
            </div>
            <div class="mt-3 pt-3 border-t border-slate-200 flex flex-wrap items-center gap-4 text-xs font-bold text-slate-700">
                <div class="flex items-center gap-2">
                    <span>Correct Index (0-3):</span>
                    <input type="number" class="mq-ans w-14 border rounded-lg p-1 text-center font-mono font-bold bg-white" value="${ansIdx}" min="0" max="3">
                </div>
                <div class="flex items-center gap-2">
                    <span>Exam Source:</span>
                    <input type="text" class="mq-src border rounded-lg p-1 text-xs bg-white w-40" placeholder="e.g. SSC CGL 2024" value="${escapeHtml(src)}">
                </div>
            </div>
        </div>`;
    document.getElementById('mcqsContainer').insertAdjacentHTML('beforeend', html);
    updateGKCounts();
};

window.autoTranslateGK = async function() {
    const btn = document.getElementById('btnAutoTranslateGK'); btn.innerHTML = "⚡ Translating..."; btn.disabled = true;
    try {
        const titleEn = document.getElementById('gkTopicTitle').value;
        if(titleEn) document.getElementById('gkTopicTitle_hi').value = await translateEnToHi(titleEn);
        
        const notesEn = window.quillGkEn.root.innerHTML;
        if(notesEn && notesEn !== "<p><br></p>") {
            window.quillGkHi.clipboard.dangerouslyPasteHTML(await translateEnToHi(notesEn));
        }

        const fcElements = document.querySelectorAll('.fc-entry');
        for (let fc of fcElements) {
            const fEn = fc.querySelector('.fc-en-f').value;
            const bEn = fc.querySelector('.fc-en-b').value;
            const cEn = fc.querySelector('.fc-en-c').value;
            
            const payload = [fEn, bEn, cEn].join(' ||| ');
            if(payload.trim() !== "") {
                const translatedStr = await translateEnToHi(payload);
                const parts = translatedStr.split(' ||| ');
                fc.querySelector('.fc-hi-f').value = parts[0] ? parts[0].trim() : '';
                fc.querySelector('.fc-hi-b').value = parts[1] ? parts[1].trim() : '';
                fc.querySelector('.fc-hi-c').value = parts[2] ? parts[2].trim() : '';
            }
        }
        
        const pracElements = document.querySelectorAll('.practice-entry');
        for (let pq of pracElements) {
            const q = pq.querySelector('.prac-en-q').value;
            const o1 = pq.querySelector('.prac-en-o1').value;
            const o2 = pq.querySelector('.prac-en-o2').value;
            const o3 = pq.querySelector('.prac-en-o3').value;
            const o4 = pq.querySelector('.prac-en-o4').value;
            const exp = pq.querySelector('.prac-en-exp').value;
            
            const payload = [q, o1, o2, o3, o4, exp].join(' ||| ');
            if(payload.trim() !== "") {
                const translatedStr = await translateEnToHi(payload);
                const parts = translatedStr.split(' ||| ');
                pq.querySelector('.prac-hi-q').value = parts[0] ? parts[0].trim() : '';
                pq.querySelector('.prac-hi-o1').value = parts[1] ? parts[1].trim() : '';
                pq.querySelector('.prac-hi-o2').value = parts[2] ? parts[2].trim() : '';
                pq.querySelector('.prac-hi-o3').value = parts[3] ? parts[3].trim() : '';
                pq.querySelector('.prac-hi-o4').value = parts[4] ? parts[4].trim() : '';
                pq.querySelector('.prac-hi-exp').value = parts[5] ? parts[5].trim() : '';
            }
        }

        const mqElements = document.querySelectorAll('.mcq-entry');
        for (let mq of mqElements) {
            const q = mq.querySelector('.mq-en-q').value;
            const o1 = mq.querySelector('.mq-en-o1').value;
            const o2 = mq.querySelector('.mq-en-o2').value;
            const o3 = mq.querySelector('.mq-en-o3').value;
            const o4 = mq.querySelector('.mq-en-o4').value;
            const exp = mq.querySelector('.mq-en-exp').value;
            
            const payload = [q, o1, o2, o3, o4, exp].join(' ||| ');
            if(payload.trim() !== "") {
                const translatedStr = await translateEnToHi(payload);
                const parts = translatedStr.split(' ||| ');
                mq.querySelector('.mq-hi-q').value = parts[0] ? parts[0].trim() : '';
                mq.querySelector('.mq-hi-o1').value = parts[1] ? parts[1].trim() : '';
                mq.querySelector('.mq-hi-o2').value = parts[2] ? parts[2].trim() : '';
                mq.querySelector('.mq-hi-o3').value = parts[3] ? parts[3].trim() : '';
                mq.querySelector('.mq-hi-o4').value = parts[4] ? parts[4].trim() : '';
                mq.querySelector('.mq-hi-exp').value = parts[5] ? parts[5].trim() : '';
            }
        }
        alert("Translation Complete! Master fields populated via Smart Batching.");
    } catch(e) { alert("Translation failed. Try again."); } finally { btn.innerHTML = "<span>⚡</span> Auto-Translate to Hindi"; btn.disabled = false; }
};

window.saveGKToDatabase = async function() {
    const tEn = document.getElementById('gkTopicTitle').value.trim(); 
    const tHi = document.getElementById('gkTopicTitle_hi').value.trim();
    if(!tEn) return alert("English topic title is required!");
    const btn = document.getElementById('btnPublishGK'); btn.innerHTML = "Saving..."; btn.disabled = true;
    
    const flashcards = []; const flashcards_hi = [];
    document.querySelectorAll('.fc-entry').forEach(el => {
        flashcards.push({ 
            front: el.querySelector('.fc-en-f').value.trim(), 
            back: el.querySelector('.fc-en-b').value.trim(), 
            context: el.querySelector('.fc-en-c').value.trim() 
        });
        flashcards_hi.push({ 
            front: el.querySelector('.fc-hi-f').value.trim(), 
            back: el.querySelector('.fc-hi-b').value.trim(), 
            context: el.querySelector('.fc-hi-c').value.trim() 
        });
    });
    
    const practiceQs = []; const practiceQs_hi = [];
    document.querySelectorAll('.practice-entry').forEach(el => {
        const ans = parseInt(el.querySelector('.prac-ans').value, 10) || 0; 
        const src = el.querySelector('.prac-src').value.trim();
        
        practiceQs.push({ 
            question: el.querySelector('.prac-en-q').value.trim(), 
            options: [
                el.querySelector('.prac-en-o1').value.trim(),
                el.querySelector('.prac-en-o2').value.trim(),
                el.querySelector('.prac-en-o3').value.trim(),
                el.querySelector('.prac-en-o4').value.trim()
            ], 
            correctIndex: ans, 
            explanation: el.querySelector('.prac-en-exp').value.trim(), 
            sourceExam: src 
        });
        practiceQs_hi.push({ 
            question: el.querySelector('.prac-hi-q').value.trim(), 
            options: [
                el.querySelector('.prac-hi-o1').value.trim(),
                el.querySelector('.prac-hi-o2').value.trim(),
                el.querySelector('.prac-hi-o3').value.trim(),
                el.querySelector('.prac-hi-o4').value.trim()
            ], 
            correctIndex: ans, 
            explanation: el.querySelector('.prac-hi-exp').value.trim(), 
            sourceExam: src 
        });
    });

    const mcqs = []; const mcqs_hi = [];
    document.querySelectorAll('.mcq-entry').forEach(el => {
        const ans = parseInt(el.querySelector('.mq-ans').value, 10) || 0; 
        const src = el.querySelector('.mq-src').value.trim();
        
        mcqs.push({ 
            question: el.querySelector('.mq-en-q').value.trim(), 
            options: [
                el.querySelector('.mq-en-o1').value.trim(),
                el.querySelector('.mq-en-o2').value.trim(),
                el.querySelector('.mq-en-o3').value.trim(),
                el.querySelector('.mq-en-o4').value.trim()
            ], 
            correctIndex: ans, 
            explanation: el.querySelector('.mq-en-exp').value.trim(), 
            sourceExam: src 
        });
        mcqs_hi.push({ 
            question: el.querySelector('.mq-hi-q').value.trim(), 
            options: [
                el.querySelector('.mq-hi-o1').value.trim(),
                el.querySelector('.mq-hi-o2').value.trim(),
                el.querySelector('.mq-hi-o3').value.trim(),
                el.querySelector('.mq-hi-o4').value.trim()
            ], 
            correctIndex: ans, 
            explanation: el.querySelector('.mq-hi-exp').value.trim(), 
            sourceExam: src 
        });
    });

    const editingId = (document.getElementById('gkEditingDocId')?.value || '').trim();
    try {
        const subjEl = document.getElementById('gkSubject');
        const gkPayload = {
            subjectKey: subjEl.value,
            subjectName: subjEl.options[subjEl.selectedIndex].text,
            topicTitle: tEn,
            topicTitle_hi: tHi || tEn,
            notes: window.quillGkEn.root.innerHTML,
            notes_hi: window.quillGkHi.root.innerHTML,
            flashcards,
            flashcards_hi,
            practiceQs,
            practiceQs_hi,
            mcqs,
            mcqs_hi,
            updatedAt: serverTimestamp()
        };
        if (editingId) {
            await updateDoc(doc(db, "static_gk", editingId), gkPayload);
            alert("✅ Static GK Topic Updated Successfully!");
            cancelGKEdit(false);
        } else {
            await addDoc(collection(db, "static_gk"), gkPayload);
            alert("✅ Static GK Topic Published Live to Database!");
        }
    } catch(e) {
        alert("Error saving GK: " + e.message);
    } finally {
        const stillEditing = Boolean((document.getElementById('gkEditingDocId')?.value || '').trim());
        btn.innerHTML = stillEditing ? "<span>💾</span> Save Topic Updates" : "<span>💾</span> Publish Topic to Database";
        btn.disabled = false;
    }
};

// CRASH-PROOF VECTOR PDF STUDIO FOR STATIC GK (4-PLATFORM LINKS)
window.generateGKPDF = function() {
    const topicTitle = document.getElementById('gkTopicTitle').value.trim() || "Static GK Topic";
    const subjEl = document.getElementById('gkSubject');
    const subjectName = subjEl.options[subjEl.selectedIndex].text;
    const notesHtml = window.quillGkEn.root.innerHTML;
    const logoDataUrl = typeof stenogymLogoBase64 !== 'undefined' ? stenogymLogoBase64 : '';

    const win = window.open("", "_blank");
    if (!win) {
        alert("Pop-up blocked! Please allow pop-ups to open the Vector GK PDF studio.");
        return;
    }

    const cfg = window.STENOGYM_CONFIG || {
        siteUrl: "https://stenogym.com",
        social: {
            telegram: "https://t.me/stenogym",
            facebook: "https://www.facebook.com/stenogym",
            youtube: "https://youtube.com/@stenogym",
            instagram: "https://www.instagram.com/stenogym"
        }
    };

    const flashcards = [];
    document.querySelectorAll('.fc-entry').forEach(el => {
        const front = el.querySelector('.fc-en-f').value.trim();
        const back = el.querySelector('.fc-en-b').value.trim();
        if (front || back) {
            flashcards.push({ front, back, context: el.querySelector('.fc-en-c').value.trim() });
        }
    });

    const practiceQs = [];
    document.querySelectorAll('.practice-entry').forEach(el => {
        const q = el.querySelector('.prac-en-q').value.trim();
        if (q) {
            practiceQs.push({
                q,
                opts: [el.querySelector('.prac-en-o1').value, el.querySelector('.prac-en-o2').value, el.querySelector('.prac-en-o3').value, el.querySelector('.prac-en-o4').value],
                ans: parseInt(el.querySelector('.prac-ans').value, 10) || 0,
                exp: el.querySelector('.prac-en-exp').value.trim(),
                src: el.querySelector('.prac-src').value.trim() || "Concept Check"
            });
        }
    });

    const mcqs = [];
    document.querySelectorAll('.mcq-entry').forEach(el => {
        const q = el.querySelector('.mq-en-q').value.trim();
        if (q) {
            mcqs.push({
                q,
                opts: [el.querySelector('.mq-en-o1').value, el.querySelector('.mq-en-o2').value, el.querySelector('.mq-en-o3').value, el.querySelector('.mq-en-o4').value],
                ans: parseInt(el.querySelector('.mq-ans').value, 10) || 0,
                exp: el.querySelector('.mq-en-exp').value.trim(),
                src: el.querySelector('.mq-src').value.trim() || "SSC / Banking"
            });
        }
    });

    let bodyHtml = `
        <div class="sec-banner" style="background:#4f46e5;">📘 Comprehensive Cheat Sheet</div>
        <div class="notes-box">${notesHtml}</div>`;

    if (flashcards.length > 0) {
        bodyHtml += `<div class="sec-banner" style="background:#0284c7;">📇 Active Recall Flashcards (${flashcards.length})</div>`;
        flashcards.forEach((fc, i) => {
            bodyHtml += `<div class="fc-card atomic-unit">
                <div class="fc-meta">Concept Recall #${i + 1}</div>
                <div class="fc-q">Q: ${formatPDFText(fc.front)}</div>
                <div class="fc-a">A: ${formatPDFText(fc.back)}</div>
                ${fc.context ? `<div class="fc-ctx">📌 Exam Note: ${formatPDFText(fc.context)}</div>` : ''}
            </div>`;
        });
    }

    if (practiceQs.length > 0) {
        bodyHtml += `<div class="sec-banner" style="background:#059669;">🎯 Concept Practice Questions (${practiceQs.length})</div>`;
        practiceQs.forEach((pq, i) => {
            bodyHtml += `<div class="q-card atomic-unit" style="border-left-color:#059669;">
                <div class="q-meta"><span>Practice #${i + 1}</span><span>${escapeHtml(pq.src)}</span></div>
                <div class="q-text">${formatPDFText(pq.q)}</div>
                <div class="q-opts">
                    <div><strong>A.</strong> ${formatPDFText(pq.opts[0])}</div>
                    <div><strong>B.</strong> ${formatPDFText(pq.opts[1])}</div>
                    <div><strong>C.</strong> ${formatPDFText(pq.opts[2])}</div>
                    <div><strong>D.</strong> ${formatPDFText(pq.opts[3])}</div>
                </div>
                <div class="q-ans"><strong>Ans: Option ${String.fromCharCode(65 + pq.ans)} (${formatPDFText(pq.opts[pq.ans])})</strong>${pq.exp ? ` &mdash; ${formatPDFText(pq.exp)}` : ''}</div>
            </div>`;
        });
    }

    if (mcqs.length > 0) {
        bodyHtml += `<div class="sec-banner" style="background:#e11d48;">⚡ Previous Year Exam Drills (${mcqs.length})</div>`;
        mcqs.forEach((mq, i) => {
            bodyHtml += `<div class="q-card atomic-unit" style="border-left-color:#e11d48;">
                <div class="q-meta"><span>PYQ #${i + 1}</span><span>${escapeHtml(mq.src)}</span></div>
                <div class="q-text">${formatPDFText(mq.q)}</div>
                <div class="q-opts">
                    <div><strong>A.</strong> ${formatPDFText(mq.opts[0])}</div>
                    <div><strong>B.</strong> ${formatPDFText(mq.opts[1])}</div>
                    <div><strong>C.</strong> ${formatPDFText(mq.opts[2])}</div>
                    <div><strong>D.</strong> ${formatPDFText(mq.opts[3])}</div>
                </div>
                <div class="q-ans"><strong>Ans: Option ${String.fromCharCode(65 + mq.ans)} (${formatPDFText(mq.opts[mq.ans])})</strong>${mq.exp ? ` &mdash; ${formatPDFText(mq.exp)}` : ''}</div>
            </div>`;
        });
    }

    bodyHtml += `<div class="end-box atomic-unit">
        <div style="font-weight:900;font-size:11.5px;margin-bottom:5px;">Continue Free Revision With Stenogym</div>
        <div style="font-size:10px;font-weight:700;line-height:1.7;">
            <a href="${cfg.siteUrl}/gk.html" target="_blank">🌐 Static GK Hub</a> &bull;
            <a href="${cfg.social.telegram}" target="_blank">✈ Telegram: t.me/stenogym</a> &bull;
            <a href="${cfg.social.youtube}" target="_blank" style="color:#dc2626;">▶ YouTube</a> &bull;
            <a href="${cfg.social.facebook}" target="_blank" style="color:#1877F2;">📘 Facebook</a> &bull;
            <a href="${cfg.social.instagram}" target="_blank" style="color:#be185d;">📷 Instagram</a>
        </div>
    </div>`;

    win.document.title = `Stenogym_GK_${topicTitle.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const st = win.document.createElement("style");
    st.textContent = `
        @page { size: A4; margin: 8mm 8mm 9.5mm 8mm; @bottom-right { content: "Page " counter(page) " of " counter(pages); font-family: 'Segoe UI', Arial, sans-serif; font-size: 8pt; font-weight: 800; color: #334155; } }
        * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        body { font-family: 'Segoe UI', 'Noto Sans Devanagari', Arial, sans-serif; color: #0f172a; margin: 0; background: #f1f5f9; }
        .atomic-unit { page-break-inside: avoid; break-inside: avoid; }
        .toolbar { position: sticky; top: 0; background: #0f172a; color: #fff; padding: 11px 18px; display: flex; justify-content: space-between; align-items: center; z-index: 999; font-size: 12px; }
        .toolbar button { background: #10b981; color: #0f172a; border: none; padding: 8px 18px; border-radius: 8px; font-weight: 900; cursor: pointer; }
        .page-watermark { position: fixed; top: 48%; left: 50%; transform: translate(-50%, -50%); opacity: 0.05; pointer-events: none; z-index: 40; }
        .page-border, .page-footer { display: none; }
        .wrap { max-width: 820px; margin: 18px auto 34px auto; background: #fff; border: 2px solid #0f172a; padding: 20px 24px; }
        .hdr { border-left: 8px solid #0f172a; padding-left: 16px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
        .sec-banner { color: #fff; padding: 8px 14px; border-radius: 6px; font-size: 12.5px; font-weight: 900; text-transform: uppercase; margin: 18px 0 11px 0; page-break-after: avoid; }
        .notes-box { border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 18px; font-size: 11px; line-height: 1.65; color: #334155; }
        .fc-card { border: 1px solid #e2e8f0; border-left: 3.5px solid #0284c7; background: #f8fafc; padding: 10px 12px; border-radius: 6px; margin-bottom: 10px; }
        .fc-meta { font-size: 9.5px; font-weight: 900; color: #0284c7; text-transform: uppercase; margin-bottom: 3px; }
        .fc-q { font-size: 11.5px; font-weight: 800; margin-bottom: 3px; }
        .fc-a { font-size: 11px; font-weight: 800; color: #059669; }
        .fc-ctx { font-size: 9.8px; color: #475569; margin-top: 4px; font-style: italic; }
        .q-card { border: 1px solid #e2e8f0; border-left: 3.5px solid #4f46e5; border-radius: 6px; padding: 10px 12px; margin-bottom: 10px; }
        .q-meta { display: flex; justify-content: space-between; font-size: 9.5px; font-weight: 900; color: #64748b; text-transform: uppercase; margin-bottom: 5px; }
        .q-text { font-size: 11px; font-weight: 800; margin-bottom: 6px; line-height: 1.45; }
        .q-opts { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 14px; font-size: 10px; color: #334155; margin-bottom: 7px; }
        .q-ans { background: #f0fdf4; border-left: 3px solid #059669; padding: 6px 9px; border-radius: 4px; font-size: 9.8px; color: #065f46; line-height: 1.45; }
        .end-box { margin-top: 18px; padding: 12px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; text-align: center; }
        .end-box a { color: #4f46e5; text-decoration: none; margin: 0 4px; }
        @media print {
            body { background: #fff; }
            .toolbar { display: none !important; }
            .wrap { max-width: 100%; margin: 0; border: none; padding: 6mm 7mm 14mm 7mm; }
            .page-border { display: block !important; position: fixed; top: 0; left: 0; right: 0; bottom: 8mm; border: 1.8px solid #0f172a; pointer-events: none; z-index: 50; }
            .page-footer { display: flex !important; position: fixed; left: 0; right: 0; bottom: 0; height: 6.5mm; padding: 0 1.5mm; align-items: center; background: #fff; z-index: 55; font-size: 8pt; font-weight: 800; }
            .page-footer a { text-decoration: none; color: #0f172a; margin-right: 9px; }
        }
    `;
    win.document.head.appendChild(st);
    win.document.body.innerHTML = `
        <div class="toolbar">
            <span>📄 Stenogym Vector Static GK PDF Ready — Enable <strong>Background graphics</strong> &amp; disable <strong>Headers and footers</strong></span>
            <button onclick="window.print()">🖨️ Save as PDF</button>
        </div>
        <div class="page-border" aria-hidden="true"></div>
        <div class="page-footer">
            <a href="${cfg.siteUrl}" target="_blank">STENOGYM.COM</a>
            <a href="${cfg.social.telegram}" target="_blank" style="color:#0284c7;">✈ t.me/stenogym</a>
            <a href="${cfg.social.youtube}" target="_blank" style="color:#dc2626;">▶ YouTube</a>
            <a href="${cfg.social.facebook}" target="_blank" style="color:#1877F2;">📘 Facebook</a>
        </div>
        <div class="page-watermark" aria-hidden="true">${logoDataUrl ? `<img src="${logoDataUrl}" style="width:250px;height:250px;object-fit:contain;">` : ''}</div>
        <div class="wrap">
            <div class="hdr">
                <div>
                    <div style="font-size:26px;font-weight:900;letter-spacing:2px;">STENOGYM</div>
                    <div style="font-size:10px;font-weight:800;color:#e11d48;letter-spacing:1.4px;">STATIC GK REVISION MODULE &bull; ${escapeHtml(subjectName)}</div>
                </div>
                ${logoDataUrl ? `<img src="${logoDataUrl}" style="width:48px;height:48px;object-fit:contain;">` : ''}
            </div>
            <h1 style="font-size:22px;font-weight:900;margin:0 0 6px 0;">${formatPDFText(topicTitle)}</h1>
            <div style="font-size:11px;font-weight:700;color:#475569;border-bottom:2px solid #e2e8f0;padding-bottom:10px;margin-bottom:14px;">🎯 SSC CGL &bull; CHSL &bull; Stenographer &bull; IBPS PO/Clerk &bull; RRB NTPC</div>
            ${bodyHtml}
        </div>
    `;
};

// MANAGE STATIC GK LOGIC
let allGkTopicsCache = [];
let activeGkFilter = "all";
const gkManageTableBody = document.getElementById('gkManageTableBody');

window.fetchGKManage = async function() {
    gkManageTableBody.innerHTML = '<tr><td colspan="4" class="text-center py-8 text-slate-400 animate-pulse">Fetching topics via REST API...</td></tr>';
    try {
        const docs = await restListCollection("static_gk");
        allGkTopicsCache = docs.sort((a, b) =>
            (a.subjectKey || "").localeCompare(b.subjectKey || "") ||
            (a.topicTitle || "").localeCompare(b.topicTitle || "")
        );
        renderGKManageTable();
    } catch (err) { gkManageTableBody.innerHTML = `<tr><td colspan="4" class="text-center py-8 text-rose-500">Error: ${escapeHtml(err.message)}</td></tr>`; }
};

function renderGKManageTable() {
    const filtered = activeGkFilter === 'all' ? allGkTopicsCache : allGkTopicsCache.filter(t => t.subjectKey === activeGkFilter);
    if (filtered.length === 0) {
        gkManageTableBody.innerHTML = '<tr><td colspan="4" class="text-center py-8 text-slate-400">No static GK topics found under this subject.</td></tr>';
        return;
    }
    let html = "";
    filtered.forEach(topic => {
        const fcCount = (topic.flashcards || []).length;
        const pracCount = (topic.practiceQs || []).length;
        const mcqCount = (topic.mcqs || []).length;
        html += `
            <tr class="hover:bg-slate-50 transition border-b border-slate-100 last:border-0">
                <td class="px-6 py-4">
                    <div class="font-bold text-slate-900">${escapeHtml(topic.topicTitle)}</div>
                    <div class="text-xs text-emerald-600 font-semibold">${escapeHtml(topic.topicTitle_hi || '')}</div>
                </td>
                <td class="px-6 py-4">
                    <span class="text-xs font-black uppercase tracking-wider text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-md">${escapeHtml(topic.subjectName || topic.subjectKey)}</span>
                </td>
                <td class="px-6 py-4 text-xs font-semibold text-slate-600">
                    Notes + ${fcCount} Cards + ${pracCount} Practice + ${mcqCount} MCQs
                </td>
                <td class="px-6 py-4 text-right whitespace-nowrap space-x-3">
                    <button onclick="editGKTopic('${topic.id}')" class="text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-3 py-1 rounded-lg font-bold text-xs transition">✏️ Edit</button>
                    <button onclick="deleteGKTopic('${topic.id}')" class="text-rose-500 hover:text-rose-700 font-bold text-xs">Delete</button>
                </td>
            </tr>`;
    });
    gkManageTableBody.innerHTML = html;
}

window.filterGKSubject = function(subKey) {
    activeGkFilter = subKey;
    document.querySelectorAll('.gk-sub-filter').forEach(btn => {
        const active = btn.getAttribute('data-sub') === subKey;
        btn.className = active ? 'gk-sub-filter active px-4 py-2 rounded-xl text-xs font-black bg-indigo-600 text-white transition shadow-sm' : 'gk-sub-filter px-4 py-2 rounded-xl text-xs font-black bg-slate-100 text-slate-600 hover:bg-slate-200 transition';
    });
    renderGKManageTable();
};

window.editGKTopic = function(id) {
    const topic = allGkTopicsCache.find(t => t.id === id);
    if (!topic) { alert("Topic not found in cache. Please refresh."); return; }

    document.getElementById('gkEditingDocId').value = topic.id;
    const banner = document.getElementById('gkEditingBanner');
    const bannerText = document.getElementById('gkEditingBannerText');
    if (banner && bannerText) {
        bannerText.textContent = `Editing: ${topic.topicTitle || topic.id} (${topic.subjectName || topic.subjectKey || 'Static GK'})`;
        banner.classList.remove('hidden');
    }

    const subjSelect = document.getElementById('gkSubject');
    if (topic.subjectKey && subjSelect.querySelector(`option[value="${topic.subjectKey}"]`)) {
        subjSelect.value = topic.subjectKey;
    }
    document.getElementById('gkTopicTitle').value = topic.topicTitle || "";
    document.getElementById('gkTopicTitle_hi').value = topic.topicTitle_hi || "";

    window.quillGkEn.setContents([]);
    window.quillGkHi.setContents([]);
    if (topic.notes) window.quillGkEn.clipboard.dangerouslyPasteHTML(topic.notes);
    if (topic.notes_hi) window.quillGkHi.clipboard.dangerouslyPasteHTML(topic.notes_hi);

    document.getElementById('flashcardsContainer').innerHTML = "";
    const fcs = Array.isArray(topic.flashcards) ? topic.flashcards : [];
    const fcsHi = Array.isArray(topic.flashcards_hi) ? topic.flashcards_hi : [];
    fcs.forEach((fc, idx) => {
        const h = fcsHi[idx] || {};
        addFlashcardUI(fc.front || "", fc.back || "", fc.context || "", h.front || "", h.back || "", h.context || "");
    });

    document.getElementById('practiceContainer').innerHTML = "";
    const pqs = Array.isArray(topic.practiceQs) ? topic.practiceQs : [];
    const pqsHi = Array.isArray(topic.practiceQs_hi) ? topic.practiceQs_hi : [];
    pqs.forEach((pq, idx) => {
        const h = pqsHi[idx] || {};
        addPracticeUI(
            pq.question || "", pq.options?.[0] || "", pq.options?.[1] || "", pq.options?.[2] || "", pq.options?.[3] || "", pq.explanation || "", pq.correctIndex ?? 0, pq.sourceExam || "Concept Check",
            h.question || "", h.options?.[0] || "", h.options?.[1] || "", h.options?.[2] || "", h.options?.[3] || "", h.explanation || ""
        );
    });

    document.getElementById('mcqsContainer').innerHTML = "";
    const mqs = Array.isArray(topic.mcqs) ? topic.mcqs : [];
    const mqsHi = Array.isArray(topic.mcqs_hi) ? topic.mcqs_hi : [];
    mqs.forEach((mq, idx) => {
        const h = mqsHi[idx] || {};
        addMcqUI(
            mq.question || "", mq.options?.[0] || "", mq.options?.[1] || "", mq.options?.[2] || "", mq.options?.[3] || "", mq.explanation || "", mq.correctIndex ?? 0, mq.sourceExam || "SSC CGL",
            h.question || "", h.options?.[0] || "", h.options?.[1] || "", h.options?.[2] || "", h.options?.[3] || "", h.explanation || ""
        );
    });

    updateGKCounts();
    const pubBtn = document.getElementById('btnPublishGK');
    if (pubBtn) pubBtn.innerHTML = '<span>💾</span> Save Topic Updates';

    const gkNavBtn = document.querySelector('.nav-btn[data-target="tab-gk"]');
    if (gkNavBtn) gkNavBtn.click();
    document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' });
};

window.cancelGKEdit = function(clearForm = true) {
    document.getElementById('gkEditingDocId').value = "";
    document.getElementById('gkEditingBanner')?.classList.add('hidden');
    const pubBtn = document.getElementById('btnPublishGK');
    if (pubBtn) pubBtn.innerHTML = '<span>💾</span> Publish Topic to Database';
    if (clearForm) {
        document.getElementById('gkTopicTitle').value = "";
        document.getElementById('gkTopicTitle_hi').value = "";
        window.quillGkEn.setContents([]);
        window.quillGkHi.setContents([]);
        document.getElementById('flashcardsContainer').innerHTML = "";
        document.getElementById('practiceContainer').innerHTML = "";
        document.getElementById('mcqsContainer').innerHTML = "";
        updateGKCounts();
    }
};

window.deleteGKTopic = async function(id) {
    if (!confirm("Permanently delete this Static GK topic?")) return;
    try {
        await deleteDoc(doc(db, "static_gk", id));
        allGkTopicsCache = allGkTopicsCache.filter(t => t.id !== id);
        renderGKManageTable();
    } catch(e) { alert("Failed to delete topic: " + e.message); }
};
document.getElementById('btnRefreshGKManage').addEventListener('click', fetchGKManage);

/* ========================================================= */
/* 4. BLOG PUBLISHER & MANAGER (1-CLICK JSON + TABLE + FAQ)  */
/* ========================================================= */
let allBlogsManageCache = {};
let activeCoverUploadTarget = 'new';

function slugifyBlog(str) {
    return String(str || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
}

function syncBlogSlugPreview() {
    const val = document.getElementById('blogSlug')?.value.trim() || 'your-slug';
    const el = document.getElementById('blogSlugLivePreview');
    if (el) el.textContent = val;
}
document.getElementById('blogSlug')?.addEventListener('input', syncBlogSlugPreview);

window.updateBlogWordCount = function(ctx = 'new') {
    const isEdit = ctx === 'edit';
    const qInstance = isEdit ? window.quillEditBlogEn : window.quillBlogEn;
    const quillWords = (qInstance.getText() || '').trim().split(/\s+/).filter(Boolean).length;
    let extraWords = 0;
    const tblData = collectBlogTableData(ctx);
    if (tblData) {
        extraWords += (tblData.title || '').split(/\s+/).filter(Boolean).length;
        extraWords += (tblData.headers || []).join(' ').split(/\s+/).filter(Boolean).length;
        (tblData.rows || []).forEach(r => { extraWords += (r.cells || []).join(' ').split(/\s+/).filter(Boolean).length; });
    }
    const faqs = collectBlogFaqs(ctx);
    faqs.forEach(f => { extraWords += `${f.q} ${f.a}`.split(/\s+/).filter(Boolean).length; });

    const total = quillWords + extraWords;
    const badge = document.getElementById(isEdit ? 'editBlogWordCounter' : 'blogWordCounter');
    if (badge) {
        badge.textContent = total >= 900 ? `${total} Words ✅ AdSense Ready` : `${total} Words (Target: 900+)`;
        badge.className = total >= 900
            ? 'text-xs font-black px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200'
            : 'text-xs font-black px-3 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200';
    }
    if (!isEdit) {
        const faqCountEl = document.getElementById('countBlogFaqs');
        if (faqCountEl) faqCountEl.textContent = faqs.length;
    }
};
window.quillBlogEn.on('text-change', () => window.updateBlogWordCount('new'));
window.quillEditBlogEn.on('text-change', () => window.updateBlogWordCount('edit'));

// 1-Click 16:9 Featured Cover Upload (ImgBB via /api/upload-image)
window.previewCoverUrl = function(ctx) {
    const inp = document.getElementById(ctx === 'edit' ? 'editBlogImage' : 'blogImage');
    const img = document.getElementById(ctx === 'edit' ? 'editBlogCoverPreview' : 'blogCoverPreview');
    if (!inp || !img) return;
    const v = inp.value.trim();
    if (/^https?:\/\//i.test(v)) { img.src = v; img.classList.remove('hidden'); }
    else { img.classList.add('hidden'); }
};
window.triggerCoverUpload = function(ctx) {
    activeCoverUploadTarget = ctx;
    document.getElementById('blogCoverUploader')?.click();
};
document.getElementById('blogCoverUploader')?.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = async () => {
        try {
            const base64Image = reader.result.split(',')[1];
            const res = await fetch('/api/upload-image', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ image: base64Image })
            });
            const data = await res.json();
            if (data.success && data.data?.url) {
                const targetInp = document.getElementById(activeCoverUploadTarget === 'edit' ? 'editBlogImage' : 'blogImage');
                if (targetInp) targetInp.value = data.data.url;
                previewCoverUrl(activeCoverUploadTarget);
                alert('✅ 16:9 Cover Image Uploaded!');
            } else {
                throw new Error(data.error?.message || 'Cover upload failed.');
            }
        } catch (err) {
            alert('Cover upload error: ' + err.message);
        } finally {
            e.target.value = '';
        }
    };
});

// Visual Comparison Table Builder (Saves as Firestore-safe { cells: [...] } objects)
window.addBlogTableRow = function(ctx = 'new', enRowStr = '', hiRowStr = '') {
    const container = document.getElementById(ctx === 'edit' ? 'editBlogTableRowsContainer' : 'blogTableRowsContainer');
    if (!container) return;
    const html = `
        <div class="blog-tbl-row grid grid-cols-1 md:grid-cols-2 gap-2 relative bg-slate-50 p-2.5 rounded-xl border border-slate-200 pr-8">
            <button type="button" onclick="this.parentElement.remove(); updateBlogWordCount('${ctx}');" class="absolute top-2 right-2 text-rose-500 hover:text-rose-700 font-black text-sm leading-none">&times;</button>
            <input type="text" oninput="updateBlogWordCount('${ctx}')" class="tbl-row-en bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium" placeholder="Row EN (Val 1 | Val 2 | Val 3)" value="${escapeHtml(enRowStr)}">
            <input type="text" class="tbl-row-hi bg-emerald-50/40 border border-emerald-200 rounded-lg px-2.5 py-1.5 text-xs font-medium" placeholder="Row HI (मान 1 | मान 2 | मान 3)" value="${escapeHtml(hiRowStr)}">
        </div>`;
    container.insertAdjacentHTML('beforeend', html);
    updateBlogWordCount(ctx);
};

window.clearBlogTable = function(ctx = 'new') {
    const p = ctx === 'edit' ? 'editBlog' : 'blog';
    document.getElementById(p + 'TableTitle_en').value = '';
    document.getElementById(p + 'TableTitle_hi').value = '';
    document.getElementById(p + 'TableHeaders_en').value = '';
    document.getElementById(p + 'TableHeaders_hi').value = '';
    document.getElementById(ctx === 'edit' ? 'editBlogTableRowsContainer' : 'blogTableRowsContainer').innerHTML = '';
    updateBlogWordCount(ctx);
};

function populateBlogTableUI(ctx, td) {
    clearBlogTable(ctx);
    if (!td || typeof td !== 'object') return;
    const p = ctx === 'edit' ? 'editBlog' : 'blog';
    document.getElementById(p + 'TableTitle_en').value = td.title || '';
    document.getElementById(p + 'TableTitle_hi').value = td.title_hi || '';
    document.getElementById(p + 'TableHeaders_en').value = Array.isArray(td.headers) ? td.headers.join(' | ') : '';
    document.getElementById(p + 'TableHeaders_hi').value = Array.isArray(td.headers_hi) ? td.headers_hi.join(' | ') : '';
    const rowsEn = Array.isArray(td.rows) ? td.rows : [];
    const rowsHi = Array.isArray(td.rows_hi) ? td.rows_hi : [];
    rowsEn.forEach((r, idx) => {
        const enCells = Array.isArray(r) ? r : (Array.isArray(r?.cells) ? r.cells : []);
        const h = rowsHi[idx];
        const hiCells = Array.isArray(h) ? h : (Array.isArray(h?.cells) ? h.cells : []);
        if (enCells.length > 0) addBlogTableRow(ctx, enCells.join(' | '), hiCells.join(' | '));
    });
}

function collectBlogTableData(ctx) {
    const p = ctx === 'edit' ? 'editBlog' : 'blog';
    const title = (document.getElementById(p + 'TableTitle_en')?.value || '').trim();
    const title_hi = (document.getElementById(p + 'TableTitle_hi')?.value || '').trim();
    const headers = (document.getElementById(p + 'TableHeaders_en')?.value || '').split('|').map(s => s.trim()).filter(Boolean);
    const headers_hi = (document.getElementById(p + 'TableHeaders_hi')?.value || '').split('|').map(s => s.trim()).filter(Boolean);
    const container = document.getElementById(ctx === 'edit' ? 'editBlogTableRowsContainer' : 'blogTableRowsContainer');
    const rows = [];
    const rows_hi = [];
    if (container) {
        container.querySelectorAll('.blog-tbl-row').forEach(el => {
            const enCells = (el.querySelector('.tbl-row-en')?.value || '').split('|').map(s => s.trim());
            const hiCells = (el.querySelector('.tbl-row-hi')?.value || '').split('|').map(s => s.trim());
            if (enCells.some(Boolean)) {
                rows.push({ cells: enCells });
                rows_hi.push({ cells: hiCells.some(Boolean) ? hiCells : enCells });
            }
        });
    }
    if (headers.length === 0 || rows.length === 0) return null;
    return {
        title: title || 'Quick Reference Table',
        title_hi: title_hi || title || 'त्वरित तुलना तालिका',
        headers,
        headers_hi: headers_hi.length ? headers_hi : headers,
        rows,
        rows_hi
    };
}

// Visual FAQ Builder
window.addBlogFaqUI = function(ctx = 'new', qEn = '', aEn = '', qHi = '', aHi = '') {
    const container = document.getElementById(ctx === 'edit' ? 'editBlogFaqsContainer' : 'blogFaqsContainer');
    if (!container) return;
    const html = `
        <div class="blog-faq-entry bg-slate-50 border border-slate-200 p-3.5 rounded-xl relative grid grid-cols-1 md:grid-cols-2 gap-3">
            <button type="button" onclick="this.parentElement.remove(); updateBlogWordCount('${ctx}');" class="absolute -top-2 -right-2 bg-rose-500 hover:bg-rose-600 text-white rounded-full w-6 h-6 leading-none shadow font-bold">&times;</button>
            <div class="space-y-1.5">
                <span class="text-[10px] font-black uppercase text-indigo-700">English FAQ</span>
                <input type="text" oninput="updateBlogWordCount('${ctx}')" class="faq-en-q w-full bg-white border border-slate-200 rounded-lg p-2 text-xs font-bold" placeholder="Question (EN)" value="${escapeHtml(qEn)}">
                <textarea oninput="updateBlogWordCount('${ctx}')" rows="2" class="faq-en-a w-full bg-white border border-slate-200 rounded-lg p-2 text-xs" placeholder="Answer (EN)">${escapeHtml(aEn)}</textarea>
            </div>
            <div class="space-y-1.5 bg-emerald-50/40 p-2.5 rounded-lg border border-emerald-100">
                <span class="text-[10px] font-black uppercase text-emerald-700">Hindi FAQ (हिंदी)</span>
                <input type="text" class="faq-hi-q w-full bg-white border border-emerald-200 rounded-lg p-2 text-xs font-bold" placeholder="प्रश्न (HI)" value="${escapeHtml(qHi)}">
                <textarea rows="2" class="faq-hi-a w-full bg-white border border-emerald-200 rounded-lg p-2 text-xs" placeholder="उत्तर (HI)">${escapeHtml(aHi)}</textarea>
            </div>
        </div>`;
    container.insertAdjacentHTML('beforeend', html);
    updateBlogWordCount(ctx);
};

function populateBlogFaqsUI(ctx, faqs) {
    const container = document.getElementById(ctx === 'edit' ? 'editBlogFaqsContainer' : 'blogFaqsContainer');
    if (!container) return;
    container.innerHTML = '';
    if (!Array.isArray(faqs)) return;
    faqs.forEach(f => {
        if (f && (f.q || f.a)) addBlogFaqUI(ctx, f.q || '', f.a || '', f.q_hi || '', f.a_hi || '');
    });
}

function collectBlogFaqs(ctx) {
    const container = document.getElementById(ctx === 'edit' ? 'editBlogFaqsContainer' : 'blogFaqsContainer');
    const out = [];
    if (!container) return out;
    container.querySelectorAll('.blog-faq-entry').forEach(el => {
        const q = (el.querySelector('.faq-en-q')?.value || '').trim();
        const a = (el.querySelector('.faq-en-a')?.value || '').trim();
        const q_hi = (el.querySelector('.faq-hi-q')?.value || '').trim();
        const a_hi = (el.querySelector('.faq-hi-a')?.value || '').trim();
        if (q && a) out.push({ q, a, q_hi: q_hi || q, a_hi: a_hi || a });
    });
    return out;
}

// 1-Click Blog JSON Ingestion (Clipboard + Manual Modal — Works in New Blog & Edit Modal)
let activeBlogJsonTarget = 'new';

window.openBlogPasteModal = (ctx = 'new') => {
    activeBlogJsonTarget = ctx === 'edit' ? 'edit' : 'new';
    const titleEl = document.getElementById('blogPasteModalTitle');
    if (titleEl) {
        titleEl.textContent = activeBlogJsonTarget === 'edit'
            ? 'Update Existing Blog via JSON (Preserves Publish Date & URL)'
            : 'Paste SEO Blog JSON Package';
    }
    document.getElementById('rawBlogJsonInput').value = '';
    document.getElementById('jsonBlogPasteModal').classList.remove('hidden');
};
window.closeBlogPasteModal = () => document.getElementById('jsonBlogPasteModal').classList.add('hidden');

window.ingestBlogFromClipboard = async (ctx = 'new') => {
    activeBlogJsonTarget = ctx === 'edit' ? 'edit' : 'new';
    try {
        const text = await navigator.clipboard.readText();
        if (!text) throw new Error("Clipboard is empty.");
        parseAndPopulateBlogJson(text, activeBlogJsonTarget);
    } catch (err) {
        openBlogPasteModal(activeBlogJsonTarget);
    }
};

window.processPastedBlogJson = () => {
    const raw = document.getElementById('rawBlogJsonInput').value;
    parseAndPopulateBlogJson(raw, activeBlogJsonTarget);
    closeBlogPasteModal();
};

function parseAndPopulateBlogJson(rawText, ctx = 'new') {
    try {
        const isEdit = ctx === 'edit';
        const p = isEdit ? 'editBlog' : 'blog';
        const qEn = isEdit ? window.quillEditBlogEn : window.quillBlogEn;
        const qHi = isEdit ? window.quillEditBlogHi : window.quillBlogHi;

        let clean = String(rawText || '').trim();
        const start = clean.indexOf('{');
        const end = clean.lastIndexOf('}');
        if (start !== -1 && end !== -1) clean = clean.substring(start, end + 1);
        const data = JSON.parse(clean);

        if (data.title) document.getElementById(p + 'Title_en').value = data.title;
        if (data.title_hi) document.getElementById(p + 'Title_hi').value = data.title_hi;

        const incomingSlug = slugifyBlog(data.slug || data.title || '');
        const slugEl = document.getElementById(p + 'Slug');
        if (isEdit && slugEl) {
            const existingSlug = slugEl.value.trim();
            if (!existingSlug && incomingSlug) {
                slugEl.value = incomingSlug;
            } else if (existingSlug && incomingSlug && existingSlug !== incomingSlug) {
                const keepExisting = confirm(
                    `SEO Safety Check: Keep existing indexed URL slug "${existingSlug}"?\n\n` +
                    `• Click OK to KEEP "${existingSlug}" (Recommended — avoids 404 on Google)\n` +
                    `• Click Cancel to replace with "${incomingSlug}"`
                );
                if (!keepExisting) slugEl.value = incomingSlug;
            }
        } else if (incomingSlug && slugEl) {
            slugEl.value = incomingSlug;
            syncBlogSlugPreview();
        }

        if (data.category) document.getElementById(p + 'Category').value = data.category;

        // In Edit mode, preserve existing cover image if JSON leaves "image": ""
        const incomingImg = typeof data.image === 'string' ? data.image.trim() : '';
        if (isEdit) {
            if (incomingImg) {
                document.getElementById(p + 'Image').value = incomingImg;
                previewCoverUrl('edit');
            }
        } else if (data.image !== undefined) {
            document.getElementById(p + 'Image').value = incomingImg;
            previewCoverUrl('new');
        }

        if (data.meta) document.getElementById(p + 'Meta_en').value = data.meta;
        if (data.meta_hi) document.getElementById(p + 'Meta_hi').value = data.meta_hi;
        if (data.tags) document.getElementById(p + 'Tags').value = Array.isArray(data.tags) ? data.tags.join(', ') : data.tags;

        qEn.setContents([]);
        qHi.setContents([]);
        if (data.content) qEn.clipboard.dangerouslyPasteHTML(data.content);
        if (data.content_hi) qHi.clipboard.dangerouslyPasteHTML(data.content_hi);

        populateBlogTableUI(ctx, data.tableData || null);
        populateBlogFaqsUI(ctx, Array.isArray(data.faqs) ? data.faqs : []);
        updateBlogWordCount(ctx);

        if (isEdit) {
            alert(`✅ Upgraded blog loaded into Edit Modal: "${data.title || 'Guide'}"!\nExisting publish date, URL slug & cover image preserved. Review and click "Save Changes".`);
        } else {
            alert(`✅ Blog loaded: "${data.title || 'New Guide'}"! Review in plain text, upload your 16:9 cover, click Auto-Translate if Hindi is empty, and Publish.`);
        }
    } catch (err) {
        alert("Failed to parse Blog JSON: " + err.message);
    }
}

async function translatePipeSeparatedRow(rowStr) {
    const cells = String(rowStr || "").split('|').map(c => c.trim());
    const translated = [];
    for (const cell of cells) {
        translated.push(cell ? await translatePlainTextEnToHi(cell) : "");
    }
    return translated.join(' | ');
}

async function translateBlogContext(ctx) {
    const isEdit = ctx === 'edit';
    const p = isEdit ? 'editBlog' : 'blog';
    const qEn = isEdit ? window.quillEditBlogEn : window.quillBlogEn;
    const qHi = isEdit ? window.quillEditBlogHi : window.quillBlogHi;

    // Protect pre-filled Bilingual JSON Hindi from accidental overwrite
    const existingHi = (qHi.getText() || '').trim();
    if (existingHi.length > 40) {
        if (!confirm("Hindi article content is already filled. Overwrite it with auto-translation?")) {
            return false;
        }
    }

    const titleEn = document.getElementById(p + 'Title_en').value;
    if (titleEn) document.getElementById(p + 'Title_hi').value = await translatePlainTextEnToHi(titleEn);
    const metaEn = document.getElementById(p + 'Meta_en').value;
    if (metaEn) document.getElementById(p + 'Meta_hi').value = await translatePlainTextEnToHi(metaEn);

    const contentEn = qEn.root.innerHTML;
    if (contentEn && contentEn !== "<p><br></p>") {
        const hiHtml = await translateHtmlEnToHi(contentEn);
        qHi.setContents([]);
        qHi.clipboard.dangerouslyPasteHTML(hiHtml);
    }

    // Translate Comparison Table cell-by-cell so | separators stay intact
    const tTitle = document.getElementById(p + 'TableTitle_en')?.value.trim();
    if (tTitle) document.getElementById(p + 'TableTitle_hi').value = await translatePlainTextEnToHi(tTitle);
    const tHdrs = document.getElementById(p + 'TableHeaders_en')?.value.trim();
    if (tHdrs) document.getElementById(p + 'TableHeaders_hi').value = await translatePipeSeparatedRow(tHdrs);
    const tblCont = document.getElementById(isEdit ? 'editBlogTableRowsContainer' : 'blogTableRowsContainer');
    if (tblCont) {
        for (const rowEl of tblCont.querySelectorAll('.blog-tbl-row')) {
            const rEn = rowEl.querySelector('.tbl-row-en')?.value.trim();
            if (rEn) rowEl.querySelector('.tbl-row-hi').value = await translatePipeSeparatedRow(rEn);
        }
    }

    // Translate FAQs cleanly (Q and A separately to avoid delimiter corruption)
    const faqCont = document.getElementById(isEdit ? 'editBlogFaqsContainer' : 'blogFaqsContainer');
    if (faqCont) {
        for (const fqEl of faqCont.querySelectorAll('.blog-faq-entry')) {
            const qTxt = fqEl.querySelector('.faq-en-q')?.value.trim();
            const aTxt = fqEl.querySelector('.faq-en-a')?.value.trim();
            if (qTxt) fqEl.querySelector('.faq-hi-q').value = await translatePlainTextEnToHi(qTxt);
            if (aTxt) fqEl.querySelector('.faq-hi-a').value = await translatePlainTextEnToHi(aTxt);
        }
    }
    return true;
}

window.autoTranslateBlog = async function() {
    const btn = document.getElementById('btnAutoTranslateBlog');
    const topBtn = document.getElementById('btnAutoTranslateBlogTop');
    if (btn) { btn.innerHTML = "⚡ Translating..."; btn.disabled = true; }
    if (topBtn) { topBtn.innerHTML = "⚡ Translating..."; topBtn.disabled = true; }
    try {
        const ran = await translateBlogContext('new');
        if (ran !== false) alert("✅ Full Hindi Translation Complete (HTML-Safe Article + Table + FAQs)!");
    } catch (e) {
        alert("Translation failed. Check connection.");
    } finally {
        if (btn) { btn.innerHTML = "<span>⚡</span> Auto-Translate"; btn.disabled = false; }
        if (topBtn) { topBtn.innerHTML = "<span>⚡</span> Translate All to Hindi"; topBtn.disabled = false; }
    }
};

window.autoTranslateEditBlog = async function() {
    const btn = document.getElementById('btnAutoTranslateEditBlog');
    btn.innerHTML = "⚡ Translating..."; btn.disabled = true;
    try {
        const ran = await translateBlogContext('edit');
        if (ran !== false) alert("✅ Full Hindi Translation Complete! Review before saving.");
    } catch (e) {
        alert("Translation failed. Check connection.");
    } finally {
        btn.innerHTML = "<span>⚡</span> Auto-Translate All"; btn.disabled = false;
    }
};

document.getElementById('btnPublishBlog').addEventListener('click', async () => {
    const tEn = document.getElementById('blogTitle_en').value.trim();
    const tHi = document.getElementById('blogTitle_hi').value.trim();
    const slug = slugifyBlog(document.getElementById('blogSlug').value.trim() || tEn);
    if (!tEn || !slug) return alert("English Title & Slug required!");
    document.getElementById('blogSlug').value = slug;
    syncBlogSlugPreview();

    const btn = document.getElementById('btnPublishBlog');
    btn.innerHTML = "Publishing..."; btn.disabled = true;
    try {
        const tableData = collectBlogTableData('new');
        const faqs = collectBlogFaqs('new');
        await addDoc(collection(db, "blogs"), {
            title: tEn,
            title_hi: tHi || tEn,
            slug: slug,
            author: "Stenogym Editorial Desk",
            content: window.quillBlogEn.root.innerHTML,
            content_hi: window.quillBlogHi.root.innerHTML,
            tableData: tableData,
            faqs: faqs,
            meta: document.getElementById('blogMeta_en').value.trim(),
            meta_hi: document.getElementById('blogMeta_hi').value.trim(),
            tags: document.getElementById('blogTags').value.trim(),
            category: document.getElementById('blogCategory').value.trim() || 'SSC Stenographer',
            image: document.getElementById('blogImage').value.trim(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
        });
        alert(`✅ Blog Published Live at /blog/${slug}`);
        document.getElementById('blogTitle_en').value = "";
        document.getElementById('blogTitle_hi').value = "";
        document.getElementById('blogSlug').value = "";
        syncBlogSlugPreview();
        document.getElementById('blogMeta_en').value = "";
        document.getElementById('blogMeta_hi').value = "";
        document.getElementById('blogTags').value = "";
        document.getElementById('blogImage').value = "";
        previewCoverUrl('new');
        window.quillBlogEn.setContents([]);
        window.quillBlogHi.setContents([]);
        clearBlogTable('new');
        document.getElementById('blogFaqsContainer').innerHTML = '';
        updateBlogWordCount();
    } catch (e) {
        alert("Error: " + e.message);
    } finally {
        btn.innerHTML = "Publish Blog"; btn.disabled = false;
    }
});

const blogTableBody = document.getElementById('blogTableBody');
const safeEscape = (str) => (str || '').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

window.fetchBlogs = async function() {
    blogTableBody.innerHTML = '<tr><td colspan="3" class="text-center py-8 text-slate-400 animate-pulse">Fetching articles via REST API...</td></tr>';
    try {
        const docs = await restListCollection("blogs");
        docs.sort((a, b) => parseTimestampMs(b.createdAt || b._createTime) - parseTimestampMs(a.createdAt || a._createTime));
        allBlogsManageCache = {};
        let html = "";
        docs.forEach(data => {
            allBlogsManageCache[data.id] = data;
            const dateStr = formatAnyDate(data.createdAt || data._createTime, 'Just now');
            const liveSlug = (data.slug || '').trim() || data.id;
            const faqCount = Array.isArray(data.faqs) ? data.faqs.length : 0;
            const hasTbl = Boolean(data.tableData && Array.isArray(data.tableData.rows) && data.tableData.rows.length);
            html += `<tr class="hover:bg-slate-50 transition border-b border-slate-100">
                <td class="px-6 py-4">
                    <div class="font-bold text-slate-900 line-clamp-1">${escapeHtml(data.title)}</div>
                    <div class="flex flex-wrap items-center gap-2 mt-1">
                        <span class="text-xs text-emerald-600 font-bold">${escapeHtml(data.category)}</span>
                        <span class="text-[10px] font-mono text-slate-400">/blog/${escapeHtml(liveSlug)}</span>
                        ${hasTbl ? '<span class="text-[10px] font-black bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded">📊 Table</span>' : ''}
                        ${faqCount ? `<span class="text-[10px] font-black bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded">❓ ${faqCount} FAQs</span>` : ''}
                    </div>
                </td>
                <td class="px-6 py-4 text-slate-500 text-sm">${dateStr}</td>
                <td class="px-6 py-4 text-right whitespace-nowrap space-x-3">
                    <a href="/blog/${encodeURIComponent(liveSlug)}" target="_blank" class="text-indigo-600 hover:underline font-bold text-xs">🔗 Live</a>
                    <button class="btn-blog-edit text-amber-600 hover:text-amber-800 font-bold" data-id="${escapeHtml(data.id)}">Edit</button>
                    <button class="btn-blog-delete text-rose-500 hover:text-rose-700 font-bold" data-id="${escapeHtml(data.id)}">Delete</button>
                </td>
            </tr>`;
        });
        blogTableBody.innerHTML = html || '<tr><td colspan="3" class="text-center py-8 text-slate-400">No blog posts found.</td></tr>';

        document.querySelectorAll('.btn-blog-delete').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                if (confirm("Permanently delete this blog post?")) {
                    await deleteDoc(doc(db, "blogs", e.target.getAttribute('data-id')));
                    fetchBlogs();
                }
            });
        });
        document.querySelectorAll('.btn-blog-edit').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const docId = e.target.getAttribute('data-id');
                const data = allBlogsManageCache[docId];
                if (!data) return;
                document.getElementById('editBlogDocId').value = docId;
                document.getElementById('editBlogTitle_en').value = data.title || '';
                document.getElementById('editBlogTitle_hi').value = data.title_hi || '';
                document.getElementById('editBlogSlug').value = data.slug || slugifyBlog(data.title || '');
                document.getElementById('editBlogMeta_en').value = data.meta || '';
                document.getElementById('editBlogMeta_hi').value = data.meta_hi || '';
                document.getElementById('editBlogTags').value = data.tags || '';
                document.getElementById('editBlogCategory').value = data.category || 'SSC Stenographer';
                document.getElementById('editBlogImage').value = data.image || '';
                previewCoverUrl('edit');
                window.quillEditBlogEn.setContents([]);
                window.quillEditBlogHi.setContents([]);
                if (data.content) window.quillEditBlogEn.clipboard.dangerouslyPasteHTML(data.content);
                if (data.content_hi) window.quillEditBlogHi.clipboard.dangerouslyPasteHTML(data.content_hi);
                populateBlogTableUI('edit', data.tableData || null);
                populateBlogFaqsUI('edit', Array.isArray(data.faqs) ? data.faqs : []);
                updateBlogWordCount('edit');
                document.getElementById('editBlogModal').classList.remove('hidden');
            });
        });
    } catch (err) {
        blogTableBody.innerHTML = `<tr><td colspan="3" class="text-center py-8 text-rose-500">Error: ${escapeHtml(err.message)}</td></tr>`;
    }
};
const closeBlogModal = () => document.getElementById('editBlogModal').classList.add('hidden');
document.getElementById('btnBlogModalClose').addEventListener('click', closeBlogModal);
document.getElementById('btnBlogModalCancel').addEventListener('click', closeBlogModal);
document.getElementById('editBlogModalCloseBg').addEventListener('click', closeBlogModal);
document.getElementById('btnBlogModalSave').addEventListener('click', async () => {
    const id = document.getElementById('editBlogDocId').value;
    const btn = document.getElementById('btnBlogModalSave'); btn.textContent = "Saving..."; btn.disabled = true;
    try {
        const cleanSlug = slugifyBlog(document.getElementById('editBlogSlug').value.trim() || document.getElementById('editBlogTitle_en').value.trim());
        await updateDoc(doc(db, "blogs", id), {
            title: document.getElementById('editBlogTitle_en').value.trim(),
            title_hi: document.getElementById('editBlogTitle_hi').value.trim(),
            content: window.quillEditBlogEn.root.innerHTML,
            content_hi: window.quillEditBlogHi.root.innerHTML,
            tableData: collectBlogTableData('edit'),
            faqs: collectBlogFaqs('edit'),
            slug: cleanSlug,
            author: "Stenogym Editorial Desk",
            meta: document.getElementById('editBlogMeta_en').value.trim(),
            meta_hi: document.getElementById('editBlogMeta_hi').value.trim(),
            tags: document.getElementById('editBlogTags').value.trim(),
            category: document.getElementById('editBlogCategory').value.trim() || 'SSC Stenographer',
            image: document.getElementById('editBlogImage').value.trim(),
            updatedAt: serverTimestamp()
        });
        closeBlogModal();
        fetchBlogs();
        alert("✅ Blog updates saved!");
    } catch (err) {
        alert("Error saving: " + err.message);
    } finally {
        btn.textContent = "Save Changes"; btn.disabled = false;
    }
});
document.getElementById('btnRefreshBlogs').addEventListener('click', fetchBlogs);

/* ========================================================= */
/* 5. DICTATION & STORE MANAGEMENT (FIXED WORD COUNT REGEX)  */
/* ========================================================= */
function setupDictation(btnId, quillInstance, langCode) {
    const btn = document.getElementById(btnId);
    if(!btn || !('webkitSpeechRecognition' in window)) { if(btn) btn.style.display = 'none'; return; }
    const rec = new webkitSpeechRecognition();
    rec.continuous = true; rec.interimResults = true; rec.lang = langCode;
    let isDictating = false;
    rec.onstart = () => { isDictating = true; btn.innerHTML = "🛑 Stop Dictating"; btn.classList.add("bg-rose-100", "text-rose-700", "animate-pulse"); };
    rec.onend = () => { isDictating = false; btn.innerHTML = "🎙️ Start Dictating"; btn.classList.remove("bg-rose-100", "text-rose-700", "animate-pulse"); };
    rec.onresult = (e) => {
        let finalTrans = '';
        for (let i = e.resultIndex; i < e.results.length; ++i) { if (e.results[i].isFinal) finalTrans += e.results[i][0].transcript; }
        if(finalTrans) {
            const range = quillInstance.getSelection(true) || {index: quillInstance.getLength() - 1};
            quillInstance.insertText(range.index, finalTrans + ' ');
            quillInstance.setSelection(range.index + finalTrans.length + 1);
        }
    };
    btn.onclick = (e) => { e.preventDefault(); if(isDictating) rec.stop(); else rec.start(); };
}
setupDictation('btnDictateEn', window.quillBlogEn, 'en-IN');
setupDictation('btnDictateHi', window.quillBlogHi, 'hi-IN');

document.getElementById('blogTitle_en').addEventListener('input', (e) => {
    document.getElementById('blogSlug').value = slugifyBlog(e.target.value);
    syncBlogSlugPreview();
});

document.getElementById('uploadForm').addEventListener('submit', async (e) => {
    e.preventDefault(); 
    const btn = document.getElementById('btnPublishDict'); btn.innerHTML = "Publishing...";
    try { 
        const rawText = document.getElementById('dictationText').value.trim();
        await addDoc(collection(db, "lessons"), { 
            mainCategory: document.getElementById('mainCategory').value, 
            subCategory: document.getElementById('subCategory').value, 
            title: document.getElementById('dictationTitle').value, 
            text: rawText, 
            wordCount: rawText ? rawText.split(/\s+/).length : 0, 
            timestamp: serverTimestamp() 
        }); 
        alert("Dictation Live!"); e.target.reset(); document.getElementById('wordCountDisplay').textContent = "0 Words";
    } catch(err){ alert("Error: " + err.message); } finally { btn.innerHTML = "<span>🚀</span> Publish Dictation"; }
});

document.getElementById('dictationText').addEventListener('input', (e) => {
    const count = e.target.value.trim() ? e.target.value.trim().split(/\s+/).length : 0;
    document.getElementById('wordCountDisplay').textContent = `${count} Words`;
});

const libraryTableBody = document.getElementById('libraryTableBody');
window.fetchLibrary = async function() {
    libraryTableBody.innerHTML = '<tr><td colspan="3" class="text-center py-8 text-slate-400 animate-pulse">Fetching dictations via REST API...</td></tr>';
    try {
        const dictations = await restListCollection("lessons");
        dictations.sort((a, b) => (a.mainCategory || "").localeCompare(b.mainCategory || "") || (a.title || "").localeCompare(b.title || ""));
        let html = "";
        dictations.forEach(data => { html += `<tr class="hover:bg-slate-50 transition border-b border-slate-100 last:border-0"><td class="px-6 py-4"><div class="font-bold text-slate-900">${escapeHtml(data.title)}</div><div class="text-xs font-semibold text-slate-500 uppercase tracking-wider">${escapeHtml(data.mainCategory)} &rarr; ${escapeHtml(data.subCategory)}</div></td><td class="px-6 py-4 font-mono text-indigo-600 font-bold">${data.wordCount}</td><td class="px-6 py-4 text-right whitespace-nowrap"><button class="btn-edit text-amber-600 hover:text-amber-800 font-bold mr-3" data-id="${data.id}" data-title="${safeEscape(data.title)}" data-text="${safeEscape(data.text)}" data-main="${safeEscape(data.mainCategory)}" data-sub="${safeEscape(data.subCategory)}">Edit</button><button class="btn-delete text-rose-500 hover:text-rose-700 font-bold" data-id="${data.id}">Delete</button></td></tr>`; });
        libraryTableBody.innerHTML = html || '<tr><td colspan="3" class="text-center py-8 text-slate-400">Library is empty.</td></tr>';
        
        document.querySelectorAll('.btn-delete').forEach(btn => { btn.addEventListener('click', async (e) => { if(confirm("Permanently delete this dictation?")) { await deleteDoc(doc(db, "lessons", e.target.getAttribute('data-id'))); fetchLibrary(); } }); });
        document.querySelectorAll('.btn-edit').forEach(btn => { btn.addEventListener('click', (e) => { document.getElementById('editDocId').value = e.target.getAttribute('data-id'); document.getElementById('editTitle').value = e.target.getAttribute('data-title'); document.getElementById('editText').value = e.target.getAttribute('data-text'); document.getElementById('editMainCategory').value = e.target.getAttribute('data-main'); document.getElementById('editSubCategory').value = e.target.getAttribute('data-sub'); document.getElementById('editDictModal').classList.remove('hidden'); }); });
    } catch (err) { libraryTableBody.innerHTML = `<tr><td colspan="3" class="text-center py-8 text-rose-500">Error: ${escapeHtml(err.message)}</td></tr>`; }
};
const closeDictModal = () => document.getElementById('editDictModal').classList.add('hidden');
document.getElementById('btnDictModalClose').addEventListener('click', closeDictModal); document.getElementById('btnDictModalCancel').addEventListener('click', closeDictModal); document.getElementById('editDictModalCloseBg').addEventListener('click', closeDictModal);
document.getElementById('btnDictModalSave').addEventListener('click', async () => {
    const id = document.getElementById('editDocId').value; const newText = document.getElementById('editText').value.trim();
    const btn = document.getElementById('btnDictModalSave'); btn.textContent = "Saving..."; btn.disabled = true;
    try { await updateDoc(doc(db, "lessons", id), { title: document.getElementById('editTitle').value.trim(), text: newText, wordCount: newText ? newText.split(/\s+/).length : 0, mainCategory: document.getElementById('editMainCategory').value, subCategory: document.getElementById('editSubCategory').value.trim() }); closeDictModal(); fetchLibrary(); } 
    catch (err) { alert("Error saving: " + err.message); } finally { btn.textContent = "Save Changes"; btn.disabled = false; }
});
document.getElementById('btnRefreshLibrary').addEventListener('click', fetchLibrary);

/* ========================================================= */
/* 5B. AFFILIATE STORE MANAGER (FULL CRUD)                   */
/* ========================================================= */
let storeProductsCache = [];

window.fetchStoreProducts = async function() {
    const tbody = document.getElementById('storeTableBody');
    if (tbody) tbody.innerHTML = '<tr><td colspan="4" class="px-4 py-6 text-center text-indigo-500 font-bold animate-pulse">Loading store inventory via REST API...</td></tr>';
    try {
        const docs = await restListCollection("store_products");
        storeProductsCache = docs.sort((a, b) => parseTimestampMs(b.timestamp || b._createTime) - parseTimestampMs(a.timestamp || a._createTime));
        renderStoreTable();
    } catch (err) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="4" class="px-4 py-6 text-center text-rose-500 font-bold">Error loading store: ${escapeHtml(err.message)}</td></tr>`;
    }
};

window.renderStoreTable = function() {
    const tbody = document.getElementById('storeTableBody');
    const badge = document.getElementById('storeCountBadge');
    if (!tbody) return;
    const qStr = (document.getElementById('storeSearchInput')?.value || '').trim().toLowerCase();
    const catFilter = document.getElementById('storeFilterCat')?.value || 'all';

    const filtered = storeProductsCache.filter(p => {
        const catMatch = catFilter === 'all' || (p.category || '').replace('✏', '✏️') === catFilter.replace('✏', '✏️') || p.category === catFilter;
        const txtMatch = !qStr || (p.name || '').toLowerCase().includes(qStr) || (p.examTag || '').toLowerCase().includes(qStr) || (p.note || '').toLowerCase().includes(qStr);
        return catMatch && txtMatch;
    });

    if (badge) badge.textContent = filtered.length;
    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" class="px-4 py-8 text-center text-slate-400 font-bold">No matching products found.</td></tr>';
        return;
    }

    tbody.innerHTML = filtered.map(p => {
        const safeId = escapeHtml(p.id);
        const examBadge = p.examTag ? `<span class="bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-black px-2 py-0.5 rounded">${escapeHtml(p.examTag)}</span>` : '';
        const customBadge = p.badge ? `<span class="bg-amber-100 text-amber-800 text-[10px] font-black px-2 py-0.5 rounded">${escapeHtml(p.badge)}</span>` : '';
        return `
        <tr class="hover:bg-slate-50 transition">
            <td class="px-4 py-3">
                <div class="flex items-center gap-3">
                    <img src="${escapeHtml(p.image || '')}" alt="" class="w-11 h-11 rounded-lg object-contain bg-white border border-slate-200 p-1 flex-shrink-0" onerror="this.style.opacity='0.2'">
                    <div class="min-w-0">
                        <div class="font-black text-slate-900 truncate max-w-xs">${escapeHtml(p.name || 'Unnamed')}</div>
                        ${p.note ? `<div class="text-[11px] text-slate-500 truncate max-w-xs">${escapeHtml(p.note)}</div>` : ''}
                        <a href="${escapeHtml(p.link || '#')}" target="_blank" rel="noopener noreferrer" class="text-[10px] text-indigo-600 font-mono hover:underline truncate block max-w-xs">${escapeHtml(p.link || '')}</a>
                    </div>
                </div>
            </td>
            <td class="px-4 py-3 space-y-1">
                <div class="font-bold text-slate-700">${escapeHtml(p.category || 'General')}</div>
                <div class="flex flex-wrap gap-1">${examBadge}${customBadge}</div>
            </td>
            <td class="px-4 py-3">
                <button onclick="toggleStoreFeatured('${safeId}', ${Boolean(p.featured)})" class="px-2.5 py-1 rounded-lg font-black text-[10px] transition ${p.featured ? 'bg-amber-100 text-amber-800 border border-amber-300' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}">
                    ${p.featured ? '⭐ Featured' : '☆ Standard'}
                </button>
            </td>
            <td class="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                <button onclick="openEditStoreModal('${safeId}')" class="bg-indigo-50 hover:bg-indigo-600 hover:text-white text-indigo-700 font-black px-3 py-1.5 rounded-lg transition">Edit</button>
                <button onclick="deleteStoreProduct('${safeId}')" class="bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 font-black px-3 py-1.5 rounded-lg transition">Delete</button>
            </td>
        </tr>`;
    }).join('');
};

window.toggleStoreFeatured = async function(id, currentVal) {
    try {
        await updateDoc(doc(db, "store_products", id), { featured: !currentVal });
        await fetchStoreProducts();
    } catch (err) { alert("Toggle Error: " + err.message); }
};

window.deleteStoreProduct = async function(id) {
    if (!confirm("Permanently remove this product from Stenogym Gear Store?")) return;
    try {
        await deleteDoc(doc(db, "store_products", id));
        await fetchStoreProducts();
    } catch (err) { alert("Delete Error: " + err.message); }
};

window.openEditStoreModal = function(id) {
    const p = storeProductsCache.find(x => x.id === id);
    if (!p) return;
    document.getElementById('editProdId').value = p.id;
    document.getElementById('editProdName').value = p.name || '';
    document.getElementById('editProdNameHi').value = p.name_hi || '';
    const catSel = document.getElementById('editProdCategory');
    if (Array.from(catSel.options).some(o => o.value === p.category)) catSel.value = p.category;
    document.getElementById('editProdExamTag').value = p.examTag || 'All';
    document.getElementById('editProdBadge').value = p.badge || '';
    document.getElementById('editProdNote').value = p.note || '';
    document.getElementById('editProdImage').value = p.image || '';
    document.getElementById('editProdLink').value = p.link || '';
    document.getElementById('editProdFeatured').checked = Boolean(p.featured);
    document.getElementById('editStoreModal').classList.remove('hidden');
};

const closeStoreModal = () => document.getElementById('editStoreModal').classList.add('hidden');
document.getElementById('btnStoreModalClose')?.addEventListener('click', closeStoreModal);
document.getElementById('btnStoreModalCancel')?.addEventListener('click', closeStoreModal);
document.getElementById('editStoreModalCloseBg')?.addEventListener('click', closeStoreModal);

document.getElementById('btnStoreModalSave')?.addEventListener('click', async () => {
    const id = document.getElementById('editProdId').value;
    const btn = document.getElementById('btnStoreModalSave');
    btn.disabled = true; btn.textContent = "⏳ Saving...";
    try {
        await updateDoc(doc(db, "store_products", id), {
            name: document.getElementById('editProdName').value.trim(),
            name_hi: document.getElementById('editProdNameHi').value.trim() || null,
            category: document.getElementById('editProdCategory').value,
            examTag: document.getElementById('editProdExamTag').value,
            badge: document.getElementById('editProdBadge').value.trim() || null,
            note: document.getElementById('editProdNote').value.trim() || null,
            image: document.getElementById('editProdImage').value.trim(),
            link: document.getElementById('editProdLink').value.trim(),
            featured: document.getElementById('editProdFeatured').checked
        });
        closeStoreModal();
        await fetchStoreProducts();
        alert("✅ Store product updated!");
    } catch (err) { alert("Update Error: " + err.message); }
    finally { btn.disabled = false; btn.textContent = "💾 Save Product Changes"; }
});

document.getElementById('storeForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btnSubmitStore');
    btn.disabled = true; btn.innerHTML = "⏳ Publishing...";
    try {
        await addDoc(collection(db, "store_products"), {
            name: document.getElementById('prodName').value.trim(),
            name_hi: document.getElementById('prodNameHi').value.trim() || null,
            category: document.getElementById('prodCategory').value,
            examTag: document.getElementById('prodExamTag').value,
            badge: document.getElementById('prodBadge').value.trim() || null,
            note: document.getElementById('prodNote').value.trim() || null,
            image: document.getElementById('prodImage').value.trim(),
            link: document.getElementById('prodLink').value.trim(),
            featured: document.getElementById('prodFeatured').checked,
            timestamp: serverTimestamp()
        });
        alert("✅ Product Published Live to Gear Store!");
        e.target.reset();
        await fetchStoreProducts();
    } catch (err) { alert("Error: " + err.message); }
    finally { btn.disabled = false; btn.innerHTML = "<span>🛒</span> Publish to Store"; }
});

/* ========================================================= */
/* 6. ANALYTICS & SETTINGS                                   */
/* ========================================================= */
window.fetchAnalytics = async function() {
    const setStat = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setStat('statUsers', '...'); setStat('statLessons', '...'); setStat('statStore', '...');
    await Promise.all([
        restListCollection("users", { pageSize: 300, maskFields: ["email"] }).then(d => setStat('statUsers', d.length)).catch(() => setStat('statUsers', 'Err')),
        restListCollection("lessons", { pageSize: 300, maskFields: ["title"] }).then(d => setStat('statLessons', d.length)).catch(() => setStat('statLessons', 'Err')),
        restListCollection("store_products", { pageSize: 300, maskFields: ["name"] }).then(d => setStat('statStore', d.length)).catch(() => setStat('statStore', 'Err'))
    ]);
};
document.getElementById('btnRefreshAnalytics').addEventListener('click', fetchAnalytics);

document.getElementById('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault(); const btnSave = document.getElementById('btnSaveSettings'); btnSave.innerHTML = "Updating..."; btnSave.disabled = true;
    try { await addDoc(collection(db, "settings"), { bannerText: document.getElementById('bannerText').value.trim(), isActive: document.getElementById('bannerActive').checked, timestamp: serverTimestamp() }); alert("✅ Site Settings Updated Successfully!"); } 
    catch (err) { alert("Error updating settings: " + err.message); } finally { btnSave.innerHTML = "Update Settings"; btnSave.disabled = false; }
});
