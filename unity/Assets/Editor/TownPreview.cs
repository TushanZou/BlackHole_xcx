using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEditor.Build.Reporting;
using UnityEngine;

namespace BlackHole
{
    public static class TownPreview
    {
        private const string ScenePath = "Assets/Generated/OldTown.unity";

        [MenuItem("BlackHole/Open Game")]
        private static void Open()
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
            Prepare();
            if (PlayModeWindow.GetViewType() != PlayModeWindow.PlayModeViewTypes.GameView)
                PlayModeWindow.SetViewType(PlayModeWindow.PlayModeViewTypes.GameView);
            PlayModeWindow.SetCustomRenderingResolution(780, 1688, "BlackHole HD");
        }

        public static void Prepare()
        {
            MapAssets.LoadCatalog();

            var existing = AssetDatabase.LoadAssetAtPath<SceneAsset>(ScenePath);
            if (existing != null) EditorSceneManager.OpenScene(ScenePath);
            else
            {
                if (!AssetDatabase.IsValidFolder("Assets/Generated")) AssetDatabase.CreateFolder("Assets", "Generated");
                var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
                var game = new GameObject("BlackHole camera", typeof(Camera), typeof(AudioListener), typeof(AudioSource));
                game.tag = "MainCamera";
                game.AddComponent<TownGame>();
                if (!EditorSceneManager.SaveScene(scene, ScenePath))
                    throw new System.InvalidOperationException("Could not save " + ScenePath);
            }

            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            PlayerSettings.defaultInterfaceOrientation = UIOrientation.Portrait;
            PlayerSettings.defaultScreenWidth = 390;
            PlayerSettings.defaultScreenHeight = 844;
            AssetDatabase.SaveAssets();
        }

        public static void VerifyMaps()
        {
            var maps = MapAssets.LoadCatalog();
            if (maps.Length != 11) throw new System.InvalidOperationException("Expected eleven maps.");
            var font = Resources.Load<Font>("BlackHoleUI");
            if (font == null) throw new System.InvalidOperationException("BlackHole UI font did not import.");
            foreach (var choice in maps)
            {
                foreach (char glyph in choice.name + choice.detail)
                    if (!font.HasCharacter(glyph)) throw new System.InvalidOperationException("Missing map label glyph: " + glyph);
                var data = MapAssets.LoadMap(choice.id);
                var world = new TownWorld(data);
                int present = System.Array.FindAll(world.Targets, target => target.Present).Length;
                if (present == 0 || data.interactions.Length < 2)
                    throw new System.InvalidOperationException("Incomplete map: " + choice.id);
                world.Start();
                world.Step(1d / 60, 0, 0);
                world.Reset();
                Debug.Log(choice.id + ": " + present + " initial objects, " + data.interactions.Length + " interactions.");
            }
        }

        public static void BuildWindows()
        {
            Prepare();
            string[] args = System.Environment.GetCommandLineArgs();
            int option = System.Array.IndexOf(args, "-blackHoleOutput");
            if (option < 0 || option + 1 >= args.Length)
                throw new System.ArgumentException("Specify a Windows executable with -blackHoleOutput.");
            string output = System.IO.Path.GetFullPath(args[option + 1]);
            System.IO.Directory.CreateDirectory(System.IO.Path.GetDirectoryName(output));
            var report = BuildPipeline.BuildPlayer(new[] { ScenePath }, output, BuildTarget.StandaloneWindows64, BuildOptions.None);
            if (report.summary.result != BuildResult.Succeeded)
                throw new System.InvalidOperationException("Windows build failed: " + report.summary.result);
            Debug.Log("Windows build: " + output + " (" + report.summary.totalSize + " bytes)");
        }
    }
}
