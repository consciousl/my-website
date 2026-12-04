const ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ESCAPE_MAP[character]);
}

function stripInlineMarkdown(value) {
  return String(value)
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
}

function stripTags(value) {
  return String(value).replace(/<[^>]*>/g, '').trim();
}

function createHeadingId(text, usedIds) {
  const base =
    stripInlineMarkdown(text)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'section';

  let id = base;
  let suffix = 2;
  while (usedIds.has(id)) {
    id = `${base}-${suffix}`;
    suffix += 1;
  }
  usedIds.add(id);
  return id;
}

function renderInline(raw) {
  const segments = String(raw).split(/(`[^`\n]+`)/g);

  return segments
    .map((segment) => {
      if (segment.startsWith('`') && segment.endsWith('`') && segment.length > 2) {
        return `<code>${escapeHtml(segment.slice(1, -1))}</code>`;
      }

      return escapeHtml(segment)
        .replace(
          /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
          '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>',
        )
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
        .replace(/~~([^~]+)~~/g, '<del>$1</del>');
    })
    .join('');
}

function isBlockStart(line) {
  return (
    /^\u0000CB\d+\u0000$/.test(line) ||
    /^#{1,4}\s+/.test(line) ||
    /^(?:-{3,}|\*{3,})$/.test(line) ||
    /^>\s?/.test(line) ||
    /^[-*]\s+/.test(line) ||
    /^\d+\.\s+/.test(line)
  );
}

/**
 * 把 Markdown 渲染成可安全插入页面的 HTML。
 * 支持标题、段落、列表、引用、代码块、行内代码、粗体、斜体、删除线和链接。
 * 原始 HTML 一律转义，避免内容注入脚本。
 */
export function renderMarkdown(markdown, options = {}) {
  const { stripLeadingH1 = false } = options;
  const codeBlocks = [];
  let source = String(markdown ?? '').replace(/\r\n?/g, '\n').trim();

  if (stripLeadingH1) {
    source = source.replace(/^#\s+[^\n]+\n+/, '');
  }

  source = source.replace(/```([^\n`]*)\n([\s\S]*?)```/g, (_match, language, code) => {
    const index = codeBlocks.length;
    const languageLabel = language.trim() || 'code';
    codeBlocks.push(
      `<figure class="code-block"><figcaption>${escapeHtml(languageLabel)}</figcaption>` +
        `<pre><code>${escapeHtml(code.replace(/\n$/, ''))}</code></pre>` +
        `<button class="copy-code" type="button" data-copy-code>复制</button></figure>`,
    );
    return `\n\u0000CB${index}\u0000\n`;
  });

  const lines = source.split('\n');
  const output = [];
  const toc = [];
  const usedIds = new Set();
  let index = 0;

  while (index < lines.length) {
    const line = lines[index].trim();

    if (!line) {
      index += 1;
      continue;
    }

    const codeToken = line.match(/^\u0000CB(\d+)\u0000$/);
    if (codeToken) {
      output.push(codeBlocks[Number(codeToken[1])]);
      index += 1;
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.+?)\s*#*$/);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2].trim();
      const id = createHeadingId(text, usedIds);
      const htmlText = renderInline(text);
      output.push(`<h${level} id="${id}">${htmlText}</h${level}>`);
      if (level === 2 || level === 3) {
        toc.push({ level, id, text: stripTags(htmlText) });
      }
      index += 1;
      continue;
    }

    if (/^(?:-{3,}|\*{3,})$/.test(line)) {
      output.push('<hr>');
      index += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quoteLines = [];
      while (index < lines.length && /^>\s?/.test(lines[index].trim())) {
        quoteLines.push(lines[index].trim().replace(/^>\s?/, ''));
        index += 1;
      }
      output.push(`<blockquote><p>${quoteLines.map(renderInline).join('<br>')}</p></blockquote>`);
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items = [];
      while (index < lines.length && /^[-*]\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^[-*]\s+/, ''));
        index += 1;
      }
      output.push(`<ul>${items.map((item) => `<li>${renderInline(item)}</li>`).join('')}</ul>`);
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items = [];
      while (index < lines.length && /^\d+\.\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^\d+\.\s+/, ''));
        index += 1;
      }
      output.push(`<ol>${items.map((item) => `<li>${renderInline(item)}</li>`).join('')}</ol>`);
      continue;
    }

    const paragraph = [];
    while (index < lines.length) {
      const candidate = lines[index].trim();
      if (!candidate || isBlockStart(candidate)) {
        break;
      }
      paragraph.push(candidate);
      index += 1;
    }
    if (paragraph.length > 0) {
      output.push(`<p>${paragraph.map(renderInline).join('<br>')}</p>`);
    }
  }

  let html = output.join('\n');
  html = html.replace(/\u0000CB(\d+)\u0000/g, (_match, codeIndex) => codeBlocks[Number(codeIndex)]);

  return { html, toc };
}

export function countReadingMinutes(markdown) {
  const text = String(markdown ?? '');
  const chineseCharacters = (text.match(/[\u3400-\u9fff]/g) || []).length;
  const words = (text.replace(/[\u3400-\u9fff]/g, ' ').match(/[A-Za-z0-9]+/g) || []).length;
  return Math.max(1, Math.round(chineseCharacters / 350 + words / 220));
}
