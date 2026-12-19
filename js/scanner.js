/* Document Scanner, Perspective Straightener & Handwriting/Text OCR Module */
(function () {
  "use strict";

  const {
    setBusy,
    showToast,
    downloadBlob,
    wireDropzone,
    switchTab,
    escapeHtml,
    formatBytes,
  } = window.DocuApp;

  // WIA Elements
  const wiaStatusEl = document.getElementById("scWiaStatus");
  const wiaDeviceSel = document.getElementById("scWiaDevice");
  const wiaDpiSel = document.getElementById("scWiaDpi");
  const wiaColorSel = document.getElementById("scWiaColor");
  const refreshWiaBtn = document.getElementById("scRefreshWiaBtn");
  const hardwareScanBtn = document.getElementById("scHardwareScanBtn");

  // Capture & Stage Elements
  const fileInput = document.getElementById("scFileInput");
  const nativeCamInput = document.getElementById("scNativeCamInput");
  const dropzone = document.getElementById("scDropzone");
  const startCamBtn = document.getElementById("scStartCamBtn");
  const startCamBtn2 = document.getElementById("scStartCamBtn2");
  const camWrap = document.getElementById("scCamWrap");
  const camSelect = document.getElementById("scCamSelect");
  const closeCamBtn = document.getElementById("scCloseCamBtn");
  const videoEl = document.getElementById("scVideo");
  const captureBtn = document.getElementById("scCaptureBtn");

  const stageWrap = document.getElementById("scStageWrap");
  const canvasContainer = document.getElementById("scCanvasContainer");
  const canvas = document.getElementById("scCanvas");
  const ctx = canvas.getContext("2d");
  const quadSvg = document.getElementById("scQuadSvg");
  const quadPoly = document.getElementById("scQuadPoly");
  const handlesLayer = document.getElementById("scHandlesLayer");
  const handleEls = Array.from(handlesLayer.querySelectorAll(".quad-handle"));

  const metaInfo = document.getElementById("scMetaInfo");
  const queueBadge = document.getElementById("scQueueBadge");

  // Controls
  const toggleQuadBtn = document.getElementById("scToggleQuadBtn");
  const autoEdgeBtn = document.getElementById("scAutoEdgeBtn");
  const flattenBtn = document.getElementById("scFlattenBtn");
  const rotLeftBtn = document.getElementById("scRotLeftBtn");
  const rotRightBtn = document.getElementById("scRotRightBtn");
  const addPageBtn = document.getElementById("scAddPageBtn");
  const savePdfBtn = document.getElementById("scSavePdfBtn");
  const downloadImgBtn = document.getElementById("scDownloadImgBtn");
  const sendEditorBtn = document.getElementById("scSendEditorBtn");
  const sendPdfWordBtn = document.getElementById("scSendPdfWordBtn");
  const sendPdfToolsBtn = document.getElementById("scSendPdfToolsBtn");

  const filterBtns = Array.from(document.querySelectorAll(".sc-filter-btn"));
  const strengthInput = document.getElementById("scStrength");
  const strengthVal = document.getElementById("scStrengthVal");
  const queueListEl = document.getElementById("scQueueList");
  const pageCountNum = document.getElementById("scPageCountNum");

  // OCR Elements
  const ocrEngineSel = document.getElementById("scOcrEngine");
  const runOcrBtn = document.getElementById("scRunOcrBtn");
  const ocrTextEl = document.getElementById("scOcrText");
  const ocrMetaEl = document.getElementById("scOcrMeta");
  const ocrCopyBtn = document.getElementById("scOcrCopyBtn");
  const ocrWordBtn = document.getElementById("scOcrWordBtn");
  const ocrExcelBtn = document.getElementById("scOcrExcelBtn");

  // State
  let pages = []; // [{ id, name, rawCanvas, filter, strength, thumbUrl }]
  let activeIdx = -1;
  let pageUid = 1;
  let quadActive = false;
  let quadPts = [
    { x: 0.08, y: 0.08 },
    { x: 0.92, y: 0.08 },
    { x: 0.92, y: 0.92 },
    { x: 0.08, y: 0.92 },
  ]; // normalized 0..1 of rawCanvas
  let mediaStream = null;
  let lastOcrWords = [];
  let ocrTextEdited = false;

  // --- 1. Physical Windows WIA Scanner Support ---
  const isLocalServer =
    window.location.protocol === "http:" &&
    (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost");

  if (!isLocalServer && ocrEngineSel) {
    ocrEngineSel.value = "tess-eng";
  }

  async function refreshWiaScanners() {
    if (!isLocalServer) {
      wiaStatusEl.textContent = "Web Mode — Camera, Photo Scan & Tesseract OCR active";
      hardwareScanBtn.disabled = true;
      return;
    }
    try {
      const r = await fetch("/api/scanners");
      const data = await r.json();
      if (data.ok && Array.isArray(data.scanners)) {
        if (data.scanners.length > 0) {
          wiaStatusEl.textContent = `✅ ${data.scanners.length} Physical Scanner(s) Ready`;
          wiaDeviceSel.innerHTML = data.scanners
            .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`)
            .join("");
        } else {
          wiaStatusEl.textContent = "No USB/Wi-Fi Scanner detected (Camera & Photo ready)";
          wiaDeviceSel.innerHTML = `<option value="">System WIA Dialog</option>`;
        }
        hardwareScanBtn.disabled = false;
      } else {
        wiaStatusEl.textContent = "WIA unavailable — Camera & Photo Scan active";
        hardwareScanBtn.disabled = true;
      }
    } catch {
      wiaStatusEl.textContent = "Local server offline — Camera & Photo Scan active";
      hardwareScanBtn.disabled = true;
    }
  }

  refreshWiaBtn.addEventListener("click", refreshWiaScanners);
  refreshWiaScanners();

  hardwareScanBtn.addEventListener("click", async () => {
    setBusy(true, "Scanning from physical Windows scanner...");
    try {
      const r = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceId: wiaDeviceSel.value,
          dpi: Number(wiaDpiSel.value) || 200,
          colorMode: wiaColorSel.value || "color",
        }),
      });
      const data = await r.json();
      if (!data.ok || !data.dataUrl) {
        showToast(data.error || "Scan failed or cancelled.", "error", 4500);
        return;
      }
      await addImageFromDataUrl(data.dataUrl, `WIA_Scan_${pageUid}.png`);
      showToast("Scanned page from Windows Scanner!", "success");
    } catch (err) {
      showToast(`Scanner error: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  });

  // --- 2. Webcam Capture ---
  function stopCamera() {
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    videoEl.srcObject = null;
    camWrap.classList.add("hidden");
    if (activeIdx >= 0) stageWrap.classList.remove("hidden");
    else dropzone.classList.remove("hidden");
  }

  async function startCamera(deviceId) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast("Camera API is not supported or blocked in this browser.", "error");
      return;
    }
    try {
      if (mediaStream) mediaStream.getTracks().forEach((t) => t.stop());
      const constraints = {
        video: deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
          : { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      };
      mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
      videoEl.srcObject = mediaStream;
      dropzone.classList.add("hidden");
      stageWrap.classList.add("hidden");
      camWrap.classList.remove("hidden");

      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter((d) => d.kind === "videoinput");
      camSelect.innerHTML = cams
        .map((c, i) => `<option value="${escapeHtml(c.deviceId)}">${escapeHtml(c.label || `Camera ${i + 1}`)}</option>`)
        .join("");
      if (deviceId) camSelect.value = deviceId;
    } catch (err) {
      showToast(`Could not open camera: ${err.message}`, "error");
    }
  }

  startCamBtn.addEventListener("click", () => startCamera());
  startCamBtn2.addEventListener("click", () => startCamera());
  closeCamBtn.addEventListener("click", stopCamera);
  camSelect.addEventListener("change", () => startCamera(camSelect.value));

  captureBtn.addEventListener("click", async () => {
    if (!mediaStream || !videoEl.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = videoEl.videoWidth;
    c.height = videoEl.videoHeight;
    c.getContext("2d").drawImage(videoEl, 0, 0);
    const dataUrl = c.toDataURL("image/png");
    stopCamera();
    await addImageFromDataUrl(dataUrl, `Camera_Scan_${pageUid}.png`);
    showToast("Captured document photo!", "success");
  });

  // --- 3. File Upload / Dropzone ---
  function loadImageEl(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Image load failed"));
      img.src = src;
    });
  }

  async function addImageFromDataUrl(src, name) {
    const img = await loadImageEl(src);
    const raw = document.createElement("canvas");
    raw.width = img.width;
    raw.height = img.height;
    raw.getContext("2d").drawImage(img, 0, 0);

    const page = {
      id: pageUid++,
      name: name || `Scan_${pageUid}`,
      rawCanvas: raw,
      filter: "original",
      strength: Number(strengthInput.value) || 55,
      thumbUrl: "",
    };
    pages.push(page);
    selectPage(pages.length - 1);
  }

  async function handleFiles(files) {
    const valid = files.filter((f) => f.type.startsWith("image/"));
    if (!valid.length) {
      showToast("Please choose an image photo to scan.", "error");
      return;
    }
    setBusy(true, "Loading document photo(s)...");
    try {
      for (const file of valid) {
        const url = URL.createObjectURL(file);
        try {
          await addImageFromDataUrl(url, file.name);
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      showToast(`Loaded ${valid.length} page(s) into Scanner`, "success");
    } catch (err) {
      showToast(`Failed to load image: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  }

  fileInput.addEventListener("change", () => {
    if (fileInput.files.length) handleFiles(Array.from(fileInput.files));
    fileInput.value = "";
  });
  if (nativeCamInput) {
    nativeCamInput.addEventListener("change", () => {
      if (nativeCamInput.files.length) handleFiles(Array.from(nativeCamInput.files));
      nativeCamInput.value = "";
    });
  }
  wireDropzone(dropzone, handleFiles);

  addPageBtn.addEventListener("click", () => fileInput.click());

  function selectPage(idx) {
    if (idx < 0 || idx >= pages.length) {
      activeIdx = -1;
      dropzone.classList.remove("hidden");
      stageWrap.classList.add("hidden");
      setActionButtonsEnabled(false);
      renderQueue();
      return;
    }
    activeIdx = idx;
    const p = pages[activeIdx];
    stopQuadMode();
    dropzone.classList.add("hidden");
    camWrap.classList.add("hidden");
    stageWrap.classList.remove("hidden");
    setActionButtonsEnabled(true);
    syncFilterButtons(p.filter);
    strengthInput.value = p.strength;
    strengthVal.textContent = `${p.strength}%`;
    renderActivePage();
    renderQueue();
  }

  function setActionButtonsEnabled(on) {
    [
      toggleQuadBtn,
      autoEdgeBtn,
      rotLeftBtn,
      rotRightBtn,
      addPageBtn,
      savePdfBtn,
      downloadImgBtn,
      sendEditorBtn,
      sendPdfWordBtn,
      sendPdfToolsBtn,
      runOcrBtn,
    ].forEach((b) => {
      if (b) b.disabled = !on;
    });
  }

  // --- 4. Document Enhancement Filters (Magic Color, Adaptive B&W, Grayscale) ---
  function applyScanFilterToCanvas(srcCanvas, filter, strength) {
    const w = srcCanvas.width;
    const h = srcCanvas.height;
    const out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    const octx = out.getContext("2d");
    octx.drawImage(srcCanvas, 0, 0);

    if (filter === "original") return out;

    const imgData = octx.getImageData(0, 0, w, h);
    const d = imgData.data;
    const factor = 1 + (strength / 100) * 1.4;

    if (filter === "gray") {
      for (let i = 0; i < d.length; i += 4) {
        let g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        g = (g - 128) * factor + 138;
        g = Math.max(0, Math.min(255, g));
        d[i] = d[i + 1] = d[i + 2] = g;
      }
      octx.putImageData(imgData, 0, 0);
      return out;
    }

    if (filter === "magic") {
      // Brighten paper & boost text/ink saturation & contrast
      const gain = 1.05 + (strength / 100) * 0.7;
      for (let i = 0; i < d.length; i += 4) {
        let r = d[i], g = d[i + 1], b = d[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum > 145) {
          // Push bright paper background toward crisp white
          const push = Math.min(1, (lum - 145) / 80) * (strength / 100) * 0.75;
          r = r + (255 - r) * push;
          g = g + (255 - g) * push;
          b = b + (255 - b) * push;
        } else {
          r = (r - 110) * gain + 100;
          g = (g - 110) * gain + 100;
          b = (b - 110) * gain + 100;
        }
        d[i] = Math.max(0, Math.min(255, r));
        d[i + 1] = Math.max(0, Math.min(255, g));
        d[i + 2] = Math.max(0, Math.min(255, b));
      }
      octx.putImageData(imgData, 0, 0);
      return out;
    }

    if (filter === "whiteboard") {
      // Brighten notebook/whiteboard background cleanly while keeping colored marker ink vivid
      const lift = 0.55 + (strength / 100) * 0.4;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum > 138 && sat < 0.22) {
          d[i] = Math.min(255, Math.round(r + (255 - r) * lift));
          d[i + 1] = Math.min(255, Math.round(g + (255 - g) * lift));
          d[i + 2] = Math.min(255, Math.round(b + (255 - b) * lift));
        } else {
          d[i] = Math.max(0, Math.min(255, Math.round((r - 120) * 1.35 + 115)));
          d[i + 1] = Math.max(0, Math.min(255, Math.round((g - 120) * 1.35 + 115)));
          d[i + 2] = Math.max(0, Math.min(255, Math.round((b - 120) * 1.35 + 115)));
        }
      }
      octx.putImageData(imgData, 0, 0);
      return out;
    }

    if (filter === "bw") {
      // Adaptive integral-image local threshold (removes uneven lighting/shadows)
      const n = w * h;
      const gray = new Float32Array(n);
      for (let i = 0, p = 0; i < d.length; i += 4, p++) {
        gray[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      }
      const integral = new Float64Array(n);
      for (let y = 0; y < h; y++) {
        let rowSum = 0;
        for (let x = 0; x < w; x++) {
          const idx = y * w + x;
          rowSum += gray[idx];
          integral[idx] = rowSum + (y > 0 ? integral[(y - 1) * w + x] : 0);
        }
      }
      const s = Math.max(12, Math.round(Math.min(w, h) / 22));
      const tBias = 0.08 + (100 - strength) * 0.0018; // higher strength -> darker/crisper ink
      for (let y = 0; y < h; y++) {
        const y1 = Math.max(0, y - s);
        const y2 = Math.min(h - 1, y + s);
        for (let x = 0; x < w; x++) {
          const x1 = Math.max(0, x - s);
          const x2 = Math.min(w - 1, x + s);
          const count = (x2 - x1 + 1) * (y2 - y1 + 1);
          const sum =
            integral[y2 * w + x2] -
            (y1 > 0 ? integral[(y1 - 1) * w + x2] : 0) -
            (x1 > 0 ? integral[y2 * w + (x1 - 1)] : 0) +
            (y1 > 0 && x1 > 0 ? integral[(y1 - 1) * w + (x1 - 1)] : 0);
          const mean = sum / count;
          const idx = y * w + x;
          const val = gray[idx] < mean * (1 - tBias) ? 15 : 255;
          const di = idx * 4;
          d[di] = d[di + 1] = d[di + 2] = val;
        }
      }
      octx.putImageData(imgData, 0, 0);
      return out;
    }

    return out;
  }

  function renderActivePage() {
    if (activeIdx < 0) return;
    const p = pages[activeIdx];
    const filtered = applyScanFilterToCanvas(p.rawCanvas, p.filter, p.strength);
    canvas.width = filtered.width;
    canvas.height = filtered.height;
    ctx.drawImage(filtered, 0, 0);

    // Update thumbnail
    const thumbC = document.createElement("canvas");
    const scale = Math.min(1, 100 / filtered.width);
    thumbC.width = Math.max(1, Math.round(filtered.width * scale));
    thumbC.height = Math.max(1, Math.round(filtered.height * scale));
    thumbC.getContext("2d").drawImage(filtered, 0, 0, thumbC.width, thumbC.height);
    p.thumbUrl = thumbC.toDataURL("image/jpeg", 0.75);

    metaInfo.textContent = `${p.name} • ${filtered.width}×${filtered.height} px • Filter: ${p.filter.toUpperCase()}`;
    if (quadActive) updateQuadDom();
    renderQueue();
  }

  function syncFilterButtons(activeFilter) {
    filterBtns.forEach((b) => b.classList.toggle("active", b.dataset.scfilter === activeFilter));
  }

  filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (activeIdx < 0) return;
      pages[activeIdx].filter = btn.dataset.scfilter;
      syncFilterButtons(pages[activeIdx].filter);
      renderActivePage();
    });
  });

  strengthInput.addEventListener("input", () => {
    strengthVal.textContent = `${strengthInput.value}%`;
    if (activeIdx >= 0) {
      pages[activeIdx].strength = Number(strengthInput.value);
      renderActivePage();
    }
  });

  function rotateActive(dir) {
    if (activeIdx < 0) return;
    const p = pages[activeIdx];
    const tmp = document.createElement("canvas");
    tmp.width = p.rawCanvas.height;
    tmp.height = p.rawCanvas.width;
    const tctx = tmp.getContext("2d");
    tctx.translate(tmp.width / 2, tmp.height / 2);
    tctx.rotate((dir * Math.PI) / 2);
    tctx.drawImage(p.rawCanvas, -p.rawCanvas.width / 2, -p.rawCanvas.height / 2);
    p.rawCanvas = tmp;
    renderActivePage();
  }
  rotLeftBtn.addEventListener("click", () => rotateActive(-1));
  rotRightBtn.addEventListener("click", () => rotateActive(1));

  // --- 5. 4-Corner Perspective Straightener (Homography Warp) ---
  function getCanvasDisplayBox() {
    const cr = canvas.getBoundingClientRect();
    const pr = canvasContainer.getBoundingClientRect();
    return {
      left: cr.left - pr.left,
      top: cr.top - pr.top,
      width: cr.width,
      height: cr.height,
    };
  }

  function updateQuadDom() {
    if (!quadActive) return;
    const r = getCanvasDisplayBox();
    const ptsPx = quadPts.map((pt) => ({
      x: r.left + pt.x * r.width,
      y: r.top + pt.y * r.height,
    }));
    quadPoly.setAttribute("points", ptsPx.map((p) => `${p.x},${p.y}`).join(" "));
    handleEls.forEach((el, idx) => {
      el.style.left = `${ptsPx[idx].x}px`;
      el.style.top = `${ptsPx[idx].y}px`;
    });
  }

  function startQuadMode() {
    if (activeIdx < 0) return;
    quadActive = true;
    quadPts = [
      { x: 0.08, y: 0.08 },
      { x: 0.92, y: 0.08 },
      { x: 0.92, y: 0.92 },
      { x: 0.08, y: 0.92 },
    ];
    quadSvg.classList.remove("hidden");
    handlesLayer.classList.remove("hidden");
    toggleQuadBtn.textContent = "✕ Cancel Corners";
    flattenBtn.disabled = false;
    updateQuadDom();
  }

  function stopQuadMode() {
    quadActive = false;
    quadSvg.classList.add("hidden");
    handlesLayer.classList.add("hidden");
    toggleQuadBtn.textContent = "📐 Edit 4 Corners";
    flattenBtn.disabled = true;
  }

  toggleQuadBtn.addEventListener("click", () => {
    if (quadActive) stopQuadMode();
    else startQuadMode();
  });

  function detectPaperQuad(srcCanvas) {
    const targetW = 160;
    const scale = Math.min(1, targetW / srcCanvas.width);
    const w = Math.max(24, Math.round(srcCanvas.width * scale));
    const h = Math.max(24, Math.round(srcCanvas.height * scale));
    const tmp = document.createElement("canvas");
    tmp.width = w;
    tmp.height = h;
    const tctx = tmp.getContext("2d");
    tctx.drawImage(srcCanvas, 0, 0, w, h);
    const data = tctx.getImageData(0, 0, w, h).data;

    const lumAt = (x, y) => {
      const idx = (y * w + x) * 4;
      return 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    };

    // Sample center 40% brightness vs border brightness
    let centerSum = 0, centerCnt = 0;
    for (let y = Math.floor(h * 0.3); y < Math.floor(h * 0.7); y++) {
      for (let x = Math.floor(w * 0.3); x < Math.floor(w * 0.7); x++) {
        centerSum += lumAt(x, y);
        centerCnt++;
      }
    }
    const centerMean = centerSum / Math.max(1, centerCnt);
    const thresh = Math.max(95, centerMean * 0.78);

    const bestPts = [
      { x: 0.08, y: 0.08, score: Infinity },
      { x: 0.92, y: 0.08, score: Infinity },
      { x: 0.92, y: 0.92, score: Infinity },
      { x: 0.08, y: 0.92, score: Infinity },
    ];

    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const l = lumAt(x, y);
        if (l < thresh) continue;
        const grad =
          Math.abs(l - lumAt(x - 1, y)) +
          Math.abs(l - lumAt(x + 1, y)) +
          Math.abs(l - lumAt(x, y - 1)) +
          Math.abs(l - lumAt(x, y + 1));
        if (grad < 28) continue;

        const nx = x / w, ny = y / h;
        const corners = [
          nx * nx + ny * ny,
          (1 - nx) * (1 - nx) + ny * ny,
          (1 - nx) * (1 - nx) + (1 - ny) * (1 - ny),
          nx * nx + (1 - ny) * (1 - ny),
        ];
        for (let c = 0; c < 4; c++) {
          if (corners[c] < bestPts[c].score) {
            bestPts[c] = { x: nx, y: ny, score: corners[c] };
          }
        }
      }
    }
    return bestPts.map((p) => ({
      x: Math.max(0.02, Math.min(0.98, p.x)),
      y: Math.max(0.02, Math.min(0.98, p.y)),
    }));
  }

  if (autoEdgeBtn) {
    autoEdgeBtn.addEventListener("click", () => {
      if (activeIdx < 0) return;
      if (!quadActive) startQuadMode();
      quadPts = detectPaperQuad(pages[activeIdx].rawCanvas);
      updateQuadDom();
      showToast("Auto-detected paper corners! Adjust if needed & click Flatten.", "info");
    });
  }

  let draggingCorner = -1;
  handlesLayer.addEventListener("pointerdown", (e) => {
    const h = e.target.closest(".quad-handle");
    if (!h) return;
    e.preventDefault();
    draggingCorner = Number(h.dataset.corner);
    h.setPointerCapture(e.pointerId);
  });

  window.addEventListener("pointermove", (e) => {
    if (draggingCorner < 0 || !quadActive) return;
    const r = getCanvasDisplayBox();
    const pr = canvasContainer.getBoundingClientRect();
    const nx = (e.clientX - pr.left - r.left) / r.width;
    const ny = (e.clientY - pr.top - r.top) / r.height;
    quadPts[draggingCorner] = {
      x: Math.max(0, Math.min(1, nx)),
      y: Math.max(0, Math.min(1, ny)),
    };
    updateQuadDom();
  });

  window.addEventListener("pointerup", () => {
    draggingCorner = -1;
  });
  window.addEventListener("resize", updateQuadDom);

  // Solve 8x8 linear system for Homography mapping dst -> src
  function solveHomography(srcPts, dstPts) {
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
      const sx = srcPts[i].x, sy = srcPts[i].y;
      const dx = dstPts[i].x, dy = dstPts[i].y;
      A.push([dx, dy, 1, 0, 0, 0, -sx * dx, -sx * dy]);
      b.push(sx);
      A.push([0, 0, 0, dx, dy, 1, -sy * dx, -sy * dy]);
      b.push(sy);
    }
    // Gaussian elimination
    const n = 8;
    for (let i = 0; i < n; i++) {
      let maxRow = i;
      for (let r = i + 1; r < n; r++) {
        if (Math.abs(A[r][i]) > Math.abs(A[maxRow][i])) maxRow = r;
      }
      [A[i], A[maxRow]] = [A[maxRow], A[i]];
      [b[i], b[maxRow]] = [b[maxRow], b[i]];
      const pivot = A[i][i] || 1e-12;
      for (let c = i; c < n; c++) A[i][c] /= pivot;
      b[i] /= pivot;
      for (let r = 0; r < n; r++) {
        if (r === i) continue;
        const f = A[r][i];
        for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
        b[r] -= f * b[i];
      }
    }
    return [b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], 1];
  }

  flattenBtn.addEventListener("click", () => {
    if (activeIdx < 0 || !quadActive) return;
    setBusy(true, "Straightening document perspective...");
    setTimeout(() => {
      try {
        const p = pages[activeIdx];
        const sw = p.rawCanvas.width;
        const sh = p.rawCanvas.height;
        const srcPts = quadPts.map((pt) => ({ x: pt.x * sw, y: pt.y * sh }));

        const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
        const outW = Math.max(100, Math.round(Math.max(dist(srcPts[0], srcPts[1]), dist(srcPts[3], srcPts[2]))));
        const outH = Math.max(100, Math.round(Math.max(dist(srcPts[0], srcPts[3]), dist(srcPts[1], srcPts[2]))));

        const dstPts = [
          { x: 0, y: 0 },
          { x: outW - 1, y: 0 },
          { x: outW - 1, y: outH - 1 },
          { x: 0, y: outH - 1 },
        ];
        const H = solveHomography(srcPts, dstPts);

        const srcData = p.rawCanvas.getContext("2d").getImageData(0, 0, sw, sh).data;
        const outC = document.createElement("canvas");
        outC.width = outW;
        outC.height = outH;
        const outCtx = outC.getContext("2d");
        const outImg = outCtx.createImageData(outW, outH);
        const dst = outImg.data;

        for (let y = 0; y < outH; y++) {
          for (let x = 0; x < outW; x++) {
            const denom = H[6] * x + H[7] * y + H[8];
            const sx = (H[0] * x + H[1] * y + H[2]) / denom;
            const sy = (H[3] * x + H[4] * y + H[5]) / denom;
            const di = (y * outW + x) * 4;
            if (sx >= 0 && sx < sw - 1 && sy >= 0 && sy < sh - 1) {
              const x0 = sx | 0, y0 = sy | 0;
              const fx = sx - x0, fy = sy - y0;
              const i00 = (y0 * sw + x0) * 4;
              const i10 = i00 + 4;
              const i01 = i00 + sw * 4;
              const i11 = i01 + 4;
              for (let ch = 0; ch < 3; ch++) {
                const top = srcData[i00 + ch] * (1 - fx) + srcData[i10 + ch] * fx;
                const bot = srcData[i01 + ch] * (1 - fx) + srcData[i11 + ch] * fx;
                dst[di + ch] = (top * (1 - fy) + bot * fy) | 0;
              }
              dst[di + 3] = 255;
            } else {
              dst[di] = dst[di + 1] = dst[di + 2] = 255;
              dst[di + 3] = 255;
            }
          }
        }
        outCtx.putImageData(outImg, 0, 0);
        p.rawCanvas = outC;
        stopQuadMode();
        renderActivePage();
        showToast(`Straightened to ${outW}×${outH} px`, "success");
      } catch (err) {
        showToast(`Flatten failed: ${err.message}`, "error");
      } finally {
        setBusy(false);
      }
    }, 20);
  });

  // --- 6. Multi-Page Scan Queue & Exports ---
  function renderQueue() {
    pageCountNum.textContent = String(pages.length);
    queueBadge.textContent = `${pages.length} page(s) in PDF queue`;
    if (!pages.length) {
      queueListEl.innerHTML = `<div class="hint">Add pages to build a multi-page scanned PDF.</div>`;
      return;
    }
    queueListEl.innerHTML = pages
      .map(
        (p, idx) => `
        <div class="scan-q-item ${idx === activeIdx ? "active" : ""}" data-qidx="${idx}">
          <img class="scan-q-thumb" src="${p.thumbUrl || ""}" alt="" />
          <div class="queue-info">
            <strong>Page ${idx + 1}: ${escapeHtml(p.name)}</strong>
            <small>${p.rawCanvas.width}×${p.rawCanvas.height} • ${p.filter}</small>
          </div>
          <button class="btn btn-ghost btn-sm" data-qdel="${idx}" type="button" title="Remove">✕</button>
        </div>`
      )
      .join("");
  }

  queueListEl.addEventListener("click", (e) => {
    const delBtn = e.target.closest("[data-qdel]");
    if (delBtn) {
      e.stopPropagation();
      const idx = Number(delBtn.dataset.qdel);
      pages.splice(idx, 1);
      if (pages.length === 0) selectPage(-1);
      else selectPage(Math.min(idx, pages.length - 1));
      return;
    }
    const item = e.target.closest("[data-qidx]");
    if (item) selectPage(Number(item.dataset.qidx));
  });

  async function buildScannedPdfBytes() {
    const { PDFDocument } = window.PDFLib;
    const pdfDoc = await PDFDocument.create();
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      const filtered = applyScanFilterToCanvas(p.rawCanvas, p.filter, p.strength);
      const blob = await new Promise((res) => filtered.toBlob(res, "image/jpeg", 0.92));
      const jpgBytes = new Uint8Array(await blob.arrayBuffer());
      const embedded = await pdfDoc.embedJpg(jpgBytes);
      const isLand = filtered.width > filtered.height;
      const pageW = isLand ? 841.89 : 595.28;
      const pageH = isLand ? 595.28 : 841.89;
      const margin = 16;
      const scale = Math.min((pageW - margin * 2) / filtered.width, (pageH - margin * 2) / filtered.height);
      const dw = filtered.width * scale;
      const dh = filtered.height * scale;
      const page = pdfDoc.addPage([pageW, pageH]);
      page.drawImage(embedded, {
        x: (pageW - dw) / 2,
        y: (pageH - dh) / 2,
        width: dw,
        height: dh,
      });
    }
    return pdfDoc.save();
  }

  savePdfBtn.addEventListener("click", async () => {
    if (!pages.length || !window.PDFLib) return;
    setBusy(true, "Creating scanned PDF...");
    try {
      const pdfBytes = await buildScannedPdfBytes();
      downloadBlob(new Blob([pdfBytes], { type: "application/pdf" }), "scanned-document.pdf");
      showToast(`Saved scanned-document.pdf (${formatBytes(pdfBytes.length)})`, "success");
    } catch (err) {
      showToast(`PDF save failed: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  });

  downloadImgBtn.addEventListener("click", () => {
    if (activeIdx < 0) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      downloadBlob(blob, `scan-page-${activeIdx + 1}.png`);
      showToast(`Saved scan-page-${activeIdx + 1}.png`, "success");
    }, "image/png");
  });

  sendEditorBtn.addEventListener("click", () => {
    if (activeIdx < 0 || !window.DocuApp.imageEditorLoadHook) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], `scan-page-${activeIdx + 1}.png`, { type: "image/png" });
      window.DocuApp.imageEditorLoadHook(file);
      switchTab("image-editor");
    }, "image/png");
  });

  sendPdfWordBtn.addEventListener("click", async () => {
    if (!pages.length || !window.DocuApp.pdfToWordLoadHook) return;
    setBusy(true, "Preparing scanned PDF for Word conversion...");
    try {
      const pdfBytes = await buildScannedPdfBytes();
      const file = new File([pdfBytes], "scanned-document.pdf", { type: "application/pdf" });
      await window.DocuApp.pdfToWordLoadHook(file);
      switchTab("pdf-to-word");
    } finally {
      setBusy(false);
    }
  });

  if (sendPdfToolsBtn) {
    sendPdfToolsBtn.addEventListener("click", async () => {
      if (!pages.length || !window.DocuApp.pdfToolsLoadHook) return;
      setBusy(true, "Opening scanned PDF in PDF Power Toolkit...");
      try {
        const pdfBytes = await buildScannedPdfBytes();
        const file = new File([pdfBytes], "scanned-document.pdf", { type: "application/pdf" });
        await window.DocuApp.pdfToolsLoadHook(file);
        switchTab("pdf-tools");
      } finally {
        setBusy(false);
      }
    });
  }

  // --- 7. OCR (Printed + Handwritten Text -> Select Word or Excel) ---
  ocrTextEl.addEventListener("input", () => {
    ocrTextEdited = true;
    const hasTxt = ocrTextEl.value.trim().length > 0;
    ocrCopyBtn.disabled = !hasTxt;
    ocrWordBtn.disabled = !hasTxt;
    ocrExcelBtn.disabled = !hasTxt;
  });

  runOcrBtn.addEventListener("click", async () => {
    if (activeIdx < 0) return;
    const choice = ocrEngineSel.value;
    setBusy(true, "Reading text & handwriting from page...");
    try {
      const dataUrl = canvas.toDataURL("image/png");
      let extractedText = "";
      let words = [];
      let engineUsed = "";

      if (choice === "win" && isLocalServer) {
        const r = await fetch("/api/ocr", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dataUrl }),
        });
        const res = await r.json();
        if (res.ok) {
          extractedText = res.text || "";
          words = res.words || [];
          engineUsed = res.engine || "Windows OCR";
        } else {
          throw new Error(res.error || "Windows OCR failed");
        }
      } else {
        if (!window.Tesseract) throw new Error("Tesseract OCR library not loaded.");
        const lang = choice === "tess-hin" ? "eng+hin" : "eng";
        const result = await window.Tesseract.recognize(dataUrl, lang, {
          logger: (m) => {
            if (m.status) setBusy(true, `OCR (${lang}): ${m.status} ${Math.round((m.progress || 0) * 100)}%`);
          },
        });
        extractedText = (result.data && result.data.text) || "";
        if (result.data && Array.isArray(result.data.words)) {
          words = result.data.words
            .filter((w) => w.text && w.text.trim())
            .map((w) => ({
              text: w.text.trim(),
              x: w.bbox.x0,
              y: w.bbox.y0,
              w: w.bbox.x1 - w.bbox.x0,
              h: w.bbox.y1 - w.bbox.y0,
            }));
        }
        engineUsed = `Tesseract (${lang})`;
      }

      ocrTextEl.value = extractedText.trim();
      lastOcrWords = words;
      ocrTextEdited = false;
      const hasTxt = ocrTextEl.value.length > 0;
      ocrCopyBtn.disabled = !hasTxt;
      ocrWordBtn.disabled = !hasTxt;
      ocrExcelBtn.disabled = !hasTxt;
      ocrMetaEl.textContent = hasTxt
        ? `✅ Read via ${engineUsed} (${words.length} words). Check text & select Word or Excel!`
        : `⚠️ Koi text detect nahi hua — 'B&W Document' ya 'Magic Color' filter lagakar phir try karein.`;
      showToast(hasTxt ? "Text extracted! Select Word or Excel below." : "No readable text found.", hasTxt ? "success" : "info");
    } catch (err) {
      console.error(err);
      showToast(`OCR failed: ${err.message}`, "error", 4500);
    } finally {
      setBusy(false);
    }
  });

  ocrCopyBtn.addEventListener("click", async () => {
    if (!ocrTextEl.value.trim()) return;
    try {
      await navigator.clipboard.writeText(ocrTextEl.value);
      showToast("Copied text to clipboard!", "success");
    } catch {
      ocrTextEl.select();
      document.execCommand("copy");
      showToast("Copied text!", "success");
    }
  });

  // Export OCR Text -> Word (.docx)
  ocrWordBtn.addEventListener("click", async () => {
    const txt = ocrTextEl.value.trim();
    if (!txt || !window.docx) return;
    setBusy(true, "Creating Word (.docx) from scanned text...");
    try {
      const { Document, Packer, Paragraph, TextRun } = window.docx;
      const lines = txt.split(/\r?\n/);
      const children = lines.map(
        (line) =>
          new Paragraph({
            spacing: { after: 100 },
            children: [new TextRun({ text: line, size: 24 })],
          })
      );
      const doc = new Document({ sections: [{ properties: {}, children }] });
      const blob = await Packer.toBlob(doc);
      downloadBlob(blob, "scanned-notes.docx");
      showToast("Saved scanned-notes.docx!", "success");
    } catch (err) {
      showToast(`Word export failed: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  });

  // Export OCR Words/Text -> Excel (.xlsx)
  function wordsToMatrix(words) {
    if (!words.length) return [];
    const sorted = [...words].sort((a, b) => a.y - b.y || a.x - b.x);
    const rows = [];
    for (const w of sorted) {
      const tol = Math.max(8, (w.h || 18) * 0.55);
      let row = rows.find((r) => Math.abs(r.y - w.y) <= tol);
      if (!row) {
        row = { y: w.y, items: [] };
        rows.push(row);
      }
      row.items.push(w);
    }
    const tokenizedRows = rows.map((r) => {
      r.items.sort((a, b) => a.x - b.x);
      const cells = [];
      let cur = null;
      for (const it of r.items) {
        if (!cur) {
          cur = { x: it.x, endX: it.x + it.w, text: it.text };
        } else {
          const gap = it.x - cur.endX;
          if (gap < Math.max(22, (it.h || 18) * 1.1)) {
            cur.text += " " + it.text;
            cur.endX = Math.max(cur.endX, it.x + it.w);
          } else {
            cells.push(cur);
            cur = { x: it.x, endX: it.x + it.w, text: it.text };
          }
        }
      }
      if (cur) cells.push(cur);
      return cells;
    });

    const allX = tokenizedRows.flatMap((r) => r.map((c) => c.x)).sort((a, b) => a - b);
    const anchors = [];
    for (const x of allX) {
      const match = anchors.find((a) => Math.abs(a.mean - x) <= 35);
      if (!match) anchors.push({ sum: x, count: 1, mean: x });
      else {
        match.sum += x;
        match.count += 1;
        match.mean = match.sum / match.count;
      }
    }
    anchors.sort((a, b) => a.mean - b.mean);

    return tokenizedRows.map((r) => {
      const rowArr = new Array(anchors.length).fill("");
      for (const c of r) {
        let best = 0, bestD = Infinity;
        anchors.forEach((a, i) => {
          const d = Math.abs(a.mean - c.x);
          if (d < bestD) { bestD = d; best = i; }
        });
        rowArr[best] = rowArr[best] ? `${rowArr[best]} ${c.text}` : c.text;
      }
      return rowArr;
    });
  }

  ocrExcelBtn.addEventListener("click", () => {
    const txt = ocrTextEl.value.trim();
    if (!txt || !window.XLSX) return;
    try {
      let matrix;
      if (!ocrTextEdited && lastOcrWords.length > 0) {
        matrix = wordsToMatrix(lastOcrWords);
      } else {
        matrix = txt
          .split(/\r?\n/)
          .filter((l) => l.trim().length > 0)
          .map((l) => l.split(/\t|\s{2,}|\||,/).map((c) => c.trim()));
      }
      const wb = window.XLSX.utils.book_new();
      const ws = window.XLSX.utils.aoa_to_sheet(matrix.length ? matrix : [[txt]]);
      window.XLSX.utils.book_append_sheet(wb, ws, "Scanned_Data");
      window.XLSX.writeFile(wb, "scanned-table.xlsx");
      showToast("Saved scanned-table.xlsx!", "success");
    } catch (err) {
      showToast(`Excel export failed: ${err.message}`, "error");
    }
  });
})();
