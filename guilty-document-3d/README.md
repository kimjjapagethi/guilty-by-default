# Guilty by Default — 서류 봉투 3D 인터랙션 (단독 페이지)

`site/` 폴더가 그대로 올릴 수 있는 완성본이에요 (지금 올라가 있는 'Guilty by Default — Document Envelope' 페이지와 같은 파일).
로컬에서 볼 때는 `site/`에서 `python3 -m http.server` 후 `http://localhost:8000` (더블클릭으로 열면 텍스처가 안 불러와져요).

## 들어 있는 수정
- 덮개가 열리면 입구에 서류가 보이고, 거기서 한 번에 당겨 나옴 (봉투는 같은 곡선으로 아래로)
- 종이 색 #FAF4EF가 제대로 보이도록 조명 방향 수정
- 새 실링왁스 디자인 (날개 달린 돼지 · 안쪽 테두리 · 오른쪽이 불룩한 테두리)
- 서류를 누르면 펄럭이며 부드러운 종이 소리 (하단 '종이 소리 켬/끔')

## 임베드
```html
<script type="module" src="document-experience.js"></script>
<document-envelope asset-base="./assets/" style="width:100%;height:80vh"></document-envelope>
```

`source/`: 엔진 소스 (`DocumentExperience.js`, `document-element.js`, `paper-sound.js`)
`renders/`: 열리는 영상, 종이 소리 미리듣기(wav), 실링왁스 미리보기
