import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ADDED_OPTIONS,
  CARD_SORT_OPTIONS,
  addedSince,
  allTags as collectTags,
  cardThumbUrl,
  cardsToCsv,
  cardsToHtml,
  cardsToText,
  cardsToVCard,
  companyCounts,
  exportFileName,
  filterCards,
  groupPairs,
  localDayBound,
  sortCards,
  withoutMine,
  type AddedWithin,
  type Card,
  type CardSort,
  type ListEntry,
} from '@roloai/shared';
import { subscribeToCards } from '../lib/cards';
import { downloadFile } from '../lib/backup';

type ExportFormat = 'text' | 'report' | 'csv' | 'vcf';

/** Both halves of a pair are selected together: the tile stands for the person, not one card. */
const idsOf = ({ card, partner }: ListEntry): string[] => (partner ? [card.id, partner.id] : [card.id]);

export default function CardListPage() {
  const [allCards, setAllCards] = useState<Card[]>([]);
  const [search, setSearch] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [company, setCompany] = useState('');
  const [sort, setSort] = useState<CardSort>('recent');
  const [added, setAdded] = useState<AddedWithin | 'custom' | ''>('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  // null when not selecting. Ids rather than tiles, so the selection survives a change of search
  // or filter: pick some from one company, then some from another.
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => subscribeToCards(setAllCards), []);

  // Your own card lives under "My Card", not among the people you know, so it is kept out of
  // the list, search, filters, option lists, pair grouping and the counts alike.
  const cards = useMemo(() => withoutMine(allCards), [allCards]);

  const allTags = useMemo(() => collectTags(cards), [cards]);
  const companies = useMemo(() => companyCounts(cards), [cards]);

  const addedRange = useMemo(() => {
    if (added === 'custom') {
      return { addedFrom: localDayBound(fromDate, 'start'), addedBefore: localDayBound(toDate, 'end') };
    }
    return added ? { addedFrom: addedSince(added, new Date()) } : {};
  }, [added, fromDate, toDate]);

  const { entries, matchCount } = useMemo(() => {
    const matches = filterCards(cards, {
      search,
      tag: activeTag ?? undefined,
      company: company || undefined,
      ...addedRange,
    });
    const matchIds = new Set(matches.map((c) => c.id));
    // Pair up the *whole* sorted library and filter the tiles afterwards: filtering first would
    // drop one half of a pair whenever only it matched (searching the English name, say) and
    // show the other half as if it had no partner.
    const grouped = groupPairs(sortCards(cards, sort)).filter(
      ({ card, partner }) => matchIds.has(card.id) || (partner && matchIds.has(partner.id))
    );
    return { entries: grouped, matchCount: matches.length };
  }, [cards, search, activeTag, company, sort, addedRange]);

  const isFiltering = Boolean(
    search.trim() || activeTag || company || addedRange.addedFrom !== undefined || addedRange.addedBefore !== undefined
  );

  // What an export carries: the selected cards that still exist, in the order the list shows.
  const selectedCards = useMemo(
    () => (selected ? sortCards(cards, sort).filter((c) => selected.has(c.id)) : []),
    [cards, sort, selected]
  );
  const selectedCount = useMemo(() => groupPairs(selectedCards).length, [selectedCards]);
  const allShownSelected = entries.length > 0 && entries.every(({ card }) => selected?.has(card.id));

  const toggle = (entry: ListEntry) => {
    setNotice(null);
    setSelected((prev) => {
      const next = new Set(prev);
      const ids = idsOf(entry);
      if (next.has(entry.card.id)) ids.forEach((id) => next.delete(id));
      else ids.forEach((id) => next.add(id));
      return next;
    });
  };

  const selectShown = (select: boolean) => {
    setNotice(null);
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of entries.flatMap(idsOf)) {
        if (select) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  };

  const stopSelecting = () => {
    setSelected(null);
    setNotice(null);
  };

  const handleExport = async (format: ExportFormat) => {
    const now = new Date();
    setNotice(null);
    if (format === 'text') {
      try {
        await navigator.clipboard.writeText(cardsToText(selectedCards));
        setNotice('Summary copied. Paste it into a message or an email.');
      } catch {
        // No clipboard access (an insecure origin, or permission refused): a file still works.
        downloadFile(exportFileName('txt', now), cardsToText(selectedCards), 'text/plain;charset=utf-8');
        setNotice('Copying was blocked, so the summary was downloaded instead.');
      }
    } else if (format === 'report') {
      const html = cardsToHtml(selectedCards, { printButton: true });
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
      // Left unrevoked: the report tab reads from this URL for as long as it stays open.
      if (!window.open(url, '_blank')) {
        downloadFile(exportFileName('html', now), cardsToHtml(selectedCards), 'text/html;charset=utf-8');
        setNotice('The browser blocked the new tab, so the report was downloaded instead.');
      }
    } else if (format === 'csv') {
      downloadFile(exportFileName('csv', now), cardsToCsv(selectedCards), 'text/csv;charset=utf-8');
    } else {
      // Without the photo links, as when sharing a single contact: they are for the owner only.
      const contacts = selectedCards.map((card) => ({ ...card, imageUrl: '' }));
      downloadFile(exportFileName('vcf', now), cardsToVCard(contacts), 'text/vcard');
    }
  };

  return (
    <div className="card-list-page">
      <header className="page-header">
        <h1>RoloAI</h1>
        <div className="header-actions">
          <span className="version">v{__APP_VERSION__}</span>
          <Link className="link-button my-card-link" to="/my-card">
            My Card
          </Link>
          <Link className="link-button" to="/settings">
            Settings
          </Link>
        </div>
      </header>

      <div className="filters">
        <div className="filter-row">
          <input
            className="search-input"
            placeholder="Search name, company, email, phone, notes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {companies.length > 0 && (
            <label className="sort-control">
              Company
              <select value={company} onChange={(e) => setCompany(e.target.value)}>
                <option value="">All companies</option>
                {companies.map((c) => (
                  <option key={c.company} value={c.company}>
                    {c.company} ({c.count})
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="sort-control">
            Added
            <select value={added} onChange={(e) => setAdded(e.target.value as AddedWithin | 'custom' | '')}>
              <option value="">Any time</option>
              {ADDED_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
              <option value="custom">Between dates…</option>
            </select>
          </label>
          {added === 'custom' && (
            <span className="sort-control">
              <input type="date" aria-label="Added from" value={fromDate} max={toDate || undefined} onChange={(e) => setFromDate(e.target.value)} />
              to
              <input type="date" aria-label="Added to" value={toDate} min={fromDate || undefined} onChange={(e) => setToDate(e.target.value)} />
            </span>
          )}
          <label className="sort-control">
            Sort by
            <select value={sort} onChange={(e) => setSort(e.target.value as CardSort)}>
              {CARD_SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {!selected && cards.length > 0 && (
            <button className="link-button" onClick={() => setSelected(new Set())}>
              Select
            </button>
          )}
        </div>
        {allTags.length > 0 && (
          <div className="tag-filters">
            <button
              className={`tag-chip ${activeTag === null ? 'active' : ''}`}
              onClick={() => setActiveTag(null)}
            >
              All
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                className={`tag-chip ${activeTag === tag ? 'active' : ''}`}
                onClick={() => setActiveTag(tag === activeTag ? null : tag)}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {selected && (
        <div className="selection-bar" role="region" aria-label="Selection">
          <div className="selection-bar-row">
            <strong aria-live="polite">{selectedCount} selected</strong>
            {entries.length > 0 && (
              <button className="link-button" onClick={() => selectShown(!allShownSelected)}>
                {allShownSelected ? 'Deselect' : 'Select'} all {entries.length} shown
              </button>
            )}
            {selected.size > 0 && (
              <button className="link-button" onClick={() => setSelected(new Set())}>
                Clear
              </button>
            )}
            <span className="selection-bar-spacer" />
            <button className="selection-action" disabled={!selectedCount} onClick={() => void handleExport('text')}>
              Copy summary
            </button>
            <button className="selection-action" disabled={!selectedCount} onClick={() => void handleExport('report')}>
              Open report
            </button>
            <button className="selection-action" disabled={!selectedCount} onClick={() => void handleExport('csv')}>
              Spreadsheet (.csv)
            </button>
            <button className="selection-action" disabled={!selectedCount} onClick={() => void handleExport('vcf')}>
              Contacts (.vcf)
            </button>
            <button className="link-button" onClick={stopSelecting}>
              Done
            </button>
          </div>
          <p className="selection-bar-note">
            {notice ??
              'The report shows the card photos by link and prints or saves as a PDF. Anyone you send it to can open those photos.'}
          </p>
        </div>
      )}

      {isFiltering && (
        <p className="result-count">
          {matchCount} of {cards.length} cards
        </p>
      )}

      {entries.length === 0 ? (
        <p className="empty">No cards found. Scan one from the iPhone app to see it here.</p>
      ) : (
        <div className="card-grid">
          {entries.map((entry) => {
            const { card, partner } = entry;
            const thumb = cardThumbUrl(card);
            const tile = (
              <>
                {thumb ? (
                  <img src={thumb} alt="" className="card-thumb" loading="lazy" decoding="async" />
                ) : (
                  <div className="card-thumb card-thumb-placeholder" />
                )}
                <div className="card-tile-body">
                  <div className="card-name">
                    {card.firstName} {card.lastName}
                  </div>
                  {partner && (
                    <div className="card-partner-name">
                      {partner.firstName} {partner.lastName}
                    </div>
                  )}
                  <div className="card-subtitle">
                    {[card.jobTitle, card.company].filter(Boolean).join(' · ')}
                  </div>
                </div>
              </>
            );
            if (!selected) {
              return (
                <Link key={card.id} to={`/cards/${card.id}`} className="card-tile">
                  {tile}
                </Link>
              );
            }
            // While selecting, a tile picks the card instead of opening it.
            const isSelected = selected.has(card.id);
            return (
              <button
                key={card.id}
                type="button"
                className={`card-tile card-tile-selectable ${isSelected ? 'selected' : ''}`}
                aria-pressed={isSelected}
                onClick={() => toggle(entry)}
              >
                <span className="card-tile-check" aria-hidden="true">
                  {isSelected ? '✓' : ''}
                </span>
                {tile}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
