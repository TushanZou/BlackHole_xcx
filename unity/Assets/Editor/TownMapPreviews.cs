using System;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using Debug = UnityEngine.Debug;
using Object = UnityEngine.Object;

namespace BlackHole
{
    public sealed class TownMapPreviews : IPreprocessBuildWithReport
    {
        public int callbackOrder { get { return 0; } }

        public void OnPreprocessBuild(BuildReport report)
        {
            if (SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null)
            {
                Debug.LogWarning("Map PNGs need a graphics device. Run BlackHole > Export Map PNGs with graphics enabled.");
                return;
            }
            Export();
        }

        [MenuItem("BlackHole/Export Map PNGs")]
        public static void Export()
        {
            if (SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null)
                throw new InvalidOperationException("Map export requires running the editor with graphics enabled.");
            var maps = MapAssets.LoadCatalog();
            var project = Path.GetDirectoryName(Application.dataPath);
            var repository = Path.GetDirectoryName(project);
            var output = Path.Combine(repository, "map-previews", "unity");
            ExportAnnotated(repository, output);

            string renderer = "";
            foreach (var asset in new[] { "Assets/Resources/TownSurface.shader", "Assets/Resources/TownShadows.shader", "Assets/Scripts/TownView.cs" })
                renderer += AssetDatabase.GetAssetDependencyHash(asset).ToString();
            renderer += PlayerSettings.colorSpace;
            var preview = EditorSceneManager.NewPreviewScene();
            try
            {
                var cameraObject = EditorUtility.CreateGameObjectWithHideFlags("BlackHole map export",
                    HideFlags.HideAndDontSave, typeof(Camera));
                UnityEngine.SceneManagement.SceneManager.MoveGameObjectToScene(cameraObject, preview);
                try
                {
                    var camera = cameraObject.GetComponent<Camera>();
                    foreach (var map in maps) ExportGameView(map.id, camera, output, renderer);
                    Debug.Log("Verified " + maps.Length * 2 + " map PNGs in " + output);
                }
                finally
                {
                    Object.DestroyImmediate(cameraObject);
                }
            }
            finally
            {
                EditorSceneManager.ClosePreviewScene(preview);
            }
        }

        private static void ExportGameView(string id, Camera camera, string output, string renderer)
        {
            var file = Path.Combine(output, id + "-game.png");
            var cache = Path.Combine(output, "." + id + "-game.hash");
            var source = renderer + AssetDatabase.GetAssetDependencyHash("Assets/Resources/Generated/Maps/" + id + ".bytes");
            if (File.Exists(file) && File.Exists(cache) && File.ReadAllText(cache) == source + FileHash(file)) return;
            var png = TownView.CaptureOverview(camera, MapAssets.LoadMap(id), 844);
            foreach (var name in new[] { "TownSurface", "TownShadows" })
            {
                if (ShaderUtil.ShaderHasError(Resources.Load<Shader>(name)))
                    throw new InvalidOperationException("Could not render " + id + " with " + name + ".");
            }
            var temporary = file + ".tmp";
            try
            {
                File.WriteAllBytes(temporary, png);
                if (File.Exists(file)) File.Replace(temporary, file, null);
                else File.Move(temporary, file);
                File.WriteAllText(cache, source + FileHash(file));
                Debug.Log("Exported " + id + "-game.png");
            }
            finally
            {
                if (File.Exists(temporary)) File.Delete(temporary);
            }
        }

        private static string FileHash(string file)
        {
            using (var hash = SHA256.Create())
            using (var stream = File.OpenRead(file))
                return Convert.ToBase64String(hash.ComputeHash(stream));
        }

        private static void ExportAnnotated(string repository, string output)
        {
            var node = Environment.GetEnvironmentVariable("BLACKHOLE_NODE");
            var info = new ProcessStartInfo
            {
                FileName = string.IsNullOrEmpty(node) ? "node" : node,
                WorkingDirectory = repository,
                Arguments = "\"tools/export-map-previews.cjs\" --view annotated --output \"" + output + "\"",
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8
            };
            using (var process = Process.Start(info))
            {
                var stdout = process.StandardOutput.ReadToEndAsync();
                var stderr = process.StandardError.ReadToEndAsync();
                if (!process.WaitForExit(480000))
                {
                    process.Kill();
                    throw new InvalidOperationException("Annotated map export exceeded eight minutes.");
                }
                if (process.ExitCode != 0)
                    throw new InvalidOperationException("Annotated map export failed: " + stderr.Result);
                Debug.Log(stdout.Result.Trim());
            }
        }
    }
}
