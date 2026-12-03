Shader "BlackHole/Town Contact Shadows"
{
    Properties { [HideInInspector] _Soft ("Directional falloff", Float) = 0 }
    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" }
        ZWrite Off
        Blend SrcAlpha OneMinusSrcAlpha
        Pass
        {
            CGPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #pragma multi_compile_instancing
            #include "UnityCG.cginc"

            float4 _TownHole;
            float _TownMapLimit;
            half _Soft;
            half3 _TownShadowTone;

            struct Vertex
            {
                float4 position : POSITION;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };
            struct Varyings
            {
                float4 position : SV_POSITION;
                float2 world : TEXCOORD0;
                float2 corner : TEXCOORD1;
                half fade : TEXCOORD2;
            };
            Varyings Vert(Vertex input)
            {
                UNITY_SETUP_INSTANCE_ID(input);
                Varyings output;
                output.position = UnityObjectToClipPos(input.position);
                output.world = mul(unity_ObjectToWorld, input.position).xz;
                output.corner = input.position.xz;
                output.fade = length(mul((float3x3)unity_ObjectToWorld, float3(0, 1, 0)));
                return output;
            }
            half4 Frag(Varyings input) : SV_Target
            {
                if (_TownMapLimit > 0) clip(_TownMapLimit - max(abs(input.world.x), abs(input.world.y)));
                float2 toHole = input.world - _TownHole.xy;
                clip(dot(toHole, toHole) - _TownHole.z * _TownHole.z);
                half spread = dot(input.corner, input.corner);
                half contact = 1 - smoothstep(.24, 1.05, spread);
                half direction = 1 - smoothstep(.06, 1, spread);
                half opacity = lerp(contact * .34, direction * .23, _Soft) * input.fade;
                return half4(_TownShadowTone, opacity);
            }
            ENDCG
        }
    }
}
