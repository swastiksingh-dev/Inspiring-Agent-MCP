import type { ReactNode } from 'react';

/** Tiny Markdown renderer for taste.md and notes. React escapes all text — no raw HTML, no XSS. */
function inline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > cursor) nodes.push(text.slice(cursor, match.index));
    const token = match[0];
    if (token.startsWith('**')) nodes.push(<strong key={match.index}>{token.slice(2, -2)}</strong>);
    else if (token.startsWith('`'))
      nodes.push(
        <code key={match.index} className="rounded bg-raised px-1 font-mono text-[13px] text-accent">
          {token.slice(1, -1)}
        </code>,
      );
    else {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      const safeUrl = link?.[2] ?? '';
      const external = /^https?:\/\//i.test(safeUrl);
      nodes.push(
        <a
          key={match.index}
          href={external ? safeUrl : '#'}
          target={external ? '_blank' : undefined}
          rel={external ? 'noopener noreferrer' : undefined}
          className="text-accent-2 underline underline-offset-2"
        >
          {link?.[1] ?? token}
        </a>,
      );
    }
    cursor = match.index + token.length;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

export function Markdown({ source, className = '' }: { source: string; className?: string }) {
  const lines = source.split('\n');
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  let paragraph: string[] = [];

  const flushList = () => {
    if (list.length === 0) return;
    blocks.push(
      <ul key={`l-${blocks.length}`} className="my-2 list-disc space-y-1 pl-5">
        {list.map((item, index) => (
          <li key={index}>{inline(item.replace(/^[-*]\s+/, ''))}</li>
        ))}
      </ul>,
    );
    list = [];
  };
  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    blocks.push(
      <p key={`p-${blocks.length}`} className="my-2">
        {inline(paragraph.join(' '))}
      </p>,
    );
    paragraph = [];
  };

  for (const line of lines) {
    if (/^\s*$/.test(line)) {
      flushList();
      flushParagraph();
    } else if (/^#{1,4}\s/.test(line)) {
      flushList();
      flushParagraph();
      const level = line.match(/^#+/)?.[0].length ?? 1;
      const text = line.replace(/^#{1,4}\s+/, '');
      const Tag = (['h2', 'h3', 'h4', 'h5'] as const)[level - 1] ?? 'h5';
      blocks.push(
        <Tag key={`h-${blocks.length}`} className="mb-1 mt-4 font-mono font-semibold text-text first:mt-0">
          {inline(text)}
        </Tag>,
      );
    } else if (/^\s*[-*]\s/.test(line)) {
      flushParagraph();
      list.push(line);
    } else {
      flushList();
      paragraph.push(line.trim());
    }
  }
  flushList();
  flushParagraph();

  return <div className={`text-sm leading-6 text-text ${className}`}>{blocks}</div>;
}
