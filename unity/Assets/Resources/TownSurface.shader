Shader "BlackHole/Town Surface"
{
    Properties
    {
        _Ground ("Ground", Float) = 0
        _Drop ("Falling target", Float) = 0
        _Interior ("Hole interior", Float) = 0
        [HideInInspector] _Hint ("Outline", Float) = 0
        [HideInInspector] _Cull ("Cull", Float) = 2
        [HideInInspector] _ZWrite ("ZWrite", Float) = 1
        [HideInInspector] _SrcBlend ("SrcBlend", Float) = 1
        [HideInInspector] _DstBlend ("DstBlend", Float) = 0
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        Pass
        {
            Cull [_Cull]
            ZWrite [_ZWrite]
            Blend [_SrcBlend] [_DstBlend]
            CGPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #pragma multi_compile_instancing
            #pragma target 3.0
            #include "UnityCG.cginc"

            float4 _TownHole;
            float4 _TownEyeSlope;
            float _TownMapLimit;
            half3 _TownRim;
            half _Ground, _Drop, _Interior, _Hint, _TownHintOpacity;

            struct Vertex
            {
                float4 position : POSITION;
                float3 normal : NORMAL;
                half4 color : COLOR;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 position : SV_POSITION;
                float3 world : TEXCOORD0;
                half3 color : COLOR0;
            };

            Varyings Vert(Vertex input)
            {
                UNITY_SETUP_INSTANCE_ID(input);
                Varyings output;
                output.position = UnityObjectToClipPos(input.position);
                output.world = mul(unity_ObjectToWorld, input.position).xyz;
                half3 normal = UnityObjectToWorldNormal(input.normal);
                half sun = saturate(dot(normal, normalize(half3(-.54, .75, -.38))));
                half sky = normal.y * .5 + .5;
                half3 light = lerp(half3(.72, .77, .83), half3(.89, .91, .93), sky);
                light += sun * half3(.19, .15, .09);
                #ifndef UNITY_COLORSPACE_GAMMA
                    input.color.rgb = GammaToLinearSpace(input.color.rgb);
                #endif
                output.color = input.color.rgb * light;
                return output;
            }

            half4 Frag(Varyings input) : SV_Target
            {
                if (_Hint > .5) return half4(1, .87, .44, _TownHintOpacity * .85);
                float2 delta = input.world.xz - _TownHole.xy;
                float radius = _TownHole.z;
                float2 aperture = delta - input.world.y * _TownEyeSlope.xy;
                if (_Interior > .5)
                {
                    float depth = saturate(length(aperture) / max(radius, .001));
                    half fade = smoothstep(.05, 1, depth);
                    return half4(lerp(half3(.027, .041, .064), half3(.092, .166, .181), fade), 1);
                }
                if (_Drop > .5 && input.world.y < 0) clip(radius * radius - dot(aperture, aperture));

                half3 color = input.color;
                if (_Ground > .5)
                {
                    if (_TownMapLimit > 0) clip(_TownMapLimit - max(abs(input.world.x), abs(input.world.z)));
                    float edge = length(delta) - radius;
                    clip(edge);
                    float aa = max(fwidth(edge), .002);
                    float rim = .026 + radius * .010;
                    half shadow = 1 - smoothstep(rim, rim + .085 + radius * .02, edge);
                    half rimMask = (1 - smoothstep(rim - aa, rim + aa, edge));
                    half ripple = _TownHole.w * (1 - smoothstep(.02, .11, abs(edge - rim - .16)));
                    float2 tile = floor(input.world.xz * 34);
                    half grain = frac(dot(tile, float2(.2911, .3583)) + frac(dot(tile, float2(.0671, .1137))) * 5.73);
                    half textureDetail = 1 - smoothstep(.35, 1.2, 34 * max(fwidth(input.world.x), fwidth(input.world.z)));
                    color *= (1 + (grain - .5) * .052 * textureDetail) * (1 - shadow * .20);
                    color = lerp(color, _TownRim, rimMask * .82);
                    color = lerp(color, half3(.87, .96, .74), ripple * .35);
                }
                return half4(color, 1);
            }
            ENDCG
        }
    }
}
