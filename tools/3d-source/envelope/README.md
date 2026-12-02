# Guilty by Default — Interactive 3D Envelope (Painterly edition)

> 이 폴더는 실사판의 **복사본**입니다. 모델·비율·타임라인·카메라·투명 배경·임베딩은 그대로이고,
> 재질/텍스처/셰이더만 유화(호퍼풍) 스타일로 바뀌었습니다. 실링은 깨지지 않고 덮개에 붙어 함께 열립니다.

## 이번 개정 요약

- **브랜드 컬러 (v4)**: 봉투 `#AB073D`, 실링 왁스 `#460E21`. 붓질·명암은 유지하고 색만 바꾸는 `tools/recolor.py 입력 출력 '#HEX' [밝기]`로 적용(선형광 기준 중앙값 = 지정색). 렌더 정면 기준 측정: 봉투 ≈ (172, 8, 59), 왁스 ≈ (70, 13, 30). 색을 다시 바꿀 때는 `source/pre_recolor`의 원본을 입력으로 사용.

- **봉투 물감 질감 (v3)**: 제공된 버건디 유화 스와치(`source/original/burgundy_wall.png`)를 봉투 표면 물감으로 그대로 사용 — 색, 붓질, 캔버스 결은 스와치에서, 접힘선·종이 가장자리는 원본에서 다시 그어 얹음(`tools/apply_ref_texture.py 스와치.png assets`). 덮개/몸체/안쪽은 같은 스와치를 다른 방향·위치로 잘라 무늬가 반복돼 보이지 않게 함. 스와치 결로 브러시 릴리프 맵도 생성.
- **편지지 유화 질감 (v3)**: 같은 스와치의 붓결·물감 두께감만(명도 변조) 편지지에 옮기고, 색은 원래 편지지 아이보리를 유지. 글자는 그 위에 칠해 넣음(`apply_ref_texture.py 스와치.png assets letter`).
- **봉투 마지막 자세**: 편지 뒤에서 오른쪽으로 치우치고 약 9° 기울어진 채 놓임 — 옵션 `envRest: { x: 0.62, rot: -0.16 }`.
- **붓질 텍스처 (왁스)** `source/tools/paint_textures.py` — 기존 알베도를 실제 붓 스트로크로 다시 칠함(큰 납작붓 크기의 물감 덩어리 스트로크, 스트로크마다 다른 명도·색조, 불규칙하게 끊기는 강모 결(드라이 브러시), 접힘선을 따라가는 방향장). 같은 스트로크로 `*_brush.png` 릴리프 맵을 함께 생성. 모든 붓질이 각 오브젝트의 UV에 붙어 있어 덮개가 열리고 편지가 접혀도 미끄러지거나 깜빡이지 않습니다.
- **편지 글자**는 종이를 칠한 뒤 원본 잉크 마스크를 "칠해 넣음"(가장자리 미세 흔들림, 안료 농도 차, 약한 번짐, 붓결 위에서 얇아짐). 레이아웃·위계·로고 위치는 원본과 동일.
- **회화 셰이더** (`paintMat` in `EnvelopeExperience.js`) — 무광 Lambert로 실제 빛·그림자·AO를 계산한 뒤, 그 명암을 몇 개의 부드러운 명도 면으로 다시 칠함(셀 셰이딩 아님, 외곽선 없음). 면의 경계는 해당 표면의 붓 릴리프를 따라 끊어지고, 밝은 면은 따뜻하게, 그림자 면은 차갑고 깊게. 월드 공간의 사선 "빛 웅덩이"가 벽에 떨어지는 빛처럼 봉투를 가로지릅니다. 왁스 하이라이트는 반사광이 아닌 작은 색면(dab).
  조절값: `import { PAINT } from './envelope-experience.module.js'` — `bands, soft, brush, light, shadow, lightLevel, shadowLevel, poolLo/poolHi`.
- **실링 왁스**: 균열·파편 없음. `Wax_Seal`은 `Envelope_Flap` 그룹의 자식이며, 매 프레임 덮개 스트립의 해당 지점(위치·접선)에 고정되어 회전축과 휨을 그대로 따라갑니다. 클릭 즉시(0.50s) 멈춤 없이 한 번의 부드러운 동작으로 열립니다(0.50–1.60s, sine.inOut).
- **봉인 자국** (`assets/wax_tear.png`, `tools/make_tear.py`): 왁스가 붙어 있던 봉투 몸체 부분(덮개 밖 초승달 영역)에 염색층이 벗겨진 종이 섬유와 왁스 부스러기. 봉인 상태에서는 왁스에 가려져 있다가 덮개가 들리며 드러납니다.
- **마지막 장면**: 봉투는 아래로 사라지지 않고 편지지 뒤에서 아래·양옆으로 살짝 보이게 머뭅니다(`envRestY`).
- **편지지 교체**: 새 스캔(`source/original/letter.jpg`)을 `tools/prep_letter.py`로 처리 — 접힘 자국(911px, 1811px)을 자동 검출해 회전축을 맞춤. 윗단이 가장 길어서 바깥 접힘이 되고, 펼칠 때 위 → 아래 순서입니다. 다른 스캔으로 바꿀 때: `python3 tools/prep_letter.py 새스캔.jpg assets && python3 tools/paint_textures.py assets letter,back`
- **완전한 3D 뷰어**: 드래그 회전, 휠/핀치 확대(0.3–2.6배), 더블클릭 시점 초기화(`exp.resetView()`), 짧은 탭/클릭만 재생. 봉투 바깥면·왁스 밑면 추가(뒤에서 봐도 비지 않음). 옵션 `orbit: false`로 끌 수 있음. 영상 내보내기는 항상 정면 시점.

Three.js + GSAP로 만든 실링왁스 봉투 개봉 인터랙션. 원본 이미지 두 장을 직접 텍스처로 사용하며, 캔버스는 오브젝트 바깥이 완전한 투명(alpha 0)이라 어떤 웹 배경 위에도 올릴 수 있습니다.

## 폴더 구성

| 경로 | 내용 |
|---|---|
| `index.html` | 데모 페이지 (배경 전환, 다시 재생, PNG 시퀀스·WebM 내보내기) |
| `embed-example.html` | 기존 사이트에 넣는 최소 예제 |
| `envelope-experience.js` | **단일 번들** (Three.js·GSAP 포함, 외부 CDN 의존 없음). `<envelope-opening>` 커스텀 엘리먼트 정의 |
| `envelope-experience.module.js` | 이미 three / gsap를 쓰는 프로젝트용 ESM (three, gsap를 import) |
| `assets/` | 런타임 텍스처 + `geometry.json` (모두 상대 경로, 외부 의존 없음) |
| `source/src/` | 컴포넌트 원본 소스 (`EnvelopeExperience.js`, `envelope-element.js`) |
| `source/tools/` | 텍스처 가공(`prep_textures.py`), 오프라인 렌더(`render_frames.py`), 검증 스크립트 |
| `source/original/` | 원본 이미지 2장 (수정 없음) |
| `renders/` | 주요 상태 캡처(RGBA PNG), 배경별 합성 검증, 원본 비교, 투명 WebM |

## 로컬 실행

ES 모듈과 `fetch`를 쓰므로 파일을 더블클릭(file://)하지 말고 정적 서버로 여세요.

```bash
cd guilty-envelope-3d
python3 -m http.server 8080        # 또는: npx serve .
# http://localhost:8080/index.html
```

URL 옵션: `?bg=%23000000` 배경색, `?ui=0` 컨트롤 숨김, `?t=2.4` 특정 시점으로 정지.

## 기존 웹사이트에 삽입

`envelope-experience.js`와 `assets/` 폴더를 같은 위치에 올린 뒤:

```html
<script type="module" src="/envelope/envelope-experience.js"></script>

<envelope-opening asset-base="/envelope/assets/"
                  style="display:block; width:100%; height:80vh;"></envelope-opening>
```

- 요소 크기만 정해주면 됩니다(반응형: ResizeObserver로 자동 프레이밍, 고해상도 디스플레이는 DPR 최대 2배).
- 배경은 건드리지 않습니다. 부모 요소의 배경·이미지·그라디언트가 그대로 비칩니다.
- 속성: `asset-base`, `autoplay`, `no-click`
- 메서드: `play()`, `reset()`, `replay()`, `seek(초)`, `exportPNGSequence(opts)`, `exportWebM(opts)`
- 이벤트: `ready`, `statechange` (`detail`: `idle` | `playing` | `done`)

```js
const el = document.querySelector('envelope-opening');
el.addEventListener('statechange', (e) => { if (e.detail === 'done') showNextSection(); });
document.querySelector('#again').onclick = () => el.replay();
```

React/Vue 등에서는 클래스를 직접 쓸 수 있습니다:

```js
import { EnvelopeExperience } from './envelope-experience.module.js'; // three, gsap 필요
const exp = new EnvelopeExperience(containerDiv, { assetBase: '/envelope/assets/' });
await exp.ready;
// 언마운트 시 exp.dispose();
```

## 배포

정적 파일만 있으면 됩니다(빌드 서버 불필요). `envelope-experience.js`, `assets/*`를 CDN/호스팅에 올리면 끝입니다.
- 다른 도메인에서 assets를 서빙하면 CORS 헤더(`Access-Control-Allow-Origin`)가 필요합니다(WebGL 텍스처 규칙).
- 전체 용량 약 6.5 MB(텍스처 5.8 MB + JS 0.65 MB, gzip 시 JS ≈ 170 KB). 텍스처는 장기 캐시 권장.

## 애니메이션 파라미터

생성 시 옵션으로 덮어쓸 수 있습니다: `new EnvelopeExperience(el, { timing: { flapDur: 0.9 }, flapBend: 0.25 })`
커스텀 엘리먼트는 연결 전에 `el.options = {...}`를 지정하면 됩니다.

| 옵션 | 기본값 | 의미 |
|---|---|---|
| `timing.flap / flapDur` | 0.50 / 1.10 | 클릭 즉시 덮개가 접힘선 기준으로 열림 (왁스 동반) |
| `timing.extract / extractDur` | 1.80 / 0.80 | 접힌 편지가 봉투 안에서 빠져나옴 |
| `timing.unfoldOuter / unfoldInner` | 2.56 / 3.06 | 아래 → 위 순서로 펼침 |
| `timing.exitEnvelope` | 2.72 | 봉투가 편지 뒤 자리(`envRestY`)로 살짝 내려앉음 |
| `timing.end` | 4.50 | 전체 길이 |
| `flapBend` | 0.32 rad | 덮개가 열릴 때 끝부분이 뒤따라오는 휨 정도 |
| `letterBend` | 0.42 rad | 편지 패널이 펼쳐질 때 휨 정도 |
| `waxThickness` | 0.032 | 왁스 두께(봉투 폭 = 3 기준) |
| `envelopeFill / letterFill` | 0.78 / 0.92 | 시작/최종 화면 점유율 |
| `fov` | 16 | 원근 왜곡을 줄이기 위한 좁은 화각 |
| `shadowStrength` | 0.62 | 실시간 그림자 농도 |
| `pixelRatioCap` | 2 | 고해상도 렌더 상한(성능) |

## 영상 출력 (투명 배경)

- **브라우저에서**: 데모의 `PNG 시퀀스`(RGBA PNG zip) / `WebM (alpha)` 버튼. WebM은 WebCodecs로 색상·알파 두 스트림을 인코딩해 표준 방식(AlphaMode=1, BlockAdditional)으로 묶습니다(Chrome/Edge 확인).
- **오프라인 고품질** (헤드리스 Chrome + ffmpeg):
  ```bash
  python3 source/tools/render_frames.py out_frames 30 1920 1080 http://localhost:8080/index.html?ui=0
  ffmpeg -framerate 30 -i out_frames/frame_%04d.png -c:v libvpx-vp9 -pix_fmt yuva420p -crf 22 -b:v 0 -auto-alt-ref 0 envelope_alpha.webm
  ffmpeg -framerate 30 -i out_frames/frame_%04d.png -c:v prores_ks -profile:v 4444 -pix_fmt yuva444p10le envelope_alpha.mov   # 편집툴용
  ```
- 참고: Safari는 VP9 알파 WebM을 재생하지 못합니다. Safari용 투명 영상이 필요하면 HEVC-alpha(.mov)를 macOS에서 따로 인코딩하세요.

## 제작 방식과 기술적 한계

**Three.js 자체 구현을 선택**했습니다(Blender 없음). 정면 고정 카메라라는 조건 덕분에, 원본 사진을 닫힌 상태의 각 부품에 평면 투영 UV로 입히면 초기 상태가 사진과 거의 동일하게 나오고, 움직이는 부분만 실제 3D로 표현하면 되기 때문입니다.

- **봉투**: Back / Side_Folds(L·R) / Front / Flap 독립 메시. 덮개는 상단 접힘선에 피벗을 둔 분할 메시로, 접힘부(crease)는 종이가 층을 감싸는 형태로 계산하고 열리는 동안 끝부분이 뒤따라오는 휨을 줍니다.
- **가려졌던 영역 복원**: 덮개 아래·실링 아래 종이는 사진의 깨끗한 영역에서 섬유 패치를 합성하고 주변 색으로 맞췄습니다. 사진에 구워진 덮개 그림자는 지우고 실시간 그림자로 다시 만들어, 열릴 때 그림자가 이중으로 남지 않습니다.
- **실링왁스**: 사진에서 외곽선을 반경별로 추출해 불규칙한 실루엣을 만들고, 림·중앙 면의 단면 프로파일 + 엠블럼 음각을 실제 높이로 변위했습니다. 음각은 밝기를 그대로 높이로 쓰지 않고, 위 조명에서 "어두운 윗벽 + 밝은 아랫턱"으로 나타나는 홈을 검출해 U자 단면을 부여했습니다. 색상은 사진에서 가져오되 재구성한 형태로 부분적으로 조명을 걷어내 실시간 하이라이트(소프트박스 반사)와 겹치지 않게 했습니다. (유화판에서는 깨지지 않고 덮개와 함께 움직입니다.)
- **편지**: 원본 스캔을 그대로 UV 텍스처로 사용(텍스트 재생성 없음). 스캔에 있는 실제 접힘 자국(810px, 1681px)에 회전축을 맞춰 Top/Middle/Bottom 3패널로 나누었고, UV는 전체 이미지에서 연속이라 접힘선에서 글자가 어긋나지 않습니다. 뒷면은 잉크를 지운 같은 종이.
- **색 재현**: 톤매핑 없이 조명을 보정해, 정면 종이가 원본 픽셀값을 ±2 수준으로 재현합니다(측정값은 `renders/compare`).

한계:
- 엠블럼 음각은 단일 사진에서 복원했기 때문에 일부 획(특히 날개 깃털 끝)이 원본보다 약간 거칠고, 림의 날카로운 하이라이트는 원본보다 약합니다. 브랜드 정확도가 최우선이라면 원본 인장 도장 벡터/실측 데이터로 높이맵을 교체하면 됩니다(`assets/wax_height.png`, `wax_normal.png` 교체만으로 반영).
- 종이에는 두께가 없어(실제 종이처럼 얇음) 아주 비스듬히 돌려 보면 면이 얇은 선으로 보입니다.
- 검증은 헤드리스 Chrome(소프트웨어 GL)에서 했습니다. 실제 GPU·Safari·모바일 기기에서의 프레임레이트는 직접 확인하지 못했습니다.
