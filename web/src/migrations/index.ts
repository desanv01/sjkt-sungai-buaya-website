import * as migration_20261211_065909_school_core from './20261211_065909_school_core';
import * as migration_20261211_070322_release_and_editable_archive from './20261211_070322_release_and_editable_archive';

export const migrations = [
  {
    up: migration_20261211_065909_school_core.up,
    down: migration_20261211_065909_school_core.down,
    name: '20261211_065909_school_core',
  },
  {
    up: migration_20261211_070322_release_and_editable_archive.up,
    down: migration_20261211_070322_release_and_editable_archive.down,
    name: '20261211_070322_release_and_editable_archive'
  },
];
