// 2026-12-20 • Use synthetic identities in the isolated SQLite smoke test.
/*
 * StoreSmoke v1.2.3. In temporary isolated directory only; never touches Jellyfin or production data.
 * Run: dotnet run --project tests/StoreSmoke.csproj -c Release
 * Confirms read-only no DB creation, key-revision conflicts, portrait preservation, blob retrieval.
 */
using Jellyfin.Plugin.ComposerSharedMetadata;

var directory = Path.Combine(Path.GetTempPath(), "jf-composer-plugin-smoke-" + Guid.NewGuid().ToString("N"));
try
{
    var store = new ComposerSqliteStore(directory);
    if (store.ReadAll().Count != 0 || File.Exists(store.DatabasePath)) throw new Exception("GET created database");
    var rejected = false;
    try { await store.SaveAsync("example", new ComposerEditRequest { Name = "Test", Overview = "Bio", ExpectedRevision = 0, ImageDataUrl = "data:image/png;base64,ZGF0YQ==" }); }
    catch (ArgumentException) { rejected = true; }
    if (!rejected || File.Exists(store.DatabasePath)) throw new Exception("Invalid image wrote database");
    var one = await store.SaveAsync("example composer", new ComposerEditRequest { Name = "Example Composer", Overview = "Biography one", ExpectedRevision = 0 });
    if (one.Conflict || one.Record?.Revision != 1) throw new Exception("Failed to save revision 1");
    var conflict = await store.SaveAsync("example composer", new ComposerEditRequest { Name = "Example Composer", Overview = "wrong", ExpectedRevision = 0 });
    if (!conflict.Conflict || store.ReadAll()["example composer"].Overview != "Biography one") throw new Exception("Missing revision guard");
    const string png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WlQS+EAAAAASUVORK5CYII=";
    var two = await store.SaveAsync("example composer", new ComposerEditRequest { Name = "Example Composer", Overview = "Biography two", ExpectedRevision = 1, ImageDataUrl = "data:image/png;base64," + png });
    if (two.Conflict || two.Record?.Revision != 2 || string.IsNullOrWhiteSpace(two.Record.ImageFile)) throw new Exception("Image upload failed");
    var portrait = store.ReadImage("example composer");
    if (portrait?.Mime != "image/png" || portrait.Value.Bytes.Length < 60) throw new Exception("Image retrieval failed");
    var three = await store.SaveAsync("example composer", new ComposerEditRequest { Name = "Example Composer", Overview = "Biography three", ExpectedRevision = 2 });
    if (three.Conflict || store.ReadImage("example composer") is null) throw new Exception("Omitted image cleared existing image");
    var person = await store.SaveAsync("person:f5f5f5f5f5f5f5f5f5f5f5f5f5f5f5f5", new ComposerEditRequest { Name = "3 Sample Voices", Overview = "Person overlay", ExpectedRevision = 0 });
    if (person.Record?.Revision != 1 || store.ReadAll().Count != 2) throw new Exception("Person overlay failed");
    Console.WriteLine("PASS: read-only GET, input validation, SQLite save, conflicts, image persistence, virtual and real-Person overlays");
}
finally
{
    if (Directory.Exists(directory)) Directory.Delete(directory, true);
}
