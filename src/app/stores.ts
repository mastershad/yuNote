import { openMigratedDatabase } from '../db/connection';
import { createNotesStore } from '../state/notesStore';
import { createListsStore } from '../state/listsStore';
import { createClassesStore } from '../state/classesStore';
import {createInstallationSync,type InstallationSync} from '../sync/installationSync';
import { createMonetizationStore } from '../monetization/monetizationStore';
import { createPlayBillingAdapter, type BillingAdapter } from '../monetization/billing';
import { createGoogleAdsAdapter, type AdsAdapter } from '../monetization/ads';
import { bannerUnitId } from '../monetization/adConfig';

export interface AppStores {
  db: Awaited<ReturnType<typeof openMigratedDatabase>>;
  notes: ReturnType<typeof createNotesStore>;
  lists: ReturnType<typeof createListsStore>;
  classes: ReturnType<typeof createClassesStore>;
  monetization: ReturnType<typeof createMonetizationStore>;
  requestSync():void;
  close(): void;
}

export async function createAppStores(options:{
  installationSyncFactory?:(db:Awaited<ReturnType<typeof openMigratedDatabase>>)=>InstallationSync;
  monetizationDeps?:{ billing: BillingAdapter; ads: AdsAdapter };
}={}): Promise<AppStores> {
  const db = await openMigratedDatabase({
    name: 'yunote.sqlite',
    location: 'default',
  });
  const installationSync=(options.installationSyncFactory??createInstallationSync)(db);
  const requestSync=()=>{void installationSync.flushIfEnrolled().catch(()=>{/* Offline journal remains queued for the next trigger. */});};
  const notes = createNotesStore(db,requestSync);
  const lists = createListsStore(db,requestSync);
  const classes = createClassesStore(db);
  const monetization = createMonetizationStore({
    db,
    billing: options.monetizationDeps?.billing ?? createPlayBillingAdapter(),
    ads: options.monetizationDeps?.ads ?? createGoogleAdsAdapter(),
    adsAvailable: bannerUnitId(__DEV__) !== null,
  });

  try {
    await Promise.all([
      notes.getState().loadNotes({ classId: null, sort: 'date-desc' }),
      lists.getState().loadLists(),
      classes.getState().loadClasses(),
      // Before the first frame, so someone who bought "Remove ads" never sees a banner flash.
      monetization.getState().loadCached(),
    ]);
  } catch (error) {
    db.close();
    throw error;
  }

  return {
    db,
    notes,
    lists,
    classes,
    monetization,
    requestSync,
    close: () => {
      monetization.getState().stop();
      db.close();
    },
  };
}
