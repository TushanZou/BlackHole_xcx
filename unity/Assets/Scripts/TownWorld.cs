using System;
using System.Collections.Generic;

namespace BlackHole
{
    public enum RoundPhase { Ready, Running, Paused, Settling, Results }

    public sealed class TownWorld
    {
        private sealed class Interaction
        {
            public InteractionData Data;
            public bool Fired;
            public int Captured;
            public double Held;
        }

        private sealed class Stage
        {
            public StageData Data;
            public double At;
            public bool Started;
            public double X, Y, Z, Pitch, Yaw;
        }

        private struct Control
        {
            public Interaction Interaction;
            public int Choice;
        }

        private const int CellSize = 4;
        private readonly TownData data;
        private readonly int cells;
        private readonly double maxFootprintRadius;
        private readonly List<TownTarget>[] grid;
        private readonly List<TownTarget> moving = new List<TownTarget>();
        private readonly List<TownTarget> falling = new List<TownTarget>();
        private readonly List<TownTarget> leaning = new List<TownTarget>();
        private readonly List<TownTarget> candidates = new List<TownTarget>();
        private readonly List<Stage> stages = new List<Stage>();
        private readonly List<Interaction> interactions = new List<Interaction>();
        private readonly Dictionary<TownTarget, Control> controls = new Dictionary<TownTarget, Control>();
        private readonly Dictionary<TownTarget, TownTarget> trains = new Dictionary<TownTarget, TownTarget>();
        private readonly Dictionary<double, double> hintUntil = new Dictionary<double, double>();
        private readonly List<double> hintSizes = new List<double>();
        private readonly List<double> hintDistances = new List<double>();
        private RoundPhase resumePhase;
        private double lastSwallow, visualTime, noticeUntil, journeyNoticeUntil, latestHintUntil;
        private string notice, journeyNotice;
        private int stamp, nextHint;

        public readonly TownTarget[] Targets;
        public double X { get; internal set; }
        public double Z { get; internal set; }
        public double Radius { get; private set; }
        public double Mass { get; private set; }
        public double Time { get; internal set; }
        public double Remaining { get { return data.roundSeconds - Time; } }
        public double Impact { get; private set; }
        public double Pulse { get; private set; }
        public int Combo { get; private set; }
        public int Score { get; private set; }
        public int Count { get; private set; }
        public int ActiveFalls { get { return falling.Count; } }
        internal List<TownTarget> FallingTargets { get { return falling; } }
        public RoundPhase Phase { get; private set; }
        public string Notice { get { return visualTime < noticeUntil ? notice : ""; } }
        public string JourneyNotice { get { return Time < journeyNoticeUntil ? journeyNotice : ""; } }
        public double HintOpacity { get { return Clamp((latestHintUntil - visualTime) / .26, 0, 1); } }
        public MilestoneData LastUnlocked { get; private set; }
        public TownTarget BlockedBySize { get; private set; }
        public event Action<TownTarget> Captured;

        public TownWorld(TownData data)
        {
            this.data = data;
            cells = (int)Math.Ceiling((data.limit + CellSize) / CellSize) * 2;
            grid = new List<TownTarget>[cells * cells];
            for (int i = 0; i < grid.Length; i++) grid[i] = new List<TownTarget>();
            Targets = new TownTarget[data.targets.Length];
            var diameters = new HashSet<double>();
            for (int i = 0; i < Targets.Length; i++)
            {
                var target = new TownTarget(data.targets[i]);
                Targets[i] = target;
                if (target.Data.route != null && target.Data.route.length > 0) moving.Add(target);
                if (!target.Data.decorative)
                {
                    diameters.Add(target.Data.diameter);
                    maxFootprintRadius = Math.Max(maxFootprintRadius, target.FootprintRadius);
                }
            }
            foreach (var train in moving)
            {
                if (train.Data.guideway == null) continue;
                foreach (int id in train.Data.guideway) trains.Add(Targets[id], train);
            }
            hintSizes.AddRange(diameters);
            hintSizes.Sort();
            foreach (var spec in data.interactions)
            {
                var interaction = new Interaction { Data = spec };
                interactions.Add(interaction);
                if (spec.mode == "hold") continue;
                for (int choice = 0; choice < spec.controls.Length; choice++)
                {
                    controls.Add(Targets[spec.controls[choice]], new Control { Interaction = interaction, Choice = choice });
                }
            }
            Reset();
        }

        public void Reset(bool maximum = false)
        {
            X = data.startX;
            Z = data.startZ;
            Radius = maximum ? data.maxRadius : data.startRadius;
            Mass = maximum ? Math.Ceiling((data.maxRadius * data.maxRadius - data.startRadius * data.startRadius) / .085) : 0;
            Time = visualTime = noticeUntil = journeyNoticeUntil = Impact = Pulse = latestHintUntil = 0;
            stamp = Score = Count = Combo = 0;
            lastSwallow = -10;
            Phase = resumePhase = RoundPhase.Ready;
            notice = journeyNotice = "";
            nextHint = 0;
            while (nextHint < hintSizes.Count && hintSizes[nextHint] <= Radius * 2) nextHint++;
            hintUntil.Clear();
            LastUnlocked = null;
            BlockedBySize = null;
            stages.Clear();
            falling.Clear();
            leaning.Clear();
            candidates.Clear();
            foreach (var interaction in interactions)
            {
                interaction.Fired = false;
                interaction.Held = interaction.Captured = 0;
            }
            foreach (var bucket in grid) bucket.Clear();
            foreach (var target in Targets)
            {
                target.Reset();
                if (!target.Scripted) target.MoveOnRoute(0);
                Index(target);
            }
        }

        public void Start()
        {
            if (Phase == RoundPhase.Ready) Phase = RoundPhase.Running;
        }

        public void Pause()
        {
            if (Phase == RoundPhase.Results || Phase == RoundPhase.Paused) return;
            resumePhase = Phase;
            Phase = RoundPhase.Paused;
        }

        public void Resume()
        {
            if (Phase == RoundPhase.Paused) Phase = resumePhase;
        }

        public string InteractionHint()
        {
            if (Phase != RoundPhase.Running) return "";
            double closest = 6.2 * 6.2;
            string hint = "";
            foreach (var interaction in interactions)
            {
                var spec = interaction.Data;
                if (interaction.Fired || Time >= spec.deadline) continue;
                foreach (int id in spec.controls)
                {
                    var target = Targets[id];
                    if (target.State != TargetState.Standing) continue;
                    double dx = X - target.X, dz = Z - target.Z;
                    double distance = dx * dx + dz * dz;
                    if (distance >= closest) continue;
                    closest = distance;
                    hint = spec.hint;
                    if (spec.mode == "hold" && interaction.Held >= .15)
                        hint += " · " + (Math.Floor(interaction.Held / .15) * 25) + "%";
                    if (spec.mode == "all")
                        hint += "（" + interaction.Captured + "/" + spec.controls.Length + "）";
                }
            }
            return hint;
        }

        public void Step(double elapsed, double dx, double dz)
        {
            if (Phase == RoundPhase.Paused || Phase == RoundPhase.Results) return;
            double dt = Clamp(elapsed, 0, .05);
            visualTime += dt;
            Pulse *= Math.Exp(-4 * dt);
            if (Pulse < .001) Pulse = 0;
            Impact *= Math.Exp(-7 * dt);
            if (Impact < .001) Impact = 0;
            if (Phase == RoundPhase.Ready) return;
            if (Phase == RoundPhase.Running)
            {
                Time = Math.Min(data.roundSeconds, Time + elapsed);
                if (Time - lastSwallow > 1.5) Combo = 0;
                if (Remaining <= 0) Phase = RoundPhase.Settling;
                else
                {
                    foreach (var target in moving)
                    {
                        if (target.State != TargetState.Standing || target.Scripted) continue;
                        if (target.Data.guideway != null && target.Data.guideway.Length != 0)
                            target.MoveOnGuideway(Targets, dt);
                        else
                        {
                            bool wasPresent = target.Present;
                            bool journey = target.HasJourney;
                            target.MoveOnRoute(journey ? Time : visualTime);
                            if (journey && !wasPresent && target.Present &&
                                !string.IsNullOrEmpty(target.Route.journey.announcement))
                            {
                                journeyNotice = target.Route.journey.announcement;
                                journeyNoticeUntil = Time + 2.6;
                            }
                        }
                        Index(target);
                    }
                    double lastX = X, lastZ = Z;
                    double nextX = Clamp(X + dx, -data.limit, data.limit);
                    Z = StopAtBarriers(nextX, Clamp(Z + dz, -data.limit, data.limit));
                    X = nextX;
                    StepInteractions(dt);
                    CaptureAlong(lastX, lastZ, dt);
                }
            }

            for (int i = falling.Count - 1; i >= 0; i--)
            {
                var target = falling[i];
                if (!target.UpdateFall(dt)) continue;
                target.State = TargetState.Gone;
                RemoveAtSwap(falling, i);
                FinishCapture(target);
            }
            double goal = Math.Min(data.maxRadius, Math.Sqrt(data.startRadius * data.startRadius + .085 * Mass));
            double oldDiameter = Radius * 2;
            Radius += (goal - Radius) * (1 - Math.Exp(-12 * dt));
            if (goal - Radius < .002) Radius = goal;
            while (nextHint < hintSizes.Count && hintSizes[nextHint] <= Radius * 2)
            {
                latestHintUntil = visualTime + 1.1;
                hintUntil[hintSizes[nextHint++]] = latestHintUntil;
            }
            foreach (var milestone in data.milestones)
            {
                if (oldDiameter < milestone.diameter && Radius * 2 >= milestone.diameter)
                {
                    LastUnlocked = milestone;
                    Pulse = 1;
                }
            }
            if (Phase == RoundPhase.Settling && falling.Count == 0) Phase = RoundPhase.Results;
        }

        private void FinishCapture(TownTarget target)
        {
            Mass += target.Data.mass;
            Count++;
            Combo = Time - lastSwallow <= 1.5 ? Combo + 1 : 1;
            double multiplier = Combo >= 6 ? 1.5 : Combo >= 3 ? 1.25 : 1;
            Score += (int)Math.Floor(target.Data.mass * 10 * multiplier + .5);
            lastSwallow = Time;
            Control control;
            if (Phase == RoundPhase.Running && controls.TryGetValue(target, out control))
            {
                var interaction = control.Interaction;
                if (!interaction.Fired && Time < interaction.Data.deadline)
                {
                    interaction.Captured++;
                    if (interaction.Data.mode == "all" && interaction.Captured < interaction.Data.controls.Length)
                    {
                        ShowNotice(interaction.Data.name + " " + interaction.Captured + "/" + interaction.Data.controls.Length);
                        QueueStages(interaction, -1);
                    }
                    else Fire(interaction, control.Choice);
                }
            }
            if (Captured != null) Captured(target);
        }

        private double StopAtBarriers(double nextX, double nextZ)
        {
            double dz = nextZ - Z;
            if (dz == 0) return nextZ;
            double dx = nextX - X, stopZ = nextZ;
            foreach (int id in data.barriers)
            {
                var panel = Targets[id];
                if (!panel.Present || panel.State != TargetState.Standing) continue;
                double center = (panel.Z - Z) / dz;
                double entry = center - (panel.Data.length * .5 + .04) / Math.Abs(dz);
                if (center < 0 || entry > 1) continue;
                double entryX = X + dx * Math.Max(0, entry);
                double innerX = X + dx * Math.Min(1, center);
                double halfWidth = panel.Data.width * .5;
                if (Math.Min(entryX, innerX) > panel.X + halfWidth || Math.Max(entryX, innerX) < panel.X - halfWidth) continue;
                double edge = Z + dz * Math.Max(0, entry);
                stopZ = dz > 0 ? Math.Min(stopZ, edge) : Math.Max(stopZ, edge);
            }
            return stopZ;
        }

        private void QueueStages(Interaction interaction, int choice)
        {
            foreach (var spec in interaction.Data.stages)
            {
                bool applies = choice == -1 ? !spec.anyChoice && spec.choice == -1 :
                    spec.anyChoice || spec.choice == choice;
                if (applies) stages.Add(new Stage { Data = spec, At = visualTime + spec.delay });
            }
        }

        private void ShowNotice(string message)
        {
            notice = message;
            noticeUntil = visualTime + 2.6;
        }

        private void Fire(Interaction interaction, int choice)
        {
            interaction.Fired = true;
            if (interaction.Data.mode == "hold") Targets[interaction.Data.controls[0]].Present = false;
            ShowNotice(interaction.Data.notice);
            QueueStages(interaction, choice);
        }

        private void StepInteractions(double dt)
        {
            double holdRadius = 1.15 * data.scale;
            foreach (var interaction in interactions)
            {
                if (interaction.Fired || interaction.Data.mode != "hold") continue;
                var target = Targets[interaction.Data.controls[0]];
                interaction.Held = Distance(target.X - X, target.Z - Z) <= holdRadius ? interaction.Held + dt : 0;
                if (interaction.Held >= .6 - 1e-8) Fire(interaction, 0);
            }
            for (int i = stages.Count - 1; i >= 0; i--)
            {
                var stage = stages[i];
                double age = visualTime - stage.At;
                if (age >= 0 && ApplyStage(stage, age)) RemoveAtSwap(stages, i);
            }
        }

        private bool ApplyStage(Stage stage, double age)
        {
            var target = Targets[stage.Data.target];
            if (target.State != TargetState.Standing) return true;
            if (stage.Data.route != null && stage.Data.route.length > 0)
            {
                target.RouteOverride = stage.Data.route;
                return true;
            }
            target.Present = true;
            var motion = stage.Data.motion;
            if (motion == null || motion.seconds <= 0)
            {
                Index(target);
                return true;
            }
            target.Scripted = true;
            if (!stage.Started)
            {
                stage.Started = true;
                stage.X = target.X;
                stage.Y = motion.hasFromY ? motion.fromY : target.Y;
                stage.Z = target.Z;
                stage.Pitch = target.Pitch;
                stage.Yaw = target.Yaw;
            }
            double progress = Math.Min(1, age / motion.seconds);
            double blend = progress * progress * (3 - 2 * progress);
            target.X = stage.X + (motion.x - stage.X) * blend;
            target.Y = stage.Y + (motion.toY - stage.Y) * blend + Math.Sin(progress * Math.PI) * motion.arc;
            target.Z = stage.Z + (motion.z - stage.Z) * blend;
            target.Pitch = stage.Pitch + (motion.hasPitch ? motion.pitch - stage.Pitch : 0) * blend;
            target.Yaw = motion.faceTravel ? Math.Atan2(motion.x - stage.X, motion.z - stage.Z) : stage.Yaw + motion.turn * blend;
            if (progress == 1 && motion.vanish) target.Present = false;
            Index(target);
            return progress == 1;
        }

        private void Index(TownTarget target)
        {
            if (!target.Present || target.Data.decorative)
            {
                Remove(target);
                return;
            }
            int cell = Cell(target.X) + Cell(target.Z) * cells;
            if (cell == target.Cell) return;
            Remove(target);
            target.Cell = cell;
            grid[cell].Add(target);
        }

        private void Remove(TownTarget target)
        {
            if (target.Cell < 0) return;
            var bucket = grid[target.Cell];
            RemoveAtSwap(bucket, bucket.IndexOf(target));
            target.Cell = -1;
        }

        private void CaptureAlong(double ax, double az, double dt)
        {
            double dx = X - ax, dz = Z - az;
            double lengthSquared = dx * dx + dz * dz;
            double inverse = lengthSquared > 0 ? 1 / lengthSquared : 0;
            double padding = Radius + maxFootprintRadius;
            int minX = Cell(Math.Min(ax, X) - padding), maxX = Cell(Math.Max(ax, X) + padding);
            int minZ = Cell(Math.Min(az, Z) - padding), maxZ = Cell(Math.Max(az, Z) + padding);
            candidates.Clear();
            for (int z = minZ; z <= maxZ; z++)
                for (int x = minX; x <= maxX; x++)
                    candidates.AddRange(grid[x + z * cells]);

            stamp++;
            BlockedBySize = null;
            double nearestBlocked = double.PositiveInfinity;
            double radiusSquared = Radius * Radius;
            double leanAmount = 1 - Math.Exp(-22 * dt);
            foreach (var target in candidates)
            {
                var form = target.Data;
                double t = Clamp(((target.X - ax) * dx + (target.Z - az) * dz) * inverse, 0, 1);
                double holeX = ax + dx * t, holeZ = az + dz * t;
                double relativeX = holeX - target.X, relativeZ = holeZ - target.Z;
                double distanceSquared = relativeX * relativeX + relativeZ * relativeZ;
                double reach = Radius + target.FootprintRadius;
                if (distanceSquared > reach * reach || OccupiedTrack(target)) continue;
                bool fits = Radius * 2 >= form.diameter;
                if (fits && distanceSquared <= radiusSquared)
                {
                    Remove(target);
                    target.StartFall(holeX, holeZ, Radius);
                    falling.Add(target);
                    Impact = Math.Max(Impact, form.mass >= 8 ? 1 : .68);
                }
                else
                {
                    bool wasLeaning = target.HasSupportTilt;
                    if (!target.ApplySupport(relativeX, relativeZ, Radius, leanAmount)) continue;
                    if (target.HasSupportTilt)
                    {
                        if (!wasLeaning) leaning.Add(target);
                        target.Stamp = stamp;
                    }
                    if (!fits && distanceSquared < nearestBlocked)
                    {
                        BlockedBySize = target;
                        nearestBlocked = distanceSquared;
                    }
                }
            }
            for (int i = leaning.Count - 1; i >= 0; i--)
            {
                var target = leaning[i];
                if (target.State == TargetState.Standing)
                {
                    if (target.Present && target.Stamp == stamp) continue;
                    target.UpdateSupport(0, 0, target.Present ? leanAmount : 1);
                    if (target.HasSupportTilt) continue;
                }
                RemoveAtSwap(leaning, i);
            }
        }

        private bool OccupiedTrack(TownTarget target)
        {
            TownTarget train;
            return trains.TryGetValue(target, out train) && train.State == TargetState.Standing &&
                Distance(train.X - target.X, train.Z - target.Z) <= (train.Data.length + target.Data.length) * .5 + .16;
        }

        internal void CollectNewlyEdible(List<TownTarget> output, int limit)
        {
            output.Clear();
            hintDistances.Clear();
            if (Phase != RoundPhase.Running || HintOpacity == 0) return;
            double reach = Radius + 5.6, maxDistance = reach * reach;
            int maxX = Cell(X + reach), maxZ = Cell(Z + reach);
            for (int z = Cell(Z - reach); z <= maxZ; z++)
                for (int x = Cell(X - reach); x <= maxX; x++)
                    foreach (var target in grid[x + z * cells])
                    {
                        double expiry;
                        if (!hintUntil.TryGetValue(target.Data.diameter, out expiry) || expiry <= visualTime || OccupiedTrack(target)) continue;
                        double dx = target.X - X, dz = target.Z - Z;
                        double distance = dx * dx + dz * dz;
                        if (distance > maxDistance || (output.Count == limit && distance >= hintDistances[limit - 1])) continue;
                        int insert = hintDistances.Count;
                        while (insert > 0 && distance < hintDistances[insert - 1]) insert--;
                        output.Insert(insert, target);
                        hintDistances.Insert(insert, distance);
                        if (output.Count > limit)
                        {
                            output.RemoveAt(limit);
                            hintDistances.RemoveAt(limit);
                        }
                    }
        }

        private int Cell(double value) { return (int)Clamp(Math.Floor(value / CellSize) + cells / 2, 0, cells - 1); }
        internal static double Clamp(double value, double low, double high) { return Math.Min(high, Math.Max(low, value)); }
        internal static double Distance(double x, double z) { return Math.Sqrt(x * x + z * z); }

        private static void RemoveAtSwap<T>(List<T> items, int index)
        {
            int last = items.Count - 1;
            items[index] = items[last];
            items.RemoveAt(last);
        }
    }
}
