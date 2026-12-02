/* The GCCA dashboard. Plain JavaScript; Quill is the only library, and only on
   the two content forms. Nothing here grants access: the server checks it all. */
(() => {
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const csrf = $('meta[name="csrf"]') ? $('meta[name="csrf"]').content : '';

  /* ---- messages --------------------------------------------------------- */
  function toast(message, kind = 'ok') {
    const item = document.createElement('p');
    item.className = 'toast toast--' + kind;
    item.textContent = message;
    $('#toasts').append(item);
    setTimeout(() => item.remove(), kind === 'ok' ? 4000 : 9000);
  }
  /* Shown after the page reloads. */
  function later(message) { sessionStorage.setItem('toast', message); }
  if (sessionStorage.getItem('toast')) {
    toast(sessionStorage.getItem('toast'));
    sessionStorage.removeItem('toast');
  }

  function ask(message) {
    const box = $('#confirm');
    $('#confirmText').textContent = message;
    box.returnValue = 'no';
    box.showModal();
    return new Promise((resolve) =>
      box.addEventListener('close', () => resolve(box.returnValue === 'yes'), { once: true }));
  }

  /* ---- talking to the server ---------------------------------------------- */
  let working = 0;
  async function api(path, method = 'GET', body) {
    const isForm = body instanceof FormData;
    const busy = $('#busy');
    working++;
    if (busy) busy.hidden = false;
    try {
      const response = await fetch('/api/admin' + path, {
        method,
        headers: { 'X-CSRF-Token': csrf, ...(body && !isForm && { 'Content-Type': 'application/json' }) },
        body: isForm ? body : body && JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { fields: data.fields });
      }
      return data;
    } catch (error) {
      if (error instanceof TypeError) throw new Error('No connection. Check your internet and try again.');
      throw error;
    } finally {
      working--;
      if (busy) busy.hidden = working > 0 ? false : true;
    }
  }

  function showErrors(form, error) {
    $$('[data-field]', form).forEach((field) => {
      const message = error && error.fields && error.fields[field.dataset.field];
      $('.error', field).textContent = message || '';
      const input = $('input, textarea, select', field);
      if (input) input.toggleAttribute('aria-invalid', Boolean(message));
    });
    if (!error) return;
    toast(error.message, 'error');
    const first = $$('[data-field]', form).find((field) => $('.error', field).textContent);
    if (first) {
      for (let el = first.closest('details'); el; el = el.parentElement.closest('details')) el.open = true;
      first.scrollIntoView({ block: 'center' });
    }
  }

  /* ---- frame ---------------------------------------------------------------- */
  const toggle = $('#sideToggle');
  if (toggle) {
    const small = matchMedia('(max-width: 860px)');
    const set = (open) => {
      document.body.classList.toggle('side-open', open);
      toggle.setAttribute('aria-expanded', String(open));
    };
    set(!small.matches && localStorage.getItem('side') !== 'closed');
    small.addEventListener('change', () => set(!small.matches));
    toggle.addEventListener('click', () => {
      const open = !document.body.classList.contains('side-open');
      set(open);
      if (!small.matches) localStorage.setItem('side', open ? 'open' : 'closed');
    });
    $('#logout').addEventListener('click', async () => {
      try { await api('/auth/logout', 'POST'); location.href = '/admin/login'; } catch (error) { toast(error.message, 'error'); }
    });
  }

  /* ---- short forms: sign-in, password, settings -------------------------------- */
  $$('form[data-simple]').forEach((form) => form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    if ('tokenFromHash' in form.dataset) body.token = location.hash.slice(1);
    try {
      await api(form.dataset.simple, form.dataset.method, body);
      if (form.dataset.go) {
        if ('tokenFromHash' in form.dataset) later('Password saved. Please sign in.');
        location.href = form.dataset.go;
        return;
      }
      /* Changing the password starts a new session, with a new CSRF token. */
      later(form.dataset.done);
      location.reload();
    } catch (error) {
      showErrors(form, error);
    }
  }));

  /* ---- one-click actions in lists ------------------------------------------------- */
  $$('[data-api-act]').forEach((button) => button.addEventListener('click', async () => {
    if (!(await ask(button.dataset.confirm))) return;
    try {
      await api(button.dataset.apiAct, button.dataset.method || 'POST');
      later('Done.');
      location.reload();
    } catch (error) { toast(error.message, 'error'); }
  }));

  /* ---- uploads ------------------------------------------------------------------------ */
  /* Phone photographs are often over the 4 MB limit, so large ones are scaled first. */
  async function prepare(file) {
    if (file.size <= 3.5 * 1024 * 1024) return file;
    const bitmap = await createImageBitmap(file).catch(() => null);
    if (!bitmap) return file;
    const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.88));
    return blob ? new File([blob], file.name, { type: blob.type }) : file;
  }
  async function upload(file) {
    const body = new FormData();
    body.append('image', await prepare(file));
    return api('/media', 'POST', body);
  }
  $$('[data-upload]').forEach((input) => input.addEventListener('change', async () => {
    let done = 0;
    for (const file of [...input.files]) {
      try {
        const media = await upload(file);
        done++;
        if (input.dataset.upload === 'picker') choose(media);
      } catch (error) { toast(file.name + ': ' + error.message, 'error'); }
    }
    input.value = '';
    if (done && input.dataset.upload === 'library') {
      later(done === 1 ? 'Image uploaded. Please describe it.' : done + ' images uploaded. Please describe them.');
      location.href = '/admin/media';
    }
  }));

  $$('form[data-media]').forEach((form) => form.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await api('/media/' + form.dataset.media, 'PATCH', Object.fromEntries(new FormData(form)));
      toast('Saved.');
    } catch (error) { toast(error.message, 'error'); }
  }));

  /* ---- image picker --------------------------------------------------------------------- */
  const picker = $('#picker');
  let onChoose = null;
  let pickerPage = 1;

  function choose(media) {
    picker.close();
    if (onChoose) onChoose(media);
  }
  async function loadPicker(page) {
    pickerPage = page;
    const grid = $('#pickerGrid');
    const query = new URLSearchParams({ search: $('#pickerSearch').value, page });
    try {
      const list = await api('/media?' + query);
      if (page === 1) grid.replaceChildren();
      list.items.forEach((media) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'media-choice';
        const image = document.createElement('img');
        image.src = media.card_url;
        image.alt = media.alt || media.filename;
        image.loading = 'lazy';
        button.append(image);
        button.addEventListener('click', () => choose(media));
        grid.append(button);
      });
      $('#pickerMore').hidden = page * list.pageSize >= list.total;
    } catch (error) { toast(error.message, 'error'); }
  }
  function pickImage(callback) {
    onChoose = callback;
    $('#pickerSearch').value = '';
    picker.showModal();
    loadPicker(1);
  }
  if (picker) {
    $('[data-picker-close]').addEventListener('click', () => picker.close());
    $('#pickerMore').addEventListener('click', () => loadPicker(pickerPage + 1));
    let timer;
    $('#pickerSearch').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => loadPicker(1), 250); });
  }

  /* ---- administrators ---------------------------------------------------------------------- */
  const newUser = $('#newUser');
  if (newUser) {
    const box = $('#linkBox');
    const showLink = (link, name) => {
      box.hidden = false;
      $('[data-link-name]', box).textContent = name;
      $('input', box).value = link;
      box.scrollIntoView({ block: 'center' });
    };
    newUser.addEventListener('submit', async (event) => {
      event.preventDefault();
      const body = Object.fromEntries(new FormData(newUser));
      try {
        const { link } = await api('/users', 'POST', body);
        showErrors(newUser, null);
        newUser.reset();
        showLink(link, body.name);
        toast('Account created. They appear in the list when you reload.');
      } catch (error) { showErrors(newUser, error); }
    });
    $('[data-copy]', box).addEventListener('click', async () => {
      await navigator.clipboard.writeText($('input', box).value);
      toast('Copied.');
    });
    $$('[data-reset]').forEach((button) => button.addEventListener('click', async () => {
      try { showLink((await api(`/users/${button.dataset.reset}/reset-link`, 'POST')).link, button.dataset.name); } catch (error) { toast(error.message, 'error'); }
    }));
    const change = async (id, body) => {
      try { await api('/users/' + id, 'PATCH', body); later('Saved.'); } catch (error) { later(error.message); }
      location.reload();
    };
    $$('[data-role]').forEach((select) => select.addEventListener('change', async () => {
      if (await ask('Change this person’s role? They will need to sign in again.')) change(select.dataset.role, { role: select.value });
      else location.reload();
    }));
    $$('[data-active]').forEach((button) => button.addEventListener('click', async () => {
      if (await ask(button.dataset.confirm)) change(button.dataset.active, { active: button.dataset.to === 'true' });
    }));
  }

  /* ---- event and article forms ---------------------------------------------------------------- */
  const form = $('#contentForm');
  if (!form) return;
  let dirty = false;
  const changed = () => { dirty = true; };

  /* Rich text */
  const editors = {};
  const toolbar = [[{ header: [2, 3, 4, false] }], ['bold', 'italic', 'underline'],
    [{ list: 'ordered' }, { list: 'bullet' }], ['blockquote', 'link', 'image', 'video'],
    ['table', 'rowAdd', 'rowDelete'], ['undo', 'redo'], ['clean']];
  const icons = window.Quill.import('ui/icons');
  icons.undo = '<span aria-hidden="true">↶</span>';
  icons.redo = '<span aria-hidden="true">↷</span>';
  icons.rowAdd = '<span aria-hidden="true">+</span>';
  icons.rowDelete = '<span aria-hidden="true">−</span>';
  const buttonNames = { undo: 'undo', redo: 'redo', table: 'Insert table', rowAdd: 'Add table row', rowDelete: 'Delete table row' };

  function insertImage(quill, at, media) {
    if (!media.alt) {
      media.alt = (prompt('Describe this image for people who cannot see it:') || '').trim().slice(0, 400);
      if (media.alt) api('/media/' + media.id, 'PATCH', { alt: media.alt, caption: media.caption }).catch(() => {});
    }
    quill.insertEmbed(at, 'image', media.url, 'user');
    quill.formatText(at, 1, { alt: media.alt, width: String(media.width), height: String(media.height) }, 'user');
    quill.setSelection(at + 1);
  }

  $$('[data-editor]').forEach((holder) => {
    const name = holder.dataset.editor;
    const quill = new window.Quill(holder, {
      theme: 'snow',
      formats: ['header', 'bold', 'italic', 'underline', 'list', 'blockquote', 'link', 'image', 'video', 'alt', 'width', 'height', 'table'],
      modules: {
        table: true,
        history: { userOnly: true },
        /* Pasted and dropped pictures go to the media library. Quill would otherwise
           embed the file in the text, which the server strips. */
        uploader: {
          async handler(range, files) {
            for (const file of files) {
              try { insertImage(this.quill, range.index, await upload(file)); } catch (error) { toast(error.message, 'error'); }
            }
          },
        },
        toolbar: {
          container: toolbar,
          handlers: {
            undo() { this.quill.history.undo(); },
            redo() { this.quill.history.redo(); },
            table() { this.quill.getSelection(true); this.quill.getModule('table').insertTable(3, 3); },
            rowAdd() { this.quill.getSelection(true); this.quill.getModule('table').insertRowBelow(); },
            rowDelete() { this.quill.getSelection(true); this.quill.getModule('table').deleteRow(); },
            image() {
              const at = (this.quill.getSelection(true) || { index: this.quill.getLength() }).index;
              pickImage((media) => insertImage(this.quill, at, media));
            },
          },
        },
      },
    });
    const source = $(`[data-editor-source="${name}"]`);
    /* Quill has no heading cells; the server makes a table's first row headings again. */
    const html = source.value.replace(/<(\/?)th\b[^>]*>/g, '<$1td>');
    if (html) quill.setContents(quill.clipboard.convert({ html }), 'silent');
    quill.history.clear();
    quill.root.setAttribute('aria-label', 'Text editor');
    for (const [key, label] of Object.entries(buttonNames)) {
      const button = $('.ql-' + key, holder.parentElement);
      button.setAttribute('aria-label', label);
      button.title = label;
    }
    if (form.querySelector('fieldset').disabled) quill.disable();

    const counter = document.createElement('p');
    counter.className = 'hint';
    holder.after(counter);
    const count = () => {
      const words = quill.getText().trim().split(/\s+/).filter(Boolean).length;
      counter.textContent = words + (words === 1 ? ' word' : ' words');
    };
    count();
    quill.on('text-change', (delta, old, who) => { count(); if (who === 'user') changed(); });
    editors[name] = quill;
  });

  /* Images */
  $$('[data-pick]', form).forEach((button) => button.addEventListener('click', () => pickImage((media) => {
    const holder = $(`[data-images="${button.dataset.pick}"]`, form);
    const figure = document.createElement('figure');
    figure.dataset.id = media.id;
    const image = document.createElement('img');
    image.src = media.card_url;
    image.alt = media.alt;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.dataset.remove = '';
    remove.setAttribute('aria-label', 'Remove this image');
    remove.textContent = '×';
    figure.append(image, remove);
    if ('multiple' in holder.dataset) holder.append(figure); else holder.replaceChildren(figure);
    const alt = form.elements.imageAlt;
    if (button.dataset.pick === 'imageId' && !alt.value) alt.value = media.alt;
    changed();
  })));

  form.addEventListener('click', (event) => {
    if (event.target.closest('[data-remove]')) { event.target.closest('figure').remove(); changed(); }
    const row = event.target.closest('[data-row-remove]');
    if (row) {
      const line = row.closest('.repeat');
      if (line.parentElement.children.length > 1) line.remove(); else $$('input, textarea', line).forEach((el) => { el.value = ''; });
      changed();
    }
    const add = event.target.closest('[data-row-add]');
    if (add) {
      const rows = $(`[data-rows="${add.dataset.rowAdd}"]`, form);
      const copy = rows.lastElementChild.cloneNode(true);
      $$('input, textarea', copy).forEach((el) => { el.value = ''; });
      rows.append(copy);
      $('input', copy).focus();
    }
  });

  /* Ticket prices only matter for paid events. */
  const admission = form.elements.admission;
  if (admission) {
    const sync = () => $$('[data-when-paid]', form).forEach((el) => { el.hidden = admission.value !== 'paid'; });
    admission.addEventListener('change', sync);
    sync();
  }

  /* Google preview */
  const google = $('[data-google]', form);
  const shorten = (text, max) => (text.length <= max ? text : text.slice(0, max - 1).replace(/\s+\S*$/, '') + '…');
  const slugify = (text) => text.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/['’]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  function drawGoogle() {
    const field = (name) => form.elements[name].value.trim();
    const title = field('title') || 'Title';
    $('[data-google-url]', google).textContent = 'gccacalgary.com' + google.dataset.base + (field('slug') || slugify(title) || google.dataset.slug);
    $('[data-google-title]', google).textContent = shorten(field('seoTitle') || title + ' | GCCA Calgary', 62);
    $('[data-google-text]', google).textContent = shorten(field('seoDescription') || field(google.dataset.summary) || 'Your short description appears here.', 160);
  }
  form.addEventListener('input', () => { changed(); drawGoogle(); });
  drawGoogle();

  function collect() {
    const body = {};
    for (const el of form.elements) {
      if (!el.name) continue;
      if (el.type === 'checkbox') body[el.name] = el.checked;
      else if (el.dataset.type === 'list') body[el.name] = el.value.split(',').map((t) => t.trim()).filter(Boolean);
      else body[el.name] = el.value;
    }
    $$('[data-images]', form).forEach((holder) => {
      const ids = $$('figure', holder).map((figure) => Number(figure.dataset.id));
      body[holder.dataset.images] = 'multiple' in holder.dataset ? ids : ids[0] || null;
    });
    $$('[data-rows]', form).forEach((rows) => {
      body[rows.dataset.rows] = [...rows.children].map((row) =>
        Object.fromEntries($$('[data-key]', row).map((el) => [el.dataset.key, el.value])));
    });
    for (const [name, quill] of Object.entries(editors)) {
      const empty = !quill.getText().trim() && !$('img, iframe', quill.root);
      body[name] = empty ? '' : quill.getSemanticHTML();
    }
    if (form.dataset.version) body.version = Number(form.dataset.version);
    return body;
  }

  async function save() {
    const id = form.dataset.id;
    const saved = await api(form.dataset.api + (id ? '/' + id : ''), id ? 'PATCH' : 'POST', collect());
    form.dataset.id = saved.id;
    form.dataset.version = saved.version;
    dirty = false;
    showErrors(form, null);
    return saved;
  }
  const editPage = () => `${form.dataset.page}/${form.dataset.id}/edit`;
  const buttons = () => $$('.actions button', form);

  async function run(work) {
    buttons().forEach((b) => { b.disabled = true; });
    try {
      await work();
    } catch (error) {
      showErrors(form, error);
      /* Saved, but the next step failed: make the address match the new draft. */
      if (form.dataset.id) history.replaceState(null, '', editPage());
    } finally {
      buttons().forEach((b) => { b.disabled = false; });
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    run(async () => { await save(); later('Saved.'); location.href = editPage(); });
  });
  $$('[data-save-then]', form).forEach((button) => button.addEventListener('click', () => run(async () => {
    const tab = button.dataset.saveThen === 'preview' ? window.open('', '_blank') : null;
    try {
      const saved = await save();
      if (tab) {
        tab.opener = null;
        tab.location = `${form.dataset.page}/${saved.id}/preview`;
        later('Draft saved.');
      } else {
        await api(`${form.dataset.api}/${saved.id}/publish`, 'POST');
        later('Published. It is on the website within a minute.');
      }
      location.href = editPage();
    } catch (error) {
      if (tab) tab.close();
      throw error;
    }
  })));
  $$('[data-act]', form).forEach((button) => button.addEventListener('click', async () => {
    if (dirty && !(await ask('Your unsaved changes will be lost. Continue without saving?'))) return;
    if (!(await ask(button.dataset.confirm))) return;
    run(async () => {
      await api(`${form.dataset.api}/${form.dataset.id}/${button.dataset.act}`, 'POST');
      dirty = false;
      later('Done.');
      location.reload();
    });
  }));
  const preview = $('[data-preview]', form);
  if (preview) preview.addEventListener('click', () => { if (dirty) toast('The preview shows the last saved version. Save first to see your changes.', 'error'); });
  addEventListener('beforeunload', (event) => { if (dirty) event.preventDefault(); });
})();
