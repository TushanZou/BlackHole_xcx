using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Web.Script.Serialization;
using BlackHole;

public static class TownParity
{
    public sealed class Fixture { public MapFixture[] maps; }
    public sealed class MapFixture
    {
        public string id;
        public Checkpoint[] checkpoints;
        public InteractionFixture[] interactions;
    }
    public sealed class InteractionFixture
    {
        public string name;
        public Stop[] stops;
    }
    public sealed class Stop
    {
        public double x, z;
        public int frames, score;
        public string notice;
        public TargetSnapshot[] targets;
    }
    public sealed class TargetSnapshot
    {
        public int index;
        public double x, y, z, yaw, pitch;
        public bool present;
        public string state;
    }
    public sealed class Checkpoint
    {
        public int frame, score, count, activeFalls;
        public string phase, notice;
        public double x, z, time, mass, radius;
        public TargetSnapshot[] moving;
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }

    private static bool Near(double a, double b) { return Math.Abs(a - b) <= 1e-8; }

    public static void Main(string[] args)
    {
        var json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        var fixture = json.Deserialize<Fixture>(File.ReadAllText(args[1]));
        Check(fixture.maps.Length == 11 && fixture.maps.Select(map => map.id).Distinct().Count() == 11,
            "All eleven maps must have distinct Cocos replays.");
        CheckSupportAndRim();
        foreach (var map in fixture.maps)
        {
            TownData data;
            using (var file = File.OpenRead(Path.Combine(args[0], map.id + ".bytes")))
            using (var gzip = new GZipStream(file, CompressionMode.Decompress))
            using (var reader = new StreamReader(gzip))
                data = json.Deserialize<TownData>(reader.ReadToEnd());
            Check(data.schema == 2 && data.id == map.id, "Map data schema or ID: " + map.id);
            CheckGeometry(data);
            CheckReplay(data, map.checkpoints);
            CheckInteractions(data, map.interactions);
            if (map.id == "town")
            {
                CheckShortcut(data, new TownWorld(data));
                CheckEmptyRoutes(data);
            }
            if (map.id == "farm" || map.id == "cyberpunk") CheckStress(data);
            Console.WriteLine(map.id + ": " + map.checkpoints.Length + " round checkpoints, " +
                map.interactions.Length + " interactions, " + data.targets.Length + " objects");
        }
    }

    private static void CheckSupportAndRim()
    {
        const double dt = 1d / 60;
        var shop = new TargetData { width = 4.3, length = 3.9, height = 3.65, mass = 45, diameter = 7.2,
            duration = .54, yaw = Math.PI / 2, fallStyle = "standard" };
        var data = new TownData { limit = 75, startRadius = .75, maxRadius = 3.6, roundSeconds = 180,
            targets = new[] { shop }, milestones = new MilestoneData[0],
            interactions = new InteractionData[0], barriers = new int[0] };
        var world = new TownWorld(data);
        var target = world.Targets[0];
        world.Start();
        world.X = shop.length / 2 + world.Radius + .05;
        world.Step(dt, 0, 0);
        Check(target.VisualPitch == 0 && world.BlockedBySize == null, "Contact begins at the footprint edge");
        world.Step(dt, -.65, 0);
        for (int i = 0; i < 12; i++) world.Step(dt, 0, 0);
        Check(target.VisualPitch > .12 && target.VisualY < -.2 && target.State == TargetState.Standing &&
            world.BlockedBySize == target && world.Score == 0, "An oversized rotated building leans without scoring");
        world.Step(dt, 5, 0);
        for (int i = 0; i < 30; i++) world.Step(dt, 0, 0);
        Check(target.VisualPitch == 0 && target.VisualY == 0 && world.BlockedBySize == null, "Moving away restores support");

        world.Reset(true);
        world.Start();
        world.X = world.Radius + .05;
        world.Step(dt, 0, 0);
        Check(target.State == TargetState.Standing, "A fitting building can still lean at the rim");
        double beforeFall = target.VisualY;
        world.Step(dt, -.1, 0);
        Check(target.State == TargetState.Falling && Math.Abs(target.VisualY - beforeFall) < .08,
            "At the exact size threshold, crossing the rendered rim starts falling from the current pose");
        for (int i = 0; i < 50; i++) world.Step(dt, 0, 0);
        Check(world.Count == 1 && target.State == TargetState.Gone, "The building scores once after falling");
        world.Reset();
        Check(target.State == TargetState.Standing && target.VisualPitch == 0 && target.VisualY == 0,
            "Restart restores the building");
        Console.WriteLine("Verified edge support, oversize feedback, rim capture and recovery.");
    }

    private static void CheckReplay(TownData data, Checkpoint[] fixture)
    {
        var world = new TownWorld(data);
        world.Start();
        int frame = 0;
        foreach (var point in fixture)
        {
            while (frame < point.frame)
            {
                frame++;
                double dt = frame <= 240 ? .025 : .125;
                double x = frame < 120 ? .8 : frame < 180 ? -.6 : 0;
                double z = frame < 120 ? -.6 : frame < 180 ? -.8 : 0;
                double travel = data.moveSpeed * Math.Min(dt, .05);
                world.Step(dt, x * travel, z * travel);
            }
            string context = data.id + " frame " + frame;
            Check(Near(world.X, point.x) && Near(world.Z, point.z), "Position at " + context);
            Check(Near(world.Time, point.time) && Near(world.Radius, point.radius), "Clock and radius at " + context);
            Check(world.Count == point.count && world.Score == point.score && Near(world.Mass, point.mass),
                "Capture results at " + context);
            Check(world.ActiveFalls == point.activeFalls && world.Phase.ToString().ToLowerInvariant() == point.phase,
                "Round state at " + context);
            Check(world.JourneyNotice == point.notice, "Route notice at " + context);
            foreach (var expected in point.moving) CheckTarget(world, expected, context, false);
        }
        Check(world.Phase == RoundPhase.Results && world.Count > 0, "Replay must cover captures and finish: " + data.id);
    }

    private static void CheckTarget(TownWorld world, TargetSnapshot part, string context, bool checkElevation)
    {
        var target = world.Targets[part.index];
        Check(Near(target.X, part.x) && Near(target.Z, part.z) && Near(target.Yaw, part.yaw) &&
            (!checkElevation || (Near(target.Y, part.y) && Near(target.Pitch, part.pitch))),
            "Target transform: " + context + ", " + part.index + " " + target.Data.label);
        Check(target.Present == part.present && target.State.ToString().ToLowerInvariant() == part.state,
            "Target presence: " + context + ", " + part.index + " " + target.Data.label);
    }

    private static void CheckInteractions(TownData data, InteractionFixture[] scenarios)
    {
        Check(scenarios.Length == data.interactions.Length, "Every interaction needs a reference replay.");
        var world = new TownWorld(data);
        foreach (var scenario in scenarios)
        {
            world.Reset();
            world.Start();
            foreach (var point in scenario.stops)
            {
                world.X = point.x;
                world.Z = point.z;
                for (int frame = 0; frame < point.frames; frame++) world.Step(.025, 0, 0);
                Check(world.Notice == point.notice && world.Score == point.score, "Interaction notice or score: " + scenario.name);
                foreach (var target in point.targets) CheckTarget(world, target, scenario.name, true);
            }
        }
    }

    private static void CheckGeometry(TownData data)
    {
        foreach (var mesh in new[] { data.ground }.Concat(data.meshes))
        {
            int vertices = mesh.positions.Length / 3;
            Check(vertices > 0 && mesh.normals.Length == vertices * 3 && mesh.colors.Length == vertices * 4 &&
                mesh.finish.Length == vertices * 3 &&
                mesh.indices.Length % 3 == 0 && Array.TrueForAll(mesh.indices, i => i >= 0 && i < vertices),
                "Invalid geometry in map " + data.id);
        }
        Check(Array.TrueForAll(data.targets, target => target.mesh >= 0 && target.mesh < data.meshes.Length),
            "Invalid object mesh ID: " + data.id);
        if (data.id == "town")
        {
            Check(HasFinish(data.ground, 1), "Old Town roads retain their asphalt finish");
            foreach (int finish in new[] { 2, 3, 6, 7 })
                Check(data.meshes.Any(mesh => HasFinish(mesh, finish)), "Old Town lost model finish " + finish);
        }
        if (data.id == "forest" || data.id == "farm" || data.id == "cyberpunk")
            Check(HasFinish(data.ground, 4), "Water finish was not exported in " + data.id);
        if (data.id == "volcano")
            Check(HasFinish(data.ground, 5), "Lava finish was not exported");
    }

    private static bool HasFinish(MeshData mesh, int value)
    {
        for (int i = 0; i < mesh.finish.Length; i += 3)
            if (mesh.finish[i] == value) return true;
        return false;
    }

    private static void CheckStress(TownData data)
    {
        var world = new TownWorld(data);
        var diag = new TownDiagnostics(data, world, true);
        const double dt = 1d / 60;
        for (int frame = 0; frame < 970 && !diag.Finished; frame++)
        {
            diag.Advance(world, dt);
            diag.Record(world, dt, 0, false, false);
        }
        Check(diag.Finished && diag.Report().Any(row => row.Contains("已覆盖")), "Stress route must cover " + data.id);
    }

    private static void CheckEmptyRoutes(TownData data)
    {
        // JsonUtility can deserialize null nested objects as empty instances.
        int present = new TownWorld(data).Targets.Count(target => target.Present);
        foreach (var target in data.targets)
        {
            if (target.route == null) target.route = new RouteData();
            if (target.route.journey == null) target.route.journey = new JourneyData();
        }
        var world = new TownWorld(data);
        Check(world.Targets.Count(target => target.Present) == present, "Empty route objects preserve visibility");
        world.Start();
        world.Step(.025, .2, -.15);
        Check(world.ActiveFalls == 2, "Targets with empty route objects can be swallowed");
        Console.WriteLine("Verified playable targets after Unity-style null normalization.");
    }

    private static void CheckShortcut(TownData data, TownWorld world)
    {
        const double dt = 1.0 / 60;
        var gate = world.Targets[data.barriers[0]];
        var fence = world.Targets[data.barriers[1]];
        var key = world.Targets[data.interactions.Single(interaction => interaction.name == "卸货捷径").controls[0]];
        double gateZ = gate.Data.z, laneX = gate.Data.x + 1.25 * data.scale;
        world.Reset();
        world.Start();
        world.X = laneX;
        world.Z = gateZ - 2;
        world.Step(dt, 0, 4);
        Check(world.Z < gateZ, "Closed gate blocks crossing");
        world.Time = data.roundSeconds - 10;
        world.X = key.Data.x;
        world.Z = key.Data.z - 1;
        Check(world.InteractionHint().Contains("金色门锁"), "Gate hint is visible");
        world.Step(dt, 0, .9);
        for (int i = 0; i < 60 && key.State != TargetState.Gone; i++) world.Step(dt, 0, 0);
        Check(key.State == TargetState.Gone && world.Notice.Length > 0, "Starting-size hole opens the gate");
        world.Pause();
        world.Step(1, 0, 0);
        Check(Near(gate.X, gate.Data.x), "Gate animation pauses");
        world.Resume();
        for (int i = 0; i < 42; i++) world.Step(dt, 0, 0);
        world.X = laneX;
        world.Z = gateZ - 2;
        world.Step(dt, 0, 4);
        Check(world.Z > gateZ, "Open gate allows crossing");
        world.X = fence.X;
        world.Z = gateZ - 2;
        world.Step(dt, 0, 4);
        Check(world.Z < gateZ, "Side fence still blocks crossing");
        world.Reset();
        Check(key.State == TargetState.Standing && Near(gate.X, gate.Data.x), "Restart resets shortcut");
        Console.WriteLine("Verified gate hint, lock capture, pause, crossing, and reset.");
    }
}
