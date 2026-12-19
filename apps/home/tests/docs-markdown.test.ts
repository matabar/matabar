import path from 'node:path';
import {describe, expect, test} from 'bun:test';

import type {Root} from 'mdast';

import {
  docsUrl,
  remarkRepoDocs,
  rewriteHref,
  titleOf,
} from '../lib/docs-markdown';

const repo = path.resolve(process.cwd(), '../..');
const doc = (relative: string) => path.join(repo, 'docs', relative);

describe('titleOf', () => {
  test('takes the first heading as plain text', () => {
    expect(titleOf('# Sign-in (`identity-platform`)\n\nText.\n')).toBe(
      'Sign-in (identity-platform)',
    );
  });

  test('ignores lower headings and finds none without a title', () => {
    expect(titleOf('Intro\n\n## Section\n')).toBeUndefined();
  });
});

describe('docsUrl', () => {
  test('maps docs pages and folder indexes to /docs URLs', () => {
    expect(docsUrl(doc('index.md'))).toBe('/docs');
    expect(docsUrl(doc('infrastructure/index.md'))).toBe(
      '/docs/infrastructure',
    );
    expect(docsUrl(doc('apps/home.md'))).toBe('/docs/apps/home');
  });

  test('has no URL for files outside docs/ or that are not Markdown', () => {
    expect(docsUrl(path.join(repo, 'AGENTS.md'))).toBeUndefined();
    expect(docsUrl(doc('meta.json'))).toBeUndefined();
  });
});

describe('rewriteHref', () => {
  const from = doc('infrastructure/dns.md');

  test('points links between docs pages at /docs, keeping the anchor', () => {
    expect(rewriteHref('state-backend.md', from)).toBe(
      '/docs/infrastructure/state-backend',
    );
    expect(rewriteHref('../apps/home.md#roll-back', from)).toBe(
      '/docs/apps/home#roll-back',
    );
    expect(rewriteHref('../index.md', from)).toBe('/docs');
  });

  test('points other repository files at GitHub', () => {
    expect(rewriteHref('../../AGENTS.md#secrets', from)).toBe(
      'https://github.com/matabar/matabar/blob/main/AGENTS.md#secrets',
    );
    expect(rewriteHref('../../.claude/hooks/', from)).toBe(
      'https://github.com/matabar/matabar/blob/main/.claude/hooks/',
    );
  });

  test('leaves absolute URLs, site paths and anchors alone', () => {
    for (const href of ['https://example.com/a.md', '/login', '#top']) {
      expect(rewriteHref(href, from)).toBe(href);
    }
  });
});

describe('remarkRepoDocs', () => {
  test('drops the title heading and rewrites links', () => {
    const tree: Root = {
      type: 'root',
      children: [
        {type: 'heading', depth: 1, children: [{type: 'text', value: 'DNS'}]},
        {
          type: 'paragraph',
          children: [
            {
              type: 'link',
              url: 'state-backend.md',
              children: [{type: 'text', value: 'state'}],
            },
          ],
        },
        {type: 'definition', identifier: 'x', url: '../../AGENTS.md'},
      ],
    };
    remarkRepoDocs()(tree, {path: doc('infrastructure/dns.md')});
    expect(tree.children.map(node => node.type)).toEqual([
      'paragraph',
      'definition',
    ]);
    expect(JSON.stringify(tree)).toContain(
      '/docs/infrastructure/state-backend',
    );
    expect(JSON.stringify(tree)).toContain(
      'https://github.com/matabar/matabar/blob/main/AGENTS.md',
    );
  });

  test('sets the frontmatter title from the first heading', () => {
    const tree: Root = {type: 'root', children: []};
    const data: {frontmatter?: Record<string, unknown>} = {};
    remarkRepoDocs()(tree, {
      path: doc('infrastructure/dns.md'),
      value: '# DNS (`dns-zone`)\n\nText.\n',
      data,
    });
    expect(data.frontmatter).toEqual({title: 'DNS (dns-zone)'});
  });
});
