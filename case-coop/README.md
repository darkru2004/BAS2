# BAS2 COOP CASE 0.1.1 — 협력 전용 개발 표준

## 목적

BAS2(V2.16)의 아카이브 연동을 게임 제작자가 다시 구현하지 않게 한다. 완성된 게임은 기존처럼 단일 `index.html`이고, 아카이브 외부에서도 자체 실행한다. 케이스는 화면을 그리지 않으며 장르/규칙/AI 품질/아트 스타일을 정하지 않는다. 현재 등록된 게임은 변경하지 않는다.

- **BAS2 담당:** `runtime.js` 및 빌더/검증기 원본 관리. READY/START/RESULT/ACK/ERROR, 버전·좌석·경기 ID 검사, 프로필/AI 데이터, AI 팀원 실행 루프, 호스트 권위/좌석별 스냅샷/재동기화, 중복·오래된 행동 차단, 결과 저장 전 재대전/나가기 방지 담당.
- **게임 담당:** 실제 규칙, AI 선택 품질, 게임 전용 UI·아트·음원·FX·이벤트 매핑·저장, 옵션, 공개 정보 필터 및 실기기 플레이 담당. `runtime.js` 수정 및 플랫폼 메시지 직접 송수신 금지.
- **범위:** 순수 협력 게임 전용 CASE. `caseVersion: "0.1.1-coop"`, `modes: ["coop", "multiplayer"]`, `networkVariant: "coop"`, `networkVersion: 1`, `leaguePlayers: []`. 실제 1좌석 솔로를 지원하면 `solo` 추가 및 1인 지원 선언. 3인 이상 지원 시 혼합 온라인 `onlineBots: true` 필수. 팀 결과는 `{result:{outcome,score}}`이며 경쟁 순위와 리그 auto는 금지. 일반 전적과 온라인 전적은 모든 인간 참가자에게 저장한다. 별도 승인받은 로컬 전용만 multiplayer/networkVariant/networkVersion을 제거하고 onlineBots:false로 선언한다. 기존 경쟁 CASE 0.1.1 및 이미 등록된 게임은 변경하지 않는다. 인간 온라인 2~4명, 실제 지원 인원 내 AI 팀원, 방장 권위 상태/좌석 검증/게스트 스냅샷/재동기화. 방장 새로고침/이탈 후 승계는 미지원이다.

## 필수 플레이 흐름 (0.1.1)

- 일반 플레이 및 혼합 온라인의 봇 행동은 CASE가 기본 800ms 간격으로 순차 처리한다. 각 상태 갱신을 UI에서 실제로 보여준다. 자동 리그(auto)는 대기 없이 처리한다(협력 CASE에는 auto 없음).
- 초기 선턴은 게임 규칙에 따라 engine.create에서 결정한다. 특별한 선턴 규칙이 없다면 경기 시드 기반 균등 무작위(예: Math.floor(BAS2Case.rng(seed)() * players.length)). 인간/seat 0/호스트를 선턴으로 고정하지 않는다. actors는 실제 규칙의 행동 좌석을 반환한다.
- 기존 0.1.0 납품은 기존 검증기로 검수 가능하다. 새 개발은 이 버전을 사용한다.

## 1. 개발자가 받는 것

**CASE는 마지막 포장이 아니라 개발 시작 시 사용하는 골격이다.** 시안·아트 승인 절차는 유지하고 UI 제작 전에 실제 규칙·AI를 CASE의 단일 동기 JSON 엔진으로 구축한다.

`starter/`를 별도 소스 폴더에 복사한다. 케이스 자체, 브라우저 검증기, 테스트 픽스처는 고치지 않는다. 예시 매니페스트의 인원/모드/게임 ID와 파일 경로는 실제 게임에 맞춰 정한다. `tests/fixture`는 규칙 API 참고용 가상 엔진이며 납품 대상이 아니다. 기존 GAME-DEVELOPMENT.md의 시안 승인, CODE ZERO, 50명 캐릭터, 내장 엔진팩, BGM 등의 완성 기준은 그대로다.

```sh
cp -R case-coop/starter my-game
# my-game/index.template.html + game.json + 실제 이미지/음원 + <id>-HANDOFF.md 준비
node case-coop/tools/build-game.mjs my-game my-build
node case-coop/tools/verify-game.mjs my-build
```

빌드 출력 경로는 매번 비어 있는 폴더를 사용한다. 빌더가 두 삽입 지점에 케이스 원본과 game.json을 삽입하므로 게임 제작자가 계약 코드를 복사하거나 조립하지 않는다. 게임 플레이용 JS/CSS/폰트/아트/음원은 HTML에 내장한다. 표지 PNG(1024×1024), 책등 PNG(256×1024), 전용 BGM 파일, 실제 HANDOFF를 등록 자료로 별도 포함한다. game.json의 `caseVersion`은 고정하며 `version/uiRevision`은 정상 버전 정책 적용.

최초 플레이 가능 상태부터 빌드된 **동일 index.html**로 사용자 검수한다. 최종 검수본을 새로 생성하지 않는다. CSS/아트/UI는 모두 게임이 소유한다. 독립 실행은 브라우저에서 직접 파일 열기/채팅방 미리보기로 가능하다. 아카이브에서 실행하면 별도의 standalone 초기 메뉴가 아니라 START로 진입한다.

## 2. 고정 함수 계약

엔진 입출력은 JSON 데이터만 허용한다. 입력은 깊은 읽기 전용 복사본이고 부수 효과 없이 새 상태를 반환한다. DOM/소리/애니메이션은 UI에서만. 현재 권위 상태는 호스트(또는 로컬)에만 있다.

**단일 실제 엔진(Single Source of Truth) 필수:** 독립·일반 플레이 및 온라인은 단 하나의 실제 규칙·AI·상태 전이 코드를 공유한다. `apply`와 `chooseAction`의 동기 JSON 계약을 지키고 DOM/await/FX/비결정적 난수를 섞지 않는다. UI 연출은 확정 상태에서 재생하며 실제 선택 대기는 상태 및 합법 action으로 표현한다. 별도 규칙 복사본·더미/카운터/축소 엔진·가짜 RESULT·모드 위장은 검사 통과 여부와 상관없이 불합격이다. 리그 제외는 일반 플레이 엔진 검증·온라인·전적 제외가 아니다.

기존 게임 이전 시 원본 및 해시를 보존하고, 원본의 규칙·AI에서 연출만 분리한다. 초기 상태·난수·행동 열을 고정해 원본과 상태/AI 판단/결과를 대조하고 난이도별 결과 분포를 보조 검증한다. 일반 플레이와 지원 모드의 실제 호출 경로를 검증한다. 분리 전 독립 실행본은 사용자 승인 및 런처 실제 호환 검증을 거친 native-host 연동 예외를 유지할 수 있다. CASE 적합으로 표시하지 않는다.

| 함수 | 게임이 작성할 내용 |
|---|---|
| `create({seed,mode,variant,options,players})` | 초기 상태 JSON 객체. rules RNG는 seed 기반, 이후 RNG 상태를 JSON에 저장. players는 seat/type 및 AI id·skill·traits. |
| `actors(state)` | 행동 가능한 실제 좌석 번호 배열. 미완료 상태에서 빈 배열 금지. 패스/선택/단계 진행도 합법 행동으로 표현. |
| `view(state,seat)` | 해당 좌석이 실제로 볼 수 있는 정보만 JSON 객체. 다른 손패, 비공개 덱/난수 상태를 절대 반환하지 않는다. |
| `legalActions(state,seat)` | 선택 사항. 현재 좌석의 JSON 합법 행동 배열. 반환이 없으면 UI/AI가 직접 판단. |
| `validateAction(state,seat,action)` | 합법·차례·비용·타깃·중복 여부를 전부 확인해 정확히 true/false 반환. |
| `apply(state,seat,action)` | 검증된 동작을 규칙대로 적용한 새 JSON 상태. |
| `chooseAction(snapshot,{seat,character,skill,random,options,test})` | AI가 자기 좌석 뷰로 합법 행동 선택. random()으로 결정적 AI 난수. skill 1~10 및 성향은 실제 게임에 반영. test=true면 인간 좌석 브라우저 완주용 합법 행동 선택. |
| `result(state,{variant,players})` | 진행 중 null. 순위 ranking 금지. 솔로/협력 종료 시 {result:{outcome,score}}. score 미사용 null. |

함수 `BAS2Case.rng(seed)` 이용 가능. 게임별 확장/옵션이 START에 미지정이면 engine.create에서 기본값 또는 호스트만 행동할 수 있는 설정 단계 생성(선택 결과를 합법 action으로 반영하고 공개 view로 공유). 협력 게임에는 리그 auto가 없다. self-sim은 실제 동일 엔진을 별도 테스트에서 직접 실행하고 지원 인원별 팀 승패·오류를 검증한다.

## 3. UI 연결 (게임 고유 화면)

`BAS2Case.attach({engine,ui,standalone})` 한 번만 호출한다.
- `ui.render(snapshot,context,controls)`: snapshot은 `{revision,actors,view,legalActions,completion}`. context의 `players,seat,mode,variant,phase,acked,waiting,network,options`를 사용. phase는 idle/running/syncing/completed/error. 결과 및 ACK 상태는 render에 재반영된다. 협력 모드에서는 팀 결과와 ACK 상태를 표시한다.
- 인간 조작: `controls.submit({action,revision:snapshot.revision})`. 결과 false는 거절/아직 조작 불가. 화면은 authoritative snapshot에만 맞춘다. 바로 화면에 임의 이동 결과를 확정하지 않는다.
- `context.players[seat].profile`은 인간 이름/초상화, `character`는 AI 이름·레벨·traits·portrait·expressions·lines. 실제 이미지와 공개 대사 이벤트는 UI가 연결한다. V2.17부터 대사는 GPT 중앙 전담이며 `BADialogue.say(seat,eventKey,{actor:context.players[seat],targetSeat,eventId})`만 호출한다. 자체 대사/랜덤 선택/fallback 금지. 독립 HTML에는 공식 `tools/dialogue_build.py <gameId> --embed index.html`로 생성한 스냅샷을 내장한다. 초상화/UI 대사·음원을 snapshot에 넣지 않는다.
- `controls.rematch()/exit()`는 BAS2 허용 및 ACK 후에만 동작. `controls.retryResult()`는 ACK 실패/누락 시 동일 결과 재전송 전용. `standalone(controls)`의 시작 UI에서 `controls.startLocal({seed,players,options})` 호출. 독립 핫시트는 `controls.setLocalSeat(seat)`로 공개 뷰 전환. 로컬 재시작은 startLocal.
- `ui.onStatus(context)`, `ui.onError({code,message},context)`를 실제 게임에 표시한다. 온라인 상태와 대기 상태 표시; 게스트는 실제 호스트의 동기화 전 행동하지 않는다. 게임별 저장은 플랫폼 전적과 별도이고, 케이스가 임의로 게임 진행 상태를 복원하지 않는다.
- BAS2의 실제 parent/referrer 출처만 관리 모드 허용. 직접 iframe 메시지 처리는 금지. 온라인 액션/스냅샷은 JSON만, 전체 봉투 60,000바이트 이내(64KiB 서버 한계 대비 여유). 공개 뷰의 의미상 비공개 정보 제거는 반드시 게임별 검증한다.

## 4. 자동 게이트 및 승인 순서

Node 20+ 및 Python 3+ (브라우저 검증 시 Playwright). 배포에 사용하는 패키지와 동일 바이트로 검증. 제작자가 작성한 PASS 문자열로 대체할 수 없음.

```sh
# 아카이브 관리자가 직접 실행
python -m pip install playwright
python -m playwright install chromium
node case-coop/tools/verify-game.mjs my-build
python case-coop/tools/browser-check.py my-build /tmp/case-report.json
node case-coop/tools/verify-game.mjs my-build /tmp/case-report.json
node tools/register-game.mjs my-build https://darkru2004.github.io/BAG1/<id>/ --case-pilot --report /tmp/case-report.json
```

- 게이트: enum/인원/모드/버전 검사, 원본 케이스 및 매니페스트 바이트 검사, 표지/책등 해상도·BGM·HANDOFF 실파일 검사, 외부 의존 차단 검사, 패키지 주요 파일 해시; 브라우저 검사에서 등록된 모든 play 인원/모드, 온라인 인간/AI 조합, 재연결·결과·ACK, 독립 실행, 3 viewport/회전 검증. 리포트는 아카이브 담당이 같은 최종 바이트로 생성하며, 자체 PASS·가짜 테스트 파일·누락된 검사 이름은 승인 근거 아님.
- 런타임 회귀: `node --test case-coop/tests/controller.test.mjs tests/core.test.mjs tests/network.test.mjs`. CI에서 독립 가상 엔진의 브라우저 스모크를 실행한다.
- **기계 검증 한계:** 게임별 합법 행동과 실제 규칙, AI 난이도, 숨은 정보 의미, 실제 손 조작, 아트·FX·대사·BGM 및 저장, Worker 실제 네트워크는 별도 플레이 검수한다. 자동 검사 성공만으로 실제 게임 완성 표시하지 않는다. 3 UI 시안 비교, 실기기 실제 클릭, 실제 서버 인간 2명 이상/혼합, 사용자 승인 절차는 유지.
- 승인된 동일 HTML/메타데이터/아트 ZIP 제출 → 아카이브의 **직접 검증** → BAG1 반영·배포 URL 실파일 확인 → BAS2 등록/배포. 실패하면 카탈로그 공개 금지. 기존 게임에는 케이스 요구를 소급하지 않는다. 신규 게임은 이 규격 및 최신 GAME-DEVELOPMENT.md를 적용한다. 기존 등록 게임은 발견된 실제 문제만 개별 보완한다.

## 5. 원본 보존 및 대화 복구
- `checkpoint.template.json`을 게임 작업 폴더에 복사해 `<gameId>-checkpoint.json`으로 유지한다. 규칙/구성품 데이터와 에셋 매핑 JSON은 실제 파일로 별도 보존하고 체크포인트에 상대 경로·해시를 기록한다. 채팅 종료/초기화에 대비해 시안 승인·에셋 제작 묶음·엔진 빌드·각 플레이본 전달 직후 덮어쓰지 말고 최신 체크포인트와 해당 원본 파일을 Drive의 게임 작업 폴더에 실제 저장한다. JSON만 있고 이미지/소스/음원이 사라진 것은 복구 가능으로 보지 않는다. 최종 검수 HTML은 바이트 그대로 보존하고 ZIP의 index.html과 SHA-256을 비교한다.
- `tests/fixture`는 케이스 계약만 확인하는 가상 엔진이며 실제 게임 납품용이 아니다. Browser checker는 로컬 모의 릴레이로 검증한다. 실제 Worker 실증과 게임별 테스트는 별도 필수다. `BAS2_CHROMIUM_PATH`로 설치된 Chromium을 지정할 수 있다. CI는 Playwright Chromium으로 검증한다.
