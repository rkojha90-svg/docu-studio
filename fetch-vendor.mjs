import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const VENDOR_DIR = join(process.cwd(), "vendor");

const FILES = {
  "pdf-lib.min.js": "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js",
  "pdf.min.js": "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js",
  "pdf.worker.min.js": "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js",
  "xlsx.full.min.js": "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js",
  "mammoth.browser.min.js": "https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js",
  "docx.umd.js": "https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js",
  "jspdf.umd.min.js": "https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js",
  "jspdf.plugin.autotable.min.js": "https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js",
  "html2canvas.min.js": "https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js",
  "tesseract.min.js": "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js"
};

await mkdir(VENDOR_DIR, { recursive: true });

for (const [name, url] of Object.entries(FILES)) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${name}: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(join(VENDOR_DIR, name), buf);
  console.log(`Fetched ${name} (${buf.length} bytes)`);
}
