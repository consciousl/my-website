(function () {
  'use strict';

  const { $, formatDate, fetchJson, toast } = window.Zhiye;
  const TOKEN_KEY = 'zhiye-admin-token';

  const els = {
    loginPanel: $('#login-panel'),
    dashboard: $('#admin-dashboard'),
    loginForm: $('#login-form'),
    loginInput: $('#admin-token'),
    loginError: $('#login-error'),
    loginSubmit: $('#login-submit'),
    postCount: $('#post-count'),
    listCount: $('#admin-list-count'),
    list: $('#admin-list'),
    newPost: $('#new-post'),
    logout: $('#logout'),
    empty: $('#editor-empty'),
    form: $('#post-form'),
    formMessage: $('#form-message'),
    editorTitle: $('#editor-title'),
    editorSubtitle: $('#editor-subtitle'),
    dirtyDot: $('#dirty-dot'),
    id: $('#post-id'),
    title: $('#post-title'),
    slug: $('#post-slug'),
    tags: $('#post-tags'),
    accent: $('#post-accent'),
    published: $('#post-published'),
    featured: $('#post-featured'),
    summary: $('#post-summary'),
    content: $('#post-content'),
    save: $('#save-post'),
    remove: $('#delete-post'),
  };

  let token = sessionStorage.getItem(TOKEN_KEY) || '';
  let posts = [];
  let currentId = null;
  let dirty = false;
  let saving = false;

  function api(path, options = {}) {
    return fetchJson(path, {
      ...options,
      headers: {
        ...(options.headers || {}),
        Authorization: `Bearer ${token}`,
      },
    });
  }

  function setLoginError(message) {
    els.loginError.textContent = message || '';
  }

  function showLogin(message = '', focus = false) {
    els.loginPanel.hidden = false;
    els.dashboard.hidden = true;
    els.loginInput.value = '';
    els.loginSubmit.disabled = false;
    els.loginSubmit.textContent = '进入写作台';
    setLoginError(message);
    if (focus) {
      els.loginInput.focus();
    }
  }

  function showDashboard() {
    els.loginPanel.hidden = true;
    els.dashboard.hidden = false;
    setLoginError('');
  }

  function setFormMessage(message, isError = false) {
    els.formMessage.textContent = message || '';
    els.formMessage.classList.toggle('is-error', isError);
  }

  function resetDirty() {
    dirty = false;
    els.dirtyDot.hidden = true;
  }

  function markDirty() {
    if (saving) {
      return;
    }
    dirty = true;
    els.dirtyDot.hidden = false;
    setFormMessage('有未保存的修改');
  }

  function confirmDiscard() {
    if (!dirty) {
      return true;
    }
    return window.confirm('当前有未保存的修改，确定放弃吗？');
  }

  function updateCounts() {
    const published = posts.filter((post) => post.published).length;
    els.postCount.textContent = `(${posts.length})`;
    els.listCount.textContent = `${published} 已发布 / ${posts.length - published} 草稿`;
  }

  function renderList() {
    if (posts.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'admin-list-empty';
      empty.textContent = '还没有文章，点击「新建文章」开始。';
      els.list.replaceChildren(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    posts.forEach((post) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'admin-post';
      if (post.id === currentId) {
        item.classList.add('is-active');
      }

      const title = document.createElement('span');
      title.className = 'admin-post-title';
      title.textContent = post.title;

      const meta = document.createElement('span');
      meta.className = 'admin-post-meta';

      const status = document.createElement('span');
      status.className = `status-badge ${post.published ? 'status-badge--published' : 'status-badge--draft'}`;
      status.textContent = post.published ? '已发布' : '草稿';

      const time = document.createElement('span');
      time.textContent = `更新于 ${formatDate(post.updatedAt)}`;

      meta.append(status, time);
      item.append(title, meta);

      item.addEventListener('click', () => {
        if (post.id === currentId) {
          return;
        }
        if (!confirmDiscard()) {
          return;
        }
        selectPost(post.id);
      });

      fragment.append(item);
    });
    els.list.replaceChildren(fragment);
  }

  function resetEditor() {
    currentId = null;
    els.id.value = '';
    els.form.reset();
    els.form.hidden = true;
    els.empty.hidden = false;
    els.remove.hidden = true;
    els.editorTitle.textContent = '新建文章';
    els.editorSubtitle.textContent = '填写下面的信息，然后保存。';
    setFormMessage('');
    resetDirty();
    renderList();
  }

  function populate(post) {
    currentId = post.id;
    els.id.value = post.id;
    els.title.value = post.title;
    els.slug.value = post.slug;
    els.tags.value = post.tags.join(', ');
    els.accent.value = post.accent;
    els.published.checked = post.published;
    els.featured.checked = post.featured;
    els.summary.value = post.summary;
    els.content.value = post.content;
    els.empty.hidden = true;
    els.form.hidden = false;
    els.remove.hidden = false;
    els.editorTitle.textContent = '编辑文章';
    els.editorSubtitle.textContent = `最后更新 ${formatDate(post.updatedAt)} · ${
      post.published ? '已发布' : '草稿'
    }`;
    setFormMessage('');
    resetDirty();
    renderList();
  }

  function selectPost(id) {
    const post = posts.find((item) => item.id === id);
    if (!post) {
      return;
    }
    populate(post);
  }

  function newPost() {
    if (!confirmDiscard()) {
      return;
    }
    currentId = null;
    els.id.value = '';
    els.form.reset();
    els.accent.value = 'moss';
    els.published.checked = true;
    els.featured.checked = false;
    els.empty.hidden = true;
    els.form.hidden = false;
    els.remove.hidden = true;
    els.editorTitle.textContent = '新建文章';
    els.editorSubtitle.textContent = '新文章默认发布；取消勾选可以保存为草稿。';
    setFormMessage('');
    resetDirty();
    renderList();
    els.title.focus();
  }

  function serialize() {
    return {
      title: els.title.value.trim(),
      slug: els.slug.value.trim(),
      summary: els.summary.value.trim(),
      tags: els.tags.value
        .split(/[,，]/)
        .map((tag) => tag.trim())
        .filter(Boolean),
      accent: els.accent.value,
      published: els.published.checked,
      featured: els.featured.checked,
      content: els.content.value.trim(),
    };
  }

  async function loadPosts(options = {}) {
    try {
      const data = await api('/api/admin/posts');
      posts = data.items;
      updateCounts();
      showDashboard();

      const desiredId = options.selectId || currentId;
      if (desiredId && posts.some((post) => post.id === desiredId)) {
        selectPost(desiredId);
      } else if (posts.length > 0) {
        selectPost(posts[0].id);
      } else {
        resetEditor();
      }
      return true;
    } catch (error) {
      if (error.status === 401) {
        token = '';
        sessionStorage.removeItem(TOKEN_KEY);
        showLogin('口令不正确或已失效，请重新输入。', true);
      } else if (error.status === 503) {
        showLogin(error.message, true);
      } else {
        showLogin(`加载失败：${error.message}`, true);
      }
      return false;
    }
  }

  async function handleLogin(event) {
    event.preventDefault();
    const nextToken = els.loginInput.value.trim();
    if (!nextToken) {
      setLoginError('请输入管理口令。');
      return;
    }

    token = nextToken;
    els.loginSubmit.disabled = true;
    els.loginSubmit.textContent = '验证中…';
    setLoginError('');
    sessionStorage.setItem(TOKEN_KEY, token);

    const ok = await loadPosts();
    if (ok) {
      els.loginInput.value = '';
      toast('已进入写作台');
    } else {
      sessionStorage.removeItem(TOKEN_KEY);
    }
    els.loginSubmit.disabled = false;
    els.loginSubmit.textContent = '进入写作台';
  }

  async function handleSave(event) {
    event.preventDefault();
    if (saving) {
      return;
    }
    if (!els.form.checkValidity()) {
      els.form.reportValidity();
      return;
    }

    const payload = serialize();
    if (payload.tags.length === 0) {
      setFormMessage('请至少填写一个标签。', true);
      els.tags.focus();
      return;
    }

    const wasNew = !currentId;
    saving = true;
    els.save.disabled = true;
    els.save.textContent = '保存中…';
    setFormMessage('正在保存…');

    try {
      const data = currentId
        ? await api(`/api/posts/${currentId}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          })
        : await api('/api/posts', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      currentId = data.post.id;
      await loadPosts({ selectId: currentId });
      toast(wasNew ? '文章已创建' : '修改已保存');
    } catch (error) {
      setFormMessage(error.details?.[0] || error.message, true);
      toast(error.message, 'error');
    } finally {
      saving = false;
      els.save.disabled = false;
      els.save.textContent = '保存文章';
    }
  }

  async function handleDelete() {
    const post = posts.find((item) => item.id === currentId);
    if (!post) {
      return;
    }
    if (!window.confirm(`确定删除《${post.title}》吗？此操作不可恢复。`)) {
      return;
    }

    els.remove.disabled = true;
    try {
      await api(`/api/posts/${post.id}`, { method: 'DELETE' });
      currentId = null;
      resetEditor();
      await loadPosts();
      toast('文章已删除');
    } catch (error) {
      setFormMessage(error.message, true);
      toast(error.message, 'error');
    } finally {
      els.remove.disabled = false;
    }
  }

  function handleLogout() {
    if (!confirmDiscard()) {
      return;
    }
    sessionStorage.removeItem(TOKEN_KEY);
    token = '';
    posts = [];
    currentId = null;
    resetDirty();
    showLogin('已退出写作台。');
    toast('已退出');
  }

  function bindEvents() {
    els.loginForm.addEventListener('submit', handleLogin);
    els.form.addEventListener('submit', handleSave);
    els.newPost.addEventListener('click', newPost);
    els.logout.addEventListener('click', handleLogout);
    els.remove.addEventListener('click', handleDelete);

    els.form.addEventListener('input', markDirty);
    els.form.addEventListener('change', markDirty);

    document.addEventListener('keydown', (event) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 's' &&
        !els.form.hidden
      ) {
        event.preventDefault();
        els.form.requestSubmit();
      }
    });

    window.addEventListener('beforeunload', (event) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    });
  }

  bindEvents();

  if (token) {
    els.loginSubmit.disabled = true;
    els.loginSubmit.textContent = '验证中…';
    loadPosts().then((ok) => {
      if (!ok) {
        sessionStorage.removeItem(TOKEN_KEY);
      }
      els.loginSubmit.disabled = false;
      els.loginSubmit.textContent = '进入写作台';
    });
  } else {
    showLogin();
  }
})();
