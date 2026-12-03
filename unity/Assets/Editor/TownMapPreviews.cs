using System;
using System.Diagnostics;
using System.IO;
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
        private const string MapAsset = "Generated/town";

        public int callbackOrder { get { return 0; } }

        public void OnPreprocessBuild(BuildReport report)
        {
            if (SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null)
            {
                Debug.LogWarning("Old Town PNGs need a graphics device. Run BlackHole > Export Map PNGs with graphics enabled.");
                return;
            }
            Export();
        }

        [MenuItem("BlackHole/Export Map PNGs")]
        public static void Export()
        {
            if (SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null)
                throw new InvalidOperationException("Map export requires running the editor with graphics enabled.");
            var map = Resources.Load<TextAsset>(MapAsset);
            if (map == null) throw new InvalidOperationException("Run node tools/export-unity-town.cjs before exporting map PNGs.");
            var project = Path.GetDirectoryName(Application.dataPath);
            var repository = Path.GetDirectoryName(project);
            var output = Path.Combine(repository, "map-previews", "unity");
            ExportAnnotated(repository, output);

            var data = JsonUtility.FromJson<TownData>(map.text);
            if (data == null || data.schema != 1) throw new InvalidOperationException("Unrecognized Old Town map data.");
            var preview = EditorSceneManager.NewPreviewScene();
            try
            {
                var cameraObject = EditorUtility.CreateGameObjectWithHideFlags("Old Town map export",
                    HideFlags.HideAndDontSave, typeof(Camera));
                UnityEngine.SceneManagement.SceneManager.MoveGameObjectToScene(cameraObject, preview);
                try
                {
                    var png = TownView.CaptureOverview(cameraObject.GetComponent<Camera>(), data, 844);
                    foreach (var name in new[] { "TownSurface", "TownShadows" })
                    {
                        if (ShaderUtil.ShaderHasError(Resources.Load<Shader>(name)))
                            throw new InvalidOperationException("Could not render the map with " + name + ". Check the shader compilation log.");
                    }
                    var file = Path.Combine(output, "town-game.png");
                    var temporary = file + ".tmp";
                    try
                    {
                        File.WriteAllBytes(temporary, png);
                        if (File.Exists(file)) File.Replace(temporary, file, null);
                        else File.Move(temporary, file);
                    }
                    finally
                    {
                        if (File.Exists(temporary)) File.Delete(temporary);
                    }
                    Debug.Log("Exported Old Town map PNGs to " + output);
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

        private static void ExportAnnotated(string repository, string output)
        {
            var node = Environment.GetEnvironmentVariable("BLACKHOLE_NODE");
            var info = new ProcessStartInfo
            {
                FileName = string.IsNullOrEmpty(node) ? "node" : node,
                WorkingDirectory = repository,
                Arguments = "\"tools/export-map-previews.cjs\" --map town --view annotated --output \"" + output + "\"",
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
                if (!process.WaitForExit(180000))
                {
                    process.Kill();
                    throw new InvalidOperationException("Annotated map export exceeded three minutes.");
                }
                if (process.ExitCode != 0)
                    throw new InvalidOperationException("Annotated map export failed: " + stderr.Result);
                Debug.Log(stdout.Result.Trim());
            }
        }
    }
}
