(function () {
  'use strict';

  const { $, formatDate, debounce, fetchJson, toast } = window.Zhiye;

  const state = {
    query: '',
    tag: '',
    siteTotal: 0,
    tags: [],
    filtersRendered: false,
    requestId: 0,
  };

  const elements = {
    searchInput: $('[data-search-input]'),
    searchForm: $('.search-form'),
    tagFilters: $('#tag-filters'),
    topicList: $('#topic-list'),
    postGrid: $('#post-grid'),
    featuredSlot: $('#featured-slot'),
    resultCount: $('#result-count'),
    emptyState: $('#empty-state'),
    clearFilters: $('#clear-filters'),
    statCount: $('#stat-count'),
    statTags: $('#stat-tags'),
    statUpdated: $('#stat-updated'),
  };

  function el(tag, className, text) {
    const element = document.createElement(tag);
    if (className) {
      element.className = className;
    }
    if (text !== undefined) {
      element.textContent = text;
    }
    return element;
  }

  function createTagList(tags, className) {
    const wrapper = el('div', className);
    tags.forEach((tag) => {
      wrapper.append(el('span', 'tag-pill', `#${tag}`));
    });
    return wrapper;
  }

  function renderFeatured(posts) {
    const featured = posts.find((post) => post.featured) || posts[0];
    if (!featured) {
      elements.featuredSlot.replaceChildren(
        el('p', 'featured-empty', '还没有发布文章，去写作台写下第一篇吧。'),
      );
      return;
    }

    const card = el('a', 'featured-card');
    card.href = `/post.html?slug=${encodeURIComponent(featured.slug)}`;
    card.dataset.accent = featured.accent;
    card.dataset.index = '01';

    const top = el('div', 'featured-top');
    top.append(el('span', 'featured-overline', 'FEATURED NOTE'));
    const arrow = el('span', 'featured-mark', '↗');
    arrow.setAttribute('aria-hidden', 'true');
    top.append(arrow);

    const tags = createTagList(featured.tags, 'featured-tags');
    const title = el('h2', 'featured-title', featured.title);
    const summary = el('p', 'featured-summary', featured.summary);

    const footer = el('div', 'featured-footer');
    const meta = el('span', 'featured-meta');
    const time = el('time', null, formatDate(featured.createdAt));
    time.dateTime = featured.createdAt;
    meta.append(time, el('span', 'meta-dot', '·'), el('span', null, `${featured.readingMinutes} 分钟阅读`));
    const read = el('span', 'featured-read', '阅读全文 →');
    footer.append(meta, read);

    card.append(top, tags, title, summary, footer);
    elements.featuredSlot.replaceChildren(card);
  }

  function renderCard(post, index) {
    const article = el('article', 'post-card post-card--enter');
    article.style.animationDelay = `${Math.min(index * 55, 280)}ms`;

    const cover = el('a', 'card-cover');
    cover.href = `/post.html?slug=${encodeURIComponent(post.slug)}`;
    cover.dataset.accent = post.accent;
    cover.setAttribute('aria-hidden', 'true');
    cover.tabIndex = -1;

    cover.append(el('span', 'cover-index', String(index + 1).padStart(2, '0')));
    cover.append(el('span', 'cover-tag', `#${post.tags[0] || '笔记'}`));
    cover.append(el('span', 'cover-word', 'FIELD NOTE'));

    const body = el('div', 'card-body');
    const meta = el('div', 'card-meta');
    const time = el('time', null, formatDate(post.createdAt));
    time.dateTime = post.createdAt;
    meta.append(time, el('span', 'meta-dot', '·'), el('span', null, `${post.readingMinutes} 分钟`));

    const title = el('h3', 'card-title');
    const titleLink = el('a', null, post.title);
    titleLink.href = `/post.html?slug=${encodeURIComponent(post.slug)}`;
    title.append(titleLink);

    const summary = el('p', 'card-summary', post.summary);

    const foot = el('div', 'card-foot');
    const tags = createTagList(post.tags, 'card-tags');
    const readLink = el('a', 'card-read', '阅读');
    readLink.href = `/post.html?slug=${encodeURIComponent(post.slug)}`;
    const readArrow = el('span', null, '↗');
    readArrow.setAttribute('aria-hidden', 'true');
    readLink.append(' ', readArrow);
    foot.append(tags, readLink);

    body.append(meta, title, summary, foot);
    article.append(cover, body);
    return article;
  }

  function renderPosts(items) {
    if (items.length === 0) {
      const title = elements.emptyState.querySelector('h3');
      const description = elements.emptyState.querySelector('p');
      if (title) {
        title.textContent = '没有找到对应的笔记';
      }
      if (description) {
        description.textContent = '换一个关键词，或者清除筛选条件再试试。';
      }
      elements.postGrid.hidden = true;
      elements.emptyState.hidden = false;
      elements.postGrid.replaceChildren();
      return;
    }

    elements.postGrid.hidden = false;
    elements.emptyState.hidden = true;
    const fragment = document.createDocumentFragment();
    items.forEach((post, index) => fragment.append(renderCard(post, index)));
    elements.postGrid.replaceChildren(fragment);
    elements.postGrid.setAttribute('aria-busy', 'false');
  }

  function renderFilters(tags) {
    const fragment = document.createDocumentFragment();

    const allButton = el('button', 'chip is-active');
    allButton.type = 'button';
    allButton.dataset.tag = '';
    allButton.setAttribute('aria-pressed', 'true');
    allButton.append(el('span', null, '全部'), el('span', 'chip-count', String(state.siteTotal)));
    fragment.append(allButton);

    tags.forEach(({ name, count }) => {
      const button = el('button', 'chip');
      button.type = 'button';
      button.dataset.tag = name;
      button.setAttribute('aria-pressed', 'false');
      button.append(el('span', null, name), el('span', 'chip-count', String(count)));
      fragment.append(button);
    });

    elements.tagFilters.replaceChildren(fragment);

    const topicFragment = document.createDocumentFragment();
    tags.forEach(({ name, count }) => {
      const button = el('button', 'topic-item');
      button.type = 'button';
      button.dataset.topicTag = name;
      button.append(el('span', 'topic-name', name), el('span', 'topic-count', String(count)));
      topicFragment.append(button);
    });
    elements.topicList.replaceChildren(topicFragment);
    updateActiveFilters();
  }

  function updateActiveFilters() {
    elements.tagFilters.querySelectorAll('[data-tag]').forEach((button) => {
      const active = button.dataset.tag === state.tag;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  function updateStats(data) {
    state.siteTotal = data.siteTotal ?? state.siteTotal;
    if (elements.statCount) {
      elements.statCount.textContent = String(state.siteTotal).padStart(2, '0');
    }
    if (elements.statTags) {
      elements.statTags.textContent = String((data.tags || state.tags).length).padStart(2, '0');
    }
    if (elements.statUpdated) {
      elements.statUpdated.textContent = data.latestUpdatedAt
        ? formatDate(data.latestUpdatedAt).slice(5)
        : '—';
    }
  }

  function updateResultCount(total) {
    const conditions = [];
    if (state.query) {
      conditions.push(`“${state.query}”`);
    }
    if (state.tag) {
      conditions.push(`#${state.tag}`);
    }

    if (conditions.length > 0) {
      elements.resultCount.textContent =
        total > 0 ? `找到 ${total} 篇关于 ${conditions.join(' / ')} 的笔记` : '没有匹配的笔记';
    } else {
      elements.resultCount.textContent = `共 ${state.siteTotal} 篇笔记`;
    }
  }

  function syncUrl() {
    const url = new URL(window.location.href);
    if (state.query) {
      url.searchParams.set('q', state.query);
    } else {
      url.searchParams.delete('q');
    }
    if (state.tag) {
      url.searchParams.set('tag', state.tag);
    } else {
      url.searchParams.delete('tag');
    }
    window.history.replaceState(null, '', url);
  }

  function showLoadError(error) {
    elements.postGrid.hidden = true;
    elements.postGrid.setAttribute('aria-busy', 'false');
    elements.emptyState.hidden = false;
    const title = elements.emptyState.querySelector('h3');
    const description = elements.emptyState.querySelector('p');
    if (title) {
      title.textContent = '内容加载失败';
    }
    if (description) {
      description.textContent = error.message || '请检查后端服务是否正在运行。';
    }
    toast(error.message || '加载失败，请稍后重试', 'error');
  }

  async function loadFeatured() {
    try {
      const data = await fetchJson('/api/posts');
      state.tags = data.tags;
      renderFeatured(data.items);
      updateStats(data);
      if (!state.filtersRendered) {
        renderFilters(data.tags);
        state.filtersRendered = true;
      }
    } catch (error) {
      elements.featuredSlot.replaceChildren(
        el('p', 'featured-empty', `重点文章加载失败：${error.message}`),
      );
    }
  }

  async function loadPosts() {
    const requestId = ++state.requestId;
    const params = new URLSearchParams();
    if (state.query) {
      params.set('q', state.query);
    }
    if (state.tag) {
      params.set('tag', state.tag);
    }

    elements.postGrid.classList.add('is-loading');
    elements.postGrid.setAttribute('aria-busy', 'true');

    try {
      const queryString = params.toString();
      const data = await fetchJson(`/api/posts${queryString ? `?${queryString}` : ''}`);
      if (requestId !== state.requestId) {
        return;
      }

      state.tags = data.tags;
      if (!state.filtersRendered) {
        renderFilters(data.tags);
        state.filtersRendered = true;
      }
      updateStats(data);
      updateActiveFilters();
      renderPosts(data.items);
      updateResultCount(data.items.length);
    } catch (error) {
      if (requestId === state.requestId) {
        showLoadError(error);
      }
    } finally {
      if (requestId === state.requestId) {
        elements.postGrid.classList.remove('is-loading');
      }
    }
  }

  function readFiltersFromUrl() {
    const params = new URLSearchParams(window.location.search);
    state.query = (params.get('q') || '').trim();
    state.tag = (params.get('tag') || '').trim();
    if (elements.searchInput) {
      elements.searchInput.value = state.query;
    }
  }

  function applyTag(tag) {
    state.tag = tag;
    updateActiveFilters();
    syncUrl();
    loadPosts();
    const notesSection = document.getElementById('notes');
    if (notesSection && window.scrollY > notesSection.offsetTop) {
      notesSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function bindEvents() {
    elements.tagFilters.addEventListener('click', (event) => {
      const button = event.target.closest('[data-tag]');
      if (!button) {
        return;
      }
      applyTag(button.dataset.tag);
    });

    elements.topicList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-topic-tag]');
      if (!button) {
        return;
      }
      applyTag(button.dataset.topicTag);
      document.getElementById('notes')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    elements.searchForm?.addEventListener('submit', (event) => {
      event.preventDefault();
      state.query = elements.searchInput.value.trim();
      syncUrl();
      loadPosts();
    });

    const debouncedSearch = debounce(() => {
      state.query = elements.searchInput.value.trim();
      syncUrl();
      loadPosts();
    }, 280);

    elements.searchInput?.addEventListener('input', debouncedSearch);

    elements.clearFilters?.addEventListener('click', () => {
      state.query = '';
      state.tag = '';
      if (elements.searchInput) {
        elements.searchInput.value = '';
      }
      updateActiveFilters();
      syncUrl();
      loadPosts();
    });
  }

  readFiltersFromUrl();
  bindEvents();
  loadFeatured();
  loadPosts();
})();
