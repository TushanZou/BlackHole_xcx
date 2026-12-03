using UnityEngine;

namespace BlackHole
{
    [RequireComponent(typeof(Camera), typeof(AudioSource))]
    public sealed class TownGame : MonoBehaviour
    {
        [SerializeField] private Font interfaceFont = null;

        private const int Mouse = -1;
        private const int NoPointer = -2;
        private TownData data;
        private TownWorld world;
        private TownView view;
        private TownHud hud;
        private MapChoice[] maps;
        private TownDiagnostics diagnostics;
        private int mapIndex, pendingMap = -1;
        private AudioSource audioSource;
        private AudioClip lightSwallow, heavySwallow;
        private int pointer = NoPointer, best;
        private Vector2 origin, direction;
        private Vector2 lastPointerPosition;
        private bool muted, skipFrame;
        private float forwardScale;
        private bool moved;

        private void Awake()
        {
            Application.targetFrameRate = 60;
            Input.multiTouchEnabled = true;
            audioSource = GetComponent<AudioSource>();
            lightSwallow = Resources.Load<AudioClip>("Generated/swallow-light");
            heavySwallow = Resources.Load<AudioClip>("Generated/swallow-heavy");
            muted = GameRecords.Muted;
            try
            {
                maps = MapAssets.LoadCatalog();
                SetMap(GameRecords.LastMap(maps));
                hud = new TownHud(interfaceFont);
            }
            catch (System.Exception error)
            {
                Debug.LogException(error, this);
                enabled = false;
            }
        }

        private void SetMap(int index)
        {
            var next = MapAssets.LoadMap(maps[index].id);
            var nextWorld = new TownWorld(next);
            var nextView = new TownView(GetComponent<Camera>(), next);
            if (world != null) world.Captured -= PlaySwallow;
            if (view != null) view.Dispose();
            mapIndex = index;
            data = next;
            world = nextWorld;
            view = nextView;
            forwardScale = new Vector3(data.cameraOffset[0], data.cameraOffset[1], data.cameraOffset[2]).magnitude /
                data.cameraOffset[1];
            world.Captured += PlaySwallow;
            best = GameRecords.Best(data.id);
            skipFrame = true;
            ClearPointer();
        }

        private void ChangeMap()
        {
            int index = pendingMap;
            pendingMap = -1;
            try
            {
                if (mapIndex != index)
                {
                    SetMap(index);
                    GameRecords.SaveMap(data.id);
                }
                else Restart();
            }
            catch (System.Exception error)
            {
                Debug.LogException(error, this);
                hud.ShowMessage("地图加载失败", new[] { "请重新选择地图。" });
            }
        }

        private void Restart()
        {
            ClearPointer();
            world.Reset();
            view.ResetZoom();
        }

        private void Update()
        {
            if (pendingMap >= 0) ChangeMap();
            if (hud.ModalOpen) return;
            double dt = skipFrame ? 0 : Time.unscaledDeltaTime;
            skipFrame = false;
            if (diagnostics != null && !diagnostics.Manual)
            {
                diagnostics.Advance(world, dt);
                return;
            }
            ReadInput();
            double distance = data.moveSpeed * System.Math.Min(dt, .05);
            if (direction != Vector2.zero && distance > 0) world.Start();
            var previous = world.Phase;
            double x = world.X, z = world.Z;
            world.Step(dt, direction.x * distance, direction.y * distance);
            moved = world.X != x || world.Z != z;
            if (diagnostics == null && previous != RoundPhase.Results && world.Phase == RoundPhase.Results && world.Score > best)
            {
                best = world.Score;
                GameRecords.SaveBest(data.id, best);
            }
        }

        private void LateUpdate()
        {
            view.SetReducedResolution(diagnostics != null && diagnostics.Reduced);
            view.Draw(world, world.Phase == RoundPhase.Paused ? 0 : Mathf.Min(.05f, Time.unscaledDeltaTime));
            if (diagnostics == null) return;
            diagnostics.Record(world, Time.unscaledDeltaTime, view.VisibleCount, pointer != NoPointer && direction != Vector2.zero, moved);
            if (diagnostics.Finished) FinishDiagnostics(true);
        }

        private void ReadInput()
        {
            if (world.Phase != RoundPhase.Ready && world.Phase != RoundPhase.Running)
            {
                ClearPointer();
                return;
            }
            if (Input.touchCount > 0)
            {
                if (pointer == Mouse) ClearPointer();
                for (int i = 0; i < Input.touchCount; i++)
                {
                    var touch = Input.GetTouch(i);
                    if (touch.phase == TouchPhase.Began) BeginPointer(touch.fingerId, touch.position);
                    if (touch.fingerId != pointer) continue;
                    if (touch.phase == TouchPhase.Ended || touch.phase == TouchPhase.Canceled) ClearPointer();
                    else Point(touch.position);
                }
                return;
            }
            if (pointer >= 0) ClearPointer();
            if (Input.GetMouseButtonDown(0)) BeginPointer(Mouse, Input.mousePosition);
            if (pointer == Mouse)
            {
                if (Input.GetMouseButton(0)) Point(Input.mousePosition);
                else ClearPointer();
                return;
            }
            float x = (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow) ? 1 : 0)
                - (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow) ? 1 : 0);
            float y = (Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow) ? 1 : 0)
                - (Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow) ? 1 : 0);
            SetDirection(new Vector2(x, y));
        }

        private void BeginPointer(int id, Vector2 position)
        {
            if (pointer != NoPointer || hud.ContainsControl(position, world.Phase)) return;
            pointer = id;
            origin = lastPointerPosition = position;
            direction = Vector2.zero;
        }

        private void Point(Vector2 position)
        {
            if (diagnostics != null && position != lastPointerPosition)
                diagnostics.Touch(Time.realtimeSinceStartupAsDouble);
            lastPointerPosition = position;
            var delta = (position - origin) / hud.Scale;
            int deadZone = direction == Vector2.zero ? 12 : 8;
            if (delta.sqrMagnitude <= deadZone * deadZone) direction = Vector2.zero;
            else SetDirection(new Vector2(delta.x, delta.y * forwardScale));
        }

        private void SetDirection(Vector2 screen)
        {
            screen.Normalize();
            direction = new Vector2(.8f * screen.x - .6f * screen.y, -.6f * screen.x - .8f * screen.y);
        }

        private void ClearPointer()
        {
            pointer = NoPointer;
            direction = Vector2.zero;
            if (diagnostics != null) diagnostics.ReleaseTouch();
        }

        private void StartDiagnostics(bool stress)
        {
            if (diagnostics != null || world.Phase != RoundPhase.Ready) return;
            ClearPointer();
            diagnostics = new TownDiagnostics(data, world, stress);
            view.ResetZoom();
        }

        private void FinishDiagnostics(bool showReport)
        {
            if (diagnostics == null) return;
            var completed = diagnostics;
            diagnostics = null;
            view.SetReducedResolution(false);
            Restart();
            if (showReport)
            {
                var title = completed.Stress ? "压力测试结果" : "卡顿诊断结果";
                var rows = completed.Report();
                Debug.Log(title + " · " + data.id + "\n" + string.Join("\n", rows));
                hud.ShowMessage(title, rows);
            }
        }

        private void PlaySwallow(TownTarget target)
        {
            var clip = target.Data.mass >= 8 ? heavySwallow : lightSwallow;
            if (view != null) view.AddSwallow(target);
            if (!muted && clip != null && Time.unscaledTime - lastSound >= .076f)
            {
                lastSound = Time.unscaledTime;
                audioSource.PlayOneShot(clip, target.Data.mass >= 8 ? .43f : .27f);
            }
        }
        private float lastSound = -1;

        private void OnGUI()
        {
            if (hud == null) return;
            if (view.ReducedTarget != null && Event.current.type == EventType.Repaint)
                GUI.DrawTexture(new Rect(0, 0, Screen.width, Screen.height), view.ReducedTarget);
            switch (hud.Draw(world, best, muted, maps, mapIndex, diagnostics == null ? null : diagnostics.Status))
            {
                case TownHud.Action.Start: world.Start(); break;
                case TownHud.Action.Pause: FinishDiagnostics(false); ClearPointer(); world.Pause(); break;
                case TownHud.Action.Resume: skipFrame = true; world.Resume(); break;
                case TownHud.Action.Restart: Restart(); break;
                case TownHud.Action.ChooseMap: ClearPointer(); pendingMap = hud.SelectedMap; break;
                case TownHud.Action.Stress: StartDiagnostics(true); break;
                case TownHud.Action.Probe: StartDiagnostics(false); break;
                case TownHud.Action.Mute:
                    muted = !muted;
                    GameRecords.SaveMute(muted);
                    break;
            }
        }

        private void OnApplicationPause(bool paused)
        {
            if (world == null || hud == null) return;
            if (paused)
            {
                ClearPointer();
                hud.CloseMapPicker();
                FinishDiagnostics(false);
                world.Pause();
            }
            else
            {
                skipFrame = true;
            }
        }

        private void OnDestroy()
        {
            if (world != null) world.Captured -= PlaySwallow;
            if (view != null) view.Dispose();
            if (hud != null) hud.Dispose();
        }
    }
}
