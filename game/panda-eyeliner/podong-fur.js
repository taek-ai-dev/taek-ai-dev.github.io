// 포동이 털(셸 퍼) — podong.glb 를 불러온 뒤 addFur(gltf.scene) 한 줄로 켭니다.
// 실제 판다 털 구조를 따라 두 겹으로 그립니다:
//   · 속털(underfur): 짧고 촘촘하고 곱슬한 솜털, 뿌리는 크림색
//   · 겉털(guard hair): 길고 굵고 살짝 기름진 윤기, 아래로 빗겨 내려가며 끝이 뭉침
// 정점마다 들어 있는 _furlen(털 길이)로 얼굴은 짧게, 몸과 꼬리는 길게 자랍니다.
import * as THREE from 'three';

// 얼굴 낙서(아이라인): 정면에서 본 x·y 좌표로 그림 텍스처를 얼굴 앞면 털에 입힘
export const PAINT_GLSL = `
uniform sampler2D uPaint; uniform vec4 uPaintRect;
vec4 furPaint(vec3 r, vec3 n){
  vec4 c = texture2D(uPaint, (r.xy - uPaintRect.xy) / uPaintRect.zw);
  c.a *= smoothstep(0.02, 0.2, normalize(n).z) * step(0.84, r.y) * step(0.08, r.z);
  return c;
}`;
const BLANK = new THREE.DataTexture(new Uint8Array(4), 1, 1); BLANK.needsUpdate = true;
export const paintUniforms = p => ({ uPaint: { value: p ? p.texture : BLANK }, uPaintRect: { value: p ? new THREE.Vector4(p.x, p.y, p.w, p.h) : new THREE.Vector4(0, 0, 1, 1) } });
// 털 밑 바탕 메쉬에도 같은 그림을 입힘
export function paintBase(model, paint) {
  model.traverse(o => {
    if (!o.isSkinnedMesh || o.material.name !== 'Fur') return;
    o.material.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, paintUniforms(paint));
      sh.vertexShader = 'varying vec3 vRest, vRestN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRest = position; vRestN = normal;');
      sh.fragmentShader = 'varying vec3 vRest, vRestN;\n' + PAINT_GLSL + '\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n { vec4 pc = furPaint(vRest, vRestN); diffuseColor.rgb = mix(diffuseColor.rgb, pc.rgb, pc.a); }');
    };
    o.material.customProgramCacheKey = () => 'podong-base-paint';
    o.material.needsUpdate = true;
  });
}
const HEAD = `
uniform float uShell, uDensity, uLean;
varying vec3 vRest, vRestN;
varying float vFur;
float furHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec3 furHash3(vec3 p){ return vec3(furHash(p + 7.1), furHash(p + 3.7), furHash(p + 5.3)); }
${PAINT_GLSL}
`;
const MAIN = `void main() {
  if (vFur < 0.02) discard;
  float fh = uShell, fh2 = uShell * uShell;
  vec3 fn = normalize(vRestN);
  // 털 결: 아래로 흐르되 부위마다 살짝 소용돌이
  vec3 fg = vec3(0.0, -1.0, 0.0) + 0.55 * vec3(sin(vRest.y * 13.0 + vRest.z * 7.0), 0.0, sin(vRest.x * 11.0 + vRest.y * 9.0));
  vec3 flow = fg - fn * dot(fg, fn);
  // 털끝이 모이는 뭉치(clump) 중심
  vec3 cq = vRest * uDensity * 0.2, cid = floor(cq);
  vec3 cc = (cid + 0.5 + (furHash3(cid) - 0.5) * 0.6) / (uDensity * 0.2);
  // 겉털
  vec3 gq = (vRest - flow * uLean * fh2 - (cc - vRest) * 0.38 * fh2) * uDensity;
  vec3 gid = floor(gq); float frnd = furHash(gid); vec3 fjit = furHash3(gid) - 0.5;
  float gtall = 0.55 + 0.45 * frnd;
  bool guard = fh <= gtall && length(fract(gq) - 0.5 - fjit * 0.45) < 0.50 * (1.0 - 0.85 * fh / gtall);
  // 속털 (곱슬)
  vec3 uq = (vRest - flow * uLean * 0.5 * fh2 + 0.0014 * sin(fh * 21.0 + vRest.yzx * 420.0)) * uDensity * 2.3;
  vec3 uid = floor(uq); float urnd = furHash(uid);
  float utall = 0.26 + 0.30 * urnd;
  bool under = fh <= utall && length(fract(uq) - 0.5 - (furHash3(uid) - 0.5) * 0.5) < 0.62 * (1.0 - 0.6 * fh / utall);
  if (!guard && !under) discard;
  float furG = guard ? 1.0 : 0.0;
  if (!guard) { frnd = urnd; fjit = furHash3(uid) - 0.5; }`;
const COLOR = `#include <color_fragment>
  { vec4 pc = furPaint(vRest, vRestN); diffuseColor.rgb = mix(diffuseColor.rgb, pc.rgb, pc.a); }
  {
    float wht = smoothstep(0.25, 0.6, dot(diffuseColor.rgb, vec3(0.333)));
    vec3 tintW = mix(vec3(0.80, 0.60, 0.42), vec3(1.08, 1.03, 0.95), pow(fh, 0.7)) * mix(vec3(0.98, 0.90, 0.80), vec3(1.0), furG);   // 뿌리는 복숭아빛, 끝은 크림색
    vec3 darkC = diffuseColor.rgb * mix(0.4, 1.55, fh) + vec3(0.055, 0.034, 0.018) * fh2 * mix(0.4, 1.0, furG);   // 검은 털끝의 갈색 기
    diffuseColor.rgb = mix(darkC, diffuseColor.rgb * tintW, wht) * (0.86 + 0.28 * frnd);
  }`;

export function addFur(model, { shells = 28, length = 0.046, density = 165, lean = 0.022, paint = null } = {}) {
  if (paint) paintBase(model, paint);
  const fur = new THREE.Group(); fur.name = 'PodongFurShells';
  model.traverse(base => {
    if (!base.isSkinnedMesh || !base.geometry.getAttribute('_furlen') || base.material.name !== 'Fur') return;
    for (let i = 1; i <= shells; i++) {
      const h = i / shells;
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
      mat.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, { uShell: { value: h }, uLen: { value: length }, uDensity: { value: density }, uLean: { value: lean } }, paintUniforms(paint));
        sh.vertexShader = 'attribute float _furlen;\nuniform float uShell, uLen;\nvarying vec3 vRest, vRestN;\nvarying float vFur;\n' +
          sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
            vRest = position; vRestN = normal; vFur = _furlen;
            vec3 fN = normalize(normal), fG = vec3(0.0, -1.0, 0.0);
            transformed += fN * uLen * _furlen * uShell;
            transformed += (fG - fN * dot(fG, fN)) * uLen * _furlen * uShell * uShell * 0.45;   // 털끝이 아래로 처지게`);
        sh.fragmentShader = HEAD + sh.fragmentShader
          .replace('void main() {', MAIN)
          .replace('#include <color_fragment>', COLOR)
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(1.0, 0.42, furG * fh);   // 겉털의 기름진 윤기')
          .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(normal + fjit * 0.7 * fh);')
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.86, 0.68) * pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.5) * fh * 0.42;   // 역광에 빛나는 솜털`);
      };
      mat.customProgramCacheKey = () => 'podong-fur-4';
      const shell = new THREE.SkinnedMesh(base.geometry, mat);
      shell.bind(base.skeleton, base.bindMatrix);
      shell.frustumCulled = false; shell.receiveShadow = true;
      fur.add(shell);
    }
  });
  model.add(fur);
  return fur;   // fur.visible = false 로 끌 수 있어요
}
