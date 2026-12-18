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
    home: { title: "DocuStudio", sub: "Scanner • Editor • PDF • Word • Excel" },
    scanner: { title: "Document Scanner", sub: "WIA Hardware • Camera • 4-Corner Straighten" },
    "image-editor": { title: "Image Resize & Edit", sub: "Crop • Rotate • Filters • Text • Draw" },
    "image-to-pdf": { title: "Image → PDF", sub: "Merge photos into A4 / Letter PDF" },
    "pdf-to-word": { title: "PDF → Word", sub: "Convert PDF to editable .docx" },
    "word-to-pdf": { title: "Word → PDF", sub: "Convert .docx to clean PDF" },
    "excel-to-pdf": { title: "Excel → PDF", sub: "Convert .xlsx / .csv to PDF" },
    "pdf-to-excel": { title: "PDF → Excel", sub: "Extract PDF tables to .xlsx" },
  };

  const backBtn = document.getElementById("appBackBtn");
  const topTitle = document.getElementById("topBarTitle");
  const topSub = document.getElementById("topBarSub");

  function switchTab(tabId) {
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      const active = btn.dataset.tab === tabId;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === `tab-${tabId}`);
    });
    const meta = TAB_META[tabId] || TAB_META.home;
    if (topTitle) topTitle.textContent = meta.title;
    if (topSub) topSub.textContent = meta.sub;
    if (backBtn) backBtn.classList.toggle("hidden", tabId === "home");
    const scroller = document.querySelector(".main-content");
    if (scroller) scroller.scrollTop = 0;
  }

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll("[data-tab-jump]").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tabJump));
  });

  if (backBtn) {
    backBtn.addEventListener("click", () => switchTab("home"));
  }

  // Android Phone Frame Toggle
  const phoneModeBtn = document.getElementById("phoneModeBtn");
  if (phoneModeBtn) {
    phoneModeBtn.addEventListener("click", () => {
      const active = document.body.classList.toggle("phone-mode");
      phoneModeBtn.classList.toggle("active", active);
      phoneModeBtn.textContent = active ? "🖥️ Full View" : "📱 Phone View";
    });
  }

  // Theme Toggle
  const themeBtn = document.getElementById("themeToggleBtn");
  const savedTheme = localStorage.getItem("docustudio_theme") || "dark";
  document.documentElement.setAttribute("data-theme", savedTheme);
  updateThemeBtn(savedTheme);

  function updateThemeBtn(theme) {
    if (!themeBtn) return;
    themeBtn.textContent = theme === "dark" ? "☀️" : "🌙";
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

  // Busy Overlay & Toast Helpers
  const busyOverlay = document.getElementById("busyOverlay");
  const busyText = document.getElementById("busyText");

  function setBusy(isBusy, message = "Processing...") {
    if (!busyOverlay) return;
    if (isBusy) {
      busyText.textContent = message;
      busyOverlay.classList.remove("hidden");
    } else {
      busyOverlay.classList.add("hidden");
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

  function downloadBlob(blob, filename) {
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
