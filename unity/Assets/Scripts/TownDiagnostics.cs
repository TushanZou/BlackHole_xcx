using System;
using System.Collections.Generic;

namespace BlackHole
{
    internal sealed class TownDiagnostics
    {
        private static readonly string[] Stages = { "静止", "自动移动", "低分辨率移动", "手动拖动" };
        private readonly TownData map;
        private readonly List<double> intervals = new List<double>();
        private readonly List<double> inputGaps = new List<double>();
        private readonly List<string> results = new List<string>();
        private readonly HashSet<string> covered = new HashSet<string>();
        private int stage, waypoint = 1, mixedFrames, tripleFrames, peakVisible, peakFalls, heldFrames, stillFrames;
        private double elapsed, wait, lastInput = -1;
        private bool dragging;

        public readonly bool Stress;
        public bool Manual { get { return !Stress && stage == 3; } }
        public bool Reduced { get { return !Stress && stage == 2; } }
        public bool Finished { get; private set; }
        public string Status { get { return Stress ? "压力测试中" : Manual ? "请连续拖动约 6 秒" : "自动测试中 · " + Stages[stage]; } }

        public TownDiagnostics(TownData map, TownWorld world, bool stress)
        {
            this.map = map;
            Stress = stress;
            if (!stress) return;
            world.Reset(true);
            world.X = map.stressRoute[0].x;
            world.Z = map.stressRoute[0].z;
        }

        public void Touch(double now)
        {
            if (!Manual) return;
            dragging = true;
            if (lastInput >= 0 && now > lastInput) inputGaps.Add((now - lastInput) * 1000);
            lastInput = now;
        }

        public void ReleaseTouch() { lastInput = -1; }

        public void Advance(TownWorld world, double dt)
        {
            if (Stress)
            {
                if (elapsed < 1) return;
                world.Start();
                var next = map.stressRoute[waypoint];
                double dx = next.x - world.X, dz = next.z - world.Z;
                double distance = TownWorld.Distance(dx, dz);
                double travel = map.moveSpeed * map.scale * Math.Min(dt, .05);
                double fraction = distance > travel ? travel / distance : 1;
                world.Step(dt, dx * fraction, dz * fraction);
                if (fraction == 1 && waypoint < map.stressRoute.Length - 1) waypoint++;
            }
            else if (!Manual)
            {
                double angle = elapsed * Math.PI / 1.8;
                world.X = map.startX + (stage == 0 ? 0 : 4 * Math.Sin(angle));
                world.Z = map.startZ + (stage == 0 ? 0 : 4 * (Math.Cos(angle) - 1));
            }
        }

        public void Record(TownWorld world, double dt, int visible, bool held, bool moved)
        {
            if (Finished || dt <= 0) return;
            if (Manual && !dragging)
            {
                wait += dt;
                Finished = wait >= 15;
                return;
            }
            double warmup = Stress ? 1 : Manual ? 0 : .65;
            double duration = Stress ? 15 : Manual ? 6 : 3.3;
            if (elapsed >= warmup)
            {
                intervals.Add(dt * 1000);
                peakVisible = Math.Max(peakVisible, visible);
                peakFalls = Math.Max(peakFalls, world.ActiveFalls);
                if (Stress) TrackCoverage(world);
                if (Manual && held)
                {
                    heldFrames++;
                    if (!moved) stillFrames++;
                }
            }
            elapsed += dt;
            if (elapsed < warmup + duration) return;
            if (Stress) FinishStress(world);
            else
            {
                results.Add(Stages[stage] + "  P95 " + FormatP95(intervals) + " ms  ·  超 25 ms " +
                    SlowFraction().ToString("P1"));
                if (Manual)
                {
                    results.Add("触控间隔 P95 " + FormatP95(inputGaps) + " ms  ·  无位移 " + stillFrames + "/" + heldFrames);
                    Finished = true;
                }
                else
                {
                    stage++;
                    elapsed = 0;
                    intervals.Clear();
                    if (Manual) { world.X = map.startX; world.Z = map.startZ; }
                }
            }
        }

        private void TrackCoverage(TownWorld world)
        {
            bool vehicle = false, building = false, livestock = false;
            foreach (var target in world.FallingTargets)
            {
                var item = target.Data;
                vehicle |= item.vehicle;
                building |= !item.vehicle && item.mass >= 45;
                livestock |= item.shape == "cow" || item.shape == "chicken";
                if (!string.IsNullOrEmpty(item.shape)) covered.Add(item.shape);
            }
            if (vehicle && building) mixedFrames++;
            if (vehicle && building && livestock) tripleFrames++;
        }

        private void FinishStress(TownWorld world)
        {
            bool load = map.stressTargets.Length == 0 ? mixedFrames > 0 : Array.TrueForAll(map.stressTargets, covered.Contains);
            if (map.id == "farm") load &= tripleFrames > 0;
            double p95 = Percentile95(intervals);
            double slow = SlowFraction();
            results.Add("P95 " + FormatP95(intervals) + " ms  ·  超 25 ms " + slow.ToString("P1"));
            results.Add("负载" + (load ? "已覆盖" : "覆盖不足") + "  ·  帧时间" + (p95 <= 18 && slow < .01 ? "达标" : "待优化"));
            results.Add("吞噬 " + world.Count + " 件  ·  同屏峰值 " + peakVisible + " 件");
            results.Add("同时下落峰值 " + peakFalls + " 件  ·  转向 " + (waypoint - 1) + " 次");
            results.Add((map.id == "farm" ? "牲畜、车辆和建筑同时下落 " + tripleFrames :
                "车辆和建筑同时下落 " + mixedFrames) + " 帧");
            Finished = true;
        }

        public string[] Report() { return results.ToArray(); }

        private double SlowFraction()
        {
            return intervals.Count == 0 ? 0 : intervals.FindAll(ms => ms > 25).Count / (double)intervals.Count;
        }

        private static double Percentile95(List<double> values)
        {
            if (values.Count == 0) return double.PositiveInfinity;
            values.Sort();
            return values[(int)Math.Ceiling(values.Count * .95) - 1];
        }

        private static string FormatP95(List<double> values)
        {
            double value = Percentile95(values);
            return double.IsPositiveInfinity(value) ? "—" : value.ToString("0.0");
        }
    }
}
