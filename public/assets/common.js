(function () {
  'use strict';

  const THEME_KEY = 'zhiye-theme';
  let toastTimer = null;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return '';
    }
    const pad = (number) => String(number).padStart(2, '0');
    return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
  }

  function formatLongDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return '';
    }
    return `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日`;
  }

  function debounce(fn, wait = 250) {
    let timer = null;
    return function debounced(...args) {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => fn.apply(this, args), wait);
    };
  }

  function applyTheme(theme, persist = false) {
    const nextTheme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = nextTheme;
    document.documentElement.style.colorScheme = nextTheme;

    if (persist) {
      try {
        localStorage.setItem(THEME_KEY, nextTheme);
      } catch {
        // 隐私模式下 localStorage 可能不可用，忽略即可。
      }
    }

    $$('[data-theme-toggle]').forEach((button) => {
      const isDark = nextTheme === 'dark';
      button.setAttribute('aria-label', isDark ? '切换到浅色模式' : '切换到深色模式');
      button.setAttribute('aria-pressed', String(isDark));
    });
  }

  function toggleTheme() {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', true);
  }

  function ensureToast() {
    let toast = $('#toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toast';
      toast.className = 'toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      document.body.append(toast);
    }
    return toast;
  }

  function toast(message, tone = 'default') {
    const element = ensureToast();
    element.textContent = message;
    element.dataset.tone = tone;
    element.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      element.classList.remove('is-visible');
    }, 2600);
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }

    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.append(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    if (!copied) {
      throw new Error('复制失败');
    }
  }

  async function fetchJson(url, options = {}) {
    const { headers = {}, ...rest } = options;
    const requestHeaders = { Accept: 'application/json', ...headers };
    if (rest.body && !requestHeaders['Content-Type']) {
      requestHeaders['Content-Type'] = 'application/json';
    }

    const response = await fetch(url, { ...rest, headers: requestHeaders });
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = {};
    }

    if (!response.ok) {
      const error = new Error(data.error || `请求失败（HTTP ${response.status}）`);
      error.status = response.status;
      error.details = data.details || [];
      throw error;
    }
    return data;
  }

  function initReveal() {
    const elements = $$('[data-reveal]');
    if (elements.length === 0) {
      return;
    }

    document.documentElement.classList.add('reveal-ready');

    if (
      !('IntersectionObserver' in window) ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      elements.forEach((element) => element.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        }
      },
      { rootMargin: '0px 0px -36px', threshold: 0.08 },
    );

    elements.forEach((element) => observer.observe(element));
    return observer;
  }

  function reveal(elements) {
    const list = Array.isArray(elements) ? elements : [elements];
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      list.forEach((element) => element?.classList.add('is-visible'));
      return;
    }

    list.filter(Boolean).forEach((element) => {
      element.classList.add('is-visible');
    });
  }

  function initCopyButtons() {
    document.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-copy-code]');
      if (!button) {
        return;
      }

      const code = button.closest('.code-block')?.querySelector('code');
      if (!code) {
        return;
      }

      try {
        await copyText(code.textContent);
        button.textContent = '已复制';
        button.classList.add('is-copied');
        window.setTimeout(() => {
          button.textContent = '复制';
          button.classList.remove('is-copied');
        }, 1600);
      } catch {
        toast('复制失败，请手动选择代码', 'error');
      }
    });
  }

  function initHeader() {
    const header = $('[data-site-header]');
    const menuButton = $('[data-menu-toggle]');
    const nav = $('#site-nav');

    if (header && menuButton && nav) {
      const setMenu = (open) => {
        header.classList.toggle('nav-open', open);
        menuButton.setAttribute('aria-expanded', String(open));
        menuButton.setAttribute('aria-label', open ? '关闭导航菜单' : '打开导航菜单');
      };

      menuButton.addEventListener('click', () => {
        setMenu(!header.classList.contains('nav-open'));
      });

      nav.addEventListener('click', (event) => {
        if (event.target.closest('a')) {
          setMenu(false);
        }
      });

      document.addEventListener('click', (event) => {
        if (!header.contains(event.target)) {
          setMenu(false);
        }
      });

      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && header.classList.contains('nav-open')) {
          setMenu(false);
          menuButton.focus();
        }
      });

      window.addEventListener('resize', () => {
        if (window.innerWidth > 860) {
          setMenu(false);
        }
      });
    }

    $$('[data-theme-toggle]').forEach((button) => {
      button.addEventListener('click', toggleTheme);
    });

    const searchInput = $('[data-search-input]');
    document.addEventListener('keydown', (event) => {
      const target = event.target;
      const isTyping =
        target instanceof HTMLElement &&
        (target.matches('input, textarea, select') || target.isContentEditable);

      if (event.key === '/' && !isTyping && !event.metaKey && !event.ctrlKey && !event.altKey) {
        if (searchInput) {
          event.preventDefault();
          searchInput.focus();
          searchInput.select();
        }
      }

      if (event.key === 'Escape' && target === searchInput && searchInput.value) {
        searchInput.value = '';
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });

    const page = document.body.dataset.page;
    const activeHref = page === 'about' ? '/about.html' : page === 'admin' ? '/admin.html' : '/';
    $$('[data-nav]').forEach((link) => {
      if (link.getAttribute('href') === activeHref) {
        link.classList.add('is-active');
        link.setAttribute('aria-current', 'page');
      }
    });
  }

  function init() {
    applyTheme(document.documentElement.dataset.theme || 'light');
    initHeader();
    initCopyButtons();
    initReveal();
    $$('[data-year]').forEach((element) => {
      element.textContent = String(new Date().getFullYear());
    });
  }

  window.Zhiye = {
    $,
    $$,
    formatDate,
    formatLongDate,
    debounce,
    fetchJson,
    toast,
    copyText,
    reveal,
    applyTheme,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
