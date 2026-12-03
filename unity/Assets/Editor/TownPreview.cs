using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace BlackHole
{
    public static class TownPreview
    {
        private const string ScenePath = "Assets/Generated/OldTown.unity";

        [MenuItem("BlackHole/Open Old Town")]
        private static void Open()
        {
            if (EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) Prepare();
        }

        public static void Prepare()
        {
            if (Resources.Load<TextAsset>("Generated/town") == null)
                throw new System.InvalidOperationException("Run node tools/export-unity-town.cjs from the repository root first.");

            var existing = AssetDatabase.LoadAssetAtPath<SceneAsset>(ScenePath);
            if (existing != null) EditorSceneManager.OpenScene(ScenePath);
            else
            {
                if (!AssetDatabase.IsValidFolder("Assets/Generated")) AssetDatabase.CreateFolder("Assets", "Generated");
                var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
                var game = new GameObject("Old Town camera", typeof(Camera), typeof(AudioListener), typeof(AudioSource));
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
    }
}
