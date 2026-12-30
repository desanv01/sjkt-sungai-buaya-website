# Recover the campus image and crest

The clean source bundle and database snapshot omit the original PNG files in `web/public`. Both are required to serve the school site. Keep them and the private encrypted supplement out of Git, release archives and CI artifacts. Use the approved school originals. Never substitute a screenshot or a re-encoded image.

## Prepare a private supplement

Run from a trusted school release with Node 24.24.0. The arguments below are **absolute** paths. Provision two private directories outside the release and public folders. Keep them separate, with neither inside the other. Never use a symlink or junction in a path. Keep the key on an independently protected channel. The bundle and key filenames must be new.

- `SOURCE_PUBLIC` contains exactly `school-campus.png` and `school-crest.png`.
- `BUNDLE` is the new ciphertext path on approved backup storage.
- `KEY` is the new protected key path. This key is independent of the database recovery key.

```sh
umask 077
node ops/portable/artwork.cjs check "$SOURCE_PUBLIC"
node ops/portable/artwork.cjs seal "$SOURCE_PUBLIC" "$BUNDLE" "$KEY"
node ops/portable/artwork.cjs verify "$BUNDLE" "$KEY" "$SOURCE_PUBLIC"
```

Seal checks PNG structure, chunk checksums and decoded scanline layout. It encrypts the two original byte streams in a fixed order using AES-256-GCM, a fresh 32-byte key and a random nonce. It reads the saved files back, authenticates the bundle and compares the decrypted bytes with the source. Record the bundle SHA-256, image hashes, dimensions and sizes alongside the approved release and snapshot ID in the protected operator inventory. Do not log the key or publish the inventory.

Retain the original snapshot, supplement and corresponding keys through the school's approved custody process. The normal database backup does not regenerate this supplement. Seal a fresh pair under new filenames whenever either PNG changes. After an interrupted seal, preserve any partial output for review and choose new paths. Never replace the key for an existing bundle.

## Restore on a clean target

First verify the untouched source bundle. Obtain the matching supplement and key separately. Compare the verification result to the independent inventory before accepting any recovered artwork. Set `TARGET_PUBLIC` to the target release's absolute `web/public` path. The web directory must already exist. Run before the native build or serving the target.

```sh
node ops/portable/artwork.cjs verify "$BUNDLE" "$KEY"
node ops/portable/artwork.cjs restore "$BUNDLE" "$KEY" "$TARGET_PUBLIC"
node ops/portable/artwork.cjs verify "$BUNDLE" "$KEY" "$TARGET_PUBLIC"
node ops/portable/artwork.cjs check "$TARGET_PUBLIC"
```

Exit code zero indicates success. Restore authenticates and validates both images before creating the target directory or writing files. It refuses unexpected entries and rejects either mismatching image before writing its sibling. Each missing file is created exclusively and read back. A repeat restore of matching files returns `created: 0`. If interrupted after writing one file, repeat with the same verified bundle and key. On a mismatch, leave the existing files untouched and investigate the selected release or use a fresh target.

Check alone validates the local PNGs. Verify with the public directory also establishes byte equality against the authenticated bundle. After recovery, remove temporary access to the key according to the custody procedure. Keep the bundle and key outside every served path.

## CI

Run `node --test ops/portable/artwork.test.cjs`. It uses synthetic PNGs and an in-memory filesystem. Original artwork, backup devices and private keys are unnecessary.
