import type { Card } from './index';
import { displayName, mailtoUrl, websiteUrl } from './links';
import { groupPairs, type ListEntry } from './pairing';

/**
 * A handful of cards written up for other people to read: the contacts from a trip or an event,
 * pasted into a message or opened as a page. Unlike the CSV and vCard exports, which are for
 * machines, these are laid out to be read.
 */

export interface ReportOptions {
  /** Heading for the report. Defaults to a count ("12 contacts"). */
  title?: string;
  /** Formats a day for display. Defaults to the reader's locale, e.g. "Dec 3, 2026". */
  formatDate?: (millis: number) => string;
  /** HTML only: leave the card photos out. */
  withoutPhotos?: boolean;
  /** HTML only: a Print button, for a report opened in a browser tab (it needs script to work). */
  printButton?: boolean;
}

let dayFormat: Intl.DateTimeFormat | undefined;
function defaultFormatDate(millis: number): string {
  dayFormat ??= new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  return dayFormat.format(millis);
}

/** One person as the report shows them. A Japanese/English pair of cards is one person. */
interface Person {
  name: string;
  role: string;
  emails: string[];
  phones: { label: string; number: string }[];
  website: string;
  address: string;
  tags: string[];
  /** Where and when: "Nagoya Expo · Nagoya, Aichi · Dec 3, 2026", or just the day it was added. */
  met: string;
  /** "Met" only when the card says where; a bare date is when it was added, which is all we know. */
  metLabel: 'Met' | 'Added';
  notes: string;
  images: string[];
  addedAt: number;
}

const clean = (value: string | undefined): string => (value ?? '').trim();

/** Distinct non-blank values, first occurrence first, compared without regard to case. */
function distinct(values: (string | undefined)[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const value = clean(raw);
    const key = value.toLowerCase();
    if (!value || seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }
  return result;
}

function personOf({ card, partner }: ListEntry, formatDate: (millis: number) => string): Person {
  const cards = partner ? [card, partner] : [card];
  // The two halves of a pair usually print the same numbers; compare digits so "+81 3-1234" and
  // "+81 (3) 1234" list once.
  const phones: Person['phones'] = [];
  const seenPhones = new Set<string>();
  for (const phone of cards.flatMap((c) => c.phones)) {
    const number = clean(phone.number);
    const key = number.replace(/\D/g, '') || number;
    if (!number || seenPhones.has(key)) continue;
    seenPhones.add(key);
    phones.push({ label: clean(phone.label), number });
  }
  const addedAt = Math.min(...cards.map((c) => c.createdAt));
  const where = distinct(cards.flatMap((c) => [c.event, c.metPlace]));
  return {
    name: distinct(cards.map(displayName)).join(' / '),
    role: distinct(cards.flatMap((c) => [[clean(c.jobTitle), clean(c.company)].filter(Boolean).join(' · ')])).join(' / '),
    emails: distinct(cards.flatMap((c) => c.emails.map((e) => e.address))),
    phones,
    website: distinct(cards.map((c) => c.website))[0] ?? '',
    address: distinct(cards.map((c) => c.address)).join(' / '),
    tags: distinct(cards.flatMap((c) => c.tags)),
    met: [...where, formatDate(addedAt)].join(' · '),
    metLabel: where.length ? 'Met' : 'Added',
    notes: distinct(cards.map((c) => c.notes)).join('\n'),
    images: distinct(cards.flatMap((c) => [c.imageUrl, c.imageBackUrl])),
    addedAt,
  };
}

function peopleOf(cards: Card[], formatDate: (millis: number) => string): Person[] {
  return groupPairs(cards).map((entry) => personOf(entry, formatDate));
}

function heading(people: Person[], options: ReportOptions): { title: string; subtitle: string } {
  const formatDate = options.formatDate ?? defaultFormatDate;
  const count = `${people.length} ${people.length === 1 ? 'contact' : 'contacts'}`;
  let span = '';
  if (people.length) {
    const first = formatDate(Math.min(...people.map((p) => p.addedAt)));
    const last = formatDate(Math.max(...people.map((p) => p.addedAt)));
    span = first === last ? `added ${first}` : `added ${first} – ${last}`;
  }
  const title = clean(options.title);
  return title
    ? { title, subtitle: [count, span].filter(Boolean).join(', ') }
    : { title: count, subtitle: span };
}

/** "work" is what nearly every number on a business card is, so it goes without saying. */
const phoneText = (phone: { label: string; number: string }): string =>
  phone.label && phone.label.toLowerCase() !== 'work' ? `${phone.number} (${phone.label})` : phone.number;

/**
 * The selection as plain text, for pasting into a message or an email. Blank fields are left out
 * rather than shown as empty labels.
 */
export function cardsToText(cards: Card[], options: ReportOptions = {}): string {
  const people = peopleOf(cards, options.formatDate ?? defaultFormatDate);
  const { title, subtitle } = heading(people, options);
  const blocks = people.map((person, i) => {
    const lines = [
      person.role,
      ...person.emails,
      ...person.phones.map(phoneText),
      person.website,
      person.address.replace(/\s*\n\s*/g, ', '),
      person.tags.length ? `Tags: ${person.tags.join(', ')}` : '',
      `${person.metLabel}: ${person.met}`,
      person.notes ? `Notes: ${person.notes.replace(/\s*\n\s*/g, ' / ')}` : '',
    ].filter(Boolean);
    return [`${i + 1}. ${person.name}`, ...lines.map((line) => `   ${line}`)].join('\n');
  });
  return [subtitle ? `${title} (${subtitle})` : title, ...blocks].join('\n\n') + '\n';
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** A card's own text is someone else's: only http(s) image links are ever written into the page. */
const safeImage = (url: string): boolean => /^https?:\/\//i.test(url);

const REPORT_CSS = `
:root { color-scheme: light; }
body { font: 14px/1.45 -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Hiragino Sans', 'Noto Sans JP', sans-serif; color: #111; background: #fff; margin: 0; padding: 24px; }
main { max-width: 860px; margin: 0 auto; }
h1 { font-size: 22px; margin: 0; }
.sub { color: #666; margin: 4px 0 20px; }
.person { display: flex; gap: 16px; padding: 14px 0; border-top: 1px solid #ddd; break-inside: avoid; }
.info { flex: 1; min-width: 0; }
.name { font-size: 16px; font-weight: 600; }
.role { color: #444; }
.lines { margin: 6px 0 0; padding: 0; list-style: none; overflow-wrap: anywhere; }
.lines .k { color: #777; }
.notes { white-space: pre-wrap; }
.photos { display: flex; flex-direction: column; gap: 6px; width: 220px; flex: none; }
.photos img { width: 100%; border: 1px solid #ddd; border-radius: 6px; }
a { color: #0a58ca; text-decoration: none; }
.print { float: right; font: inherit; padding: 6px 14px; border-radius: 8px; border: 1px solid #bbb; background: #f4f4f4; cursor: pointer; }
@media (max-width: 560px) { .person { flex-direction: column; } .photos { width: 100%; max-width: 320px; } }
@media print { body { padding: 0; } .print { display: none; } .photos { width: 180px; } }
`;

/**
 * The selection as one self-contained page: it opens in any browser, prints cleanly (and so saves
 * as a PDF), and can be sent as a file. Photos are linked, not embedded, like every other export:
 * the page shows them only while online, and anyone holding it can open them.
 */
export function cardsToHtml(cards: Card[], options: ReportOptions = {}): string {
  const people = peopleOf(cards, options.formatDate ?? defaultFormatDate);
  const { title, subtitle } = heading(people, options);
  const line = (label: string, html: string) => `<li><span class="k">${label}</span> ${html}</li>`;

  const sections = people.map((person) => {
    const emails = person.emails.map((address) => {
      const href = mailtoUrl(address);
      return href ? `<a href="${escapeHtml(href)}">${escapeHtml(address)}</a>` : escapeHtml(address);
    });
    const site = websiteUrl(person.website);
    const lines = [
      emails.length ? line('Email', emails.join(', ')) : '',
      person.phones.length ? line('Phone', person.phones.map((p) => escapeHtml(phoneText(p))).join(', ')) : '',
      person.website
        ? line('Web', site ? `<a href="${escapeHtml(site)}">${escapeHtml(person.website)}</a>` : escapeHtml(person.website))
        : '',
      person.address ? line('Address', escapeHtml(person.address.replace(/\s*\n\s*/g, ', '))) : '',
      person.tags.length ? line('Tags', escapeHtml(person.tags.join(', '))) : '',
      line(person.metLabel, escapeHtml(person.met)),
      person.notes ? line('Notes', `<span class="notes">${escapeHtml(person.notes)}</span>`) : '',
    ].filter(Boolean);
    const images = options.withoutPhotos ? [] : person.images.filter(safeImage);
    return [
      '<section class="person">',
      '<div class="info">',
      `<div class="name">${escapeHtml(person.name)}</div>`,
      person.role ? `<div class="role">${escapeHtml(person.role)}</div>` : '',
      `<ul class="lines">${lines.join('')}</ul>`,
      '</div>',
      images.length
        ? `<div class="photos">${images.map((url) => `<img src="${escapeHtml(url)}" alt="" loading="lazy">`).join('')}</div>`
        : '',
      '</section>',
    ]
      .filter(Boolean)
      .join('\n');
  });

  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    `<style>${REPORT_CSS}</style>`,
    '</head>',
    '<body>',
    '<main>',
    options.printButton ? '<button class="print" onclick="window.print()">Print / Save as PDF</button>' : '',
    `<h1>${escapeHtml(title)}</h1>`,
    `<p class="sub">${escapeHtml(subtitle)}</p>`,
    ...sections,
    '</main>',
    '</body>',
    '</html>',
    '',
  ]
    .filter((part, i, all) => part || i === all.length - 1)
    .join('\n');
}

/** `YYYY-MM-DD` in the name, like the other exports. `extension` without the dot. */
export function exportFileName(extension: 'html' | 'csv' | 'vcf' | 'txt', date: Date): string {
  return `roloai-contacts-${date.toISOString().slice(0, 10)}.${extension}`;
}

/**
 * The "Added" filter: how far back to look. A trip is the usual reason to ask ("everyone I met
 * in Nagoya"), and cards are scanned as they're received, so when a card was added stands in for
 * when its owner was met.
 */
export type AddedWithin = 'today' | '3d' | '7d' | '30d';

export const ADDED_OPTIONS: { value: AddedWithin; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '3d', label: 'Last 3 Days' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
];

const DAYS_BACK: Record<AddedWithin, number> = { today: 0, '3d': 3, '7d': 7, '30d': 30 };

/**
 * The start of the window, in local time: midnight today, or midnight that many days ago. Whole
 * days, and today on top of them — the day after a three-day trip, "Last 3 Days" still has to
 * reach the trip's first morning.
 */
export function addedSince(within: AddedWithin, now: Date): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - DAYS_BACK[within]).getTime();
}

/**
 * A `<input type="date">` value ("2026-12-03") as the local midnight that starts that day, or
 * the one that ends it. `new Date("2026-12-03")` would be UTC midnight — in Japan, 9am.
 */
export function localDayBound(value: string, edge: 'start' | 'end'): number | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return undefined;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  return new Date(year, month - 1, day + (edge === 'end' ? 1 : 0)).getTime();
}
