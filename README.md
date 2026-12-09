# Guilty by Default (길바디) — 전시/웹 게임 (v4)

시나리오: 「AI 책임 딜레마 시나리오 대본집」. 첫 화면(플레이·설정) → 오프닝 S#0 → 인물 선택(서연(유족) / 루소(피자 가게 사장) / 대통령) → 인물별 도입 → **선택 1**(3지) → 파급 → 중간 장면(단체 정보 카드) → **선택 2**(3지) → 엔딩(인물별 5개, 총 15개) → 마지막 화면.

엔딩 매핑(선택1 × 선택2 → 엔딩 번호)
- 서연(A): 1번→[2,3,1] · 2번→[2,4,1] · 3번→[2,5,1]  (예: 선택1=1, 선택2=1 → A-2)
- 루소(B), 대통령(C): 1번→[1,2,3] · 2번→[1,2,3] · 3번→[4,2,5]

## 실행
```
npm run dev
```
게임 http://localhost:3000 · 옆 화면 /side · 편집기 /editor · 디자인 시스템 /design
(포트 변경: PowerShell `$env:PORT=3100; npm run dev`)

주소 옵션: `?kiosk=1` 또는 `?zone=1` 90초 무입력 시 처음으로 · `?test=1` 통계에서 제외
조작: 마우스 클릭(선택·다음). Esc = 설정(소리·처음 화면으로), 플레이 중 우측 상단 톱니바퀴도 같은 설정

## 파일
| 파일 | 역할 |
|---|---|
| `public/index.html` | 게임 진입 |
| `public/game.js` / `game.css` | 게임 흐름 / 화면 (ds.css 토큰만 사용) |
| `public/script.json` | 모든 대사·선택지·엔딩 (편집기가 씀). 초기본 `script.default.json` |
| `public/editor.html` | 스크립트 편집기 (오프닝·단체 카드·인물별 도입/선택/중간/엔딩/매핑표) |
| `public/side.html` | 옆 화면 (인물별 엔딩 비율·선택 비율) |
| `server.js` | 저장·통계 (의존성 없음). 기록 `data/plays3-<mode>.jsonl` |
| `tools/mk_script.py` | docx 시나리오 → script.json 생성기 (`python tools/mk_script.py`) |
| `public/media/common/s0_delivered.png` | 첫 화면 배경 |

## 이미지
`public/scenes/<컷번호>.webp|png|jpg` 로 넣으면 자동 표시 (컷 번호 예: `S0-1`, `A-S3b`). 없으면 배경 색만 나옵니다.

## 기록 스키마 (`/api/play`)
`{ sid, src, test, ch(0~2), c1(0~2), c2(0~2), ending('A-1'~'C-5') }` — 엔딩은 선택한 인물의 것이어야 저장됩니다. 20판 이상 모이면 전체 통계, 인물별 5판 이상이면 그 인물의 비율을 공개합니다. 이전 `plays*.jsonl` 은 읽지 않습니다.

## 폴더 구조 (웹사이트 포함)

```
public/
  index.html            메인
  statement/ research/ team/   사이트 페이지 (tools/mk_site.py 로 생성)
  play/                 게임 (game.js, game.css, script.json, side.html, editor.html)
  shared/               ds.css(디자인 시스템), site.css(사이트), logo_*.svg, fonts/
  research/img/         리서치 피드 이미지
tools/mk_script.py      게임 대본 생성:  python3 tools/mk_script.py public/play/script.json
tools/mk_site.py        사이트 페이지 생성:  python3 tools/mk_site.py
```

- 전시 PC: `node server.js` 후 `/play/?zone=1`. 옆 화면 `/side`, 편집기 `/editor`.
- 사이트 글(리서치 피드, 팀 소개)은 `tools/mk_site.py` 위쪽 데이터를 고치고 다시 실행하세요.
- GitHub Pages는 정적 호스팅이라 서버 API(`/api/*`)가 없습니다. 웹 플레이 통계 저장은 추후 Google Sheets 연동 예정.

## 폴더 정리 규칙 (2026-12-09)

| 위치 | 용도 |
|---|---|
| `public/` | 서버가 그대로 내보내는 것만. 백업·원본 파일을 두지 않는다 |
| `public/index.html` | 웹사이트(해시 라우팅 단일 파일). 이미지는 `public/img/` |
| `public/play/` | 게임 (`game.html`, `game.js`, `game.css`, `media/`) |
| `public/map-test.html` | 인물 관계도 맵 테스트 (이미지는 `public/img/map/`) |
| `_archive/backups/` | `*.before-*` 백업 전부 (public 안의 같은 경로 구조로 보관) |
| `_archive/originals/` | 웹 이미지의 원본 PNG, 모자이크 전 사진 등 (**공개하면 안 되는 원본 포함**) |
| `_archive/figma-downloads/` | 피그마에서 받은 임시 이미지 |
| `_archive/to-delete/` | 지워도 되는지 확인 중인 것 |
| `tools/` | 변환·동기화 스크립트 (`sync-cover.py`: 게임 커버 → 웹 첫 화면) |

`_archive/`는 `.gitignore`에 들어 있어 GitHub에 올라가지 않는다. 새 백업은 `public/` 밖 `_archive/backups/`에 만든다.
