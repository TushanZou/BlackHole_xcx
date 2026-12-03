using UnityEngine;

namespace BlackHole
{
    [RequireComponent(typeof(Camera), typeof(AudioSource))]
    public sealed class TownGame : MonoBehaviour
    {
        [SerializeField] private Font interfaceFont = null;

        private const string ScoreKey = "old-town-hole.score.v1";
        private const string MuteKey = "old-town-hole.mute.v1";
        private const int Mouse = -1;
        private const int NoPointer = -2;
        private TownData data;
        private TownWorld world;
        private TownView view;
        private TownHud hud;
        private AudioSource audioSource;
        private AudioClip lightSwallow, heavySwallow;
        private int pointer = NoPointer, best;
        private Vector2 origin, direction;
        private bool muted, skipFrame, resumeAfterFocus;
        private float forwardScale;

        private void Awake()
        {
            var asset = Resources.Load<TextAsset>("Generated/town");
            if (asset == null)
            {
                Debug.LogError("Old Town data is missing. Run node tools/export-unity-town.cjs before opening the scene.", this);
                enabled = false;
                return;
            }
            data = JsonUtility.FromJson<TownData>(asset.text);
            if (data == null || data.schema != 1)
            {
                Debug.LogError("Unrecognized Old Town data. Regenerate the Unity assets from this branch.", this);
                enabled = false;
                return;
            }
            Application.targetFrameRate = 60;
            Input.multiTouchEnabled = true;
            forwardScale = new Vector3(data.cameraOffset[0], data.cameraOffset[1], data.cameraOffset[2]).magnitude /
                data.cameraOffset[1];
            world = new TownWorld(data);
            world.Captured += PlaySwallow;
            view = new TownView(GetComponent<Camera>(), data);
            hud = new TownHud(interfaceFont);
            audioSource = GetComponent<AudioSource>();
            lightSwallow = Resources.Load<AudioClip>("Generated/swallow-light");
            heavySwallow = Resources.Load<AudioClip>("Generated/swallow-heavy");
            best = PlayerPrefs.GetInt(ScoreKey, 0);
            muted = PlayerPrefs.GetInt(MuteKey, 0) != 0;
        }

        private void Update()
        {
            ReadInput();
            double dt = skipFrame ? 0 : Time.unscaledDeltaTime;
            skipFrame = false;
            double distance = data.moveSpeed * System.Math.Min(dt, .05);
            if (direction != Vector2.zero && distance > 0) world.Start();
            var previous = world.Phase;
            world.Step(dt, direction.x * distance, direction.y * distance);
            if (previous != RoundPhase.Results && world.Phase == RoundPhase.Results && world.Score > best)
            {
                best = world.Score;
                PlayerPrefs.SetInt(ScoreKey, best);
                PlayerPrefs.Save();
            }
        }

        private void LateUpdate()
        {
            view.Draw(world, world.Phase == RoundPhase.Paused ? 0 : Mathf.Min(.05f, Time.unscaledDeltaTime));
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
            origin = position;
            direction = Vector2.zero;
        }

        private void Point(Vector2 position)
        {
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
        }

        private void PlaySwallow(TownTarget target)
        {
            var clip = target.Data.mass >= 8 ? heavySwallow : lightSwallow;
            if (!muted && clip != null) audioSource.PlayOneShot(clip);
        }

        private void OnGUI()
        {
            if (hud == null) return;
            switch (hud.Draw(world, best, muted))
            {
                case TownHud.Action.Start: world.Start(); break;
                case TownHud.Action.Pause: ClearPointer(); world.Pause(); break;
                case TownHud.Action.Resume: world.Resume(); break;
                case TownHud.Action.Restart: ClearPointer(); world.Reset(); view.ResetZoom(); break;
                case TownHud.Action.Mute:
                    muted = !muted;
                    PlayerPrefs.SetInt(MuteKey, muted ? 1 : 0);
                    PlayerPrefs.Save();
                    break;
            }
        }

        private void OnApplicationPause(bool paused)
        {
            if (world == null) return;
            if (paused)
            {
                ClearPointer();
                resumeAfterFocus = world.Phase == RoundPhase.Running || world.Phase == RoundPhase.Settling;
                if (resumeAfterFocus) world.Pause();
            }
            else
            {
                if (resumeAfterFocus && world.Phase == RoundPhase.Paused) world.Resume();
                resumeAfterFocus = false;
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
