/**
 * Cliffhanger — Story Import & Project Builder
 * Upload PDF / DOCX / TXT → extract text → AI structure analysis → editable preview → create project.
 * Never invents story content. Uses existing AI Edge Function + project tables + project-files storage.
 */
(function () {
  'use strict';

  const MAX_BYTES = 20 * 1024 * 1024; // 20 MB
  const MAX_TEXT_CHARS = 180000;      // hard cap before chunking
  const CHUNK_CHARS = 11000;          // stay under AI long-input limit
  const ALLOWED = {
    'application/pdf': 'pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
    'text/plain': 'txt',
    'text/markdown': 'txt'
  };
  const EXT = { pdf: 'pdf', docx: 'docx', txt: 'txt', md: 'txt' };

  let state = {
    file: null,
    text: '',
    analysis: null,
    keepOriginal: true,
    step: 'upload', // upload | extracting | analysing | preview | creating | done
    error: null,
    progress: 0,
    cancel: false
  };

  function esc(s) {
    return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function toast(m) {
    if (typeof window.toast === 'function') return window.toast(m);
    const d = document.createElement('div');
    d.textContent = m;
    d.style.cssText = 'position:fixed;bottom:84px;right:22px;background:var(--acc,#D6A66B);color:#111;padding:10px 16px;border-radius:10px;z-index:9999;font-size:14px';
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 3200);
  }

  function setStep(step, progress, err) {
    state.step = step;
    if (progress != null) state.progress = progress;
    if (err !== undefined) state.error = err;
    renderImportView();
  }

  // ---------- file validation & text extraction ----------

  function validateFile(file) {
    if (!file) return 'Choose a file.';
    if (file.size > MAX_BYTES) return 'File is too large (max 20 MB).';
    if (file.size < 8) return 'File is empty.';
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const kind = ALLOWED[file.type] || EXT[ext];
    if (!kind) return 'Unsupported format. Use PDF, DOCX, or TXT.';
    return null;
  }

  async function extractText(file) {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const kind = ALLOWED[file.type] || EXT[ext];
    if (kind === 'txt') {
      const t = await file.text();
      if (!t.trim()) throw new Error('Document is empty.');
      return t;
    }
    if (kind === 'docx') {
      if (typeof mammoth === 'undefined') throw new Error('DOCX reader is not loaded. Refresh and try again.');
      const buf = await file.arrayBuffer();
      const r = await mammoth.extractRawText({ arrayBuffer: buf });
      const t = (r.value || '').trim();
      if (!t) throw new Error('No readable text in this Word document.');
      return t;
    }
    if (kind === 'pdf') {
      if (typeof pdfjsLib === 'undefined') throw new Error('PDF reader is not loaded. Refresh and try again.');
      // Match the CDN version loaded in index.html
      pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const buf = await file.arrayBuffer();
      let pdf;
      try {
        pdf = await pdfjsLib.getDocument({ data: buf, password: '' }).promise;
      } catch (e) {
        if (/password/i.test(String(e?.message || e))) throw new Error('This PDF is password-protected. Remove the password and try again.');
        throw new Error('Could not open this PDF. It may be corrupted.');
      }
      const parts = [];
      let emptyPages = 0;
      const total = pdf.numPages;
      for (let i = 1; i <= total; i++) {
        if (state.cancel) throw new Error('Cancelled.');
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        const line = content.items.map(it => it.str).join(' ').trim();
        if (!line) emptyPages++;
        else parts.push(line);
        state.progress = Math.round((i / total) * 35);
        if (i % 2 === 0) renderImportView();
      }
      let text = parts.join('\n\n').trim();

      // If almost no text, treat as scanned and run OCR
      if (!text || emptyPages > total * 0.7) {
        if (typeof Tesseract === 'undefined') {
          throw new Error('This looks like a scanned PDF. OCR library failed to load — refresh the page and try again, or upload a text-based PDF / DOCX / TXT.');
        }
        toast('Scanned PDF detected — running OCR (this can take a minute)…');
        const ocrParts = [];
        const maxOcrPages = Math.min(total, 25); // safety limit for browser OCR
        for (let i = 1; i <= maxOcrPages; i++) {
          if (state.cancel) throw new Error('Cancelled.');
          const page = await pdf.getPage(i);
          const viewport = page.getViewport({ scale: 1.8 });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const ctx = canvas.getContext('2d');
          await page.render({ canvasContext: ctx, viewport }).promise;
          state.progress = 35 + Math.round((i / maxOcrPages) * 40);
          renderImportView();
          try {
            const result = await Tesseract.recognize(canvas, 'eng', {
              logger: m => {
                if (m.status === 'recognizing text' && m.progress != null) {
                  // fine-grained progress inside page
                }
              }
            });
            const pageText = (result?.data?.text || '').trim();
            if (pageText) ocrParts.push(pageText);
          } catch (ocrErr) {
            console.warn('OCR page failed', i, ocrErr);
          }
          // free memory
          canvas.width = 0;
          canvas.height = 0;
        }
        text = ocrParts.join('\n\n').trim();
        if (!text) {
          throw new Error('OCR could not extract readable text from this scanned PDF. Try a clearer scan or a text-based document.');
        }
        if (total > maxOcrPages) {
          text += `\n\n[Note: OCR processed the first ${maxOcrPages} of ${total} pages for performance.]`;
        }
      }
      return text;
    }
    throw new Error('Unsupported file type.');
  }

  // ---------- AI analysis (chunked, grounded in document only) ----------

  function chunkText(text) {
    if (text.length <= CHUNK_CHARS) return [text];
    const chunks = [];
    let i = 0;
    while (i < text.length) {
      let end = Math.min(i + CHUNK_CHARS, text.length);
      if (end < text.length) {
        const soft = text.lastIndexOf('\n\n', end);
        if (soft > i + CHUNK_CHARS * 0.5) end = soft;
      }
      chunks.push(text.slice(i, end));
      i = end;
    }
    return chunks;
  }

  async function analyseWithAI(fullText) {
    if (typeof aiCall !== 'function') throw new Error('AI is not available. Sign in and ensure the AI Edge Function is deployed.');
    const text = fullText.length > MAX_TEXT_CHARS
      ? fullText.slice(0, MAX_TEXT_CHARS) + '\n\n[Document truncated for analysis — original full text is preserved for the project.]'
      : fullText;

    const chunks = chunkText(text);
    const partials = [];

    for (let c = 0; c < chunks.length; c++) {
      if (state.cancel) throw new Error('Cancelled.');
      state.progress = 45 + Math.round((c / chunks.length) * 45);
      renderImportView();

      const payload = {
        tool: 'import',
        mode: 'analyze',
        input: {
          text: chunks[c],
          prompt: chunks.length > 1
            ? `This is chunk ${c + 1} of ${chunks.length} of the same document. Extract only what is present in THIS chunk. Do not invent missing plot, characters, or endings. If a field is not in the text, omit it or use "Not found in document".`
            : 'Extract structured story information from the document. Do not invent any plot, character, scene, or ending that is not supported by the text. Missing fields: "Not found in document".'
        }
      };

      const data = await aiCall(payload);
      let parsed = data.json || data.result || data;
      if (typeof parsed === 'string') {
        try {
          const a = parsed.indexOf('{'), b = parsed.lastIndexOf('}');
          parsed = a >= 0 && b > a ? JSON.parse(parsed.slice(a, b + 1)) : null;
        } catch {
          parsed = null;
        }
      }
      if (!parsed || typeof parsed !== 'object') {
        // Fallback: minimal structure from raw text so the user can still import
        partials.push({
          project: {
            title: state.file?.name?.replace(/\.[^.]+$/, '') || 'Imported Story',
            type: 'Movie',
            synopsis: 'Not found in document',
            summary: chunks[c].slice(0, 2000)
          },
          characters: [],
          locations: [],
          episodes: [],
          chapters: [],
          scenes: [],
          structure: {},
          _raw_chunk: true
        });
      } else {
        partials.push(parsed);
      }
    }

    return mergeAnalyses(partials, fullText);
  }

  function mergeAnalyses(parts, originalText) {
    const out = {
      project: {
        title: '',
        subtitle: '',
        type: 'Movie',
        genre: '',
        logline: '',
        description: '',
        synopsis: '',
        summary: '',
        theme: '',
        setting: '',
        runtime: '',
        original_document: state.file?.name || ''
      },
      structure: {
        main_plot: '',
        beginning: '',
        middle: '',
        ending: '',
        climax: '',
        resolution: '',
        perspective: '',
        notes: ''
      },
      characters: [],
      locations: [],
      episodes: [],
      chapters: [],
      scenes: [],
      import_report: {
        source_chars: originalText.length,
        chunks: parts.length,
        warnings: []
      },
      extracted_text_preview: originalText.slice(0, 4000)
    };

    const charMap = new Map();
    const locMap = new Map();

    for (const p of parts) {
      if (p.project) {
        for (const k of Object.keys(out.project)) {
          if (p.project[k] && (!out.project[k] || out.project[k] === 'Not found in document')) {
            out.project[k] = String(p.project[k]).trim();
          }
        }
      }
      if (p.structure) {
        for (const k of Object.keys(out.structure)) {
          if (p.structure[k] && !out.structure[k]) out.structure[k] = String(p.structure[k]).trim();
        }
      }
      (p.characters || []).forEach(ch => {
        const name = (ch.name || '').trim();
        if (!name || /^not found/i.test(name)) return;
        const key = name.toLowerCase();
        if (!charMap.has(key)) charMap.set(key, { ...ch, name });
        else {
          const cur = charMap.get(key);
          for (const [k, v] of Object.entries(ch)) {
            if (v && (!cur[k] || cur[k] === 'Not found in document')) cur[k] = v;
          }
        }
      });
      (p.locations || []).forEach(loc => {
        const name = (loc.name || '').trim();
        if (!name) return;
        const key = name.toLowerCase();
        if (!locMap.has(key)) locMap.set(key, { ...loc, name });
      });
      if (Array.isArray(p.episodes)) out.episodes.push(...p.episodes);
      if (Array.isArray(p.chapters)) out.chapters.push(...p.chapters);
      if (Array.isArray(p.scenes)) out.scenes.push(...p.scenes);
    }

    out.characters = [...charMap.values()];
    out.locations = [...locMap.values()];

    if (!out.project.title || out.project.title === 'Not found in document') {
      out.project.title = (state.file?.name || 'Imported Story').replace(/\.[^.]+$/, '');
      out.import_report.warnings.push('Title not found in document — used file name.');
    }
    if (!out.project.summary && originalText) {
      out.project.summary = originalText.slice(0, 3000);
      out.import_report.warnings.push('Full synopsis not found — stored opening text as summary for editing.');
    }
    // Normalize type
    const t = (out.project.type || '').toLowerCase();
    if (/series|episode|tv|web/.test(t)) out.project.type = 'Web Series';
    else if (/novel|chapter|book/.test(t)) out.project.type = 'Movie'; // Novel stored as Movie + chapters in notes/docs until schema extends
    else if (/short/.test(t)) out.project.type = 'Movie';
    else out.project.type = out.project.type === 'Web Series' ? 'Web Series' : 'Movie';

    return out;
  }

  // ---------- project creation ----------

  async function createProjectFromAnalysis(analysis, originalText) {
    const sb = window.sb;
    if (!sb || !S.user) throw new Error('You must be signed in.');

    const p = analysis.project || {};
    const row = {
      title: (p.title || 'Imported Story').slice(0, 200),
      type: p.type === 'Web Series' ? 'Web Series' : 'Movie',
      description: (p.description || p.logline || '').slice(0, 2000) || null,
      genre: (p.genre || '').slice(0, 120) || null,
      logline: (p.logline || '').slice(0, 500) || null,
      synopsis: (p.synopsis || '').slice(0, 4000) || null,
      summary: (p.summary || analysis.structure?.main_plot || '').slice(0, 20000) || null,
      theme: (p.theme || '').slice(0, 500) || null,
      setting: (p.setting || analysis.locations?.map(l => l.name).join(', ') || '').slice(0, 2000) || null,
      runtime: (p.runtime || '').slice(0, 80) || null,
      status: 'Draft',
      writer: null
    };

    const { data: project, error: pe } = await sb.from('projects').insert(row).select().single();
    if (pe) throw new Error(pe.message || 'Could not create project.');

    // Characters
    for (const ch of analysis.characters || []) {
      if (!ch.name) continue;
      await sb.from('characters').insert({
        project_id: project.id,
        name: String(ch.name).slice(0, 120),
        personality: ch.personality || null,
        background: ch.background || null,
        appearance: ch.appearance || null,
        strengths: ch.strengths || null,
        weaknesses: ch.weaknesses || null,
        goals: [ch.goals, ch.motivation].filter(Boolean).join('\n') || null,
        fears: [ch.secrets, ch.fears].filter(Boolean).join('\n') || null,
        relationships: ch.relationships || null,
        introduction: ch.first_appearance || ch.role || null,
        arc_begin: ch.arc || null
      });
    }

    // Episodes (Web Series)
    const epIdByNum = {};
    if (project.type === 'Web Series') {
      const eps = (analysis.episodes || []).length
        ? analysis.episodes
        : [{ number: 1, title: 'Episode 1', description: analysis.structure?.beginning || '', storyline: analysis.structure?.main_plot || '' }];
      for (const ep of eps) {
        const { data: e } = await sb.from('episodes').insert({
          project_id: project.id,
          number: Number(ep.number) || 1,
          title: (ep.title || `Episode ${ep.number || 1}`).slice(0, 200),
          description: ep.synopsis || ep.description || null,
          storyline: ep.storyline || ep.cliffhanger || null,
          status: ep.status || 'Idea',
          notes: ep.notes || null
        }).select().single();
        if (e) epIdByNum[e.number] = e.id;
      }
    }

    // Scenes
    let sceneNum = 1;
    for (const sc of analysis.scenes || []) {
      await sb.from('scenes').insert({
        project_id: project.id,
        episode_id: sc.episode_number ? epIdByNum[sc.episode_number] || null : null,
        number: Number(sc.number) || sceneNum++,
        title: (sc.title || sc.heading || `Scene ${sceneNum}`).slice(0, 200),
        location: sc.location || null,
        int_ext: /ext/i.test(sc.int_ext || '') ? 'EXT' : (/int/i.test(sc.int_ext || '') ? 'INT' : null),
        time_of_day: sc.time_of_day || null,
        characters_involved: Array.isArray(sc.characters) ? sc.characters.join(', ') : (sc.characters || null),
        description: sc.heading || sc.description || null,
        action: sc.action || null,
        dialogue: sc.dialogue || null,
        status: 'Idea'
      });
    }

    // Chapters / structure notes + full extracted text as documents
    const structureNote = [
      analysis.structure?.main_plot && `Main plot:\n${analysis.structure.main_plot}`,
      analysis.structure?.beginning && `Beginning:\n${analysis.structure.beginning}`,
      analysis.structure?.middle && `Middle:\n${analysis.structure.middle}`,
      analysis.structure?.ending && `Ending:\n${analysis.structure.ending}`,
      analysis.structure?.climax && `Climax:\n${analysis.structure.climax}`,
      analysis.structure?.resolution && `Resolution:\n${analysis.structure.resolution}`,
      (analysis.chapters || []).length && 'Chapters:\n' + analysis.chapters.map(c => `${c.number || ''}. ${c.title || ''}\n${c.summary || ''}`).join('\n\n'),
      (analysis.locations || []).length && 'Locations:\n' + analysis.locations.map(l => `${l.name}: ${l.description || ''}`).join('\n')
    ].filter(Boolean).join('\n\n');

    if (structureNote) {
      await sb.from('notes').insert({
        project_id: project.id,
        title: 'Imported story structure',
        body: structureNote.slice(0, 50000),
        category: 'Story'
      });
    }

    // Main document with original extracted text (preserved)
    const docTitle = p.original_document || state.file?.name || 'Imported document';
    await sb.from('documents').insert({
      project_id: project.id,
      title: String(docTitle).slice(0, 200),
      content: originalText.slice(0, 500000),
      word_count: originalText.trim().split(/\s+/).filter(Boolean).length
    });

    // Optional: store original binary in project-files
    if (state.keepOriginal && state.file) {
      try {
        const path = `${S.user.id}/${project.id}/${crypto.randomUUID()}-${state.file.name.replace(/[^\w.\-]+/g, '_')}`;
        const { error: upErr } = await sb.storage.from('project-files').upload(path, state.file, {
          contentType: state.file.type || 'application/octet-stream',
          upsert: false
        });
        if (!upErr) {
          await sb.from('project_files').insert({
            project_id: project.id,
            name: state.file.name,
            path,
            size: state.file.size,
            mime: state.file.type || null
          });
        }
      } catch (e) {
        console.warn('Original file storage skipped', e);
      }
    }

    return project;
  }

  // ---------- UI ----------

  function renderImportView() {
    const root = document.getElementById('view');
    if (!root || S.view !== 'import') return;

    const err = state.error
      ? `<div class="imp-alert" role="alert">${esc(state.error)}</div>`
      : '';

    if (state.step === 'preview' && state.analysis) {
      root.innerHTML = previewHTML(state.analysis) + err;
      bindPreview();
      return;
    }

    if (state.step === 'extracting' || state.step === 'analysing' || state.step === 'creating') {
      const label =
        state.step === 'extracting' ? 'Extracting text from document…' :
        state.step === 'analysing' ? 'AI is analysing the story (no invention — grounded in your text)…' :
        'Creating project…';
      root.innerHTML = `
        <header class="ph"><h2>Import Story with AI</h2></header>
        <div class="imp-wrap">
          <div class="imp-card progress-card">
            <div class="imp-spin" aria-hidden="true"></div>
            <p class="imp-status">${esc(label)}</p>
            <div class="imp-bar"><div class="imp-bar-fill" style="width:${state.progress}%"></div></div>
            <p class="mut">${state.progress}%</p>
            <button class="btn ghost" id="imp-cancel">Cancel</button>
          </div>
          ${err}
        </div>`;
      document.getElementById('imp-cancel')?.addEventListener('click', () => {
        state.cancel = true;
        setStep('upload', 0, 'Cancelled.');
      });
      return;
    }

    // upload
    root.innerHTML = `
      <header class="ph">
        <div>
          <h2>Import Story with AI</h2>
          <p class="mut" style="margin:0">Upload a PDF, Word, or text file. Cliffhanger extracts the text and builds a structured project — without inventing plot or characters.</p>
        </div>
      </header>
      <div class="imp-wrap">
        <div class="imp-card" id="imp-drop" tabindex="0" role="button" aria-label="Drop story file here">
          <div class="imp-icon" aria-hidden="true">📄</div>
          <h3>Drop your story here</h3>
          <p class="mut">PDF · DOCX · TXT · up to 20 MB</p>
          <div class="row" style="justify-content:center;margin-top:14px">
            <button class="btn" id="imp-browse" type="button">Browse files</button>
          </div>
          <input type="file" id="imp-file" accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" hidden>
        </div>
        <div id="imp-file-meta" class="imp-meta hidden"></div>
        <label class="imp-check"><input type="checkbox" id="imp-keep" ${state.keepOriginal ? 'checked' : ''}> Keep original file in project (private Supabase storage)</label>
        <div class="row" style="margin-top:18px">
          <button class="btn lg" id="imp-start" disabled>Analyse with AI</button>
          <button class="btn ghost" data-go="dashboard">Cancel</button>
        </div>
        ${err}
        <div class="imp-notes card" style="margin-top:28px">
          <h3 style="margin-top:0">How it works</h3>
          <ol class="imp-ol">
            <li>Text is extracted in your browser (PDF.js / Mammoth). Scanned image-only PDFs are processed with OCR (Tesseract) automatically.</li>
            <li>The text is sent to Cliffhanger’s secure AI Edge Function. Analysis is limited to what the document actually contains.</li>
            <li>You review and edit the preview, then confirm. A normal Cliffhanger project is created — fully editable.</li>
          </ol>
        </div>
      </div>`;

    const drop = document.getElementById('imp-drop');
    const input = document.getElementById('imp-file');
    const browse = document.getElementById('imp-browse');
    const start = document.getElementById('imp-start');
    const keep = document.getElementById('imp-keep');

    browse.onclick = e => { e.stopPropagation(); input.click(); };
    drop.onclick = () => input.click();
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('drag'); };
    drop.ondragleave = () => drop.classList.remove('drag');
    drop.ondrop = e => {
      e.preventDefault();
      drop.classList.remove('drag');
      if (e.dataTransfer.files?.[0]) onFileChosen(e.dataTransfer.files[0]);
    };
    input.onchange = () => { if (input.files?.[0]) onFileChosen(input.files[0]); };
    keep.onchange = () => { state.keepOriginal = keep.checked; };
    start.onclick = () => beginPipeline();
    document.querySelector('[data-go="dashboard"]')?.addEventListener('click', () => go('dashboard'));
  }

  function onFileChosen(file) {
    const msg = validateFile(file);
    state.error = msg;
    state.file = msg ? null : file;
    state.analysis = null;
    state.text = '';
    const meta = document.getElementById('imp-file-meta');
    const start = document.getElementById('imp-start');
    if (msg) {
      meta?.classList.add('hidden');
      if (start) start.disabled = true;
      setStep('upload', 0, msg);
      return;
    }
    if (meta) {
      meta.classList.remove('hidden');
      meta.innerHTML = `
        <div class="imp-file-row">
          <span class="imp-fname">${esc(file.name)}</span>
          <span class="mut">${(file.size / 1024).toFixed(1)} KB</span>
          <button class="btn ghost sm" id="imp-remove" type="button">Remove</button>
        </div>`;
      document.getElementById('imp-remove').onclick = () => {
        state.file = null;
        meta.classList.add('hidden');
        if (start) start.disabled = true;
        const inp = document.getElementById('imp-file');
        if (inp) inp.value = '';
      };
    }
    if (start) start.disabled = false;
    state.error = null;
  }

  async function beginPipeline() {
    if (!state.file) return;
    state.cancel = false;
    state.error = null;
    try {
      setStep('extracting', 5);
      const text = await extractText(state.file);
      if (state.cancel) return;
      state.text = text;
      setStep('analysing', 45);
      const analysis = await analyseWithAI(text);
      if (state.cancel) return;
      state.analysis = analysis;
      setStep('preview', 100);
    } catch (e) {
      console.error(e);
      setStep('upload', 0, e.message || 'Import failed.');
    }
  }

  function previewHTML(a) {
    const p = a.project || {};
    const chars = a.characters || [];
    const eps = a.episodes || [];
    const scenes = a.scenes || [];
    const chs = a.chapters || [];
    const locs = a.locations || [];
    const st = a.structure || {};
    const warn = (a.import_report?.warnings || []).map(w => `<li>${esc(w)}</li>`).join('');

    const field = (id, label, val, area) => `
      <label class="imp-field"><span>${esc(label)}</span>
      ${area
        ? `<textarea id="${id}" rows="3">${esc(val || '')}</textarea>`
        : `<input id="${id}" value="${esc(val || '')}">`}
      </label>`;

    return `
      <header class="ph">
        <div>
          <h2>Import preview</h2>
          <p class="mut" style="margin:0">Review and edit before creating the project. Empty fields stay empty — nothing is invented for you.</p>
        </div>
        <div class="row">
          <button class="btn ghost" id="imp-back">← Back</button>
          <button class="btn lg" id="imp-confirm">Create project</button>
        </div>
      </header>
      <div class="imp-preview">
        ${warn ? `<div class="imp-alert info"><strong>Import report</strong><ul>${warn}</ul></div>` : ''}
        <section class="card imp-sec">
          <h3>Project</h3>
          <div class="imp-grid">
            ${field('pv-title', 'Title', p.title)}
            ${field('pv-type', 'Type', p.type)}
            ${field('pv-genre', 'Genre', p.genre)}
            ${field('pv-logline', 'Logline', p.logline)}
            ${field('pv-theme', 'Theme', p.theme)}
            ${field('pv-setting', 'Setting', p.setting)}
            ${field('pv-synopsis', 'Synopsis', p.synopsis, true)}
            ${field('pv-summary', 'Full summary', p.summary, true)}
          </div>
        </section>
        <section class="card imp-sec">
          <h3>Story structure</h3>
          <div class="imp-grid">
            ${field('pv-plot', 'Main plot', st.main_plot, true)}
            ${field('pv-begin', 'Beginning', st.beginning, true)}
            ${field('pv-mid', 'Middle', st.middle, true)}
            ${field('pv-end', 'Ending', st.ending, true)}
            ${field('pv-climax', 'Climax', st.climax, true)}
          </div>
        </section>
        <section class="card imp-sec">
          <h3>Characters (${chars.length})</h3>
          <div id="pv-chars">${chars.length ? chars.map((c, i) => charCard(c, i)).join('') : '<p class="mut">None found in document.</p>'}</div>
        </section>
        ${eps.length ? `<section class="card imp-sec"><h3>Episodes (${eps.length})</h3>
          ${eps.map((e, i) => `<div class="imp-mini"><strong>E${esc(e.number || i + 1)}</strong> ${esc(e.title || '')}<p class="mut">${esc(e.synopsis || e.description || '')}</p></div>`).join('')}
        </section>` : ''}
        ${chs.length ? `<section class="card imp-sec"><h3>Chapters (${chs.length})</h3>
          ${chs.map(c => `<div class="imp-mini"><strong>${esc(c.number || '')}. ${esc(c.title || '')}</strong><p class="mut">${esc(c.summary || '')}</p></div>`).join('')}
        </section>` : ''}
        ${scenes.length ? `<section class="card imp-sec"><h3>Scenes (${scenes.length})</h3>
          ${scenes.slice(0, 40).map(s => `<div class="imp-mini"><strong>${esc(s.heading || s.title || 'Scene')}</strong>
            <span class="mut">${esc([s.int_ext, s.location, s.time_of_day].filter(Boolean).join(' · '))}</span>
            <p class="mut">${esc((s.action || s.description || '').slice(0, 180))}</p></div>`).join('')}
        </section>` : ''}
        ${locs.length ? `<section class="card imp-sec"><h3>Locations</h3>
          ${locs.map(l => `<div class="imp-mini"><strong>${esc(l.name)}</strong><p class="mut">${esc(l.description || '')}</p></div>`).join('')}
        </section>` : ''}
        <section class="card imp-sec">
          <h3>Extracted text (preview)</h3>
          <pre class="imp-pre">${esc((a.extracted_text_preview || state.text || '').slice(0, 3500))}${(state.text || '').length > 3500 ? '\n\n…' : ''}</pre>
          <p class="mut">Full extracted text is stored in the Writing Studio document when you create the project.</p>
        </section>
        <div class="row" style="margin:24px 0 40px">
          <button class="btn lg" id="imp-confirm2">Create project</button>
          <button class="btn ghost" id="imp-back2">Back to upload</button>
        </div>
      </div>`;
  }

  function charCard(c, i) {
    return `<div class="imp-char" data-i="${i}">
      <div class="row"><strong>${esc(c.name)}</strong>
        <button type="button" class="btn ghost sm imp-rm-char" data-i="${i}">Remove</button></div>
      <p class="mut">${esc([c.role, c.personality].filter(Boolean).join(' · '))}</p>
    </div>`;
  }

  function bindPreview() {
    const readFields = () => {
      const a = state.analysis;
      a.project.title = $('#pv-title')?.value?.trim() || a.project.title;
      a.project.type = $('#pv-type')?.value?.trim() || a.project.type;
      a.project.genre = $('#pv-genre')?.value?.trim() || '';
      a.project.logline = $('#pv-logline')?.value?.trim() || '';
      a.project.theme = $('#pv-theme')?.value?.trim() || '';
      a.project.setting = $('#pv-setting')?.value?.trim() || '';
      a.project.synopsis = $('#pv-synopsis')?.value?.trim() || '';
      a.project.summary = $('#pv-summary')?.value?.trim() || '';
      a.structure.main_plot = $('#pv-plot')?.value?.trim() || '';
      a.structure.beginning = $('#pv-begin')?.value?.trim() || '';
      a.structure.middle = $('#pv-mid')?.value?.trim() || '';
      a.structure.ending = $('#pv-end')?.value?.trim() || '';
      a.structure.climax = $('#pv-climax')?.value?.trim() || '';
    };

    document.querySelectorAll('.imp-rm-char').forEach(btn => {
      btn.onclick = () => {
        const i = Number(btn.dataset.i);
        state.analysis.characters.splice(i, 1);
        renderImportView();
      };
    });

    const confirm = async () => {
      readFields();
      try {
        setStep('creating', 10);
        const project = await createProjectFromAnalysis(state.analysis, state.text);
        state.step = 'done';
        toast('Project created from your story.');
        S.project = project;
        go('write');
      } catch (e) {
        console.error(e);
        setStep('preview', 100, e.message || 'Could not create project.');
      }
    };

    document.getElementById('imp-confirm')?.addEventListener('click', confirm);
    document.getElementById('imp-confirm2')?.addEventListener('click', confirm);
    document.getElementById('imp-back')?.addEventListener('click', () => setStep('upload', 0));
    document.getElementById('imp-back2')?.addEventListener('click', () => setStep('upload', 0));
  }

  // ---------- public entry ----------

  async function importStoryView() {
    if (!S.user) {
      go('dashboard');
      return;
    }
    state = {
      file: null,
      text: '',
      analysis: null,
      keepOriginal: true,
      step: 'upload',
      error: null,
      progress: 0,
      cancel: false
    };
    renderImportView();
  }

  // Expose
  window.importStoryView = importStoryView;
  window.openStoryImport = () => {
    S.view = 'import';
    go('import');
  };

  // Hook into VIEWS when app is ready
  const hook = () => {
    if (typeof VIEWS === 'function') {
      const orig = VIEWS;
      window.VIEWS = () => ({ ...orig(), import: importStoryView });
    } else if (typeof window.VIEWS === 'object') {
      window.VIEWS.import = importStoryView;
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook);
  else setTimeout(hook, 0);
})();
