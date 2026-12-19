/* PDF Power Toolkit: Merge, Visual Organize/Split, Rotate, Watermark, Page Numbers & Compress */
(function () {
  "use strict";

  const {
    getPdfDocument,
    readFileAsArrayBuffer,
    setBusy,
    showToast,
    downloadBlob,
    formatBytes,
    stripExt,
    wireDropzone,
    escapeHtml,
  } = window.DocuApp;

  // Merge PDFs Elements
  const mergeInput = document.getElementById("ptMergeInput");
  const mergeListEl = document.getElementById("ptMergeList");
  const mergeBtn = document.getElementById("ptMergeBtn");
  const mergeClearBtn = document.getElementById("ptMergeClearBtn");

  // Single PDF Organizer / Split / Watermark / Compress Elements
  const singleInput = document.getElementById("ptSingleInput");
  const singleDropzone = document.getElementById("ptSingleDropzone");
  const stageWrap = document.getElementById("ptStageWrap");
  const fileInfoEl = document.getElementById("ptFileInfo");
  const pageGridEl = document.getElementById("ptPageGrid");
  const rangeInput = document.getElementById("ptRangeInput");
  const applyRangeBtn = document.getElementById("ptApplyRangeBtn");
  const selectAllBtn = document.getElementById("ptSelectAllBtn");
  const rotateAllBtn = document.getElementById("ptRotateAllBtn");

  const wmTextInput = document.getElementById("ptWatermarkText");
  const wmOpacityInput = document.getElementById("ptWatermarkOpacity");
  const wmOpacityVal = document.getElementById("ptWatermarkOpacityVal");
  const wmColorInput = document.getElementById("ptWatermarkColor");
  const pageNumsCb = document.getElementById("ptPageNumbers");

  const compressCb = document.getElementById("ptCompressEnable");
  const compressOpts = document.getElementById("ptCompressOpts");
  const compressQual = document.getElementById("ptCompressQuality");
  const compressQualVal = document.getElementById("ptCompressQualityVal");
  const compressScale = document.getElementById("ptCompressScale");

  const exportBtn = document.getElementById("ptExportBtn");
  const splitEachBtn = document.getElementById("ptSplitEachBtn");
  const exportImgsBtn = document.getElementById("ptExportImgsBtn");

  let mergeQueue = []; // [{ id, name, size, pages, bytes }]
  let mergeUid = 1;

  let singleBytes = null;
  let singleName = "document.pdf";
  let singleSize = 0;
  let pageItems = []; // [{ pageNum, rot, keep, thumbUrl }]

  if (!mergeInput || !singleInput) return;

  wmOpacityInput.addEventListener("input", () => {
    wmOpacityVal.textContent = `${wmOpacityInput.value}%`;
  });

  compressQual.addEventListener("input", () => {
    compressQualVal.textContent = `${compressQual.value}%`;
  });

  compressCb.addEventListener("change", () => {
    compressOpts.style.opacity = compressCb.checked ? "1" : "0.55";
  });
  compressOpts.style.opacity = "0.55";

  // 1. MERGE PDF QUEUE
  async function addMergeFiles(files) {
    const pdfs = files.filter((f) => f.name.toLowerCase().endsWith(".pdf") || f.type === "application/pdf");
    if (!pdfs.length) {
      showToast("Please choose valid .pdf files to merge.", "error");
      return;
    }
    setBusy(true, "Loading PDFs for merge...");
    try {
      for (const file of pdfs) {
        const buf = await readFileAsArrayBuffer(file);
        const bytes = new Uint8Array(buf);
        const srcDoc = await window.PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
        mergeQueue.push({
          id: mergeUid++,
          name: file.name,
          size: file.size,
          pages: srcDoc.getPageCount(),
          bytes,
        });
      }
      renderMergeQueue();
      showToast(`Added ${pdfs.length} PDF(s) to merge list`, "success");
    } catch (err) {
      console.error(err);
      showToast(`Could not load PDF: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  }

  function renderMergeQueue() {
    mergeBtn.disabled = mergeQueue.length < 2;
    mergeClearBtn.disabled = mergeQueue.length === 0;
    if (!mergeQueue.length) {
      mergeListEl.innerHTML = `<div class="hint">Add 2 or more PDF files above to merge them into one PDF.</div>`;
      return;
    }
    mergeListEl.innerHTML = mergeQueue
      .map(
        (it, idx) => `
      <div class="queue-item" data-mid="${it.id}">
        <div class="queue-info">
          <strong>${idx + 1}. ${escapeHtml(it.name)}</strong>
          <small>${it.pages} page(s) • ${formatBytes(it.size)}</small>
        </div>
        <div class="queue-actions">
          <button class="btn btn-secondary btn-sm" data-mact="up" ${idx === 0 ? "disabled" : ""} title="Move Up">↑</button>
          <button class="btn btn-secondary btn-sm" data-mact="down" ${idx === mergeQueue.length - 1 ? "disabled" : ""} title="Move Down">↓</button>
          <button class="btn btn-ghost btn-sm" data-mact="del" title="Remove">✕</button>
        </div>
      </div>`
      )
      .join("");
  }

  mergeListEl.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-mact]");
    if (!btn) return;
    const id = Number(btn.closest(".queue-item").dataset.mid);
    const idx = mergeQueue.findIndex((x) => x.id === id);
    if (idx < 0) return;
    const act = btn.dataset.mact;
    if (act === "up" && idx > 0) [mergeQueue[idx - 1], mergeQueue[idx]] = [mergeQueue[idx], mergeQueue[idx - 1]];
    else if (act === "down" && idx < mergeQueue.length - 1) [mergeQueue[idx + 1], mergeQueue[idx]] = [mergeQueue[idx], mergeQueue[idx + 1]];
    else if (act === "del") mergeQueue.splice(idx, 1);
    renderMergeQueue();
  });

  mergeInput.addEventListener("change", () => {
    if (mergeInput.files.length) addMergeFiles(Array.from(mergeInput.files));
    mergeInput.value = "";
  });

  mergeClearBtn.addEventListener("click", () => {
    mergeQueue = [];
    renderMergeQueue();
  });

  mergeBtn.addEventListener("click", async () => {
    if (mergeQueue.length < 2 || !window.PDFLib) return;
    setBusy(true, "Merging PDFs...");
    try {
      const merged = await window.PDFLib.PDFDocument.create();
      for (let i = 0; i < mergeQueue.length; i++) {
        setBusy(true, `Merging file ${i + 1} of ${mergeQueue.length}...`);
        const src = await window.PDFLib.PDFDocument.load(mergeQueue[i].bytes, { ignoreEncryption: true });
        const copied = await merged.copyPages(src, src.getPageIndices());
        copied.forEach((p) => merged.addPage(p));
      }
      const outBytes = await merged.save();
      const outName = `${stripExt(mergeQueue[0].name)}_merged.pdf`;
      downloadBlob(new Blob([outBytes], { type: "application/pdf" }), outName);
      showToast(`Merged ${merged.getPageCount()} pages → ${outName} (${formatBytes(outBytes.length)})`, "success");
    } catch (err) {
      console.error(err);
      showToast(`Merge failed: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  });

  // 2. SINGLE PDF VISUAL PAGE ORGANIZER / SPLIT / WATERMARK / COMPRESS
  async function loadSinglePdf(files) {
    const file = files.find((f) => f.name.toLowerCase().endsWith(".pdf") || f.type === "application/pdf");
    if (!file) {
      showToast("Please select a valid .pdf file.", "error");
      return;
    }
    setBusy(true, "Rendering PDF page thumbnails...");
    try {
      const buf = await readFileAsArrayBuffer(file);
      singleBytes = new Uint8Array(buf);
      singleName = file.name;
      singleSize = file.size;

      const pdf = await getPdfDocument(singleBytes.slice());
      pageItems.forEach((p) => p.thumbUrl && URL.revokeObjectURL(p.thumbUrl));
      pageItems = [];

      const maxThumbs = Math.min(pdf.numPages, 36);
      for (let p = 1; p <= pdf.numPages; p++) {
        let thumbUrl = "";
        if (p <= maxThumbs) {
          setBusy(true, `Rendering page ${p} of ${maxThumbs}...`);
          const page = await pdf.getPage(p);
          const vp = page.getViewport({ scale: 0.35 });
          const c = document.createElement("canvas");
          c.width = Math.max(60, Math.round(vp.width));
          c.height = Math.max(80, Math.round(vp.height));
          const ctx = c.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, c.width, c.height);
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          thumbUrl = c.toDataURL("image/jpeg", 0.72);
        }
        pageItems.push({ pageNum: p, rot: 0, keep: true, thumbUrl });
      }

      rangeInput.value = `1-${pdf.numPages}`;
      fileInfoEl.textContent = `${file.name} • ${pdf.numPages} page(s) • ${formatBytes(file.size)}`;
      singleDropzone.classList.add("hidden");
      stageWrap.classList.remove("hidden");
      exportBtn.disabled = false;
      splitEachBtn.disabled = false;
      if (exportImgsBtn) exportImgsBtn.disabled = false;
      renderPageGrid();
      showToast(`Loaded ${file.name} (${pdf.numPages} pages)`, "success");
    } catch (err) {
      console.error(err);
      showToast(`Failed to open PDF: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  }

  function renderPageGrid() {
    const kept = pageItems.filter((p) => p.keep).length;
    pageGridEl.innerHTML = pageItems
      .map((p, idx) => {
        const imgHtml = p.thumbUrl
          ? `<img src="${p.thumbUrl}" alt="Page ${p.pageNum}" style="transform: rotate(${p.rot}deg);" />`
          : `<div class="pt-thumb-placeholder">Page ${p.pageNum}</div>`;
        return `
          <div class="pt-page-card ${p.keep ? "kept" : "excluded"}" data-pidx="${idx}">
            <div class="pt-page-thumb">${imgHtml}</div>
            <div class="pt-page-meta">
              <span>Pg ${p.pageNum}${p.rot ? ` (${p.rot}°)` : ""}</span>
              <button class="pt-mini-btn" data-pact="toggle" title="${p.keep ? "Exclude" : "Include"}">${p.keep ? "✓" : "✕"}</button>
            </div>
            <div class="pt-page-actions">
              <button class="pt-mini-btn" data-pact="left" ${idx === 0 ? "disabled" : ""} title="Move Left">←</button>
              <button class="pt-mini-btn" data-pact="rot" title="Rotate 90°">↻</button>
              <button class="pt-mini-btn" data-pact="right" ${idx === pageItems.length - 1 ? "disabled" : ""} title="Move Right">→</button>
            </div>
          </div>`;
      })
      .join("");
    exportBtn.textContent = `⬇ Export PDF (${kept} pg)`;
    exportBtn.disabled = kept === 0;
  }

  pageGridEl.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-pact]");
    if (!btn) return;
    const idx = Number(btn.closest(".pt-page-card").dataset.pidx);
    const act = btn.dataset.pact;
    if (act === "toggle") pageItems[idx].keep = !pageItems[idx].keep;
    else if (act === "rot") pageItems[idx].rot = (pageItems[idx].rot + 90) % 360;
    else if (act === "left" && idx > 0) [pageItems[idx - 1], pageItems[idx]] = [pageItems[idx], pageItems[idx - 1]];
    else if (act === "right" && idx < pageItems.length - 1) [pageItems[idx + 1], pageItems[idx]] = [pageItems[idx], pageItems[idx + 1]];
    renderPageGrid();
  });

  function parsePageRange(spec, maxPage) {
    const chosen = new Set();
    spec
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((part) => {
        if (part.includes("-")) {
          const [a, b] = part.split("-").map((n) => parseInt(n, 10));
          if (!Number.isNaN(a) && !Number.isNaN(b)) {
            const start = Math.max(1, Math.min(a, b));
            const end = Math.min(maxPage, Math.max(a, b));
            for (let k = start; k <= end; k++) chosen.add(k);
          }
        } else {
          const n = parseInt(part, 10);
          if (!Number.isNaN(n) && n >= 1 && n <= maxPage) chosen.add(n);
        }
      });
    return chosen;
  }

  applyRangeBtn.addEventListener("click", () => {
    if (!pageItems.length) return;
    const chosen = parsePageRange(rangeInput.value, pageItems.length);
    if (!chosen.size) {
      showToast("Enter valid page numbers like 1-3, 5", "error");
      return;
    }
    pageItems.forEach((p) => {
      p.keep = chosen.has(p.pageNum);
    });
    renderPageGrid();
    showToast(`Selected ${chosen.size} page(s)`, "success");
  });

  selectAllBtn.addEventListener("click", () => {
    pageItems.forEach((p) => (p.keep = true));
    renderPageGrid();
  });

  rotateAllBtn.addEventListener("click", () => {
    pageItems.forEach((p) => {
      p.rot = (p.rot + 90) % 360;
    });
    renderPageGrid();
  });

  singleInput.addEventListener("change", () => {
    if (singleInput.files.length) loadSinglePdf(Array.from(singleInput.files));
    singleInput.value = "";
  });
  wireDropzone(singleDropzone, loadSinglePdf);

  function hexToRgbNorm(hex) {
    const clean = (hex || "#ef4444").replace("#", "");
    const r = parseInt(clean.slice(0, 2), 16) || 239;
    const g = parseInt(clean.slice(2, 4), 16) || 68;
    const b = parseInt(clean.slice(4, 6), 16) || 68;
    return window.PDFLib.rgb(r / 255, g / 255, b / 255);
  }

  async function applyStamps(outDoc, wmText, wmOpacity, wmColor, addNums) {
    const { StandardFonts, degrees, rgb } = window.PDFLib;
    const needFont = Boolean(wmText || addNums);
    if (!needFont) return;
    const font = await outDoc.embedFont(StandardFonts.HelveticaBold);
    const pages = outDoc.getPages();
    const total = pages.length;

    pages.forEach((pg, idx) => {
      const { width, height } = pg.getSize();
      if (wmText) {
        const size = Math.max(22, Math.min(68, Math.round(Math.min(width, height) * 0.085)));
        const textW = font.widthOfTextAtSize(wmText, size);
        pg.drawText(wmText, {
          x: Math.max(20, (width - textW * 0.72) / 2),
          y: height / 2 - size * 0.25,
          size,
          font,
          color: wmColor,
          opacity: wmOpacity,
          rotate: degrees(35),
        });
      }
      if (addNums) {
        const label = `Page ${idx + 1} of ${total}`;
        const fSize = 10;
        const lw = font.widthOfTextAtSize(label, fSize);
        pg.drawText(label, {
          x: (width - lw) / 2,
          y: 16,
          size: fSize,
          font,
          color: rgb(0.35, 0.4, 0.48),
          opacity: 0.9,
        });
      }
    });
  }

  exportBtn.addEventListener("click", async () => {
    const activePages = pageItems.filter((p) => p.keep);
    if (!singleBytes || !activePages.length || !window.PDFLib) return;

    const doCompress = compressCb.checked;
    const wmText = (wmTextInput.value || "").trim();
    const wmOpacity = Math.max(0.08, Math.min(1, Number(wmOpacityInput.value) / 100));
    const wmColor = hexToRgbNorm(wmColorInput.value);
    const addNums = pageNumsCb.checked;

    setBusy(true, doCompress ? "Compressing & rebuilding PDF..." : "Exporting PDF...");
    try {
      const { PDFDocument, degrees } = window.PDFLib;
      const outDoc = await PDFDocument.create();

      if (doCompress) {
        const pdf = await getPdfDocument(singleBytes.slice());
        const scale = parseFloat(compressScale.value) || 1.35;
        const qual = Math.max(0.3, Math.min(0.95, Number(compressQual.value) / 100));

        for (let i = 0; i < activePages.length; i++) {
          const item = activePages[i];
          setBusy(true, `Compressing page ${i + 1} of ${activePages.length}...`);
          const page = await pdf.getPage(item.pageNum);
          const vp = page.getViewport({ scale, rotation: (page.rotate + item.rot) % 360 });
          const c = document.createElement("canvas");
          c.width = Math.round(vp.width);
          c.height = Math.round(vp.height);
          const ctx = c.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, c.width, c.height);
          await page.render({ canvasContext: ctx, viewport: vp }).promise;

          const blob = await new Promise((res) => c.toBlob(res, "image/jpeg", qual));
          const jpgBytes = new Uint8Array(await blob.arrayBuffer());
          const img = await outDoc.embedJpg(jpgBytes);
          const origVp = page.getViewport({ scale: 1, rotation: (page.rotate + item.rot) % 360 });
          const outPage = outDoc.addPage([origVp.width, origVp.height]);
          outPage.drawImage(img, { x: 0, y: 0, width: origVp.width, height: origVp.height });
        }
      } else {
        const srcDoc = await PDFDocument.load(singleBytes, { ignoreEncryption: true });
        for (const item of activePages) {
          const [copied] = await outDoc.copyPages(srcDoc, [item.pageNum - 1]);
          if (item.rot) {
            const cur = copied.getRotation().angle || 0;
            copied.setRotation(degrees((cur + item.rot) % 360));
          }
          outDoc.addPage(copied);
        }
      }

      await applyStamps(outDoc, wmText, wmOpacity, wmColor, addNums);

      const outBytes = await outDoc.save();
      const suffix = doCompress ? "_compressed" : "_edited";
      const outName = `${stripExt(singleName)}${suffix}.pdf`;
      downloadBlob(new Blob([outBytes], { type: "application/pdf" }), outName);

      const savedInfo = singleSize
        ? `${formatBytes(singleSize)} → ${formatBytes(outBytes.length)}`
        : formatBytes(outBytes.length);
      showToast(`Exported ${outName} (${savedInfo})`, "success", 4200);
    } catch (err) {
      console.error(err);
      showToast(`PDF Export failed: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  });

  splitEachBtn.addEventListener("click", async () => {
    const activePages = pageItems.filter((p) => p.keep);
    if (!singleBytes || !activePages.length || !window.PDFLib) return;
    if (activePages.length > 10) {
      showToast("Splitting first 10 selected pages individually...", "info");
    }
    setBusy(true, "Splitting selected pages...");
    try {
      const srcDoc = await window.PDFLib.PDFDocument.load(singleBytes, { ignoreEncryption: true });
      const limit = Math.min(activePages.length, 10);
      for (let i = 0; i < limit; i++) {
        const item = activePages[i];
        const single = await window.PDFLib.PDFDocument.create();
        const [copied] = await single.copyPages(srcDoc, [item.pageNum - 1]);
        if (item.rot) {
          const cur = copied.getRotation().angle || 0;
          copied.setRotation(window.PDFLib.degrees((cur + item.rot) % 360));
        }
        single.addPage(copied);
        const bytes = await single.save();
        downloadBlob(
          new Blob([bytes], { type: "application/pdf" }),
          `${stripExt(singleName)}_page_${item.pageNum}.pdf`
        );
      }
      showToast(`Saved ${limit} separate PDF page file(s)`, "success");
    } catch (err) {
      console.error(err);
      showToast(`Split failed: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  });

  if (exportImgsBtn) {
    exportImgsBtn.addEventListener("click", async () => {
      const activePages = pageItems.filter((p) => p.keep);
      if (!singleBytes || !activePages.length) return;
      const limit = Math.min(activePages.length, 15);
      if (activePages.length > 15) {
        showToast("Exporting first 15 selected pages as JPG images...", "info");
      }
      setBusy(true, "Converting PDF pages to JPG images...", 0);
      try {
        const pdf = await getPdfDocument(singleBytes.slice());
        for (let i = 0; i < limit; i++) {
          const item = activePages[i];
          setBusy(
            true,
            `Rendering JPG ${i + 1} of ${limit}...`,
            Math.round(((i + 1) / limit) * 100)
          );
          const page = await pdf.getPage(item.pageNum);
          const vp = page.getViewport({ scale: 2.0, rotation: (page.rotate + item.rot) % 360 });
          const c = document.createElement("canvas");
          c.width = Math.round(vp.width);
          c.height = Math.round(vp.height);
          const ctx = c.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, c.width, c.height);
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          const blob = await new Promise((res) => c.toBlob(res, "image/jpeg", 0.92));
          downloadBlob(blob, `${stripExt(singleName)}_page_${item.pageNum}.jpg`);
        }
        showToast(`Saved ${limit} JPG image(s) from PDF`, "success");
      } catch (err) {
        console.error(err);
        showToast(`PDF → JPG failed: ${err.message}`, "error");
      } finally {
        setBusy(false);
      }
    });
  }

  window.DocuApp.pdfToolsLoadHook = (file) => loadSinglePdf([file]);

  renderMergeQueue();
})();
