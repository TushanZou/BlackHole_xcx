using System;
using System.IO;
using System.IO.Compression;
using UnityEngine;

namespace BlackHole
{
    public static class MapAssets
    {
        public static MapChoice[] LoadCatalog()
        {
            var asset = Resources.Load<TextAsset>("Generated/maps");
            if (asset == null) throw new InvalidOperationException("Run node tools/export-unity-town.cjs to generate the maps.");
            try
            {
                var catalog = JsonUtility.FromJson<MapCatalog>(asset.text);
                if (catalog == null || catalog.maps == null || catalog.maps.Length == 0)
                    throw new InvalidDataException("The map catalog is empty.");
                return catalog.maps;
            }
            finally { Resources.UnloadAsset(asset); }
        }

        public static TownData LoadMap(string id)
        {
            var asset = Resources.Load<TextAsset>("Generated/Maps/" + id);
            if (asset == null) throw new InvalidOperationException("Missing game map: " + id);
            try
            {
                using (var input = new MemoryStream(asset.bytes))
                using (var compressed = new GZipStream(input, CompressionMode.Decompress))
                using (var json = new StreamReader(compressed))
                {
                    var data = JsonUtility.FromJson<TownData>(json.ReadToEnd());
                    if (data == null || data.schema != 2 || data.id != id)
                        throw new InvalidDataException("Unrecognized map data: " + id);
                    return data;
                }
            }
            finally { Resources.UnloadAsset(asset); }
        }
    }
}
