using System;

namespace BlackHole
{
    [Serializable]
    public sealed class TownData
    {
        public int schema;
        public double limit, scale, startX, startZ, roundSeconds, maxRadius, startRadius, moveSpeed;
        public float[] cameraOffset;
        public float halfHeight;
        public MeshData ground;
        public MeshData[] meshes;
        public TargetData[] targets;
        public InteractionData[] interactions;
        public int[] barriers;
    }

    [Serializable]
    public sealed class MeshData
    {
        public float[] positions, normals, colors;
        public int[] indices;
    }

    [Serializable]
    public sealed class TargetData
    {
        public int mesh;
        public string label, kind, fallStyle;
        public bool decorative, hidden, vehicle;
        public double x, z, yaw, pivotY, diameter, mass, width, length, height, duration;
        public RouteData route;
    }

    [Serializable]
    public sealed class RouteData
    {
        public double x, z, yaw, length, speed, offset;
        public JourneyData journey;
    }

    [Serializable]
    public sealed class JourneyData
    {
        public double startsAt;
        public bool park;
        public string announcement;
        public LegData[] legs;
    }

    [Serializable]
    public sealed class LegData
    {
        public double x, z, dx, dz, length, yaw;
    }

    [Serializable]
    public sealed class InteractionData
    {
        public string name, hint, notice, mode;
        public double deadline;
        public int[] controls;
        public StageData[] stages;
    }

    [Serializable]
    public sealed class StageData
    {
        public int target, choice;
        public bool anyChoice;
        public double delay;
        public MotionData motion;
        public RouteData route;
    }

    [Serializable]
    public sealed class MotionData
    {
        public double x, z, seconds, fromY, toY, pitch, turn, arc;
        public bool hasFromY, hasPitch, faceTravel, vanish;
    }
}
