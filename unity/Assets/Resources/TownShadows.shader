Shader "BlackHole/Town Contact Shadows"
{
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
            };
            Varyings Vert(Vertex input)
            {
                UNITY_SETUP_INSTANCE_ID(input);
                Varyings output;
                output.position = UnityObjectToClipPos(input.position);
                output.world = mul(unity_ObjectToWorld, input.position).xz;
                output.corner = input.position.xz;
                return output;
            }
            half4 Frag(Varyings input) : SV_Target
            {
                if (_TownMapLimit > 0) clip(_TownMapLimit - max(abs(input.world.x), abs(input.world.y)));
                float2 toHole = input.world - _TownHole.xy;
                clip(dot(toHole, toHole) - _TownHole.z * _TownHole.z);
                half spread = dot(input.corner, input.corner);
                half opacity = (1 - smoothstep(.12, 1, spread)) * .27;
                return half4(.12, .17, .23, opacity);
            }
            ENDCG
        }
    }
}
