using System;
using UnityEngine;

namespace BlackHole
{
    internal sealed class TownHud : IDisposable
    {
        public enum Action { None, Start, Pause, Resume, Restart, Mute, ChooseMap, Stress, Probe }

        private readonly Font font;
        private readonly bool ownsFont;
        private readonly Texture2D panel, primary, secondary;
        private GUIStyle heading, small, score, button, plain;
        private bool choosingMap;
        private string reportTitle;
        private string[] reportRows;
        public bool ModalOpen { get { return choosingMap || reportRows != null; } }
        public int SelectedMap { get; private set; }

        public TownHud(Font font)
        {
            this.font = font != null ? font : Resources.Load<Font>("BlackHoleUI");
            #if UNITY_EDITOR_WIN || UNITY_STANDALONE_WIN
            if (this.font == null)
            {
                this.font = Font.CreateDynamicFontFromOSFont(new[] { "Microsoft YaHei", "SimHei" }, 16);
                ownsFont = this.font != null;
            }
            #endif
            panel = Rounded(new Color32(16, 33, 31, 237));
            primary = Rounded(new Color32(165, 223, 196, 255));
            secondary = Rounded(new Color32(48, 74, 68, 255));
        }

        public float Scale { get { return Mathf.Min(Screen.width / 390f, Screen.height / 640f); } }
        private Rect Safe
        {
            get
            {
                var area = Screen.safeArea;
                return new Rect(area.x / Scale, (Screen.height - area.yMax) / Scale, area.width / Scale, area.height / Scale);
            }
        }

        private Rect PauseRect { get { var safe = Safe; return new Rect(safe.xMax - 119, safe.y + 18, 49, 36); } }
        private Rect MuteRect { get { var safe = Safe; return new Rect(safe.xMax - 64, safe.y + 18, 49, 36); } }
        private Rect StartRect { get { var safe = Safe; return new Rect(safe.center.x - 128, safe.yMax - 83, 154, 50); } }
        private Rect MapRect { get { var safe = Safe; return new Rect(safe.center.x + 34, safe.yMax - 83, 94, 50); } }
        private Rect StressRect { get { var safe = Safe; return new Rect(safe.center.x - 114, safe.yMax - 202, 110, 30); } }
        private Rect ProbeRect { get { var safe = Safe; return new Rect(safe.center.x + 4, safe.yMax - 202, 110, 30); } }

        public bool ContainsControl(Vector2 screen, RoundPhase phase)
        {
            var point = new Vector2(screen.x, Screen.height - screen.y) / Scale;
            return ModalOpen || PauseRect.Contains(point) || MuteRect.Contains(point) ||
                (phase == RoundPhase.Ready && (StartRect.Contains(point) || MapRect.Contains(point) ||
                StressRect.Contains(point) || ProbeRect.Contains(point)));
        }

        public void CloseMapPicker() { choosingMap = false; }

        public void ShowMessage(string title, string[] rows)
        {
            reportTitle = title;
            reportRows = rows;
        }

        public Action Draw(TownWorld world, int best, bool muted, MapChoice[] maps, int selected, string diagnostic)
        {
            if (heading == null) InitializeStyles();
            var previous = GUI.matrix;
            GUI.matrix = Matrix4x4.Scale(new Vector3(Scale, Scale, 1));
            try
            {
                if (choosingMap) return DrawMapPicker(maps, selected);
                if (reportRows != null) return DrawReport();
                return DrawRound(world, best, muted, maps[selected], diagnostic);
            }
            finally { GUI.matrix = previous; }
        }

        private Action DrawRound(TownWorld world, int best, bool muted, MapChoice map, string diagnostic)
        {
            var safe = Safe;
            bool modal = world.Phase == RoundPhase.Paused || world.Phase == RoundPhase.Results;
            int seconds = (int)Math.Ceiling(world.Remaining);
            string time = (seconds / 60).ToString("00") + ":" + (seconds % 60).ToString("00");
            GUI.Box(new Rect(safe.x + 15, safe.y + 18, 150, 58), "", plain);
            GUI.Label(new Rect(safe.x + 27, safe.y + 24, 136, 18), map.name + "  " + time, small);
            GUI.Label(new Rect(safe.x + 27, safe.y + 42, 130, 28), world.Score.ToString("N0"), score);
            bool pause = !modal && GUI.Button(PauseRect, "暂停", button);
            bool mute = GUI.Button(MuteRect, muted ? "静音" : "音效", button);
            var action = pause ? Action.Pause : mute ? Action.Mute : Action.None;

            if (diagnostic != null)
            {
                var rect = new Rect(safe.center.x - 165, safe.yMax - 78, 330, 44);
                GUI.Box(rect, "", plain);
                GUI.Label(rect, diagnostic, Centered(small));
            }
            else if (world.Phase == RoundPhase.Ready)
            {
                GUI.Box(new Rect(safe.center.x - 146, safe.yMax - 181, 292, 152), "", plain);
                GUI.Label(new Rect(safe.center.x - 128, safe.yMax - 167, 256, 43), "吞噬黑洞", heading);
                GUI.Label(new Rect(safe.center.x - 128, safe.yMax - 124, 256, 26), "滑动移动，从街边小物开始", Centered(small));
                if (GUI.Button(StartRect, "开始游戏", PrimaryStyle())) action = Action.Start;
                if (GUI.Button(MapRect, "换地图", button)) choosingMap = true;
                if (GUI.Button(StressRect, "压力测试", button)) action = Action.Stress;
                if (GUI.Button(ProbeRect, "卡顿诊断", button)) action = Action.Probe;
            }
            else if (modal)
            {
                var card = new Rect(safe.center.x - 147, safe.center.y - 103, 294, 206);
                bool ended = world.Phase == RoundPhase.Results;
                GUI.Box(card, "", plain);
                GUI.Label(new Rect(card.x, card.y + 14, card.width, 46), ended ? "对局结束" : "游戏暂停", heading);
                GUI.Label(new Rect(card.x, card.y + 66, card.width, 27), ended
                    ? "得分 " + world.Score.ToString("N0") + "   最高 " + best.ToString("N0")
                    : "当前得分 " + world.Score.ToString("N0"), Centered(small));
                if (GUI.Button(new Rect(card.x + 22, card.y + 104, 250, 42), ended ? "再来一局" : "继续游戏", PrimaryStyle()))
                    action = ended ? Action.Restart : Action.Resume;
                if (!ended && GUI.Button(new Rect(card.x + 22, card.y + 153, 250, 38), "重新开始", button))
                    action = Action.Restart;
                if (ended && GUI.Button(new Rect(card.x + 22, card.y + 153, 250, 38), "换地图", button))
                    choosingMap = true;
            }
            else
            {
                string notice = world.Notice;
                if (notice.Length == 0) notice = world.JourneyNotice;
                if (notice.Length == 0) notice = world.InteractionHint();
                if (notice.Length == 0 && world.Pulse > .15 && world.LastUnlocked != null)
                    notice = "现在可以吞噬 " + world.LastUnlocked.label;
                if (notice.Length == 0 && world.Phase == RoundPhase.Running && world.BlockedBySize != null)
                    notice = "黑洞 " + (Math.Floor(world.Radius * 20 + 1e-8) / 10).ToString("0.0") +
                        " m · 吞噬 ≥ " + world.BlockedBySize.Data.diameter.ToString("0.##") + " m";
                if (notice.Length > 0)
                {
                    var rect = new Rect(safe.center.x - 164, safe.yMax - 78, 328, 42);
                    GUI.Box(rect, "", plain);
                    GUI.Label(rect, notice, Centered(small));
                }
            }
            return action;
        }

        private Action DrawMapPicker(MapChoice[] maps, int selected)
        {
            var safe = Safe;
            float width = Mathf.Min(358, safe.width - 18);
            float row = Mathf.Min(39, (safe.height - 106) / maps.Length);
            float height = 84 + row * maps.Length;
            var card = new Rect(safe.center.x - width * .5f, safe.center.y - height * .5f, width, height);
            GUI.Box(card, "", plain);
            GUI.Label(new Rect(card.x + 14, card.y + 9, width - 28, 43), "选择地图", heading);
            for (int i = 0; i < maps.Length; i++)
            {
                var area = new Rect(card.x + 13, card.y + 51 + i * row, width - 26, row - 4);
                if (GUI.Button(area, "", i == selected ? PrimaryStyle() : button))
                {
                    choosingMap = false;
                    SelectedMap = i;
                    return Action.ChooseMap;
                }
                var foreground = GUI.color;
                if (i == selected) GUI.color = new Color(.23f, .35f, .29f);
                GUI.Label(new Rect(area.x + 9, area.y, 82, area.height), maps[i].name, small);
                GUI.Label(new Rect(area.x + 91, area.y, area.width - 95, area.height), maps[i].detail, small);
                GUI.color = foreground;
            }
            if (GUI.Button(new Rect(card.x + 13, card.yMax - 32, width - 26, 27), "返回", button)) choosingMap = false;
            return Action.None;
        }

        private Action DrawReport()
        {
            var safe = Safe;
            float width = Mathf.Min(safe.width - 22, 360);
            float height = 102 + reportRows.Length * 27;
            var panel = new Rect(safe.center.x - width * .5f, safe.center.y - height * .5f, width, height);
            GUI.Box(panel, "", plain);
            GUI.Label(new Rect(panel.x, panel.y + 8, width, 40), reportTitle, heading);
            for (int i = 0; i < reportRows.Length; i++)
                GUI.Label(new Rect(panel.x + 14, panel.y + 51 + i * 27, width - 28, 27), reportRows[i], Centered(small));
            if (GUI.Button(new Rect(panel.x + 15, panel.yMax - 42, width - 30, 32), "关闭", button))
                reportRows = null;
            return Action.None;
        }

        private GUIStyle centeredSmall, primaryButton;

        private GUIStyle Centered(GUIStyle style)
        {
            if (centeredSmall == null) centeredSmall = new GUIStyle(style) { alignment = TextAnchor.MiddleCenter };
            return centeredSmall;
        }

        private GUIStyle PrimaryStyle()
        {
            if (primaryButton == null)
            {
                primaryButton = new GUIStyle(button);
                primaryButton.normal.background = primaryButton.hover.background = primaryButton.active.background = primary;
                primaryButton.normal.textColor = primaryButton.hover.textColor = primaryButton.active.textColor =
                    new Color32(14, 48, 39, 255);
            }
            return primaryButton;
        }

        private void InitializeStyles()
        {
            Font selected = font != null ? font : GUI.skin.font;
            heading = new GUIStyle(GUI.skin.label) { font = selected, fontSize = 31, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleCenter };
            small = new GUIStyle(GUI.skin.label) { font = selected, fontSize = 14, alignment = TextAnchor.MiddleLeft };
            score = new GUIStyle(small) { fontSize = 22, fontStyle = FontStyle.Bold };
            heading.normal.textColor = score.normal.textColor = new Color32(240, 249, 225, 255);
            small.normal.textColor = new Color32(187, 220, 205, 255);
            plain = new GUIStyle { border = new RectOffset(12, 12, 12, 12) };
            plain.normal.background = panel;
            button = new GUIStyle(GUI.skin.button) { font = selected, fontSize = 15, border = plain.border };
            button.normal.background = button.hover.background = button.active.background = secondary;
            button.normal.textColor = button.hover.textColor = button.active.textColor = Color.white;
        }

        private static Texture2D Rounded(Color color)
        {
            const int size = 32;
            const float r = 10;
            var texture = new Texture2D(size, size, TextureFormat.RGBA32, false);
            var pixels = new Color[size * size];
            for (int y = 0; y < size; y++)
                for (int x = 0; x < size; x++)
                {
                    float dx = Mathf.Max(0, Mathf.Abs(x + .5f - size / 2f) - (size / 2f - r));
                    float dy = Mathf.Max(0, Mathf.Abs(y + .5f - size / 2f) - (size / 2f - r));
                    var pixel = color;
                    pixel.a *= Mathf.Clamp01(r + .5f - Mathf.Sqrt(dx * dx + dy * dy));
                    pixels[y * size + x] = pixel;
                }
            texture.SetPixels(pixels);
            texture.wrapMode = TextureWrapMode.Clamp;
            texture.Apply(false, true);
            return texture;
        }

        public void Dispose()
        {
            if (ownsFont) UnityEngine.Object.Destroy(font);
            UnityEngine.Object.Destroy(panel);
            UnityEngine.Object.Destroy(primary);
            UnityEngine.Object.Destroy(secondary);
        }
    }
}
