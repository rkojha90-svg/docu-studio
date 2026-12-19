/* Image to PDF Converter Module */
(function () {
  "use strict";

  const { setBusy, showToast, downloadBlob, formatBytes, wireDropzone, escapeHtml } = window.DocuApp;

  const fileInput = document.getElementById("i2pFileInput");
  const dropzone = document.getElementById("i2pDropzone");
  const listEl = document.getElementById("i2pList");
  const clearBtn = document.getElementById("i2pClearBtn");
  const convertBtn = document.getElementById("i2pConvertBtn");
  const toWordBtn = document.getElementById("i2pToWordBtn");

  const pageSizeSel = document.getElementById("i2pPageSize");
  const orientSel = document.getElementById("i2pOrientation");
  const marginSel = document.getElementById("i2pMargin");
  const qualityInput = document.getElementById("i2pQuality");
  const qualityVal = document.getElementById("i2pQualityVal");
  const outNameInput = document.getElementById("i2pOutName");
  const summaryEl = document.getElementById("i2pSummary");

  let items = []; // { id, name, size, url, width, height, rotation }
  let uid = 1;

  qualityInput.addEventListener("input", () => {
    qualityVal.textContent = `${qualityInput.value}%`;
  });

  function loadImageObj(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Invalid image"));
      img.src = url;
    });
  }

  async function addFiles(files) {
    const valid = files.filter((f) => f.type.startsWith("image/"));
    if (!valid.length) {
      showToast("Please select image files (PNG, JPG, WEBP, BMP).", "error");
      return;
    }
    for (const file of valid) {
      const url = URL.createObjectURL(file);
      try {
        const img = await loadImageObj(url);
        items.push({
          id: uid++,
          name: file.name,
          size: file.size,
          mime: file.type,
          url,
          width: img.width,
          height: img.height,
          rotation: 0,
        });
      } catch {
        URL.revokeObjectURL(url);
      }
    }
    renderQueue();
  }

  window.DocuApp.imageToPdfQueueHook = addFiles;

  fileInput.addEventListener("change", () => {
    if (fileInput.files.length) addFiles(Array.from(fileInput.files));
    fileInput.value = "";
  });
  wireDropzone(dropzone, addFiles);

  function renderQueue() {
    const hasItems = items.length > 0;
    dropzone.classList.toggle("hidden", hasItems);
    listEl.classList.toggle("hidden", !hasItems);
    clearBtn.disabled = !hasItems;
    convertBtn.disabled = !hasItems;
    if (toWordBtn) toWordBtn.disabled = !hasItems;

    if (!hasItems) {
      listEl.innerHTML = "";
      summaryEl.textContent = "No images added yet.";
      return;
    }

    summaryEl.textContent = `${items.length} image(s) queued — ${items.length} PDF page(s) will be generated.`;
    listEl.innerHTML = items
      .map((item, idx) => {
        const rotLabel = item.rotation ? ` • ${item.rotation}°` : "";
        return `
          <div class="queue-item" data-id="${item.id}">
            <img class="queue-thumb" src="${item.url}" alt="" style="transform: rotate(${item.rotation}deg);" />
            <div class="queue-info">
              <strong>${idx + 1}. ${escapeHtml(item.name)}</strong>
              <small>${item.width}×${item.height} px • ${formatBytes(item.size)}${rotLabel}</small>
            </div>
            <div class="queue-actions">
              <button class="btn btn-secondary btn-sm" data-act="up" ${idx === 0 ? "disabled" : ""} title="Move Up">↑</button>
              <button class="btn btn-secondary btn-sm" data-act="down" ${idx === items.length - 1 ? "disabled" : ""} title="Move Down">↓</button>
              <button class="btn btn-secondary btn-sm" data-act="rot" title="Rotate 90°">↻</button>
              <button class="btn btn-ghost btn-sm" data-act="del" title="Remove">✕</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  listEl.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const row = btn.closest(".queue-item");
    const id = Number(row.dataset.id);
    const idx = items.findIndex((x) => x.id === id);
    if (idx < 0) return;

    const act = btn.dataset.act;
    if (act === "up" && idx > 0) {
      [items[idx - 1], items[idx]] = [items[idx], items[idx - 1]];
    } else if (act === "down" && idx < items.length - 1) {
      [items[idx + 1], items[idx]] = [items[idx], items[idx + 1]];
    } else if (act === "rot") {
      items[idx].rotation = (items[idx].rotation + 90) % 360;
    } else if (act === "del") {
      URL.revokeObjectURL(items[idx].url);
      items.splice(idx, 1);
    }
    renderQueue();
  });

  clearBtn.addEventListener("click", () => {
    items.forEach((it) => URL.revokeObjectURL(it.url));
    items = [];
    renderQueue();
  });

  async function renderItemToBytes(item, quality) {
    const img = await loadImageObj(item.url);
    const swap = item.rotation === 90 || item.rotation === 270;
    const w = swap ? img.height : img.width;
    const h = swap ? img.width : img.height;

    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    const usePng = item.mime === "image/png" && quality >= 0.99;
    if (!usePng) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
    }
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate((item.rotation * Math.PI) / 180);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    ctx.restore();

    const outMime = usePng ? "image/png" : "image/jpeg";
    const blob = await new Promise((res) => c.toBlob(res, outMime, quality));
    const buf = await blob.arrayBuffer();
    return { bytes: new Uint8Array(buf), isPng: usePng, width: w, height: h };
  }

  convertBtn.addEventListener("click", async () => {
    if (!items.length || !window.PDFLib) return;
    setBusy(true, "Generating PDF from images...");
    try {
      const { PDFDocument } = window.PDFLib;
      const pdfDoc = await PDFDocument.create();
      const pageSize = pageSizeSel.value;
      const orient = orientSel.value;
      const margin = Number(marginSel.value) || 0;
      const quality = Number(qualityInput.value) / 100;

      const PAGE_DIMS = {
        a4: [595.28, 841.89],
        letter: [612, 792],
        legal: [612, 1008],
      };

      for (let i = 0; i < items.length; i++) {
        setBusy(true, `Processing image ${i + 1} of ${items.length}...`);
        const rendered = await renderItemToBytes(items[i], quality);
        const embedded = rendered.isPng
          ? await pdfDoc.embedPng(rendered.bytes)
          : await pdfDoc.embedJpg(rendered.bytes);

        let pageW, pageH;
        if (pageSize === "fit") {
          pageW = rendered.width + margin * 2;
          pageH = rendered.height + margin * 2;
        } else {
          const [bw, bh] = PAGE_DIMS[pageSize] || PAGE_DIMS.a4;
          const isImgLandscape = rendered.width > rendered.height;
          const useLandscape =
            orient === "landscape" || (orient === "auto" && isImgLandscape);
          pageW = useLandscape ? bh : bw;
          pageH = useLandscape ? bw : bh;
        }

        const page = pdfDoc.addPage([pageW, pageH]);
        const availW = Math.max(10, pageW - margin * 2);
        const availH = Math.max(10, pageH - margin * 2);
        const scale = Math.min(availW / rendered.width, availH / rendered.height);
        const drawW = rendered.width * scale;
        const drawH = rendered.height * scale;
        const x = (pageW - drawW) / 2;
        const y = (pageH - drawH) / 2;

        page.drawImage(embedded, { x, y, width: drawW, height: drawH });
      }

      const pdfBytes = await pdfDoc.save();
      let fname = (outNameInput.value || "images-combined.pdf").trim();
      if (!fname.toLowerCase().endsWith(".pdf")) fname += ".pdf";
      downloadBlob(new Blob([pdfBytes], { type: "application/pdf" }), fname);
      showToast(`Created ${fname} (${formatBytes(pdfBytes.length)})`, "success");
    } catch (err) {
      console.error(err);
      showToast(`PDF generation failed: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  });

  if (toWordBtn) {
    toWordBtn.addEventListener("click", async () => {
      if (!items.length || !window.docx) return;
      setBusy(true, "Creating Word (.docx) from images...", 0);
      try {
        const { Document, Packer, Paragraph, ImageRun, PageBreak } = window.docx;
        const quality = Number(qualityInput.value) / 100;
        const children = [];
        for (let i = 0; i < items.length; i++) {
          setBusy(true, `Adding image ${i + 1} of ${items.length}...`, Math.round(((i + 1) / items.length) * 100));
          const rendered = await renderItemToBytes(items[i], quality);
          const maxW = 580;
          const maxH = 780;
          const ratio = Math.min(1, maxW / rendered.width, maxH / rendered.height);
          children.push(
            new Paragraph({
              children: [
                new ImageRun({
                  data: rendered.bytes,
                  transformation: {
                    width: Math.max(40, Math.round(rendered.width * ratio)),
                    height: Math.max(40, Math.round(rendered.height * ratio)),
                  },
                }),
              ],
            })
          );
          if (i < items.length - 1) {
            children.push(new Paragraph({ children: [new PageBreak()] }));
          }
        }
        const doc = new Document({ sections: [{ properties: {}, children }] });
        const blob = await Packer.toBlob(doc);
        let fname = (outNameInput.value || "images-combined").trim().replace(/\.pdf$/i, "");
        if (!fname.toLowerCase().endsWith(".docx")) fname += ".docx";
        downloadBlob(blob, fname);
        showToast(`Created Word ${fname} (${formatBytes(blob.size)})`, "success");
      } catch (err) {
        console.error(err);
        showToast(`Image → Word failed: ${err.message}`, "error");
      } finally {
        setBusy(false);
      }
    });
  }
})();
