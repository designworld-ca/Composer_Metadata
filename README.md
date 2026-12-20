# Composer Shared Metadata for Jellyfin

The **v1.2.3 plugin** stores shared composer biographies and portraits in a separate SQLite database. **Composer Browser v3.7.5** adds a Composers view to Jellyfin Web and lets administrators edit those records. Browsing leaves Jellyfin's catalog unchanged.

This repository targets Jellyfin 12.2 on Linux x64. The browser script and server plugin install separately. If you already run plugin v1.2.3, skip to the browser instructions.

## Install the server plugin

1. For an existing installation, stop Jellyfin and back up its configuration, including the entire `ComposerSharedMetadata/` directory under the plugins configuration path if present. Keep the database and any WAL and SHM files together. Restart Jellyfin.
2. In the Jellyfin dashboard, open Plugins → Repositories. Add the repository URL below, then open the plugin catalog and install **Composer Shared Metadata**. Use the [release page](https://github.com/designworld-ca/Composer_Metadata/releases/tag/v1.2.3) to check the Linux x64 installer.
3. Restart Jellyfin. Confirm plugin v1.2.3 is active and check the server log for `CSM100`.

Repository URL

```text
https://raw.githubusercontent.com/designworld-ca/Composer_Metadata/main/manifest.json
```

## Install Composer Browser v3.7.5

1. In JavaScript Injector, back up the existing Composer Browser entry if you have one.
2. Paste the entire [browser script](web/jellyfin_composers_api_browser_v3_7_5.js) into a new or existing entry. Keep only one Composer Browser entry enabled.
3. Save and reload Jellyfin Web with **Ctrl+Shift+R**. Run `window.__jfComposerApiV31.status().version` in the browser console and check for `3.7.5`.
4. Open Music → Composers. Check a saved biography and open an album. If no cover is available, the browser can display the album artist's portrait. This leaves the source artwork unchanged.

See [upgrade and rollback instructions](docs/UPDATE_NOTES.md), [logging](docs/LOGGING.md) and the [changelog](CHANGELOG.md).

## Validate a checkout

Run from the repository root with Node.js 18+, Python 3.11+ and the .NET 10 SDK. The .NET build restores its dependencies from NuGet. Tests use synthetic records and temporary storage.

```bash
sha256sum -c SHA256SUMS.txt
node --check web/jellyfin_composers_api_browser_v3_7_5.js
node tests/test_composer_api_v3_7_5.js
python3 tests/preflight_source.py --version 1.2.3
python3 tests/verify_structure.py
python3 -m unittest discover -s tests
dotnet build plugin/Jellyfin.Plugin.ComposerSharedMetadata.csproj -c Release
dotnet run --project tests/StoreSmoke.csproj -c Release
```

The source checksums cover the files listed in SHA256SUMS.txt. The release catalog, artwork and generated installer have separate lifecycles. See [build notes](BUILD_REQUIRED.txt) for installer verification.
