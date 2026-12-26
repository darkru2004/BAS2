# BA S2 — 독립 게임 개발 및 납품 표준 V2.5

개정일: 2026-12-27 · 신규/수정 게임 개발 담당용 단일 계약. 아카이브 내부 코드를 읽거나 S1 문서를 학습할 필요 없다.

**최신 규격 원본:** [BAS2 main의 GAME-DEVELOPMENT.md](https://github.com/darkru2004/BAS2/blob/main/GAME-DEVELOPMENT.md). 작업 착수 시 현재 버전을 확인한다. Drive 사본이 오래되었거나 이전 ZIP/HANDOFF의 규격과 충돌하면 main이 우선한다. V1.x의 차콜/네이비 배경, 860~900px 높이 허용 범위, 임의 박스 폭·각도, 별도 책등 생성 규칙은 폐기되었다.

### 개발 참고 자료
- 캐릭터 PNG 50종: [BAS2-CHARACTER-PNG-50.zip](https://drive.google.com/file/d/1_plJ9ErJXuXlDEIHiOnu6ziTYuxUo3gK/view?usp=drivesdk)
- S1 선택 참고(읽기 전용): [S1 게임 원본 — S2 이전용](https://drive.google.com/drive/folders/1olitXuwf9SI8KwjQz0i3Ers7s8vLt_mX) · [S1-SHARED-REFERENCE.zip](https://drive.google.com/file/d/1ODsseQTH5KzYxBMZtoMrOOXVxE2dGPvW/view?usp=drivesdk) · [S1 아트 assets.json](https://drive.google.com/file/d/1bXKBQAIIBZILzPqecmskQ0MSoOL2IZ4k/view)
- 박스아트는 아래 고정 좌표 규격만 사용한다. 구 Drive `COVER-REFERENCE.png`는 폐기된 구도 예시이므로 새 박스 제작 레퍼런스로 사용하지 않는다.

## 0. 필수 체크리스트

별도 감사 문서를 만들지 않고 결과는 `<gameId>-HANDOFF.md` 1개에 요약한다. 실패·미검증은 완료로 표시하지 않으며, N/A는 실제 미해당 사유를 적는다.

### 1단계 — 준비·범위
- [ ] BAS2 main 최신 MD 버전 확인. 구버전 문서·ZIP 내부 옛 규격으로 작업하지 않는다.
- [ ] 규칙·예외·지원 인원(`players`, `supportedPlayers`, `leaguePlayers`)·모드(`modes`) 확정. 다인 게임은 온라인(`multiplayer`, `networkVersion: 1`)과 3인+ 혼합 온라인(`onlineBots: true`)을 초기 범위에 포함.
- [ ] BAS2 캐릭터 PNG 50종 확보. S1 자산은 필요한 규칙·AI 튜닝·아트만 선택 활용(코드 원형 유지·대조 의무 없음).

### 2단계 — 3종 UI 시안 동시 확정
- [ ] 모바일 세로(390×844), 태블릿 세로(750×1200), 태블릿 가로(1200×750) 3종 독립 레이아웃 확정. 실제 캐릭터 PNG·인간 프로필·보드·손패·버튼을 최대 인원 기준으로 배치. 모바일 단순 확대 금지.
- [ ] 공유 에셋과 화면별 필요 에셋 목록 확정.

### 3단계 — 아트 제작·확보 (엔진 빌드 전)
- [ ] 공유·화면별 에셋 전체 확보. 게임 분위기에 맞는 독자적인 BGM 음원도 확보했다. 신규 게임은 **CODE ZERO** 준수(카드/구성품의 숫자·문자·기호, 고정 버튼 글씨 포함 전부 이미지화).
- [ ] `cover.png`(1024×1024 RGBA 투명 PNG, 박스 외곽 768×880px 고정)와 `spine.png`(256×1024 PNG)를 확보했다. 먼저 책등을 완성한 뒤 같은 PNG 파일 전체를 cover의 고정 좌측면 사각형에 직접 원근 합성했다. 이미지 생성 모델에 책등을 참고시키고 다시 그리는 방법은 불합격. 외곽·각도·비율·투명 여백·측면 원본 일치를 확인했다.

### 4단계 — 독립 엔진 빌드
- [ ] 규칙·승패·AI(`skill` 1~10, 성향 4종)·사운드·설정·저장 구현. 게임 전용 BGM을 실행 패키지에 포함하고 플레이 중 실제 재생·반복·음소거/볼륨 조절을 지원한다. `index.html` 단독 실행 가능, 외부 공용 SDK·CDN 런타임 의존 없음.
- [ ] 3종 레이아웃 자동 전환, 큰 태블릿 비율 유지 확대, 회전/크기 변경 시 경기 상태·선택·타이머·온라인 연결 보존.
- [ ] 모든 좌석에 봇(`character.portrait`/`expressions`/`name`/`skill`)·인간(`profile.portrait`/`name`, AI 레벨 미표시) 표시 및 기본값 대체 구현.

### 5단계 — BAS2 연결 및 온라인
- [ ] `game.json`, `READY`/`START`/`RESULT`/`ACK`, 출처·`event.source`·`matchId`·중복 결과 방지, 리그 지원 시 실제 규칙/AI 기반 `auto` 동작.
- [ ] 다인 게임: `multiplayer`, `networkVersion: 1`, `READY`에 `networkVersion: 1` 포함, 호스트 권위(seat 0), `NET_SEND`/`NET_RECEIVE`/`NET_STATUS`/`NET_ERROR`, 비공개 정보 분리, 재접속 동기화 구현.
- [ ] **3인+ 게임 필수:** `onlineBots: true`, `START` 인원 상한이 `players.max` 이상 허용(`> 4` 하드코딩 금지), 호스트만 AI 연산 및 인간 좌석(`humanSeats`)에만 개별 전송(`to: 'all'`·AI 좌석 전송 금지).

### 6단계 — 최종 검수 (비용 통제)
- [ ] **자동검증 통과:** `BAG1/tests/smoke.py --game <id>`(3종 뷰포트·오류 0·규격), `BAS2/tools/register-game.mjs` 검증(해시·용량·커버 1024×1024·측면 256×1024·상대 경로).
- [ ] 규칙/예외·지원 인원·승패·자동 경기·저장·CODE ZERO·50종 PNG 프레이밍(대표/극단 사례)·박스 고정 외곽·투명 배경·책등과 좌측면 동일성 육안 검수.
- [ ] **필수 BGM 실검수:** 게임에서 음악이 정상 재생되고 반복·음소거/볼륨 설정 및 종료 시 정지가 동작한다. 미포함·미재생·무음 파일은 완료 불가.
- [ ] **온라인 실검증:** 실제 Cloudflare Workers 중계 서버에서 별개 클라이언트 2개 이상으로 생성/참가→동기화→재접속→비공개 차단→정상 종료(`RESULT`/`ACK`) 확인. 3인+ 게임은 인간 2명+AI 혼합도 실검증.
- [ ] 실기기 미검증 항목이나 제한 사항을 정직하게 `HANDOFF.md`에 기록하고 사용자 완료 선언 대기.

### 7단계 — 사용자 완료 선언 후 납품
- [ ] 사용자 완료 선언 후 최종 ZIP(최상위 `index.html`, `game.json`, `<gameId>-HANDOFF.md`, `cover`, `spine`, BGM 및 실행 자산 전체)과 ZIP 내부와 동일한 별도 `<gameId>-HANDOFF.md` 1개를 [Board Archive 신규 게임 제출](https://drive.google.com/drive/folders/1_b0-JmrlCTQNdtR5zo4LMoLlNtTRjoWy)의 해당 게임 폴더 `최신 제출본/`에 업로드한다. 이미 존재하는 게임 폴더를 사용하며, 신규 게임에만 게임 폴더를 생성한다.
- [ ] ZIP과 MD의 버전/`uiRevision` 일치·Drive 업로드 성공을 확인하고 ZIP 다운로드를 사용자에게 전달한 뒤 마무리한다. 파일명에 버전 및 `uiRevision`을 명시한다. 이후 등록된 게임이 개선되면 최신 배포본 기준으로 동일 위치의 자료·MD를 갱신하며 이전 제출 자료는 이력으로 보존한다. 현재 배포본 백업은 새 기준으로 재검수 완료했다고 주장하지 않는다.

---

## 1. 제작 원칙 (핵심만)

### 3종 필수 UI
| UI | 시안 기준 | 설계 포인트 |
|---|---|---|
| 모바일 세로 | 390×844 | 한 손 조작, 좁은 폭 정보 밀도. 기존 완성본은 결함 없을 시 보존 |
| 태블릿 세로 | 750×1200 | 샤오미 패드 미니(16:10) 기준. 넓은 보드·정보 영역 재배치 |
| 태블릿 가로 | 1200×750 | 중앙 보드 + 좌우/상하 프로필·조작 영역 독립 구도 |

- 논리적 시안 치수이며 실제 브라우저/PWA 가용 영역·안전 영역에 맞춰 적응한다. UA/기기명 분기 금지.
- 엔진·규칙·AI·RNG·저장·네트워크는 단일 패키지로 공유하고 레이아웃만 전환한다.
- 대형 태블릿은 대응 방향 레이아웃을 균일 비율 확대한다. 보드 정사각/원본 비율이 찌그러지거나 잘리지 않게 한다.
- 회전·크기 변경 시 게임을 재시작하거나 중복 `START`/`RESULT`를 보내지 않는다.

### 디자인 기준작 및 연출·조작감 기준
CODE ZERO는 제작 방식 규정이며, **최소 시각·플레이 품질 기준선**은 기존 Phase 1 기준작을 참고한다(복제 금지 — 공간 활용·이미지 품질·정보 가독성·조작감 기준).

| 분야 | 기준작 |
|---|---|
| 카드게임 UI | `scout`, `for-sale` |
| 보드게임 UI | `azul`, `patchwork` |
| 대형 보드 UI | `ticket-to-ride-nordic` |

- **연출·조작감(게임 특성에 맞게 적용, 획일 강제 없음):** 카드/타일 확대 보기, 직관적 클릭·드래그 배치, 배분·이동 연출, 점수 획득 피드백, 캐릭터 표정·대사 반응, 게임별 SFX.
- **BGM은 게임 완성의 필수 조건:** 신규·S1 이전 게임은 게임의 테마에 맞는 전용 BGM을 최소 1곡 포함한다. 독창적인 음원 또는 사용 권한이 확보된 음원을 게임 내부에 저장하며 외부 스트리밍·공용 BGM 호출에 의존하지 않는다. 최초 사용자 조작 후 재생, 자연스러운 반복, 게임 내부 BGM 음소거/볼륨 설정, 종료 시 정지, `auto` 모드 무음 처리. 사운드 파일만 넣고 재생하지 않는 것은 불합격. 기존 등록 게임의 정상 BGM은 재제작하지 않는다.

### CODE ZERO (신규 게임 필수)
- 배경·보드·카드·타일·토큰·주사위·아이콘·버튼·탭·패널·팝업·고정 숫자/라벨·선택 강조는 이미지로 제작한다.
- 코드로 그린 도형/SVG/이모지/CSS 그라데이션·시스템 글꼴로 카드/구성품/고정 버튼 글씨를 대신하지 않는다(코드 그림을 PNG로 저장해 우회하는 것도 금지).
- 코드 허용: 기능·레이아웃·크롭/변형/애니메이션·접근성, 그리고 미리 그릴 수 없는 실시간 이름·대사·사용자 입력 등 동적 텍스트.

### 라이브러리 박스아트 2종 — 고정 템플릿 (V2.2)

모든 게임은 같은 물리적 상자 모형을 사용한다. **게임마다 달라지는 것은 앞면·측면의 그림과 제목뿐**이다. 실물 박스 크기나 장르를 근거로 폭·높이·두께·각도·책꽂이 표시 크기를 다르게 만들지 않는다. 캔버스 정사각형과 실제 상자 외곽(768×880px 세로형)은 서로 다른 규격이다.

**제작 순서 및 일괄 교체 게이트 (누락 금지):**
1. 최초 전체 템플릿 제작/변경 또는 기존 10게임 일괄 교체인 경우, 스카우트 1종만 먼저 제작한다. 정면과 책꽂이 상태를 실제 화면에서 나란히 보여 사용자 승인 후 나머지에 동일 템플릿을 적용한다. 승인된 형상이 유지되는 일반 신규 게임은 별도 템플릿 승인 반복 불필요.
2. `spine.png`를 먼저 확정한다. 제목·그림을 포함한 전면 아트를 별도 제작한다. 이미지 생성은 두 면의 원본 그림 제작에만 사용한다.
3. 최종 입체 박스는 전면 원본과 **확정된 동일 `spine.png` 파일**을 아래 면 좌표에 원근 변환·합성한다. 생성 모델에 측면 이미지를 레퍼런스로 넣어 새 면을 그리는 방식은 금지한다. 좌측면 그림은 원본 픽셀의 위치 변환만 허용한다.
4. PNG로 저장한 뒤 실제 RGBA·알파·외곽·동일 측면을 확인하고 통과한 파일만 ZIP에 넣는다. 규격을 충족하지 못한 샘플을 대량 생산하거나 납품·등록하지 않는다.

| 항목 | 박스 `cover.png` | 책꽂이 측면 `spine.png` |
|---|---|---|
| 권장 상대 경로 | `assets/cover.png` | `assets/spine.png` |
| 포맷 | RGBA 투명 PNG만 허용 | PNG 원본 (캔버스 가득 채움) |
| 캔버스 | 정확히 1024×1024px | 정확히 256×1024px (1:4) |
| 박스 외곽 | 정확히 768×880px, 중심 (512,512) | 여백 없는 직사각형 |
| 구도 | 좌측면과 전면만 보이는 고정 각도 | 좌측면을 정면으로 펼친 원본 |

**박스 고정 투영 템플릿 (1024×1024 캔버스 픽셀 경계 좌표):**

| 면 | 꼭짓점 (좌상 → 우상 → 우하 → 좌하) |
|---|---|
| 좌측면 | (128,114), (280,72), (280,952), (128,910) |
| 전면 | (280,72), (896,114), (896,910), (280,952) |

- 외곽 경계는 x=128..896, y=72..952; 좌우 여백 128px, 상하 여백 72px. 모든 상자를 같은 템플릿으로 합성하며 1px 반올림 차이 외 임의 확대·축소·각도·위치 조정 금지. 윗면/밑면/우측면은 보이지 않게 한다.
- `cover.png`는 실제 PNG RGBA 알파 채널을 가져야 한다. 박스 외곽 polygon 밖 모든 픽셀의 alpha=0, 박스 면 내부 alpha=255(경계 1px 안티앨리어싱만 허용). RGB 검정·차콜·네이비(`#141824` 포함), 체커보드 그림, 투명처럼 보이는 단색 배경, 외부 그림자·바닥·소품·워터마크 금지. 파일 확장자만 PNG로 바꾸는 것도 금지.
- **한 소재, 두 표시:** 먼저 책등 원본 `spine.png`를 제목·색·그림까지 완성한다. cover의 좌측면은 바로 그 파일 전체를 동일한 순서로 네 꼭짓점에 원근 변환하여 합성한다. 별도 생성, 재그림, 글자 재합성, 자르기, 반전, 색 변경, 추가 장식 금지. 책꽂이에서 보는 측면과 상자를 꺼냈을 때 보이는 좌측면은 같은 물리적 면이어야 한다. 전면도 동일한 게임 고유 디자인으로 제작한다. 이용 권한 있는 이미지 또는 독창적 아트만 사용한다.
- 그림 제작은 CODE ZERO 원칙을 따른다. 위 템플릿에 기존 이미지 배치·원근 변환·마스킹·합성은 허용하되 코드로 그림이나 글자를 그려 대체하지 않는다.
- 등록 전 실제 PNG 디코딩으로 포맷/알파 채널, 1024×1024 및 256×1024, 외곽 bbox 768×880(픽셀 경계 좌표 고정, 반올림 1px만 허용), 외부 alpha=0, 원본 spine의 고정 투영 결과와 cover 좌측면 내부 픽셀 일치를 확인한다. 경계 1px 및 보간 오차 외 차이 금지. 동일 템플릿의 모든 게임을 한 화면에 진열해 폭·높이·간격이 동일한지 확인한다. 전용 자동검사가 구축되기 전에도 측정·원본 합성 확인은 필수이며 해상도 검사만 통과하면 불합격이다. 새 PNG 등록 파이프라인에 자동 차단을 구현하고 반복 검사를 최소화한다.
- **기존 10게임도 이 규격으로 이미지 2종만 마이그레이션한다.** 규칙·AI·게임 플레이 UI 변경 없음. 기존 아트에서 권한 있는 그림을 재사용할 수 있다. 신규 등록은 새 규격 필수; 기존 WebP는 일괄 전환 검수 및 배포 전까지 과도기 호환용으로만 유지한다. 중앙 정렬을 위해 카탈로그/CSS에서 게임별 `coverScale`을 두지 않는다.

---

## 2. `game.json` 및 버전 규칙

```json
{
  "id": "example-game",
  "nameKo": "예시 게임",
  "nameEn": "Example Game",
  "version": "1.0.0",
  "players": { "min": 2, "max": 5 },
  "supportedPlayers": [2, 3, 4, 5],
  "leaguePlayers": [2, 3, 4, 5],
  "modes": ["competitive", "auto", "multiplayer"],
  "protocolVersion": 1,
  "networkVersion": 1,
  "onlineBots": true,
  "uiRevision": 1,
  "cover": "assets/cover.png",
  "spine": "assets/spine.png"
}
```
- `id`: 영소문자·숫자·하이픈 고정. `supportedPlayers` 생략 시 `min..max` 연속 정수.
- `onlineBots`: **3인+ 게임 혼합 온라인 검증 후 `true` 설정.** 이 값이 `true`여야 BAS2 로비에 `#net-bots` 선택 UI가 노출된다.
- `version` / `uiRevision`: 규칙·AI·저장·네트워크 계약 변경 시 `version` 증가. 표시·호환 전용 패치는 `version` 유지하고 정수 `uiRevision` 증가. 호환성 깨지는 변경을 `uiRevision`으로 위장하지 않는다.
- `entry`, `bytes`, `sha256`은 아카이브 `register-game.mjs`가 자동 계산·등록한다. *(기존 등록 게임의 비표준 메타데이터나 버전 문자열 형식은 호환성 문제가 없으면 억지로 통일하지 않는다.)*

---

## 3. BAS2 연결 계약 (V1 — 현행 표준)

부모 아카이브와 iframe 간 표준 `postMessage`. 모든 메시지는 `{ type, protocolVersion: 1, payload }`. 게임은 허용된 부모 출처·`event.source`를 검증하고 구체적 `targetOrigin`으로 송신한다.

| 메시지 | 방향 | 핵심 `payload` |
|---|---|---|
| `READY` | 게임→BAS2 | `{ gameId, gameVersion, networkVersion: 1 }` (다인 온라인 시) |
| `START` | BAS2→게임 | `{ matchId, gameId, gameVersion, mode, seed, players, options?, network? }` |
| `RESULT` | 게임→BAS2 | 경쟁: `{ matchId, gameId, gameVersion, status: "completed", ranking: [{ seat, rank, score }], durationMs }` / 솔로·협력: `ranking` 대신 `result: { outcome, score }` |
| `ACK` | BAS2→게임 | `{ matchId }` (IndexedDB 영구 저장 후 전송. 게임은 ACK 전 결과 보존·재전송 가능) |
| `ERROR` | 게임→BAS2 | `{ matchId, code, message }` (중단·오류를 완료로 위장 금지) |

- **`mode`**: `'play'`, `'auto'`, `'multiplayer'` 중 하나.
- **`players[]` 정확한 스키마 (혼동 주의):**
  ```json
  { "seat": 0, "type": "human", "character": null, "profile": { "name": "닉네임", "portrait": "data:..." } }
  { "seat": 2, "type": "ai", "character": { "id": "...", "name": "...", "skill": 7, "traits": { "aggression": 5, "risk": 5, "patience": 5, "bluff": 5 }, "portrait": "...", "expressions": {}, "lines": {} } }
  ```
  - `type`은 반드시 `'human'` 또는 `'ai'`다(`isHuman` 등 임의 필드를 가정하지 않는다).
  - `seat`은 0부터 연속. 온라인에서는 인간 좌석이 앞(`0..humans-1`), AI 좌석이 뒤(`humans..total-1`)다.
  - `auto` 모드와 온라인에서는 `portrait`/`expressions`/`lines`가 생략(또는 `null`)될 수 있으므로 누락 시 안전 기본값으로 대체한다.
- **옵션·확장팩 반영 원칙:**
  - 게임 최초 시작 전에 확장팩·변형 규칙을 선택할 수 있어야 한다(BAS2가 `options` 미지정으로 진입해도 선택 UI를 막지 않는다).
  - 설정 변경 후 새 게임을 시작하면 변경된 값이 **실제 엔진 상태에 적용**되어야 하며, 옵션 모달 재오픈 시 현재 값과 DOM 상태가 일치해야 한다.
  - 온라인에서는 방장이 옵션을 확정하고 `START.options` 또는 초기 스냅샷으로 모든 게스트에게 동일 설정을 전달한다(`players.length`·난이도는 BAS2 전달값 유지).
- **RNG & `auto`:** 결과 RNG는 `seed` 기반으로 재현 가능하게 구현하고 연출용 난수와 분리한다. `auto`는 화면·사운드 없이 동일 규칙/AI로 실제 진행 후 `RESULT`를 반환한다.

### 온라인 멀티플레이 V1 (Cloudflare Workers 중계)
- 전용 게임 키: `s2-<gameId>`. 기존 S1 방·서버 코드 수정 금지.
- `START.payload.network`: `{ version: 1, seat, hostSeat: 0 }`. 실제 `seed`는 **호스트(`seat 0`)에게만** 전달되며 게스트에는 `0`이 온다. 게스트는 `seed`로 덱을 재구성하지 않고 호스트의 좌석별 스냅샷만 표시한다.
- 메시지:
  - `NET_SEND` (게임→BAS2): `{ matchId, to, data }` (봉투 포함 64KiB 이하)
  - `NET_RECEIVE` (BAS2→게임): `{ matchId, from, data }` (`from`은 서버 인증 좌석)
  - `NET_STATUS` (BAS2→게임): `{ matchId, seat, count, code, online, locked, seats }`
  - `NET_ERROR` (BAS2→게임): `{ matchId, message }`

#### Phase 1.5에서 실제 발생한 필수 방지 수칙
1. **`humanSeats` 기반 개별 전송만 허용:** 호스트 `publish()`와 `NET_RECEIVE` 검증 모두 `humanSeats`(인간 좌석 `type !== 'ai'`, `seat > 0`) 기준으로만 동작한다. **`to: 'all'` 브로드캐스트 금지**, **AI 좌석으로 `NET_SEND` 금지**, AI 좌석발 위조 패킷 무시.
2. **호스트 `START` 인원 상한:** `p.players.length > 4` 같은 레거시 하드코딩을 남기지 않는다. 반드시 `players.max`(또는 `supportedPlayers` 최댓값)와 일치시킨다.
3. **재접속 상태 판별:** `NET_STATUS`의 불리언 **`payload.online`** 및 `payload.seats[].online`을 기준으로 처리한다(`payload.status` 문자열만 보지 않는다).
4. **비공개 정보 차단:** 손패·덱·비공개 카드는 수신 좌석 뷰에서 제거한다.
5. **상태 `revision`·행동 ID 검증:** 오래된/중복 행동은 거부(`reject`)하고 최신 스냅샷을 재전송한다.
6. **초상화 경량화:** 온라인 `profile.portrait`는 데이터 URI 12,000자 이하이며 매 스냅샷에 반복 포함하지 않는다.

*(초기 범위 제한: 호스트 이탈/새로고침 복구 및 5명 이상 실제 인간 접속은 미지원. 전적은 방장 기기에 저장.)*

---

## 4. 캐릭터·프로필·AI 기준
- `skill`: 1(입문)~10(최상급). 숨은 정보/패/주사위 조작 없이 탐색·판단·오류율로 난이도 반영.
- 성향(`aggression`, `risk`, `patience`, `bluff`): 각 0~10. 인간 집중 공격·리그 고의 편들기 금지.
- 공통 대사 이벤트: `start`/`good`/`bad`/`block`/`overtaken`/`assist`/`win`/`lose`/`draw`.
- 5표정(`neutral`/`happy`/`thinking`/`surprised`/`defeated`) 누락 시 `portrait` → 내부 기본 이미지 순 대체.
- 50종 PNG 호환성은 자동 크기/프레이밍 점검 + 얼굴 위치가 극단적인 대표 이미지 육안 확인으로 갈음한다. *(기등록 게임의 AI 난이도 일괄 재조정은 현재 보류.)*

---

## 5. 비용 통제형 검증 및 변경 관리

| 변경 유형 | 실행할 자동검증 |
|---|---|
| 개별 게임 수정 / 신규 게임 | `python3 BAG1/tests/smoke.py --game <id>` + 해당 게임 `online` 라우팅/실검증 |
| 공통 플랫폼(`BAS2`) 수정 | `node --test BAS2/tests/*.mjs` + `python3 BAS2/tests/browser.py` + `smoke.py --compat` |
| 페이즈 종료 / 대규모 전환 | `smoke.py --full`(전 게임 규격·리그 인원·호환성) + 전 게임 실제 온라인 완주·리그 전적 종합검사 |

- `BAS2/tools/register-game.mjs` 통과 전에는 등록하지 않는다(해상도·상대 경로·`.git`/`node_modules` 차단·용량 한도·`sha256` 자동 확인).
- **자동검증 한계:** `smoke.py`는 자동 경기 결과·초기 온라인 스냅샷·재접속 신호·3종 뷰포트 가로 넘침·규격만 검사한다. **게스트 실제 클릭/드래그 배치, 온라인 정상 종료(`RESULT`/`ACK`), 최대 인원 UI 겹침, 경기 중 화면 회전, 확장팩/옵션 변경 반영**은 자동 통과로 대체하지 않고 별도 실제 플레이로 확인한다.
- 이미 통과한 무영향 항목은 재검증하지 않는다.
