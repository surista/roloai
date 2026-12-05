import { describe, expect, it } from 'vitest';
import { addedSince, cardsToHtml, cardsToText, localDayBound } from './report';
import { filterCards } from './search';
import { card } from './testCards';

const formatDate = (millis: number) => new Date(millis).toISOString().slice(0, 10);

const taro = card({
  id: 'en',
  pairedWith: 'ja',
  firstName: 'Taro',
  lastName: 'Yamada',
  jobTitle: 'Sales Manager',
  company: 'Acme KK',
  phones: [
    { label: 'work', number: '+81 52-123-4567' },
    { label: 'mobile', number: '+81 90-1111-2222' },
  ],
  emails: [{ label: 'work', address: 'taro@acme.co.jp' }],
  website: 'acme.co.jp',
  event: 'Nagoya Expo',
  metPlace: 'Nagoya, Aichi',
  notes: 'Wants a demo\nin January',
  imageUrl: 'https://example.com/front.jpg',
  createdAt: Date.UTC(2026, 11, 2, 3),
});
const taroJa = card({
  id: 'ja',
  pairedWith: 'en',
  firstName: '太郎',
  lastName: '山田',
  company: 'アクメ株式会社',
  phones: [{ label: 'work', number: '+81 (52) 123 4567' }],
  emails: [{ label: 'work', address: 'Taro@acme.co.jp' }],
  createdAt: Date.UTC(2026, 11, 2, 4),
});
const ann = card({
  firstName: 'Ann',
  lastName: '<Lee>',
  notes: '<script>alert(1)</script>',
  imageUrl: 'javascript:alert(1)',
  createdAt: Date.UTC(2026, 11, 4, 3),
});

describe('cardsToText', () => {
  const text = cardsToText([taro, taroJa, ann], { title: 'Nagoya', formatDate });

  it('heads the list with the count and the dates covered', () => {
    expect(text.split('\n')[0]).toBe('Nagoya (2 contacts, added 2026-12-02 – 2026-12-04)');
  });

  it('shows a paired card once, with both names and no repeated details', () => {
    expect(text).toContain('1. Taro Yamada / 太郎 山田');
    expect(text).toContain('Sales Manager · Acme KK / アクメ株式会社');
    expect(text.match(/taro@acme/gi)).toHaveLength(1);
    expect(text.match(/123.4567/g)).toHaveLength(1);
    expect(text).toContain('+81 90-1111-2222 (mobile)');
    expect(text).toContain('Met: Nagoya Expo · Nagoya, Aichi · 2026-12-02');
    expect(text).toContain('Notes: Wants a demo / in January');
  });

  it('leaves blank fields out', () => {
    const block = text.slice(text.indexOf('2. Ann'));
    expect(block.trim().split('\n')).toEqual(['2. Ann <Lee>', '   Added: 2026-12-04', '   Notes: <script>alert(1)</script>']);
  });

  it('counts without a title', () => {
    expect(cardsToText([ann], { formatDate }).split('\n')[0]).toBe('1 contact (added 2026-12-04)');
  });
});

describe('cardsToHtml', () => {
  const html = cardsToHtml([taro, taroJa, ann], { formatDate });

  it('escapes card text and drops image links that are not http(s)', () => {
    expect(html).toContain('Ann &lt;Lee&gt;');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('javascript:');
  });

  it('links emails, websites and photos', () => {
    expect(html).toContain('<a href="mailto:taro@acme.co.jp">');
    expect(html).toContain('<a href="https://acme.co.jp">');
    expect(html).toContain('<img src="https://example.com/front.jpg"');
    expect(cardsToHtml([taro], { withoutPhotos: true })).not.toContain('<img');
  });

  it('has a print button only when asked', () => {
    expect(html).not.toContain('<button');
    expect(cardsToHtml([ann], { printButton: true })).toContain('window.print()');
  });
});

describe('added filter', () => {
  it('starts whole local days back', () => {
    const now = new Date(2026, 11, 5, 15, 30);
    expect(addedSince('today', now)).toBe(new Date(2026, 11, 5).getTime());
    expect(addedSince('3d', now)).toBe(new Date(2026, 11, 2).getTime());
    // Across a month boundary.
    expect(addedSince('7d', now)).toBe(new Date(2026, 10, 28).getTime());
  });

  it('reads date inputs as local days', () => {
    expect(localDayBound('2026-12-03', 'start')).toBe(new Date(2026, 11, 3).getTime());
    expect(localDayBound('2026-12-03', 'end')).toBe(new Date(2026, 11, 4).getTime());
    expect(localDayBound('', 'start')).toBeUndefined();
  });

  it('keeps cards inside the window', () => {
    const early = card({ createdAt: 100 });
    const mid = card({ createdAt: 200 });
    const late = card({ createdAt: 300 });
    expect(filterCards([early, mid, late], { addedFrom: 200 })).toEqual([mid, late]);
    expect(filterCards([early, mid, late], { addedFrom: 200, addedBefore: 300 })).toEqual([mid]);
  });
});
