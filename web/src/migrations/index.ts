import * as migration_20261211_065909_school_core from './20261211_065909_school_core';
import * as migration_20261211_070000_staff_invitation_pending from './20261211_070000_staff_invitation_pending';
import * as migration_20261211_070322_release_and_editable_archive from './20261211_070322_release_and_editable_archive';
import * as migration_20261211_073000_publication_schedules from './20261211_073000_publication_schedules';
import * as migration_20261211_080000_public_staff_profiles from './20261211_080000_public_staff_profiles';
import * as migration_20261211_083000_school_calendar from './20261211_083000_school_calendar';
import * as migration_20261211_090000_home_activity_photo_inheritance from './20261211_090000_home_activity_photo_inheritance';
import * as migration_20261212_100000_home_notice_inheritance from './20261212_100000_home_notice_inheritance';
import * as migration_20261212_110000_owner_site_links from './20261212_110000_owner_site_links';
import * as migration_20261212_114000_section_layout from './20261212_114000_section_layout';
import * as migration_20261212_120000_pending_staff_uploads from './20261212_120000_pending_staff_uploads';
import * as migration_20261212_140000_staff_google_identity from './20261212_140000_staff_google_identity';
import * as migration_20261212_160000_visit_counter from './20261212_160000_visit_counter';
import * as migration_20261212_170000_staff_revocation from './20261212_170000_staff_revocation';

import * as editions from './20261227_010000_home_editions';

import * as homeMedia from './20261227_030000_home_media';

import * as pageDesign from './20261227_040000_page_design';

import * as linkOptions from './20261227_050000_link_options';

export const migrations = [
  {
    up: migration_20261211_065909_school_core.up,
    down: migration_20261211_065909_school_core.down,
    name: '20261211_065909_school_core',
  },
  {
    up: migration_20261211_070000_staff_invitation_pending.up,
    down: migration_20261211_070000_staff_invitation_pending.down,
    name: '20261211_070000_staff_invitation_pending',
  },
  {
    up: migration_20261211_070322_release_and_editable_archive.up,
    down: migration_20261211_070322_release_and_editable_archive.down,
    name: '20261211_070322_release_and_editable_archive',
  },
  {
    up: migration_20261211_073000_publication_schedules.up,
    down: migration_20261211_073000_publication_schedules.down,
    name: '20261211_073000_publication_schedules',
  },
  {
    up: migration_20261211_080000_public_staff_profiles.up,
    down: migration_20261211_080000_public_staff_profiles.down,
    name: '20261211_080000_public_staff_profiles',
  },
  {
    up: migration_20261211_083000_school_calendar.up,
    down: migration_20261211_083000_school_calendar.down,
    name: '20261211_083000_school_calendar',
  },
  {
    up: migration_20261211_090000_home_activity_photo_inheritance.up,
    down: migration_20261211_090000_home_activity_photo_inheritance.down,
    name: '20261211_090000_home_activity_photo_inheritance',
  },
  {
    up: migration_20261212_100000_home_notice_inheritance.up,
    down: migration_20261212_100000_home_notice_inheritance.down,
    name: '20261212_100000_home_notice_inheritance',
  },
  {
    up: migration_20261212_110000_owner_site_links.up,
    down: migration_20261212_110000_owner_site_links.down,
    name: '20261212_110000_owner_site_links',
  },
  {
    up: migration_20261212_114000_section_layout.up,
    down: migration_20261212_114000_section_layout.down,
    name: '20261212_114000_section_layout',
  },
  {
    up: migration_20261212_120000_pending_staff_uploads.up,
    down: migration_20261212_120000_pending_staff_uploads.down,
    name: '20261212_120000_pending_staff_uploads',
  },
  {
    up: migration_20261212_140000_staff_google_identity.up,
    down: migration_20261212_140000_staff_google_identity.down,
    name: '20261212_140000_staff_google_identity',
  },
  {
    up: migration_20261212_160000_visit_counter.up,
    down: migration_20261212_160000_visit_counter.down,
    name: '20261212_160000_visit_counter',
  },
  {
    up: migration_20261212_170000_staff_revocation.up,
    down: migration_20261212_170000_staff_revocation.down,
    name: '20261212_170000_staff_revocation',
  },
  { up: editions.up, down: editions.down, name: '20261227_010000_home_editions' },

  { up: homeMedia.up, down: homeMedia.down, name: '20261227_030000_home_media' },
  { up: pageDesign.up, down: pageDesign.down, name: '20261227_040000_page_design' },
  { up: linkOptions.up, down: linkOptions.down, name: '20261227_050000_link_options' },
];
