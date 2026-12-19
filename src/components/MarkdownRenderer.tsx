import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import {
  detectTextDirection,
  parseMarkdownBlocks,
  type InlineNode,
  type MarkdownBlock,
} from '../utils/markdownParser';

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div
      dir="ltr"
      className="my-3 overflow-hidden rounded-lg border border-slate-200 bg-slate-900 text-slate-100 dark:border-slate-700/80 dark:bg-slate-950"
    >
      <div className="flex items-center justify-between border-b border-slate-700/70 bg-slate-800/80 px-3.5 py-2 text-xs text-slate-300 dark:bg-slate-900">
        <span className="font-mono">{lang || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 whitespace-nowrap shrink-0"
          aria-label="کپی کد"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-teal-400" />
              <span>کپی شد</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>کپی</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 text-[13px] leading-relaxed font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(nodes: InlineNode[], keyPrefix: string): React.ReactNode[] {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (node.type) {
      case 'text':
        return <React.Fragment key={key}>{node.value}</React.Fragment>;
      case 'code':
        return (
          <code
            key={key}
            dir="ltr"
            className="mx-0.5 inline-block rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[0.875em] text-slate-800 dark:bg-slate-800 dark:text-slate-100"
          >
            {node.value}
          </code>
        );
      case 'bold':
        return (
          <strong key={key} className="font-semibold text-slate-900 dark:text-white">
            {renderInline(node.children, key)}
          </strong>
        );
      case 'italic':
        return (
          <em key={key} className="italic">
            {renderInline(node.children, key)}
          </em>
        );
      case 'strike':
        return (
          <del key={key} className="line-through opacity-75">
            {renderInline(node.children, key)}
          </del>
        );
      case 'link':
        return (
          <a
            key={key}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-teal-700 underline decoration-teal-700/40 underline-offset-2 transition-colors hover:text-teal-800 dark:text-teal-400 dark:decoration-teal-400/40 dark:hover:text-teal-300"
          >
            {renderInline(node.children, key)}
          </a>
        );
      default:
        return null;
    }
  });
}

function extractPlainText(nodes: InlineNode[]): string {
  return nodes
    .map((n) => {
      if (n.type === 'text' || n.type === 'code') return n.value;
      return extractPlainText(n.children);
    })
    .join('');
}

function renderBlock(block: MarkdownBlock, key: string): React.ReactNode {
  switch (block.type) {
    case 'code':
      return <CodeBlock key={key} lang={block.lang} code={block.code} />;
    case 'hr':
      return <hr key={key} className="my-4 border-slate-200 dark:border-slate-700/80" />;
    case 'heading': {
      const dir = detectTextDirection(extractPlainText(block.children));
      const sizeClass =
        block.level === 1
          ? 'text-xl font-bold mt-4 mb-2'
          : block.level === 2
            ? 'text-lg font-semibold mt-4 mb-2'
            : 'text-base font-semibold mt-3 mb-1.5';
      return (
        <h3
          key={key}
          dir={dir}
          className={`${sizeClass} text-slate-900 dark:text-slate-50 leading-snug`}
        >
          {renderInline(block.children, key)}
        </h3>
      );
    }
    case 'paragraph': {
      const dir = detectTextDirection(extractPlainText(block.children));
      return (
        <p
          key={key}
          dir={dir}
          className="my-2 whitespace-pre-wrap text-[15px] leading-[1.8] text-slate-800 dark:text-slate-200"
        >
          {renderInline(block.children, key)}
        </p>
      );
    }
    case 'list': {
      const ListTag = block.ordered ? 'ol' : 'ul';
      const listClass = block.ordered ? 'list-decimal' : 'list-disc';
      const sampleText = block.items.map(extractPlainText).join(' ');
      const dir = detectTextDirection(sampleText);
      return (
        <ListTag
          key={key}
          dir={dir}
          className={`${listClass} my-2.5 space-y-1.5 ${dir === 'rtl' ? 'pr-6' : 'pl-6'} text-[15px] leading-[1.75] text-slate-800 dark:text-slate-200`}
        >
          {block.items.map((item, idx) => (
            <li key={`${key}-li-${idx}`} className="marker:text-slate-400 dark:marker:text-slate-500">
              {renderInline(item, `${key}-li-${idx}`)}
            </li>
          ))}
        </ListTag>
      );
    }
    case 'blockquote':
      return (
        <blockquote
          key={key}
          className="my-3 rounded-lg border border-slate-200 bg-slate-100/70 px-4 py-2.5 text-slate-700 dark:border-slate-700/80 dark:bg-slate-800/50 dark:text-slate-300"
        >
          {block.blocks.map((b, idx) => renderBlock(b, `${key}-bq-${idx}`))}
        </blockquote>
      );
    case 'table':
      return (
        <div
          key={key}
          className="my-3 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700/80"
        >
          <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-700/80">
            <thead className="bg-slate-100 dark:bg-slate-800/80">
              <tr>
                {block.headers.map((h, idx) => (
                  <th
                    key={`${key}-th-${idx}`}
                    className="px-3.5 py-2.5 text-start font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap"
                  >
                    {renderInline(h, `${key}-th-${idx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white dark:divide-slate-800 dark:bg-slate-900/50">
              {block.rows.map((row, rIdx) => (
                <tr key={`${key}-tr-${rIdx}`}>
                  {row.map((cell, cIdx) => (
                    <td
                      key={`${key}-td-${rIdx}-${cIdx}`}
                      className="px-3.5 py-2 text-slate-700 dark:text-slate-300 tabular-nums"
                    >
                      {renderInline(cell, `${key}-td-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    default:
      return null;
  }
}

export function MarkdownRenderer({ content }: { content: string }) {
  const blocks = parseMarkdownBlocks(content);
  return <div className="min-w-0 break-words">{blocks.map((b, idx) => renderBlock(b, `b-${idx}`))}</div>;
}
