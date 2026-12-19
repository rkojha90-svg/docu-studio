/* DocuStudio Core App Utilities & Android Material 3 Navigation */
(function () {
  "use strict";

  const isFileProtocol = window.location.protocol === "file:";
  if (window.pdfjsLib && !isFileProtocol) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = "./vendor/pdf.worker.min.js";
  }

  function getPdfDocument(data) {
    if (!window.pdfjsLib) {
      throw new Error("PDF.js library failed to load.");
    }
    const opts = { data };
    if (isFileProtocol) opts.disableWorker = true;
    return window.pdfjsLib.getDocument(opts).promise;
  }

  const TAB_META = {
    home: { title: "DocuStudio Pro", sub: "Scanner • OCR • Editor • PDF • Word • Excel" },
    scanner: { title: "Document Scanner", sub: "WIA Hardware • Camera • 4-Corner Straighten" },
    "image-editor": { title: "Image Resize & Edit", sub: "Crop • Rotate • Filters • Text • Draw" },
    "image-to-pdf": { title: "Image → PDF", sub: "Merge photos into A4 / Letter PDF" },
    "pdf-to-word": { title: "PDF → Word", sub: "Convert PDF to editable .docx" },
    "word-to-pdf": { title: "Word → PDF", sub: "Convert .docx to clean PDF" },
    "excel-to-pdf": { title: "Excel → PDF", sub: "Convert .xlsx / .csv to PDF" },
    "pdf-to-excel": { title: "PDF → Excel", sub: "Extract PDF tables to .xlsx" },
    "pdf-tools": { title: "PDF Power Toolkit", sub: "Merge • Split • Organize • Watermark • Compress" },
    "notes-doc": { title: "Quick Doc & Invoice", sub: "Write Notes, Letter or Bill → PDF & Word" },
  };

  const backBtn = document.getElementById("appBackBtn");
  const topTitle = document.getElementById("topBarTitle");
  const topSub = document.getElementById("topBarSub");
  const segBar = document.getElementById("converterSegBar");
  const homeSearchInput = document.getElementById("homeSearchInput");
  const homeSearchClear = document.getElementById("homeSearchClear");
  const homeCatBar = document.getElementById("homeCategoryBar");
  const toolsCountBadge = document.getElementById("toolsCountBadge");
  const statusClock = document.getElementById("statusClock");
  let currentTab = "home";
  let activeCat = "all";

  const DOC_GROUP = new Set(["pdf-tools", "notes-doc", "image-to-pdf", "pdf-to-word", "word-to-pdf"]);
  const SHEET_GROUP = new Set(["excel-to-pdf", "pdf-to-excel"]);
  const CONVERTER_TABS = new Set([...DOC_GROUP, ...SHEET_GROUP]);

  function updateClock() {
    if (!statusClock) return;
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    statusClock.textContent = `${hh}:${mm}`;
  }
  updateClock();
  setInterval(updateClock, 30000);

  function switchTab(tabId) {
    currentTab = tabId || "home";
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      const grp = btn.dataset.tabGroup;
      const active =
        btn.dataset.tab === tabId ||
        (grp === "docs" && DOC_GROUP.has(tabId)) ||
        (grp === "sheets" && SHEET_GROUP.has(tabId));
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === `tab-${tabId}`);
    });
    if (segBar) {
      segBar.classList.toggle("hidden", !CONVERTER_TABS.has(tabId));
      segBar.querySelectorAll(".seg-pill").forEach((p) => {
        p.classList.toggle("active", p.dataset.tabJump === tabId);
      });
    }
    const meta = TAB_META[tabId] || TAB_META.home;
    if (topTitle) topTitle.textContent = meta.title;
    if (topSub) topSub.textContent = meta.sub;
    if (backBtn) backBtn.classList.toggle("hidden", tabId === "home");
    const scroller = document.querySelector(".main-content");
    if (scroller) scroller.scrollTop = 0;
  }

  function applyHomeFilter() {
    const q = homeSearchInput ? homeSearchInput.value.trim().toLowerCase() : "";
    if (homeSearchClear) homeSearchClear.classList.toggle("hidden", !q);
    let visible = 0;
    document.querySelectorAll("#homeToolsGrid .tile-card").forEach((card) => {
      const hay = `${card.textContent} ${card.dataset.keywords || ""}`.toLowerCase();
      const catOk = activeCat === "all" || card.dataset.cat === activeCat;
      const match = catOk && (!q || hay.includes(q));
      card.classList.toggle("hidden", !match);
      if (match) visible++;
    });
    if (toolsCountBadge) {
      toolsCountBadge.textContent = q || activeCat !== "all" ? `${visible} Tool${visible === 1 ? "" : "s"}` : "9 Pro Tools";
    }
  }

  if (homeCatBar) {
    homeCatBar.querySelectorAll(".cat-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        activeCat = pill.dataset.cat || "all";
        homeCatBar.querySelectorAll(".cat-pill").forEach((p) => p.classList.toggle("active", p === pill));
        applyHomeFilter();
      });
    });
  }

  if (homeSearchInput) {
    homeSearchInput.addEventListener("input", applyHomeFilter);
  }
  if (homeSearchClear && homeSearchInput) {
    homeSearchClear.addEventListener("click", () => {
      homeSearchInput.value = "";
      applyHomeFilter();
      homeSearchInput.focus();
    });
  }

  const WORKFLOW_GUIDE = {
    "scan-pdf": { tab: "scanner", msg: "Step 1: Camera/Photo se scan karein → Magic Color lagayein → '+ Add to Pages' → Save PDF" },
    "id-pdf": { tab: "image-editor", msg: "Step 1: Passport/PAN preset ya 10KB+ size chunein → 'Send to Image→PDF' dabayein" },
    handwriting: { tab: "scanner", msg: "Step 1: Handwritten notes photo upload/scan karein → 'Read Text Now' → Word ya Excel chunein" },
    "pdf-sheet": { tab: "pdf-to-excel", msg: "Step 1: PDF file chunein → Live Table verify karein → '.xlsx' download karein" },
  };
  document.querySelectorAll("[data-workflow]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const wf = WORKFLOW_GUIDE[btn.dataset.workflow];
      if (!wf) return;
      switchTab(wf.tab);
      showToast(wf.msg, "info", 4800);
    });
  });

  // Android hardware back button bridge
  window.docuHandleBack = function () {
    if (currentTab !== "home") {
      switchTab("home");
      return true;
    }
    return false;
  };

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll("[data-tab-jump]").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tabJump));
  });

  if (backBtn) {
    backBtn.addEventListener("click", () => switchTab("home"));
  }

  // Android Phone Frame Toggle (hidden automatically inside native Android APK)
  const phoneModeBtn = document.getElementById("phoneModeBtn");
  const PHONE_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M10 18h4"/></svg>`;
  const DESK_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/></svg>`;
  if (phoneModeBtn) {
    if (window.AndroidDownloader) {
      phoneModeBtn.classList.add("hidden");
    } else {
      phoneModeBtn.addEventListener("click", () => {
        const active = document.body.classList.toggle("phone-mode");
        phoneModeBtn.classList.toggle("active", active);
        phoneModeBtn.innerHTML = active
          ? `${DESK_SVG}<span>Full View</span>`
          : `${PHONE_SVG}<span>Phone View</span>`;
      });
    }
  }

  // Theme Toggle
  const themeBtn = document.getElementById("themeToggleBtn");
  const SUN_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
  const MOON_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
  const savedTheme = localStorage.getItem("docustudio_theme") || "dark";
  document.documentElement.setAttribute("data-theme", savedTheme);
  updateThemeBtn(savedTheme);

  function updateThemeBtn(theme) {
    if (!themeBtn) return;
    themeBtn.innerHTML = theme === "dark" ? SUN_SVG : MOON_SVG;
  }

  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme");
      const next = current === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("docustudio_theme", next);
      updateThemeBtn(next);
    });
  }

  // Busy Overlay (with Progress Bar) & Toast Helpers
  const busyOverlay = document.getElementById("busyOverlay");
  const busyText = document.getElementById("busyText");
  const busyProgressWrap = document.getElementById("busyProgressWrap");
  const busyProgressFill = document.getElementById("busyProgressFill");

  function setBusy(isBusy, message = "Processing...", progressPct = null) {
    if (!busyOverlay) return;
    if (isBusy) {
      busyText.textContent = message;
      if (busyProgressWrap && busyProgressFill) {
        if (typeof progressPct === "number" && !Number.isNaN(progressPct)) {
          busyProgressWrap.classList.remove("hidden");
          busyProgressFill.style.width = `${Math.max(4, Math.min(100, progressPct))}%`;
        } else {
          busyProgressWrap.classList.add("hidden");
        }
      }
      busyOverlay.classList.remove("hidden");
    } else {
      busyOverlay.classList.add("hidden");
      if (busyProgressWrap) busyProgressWrap.classList.add("hidden");
    }
  }

  function showToast(message, type = "info", duration = 3400) {
    const container = document.getElementById("toastContainer");
    if (!container) return;
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => el.remove(), duration);
  }

  function formatBytes(bytes) {
    if (!bytes && bytes !== 0) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function saveBlobToAndroid(blob, filename) {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = String(reader.result || "");
      const idx = dataUrl.indexOf(",");
      const b64 = idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
      window.AndroidDownloader.saveBase64File(
        b64,
        filename || "document",
        blob.type || "application/octet-stream"
      );
    };
    reader.readAsDataURL(blob);
  }

  // Recent Activity History (localStorage)
  const HISTORY_KEY = "docustudio_recent_v1";
  const recentCard = document.getElementById("recentHistoryCard");
  const recentList = document.getElementById("recentHistoryList");
  const clearHistoryBtn = document.getElementById("clearHistoryBtn");

  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function renderHistory() {
    if (!recentCard || !recentList) return;
    const items = loadHistory();
    recentCard.classList.toggle("hidden", items.length === 0);
    if (!items.length) {
      recentList.innerHTML = "";
      return;
    }
    recentList.innerHTML = items
      .map(
        (it) => `
      <button class="recent-item" type="button" data-history-tab="${escapeHtml(it.tab)}">
        <div class="recent-meta">
          <div class="recent-name">${escapeHtml(it.name)}</div>
          <div class="recent-sub">${escapeHtml(it.tool)} • ${escapeHtml(it.size)} • ${escapeHtml(it.time)}</div>
        </div>
        <span class="tile-badge">Open</span>
      </button>`
      )
      .join("");
    recentList.querySelectorAll("[data-history-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.historyTab || "home"));
    });
  }

  function addHistory(filename, sizeBytes) {
    try {
      const items = loadHistory();
      const tool = (TAB_META[currentTab] && TAB_META[currentTab].title) || "DocuStudio";
      const d = new Date();
      const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
      const entry = {
        name: filename || "document",
        tab: currentTab,
        tool,
        size: sizeBytes ? formatBytes(sizeBytes) : "Ready",
        time,
      };
      const next = [entry, ...items.filter((x) => x.name !== entry.name)].slice(0, 5);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      renderHistory();
    } catch {
      /* ignore storage errors */
    }
  }

  if (clearHistoryBtn) {
    clearHistoryBtn.addEventListener("click", () => {
      localStorage.removeItem(HISTORY_KEY);
      renderHistory();
      showToast("Recent history cleared", "info", 2000);
    });
  }
  renderHistory();

  // Intercept blob: <a download> clicks (from jsPDF.save / XLSX.writeFile)
  const origAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.hasAttribute("download") && this.href && this.href.startsWith("blob:")) {
      const fname = this.getAttribute("download") || "document";
      addHistory(fname, 0);
      if (window.AndroidDownloader) {
        fetch(this.href)
          .then((r) => r.blob())
          .then((b) => saveBlobToAndroid(b, fname))
          .catch(() => origAnchorClick.call(this));
        return;
      }
    }
    return origAnchorClick.call(this);
  };

  function downloadBlob(blob, filename) {
    addHistory(filename, blob ? blob.size : 0);
    if (window.AndroidDownloader) {
      saveBlobToAndroid(blob, filename);
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function readFileAsArrayBuffer(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error("File read error"));
      reader.readAsArrayBuffer(file);
    });
  }

  function wireDropzone(dropzoneEl, onFiles) {
    if (!dropzoneEl) return;
    ["dragenter", "dragover"].forEach((ev) => {
      dropzoneEl.addEventListener(ev, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzoneEl.classList.add("drag-over");
      });
    });
    ["dragleave", "drop"].forEach((ev) => {
      dropzoneEl.addEventListener(ev, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzoneEl.classList.remove("drag-over");
      });
    });
    dropzoneEl.addEventListener("drop", (e) => {
      const files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length) onFiles(Array.from(files));
    });
  }

  function stripExt(name) {
    return (name || "document").replace(/\.[^.]+$/, "");
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  window.DocuApp = {
    switchTab,
    getPdfDocument,
    setBusy,
    showToast,
    formatBytes,
    downloadBlob,
    readFileAsArrayBuffer,
    wireDropzone,
    stripExt,
    escapeHtml,
    imageToPdfQueueHook: null,
    imageEditorLoadHook: null,
    pdfToWordLoadHook: null,
  };
})();
