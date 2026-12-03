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
            float _TownArtTime;
            half3 _TownRim;
            half3 _TownLightDirection, _TownViewDirection, _TownSunLight;
            half4 _TownFillLight;
            half _Ground, _Drop, _Interior, _Hint, _TownHintOpacity;

            struct Vertex
            {
                float4 position : POSITION;
                float3 normal : NORMAL;
                float3 finish : TEXCOORD0;
                half4 color : COLOR;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 position : SV_POSITION;
                float3 world : TEXCOORD0;
                half3 normal : TEXCOORD1;
                half3 finish : TEXCOORD2;
                half3 color : COLOR0;
            };

            Varyings Vert(Vertex input)
            {
                UNITY_SETUP_INSTANCE_ID(input);
                Varyings output;
                output.position = UnityObjectToClipPos(input.position);
                output.world = mul(unity_ObjectToWorld, input.position).xyz;
                half3 normal = UnityObjectToWorldNormal(input.normal);
                output.normal = normal;
                output.finish = input.finish;
                half sun = saturate(dot(normal, _TownLightDirection));
                half hemilight = saturate(normal.y * .5 + .5);
                half3 light = _TownFillLight.rgb + hemilight * half3(.08, .085, .09) + sun * _TownSunLight;
                if (_Ground < .5)
                    light *= lerp(.80, 1, smoothstep(0, .52, input.position.y));
                #ifndef UNITY_COLORSPACE_GAMMA
                    input.color.rgb = GammaToLinearSpace(input.color.rgb);
                #endif
                output.color = input.color.rgb * light;
                return output;
            }

            half PatternFade(float2 coordinate)
            {
                return 1 - smoothstep(.30, .92, max(fwidth(coordinate.x), fwidth(coordinate.y)));
            }

            half Grain(float2 coordinate)
            {
                float2 tile = floor(coordinate);
                float3 seed = frac(float3(tile.x, tile.y, tile.x) * .1031);
                seed += dot(seed, seed.yzx + 33.33);
                return (frac((seed.x + seed.y) * seed.z) - .5) * PatternFade(coordinate);
            }

            half3 FinishObject(Varyings input)
            {
                half3 color = input.color;
                half material = input.finish.x;
                half grazing = 1 - saturate(dot(input.normal, _TownViewDirection));
                half fresnel = grazing * grazing;
                if (material > 6.5)
                    return color * 1.12 + color * fresnel * .22;
                if (material > 5.5)
                    return color * (.90 + (1 - input.finish.y) * .11) + half3(.19, .21, .23) * fresnel * .50;
                if (material > 2.5)
                {
                    half glassHeight = smoothstep(.06, .94, input.finish.y);
                    half3 sky = lerp(half3(.37, .54, .65), half3(.67, .79, .85), glassHeight);
                    color = lerp(color * half3(.77, .89, 1), sky, .20 + .27 * glassHeight + .17 * fresnel);
                    half2 uv = input.finish.yz;
                    half edge = min(min(uv.x, 1-uv.x), min(uv.y, 1-uv.y));
                    half antialias = max(fwidth(edge), .012);
                    half bead = (1 - smoothstep(.034-antialias, .034+antialias, edge)) *
                        PatternFade(uv * 5);
                    return lerp(color, color * .61 + sky * .17, bead * .80);
                }
                if (material > 1.5)
                {
                    half band = smoothstep(.65, .93, input.finish.y + .16 * (1 - fresnel));
                    half highlight = saturate(dot(input.normal, normalize(_TownLightDirection + _TownViewDirection)));
                    color += half3(.99, .88, .74) * (.055 * fresnel + .16 * band * pow(highlight, 9));
                }
                return color;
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
                    return half4(lerp(half3(.014, .027, .046), _TownRim * .24, fade * .83), 1);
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
                    if (input.finish.x > 3.5)
                    {
                        float2 waterXY = input.world.xz;
                        float flow = _TownArtTime * _TownFillLight.w;
                        float crossWave = sin(dot(waterXY, float2(-1.07,.56)) - flow*.32);
                        float drift = sin(dot(waterXY, float2(.24,.39)) + flow*.27);
                        float wave = dot(waterXY, float2(.78,1.28)) + .48*drift + flow*.68;
                        half swells = .5 + .5*sin(wave)*(.63+.37*crossWave);
                        half trace = smoothstep(.80, .98, swells) * smoothstep(-.35, .65, crossWave) *
                            PatternFade(waterXY * 3.1);
                        if (input.finish.x > 4.5)
                            color = color * (.91 + .14*swells) + half3(.20,.065,.012)*trace;
                        else
                            color = lerp(color * (.96 + .065*swells), half3(.76,.89,.89), trace*.09);
                    }
                    else
                    {
                        half road = step(.5, input.finish.x);
                        color *= 1 + Grain(input.world.xz * 7.5) * lerp(.022, .050, road) +
                            Grain(input.world.xz * 26) * lerp(.023, .065, road);
                    }
                    color *= 1 - shadow * .27;
                    color = lerp(color, _TownRim, rimMask * .87);
                    color = lerp(color, half3(.87, .96, .74), ripple * .35);
                }
                else
                {
                    color = FinishObject(input);
                    if (_Drop > .5 && input.world.y < 0)
                        color *= lerp(.45, .94, exp(input.world.y * .65));
                }
                return half4(color, 1);
            }
            ENDCG
        }
    }
}
