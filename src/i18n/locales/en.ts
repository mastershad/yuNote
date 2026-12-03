/**
 * Canonical English UI copy -- the source of truth for every translation
 * key. Every other locale is typed `Record<keyof typeof en, string>`, so
 * adding or removing a key here is a compile error in all 11 other locale
 * files until they match. `{placeholder}` tokens are filled in by
 * `t(key, params)`; `<base>.one/.few/.many` triples are read by
 * `plural(base, count)` (see translator.ts for which bucket is which).
 */
export const en = {
  'common.cancel': 'Cancel',
  'common.close': 'Close',
  'common.delete': 'Delete',
  'common.undo': 'Undo',
  'common.untitled': 'Untitled',

  'app.loading': 'Opening your notes…',
  'app.startupFailed': "Couldn't open your notes",
  'app.retry': 'Retry',
  'app.unknownError': 'Unknown error',
  'app.tabNotes': 'Notes',
  'app.tabLists': 'Lists',

  'ads.removeAds': 'Remove ads',
  'ads.privacySettings': 'Privacy settings',
  'ads.purchasePending': 'Payment pending…',
  'ads.purchaseFailed': "Purchase didn't go through",

  'notes.title': 'Notes',
  'notes.subtitle': 'Your thoughts, always at hand.',
  'notes.emptyTitle': 'Your notes will appear here',
  'notes.emptyBody': 'Save your first thought — it stays on your phone.',
  'notes.emptyNote': 'Empty note',
  'notes.add': 'Add note',
  'notes.loadFailed': "Couldn't load notes",
  'notes.dropDelete': '🗑 Delete',
  'notes.dropAllNotes': '↑ All notes',

  'classes.defaultName': 'New class',
  'classes.back': 'Back',
  'classes.emptyTitle': 'This class is empty',
  'classes.emptyBody': 'Drag a note here from the main screen.',
  'classes.noteCount.one': '{count} note',
  'classes.noteCount.few': '{count} notes',
  'classes.noteCount.many': '{count} notes',

  'noteEditor.newTitle': 'New note',
  'noteEditor.editTitle': 'Edit note',
  'noteEditor.done': 'Done',
  'noteEditor.titlePlaceholder': 'Title',
  'noteEditor.bodyPlaceholder': 'Start writing…',
  'noteEditor.deleteNote': 'Delete note',
  'noteEditor.deleteConfirmTitle': 'Delete note?',
  'noteEditor.deleteConfirmBody': "This can't be undone.",
  'noteEditor.saveFailed': "Couldn't save the note",
  'noteEditor.deleteFailed': "Couldn't delete the note",

  'lists.title': 'Lists',
  'lists.subtitle': 'Plans, shopping and things that matter.',
  'lists.emptyTitle': 'Create your first list',
  'lists.emptyBody': 'Add items and check off what’s done.',
  'lists.partnerList': 'Partner list',
  'lists.progress': '{completed} of {total} done',
  'lists.add': 'Add list',
  'lists.newEyebrow': 'NEW LIST',
  'lists.newTitle': 'What should it be called?',
  'lists.namePlaceholder': 'For example, Groceries',
  'lists.create': 'Create',
  'lists.nameRequired': 'Enter a list name',
  'lists.loadFailed': "Couldn't load lists",
  'lists.createFailed': "Couldn't create the list",

  'listEditor.newItemPlaceholder': 'New item',
  'listEditor.empty': 'Add the first item to the list.',
  'listEditor.itemRemoved': 'Item deleted',
  'listEditor.completedBy': 'Completed by: {name}',
  'listEditor.itemRequired': 'Enter a list item',
  'listEditor.deleteConfirmTitle': 'Delete list?',
  'listEditor.deleteConfirmBody': 'All items in this list will be deleted.',
  'listEditor.loadFailed': "Couldn't open the list",
  'listEditor.addFailed': "Couldn't add the item",
  'listEditor.removeFailed': "Couldn't delete the item",
  'listEditor.undoFailed': "Couldn't undo the deletion",
  'listEditor.deleteFailed': "Couldn't delete the list",
};
