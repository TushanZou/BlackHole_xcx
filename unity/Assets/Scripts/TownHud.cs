using System;
using UnityEngine;

namespace BlackHole
{
    internal sealed class TownHud : IDisposable
    {
        public enum Action { None, Start, Pause, Resume, Restart, Mute }

        private readonly Font font;
        private readonly bool ownsFont;
        private readonly Texture2D panel, primary, secondary;
        private GUIStyle heading, small, score, button, plain;

        public TownHud(Font font)
        {
            this.font = font;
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
        private Rect StartRect { get { var safe = Safe; return new Rect(safe.center.x - 128, safe.yMax - 83, 256, 50); } }

        public bool ContainsControl(Vector2 screen, RoundPhase phase)
        {
            var point = new Vector2(screen.x, Screen.height - screen.y) / Scale;
            return PauseRect.Contains(point) || MuteRect.Contains(point) ||
                (phase == RoundPhase.Ready && StartRect.Contains(point));
        }

        public Action Draw(TownWorld world, int best, bool muted)
        {
            if (heading == null) InitializeStyles();
            var previous = GUI.matrix;
            GUI.matrix = Matrix4x4.Scale(new Vector3(Scale, Scale, 1));
            var safe = Safe;
            bool modal = world.Phase == RoundPhase.Paused || world.Phase == RoundPhase.Results;
            int seconds = (int)Math.Ceiling(world.Remaining);
            string time = (seconds / 60).ToString("00") + ":" + (seconds % 60).ToString("00");
            GUI.Box(new Rect(safe.x + 15, safe.y + 18, 150, 58), "", plain);
            GUI.Label(new Rect(safe.x + 27, safe.y + 24, 130, 18), "老城区   " + time, small);
            GUI.Label(new Rect(safe.x + 27, safe.y + 42, 130, 28), world.Score.ToString("N0"), score);
            bool pause = !modal && GUI.Button(PauseRect, "暂停", button);
            bool mute = GUI.Button(MuteRect, muted ? "静音" : "音效", button);
            var action = pause ? Action.Pause : mute ? Action.Mute : Action.None;

            if (world.Phase == RoundPhase.Ready)
            {
                GUI.Box(new Rect(safe.center.x - 146, safe.yMax - 181, 292, 152), "", plain);
                GUI.Label(new Rect(safe.center.x - 128, safe.yMax - 167, 256, 43), "吞噬黑洞", heading);
                GUI.Label(new Rect(safe.center.x - 128, safe.yMax - 124, 256, 26), "滑动移动，从街边小物开始", Centered(small));
                if (GUI.Button(StartRect, "开始游戏", PrimaryStyle())) action = Action.Start;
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
            }
            else
            {
                string notice = world.Notice;
                if (notice.Length == 0) notice = world.InteractionHint();
                if (notice.Length > 0)
                {
                    var rect = new Rect(safe.center.x - 164, safe.yMax - 78, 328, 42);
                    GUI.Box(rect, "", plain);
                    GUI.Label(rect, notice, Centered(small));
                }
            }
            GUI.matrix = previous;
            return action;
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
