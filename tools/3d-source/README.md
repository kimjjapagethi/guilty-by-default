# 3D 원본 보관소 (서버에 올라가지 않음)

- desk/      — 책상(서류·편지) 3D 원본. 단독 실행: desk/index.html
- envelope/  — 봉투 3D 원본. 단독 실행: envelope/index.html
- desk-backups/ — 게임용 desk-experience.js 수정 전 백업들

게임이 실제로 읽는 파일은 여기가 아니라 아래입니다.
- public/play/media/desk/      (desk-experience.js + assets/)  ← 게임용 수정본
- public/play/media/envelope/  (envelope-experience.js + assets/)

원본을 바꿨다면 assets를 위 게임용 폴더에 복사하세요. (desk-experience.js는 게임용으로 패치되어 있어 덮어쓰면 안 됩니다)
