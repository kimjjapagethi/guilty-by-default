# Humanoid Company — 동의서 봉투 3D 인터랙션 (2종)

- `seoyeon/` — 유가족 인도적 지원 안내 (서연님께)
- `russo/` — 인도적 지원 및 생활 안정 제안서 (루소님께)

각 폴더가 그대로 올릴 수 있는 완성본이에요 (`index.html` + `document-experience.js` + `assets/`).
로컬에서 볼 때는 폴더에서 `python3 -m http.server` 후 `http://localhost:8000` (파일을 더블클릭해 열면 텍스처가 안 불러와져요).

## 모션
1. 클릭 → 풀로 붙은 덮개가 **왼쪽 모서리부터** 들리고, 떼어지는 경계가 약 1.2초 동안 오른쪽으로 지나감 (살짝 걸렸다 풀리는 느낌)
2. 오른쪽 끝까지 떨어지면 덮개가 휙 열림 (닫혀 있을 땐 덮개가 봉투에 밀착 — CONFIDENTIAL 도장이 이어져 보임)
3. 서류가 입구에서 빠르게 빠져나오고(0.8초) 가운데로 와서 펼쳐짐, 봉투는 뒤에 비스듬히
4. 서류를 누르면 펄럭이며 종이 소리 (하단 '종이 소리 켬/끔')
- 드래그 회전 · 휠/핀치 확대 · 더블클릭 시점 초기화 · 배경 투명

## 임베드
```html
<script type="module" src="document-experience.js"></script>
<document-envelope asset-base="./assets/" no-seal flap-style="peel" style="width:100%;height:80vh"></document-envelope>
```
메서드 `play() reset() replay() seek(t)` · 이벤트 `statechange`('idle' | 'playing' | 'done'), `ready`

## 디자인 값
- 봉투 `#D5EDF1`, 도장·문구·라벨 선 `#4F838D`, 흰 주소 라벨과 검은 글씨는 원본 유지
- 유화 질감: 기존 작업과 같은 붓질 텍스처 (밝은 민트에 맞게 강도만 낮춤)
- 서류: 보내주신 디자인 그대로(흰 종이) + 유화 질감

## 조정 옵션 (JS로 생성할 때)
`peel: { dur: 1.25(떼어지는 시간), lift: 0.095(들리는 높이), front: 0.32(경계 부드러움), swing: 0.95(열리는 시간) }`,
`extractSpeed: 0.72`(종이 나오는 시간 비율, 작을수록 빠름), `soundVolume: 0.55`

## source/
엔진(`DocumentExperience.js`, `document-element.js`, `paper-sound.js`)과 텍스처 생성 스크립트(`prep_hc.py`:
봉투 사진 + 서류 이미지 → 재채색·유화 질감·덮개 정리). 길티바이디폴트 서류도 같은 엔진(기본값: 실링왁스·스윙 열림)으로 돌아가요.
