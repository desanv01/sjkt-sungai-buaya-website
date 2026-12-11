import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function requireOrder(records, collection) {
  for (const [index, record] of records.entries()) {
    assert.equal(record.position, index + 1, collection + ' position differs from source order.');
  }
}

export function inspectPublishedInventory(inventory) {
  assert.equal(inventory.schemaVersion, 1, 'Unsupported published inventory version.');
  const { pages, assetReferences } = inventory;
  requireOrder(pages, 'Page');

  const ids = new Set();
  function remember(record) {
    assert.equal(typeof record.sourceId, 'string', 'Every record needs a source identity.');
    assert.ok(record.sourceId.length > 0, 'A source identity cannot be empty.');
    assert.ok(!ids.has(record.sourceId), 'Duplicate source identity in the published inventory.');
    ids.add(record.sourceId);
  }

  const routes = new Set();
  const pageIds = new Set(pages.map((page) => page.sourceId));
  const assetIds = new Set();
  const placementIds = new Set();
  const counts = { pages: pages.length, sections: 0, galleries: 0, slides: 0, inline: 0, background: 0, widgets: 0, video: 0 };

  for (const asset of assetReferences) {
    remember(asset);
    assetIds.add(asset.sourceId);
  }

  function inspectPlacement(placement, section, gallery) {
    remember(placement);
    assert.equal(placement.sectionId, section.sourceId, 'Placement belongs to a different section.');
    if (gallery) {
      assert.equal(placement.galleryId, gallery.sourceId, 'Slide belongs to a different gallery.');
    }
    if (placement.assetRef != null) {
      assert.ok(assetIds.has(placement.assetRef), 'Placement refers to a missing media record.');
    }
    placementIds.add(placement.sourceId);
  }

  for (const page of pages) {
    remember(page);
    assert.ok(!routes.has(page.publishedRoute), 'Duplicate published route.');
    routes.add(page.publishedRoute);
    if (page.parentId != null) {
      assert.ok(page.parentId !== page.sourceId && pageIds.has(page.parentId), 'Invalid page parent.');
    }
    requireOrder(page.sections, 'Section');

    for (const section of page.sections) {
      remember(section);
      counts.sections++;
      requireOrder(section.galleries, 'Gallery');

      for (const gallery of section.galleries) {
        remember(gallery);
        assert.equal(gallery.sectionId, section.sourceId, 'Gallery belongs to a different section.');
        counts.galleries++;
        requireOrder(gallery.slides, 'Slide');
        for (const slide of gallery.slides) {
          inspectPlacement(slide, section, gallery);
          counts.slides++;
        }
      }

      for (const placement of section.placements) {
        assert.ok(['background', 'inline', 'video'].includes(placement.kind), 'Unknown placement kind.');
        inspectPlacement(placement, section);
        counts[placement.kind]++;
      }
      for (const widget of section.widgets) {
        remember(widget);
        assert.equal(widget.sectionId, section.sourceId, 'Widget belongs to a different section.');
        counts.widgets++;
      }
    }
  }

  for (const asset of assetReferences) {
    for (const placementId of asset.placementIds) {
      assert.ok(placementIds.has(placementId), 'A media reference points to a missing placement.');
    }
  }

  for (const [name, total] of Object.entries(counts)) {
    assert.equal(total, inventory.counts[name], 'Count mismatch for ' + name + '.');
  }
  return { counts, mediaReferences: assetReferences.length, placementIdentityDigest: createHash('sha256').update(JSON.stringify([...placementIds])).digest('hex') };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv.length !== 3) throw new Error('Usage: node scripts/migration/inspect-published-inventory.mjs <inventory.json>');
  const inventory = JSON.parse(await readFile(process.argv[2], 'utf8'));
  console.log(JSON.stringify(inspectPublishedInventory(inventory), null, 2));
}
