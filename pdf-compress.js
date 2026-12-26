// PDF Compressor tab. Load AFTER pdf.js (uses PDFLib and pdfjsLib from the page).
const { PDFDocument, PDFName, PDFRawStream, PDFRef } = PDFLib;
const $ = (id) => document.getElementById(id);

// ---------- Markup ----------
$('tabPdfToImg').insertAdjacentHTML('afterend',
    '<button class="mode-tab" id="tabCompress">Compress PDF</button>');

const level = (value, title, note, checked = '') => `
    <label class="level-card">
        <input type="radio" name="level" value="${value}" ${checked}>
        <strong>${title}</strong><span>${note}</span>
    </label>`;

$('sectionPdfToImg').insertAdjacentHTML('afterend', `
<div id="sectionCompress" style="display:none">
    <div class="upload-zone" id="cDrop" tabindex="0" role="button">
        <input type="file" id="cInput" accept="application/pdf,.pdf" hidden>
        <div class="upload-icon-wrapper">
            <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
                <path d="M12 10v3.5M10 11.8l2 1.9 2-1.9M12 19v-3.5M10 17.2l2-1.9 2 1.9"></path>
            </svg>
        </div>
        <h3 class="upload-text">Drag & drop a PDF to compress</h3>
        <p class="upload-subtext">or <span class="browse-link">browse files</span> from your computer</p>
        <div class="upload-meta"><span>3 compression levels</span><span>•</span><span>Grayscale option</span><span>•</span><span>Your file stays on this device</span></div>
    </div>

    <div class="controls-card" id="cCard" style="display:none">
        <div class="selected-file-info">
            <div class="file-name-wrap"><span class="file-name" id="cName"></span></div>
            <span class="file-dims" id="cSize"></span>
        </div>
        <span class="section-micro-label">Compression level</span>
        <div class="level-grid">
            ${level('light', 'Light', 'Best quality. Text stays selectable.')}
            ${level('medium', 'Recommended', 'Smaller photos. Text stays selectable.', 'checked')}
            ${level('max', 'Maximum', 'Best for scans. Pages become images, so text and links are lost.')}
        </div>
        <label class="check-row"><input type="checkbox" id="cGray"> Grayscale (photos only, or whole pages on Maximum)</label>
        <label class="check-row"><input type="checkbox" id="cStrip"> Remove document metadata</label>
        <div class="form-group">
            <label for="cOutName">Output file name</label>
            <input class="input" id="cOutName" type="text">
        </div>
        <div class="c-result" id="cResult" aria-live="polite"></div>
        <div class="controls-footer">
            <button class="action-btn secondary-btn" id="cReset">Choose another PDF</button>
            <button class="action-btn secondary-btn" id="cRun">Compress PDF</button>
            <button class="action-btn primary-btn" id="cDownload" style="display:none">Download PDF</button>
        </div>
    </div>
</div>`);

// ---------- Tabs ----------
const tabs = [$('tabImgToPdf'), $('tabPdfToImg'), $('tabCompress')];
const sections = [$('sectionImgToPdf'), $('sectionPdfToImg'), $('sectionCompress')];
tabs.forEach((tab, i) => tab.addEventListener('click', () => {
    tabs.forEach((t, n) => t.classList.toggle('active', n === i));
    sections.forEach((s, n) => { s.style.display = n === i ? 'block' : 'none'; });
}));

// ---------- File handling ----------
let file = null;
let resultUrl = null;

const fmt = (b) => b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(2)} MB`;

function clearResult() {
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = null;
    $('cResult').textContent = '';
    $('cDownload').style.display = 'none';
}

function setFile(f) {
    if (!f) return;
    if (f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) return alert('Please select a PDF file.');
    clearResult();
    file = f;
    $('cName').textContent = f.name;
    $('cSize').textContent = fmt(f.size);
    $('cOutName').value = f.name.replace(/\.pdf$/i, '') + '-compressed';
    $('cDrop').style.display = 'none';
    $('cCard').style.display = 'block';
}

function onDrop(zone, handler) {
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach((name) =>
        zone.addEventListener(name, (e) => {
            e.preventDefault();
            zone.classList.toggle('dragging', name === 'dragenter' || name === 'dragover');
            if (name === 'drop' && e.dataTransfer.files[0]) handler(e.dataTransfer.files);
        }));
}

$('cDrop').addEventListener('click', () => $('cInput').click());
$('cDrop').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('cInput').click(); });
$('cInput').addEventListener('change', (e) => setFile(e.target.files[0]));
onDrop($('cDrop'), (files) => setFile(files[0]));

// Also makes drag & drop work on your "PDF to Images" box
onDrop($('pdfDropZone'), (files) => {
    $('pdfFileInput').files = files;
    $('pdfFileInput').dispatchEvent(new Event('change'));
});

$('cReset').addEventListener('click', () => {
    clearResult();
    file = null;
    $('cInput').value = '';
    $('cCard').style.display = 'none';
    $('cDrop').style.display = 'block';
});

// Old result no longer matches once a setting changes
$('cCard').addEventListener('change', (e) => { if (e.target.id !== 'cOutName') clearResult(); });

// ---------- Compression ----------
const toJpeg = (canvas, quality) => new Promise((resolve, reject) =>
    canvas.toBlob((b) => b ? b.arrayBuffer().then((a) => resolve(new Uint8Array(a)), reject)
        : reject(new Error('Could not encode an image.')), 'image/jpeg', quality));

function makeGray(ctx, w, h) {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
        d[i] = d[i + 1] = d[i + 2] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    }
    ctx.putImageData(img, 0, 0);
}

// Only plain RGB JPEGs are touched; CMYK, masks and other formats are left as they are
function isSafeJpeg(doc, obj) {
    if (!(obj instanceof PDFRawStream)) return false;
    const d = obj.dict;
    const get = (k) => d.lookup(PDFName.of(k));
    if (String(get('Subtype')) !== '/Image') return false;
    if (!['/DCTDecode', '[ /DCTDecode ]'].includes(String(get('Filter')))) return false;
    if (get('Decode') || get('ImageMask') || get('Mask')) return false;
    const cs = get('ColorSpace');
    if (String(cs) === '/DeviceRGB') return true;
    if (cs && cs.size && String(cs.lookup(0)) === '/ICCBased') {
        return String(cs.lookup(1).dict.lookup(PDFName.of('N'))) === '3';
    }
    return false;
}

// Keeps text and vectors; re-encodes embedded photos in place
async function compressImages(bytes, { quality, maxSide, gray, strip }, progress) {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const images = doc.context.enumerateIndirectObjects().filter(([, o]) => isSafeJpeg(doc, o));

    for (let i = 0; i < images.length; i++) {
        progress(`Optimising image ${i + 1} of ${images.length}...`);
        const [ref, obj] = images[i];
        try {
            const bmp = await createImageBitmap(new Blob([obj.contents], { type: 'image/jpeg' }),
                { imageOrientation: 'none' });
            const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(bmp.width * scale));
            canvas.height = Math.max(1, Math.round(bmp.height * scale));
            const ctx = canvas.getContext('2d');
            ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
            bmp.close();
            if (gray) makeGray(ctx, canvas.width, canvas.height);
            const out = await toJpeg(canvas, quality);

            if (gray || out.length < obj.contents.length) {
                const set = (k, v) => obj.dict.set(PDFName.of(k), v);
                set('Width', doc.context.obj(canvas.width));
                set('Height', doc.context.obj(canvas.height));
                set('BitsPerComponent', doc.context.obj(8));
                set('ColorSpace', PDFName.of('DeviceRGB'));
                set('Filter', PDFName.of('DCTDecode'));
                obj.dict.delete(PDFName.of('DecodeParms'));
                doc.context.assign(ref, PDFRawStream.of(obj.dict, out));
            }
            canvas.width = canvas.height = 0;
        } catch (err) {
            console.warn('Image left unchanged:', err);
        }
    }

    if (strip) {
        const info = doc.context.trailerInfo.Info;
        if (info instanceof PDFRef) doc.context.delete(info);
        doc.context.trailerInfo.Info = undefined;
        const meta = doc.catalog.get(PDFName.of('Metadata'));
        if (meta instanceof PDFRef) doc.context.delete(meta);
        doc.catalog.delete(PDFName.of('Metadata'));
    }
    return doc.save({ useObjectStreams: true });
}

// Renders each page to a JPEG and builds a new PDF at the same page size
async function compressPages(bytes, { gray, strip }, progress) {
    const task = pdfjsLib.getDocument({ data: bytes });
    const src = await task.promise;
    const out = await PDFDocument.create();

    if (!strip) {
        const { info } = await src.getMetadata();
        if (info.Title) out.setTitle(info.Title);
        if (info.Author) out.setAuthor(info.Author);
        if (info.Subject) out.setSubject(info.Subject);
        if (info.Keywords) out.setKeywords([info.Keywords]);
    }

    for (let n = 1; n <= src.numPages; n++) {
        progress(`Compressing page ${n} of ${src.numPages}...`);
        const page = await src.getPage(n);
        const size = page.getViewport({ scale: 1 });
        const scale = Math.min(110 / 72, Math.sqrt(16000000 / (size.width * size.height)));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const ctx = canvas.getContext('2d');
        await page.render({ canvasContext: ctx, viewport, background: '#ffffff', intent: 'print' }).promise;
        if (gray) makeGray(ctx, canvas.width, canvas.height);
        const img = await out.embedJpg(await toJpeg(canvas, 0.5));
        out.addPage([size.width, size.height])
            .drawImage(img, { x: 0, y: 0, width: size.width, height: size.height });
        canvas.width = canvas.height = 0;
        page.cleanup();
    }
    await task.destroy();
    return out.save({ useObjectStreams: true });
}

$('cRun').addEventListener('click', async () => {
    if (!file) return;
    clearResult();
    const choice = document.querySelector('input[name="level"]:checked').value;
    const options = {
        quality: choice === 'light' ? 0.78 : 0.55,
        maxSide: choice === 'light' ? 2400 : 1500,
        gray: $('cGray').checked,
        strip: $('cStrip').checked
    };
    const progress = (text) => { $('loadingText').textContent = text; };
    $('loadingTitle').textContent = 'Compressing PDF...';
    progress('Reading file...');
    $('loadingOverlay').classList.remove('hidden');

    try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const output = await (choice === 'max' ? compressPages : compressImages)(bytes, options, progress);
        const before = file.size;
        const after = output.length;
        // A larger file is only worth offering if the person asked to change its content
        if (after >= before && !options.gray && !options.strip) {
            $('cResult').textContent = choice === 'max'
                ? 'This PDF is already well optimised. Keep your original file.'
                : 'No size saved at this level. Try Maximum, or keep your original.';
            return;
        }
        resultUrl = URL.createObjectURL(new Blob([output], { type: 'application/pdf' }));
        const change = Math.round(Math.abs(1 - after / before) * 100);
        $('cResult').textContent = `${fmt(before)} → ${fmt(after)} (${change}% ${after <= before ? 'smaller' : 'larger'})`;
        $('cDownload').style.display = '';
    } catch (err) {
        const locked = /encrypt|password/i.test(`${err.name} ${err.message}`);
        $('cResult').textContent = locked
            ? 'This PDF is protected. Remove the password first (if it opens without one, try Maximum).'
            : `Compression failed: ${err.message}`;
    } finally {
        $('loadingOverlay').classList.add('hidden');
    }
});

$('cDownload').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = resultUrl;
    a.download = `${$('cOutName').value.trim().replace(/\.pdf$/i, '') || 'compressed'}.pdf`;
    a.click();
});