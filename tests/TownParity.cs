using System;
using System.IO;
using System.Linq;
using System.Web.Script.Serialization;
using BlackHole;

public static class TownParity
{
    public sealed class Checkpoint
    {
        public int frame, score, count, activeFalls;
        public string phase;
        public double x, z, time, mass, radius;
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }

    private static bool Near(double a, double b) { return Math.Abs(a - b) <= 1e-8; }

    public static void Main(string[] args)
    {
        var json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        var data = json.Deserialize<TownData>(File.ReadAllText(args[0]));
        var fixture = json.Deserialize<Checkpoint[]>(File.ReadAllText(args[1]));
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
            Check(Near(world.X, point.x) && Near(world.Z, point.z), "Position at frame " + frame);
            Check(Near(world.Time, point.time) && Near(world.Radius, point.radius), "Clock and radius at frame " + frame);
            Check(world.Count == point.count && world.Score == point.score && Near(world.Mass, point.mass),
                "Capture results at frame " + frame);
            Check(world.ActiveFalls == point.activeFalls && world.Phase.ToString().ToLowerInvariant() == point.phase,
                "Round state at frame " + frame);
        }
        Check(world.Phase == RoundPhase.Results && world.Count > 0, "Replay must cover captures and finish the round");
        Console.WriteLine("Matched " + fixture.Length + " Cocos replay checkpoints through round results.");
        CheckShortcut(data, world);
        CheckEmptyRoutes(data);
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
