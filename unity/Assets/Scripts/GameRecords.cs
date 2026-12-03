using System.Globalization;
using UnityEngine;

namespace BlackHole
{
    internal static class GameRecords
    {
        private const string MapKey = "old-town-hole.map.v1";
        private const string MuteKey = "old-town-hole.mute.v1";
        private static string ScoreKey(string id) { return "old-town-hole.score.v1" + (id == "town" ? "" : "." + id); }

        public static int LastMap(MapChoice[] maps)
        {
            for (int i = 0; i < maps.Length; i++)
            {
                #if !UNITY_EDITOR && (UNITY_WEBGL || MINIGAME_SUBPLATFORM_WEIXIN)
                int native = MatchRecord(MapKey, maps[i].id);
                if (native == 1) return i;
                if (native == 0) continue;
                #endif
                if (PlayerPrefs.GetString(MapKey, "town") == maps[i].id) return i;
            }
            return 0;
        }

        public static int Best(string id) { return ReadInt(ScoreKey(id)); }
        public static bool Muted { get { return ReadInt(MuteKey) == 1; } }
        public static void SaveBest(string id, int value) { SaveInt(ScoreKey(id), value); }
        public static void SaveMute(bool muted) { SaveInt(MuteKey, muted ? 1 : 0); }

        private static int ReadInt(string key)
        {
            #if !UNITY_EDITOR && (UNITY_WEBGL || MINIGAME_SUBPLATFORM_WEIXIN)
            int native = ReadRecord(key);
            if (native >= 0) return native;
            #endif
            return PlayerPrefs.GetInt(key, 0);
        }

        public static void SaveMap(string id)
        {
            #if !UNITY_EDITOR && (UNITY_WEBGL || MINIGAME_SUBPLATFORM_WEIXIN)
            if (WriteRecord(MapKey, id) != 0) return;
            #endif
            PlayerPrefs.SetString(MapKey, id);
            PlayerPrefs.Save();
        }

        private static void SaveInt(string key, int value)
        {
            #if !UNITY_EDITOR && (UNITY_WEBGL || MINIGAME_SUBPLATFORM_WEIXIN)
            if (WriteRecord(key, value.ToString(CultureInfo.InvariantCulture)) != 0) return;
            #endif
            PlayerPrefs.SetInt(key, value);
            PlayerPrefs.Save();
        }

        #if !UNITY_EDITOR && (UNITY_WEBGL || MINIGAME_SUBPLATFORM_WEIXIN)
        [System.Runtime.InteropServices.DllImport("__Internal", EntryPoint = "BlackHoleReadRecord")]
        private static extern int ReadRecord(string key);
        [System.Runtime.InteropServices.DllImport("__Internal", EntryPoint = "BlackHoleMatchRecord")]
        private static extern int MatchRecord(string key, string value);
        [System.Runtime.InteropServices.DllImport("__Internal", EntryPoint = "BlackHoleWriteRecord")]
        private static extern int WriteRecord(string key, string value);
        #endif
    }
}
