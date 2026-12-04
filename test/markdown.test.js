import test from 'node:test';
import assert from 'node:assert/strict';
import { countReadingMinutes, renderMarkdown } from '../lib/markdown.js';

test('Markdown 渲染常见块级与行内语法', () => {
  const { html, toc } = renderMarkdown(
    [
      '# 页面标题',
      '',
      '这是一个 **重点**，还有 `inline code`。',
      '',
      '## 第一节',
      '',
      '- 第一项',
      '- 第二项',
      '',
      '### 小节',
      '',
      '> 一段引用',
      '',
      '```js',
      'const value = "<script>";',
      '```',
      '',
      '[链接](https://example.com)',
    ].join('\n'),
  );

  assert.match(html, /<h2 id="第一节">第一节<\/h2>/);
  assert.match(html, /<h3 id="小节">小节<\/h3>/);
  assert.match(html, /<strong>重点<\/strong>/);
  assert.match(html, /<code>inline code<\/code>/);
  assert.match(html, /<ul><li>第一项<\/li><li>第二项<\/li><\/ul>/);
  assert.match(html, /<blockquote><p>一段引用<\/p><\/blockquote>/);
  assert.match(html, /<figure class="code-block">/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /href="https:\/\/example.com"/);
  assert.deepEqual(
    toc.map((item) => [item.level, item.text]),
    [
      [2, '第一节'],
      [3, '小节'],
    ],
  );
});

test('Markdown 会转义原始 HTML，并限制链接协议', () => {
  const { html } = renderMarkdown(
    '<script>alert(1)</script>\n\n[危险](javascript:alert(1))\n\n[正常](https://example.com?a=1&b=2)',
  );

  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /href="javascript:/);
  assert.match(html, /href="https:\/\/example.com\?a=1&amp;b=2"/);
});

test('stripLeadingH1 会去掉正文开头的重复标题', () => {
  const { html } = renderMarkdown('# 重复标题\n\n正文内容。\n\n## 小节', {
    stripLeadingH1: true,
  });

  assert.doesNotMatch(html, /重复标题/);
  assert.match(html, /正文内容。/);
  assert.match(html, /id="小节"/);
});

test('重复标题会生成唯一锚点', () => {
  const { html, toc } = renderMarkdown('## 同名\n\n## 同名');
  assert.match(html, /id="同名"/);
  assert.match(html, /id="同名-2"/);
  assert.equal(toc.length, 2);
});

test('阅读时长至少有 1 分钟', () => {
  assert.equal(countReadingMinutes(''), 1);
  assert.ok(countReadingMinutes('一段很短的文字') >= 1);
});
