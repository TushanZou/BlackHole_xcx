using System;

namespace BlackHole
{
    public enum TargetState { Standing, Falling, Gone }

    public sealed class TownTarget
    {
        public readonly TargetData Data;
        internal readonly double FootprintRadius;
        public double X, Y, Z, Yaw, Pitch, Roll;
        public bool Present, Scripted;
        public TargetState State;
        public RouteData RouteOverride;
        internal int Cell, Stamp;
        internal double TipPitch, TipRoll;
        private double supportPitch, supportRoll, supportDrop;
        private double fallAge, entryX, entryZ, startX, startY, startZ, startPitch, startRoll;
        private double routeDistance;
        private int routeDirection;

        internal RouteData Route { get { return RouteOverride ?? Data.route; } }
        internal bool HasSupportTilt { get { return supportPitch != 0 || supportRoll != 0; } }
        internal double VisualPitch { get { return Pitch + supportPitch; } }
        internal double VisualRoll { get { return Roll + supportRoll; } }
        internal double VisualY { get { return Y - supportDrop; } }
        internal bool HasJourney
        {
            get
            {
                var route = Route;
                return route != null && route.length > 0 && route.journey != null &&
                    route.journey.legs != null && route.journey.legs.Length > 0;
            }
        }

        public TownTarget(TargetData data)
        {
            Data = data;
            FootprintRadius = TownWorld.Distance(data.width, data.length) * .5;
            Reset();
        }

        public void Reset()
        {
            X = Data.x;
            Z = Data.z;
            Y = Pitch = Roll = fallAge = 0;
            supportPitch = supportRoll = supportDrop = 0;
            Yaw = Data.yaw;
            Cell = -1;
            Stamp = 0;
            routeDistance = 0;
            routeDirection = 1;
            State = TargetState.Standing;
            Scripted = Data.hidden;
            RouteOverride = null;
            // JsonUtility can materialize a null nested field as an empty serializable object.
            Present = !Data.hidden && !HasJourney;
        }

        internal void MoveOnRoute(double time)
        {
            var route = Route;
            if (route == null || route.length <= 0) return;
            var journey = route.journey;
            if (HasJourney)
            {
                var distance = (time - journey.startsAt) * route.speed;
                Present = distance >= 0 && (distance < route.length || journey.park);
                if (!Present) return;
                distance = Math.Min(distance, route.length);
                for (int i = 0; i < journey.legs.Length; i++)
                {
                    var leg = journey.legs[i];
                    if (distance < leg.length || i == journey.legs.Length - 1)
                    {
                        distance = Math.Min(distance, leg.length);
                        X = leg.x + leg.dx * distance;
                        Z = leg.z + leg.dz * distance;
                        Yaw = leg.yaw;
                        return;
                    }
                    distance -= leg.length;
                }
                return;
            }
            double travel = (time * route.speed + route.offset) % (2 * route.length);
            bool forward = travel <= route.length;
            routeDistance = forward ? travel : 2 * route.length - travel;
            routeDirection = forward ? 1 : -1;
            PlaceOnRoute(route);
        }

        internal void MoveOnGuideway(TownTarget[] targets, double dt)
        {
            var route = Data.route;
            var sections = Data.guideway;
            double span = route.length / sections.Length;
            int section = Math.Min(sections.Length - 1, (int)Math.Floor(routeDistance / span));
            int first = section, last = section;
            while (first > 0 && targets[sections[first - 1]].State == TargetState.Standing) first--;
            while (last < sections.Length - 1 && targets[sections[last + 1]].State == TargetState.Standing) last++;
            double halfTrain = Data.length / 2;
            double low = first * span + halfTrain, high = (last + 1) * span - halfTrain;
            double next = routeDistance + routeDirection * route.speed * dt;
            routeDistance = TownWorld.Clamp(next, low, high);
            if (next < low || next > high) routeDirection *= -1;
            PlaceOnRoute(route);
        }

        private void PlaceOnRoute(RouteData route)
        {
            X = route.x + Math.Sin(route.yaw) * routeDistance;
            Z = route.z + Math.Cos(route.yaw) * routeDistance;
            Yaw = route.yaw + (routeDirection > 0 ? 0 : Math.PI);
        }

        internal bool ApplySupport(double dx, double dz, double radius, double blend)
        {
            if (Math.Abs(Y) > .05) return false;
            double sin = Math.Sin(Yaw), cos = Math.Cos(Yaw);
            double side = dx * cos - dz * sin, front = dx * sin + dz * cos;
            double halfWidth = Data.width * .5, halfLength = Data.length * .5;
            double gapX = Math.Max(0, Math.Abs(side) - halfWidth);
            double gapZ = Math.Max(0, Math.Abs(front) - halfLength);
            double radiusSquared = radius * radius;
            if (gapX * gapX + gapZ * gapZ >= radiusSquared) return false;

            // Opposite edges balance one another. Only the unsupported portion of each edge contributes.
            double pitch = LostEdge(front - halfLength, side, halfWidth, radiusSquared) -
                LostEdge(front + halfLength, side, halfWidth, radiusSquared);
            double roll = LostEdge(side + halfWidth, front, halfLength, radiusSquared) -
                LostEdge(side - halfWidth, front, halfLength, radiusSquared);
            UpdateSupport(pitch * .65, roll * .65, blend);
            return true;
        }

        private static double LostEdge(double across, double along, double halfLength, double radiusSquared)
        {
            double chordSquared = radiusSquared - across * across;
            if (chordSquared <= 0 || halfLength <= 0) return 0;
            double chord = Math.Sqrt(chordSquared);
            return Math.Max(0, Math.Min(halfLength, along + chord) - Math.Max(-halfLength, along - chord)) / (2 * halfLength);
        }

        internal void UpdateSupport(double pitch, double roll, double blend)
        {
            supportPitch += (pitch - supportPitch) * blend;
            supportRoll += (roll - supportRoll) * blend;
            if (Math.Abs(supportPitch) + Math.Abs(supportRoll) < .002)
                supportPitch = supportRoll = 0;
            supportDrop = (Data.length * Math.Abs(Math.Sin(supportPitch)) +
                Data.width * Math.Abs(Math.Sin(supportRoll))) * .5;
        }

        internal void TipToward(double x, double z)
        {
            double dx = x - X, dz = z - Z;
            double right = dx * Math.Cos(Yaw) - dz * Math.Sin(Yaw);
            double forward = dz * Math.Cos(Yaw) + dx * Math.Sin(Yaw);
            if (Data.mass >= 45)
            {
                double distance = Math.Max(.04, TownWorld.Distance(dx, dz));
                TipPitch = .31 * forward / distance;
                TipRoll = -.31 * right / distance;
                return;
            }
            TipPitch = (Data.vehicle ? 1.31 : .88) * Math.Sign(forward);
            TipRoll = TownWorld.Clamp(-right / Data.width, -.6, .6) * (Data.vehicle ? .44 : 1.2);
        }

        internal void StartFall(double holeX, double holeZ, double radius)
        {
            State = TargetState.Falling;
            startX = X;
            startY = Y = VisualY;
            startZ = Z;
            startPitch = Pitch = VisualPitch;
            startRoll = Roll = VisualRoll;
            supportPitch = supportRoll = supportDrop = 0;
            double dx = X - holeX, dz = Z - holeZ;
            double distance = TownWorld.Distance(dx, dz);
            double inset = Math.Min(radius * .38, Math.Min(Data.width, Data.length) * .52);
            double scale = distance > 0 ? Math.Min(1, (radius - inset) / distance) : 1;
            entryX = holeX + dx * scale;
            entryZ = holeZ + dz * scale;
            TipToward(holeX, holeZ);
            if (Data.fallStyle == "standard") return;

            double side = distance > .04 ? (-dx * Math.Cos(Yaw) + dz * Math.Sin(Yaw)) / distance : 0;
            double ahead = distance > .04 ? (-dz * Math.Cos(Yaw) - dx * Math.Sin(Yaw)) / distance : 1;
            switch (Data.fallStyle)
            {
                case "train":
                    TipPitch = (ahead < -.15 ? -1 : 1) * .92;
                    TipRoll = -.48 * side;
                    break;
                case "tower":
                    TipPitch = .31 * ahead;
                    TipRoll = -.31 * side;
                    break;
                case "heavy":
                    TipPitch = .14 * ahead;
                    TipRoll = -.14 * side;
                    break;
                case "theatre":
                    bool sideways = Math.Abs(side) > Math.Abs(ahead);
                    TipPitch = sideways ? 0 : .43 * Math.Sign(ahead);
                    TipRoll = sideways ? -.43 * Math.Sign(side) : 0;
                    break;
            }
        }

        internal bool UpdateFall(double dt)
        {
            fallAge += dt;
            double t = Math.Min(1, fallAge / Data.duration);
            if (t >= 1) return true;
            double pull = 1 - Math.Pow(1 - Math.Min(1, t * 2.2), 2);
            double pitch = Math.Sin(Math.Min(1, t * 1.45) * Math.PI / 2);
            double roll = pitch;
            double sink = Math.Pow(t, 2.15);
            switch (Data.fallStyle)
            {
                case "tower":
                    pitch = roll = t * (2 - t);
                    sink = Math.Pow(Math.Max(0, t - .23) / .77, 1.8);
                    pull = Math.Pow(Math.Min(1, t * 1.9), 1.35);
                    break;
                case "train":
                    pitch = Math.Sin(Math.Min(1, t * 2.65) * Math.PI / 2);
                    roll = TownWorld.Clamp((t - .22) * 1.75, 0, 1);
                    sink = Math.Pow(t, 1.64);
                    break;
                case "theatre":
                    pitch = roll = Math.Sin(Math.Min(1, t * 1.6) * Math.PI / 2);
                    sink = Math.Pow(t, 2.85);
                    pull = Math.Min(1, t * 1.55);
                    break;
                case "heavy":
                    pitch = roll = t;
                    sink = t * t * (3 - 2 * t);
                    pull = Math.Min(1, t * 1.33);
                    break;
            }
            X = startX + (entryX - startX) * pull;
            Z = startZ + (entryZ - startZ) * pull;
            Pitch = startPitch + (TipPitch - startPitch) * pitch;
            Roll = startRoll + (TipRoll - startRoll) * roll;
            double endY = -(Math.Max(Data.height, Data.length) + .9 + Data.pivotY * .12);
            Y = startY + (endY - startY) * sink;
            return false;
        }
    }
}
