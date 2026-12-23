# 무무랜드 (MooMoo Land): Claude Code 작업 규칙

세로 화면 픽셀 농장 경영 웹게임. 기획은 `GAME_SPEC.md`, 순서는 `docs/BUILD_STEPS.md`, 그림은 `docs/ART_GUIDE.md`를 따른다.

## 사용자
- 기획자다. 코드 설명 대신 "무엇이 바뀌었고 어디를 눌러 확인하는지"를 한국어로 짧게 알려준다.
- 한 번에 한 단계만 만든다. 끝나면 멈추고 확인을 받는다.
- 기획에 없는 시스템을 임의로 추가하지 않는다. 필요하면 먼저 묻는다.

## 기술
- Vite + TypeScript + Phaser 3. 서버 없음. 저장은 localStorage.
- 저장 데이터에는 `version`을 넣고, 구조가 바뀌면 변환 코드를 쓴다.
- 게임 화면은 360×640 기준 세로. 비율을 유지해 맞추고, 남는 곳은 배경색으로 채운다.
- 픽셀 그림은 `pixelArt: true`. 그림은 정수 배로만 키운다.
- 한글 글자와 메뉴 창은 캔버스가 아니라 HTML로 위에 얹는다. 작은 픽셀 화면에 한글을 그리면 뭉개진다.
- 터치와 마우스 모두 지원한다. 누르는 곳은 최소 44px.

## 구조
- 게임 규칙(`src/core`)과 화면(`src/scenes`, `src/ui`)을 분리한다. `src/core`는 Phaser를 import하지 않는다.
- 시간은 `src/core/clock.ts` 하나가 관리한다. 화면 프레임 수로 시간을 재지 않는다.
- 간식, 동물, 시설, 손님, 메뉴의 숫자와 이름은 코드에 쓰지 않는다. 전부 `data/*.json`에서 읽는다.
- 새 간식은 `data/snacks.json`에 한 줄 추가하면 상점, 색, 상품에 모두 반영되어야 한다.
- `available: 1`은 1차 버전에 등장한다는 뜻이다. 2, 3은 나중 버전이다.

## 동물 색 바꾸기
- 맛별 그림을 따로 두지 않는다. `assets/sprites/cow_base.png` 한 장의 색을 실행 중에 바꾼다.
- 바꿀 색: 얼룩 `#6a5c5e`, 몸 `#fdf9f3`. `snacks.json`의 `patch`, `body` 색으로 정확히 치환한다.
- 머리 장식은 따로 얹는다. 젖소 그림(62×56) 기준 x=20, 장식 아랫변이 y=14에 닿게 한다.
- `prototype/cow_farm_demo.html`에 동작하는 예시가 있다. 느낌은 참고하고 코드는 새로 짠다.

## 테스트 배포 (2026-12-22)
- 주소: https://moomoo-test-4ugak.pages.dev (Cloudflare Pages 프로젝트 `moomoo-test-4ugak`). 폰 테스트용.
- 짐작하기 어려운 이름 + 검색엔진 차단(`public/robots.txt`, `public/_headers`, index.html의 noindex)으로 올림. 주소를 아는 사람은 들어올 수 있음.
- 다시 올리기: `npm run deploy` (빌드 후 올림. wrangler는 옆 폴더 TopOfToeguen/server 것을 씀)

## 확인
- 단계가 끝나면 `npm run build`와 `npm test`를 통과시킨다.
- `src/core`의 계산식(가격, 만족도, 수확 시간)은 테스트를 쓴다.
- 없는 그림은 단색 네모 + 이름으로 두고, 빠진 그림 목록을 알려준다. 그럴듯한 대체 그림을 멋대로 만들지 않는다.

## 하지 않는 것
- 다른 게임의 그림, 화면 배치, 캐릭터, 문구를 베끼지 않는다.
- 로그인, 서버, 광고, 결제를 넣지 않는다.
