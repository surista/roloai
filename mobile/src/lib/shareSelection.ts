import { ActionSheetIOS, Alert, Share } from 'react-native';
import {
  cardsToCsv,
  cardsToHtml,
  cardsToText,
  cardsToVCard,
  exportFileName,
  groupPairs,
  type Card,
} from '@roloai/shared';
import { FILE_UTI, shareTextFile } from './shareFile';

/**
 * The share menu for a selection of cards: the same people in four shapes, depending on who is
 * going to read them. `cards` in the order they should appear.
 */
export function presentSelectionShareMenu(cards: Card[]): void {
  const now = new Date();
  const people = groupPairs(cards).length;
  const options: { label: string; run: () => Promise<unknown> }[] = [
    // Text goes to the share sheet as text, not as a file, so it lands in a message as its body.
    { label: 'Summary (Text)', run: () => Share.share({ message: cardsToText(cards) }) },
    {
      label: 'Report with Photos (.html)',
      run: () => shareTextFile(exportFileName('html', now), cardsToHtml(cards), FILE_UTI.html),
    },
    {
      label: 'Spreadsheet (.csv)',
      run: () => shareTextFile(exportFileName('csv', now), cardsToCsv(cards), FILE_UTI.csv),
    },
    {
      label: 'Contacts (.vcf)',
      // Without the photo links, as when sharing a single contact.
      run: () =>
        shareTextFile(
          exportFileName('vcf', now),
          cardsToVCard(cards.map((card) => ({ ...card, imageUrl: '' }))),
          FILE_UTI.vcard
        ),
    },
  ];

  ActionSheetIOS.showActionSheetWithOptions(
    {
      title: `Share ${people} ${people === 1 ? 'Contact' : 'Contacts'}`,
      message: 'The report links to the card photos. Anyone you send it to can open them.',
      options: [...options.map((o) => o.label), 'Cancel'],
      cancelButtonIndex: options.length,
    },
    async (index) => {
      const choice = options[index];
      if (!choice) return;
      try {
        await choice.run();
      } catch (e) {
        console.error('Share failed:', e);
        Alert.alert('Couldn’t Share', 'Something went wrong opening the share sheet.');
      }
    }
  );
}
