(function () {
  'use strict';

  const { $, formatDate, formatLongDate, fetchJson, toast, copyText } = window.Zhiye;
  const root = $('#article-root');
  const progressBar = $('#reading-progress-bar');
  const slug = new URLSearchParams(window.location.search).get('slug');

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

  function updateMeta(post) {
    document.title = `${post.title} · 知野`;
    let description = document.querySelector('meta[name="description"]');
    if (!description) {
      description = document.createElement('meta');
      description.name = 'description';
      document.head.append(description);
    }
    description.content = post.summary;
  }

  function renderError(message, missing = false) {
    document.title = `${missing ? '笔记不存在' : '加载失败'} · 知野`;
    const section = el('section', 'article-error');
    section.append(el('span', 'empty-mark', missing ? '∅' : '!'));
    section.append(el('h1', null, missing ? '这篇笔记不存在' : '文章加载失败'));
    section.append(
      el('p', null, message || '文章可能已被删除，或者链接地址不正确。'),
    );

    const back = el('a', 'button button-primary', '返回全部笔记');
    back.href = '/';
    section.append(back);
    root.replaceChildren(section);
  }

  function buildToc(items) {
    if (!items || items.length === 0) {
      return null;
    }

    const nav = el('nav', 'toc-nav');
    nav.setAttribute('aria-label', '文章目录');
    items.forEach((item) => {
      const link = el('a', null, item.text);
      link.href = `#${item.id}`;
      link.dataset.level = String(item.level);
      nav.append(link);
    });
    return nav;
  }

  function buildTagList(tags, className) {
    const wrapper = el('div', className);
    tags.forEach((tag) => {
      const link = el('a', 'tag-pill', `#${tag}`);
      link.href = `/?tag=${encodeURIComponent(tag)}`;
      wrapper.append(link);
    });
    return wrapper;
  }

  function buildRelated(post) {
    if (!post.related || post.related.length === 0) {
      return null;
    }

    const section = el('section', 'related');
    const head = el('div', 'related-head');
    head.append(el('h2', null, '继续阅读'));
    const all = el('a', 'text-link', '全部笔记 →');
    all.href = '/';
    head.append(all);

    const grid = el('div', 'related-grid');
    post.related.forEach((item, index) => {
      const card = el('a', 'related-card');
      card.href = `/post.html?slug=${encodeURIComponent(item.slug)}`;
      card.append(el('span', 'related-index', `NEXT / ${String(index + 1).padStart(2, '0')}`));
      card.append(el('h3', null, item.title));
      const meta = el('span', 'related-meta', `${formatDate(item.createdAt)} · ${item.readingMinutes} 分钟`);
      card.append(meta);
      grid.append(card);
    });

    section.append(head, grid);
    return section;
  }

  function initProgress(body) {
    if (!progressBar) {
      return;
    }

    const headings = [...body.querySelectorAll('h2[id], h3[id]')];
    const tocLinks = [...document.querySelectorAll('.toc-nav a')];
    let ticking = false;

    const update = () => {
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const percent = maxScroll > 0 ? Math.min(100, Math.max(0, (scrollTop / maxScroll) * 100)) : 0;
      progressBar.style.width = `${percent}%`;

      let activeId = null;
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top <= 150) {
          activeId = heading.id;
        } else {
          break;
        }
      }

      tocLinks.forEach((link) => {
        link.classList.toggle('is-active', link.getAttribute('href') === `#${activeId}`);
      });
      ticking = false;
    };

    const requestUpdate = () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    };

    window.addEventListener('scroll', requestUpdate, { passive: true });
    window.addEventListener('resize', requestUpdate);
    update();
  }

  function renderArticle(post) {
    updateMeta(post);

    const article = el('article', 'article-content');

    const header = el('header', 'article-header');
    const breadcrumbs = el('nav', 'breadcrumbs');
    breadcrumbs.setAttribute('aria-label', '面包屑');
    const homeLink = el('a', null, '笔记');
    homeLink.href = '/';
    const separator = el('span', 'sep', '/');
    const tagLink = el('a', null, post.tags[0] ? `#${post.tags[0]}` : '未分类');
    tagLink.href = post.tags[0] ? `/?tag=${encodeURIComponent(post.tags[0])}` : '/';
    breadcrumbs.append(homeLink, separator, tagLink);

    const meta = el('div', 'article-meta');
    post.tags.forEach((tag) => {
      meta.append(el('span', 'tag-pill', `#${tag}`));
    });
    const divider = el('span', 'meta-dot', '·');
    const date = el('time', null, formatDate(post.createdAt));
    date.dateTime = post.createdAt;
    meta.append(divider, date, el('span', 'meta-dot', '·'), el('span', null, `${post.readingMinutes} 分钟阅读`));

    const title = el('h1', 'article-title', post.title);
    const summary = el('p', 'article-summary', post.summary);

    const byline = el('div', 'article-byline');
    byline.append(el('span', 'avatar', '知'));
    const bylineText = el('div', 'byline-text');
    bylineText.append(el('strong', null, '知野编辑部'));
    bylineText.append(el('span', null, `${formatLongDate(post.updatedAt)} 更新`));
    byline.append(bylineText);

    const actions = el('div', 'byline-actions');
    const copyButton = el('button', 'byline-button', '复制链接');
    copyButton.type = 'button';
    copyButton.addEventListener('click', async () => {
      try {
        await copyText(window.location.href);
        copyButton.textContent = '已复制';
        toast('链接已复制');
        window.setTimeout(() => {
          copyButton.textContent = '复制链接';
        }, 1600);
      } catch {
        toast('复制失败，请手动复制地址栏链接', 'error');
      }
    });
    actions.append(copyButton);
    byline.append(actions);

    header.append(breadcrumbs, meta, title, summary, byline);

    const cover = el('div', 'article-cover');
    cover.dataset.accent = post.accent;
    cover.setAttribute('aria-hidden', 'true');
    cover.append(el('span', 'article-cover-tag', `#${post.tags[0] || '笔记'}`));
    cover.append(el('span', 'article-cover-num', (post.tags[0] || post.title).slice(0, 1)));
    cover.append(
      el(
        'span',
        'article-cover-word',
        `FIELD NOTE / ${new Date(post.createdAt).getFullYear()}`,
      ),
    );

    const layout = el('div', 'article-layout');
    const tocNav = buildToc(post.toc);
    const main = el('div', 'article-main');

    if (tocNav) {
      const tocAside = el('aside', 'article-toc');
      tocAside.append(el('p', 'toc-label', 'ON THIS PAGE'));
      tocAside.append(tocNav.cloneNode(true));
      tocAside.append(
        el('p', 'toc-foot', `共 ${post.toc.length} 个小节 · 约 ${post.readingMinutes} 分钟读完`),
      );
      layout.append(tocAside);

      const mobileToc = el('details', 'toc-mobile');
      mobileToc.append(el('summary', null, '展开本文目录'));
      mobileToc.append(tocNav);
      main.append(mobileToc);
    } else {
      const spacer = el('div', 'article-toc');
      layout.append(spacer);
    }

    const body = el('div', 'article-body');
    body.innerHTML = post.contentHtml;
    main.append(body);

    const footer = el('footer', 'article-footer');
    footer.append(buildTagList(post.tags, 'article-tags'));
    footer.append(el('div', 'article-end', 'END OF NOTE'));
    main.append(footer);

    const related = buildRelated(post);
    if (related) {
      main.append(related);
    }

    layout.append(main);
    article.append(header, cover, layout);
    root.replaceChildren(article);

    initProgress(body);

    if (window.location.hash) {
      const target = document.getElementById(window.location.hash.slice(1));
      if (target) {
        window.setTimeout(() => target.scrollIntoView(), 60);
      }
    }
  }

  async function load() {
    if (!slug) {
      renderError('地址中缺少文章标识，请从首页选择一篇文章。', true);
      return;
    }

    try {
      const data = await fetchJson(`/api/posts/${encodeURIComponent(slug)}`);
      renderArticle(data.post);
    } catch (error) {
      if (error.status === 404) {
        renderError('文章可能已被删除，或者链接地址不正确。', true);
      } else {
        renderError(error.message || '请检查后端服务是否正常运行。', false);
      }
    }
  }

  load();
})();
