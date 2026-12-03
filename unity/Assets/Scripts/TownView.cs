using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace BlackHole
{
    public sealed class TownView : IDisposable
    {
        private readonly Camera camera;
        private readonly Vector3 eyeOffset;
        private readonly float startingZoom;
        private readonly Mesh ground, quad, dustMesh;
        private readonly Mesh[] meshes;
        private readonly Material terrain, surface, falling, interior, shadow, hint;
        private readonly Vector4 rim;
        private readonly Plane[] frustum = new Plane[6];
        private readonly List<Matrix4x4>[] solidBatches;
        private readonly List<Matrix4x4>[] fallingBatches;
        private readonly List<Matrix4x4> shadowBatch = new List<Matrix4x4>();
        private readonly List<Matrix4x4> dustBatch = new List<Matrix4x4>();
        private readonly List<TownTarget> hinted = new List<TownTarget>();
        private readonly Dust[] dust = new Dust[72];
        private int nextDust;
        private RenderTexture reducedTarget;
        public int VisibleCount { get; private set; }
        public int ScenePixels { get { return reducedTarget != null ? reducedTarget.width * reducedTarget.height : Screen.width * Screen.height; } }
        public RenderTexture ReducedTarget { get { return reducedTarget; } }
        private struct Dust
        {
            public float Age, Duration, Size;
            public Vector3 Origin, Direction;
        }
        private readonly Matrix4x4[] submission = new Matrix4x4[256];
        private CommandBuffer overviewOpaque, overviewShadows;
        private static readonly int Hole = Shader.PropertyToID("_TownHole");
        private static readonly int EyeSlope = Shader.PropertyToID("_TownEyeSlope");
        private static readonly int MapLimit = Shader.PropertyToID("_TownMapLimit");
        private static readonly int Rim = Shader.PropertyToID("_TownRim");
        private static readonly int HintOpacity = Shader.PropertyToID("_TownHintOpacity");

        public TownView(Camera camera, TownData data)
        {
            this.camera = camera;
            eyeOffset = Point(data.cameraOffset[0], data.cameraOffset[1], data.cameraOffset[2]);
            startingZoom = data.halfHeight;
            camera.orthographic = true;
            camera.orthographicSize = startingZoom;
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = Rgb(data.sky);
            var accent = Rgb(data.rim);
            rim = new Vector4(accent.r, accent.g, accent.b, 1);
            camera.farClipPlane = 180;
            camera.transform.rotation = Quaternion.LookRotation(-eyeOffset);

            var shader = Resources.Load<Shader>("TownSurface");
            surface = NewMaterial(shader);
            terrain = NewMaterial(shader);
            terrain.SetFloat("_Ground", 1);
            falling = NewMaterial(shader);
            falling.SetFloat("_Drop", 1);
            interior = NewMaterial(shader);
            interior.SetFloat("_Interior", 1);
            shadow = NewMaterial(Resources.Load<Shader>("TownShadows"));
            hint = NewMaterial(shader);
            hint.SetFloat("_Hint", 1);
            hint.SetFloat("_Cull", (int)CullMode.Front);
            hint.SetFloat("_ZWrite", 0);
            hint.SetFloat("_SrcBlend", (int)BlendMode.SrcAlpha);
            hint.SetFloat("_DstBlend", (int)BlendMode.OneMinusSrcAlpha);
            hint.renderQueue = (int)RenderQueue.Transparent + 1;
            ground = MakeMesh(data.ground, "Old Town ground");
            quad = MakeMesh(new MeshData
            {
                positions = new float[] { -1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1 },
                normals = new float[] { 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0 },
                colors = new float[16],
                indices = new int[] { 0, 1, 2, 0, 2, 3 }
            }, "Ground quad");
            dustMesh = CreateDustMesh();
            meshes = new Mesh[data.meshes.Length];
            solidBatches = new List<Matrix4x4>[meshes.Length];
            fallingBatches = new List<Matrix4x4>[meshes.Length];
            for (int i = 0; i < meshes.Length; i++)
            {
                meshes[i] = MakeMesh(data.meshes[i], "Town mesh " + i);
                solidBatches[i] = new List<Matrix4x4>();
                fallingBatches[i] = new List<Matrix4x4>();
            }
        }

        public void ResetZoom()
        {
            camera.orthographicSize = startingZoom;
            Array.Clear(dust, 0, dust.Length);
            nextDust = 0;
        }

        public void SetReducedResolution(bool enabled)
        {
            int width = Mathf.Max(1, Screen.width / 2), height = Mathf.Max(1, Screen.height / 2);
            if (enabled && reducedTarget != null && reducedTarget.width == width && reducedTarget.height == height) return;
            if (reducedTarget != null)
            {
                camera.targetTexture = null;
                RenderTexture.ReleaseTemporary(reducedTarget);
                reducedTarget = null;
            }
            if (!enabled) return;
            reducedTarget = RenderTexture.GetTemporary(width, height, 24);
            camera.targetTexture = reducedTarget;
        }

        public void AddSwallow(TownTarget target)
        {
            if (target.Data.mass < 8) return;
            int count = target.Data.mass >= 45 ? 16 : 7;
            for (int i = 0; i < count; i++)
            {
                int slot = nextDust++ % dust.Length;
                float angle = i * 2.4f + nextDust * .19f;
                var direction = new Vector3(Mathf.Cos(angle), 0, Mathf.Sin(angle));
                dust[slot] = new Dust
                {
                    Origin = Point(target.X, .04, target.Z) + direction * ((float)target.Data.width * (.16f + i % 3 * .09f)),
                    Direction = direction, Duration = .24f + i % 4 * .04f, Size = target.Data.mass >= 45 ? .19f : .11f
                };
            }
        }

        public void Draw(TownWorld world, float dt)
        {
            var focus = Point(world.X, 0, world.Z);
            camera.transform.position = focus + eyeOffset;
            float zoom = startingZoom + ((float)world.Radius - .75f) * 1.82f;
            camera.orthographicSize = Mathf.Lerp(camera.orthographicSize, zoom, 1 - Mathf.Exp(-3.7f * dt));
            DrawFrame(world, 0);
            DrawFeedback(world, dt);
        }

        private void DrawFrame(TownWorld world, float mapLimit)
        {
            var focus = Point(world.X, 0, world.Z);
            Shader.SetGlobalVector(Hole, new Vector4(focus.x, focus.z, (float)world.Radius,
                (float)Math.Max(world.Impact, world.Pulse * .68)));
            Shader.SetGlobalVector(EyeSlope, new Vector4(eyeOffset.x / eyeOffset.y, eyeOffset.z / eyeOffset.y, 0, 0));
            Shader.SetGlobalVector(Rim, rim);
            Shader.SetGlobalFloat(MapLimit, mapLimit);
            DrawMesh(ground, terrain, Matrix4x4.identity, overviewOpaque);
            var bottom = focus - eyeOffset * (.47f / eyeOffset.y);
            float depthSpan = (float)world.Radius * 1.12f;
            var bottomMatrix = Matrix4x4.TRS(bottom, Quaternion.identity, new Vector3(depthSpan, 1, depthSpan));
            DrawMesh(quad, interior, bottomMatrix, overviewOpaque);

            GeometryUtility.CalculateFrustumPlanes(camera, frustum);
            VisibleCount = 0;
            shadowBatch.Clear();
            for (int i = 0; i < meshes.Length; i++)
            {
                solidBatches[i].Clear();
                fallingBatches[i].Clear();
            }
            foreach (var target in world.Targets)
            {
                if (!target.Present || target.State == TargetState.Gone) continue;
                var data = target.Data;
                var position = Point(target.X, target.Y, target.Z);
                var bounds = meshes[data.mesh].bounds;
                float extent = bounds.center.magnitude + bounds.extents.magnitude + 2;
                if (!GeometryUtility.TestPlanesAABB(frustum, new Bounds(position, Vector3.one * (2 * extent)))) continue;
                VisibleCount++;
                var rotation = Quaternion.Euler((float)target.Pitch * Mathf.Rad2Deg,
                    -(float)target.Yaw * Mathf.Rad2Deg, -(float)target.Roll * Mathf.Rad2Deg);
                bool dropping = target.State == TargetState.Falling;
                if (data.pivotY != 0)
                {
                    var pivot = Vector3.up * (float)data.pivotY;
                    position += pivot - rotation * pivot;
                }
                var batch = dropping ? fallingBatches[data.mesh] : solidBatches[data.mesh];
                batch.Add(Matrix4x4.TRS(position, rotation, Vector3.one));
                QueueShadow(target);
            }

            for (int i = 0; i < meshes.Length; i++)
            {
                Submit(meshes[i], surface, solidBatches[i], overviewOpaque);
                Submit(meshes[i], falling, fallingBatches[i], overviewOpaque);
            }
            Submit(quad, shadow, shadowBatch, overviewShadows);
        }

        private void DrawFeedback(TownWorld world, float dt)
        {
            world.CollectNewlyEdible(hinted, 8);
            Shader.SetGlobalFloat(HintOpacity, (float)world.HintOpacity);
            float thickness = camera.orthographicSize * .0058f;
            foreach (var target in hinted)
            {
                var data = target.Data;
                var rotation = Quaternion.Euler((float)target.Pitch * Mathf.Rad2Deg, -(float)target.Yaw * Mathf.Rad2Deg, -(float)target.Roll * Mathf.Rad2Deg);
                var scale = new Vector3(1 + thickness / (float)data.width, 1 + thickness / (float)data.height,
                    1 + thickness / (float)data.length);
                var position = Point(target.X, target.Y, target.Z) - rotation * (Vector3.up * thickness * .45f);
                DrawMesh(meshes[data.mesh], hint, Matrix4x4.TRS(position, rotation, scale), null);
            }
            dustBatch.Clear();
            for (int i = 0; i < dust.Length; i++)
            {
                if (dust[i].Age >= dust[i].Duration) continue;
                dust[i].Age += dt;
                float t = dust[i].Age / dust[i].Duration;
                if (t >= 1) continue;
                var position = dust[i].Origin + t * dust[i].Direction + Vector3.up * (Mathf.Sin(t * Mathf.PI) * .38f);
                var scale = Vector3.one * ((1 - t) * dust[i].Size);
                dustBatch.Add(Matrix4x4.TRS(position, Quaternion.identity, scale));
            }
            Submit(dustMesh, surface, dustBatch, null);
        }

        private void QueueShadow(TownTarget target)
        {
            var data = target.Data;
            bool person = data.kind == "person";
            if (!person && !data.vehicle && data.mass < 45) return;
            float pitch = Mathf.Abs(Mathf.Sin((float)target.Pitch));
            float lift = pitch * (float)data.length * .36f + Mathf.Abs(Mathf.Sin((float)target.Roll)) * (float)data.width * .28f;
            float fade = Mathf.Clamp01(1 + (float)target.Y / ((float)data.height * .68f + lift * .4f));
            if (fade <= .05f) return;
            float height = Mathf.Max(0, (float)data.height * .35f + lift + (float)target.Y);
            var cast = new Vector3(.72f, 0, .507f) * height;
            var position = Point(target.X, .022, target.Z) + cast * .62f;
            var rotation = Quaternion.Euler(0, -(float)target.Yaw * Mathf.Rad2Deg, 0);
            Vector3 localCast = Quaternion.Inverse(rotation) * cast;
            float width = ((float)data.width * .62f + .10f + Mathf.Abs(localCast.x) * .43f) * fade;
            float length = ((float)data.length * .62f + .10f + pitch * (float)data.height * .24f + Mathf.Abs(localCast.z) * .43f) * fade;
            shadowBatch.Add(Matrix4x4.TRS(position, rotation, new Vector3(width, 1, length)));
        }

        private void DrawMesh(Mesh mesh, Material material, Matrix4x4 matrix, CommandBuffer commands)
        {
            if (commands != null) commands.DrawMesh(mesh, matrix, material, 0, 0);
            else Graphics.DrawMesh(mesh, matrix, material, camera.gameObject.layer, camera);
        }

        private void Submit(Mesh mesh, Material material, List<Matrix4x4> matrices, CommandBuffer commands)
        {
            if (!SystemInfo.supportsInstancing)
            {
                foreach (var matrix in matrices) DrawMesh(mesh, material, matrix, commands);
                return;
            }
            for (int offset = 0; offset < matrices.Count; offset += submission.Length)
            {
                int count = Math.Min(submission.Length, matrices.Count - offset);
                matrices.CopyTo(offset, submission, 0, count);
                if (commands != null) commands.DrawMeshInstanced(mesh, 0, material, 0, submission, count);
                else Graphics.DrawMeshInstanced(mesh, 0, material, submission, count, null, ShadowCastingMode.Off, false,
                    camera.gameObject.layer, camera, LightProbeUsage.Off);
            }
        }

        #if UNITY_EDITOR
        public static byte[] CaptureOverview(Camera camera, TownData data, int designHeight)
        {
            using (var view = new TownView(camera, data))
                return view.RenderOverview(new TownWorld(data), (float)data.limit, designHeight);
        }

        private byte[] RenderOverview(TownWorld world, float limit, int designHeight)
        {
            const int margin = 48;
            float pixelsPerMeter = designHeight / (2 * startingZoom);
            var right = camera.transform.right;
            var up = camera.transform.up;
            float left = -limit * (Mathf.Abs(right.x) + Mathf.Abs(right.z));
            float bottom = -limit * (Mathf.Abs(up.x) + Mathf.Abs(up.z));
            float rightEdge = -left, top = -bottom;
            foreach (var target in world.Targets)
            {
                if (!target.Present) continue;
                var bound = meshes[target.Data.mesh].bounds;
                var rotation = Quaternion.Euler(0, -(float)target.Yaw * Mathf.Rad2Deg, 0);
                var center = Point(target.X, target.Y, target.Z) + rotation * bound.center;
                var localRight = Quaternion.Inverse(rotation) * right;
                var localUp = Quaternion.Inverse(rotation) * up;
                float spreadX = ProjectExtents(bound.extents, localRight);
                float spreadY = ProjectExtents(bound.extents, localUp);
                float x = Vector3.Dot(right, center), y = Vector3.Dot(up, center);
                left = Mathf.Min(left, x - spreadX);
                rightEdge = Mathf.Max(rightEdge, x + spreadX);
                bottom = Mathf.Min(bottom, y - spreadY);
                top = Mathf.Max(top, y + spreadY);
            }
            int width = Mathf.CeilToInt((rightEdge - left) * pixelsPerMeter) + 2 * margin;
            int height = Mathf.CeilToInt((top - bottom) * pixelsPerMeter) + 2 * margin;
            if (width > SystemInfo.maxTextureSize || height > SystemInfo.maxTextureSize)
                throw new InvalidOperationException("The GPU does not support the " + width + "x" + height + " map texture.");
            camera.enabled = false;
            camera.cullingMask = 0;
            camera.targetTexture = null;
            camera.orthographicSize = height / (2 * pixelsPerMeter);
            camera.aspect = (float)width / height;
            camera.farClipPlane = 500;
            camera.transform.position = eyeOffset.normalized * 210 + right * ((left + rightEdge) * .5f)
                + up * ((bottom + top) * .5f);

            var renderTarget = RenderTexture.GetTemporary(width, height, 24, RenderTextureFormat.ARGB32);
            var previous = RenderTexture.active;
            var image = new Texture2D(width, height, TextureFormat.RGB24, false);
            overviewOpaque = new CommandBuffer { name = "Old Town overview geometry" };
            overviewShadows = new CommandBuffer { name = "Old Town overview shadows" };
            try
            {
                camera.targetTexture = renderTarget;
                camera.AddCommandBuffer(CameraEvent.BeforeForwardOpaque, overviewOpaque);
                camera.AddCommandBuffer(CameraEvent.AfterForwardOpaque, overviewShadows);
                DrawFrame(world, limit);
                camera.Render();
                RenderTexture.active = renderTarget;
                image.ReadPixels(new Rect(0, 0, width, height), 0, 0);
                return image.EncodeToPNG();
            }
            finally
            {
                camera.RemoveCommandBuffer(CameraEvent.BeforeForwardOpaque, overviewOpaque);
                camera.RemoveCommandBuffer(CameraEvent.AfterForwardOpaque, overviewShadows);
                overviewOpaque.Dispose();
                overviewShadows.Dispose();
                Shader.SetGlobalFloat(MapLimit, 0);
                camera.targetTexture = null;
                RenderTexture.active = previous;
                RenderTexture.ReleaseTemporary(renderTarget);
                Release(image);
            }
        }

        private static float ProjectExtents(Vector3 extents, Vector3 axis)
        {
            return extents.x * Mathf.Abs(axis.x) + extents.y * Mathf.Abs(axis.y) + extents.z * Mathf.Abs(axis.z);
        }
        #endif

        private static Material NewMaterial(Shader shader)
        {
            return new Material(shader) { enableInstancing = true };
        }

        private static Vector3 Point(double x, double y, double z) { return new Vector3(-(float)x, (float)y, (float)z); }
        private static Color32 Rgb(int rgb) { return new Color32((byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb, 255); }

        private static Mesh CreateDustMesh()
        {
            var mesh = new Mesh { name = "Swallow dust" };
            mesh.vertices = new[] { Vector3.up, Vector3.right, Vector3.forward, Vector3.left, Vector3.back, Vector3.down };
            mesh.triangles = new[] { 0,2,1, 0,3,2, 0,4,3, 0,1,4, 5,1,2, 5,2,3, 5,3,4, 5,4,1 };
            var color = new Color32(244, 220, 178, 255);
            mesh.colors32 = new[] { color, color, color, color, color, color };
            mesh.RecalculateNormals();
            mesh.UploadMeshData(true);
            return mesh;
        }

        private static Mesh MakeMesh(MeshData data, string name)
        {
            int count = data.positions.Length / 3;
            var vertices = new Vector3[count];
            var normals = new Vector3[count];
            var colors = new Color32[count];
            for (int i = 0; i < count; i++)
            {
                int p = i * 3, c = i * 4;
                vertices[i] = Point(data.positions[p], data.positions[p + 1], data.positions[p + 2]);
                normals[i] = Point(data.normals[p], data.normals[p + 1], data.normals[p + 2]);
                colors[i] = new Color(data.colors[c], data.colors[c + 1], data.colors[c + 2], data.colors[c + 3]);
            }
            var indices = new int[data.indices.Length];
            for (int i = 0; i < indices.Length; i += 3)
            {
                indices[i] = data.indices[i];
                indices[i + 1] = data.indices[i + 2];
                indices[i + 2] = data.indices[i + 1];
            }
            var mesh = new Mesh { name = name, indexFormat = count > 65535 ? IndexFormat.UInt32 : IndexFormat.UInt16 };
            mesh.vertices = vertices;
            mesh.normals = normals;
            mesh.colors32 = colors;
            mesh.triangles = indices;
            mesh.UploadMeshData(true);
            return mesh;
        }

        public void Dispose()
        {
            if (reducedTarget != null) SetReducedResolution(false);
            foreach (var mesh in meshes) Release(mesh);
            Release(quad);
            Release(ground);
            Release(dustMesh);
            foreach (var material in new[] { terrain, surface, falling, interior, shadow, hint })
                Release(material);
        }

        private static void Release(UnityEngine.Object asset)
        {
            if (Application.isPlaying) UnityEngine.Object.Destroy(asset);
            else UnityEngine.Object.DestroyImmediate(asset);
        }
    }
}
