# Commit Trail 개발·운영 가이드

Commit Trail은 React, TypeScript, Vite, Canvas 2D로 GitHub 커밋 DAG를 표시하는 읽기 전용 웹앱이다.
별도 백엔드나 데이터베이스 없이 동작한다. 제품 소개와 화면은 [README](../README.md),
기능별 규칙은 [문서 안내](README.md)에 연결한 전용 명세에서 확인한다.

## 개발 환경과 검증

[`.nvmrc`](../.nvmrc)와 [`package.json`](../package.json)의 `engines.node`에 맞춰 Node.js **24.x**와 npm을 사용한다.
`npm ci`로 잠금 파일에 맞춰 의존성을 설치하고 `npm run dev`로 개발 서버를 시작한다.

```sh
npm ci
npm run dev
```

`npm run format:check`는 파일을 고치지 않고 검사한다. `npm test`는 하위 모듈을 포함해 `src/**/*.test.ts`를 실행하고,
`node --test --test-isolation=none .github/scripts/*.test.mjs`는 저장소 자동화를 검증한다.
`npm run build`는 TypeScript 검사와 Vite 빌드를 실행하며, `npm run preview -- --port 4173`으로 빌드 결과를 로컬에서 확인한다.

```sh
./node_modules/.bin/prettier . --check
./node_modules/.bin/tsx --test "src/**/*.test.ts"
node --test --test-isolation=none .github/scripts/*.test.mjs
./node_modules/.bin/tsc -b && ./node_modules/.bin/vite build
npm run preview -- --port 4173
```

포맷은 `package.json`에 고정한 Prettier `3.9.10`과 `prettier.config.mjs`의 공통 설정을 사용한다.
`npm run format`은 저장소에서 지원하는 파일에 포맷을 적용한다. 생성물, 로컬 캐시와 npm이 관리하는
`package-lock.json`은 `.prettierignore`로 제외하며 별도 플러그인이나 Git 훅은 필요하지 않다.
문서만 변경해도 PR CI는 포맷을 검사한다.

빌드 산출물 `dist/`는 정적 호스트에서 제공할 수 있다. `?repo=owner%2Frepo`로 저장소를 지정하므로
별도 서버 rewrite 없이 새로고침해도 선택을 복원한다.

**Options** 하단에는 빌드 시각을 오른쪽에 `Built at`으로 표시한다. Vite가 빌드 때 삽입한 UTC 시각 하나를
브라우저 현지 날짜와 시간대의 24시간제 `HH:mm`으로 표시하며 AM/PM·초·시간대 이름은 붙이지 않는다.
같은 빌드에서는 오프라인이나 새로고침 후에도 시각이 바뀌지 않는다. 메뉴는 화면 안에서 한 줄을 유지하도록
넓어지고, 공간이 부족하면 말줄임과 툴팁을 사용한다. 캐시된 PWA는 업데이트를 적용할 때까지 이전 시각을
유지한다. 같은 커밋을 다시 빌드해도 시각과 번들 해시가 바뀌므로 PWA 업데이트가 생길 수 있다.
개발 서버는 `Development`를 표시한다.

## 제품 이름과 브라우저 데이터

제품과 Vercel 프로젝트 이름은 각각 **Commit Trail**과 `commit-trail`이다. GitHub 저장소는
`han41858/commit-trail`, Production 도메인은 `https://commit-trail-view.vercel.app/`이다.
저장소·프로젝트·도메인은 각 서비스의 대시보드에서 관리하며 소스 이름을 바꿔도 외부 리소스는 바뀌지 않는다.
설정을 점검할 때는 기존 프로젝트 ID·팀 소유권·Git 배포 설정을 유지하고, 저장소 연결과 Production Branch
`main`, 공개 도메인을 확인한다.

PAT, 최근 저장소, 브랜치 선택, Split view 구성과 표시 옵션은 `commit-trail.*` localStorage 키를 사용한다.
`commit-trail.view-options`는 `theme`, `autoRefresh`, `interval`을 저장한다. 이전 제품의 키는 읽거나
이전하지 않으므로 사용자가 토큰을 다시 입력하고 저장소와 옵션을 설정한다. 도메인이 달라져도 localStorage,
Service Worker와 PWA 설치가 분리된다. 링크·리디렉션·분석을 통해 토큰이나 설정을 이전하지 않는다.
PWA 매니페스트의 표시 이름은 Commit Trail이며 `id`, `start_url`, `scope`는 모두 `/`이다.

<a name="anonymous-web-analytics"></a>

## 익명 웹 분석

Production에서는 공식 `@vercel/analytics/react` 컴포넌트로 Vercel Web Analytics의 페이지 조회만 수집한다.
앱은 사용자 동작에 대한 커스텀 이벤트를 보내거나 Google Analytics를 연동하지 않는다. 분석이 실패하거나
차단돼도 GitHub 이력 조회를 막지 않는다.

`beforeSend`는 URL의 검색 파라미터·fragment·인증 정보를 제거하며, 잘못된 URL이나 HTTP(S)가 아닌 URL은
전송하지 않는다. 비공개 이름이 포함될 수 있는 `repo`와 `branch` 역시 전송 URL에서 제거한다. 문서당 첫
페이지 조회만 집계하므로 같은 문서에서 저장소·브랜치·Split view 순서나 브라우저 이력을 바꿔도 집계가 늘지
않는다. PAT, GitHub API 응답, 커밋 상세와 선택한 저장소 이름을 커스텀 이벤트로 보내지 않는다.

`Referrer-Policy: no-referrer`와 제한적인 CSP를 유지한다. 분석 스크립트와 수집 경로는 Vercel 배포의 같은
출처에서 제공해야 한다. 앱은 쿠키나 사용자 식별자를 추가하지 않지만 Vercel이 요청 수준 메타데이터를 받지
않는다는 보장은 아니다. 활성화 전에 Vercel 문서와 적용되는 개인정보 보호 요구사항을 확인한다.

분석은 Vercel 프로젝트의 **commit-trail → Analytics → Enable**에서 별도로 활성화하고 Production에 배포한다.
브라우저 Network 패널에서 스크립트와 페이지 조회 요청을 확인하고 `repo`·`branch` 값이 전송되지 않는지,
같은 문서에서 저장소 전환이나 Split view 재정렬 후 조회 수가 늘지 않는지 점검한다. 브라우저 확장과 네트워크
필터가 수집을 막을 수 있다. 새 커스텀 이벤트는 별도 개인정보 검토 없이 추가하지 않는다.

## 링크 미리보기와 검색 메타데이터

`index.html`의 초기 HTML에 제품 제목·설명·canonical URL·Open Graph 메타데이터·X `summary` 카드를 제공한다.
크롤러는 JavaScript를 실행하거나 GitHub API를 호출할 필요가 없다. 두 카드 모두 공개 512×512 정사각형 PNG
로고 `https://commit-trail-view.vercel.app/icons/app-logo-512.png`를 사용한다.

단일 저장소와 Split view 링크의 쿼리는 앱에서 그대로 사용하지만, 미리보기는 항상 Commit Trail을 소개한다.
canonical URL과 `og:url`은 공개 Production 루트이며 저장소 이름·PAT·기타 쿼리 값은 메타데이터에 넣지 않는다.
`public/robots.txt`는 크롤링을 허용하고 제품 루트만 나열하는 `public/sitemap.xml`을 안내한다.

배포 후 `/`, `/?repo=owner/repo`, `repo`가 반복되는 Split view URL의 원본 HTML을 JavaScript 실행 없이 확인한다.
이미지 URL, `/robots.txt`, `/sitemap.xml`의 공개 응답과 콘텐츠 유형을 점검한다. Vercel Preview 보호와 자동
`noindex` 동작은 유지하므로 채팅 미리보기는 공개 Production URL로 확인한다. 이미 붙여 넣은 링크는 서비스가
다시 가져올 때까지 캐시된 카드를 표시할 수 있다. 메타데이터는 카드 데이터를 제공할 뿐, 외부 서비스의 표시
여부나 형식을 보장하지 않는다.

## 사용 방법

1. `owner/repo` 또는 `https://github.com/owner/repo`를 입력하고 제출해 저장소를 연다. Owner 이름만 제출하면 [저장소 목록](#owner-저장소-선택)을 연다. 입력을 지워도 현재 그래프는 유지한다.
2. **Branch**에서 기준 브랜치를 선택한다. **↓ Older** 또는 **↓ Newer**로 아래쪽에 이어질 이력 방향을 바꾸고, 커밋을 선택해 상세를 확인한다.
3. 비공개 저장소는 **Token**에서 해당 저장소에 한정한 fine-grained PAT를 적용한다. 권한 확인, API 한도, 저장·삭제 정책은 [제품 명세의 공개·비공개 저장소](specification.md#22-공개비공개-저장소)를 따른다. 공유 URL에 PAT는 포함하지 않지만 비공개 저장소와 브랜치 이름은 노출한다.

브랜치 선택과 점진적 로딩은 [제품 명세](specification.md)에서 설명한다. 기능별 세부 규칙은 [Split view](monitor-mode.md), [최근 저장소](recent-repositories.md), [날짜 구분선](date-separators.md), [개발자 진단](developer-debug-mode.md) 명세를 따른다.

## Owner 저장소 선택

GitHub 사용자나 조직 이름을 제출하면 공개 목록과 적용한 PAT로 조회할 수 있는 목록을 합쳐 이름순으로 표시한다. 일반 화면에서는 한 항목을 바로 열고, Split view에서는 체크한 항목을 **Add N repositories**로 일괄 추가한다.

명시적 조회, **Load more**, 소스별 오류와 재시도, 취소 및 메모리 캐시의 수명은 [Owner 저장소 선택 명세](owner-repositories.md)를 따른다.

## DAG 경로 강조와 선택

배지·커밋·연결선에 포인터를 올리면 현재 조회한 경로와 경계를 임시로 강조한다. 배지나 선을 클릭·탭하면 경로만 고정하고, 커밋 노드·메시지·버전 아이콘을 선택하면 상세도 연다.

경로 소유권, 색상 배정, 강조 범위와 입력 수명은 [DAG 경로 명세](dag-hover-highlight.md)를 따른다. 그래프 배치와 브랜치 선택은 [제품 명세](specification.md)를 따른다.

<a name="architecture-and-limits"></a>

## 코드 구조와 기술적 한계

`src/main.tsx`가 진입점이며 앱 상태·인증·내비게이션·갱신 수명을 관리한다. 화면 컨트롤은 명시적인 props로
상태를 받아 렌더링하고 별도 세션이나 구독을 만들지 않는다. `PopupBackdrop.tsx`는 토큰·설정·Split view
팝업의 배경과 포인터 처리를 공유한다. 설정 패널은 헤더 밖에 렌더링해 배경이 앱 전체를 덮도록 한다.
파일은 관련 기능별로 모으고 스타일과 테스트를 구현 옆에 두며 모듈은 명시적 상대 경로로 가져온다.

- `src/app/`은 공통 화면·알림·표시 옵션·분석·전역 스타일을, `src/app/pwa/`는 앱 업데이트를 담당한다.
- `src/graph/`는 그래프 렌더링·입력·경로 강조·커밋 상세를 담당한다. `Graph.tsx`는 배치·입력·스크롤·
  애니메이션을 조정하고 `graphCanvas.ts`는 DPR을 반영해 그린 배지와 메시지의 클릭 판정 범위를 반환한다.
  Canvas는 선택 상태나 요청 수명을 소유하지 않는다.
- `src/repository/`는 저장소와 브랜치 선택, Owner 조회, 내비게이션, 이력·메타데이터를 담당한다.
  `history.ts`가 탐색 방향·페이지 요청·취소를 조정하고, `HistoryCommitPages.ts`가 요청 풀·중복 제거·불변
  페이지 캐시·HEAD 검증을 맡는다. `historyTraversal.ts`는 탐색 경계·조회 범위·조상 관계를 계산한다.
- `src/monitor/`는 Split view의 선택·정렬·세션·열·상세 위치를, `src/token/`은 토큰 저장·권한 검사·
  토큰 컨트롤을 담당한다.
- `src/shared/`는 공통 Git 모델과 이모지 변환, `github/`·`refresh/`·`debug/`·`ui/`의 공통 기능을 담당한다.
  `model.ts`는 SHA로 중복을 제거하고 날짜가 아닌 부모 관계로 위상 배치를 계산한다. 가능한 경우 부모 레인과
  이전 배치를 재사용한다. `src/shared/github/api.ts`는 페이지 단위 REST 요청을 담당한다.

브랜치 참조·경로·화면 레인은 별개다. `graphColors.ts`는 배치와 별도로 색상을 결정하고 강조와 배지 트랙에
같은 경로 ID를 사용한다. 페이지 추가로 경계나 인접 관계가 바뀌면 색이 달라질 수 있지만, 최종 스냅샷과 기준
HEAD가 같으면 새 브라우저에서도 같은 색을 배정한다. `branchLabels.ts`는 브랜치 HEAD뿐 아니라 가시 곡선
구간에도 라벨을 배치한다. 상세 규칙은 [경로 색상과 하이라이트](dag-hover-highlight.md)와
[월·일 날짜 구분선](date-separators.md)을 따른다. 날짜 구분선은 별도 설정·의존성·API 요청을 추가하지 않는다.

Canvas는 뷰포트와 작은 여유 영역만 그리지만 배치와 선 탐색은 메모리에 올라온 이력을 처리한다.
합성 커밋 10,000개를 자동 테스트로 검증하며, 실제 대형 저장소와 100,000개 커밋의 성능은 따로 실측해야 한다.
무한 스크롤은 점진적 로딩이며 무제한 메모리나 성능을 보장하지 않는다. 오프라인 Git 이력 캐시는 없고 비공개
이력은 지우거나 새로고침할 때까지 메모리에서 보일 수 있다. 접속 여부와 조회량은 브라우저 네트워크 정책과
GitHub API 한도에 좌우된다.

추가 로딩은 가로로 보이는 레인의 현재 화면 하단까지를 기준으로 한다. 큰 점프 뒤에는 화면 위의 미완료 경계도
이어 읽으며, 화면 아래 경계와 최신 추적 애니메이션의 중간 위치는 조회하지 않는다. 이전 방문 범위를 누적하거나
필요한 경로를 임의로 자르지 않는다. 이미 예약된 작업은 화면 밖으로 나가도 유지하고, 대기열 정리 뒤 남은 경계를
다시 검사한다. 각 `History`의 커밋 요청은 최대 16개까지 병렬 처리한다. Split view의 저장소와 메타데이터 요청은
별도로 동작하므로 앱 전체의 HTTP 상한은 아니다. 느린 분기가 다른 빈 슬롯을 막지 않고 동일한 진행 요청은 공유한다.

빈 응답이나 요청 SHA와 맞지 않는 응답은 완료로 처리하지 않고 **Retry**를 제공한다. 오류가 나면 새 자동 요청을
멈추되 이미 시작한 독립 요청의 결과는 유지하고, 실패한 소스만 재시도한다. 저장소·방향·토큰을 바꾸면 대기 및
진행 요청을 취소한다. 이름 조회만으로 커밋을 요청하지 않고, 활동 탐색은 배치당 메타데이터 한 페이지와 독립 이력
최대 세 개를 처리하며 이미 읽은 HEAD와 공유 조상은 다시 받지 않는다. 활동 탐색 실패 시 **Retry branches**를
제공한다. 오래된 순에는 마지막 페이지 정보가 필요하며, 없으면 전체 이력을 훑는 대신 오류를 표시한다.

미조회 부모는 현재 메모리의 커밋을 기준으로 판정하며 다시 필요한 조상은 유효한 불변 페이지 캐시에서 복원한다.
날짜 필터 없는 40자 SHA 고정 첫 페이지는 해당 커밋이 있어야 캐시한다. 갱신 HEAD가 이 조건을 통과하지 못하면
이전 그래프·참조·HEAD를 유지하고 다음 갱신에서 재시도한다. 날짜 필터를 사용한 활동 조회와 오래된 순의 후속
페이지는 HEAD 포함 검증에서 제외한다.

전체 참조 갱신을 마치면 삭제된 참조에만 속한 경로를 정리한다. 남은 참조의 도달 가능한 조상과 이전 HEAD는 공유
이력과 미조회 경계 너머를 보호한다. 실제 머지 부모는 남고 squash로 통합된 뒤 불필요해진 경로는 사라진다. 선택한
기준 브랜치가 삭제돼도 캐시 이력과 안내를 유지한다. 뒤늦게 도착한 활동·추천·이름 조회 응답은 완료된 갱신 버전과
비교해 옛 이름이나 HEAD를 되살리지 않으며, 전체 참조 목록이 확인되면 이전 선택 목록의 페이지 탐색을 끝낸다.
이미 사라진 부모 경계의 응답은 그래프에 합치지 않는다. 그 요청에만 해당하는 오류는 무시하지만 인증·한도 오류는
계속 알린다. 자세한 판정은 [제품 명세의 API 및 로딩](specification.md#52-api-및-로딩)을 따른다.

### 주요 구현 위치

- 그래프의 경로와 강조는 [graphPaths.ts](../src/graph/graphPaths.ts), [graphHover.ts](../src/graph/graphHover.ts), [graphOpacity.ts](../src/graph/graphOpacity.ts)에서 처리한다.
- 브랜치 추천과 선택 저장은 [recommendations.ts](../src/repository/recommendations.ts)와 [BranchSelections.ts](../src/repository/BranchSelections.ts)에서 처리한다.
- 공통 갱신은 [RefreshLoop.ts](../src/shared/refresh/RefreshLoop.ts), Actions 정보는 [CommitInfo.ts](../src/shared/github/CommitInfo.ts)에서 처리한다. 요청 수는 [requestActivity.ts](../src/shared/github/requestActivity.ts)에서 집계하고 [LoadingIndicator.tsx](../src/shared/ui/LoadingIndicator.tsx)에 표시한다.
- 설정·상태·토큰·Split view 컨트롤은 [ViewOptions.tsx](../src/app/ViewOptions.tsx), [AppStatus.tsx](../src/app/AppStatus.tsx), [AccessTokenPanel.tsx](../src/token/AccessTokenPanel.tsx), [MonitorControls.tsx](../src/monitor/MonitorControls.tsx)에서 확인한다.

## Vercel 배포

[`vercel.json`](../vercel.json)에 맞춰 Node.js **24.x**, Framework Preset **Vite**, 저장소 루트, 설치 명령
`npm ci --no-audit --no-fund`, 빌드 명령 `npm run build`, 출력 경로 `dist`를 사용한다. 백엔드·Functions·
빌드 환경변수·빌드용 GitHub 토큰은 필요하지 않다. `VITE_*` 값은 브라우저 번들에 공개되므로 PAT를 넣지 않는다.

### Git 연동

Vercel 프로젝트 `commit-trail`을 `han41858/commit-trail`과 연결하고 Production Branch와 GitHub 기본 브랜치를 모두
**main**으로 유지한다. 작업 브랜치에도 Vercel Git 연동 프리뷰를 허용한다.
Vercel Preview도 켜 둔다(`previewDeploymentsDisabled: false`). `gitProviderOptions.createDeployments`는
GitHub 배포 기록을 제어하며 Vercel 빌드 스위치와는 다르다.

기존 프로젝트를 점검했을 때 Preview 환경 변수는 없었고, Vercel Authentication은 커스텀 도메인을 제외한
배포에 적용되어 있었다. 작업 브랜치의 코드는 CI·교차 리뷰 전에 Vercel이 빌드하므로 Preview 환경에 빌드 중
노출될 수 있는 비밀 값을 추가하기 전에 이 정책을 재검토한다. 포크 배포 정책과 빌드 쿼터는 이 점검에서 확인하지
못했다. 작업 브랜치 푸시마다 빌드될 수 있으므로 사용량 및 대기열은 Vercel에서 확인한다.

기능·수정·문서·설정 작업은 최신 `main`에서 분기하고 `main` 대상 PR로 반영한다.
`main` 머지는 Production 배포를 시작한다. 확인된 빌드 비대상 문서만 변경한 경우에는 아래 규칙으로 자동 빌드를 취소한다.

Vercel Git Integration은 작업 브랜치에 푸시하면 프리뷰를 빌드한다. `preview` 라벨은 자동 개발의 확인 대상을 정하며 Vercel 빌드 시작을 제어하지 않는다.
`main` PR의 필수 검사는 머지를 제어할 뿐, 머지 후 검사까지 Production 도메인 반영을 보류하려면 별도의
Vercel Deployment Checks가 필요하다.

Actions의 표시 이름은 한국어를 우선한다. 워크플로 파일명·Job ID·환경 변수와 필수 검사 **테스트 및 빌드**의
이름은 기존 연동에 사용한다. `workflow_run`·스크립트·테스트가 참조하는 워크플로 이름과 실행 제목은 식별자이므로,
바꿀 때는 모든 참조를 같은 PR에서 함께 갱신한다. 중단 복구와 실행 제목 판별은 현재 이름 **AI 자동 개발**과
`AI 자동 개발 · 이슈 #번호` 형식의 실행 제목만 인식한다. 앱의
Actions 조회와 실행 상태는 GitHub의 실행 ID·상태를 사용하며, 실행 이름은 GitHub가 반환한 그대로 표시한다.

### 요청형 PR 프리뷰

PR에만 `preview` 라벨을 붙이면 기존 CI 후속 실행이나 프리뷰 워크플로 수동 실행에서 현재 HEAD의 검증 결과와 링크를 제공한다.
머지 전 확인을 요구하려면 연결 Issue에 라벨을 붙인다.

화면 배치, 그래프 렌더링, PWA처럼 머지 전에 실제 브라우저에서 확인할 변경은 Issue에 `preview` 라벨을 붙인다.
AI 작업은 실행 라벨보다 먼저 붙인다. PR은 GitHub가 닫힐 이슈로 인식하는 방식으로 연결한다(예: `Closes #123`).
문서·CI·자동화 변경은 기본적으로 라벨 없이 검증한다.

**Vercel Preview** 검사는 같은 저장소에서 `main`을 대상으로 열려 있는 PR의 **테스트 및 빌드**가 통과하면 실행한다.
GitHub에 기록된 Vercel 봇의 `Preview` 배포 SHA를 PR의 현재 HEAD와 대조하고, Vercel 봇의 최신 성공 상태 및
Commit Trail 프로젝트의 프리뷰 URL을 확인한다. GitHub Actions 기본 토큰의 배포 읽기 권한을 사용한다.
Vercel Git 연동에서 GitHub 배포 기록을 켜 둔다(`gitProviderOptions.createDeployments: enabled`).

Vercel 봇이 현재 커밋의 빌드 실패를 기록하면 PR 검사에도 실패를 표시한다. 제한 시간까지 유효한 배포 상태를
확인하지 못하면 PR 검사에서 조치가 필요하다고 표시한다. 서로 다른 HEAD의 확인 작업은 독립적으로 실행된다.

배포가 늦어 검사 시간이 끝났다면 Vercel에서 해당 커밋의 프리뷰 상태를 확인한 뒤 **Vercel 프리뷰 배포 → Run workflow**에서
`main`과 PR 번호를 선택한다. 오래된 작업 브랜치에 아직 Git 연동 배포가 없다면 배포를 허용하는 최신 `main`을
작업 브랜치에 반영하고, 새 HEAD에서 리뷰와 CI를 다시 진행한다.

PR의 **Vercel Preview** 검사에서 **Details**를 열어 확인한다. AI PR은 성공한 프리뷰를 확인한 사람이 Actions의
**AI 자동 개발 → Run workflow**에서 `main`, Issue 번호, `preview_approved_head`에 확인한 전체 SHA를 입력해
자동 머지를 재개한다. 커밋이 바뀌면 프리뷰와 확인을 다시 거친다.

이 방식으로 전환한 뒤 이전 워크플로에서만 쓰던 `vercel-preview` Environment 설정을 정리할 수 있다. 다른
워크플로가 참조하지 않는지 확인한 후 `VERCEL_TOKEN` Secret과 `VERCEL_TEAM_ID`, `VERCEL_PROJECT_ID`
변수를 삭제하고, 이 용도로만 발급한 Vercel 토큰을 폐기한다.

### CI 이벤트 처리

`.github/workflows/ci.yml`은 `main` 대상 PR의 열기·다시 열기·커밋 추가·수정과 `main` push를 검증한다.
제목·본문만 수정해도 **테스트 및 빌드**가 실행된다. `.nvmrc`와 npm 캐시로 의존성을 준비하고 포맷을 검사한다.
문서 전용으로 확인한 경우에만 앱 테스트·자동화 테스트·빌드를 생략한다.

필수 작업 전체를 건너뛰거나 이름을 동적으로 바꾸지 않는다. 스킵된 작업의 이름 표현식이 평가되지 않은 채
기록되면 성공했던 실행을 다시 돌려도 필수 검사가 대기 상태에 남을 수 있다. PR 또는 브랜치마다 같은 동시성
그룹을 사용해 최신 실행이 이전 검증을 대체한다.

`.github/rulesets/main.json`의 Ruleset은 PR, 스쿼시 머지, 최신 기준 브랜치, 필수 **테스트 및 빌드**를 요구하고
삭제와 강제 푸시를 금지한다. 머지 후에도 `main`의 실제 커밋을 push CI로 검증한다.
저장소의 JSON을 변경해도 GitHub에서 활성화된 Ruleset은 자동으로 바뀌지 않는다.

### AI 개발과 교차 리뷰

실행 라벨은 작업과 `main` 자동 머지를 승인하며, 라벨 해제나 개발 역할 변경 시
개발·게시·자동 머지를 중단한다. 첫 실행 전에도 라벨 부여 당시의 Issue 제목·본문을 현재 내용과 대조한다.
대조 자료가 없거나 내용이 다르면 모델을 호출하기 전에 중단하며, 현재 내용을 검토한 뒤 실행 라벨을 다시 붙여 승인한다. 자동화나 검증 정책을 바꾸는 PR은 Draft 게시와 교차 리뷰까지 수행하고, 필수 CI가
통과한 뒤 담당자가 정책 변경을 검토해 직접 머지한다.
이 상태는 `manual_policy_merge` 사유를 기록하고 실행을 정상 종료한다. 머지 후 기존 후속 워크플로가 PR과
Issue 종료를 확인해 상태를 갱신한다. 후속 처리가 누락되면 기존 Issue 번호로 수동 재개해 종료만 확인할 수 있다.

저장소 쓰기 권한자가 열린 Issue에 실행 라벨 하나를 추가하면 기본 브랜치 `main`에서 `AI 자동 개발`이 GitHub
호스팅 Ubuntu 러너로 실행한다. 필요한 라벨은 저장소에 미리 만든다. 실행 라벨이 여러 개면 시작하지 않는다.

- `ai:develop` 또는 `ai:develop:codex`: OpenAI Codex가 개발하고 Anthropic Claude가 리뷰한다.
- `ai:develop:claude`: Anthropic Claude가 개발하고 OpenAI Codex가 리뷰한다.

[Issue 작성과 분할 기준](#자동-개발-issue-작성과-분할)에 따라 변경과 검증 조건을 적는다. 첫 실행은 역할과
Issue·`main`의 기준 상태를 기록한다.
컨트롤러는 개발 모델의 편집을 검증한 뒤 `ai/issue-<number>-<developer>`에 커밋하고 `main` 대상 Draft PR 하나를
연다. 리뷰 모델은 Git 스냅샷과 전체 diff를 읽고, 컨트롤러는 구조화한 지적 사항을 PR 댓글로 남긴다. 수정 요청은
원래 개발 모델에 돌려보내며 같은 기준 커밋의 리뷰 한도 3회에 도달하거나, 같은 결함이 반복되거나, 모델이 사람의
판단을 요청하면 멈춘다. 댓글만 요청하면 리뷰할 Draft PR이 없으므로 상태 댓글의 사유를 확인하고 구체적인 편집을
새 Issue에 적는다.

PR의 **AI review** 검사는 현재 커밋의 교차 리뷰 상태를 **테스트 및 빌드**와 별도로 표시한다.
대기·진행·통과 또는 실패·조치 필요 상태를 확인할 수 있다. 작업이 멈추면 검사에서 연결된 Issue의 사유를 확인한다.
교차 리뷰를 통과한 뒤 필수 CI에서 멈추면 리뷰 검사는 통과로 유지한다.

리뷰가 통과하면 현재 PR HEAD의 **테스트 및 빌드** 상태를 한 번 확인한다. CI가 진행 중이면
`awaiting_ci`를 기록하고 실행을 종료해 공유 큐를 비운다. CI가 아직 조회되지 않거나 승인 필요·실패·취소 상태면
`needs_human`을 기록하고 알린다. PR에서 CI를 확인하고 필요할 때 같은 Issue를 수동 재개한다. 저장소 정책에 따라
**Approve workflows to run**을 눌러야 할 수 있다. 같은 SHA의
교차 리뷰와 CI가 모두 통과하면 Draft를 해제한다. 머지 직전에 현재 HEAD의 승인·의존성·CI·교차 리뷰를 다시
확인하고 그 SHA로 `main`에 스쿼시 머지를 요청한다. PR과 머지 커밋, Issue의 `completed` 종료를 확인하면
Issue에 `merged`를 기록한다. 필수 CI 실패 시 실패 단계와 실행 링크를 기록한다. 충돌·PR 또는 HEAD 변경·머지
거부는 사람이 확인한다.

실행 상태 댓글은 `version`, `status`, `reasonCode`, `head`, `pull`, 모델 예약 및 복구 횟수를 기록한다.
기존 상태는 다음 대응 관계로 해석한다.

| 표시 또는 기록                                             | 의미                                                             |
| ---------------------------------------------------------- | ---------------------------------------------------------------- |
| `queued`, `developing`, `reviewing`, `revising`, `merging` | 대기 중이거나 해당 단계 진행 중                                  |
| `needs_human` + `waitingForDependencies`                   | 선행 PR 확인 대기                                                |
| `awaiting_ci`                                              | 현재 HEAD의 CI 진행 중                                           |
| `needs_human` + `awaitingCI`                               | CI에 조치 필요. `ciStatus`에서 실패·취소·승인 필요·미확인을 구분 |
| `recovering_base`, `awaiting_preview`                      | 기준 갱신 복구 중이거나 사람이 프리뷰를 확인하는 중              |
| `reasonCode: stopped`, `needs_human`, `failed`             | 명시적으로 중단, 사람 조치 필요, 자동화 오류                     |
| `mergeCommit` + `needs_human`, 또는 `merged`               | 각각 머지 확인 후 Issue 종료 대기, 머지와 Issue 종료 완료        |

상태 표식에는 ai-native의
[상태 기록 공통 필드](https://github.com/han41858/ai-native/blob/d9d2c7c77c9a03f5ae0b57bf3fc65f9e3d5656af/docs/ai-automation-state.md)에
따른 `common` 객체를 함께 기록한다. 내부 상태의 필드 이름과 값은 그대로 두고, 기록할 때마다 내부 상태에서
`common`을 새로 만든다. 엔진은 `common`을 읽지 않으며 `common`이 없는 기존 상태 댓글도 그대로 읽는다.

- 필수 필드 `version`(`1`), `issue`, `status`, `runId`, `attempt`, `updatedAt`을 기록한다. `common.runId`와
  `common.attempt`는 이 기록을 쓴 Actions 실행(`GITHUB_RUN_ID`, `GITHUB_RUN_ATTEMPT`)이다. 내부 상태의 `runId`·
  `attempt`는 엔진이 복구 대상 실행을 식별하는 값이므로, 선행 작업 확인이나 중단 복구가 기록할 때는 서로 다르다.
- `pullNumber`는 PR이 생긴 뒤, `head`는 작업 브랜치 HEAD가 기준 커밋과 달라진 뒤 기록한다. `base`, `developer`,
  `reviewer`는 값이 유효할 때 기록한다. `model`은 상태에 확인된 값이 없어 기록하지 않는다.
- `reasonCode`를 기록하는 상태에는 `reason`과 `resumable`도 기록한다. `resumable`은 모델 호출 한도에 도달한
  `model_budget_exhausted`만 `false`다.
- 기록하는 실행의 ID·시도 번호를 알 수 없거나 아래 표에 없는 내부 상태이면 `common`을 기록하지 않는다.

| 내부 상태                                 | `common.status`      | `common.phase` | `common.reasonCode`                          |
| ----------------------------------------- | -------------------- | -------------- | -------------------------------------------- |
| `queued`                                  | `queued`             | 생략           | 생략                                         |
| `developing`                              | `developing`         | `development`  | 생략                                         |
| `revising`                                | `developing`         | `revision`     | 생략                                         |
| `reviewing`                               | `reviewing`          | `review`       | 생략                                         |
| `merging`                                 | `waiting_merge`      | `merge`        | 생략                                         |
| `awaiting_ci`                             | `waiting_ci`         | `ci`           | 생략                                         |
| `recovering_base`                         | `recovering_base`    | `base_refresh` | 생략                                         |
| `awaiting_preview`                        | `needs_human`        | 생략           | `awaiting_preview`                           |
| `needs_human` + `mergeCommit`             | `merged`             | `completion`   | 생략                                         |
| `needs_human` + 선행 작업 대기            | `waiting_dependency` | 생략           | 생략                                         |
| `needs_human` + `awaitingCI` + `ciFailed` | `ci_failed`          | `ci`           | `ciStatus` 값                                |
| `needs_human` + `awaitingCI`(실패 아님)   | `needs_human`        | `ci`           | `ciStatus` 값                                |
| `needs_human` + `reasonCode: stopped`     | `stopped`            | 생략           | `stopped`                                    |
| 그 밖의 `needs_human`                     | `needs_human`        | 생략           | 내부 `reasonCode`, 없으면 `action_required`  |
| `failed`                                  | `failed`             | 생략           | 내부 `reasonCode`, 없으면 `automation_error` |
| `merged`                                  | `completed`          | 생략           | 생략                                         |

`common.reasonCode`에 쓰는 값은 `action_required`, `automation_error`, `interrupted`, `stopped`,
`awaiting_preview`, `manual_policy_merge`, `model_budget_exhausted`와 CI 확인 결과 `failure`, `cancelled`,
`approval_required`, `unconfirmed`다.

내부 `merged`는 머지와 Issue 종료를 모두 확인한 상태이므로 공통 규격의 `completed`에 대응한다. 공통 규격의
`repairing_ci`에 대응하는 내부 상태는 없다.

#### 자동 개발 Issue 작성과 분할

- Issue에 문제와 목표, 관찰 가능한 완료 조건, 핵심 재현·검증 방법을 적는다. 적용 범위와 유지할 동작은 검토에 필요할 때 덧붙인다. 기존 동작과 새 동작이 겹치면 구현과 회귀
  테스트를 확인한 뒤 어떤 화면·모드·호출 경로에서 무엇을 기대하는지 각각 적는다. 두 요구가 충돌하면 실행
  라벨을 붙이기 전에 우선순위를 정한다.
- 저장 방식이나 설정을 바꾸는 Issue는 실행 승인 전에 관련 보호 지침과 설정을 확인한다. 별도 검토 PR이 필요하면 선행 작업으로 명시한다.
- 하나의 동작과 완료 조건을 공유하면 한 Issue로 진행한다. 여러 동작을 따로 검증해야 하거나 한 번의 실행
  예산으로 감당하기 어렵다면, 각 PR이 독립적으로 검증·머지되고 중간 단계에서도 기존 사용 흐름이 동작하는
  지점에서 분할한다.
- 상위 Issue에 전체 완료 조건을 적고, 구현하는 하위 Issue에 각각 실행 라벨과 개별 완료 조건을 둔다. 선행
  변경이 필요한 단계는 GitHub의 **Blocked by**에 선행 Issue를 지정한다. 하위 목록의 순서만으로는 실행을
  제어할 수 없다. 모든 하위 작업과 전체 흐름을 확인한 뒤 상위 Issue를 완료한다.

#### 공유 큐와 한 Issue의 CI 후속 처리

개발·정리·머지 후속 작업은 저장소 단위의 공유 동시성 그룹(`queue: max`, `cancel-in-progress: false`)을 사용한다.
여러 작은 Issue에는 각각 실행 라벨을 붙여 큐에 넣는다. 작업은 대기한 순서대로 한 번에 하나씩 실행하며, 앞선
작업이 머지됐다면 다음 새 Issue는 그 변경을 포함한 `main`을 사용한다. 앞선 Issue가 CI 대기로 큐를 비우면 다른
작업이 먼저 진행될 수 있다. 큐는 실행을 직렬화하고, 컨트롤러가 별도로 Issue 의존성을 확인한다.

GitHub Issue의 **Blocked by**에 선행 Issue를 지정할 수 있다. 컨트롤러는 최초 실행과 수동 재개에서 모델을
호출하거나 작업 브랜치를 갱신하기 전에 이 관계를 조회한다. 각 선행 Issue를 닫도록 연결된 PR이 이 저장소의
`main`에 실제로 머지돼야 한다. Issue를 닫은 상태만으로는 조건을 충족하지 않는다. 같은 부모 아래에 있어도
**Blocked by** 관계가 없으면 독립적으로 처리한다.

선행 PR의 머지를 기다리거나 GitHub 조회에 실패하면 `needs_human`으로 기록한다. 자동 재개가 불가능하거나 조회 실패를 해결한 뒤에는 필요에 따라 기존 번호로 [수동 재개](#중단과-수동-재개)한다. 교차 리뷰를 통과했더라도 병합 직전에 의존성을 다시 확인한다.

선행 PR이 `main`에 머지되면 **AI 개발 선행 작업 확인**이 보호된 `main`의 push에서 실행된다. 쓰기
권한을 가진 작업은 그 push의 정확한 커밋에서만 코드를 읽는다. GitHub API로 push에 포함된 SHA와 같은 저장소의
`main` 대상 PR의 실제 머지 커밋을 대조하고, 연결된 Issue를 확인한다.
사람이 정책 변경 PR을 머지한 경우 Issue 종료도 확인한다. 의존성 때문에 멈춘 열린 후속 Issue에 대해
모든 선행 PR의 머지와 실행 라벨을 다시 확인한 뒤
기존 큐에 재개를 예약한다. `ai:stop`을 붙인 Issue는 예약하지 않는다. 중복 이벤트는 저장된 예약을 재사용하며
수동 재개가 먼저 시작되면 대기 중인 자동 예약은 실행하지 않는다.
예약 결과가 불명확하거나 선행 관계를 확인하지 못하면 이슈 상태와 Actions 실행을 확인하고 필요할 때 수동으로 재개한다.
이 기능을 도입하기 전에 멈춘 Issue는 기존 번호로 수동 재개해 대기 상태를 한 번 갱신한다.

`AI 개발 CI 후속 처리`는 `ai/issue-*` 브랜치에서 완료된 같은 저장소의 PR CI를 받는다.
후속 job은 스크립트에서 작업 브랜치 이름과 Issue 번호를 검증한 뒤 상태를 읽는다.
이미 리뷰를 통과해 CI를 기다리는 **같은 Issue의 같은 HEAD**만 이어서 처리한다. 다른 머지로 `main`이 바뀌었다면
취소 이외의 완료 이벤트를 처리하는 후속 작업은 Issue에 `recovering_base` 상태를 기록하고 기존 개발 워크플로에 복구를
한 번 예약한다. 취소 이벤트는 현재 CI가 취소된 상태일 때 그 상태를 기록한다. 이전 CI 실행의
성공·실패 기록은 그대로 남으며 현재 진행 상태는 Issue의 상태 댓글에서 확인한다.
예약된 실행이 시작 상태를 남기기 전에 실패하거나 취소되면 정리 워크플로가 예약을 해제하고 중단 댓글을 남긴다.

#### 기준 브랜치 변경 자동 복구

- 개발 커밋이나 PR을 게시하기 전이면 기존 수정안을 버리고 최신 `main`에서 개발·검증을 다시 시작한다.
  브랜치만 만든 경우에는 자동화가 생성한 이력과 기록된 HEAD가 일치하고 기존 게시 기록이나 PR이 없을 때만
  fast-forward한다. 두 경로는 Issue당 1회의 복구 한도를 공유한다.
- 개발 커밋이나 PR을 게시했다면 Issue당 최대 2회 갱신한다. 커밋만 게시된 경우에는 Draft PR을 만든 뒤
  기존 GitHub update-branch API로 갱신한다. 새 HEAD는 자체 교차 리뷰와 필수 CI를 모두
  통과해야 한다. 기준 갱신으로 바뀐 HEAD의 리뷰는 새 기준에서 최대 3회까지 진행한다.
- 자동 복구 전에 의존성, Issue 내용과 중단 라벨, PR과 브랜치 HEAD를 확인하고 횟수와 작업 예약을 Issue 상태에
  먼저 기록한다. GitHub가 기준 병합을 거부한 충돌, 기준 이력 재작성, 수동 변경, 불확실한 게시·리뷰 결과는
  사람이 확인한다. 개발 모델의 정확한 편집 적용·격리 검증 재시도는 기존 절차를 따른다.

`AI 개발 중단 복구`는 `main`에서 완료된 `AI 자동 개발`의 중단 상태를 정리한다. 성공·스킵한 실행에는
정리 러너를 할당하지 않는다. 일반 PR과 `main` push CI는 AI CI 후속 워크플로를 시작하지 않는다.
`workflow_run`은 트리거에서 결론을 거를 수 없으므로 관련 AI 실행에 스킵 기록은 남을 수 있다.

#### 모델과 자격 증명

**Settings → Environments → ai-development → Deployment branches and tags**에서 `ai-development` Environment를
설정하고 선택된 브랜치에 `main` **브랜치**만 추가한다. 태그나 와일드카드는 허용하지 않는다. 개발 작업과 CI 머지
후속 작업은 이 Environment를 사용한다. 다음 세 Secret은 여기에 두고 Repository Secrets 사본을 삭제한다.

- `OPENAI_API_KEY`: [OpenAI API 키](https://platform.openai.com/api-keys)로 설정한다. Codex는 Responses API와
  `AI_CODEX_MODEL`에 지정한 모델을 사용한다. 모델 ID는 [공식 Codex 카탈로그](https://github.com/openai/codex/blob/main/codex-rs/models-manager/models.json)에서 확인한다.
- `ANTHROPIC_API_KEY`: [Claude Console](https://console.anthropic.com/settings/keys)의 키로 설정한다. Claude는
  Messages API와 `AI_CLAUDE_MODEL`에 지정한 모델을 사용한다. 모델 ID는 [공식 Anthropic SDK](https://github.com/anthropics/anthropic-sdk-python/blob/main/src/anthropic/types/model.py)에서 확인한다.
- `AI_AUTOMATION_TOKEN`: `han41858/commit-trail`로 범위를 제한한 fine-grained PAT를 사용한다. **Contents**,
  **Pull requests**, **Workflows**는 읽기/쓰기, **Actions**, **Secrets**, **Environments**는 읽기 권한을 준다.
  Workflows 쓰기는 `.github/workflows/` 커밋에 필요하고 읽기 권한은 Secret 값이 아닌 격리 메타데이터를 검사한다.
  classic PAT를 사용한다면 `workflow` 스코프도 필요하다. 짧은 만료 기간과 저장소 범위 제한을 권장한다.
  [GitHub PAT 안내](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)를 참조한다.

**Settings → Secrets and variables → Actions → Variables**의 저장소 Actions 변수 `AI_CODEX_MODEL`과
`AI_CLAUDE_MODEL`은 필수이며 모델 이름은 이 두 변수에서만 관리한다. 코드에 내장된 기본 모델은 없다. 한 실행에서
한 공급자가 개발하고 다른 공급자가 리뷰하므로 두 변수가 모두 필요하다. 변수가 없거나 값이 비어 있으면(공백만
있는 값 포함) 컨트롤러는 모델을 호출하기 전에 `needs_human`으로 중단하고 설정할 변수 이름을 상태 댓글에 기록한다.
변수를 설정한 뒤 수동 재개한다. 모델을 호출하지 않는 CI 후속 처리·중단 복구·선행 작업 확인은 이 변수 없이
동작한다. 예를 들어 Claude에 Opus를 사용하려면 `AI_CLAUDE_MODEL`을 `claude-opus-5-5`로 설정한다. 개발·리뷰 역할은
그대로이고 해당 공급자 모델만 바뀐다. 이전 ID를 지정한 변수가 있으면 갱신한다. 선택한 모델은 구조화 출력과 도구 호출을 지원해야 하며 API 계정의 접근 권한도
필요하다. 사용할 수 없는 모델이면 공급자 오류를 기록하고 중단하며 다른 모델로 자동 전환하지 않는다.

기본 `GITHUB_TOKEN`은 상태·리뷰 댓글·Draft 해제에 사용한다. 브랜치·커밋·PR 게시와 스쿼시 머지에는
`AI_AUTOMATION_TOKEN`을 사용해 일반 PR 및 머지 후 CI가 시작될 수 있도록 한다. 컨트롤러는 모델 실행과 게시
변경 전에 Repository Secrets가 비어 있는지, 세 자격 증명이 `main` 전용 Environment에 있는지, Secret을 담은
다른 Environment가 명시적인 `main` 브랜치로만 제한되는지 확인한다. 비어 있는 Preview·Production
Environment에는 브랜치 제한이 필요하지 않다. 검사는 개인 소유 저장소만 지원하며 조직 Secret 상속은 별도 검토가
필요하다. 권한 부족·안전하지 않은 정책·불완전한 메타데이터는 게시 전에 `needs_human`으로 처리한다. 워크플로
커밋 권한 오류는 필요한 Workflows 권한을 안내한다. 격리 메타데이터 조회 오류는 실패한 저장소 API 경로와 HTTP 상태를
상태 댓글에 기록한다. 401이면 게시 토큰의 만료·폐기 여부를, 403/404이면 토큰이 해당 저장소와 권한을 갖는지 확인한다.
교체가 필요하면 새 토큰을 `ai-development`의 `AI_AUTOMATION_TOKEN`에 등록하고 기존 Issue 번호로 재개한다.

#### 실행 격리와 게시 전 검증

모델에는 Issue, 신뢰된 `AGENTS.md`, 제한된 Git 텍스트 스냅샷을 제공하며 도구에 셸·GitHub·공급자 자격 증명을
노출하지 않는다. 워크플로·자동화·의존성 설정·`AGENTS.md`를 포함한 일반 텍스트를 Issue 범위 안에서 편집할 수
있고 별도의 디렉터리 허용 목록은 없다. Git 내부 파일·`node_modules`·저장소 밖 경로·`.env` 비밀 파일·심볼릭
링크·비텍스트·크기 초과 파일은 제외하며 `.env.example`은 허용한다. 잠금 파일을 포함해 UTF-8 파일당 읽기·편집
한도는 1 MiB다.

공급자 응답은 SSE로 받아 하나의 결과로 조합한다. `.github/scripts/ai-development/config.mjs`의 `limits`에서
모델 API 호출은 개발 요청당 `turns` 30회, 리뷰 요청당 `reviewTurns` 45회로 제한한다. `reviewTurns`가 설정되지
않으면 리뷰에도 `turns`를 적용한다. 출력은 API 호출당 32,000토큰, 편집은 개발 결과당 80개로 제한한다. 스트림의
수신 유휴 한도는 5분, API 호출 전체 시간 한도는 30분이다. Codex의 추론 설정은 `medium`이다. 오류·조기 종료·
무응답으로 결과를 알 수 없는 스트림은 자동으로 다시 요청하지 않는다. 공급자가 토큰 사용량을 반환하면 Actions
로그에 기록한다. 모델 요청의 소요 시간도 함께 기록한다.

AI 모델 사용량은 모델을 호출하는 Job의 Actions Summary와 `model_usage_attempt` 구조화 로그에 기록합니다. 실제 응답 모델(미제공 시 요청 모델), 개발·리뷰 역할, 요청 시도와 사용량 확보 응답 수, 입력·출력·총 토큰, 캐시 읽기·쓰기와 적중률을 구분합니다. 요청별 누적 사용량은 한 번만 합산하며 실패·재시도·중단에서 확보한 값도 남깁니다. 누락과 0을 구분하고 미완료 응답은 잠정값으로 표시합니다. OpenAI 일반 입력 산식은 실측 검증 전 확정하지 않으며 Claude 전체 입력은 일반 입력·캐시 생성·읽기를 합산합니다. 추론 토큰은 출력에 다시 합산하지 않습니다. 강제 취소 시 요약이 누락될 수 있습니다. 각 Job/실행 시도의 요약은 독립적이며, 기존 모델·요청 횟수 및 승인 정책은 유지합니다. 비용 환산은 별도 검토 사항입니다.

Claude 요청에는 프롬프트 캐싱을 적용한다. 고정 지침(`system`)의 마지막 블록에 캐시 지점을 두어 도구 정의와 지침을
항상 읽을 수 있게 하고, 탐색 턴에는 요청 최상위 `cache_control`(자동 캐싱, 5분 TTL)로 누적 대화를 캐시한다. 최종
결과 턴과 형식 교정 턴은 `tool_choice: none`으로 메시지 캐시가 무효화되므로 대화를 다시 쓰지 않고 도구·지침 캐시만
읽는다. `system`·`tools`와 이미 보낸 메시지는 바꾸지 않는다. Codex 요청은 공급자의 자동 캐시에 맡기며 별도 설정을
두지 않는다. 실제 실행에서의 적중은 Actions Summary의 캐시 읽기·쓰기로 확인한다.

Codex 요청은 최상위 `instructions`를 쓰지 않는다. 고정 지침은 `input`의 첫 `developer` 메시지로 보내고, 요청마다
바뀌는 턴 안내는 그 요청의 `input` 끝에 `developer` 메시지로 붙이며 다음 요청에는 남기지 않는다. 턴 안내보다 앞선
내용이 요청 사이에 바뀌지 않게 해 공급자의 자동 캐시 접두부에 들어가게 하려는 구조이며, 실제 실행에서 캐시
읽기·쓰기와 일반 입력이 달라지는지는 Actions Summary로 확인한다.

Issue당 개발·리뷰 모델 세션은 합계 26개까지 예약할 수 있다. 예약은 호출 전에 상태 댓글에 저장되며 수동 재개와
기준 갱신 이후에도 누적된다. 이전 상태 댓글에 세션 수가 없으면 확인 가능한 완료 리뷰 수부터 계산한다. 마지막 호출
기회를 남겨 형식 교정을 최대 한 번 시도한다. 개발의 `in_progress` 결과는 같은 대화에서 이어가며, 완료된 수정안만
격리 검사에 넘긴다. 리뷰 형식 교정은 기존 지적이나 중단 결정을 승인으로 바꿀 수 없다.

컨트롤러는 수정된 `package.json`과 `package-lock.json`에서 Docker로 `npm ci --ignore-scripts --no-audit --no-fund`를
실행해 의존성을 설치하고, 두 파일의 내용으로 이미지를 캐시한다. 잠금 파일 불일치나 설치 실패는 수정 시도에
검증 결과로 돌려준다. 그다음 자격 증명과 네트워크가 없는 별도 컨테이너에서 격리 검사를 실행한다.
AI 워크플로는 일반 CI의 npm 다운로드 캐시를 복원해 의존성 설치에만 읽기 전용으로 제공한다.
캐시에 없는 패키지는 레지스트리에서 받고, 설치는 항상 후보의 잠금 파일을 기준으로 한다.
기존 PR 변경과 새 편집을 합쳐 문서만 바뀐 것으로 확인되면 PR CI와 같은 기준으로 포맷만 검사한다.
코드·설정이 바뀌거나 비교가 불확실하면 아래의 `config.checks`를 모두 실행한다.
격리 컨테이너에서는 변경한 파일만 Prettier로 포맷한 뒤 선택된 검사를 실행한다.
무시 설정과 삭제한 파일은 그대로 처리하며, 검사에 사용한 포맷 결과를 커밋한다.
Actions 로그에서 의존성 준비 시간과 같은 실행 내 캐시 적중 여부, 각 검사에 걸린 시간을 확인한다.
격리 검사는 신뢰된 기준의 고정 명령으로 실행한다. `package.json`의 스크립트·의존성·오버라이드,
`package-lock.json`, TypeScript·Vite 설정이 바뀌면 실행 도구나 검사 범위도 달라질 수 있어 사람이 머지를 결정한다.

```sh
npm run format:check
npm test
node --test --test-isolation=none .github/scripts/*.test.mjs
npm run build
```

#### 중단과 수동 재개

Issue에 `ai:stop`을 붙이면 컨트롤러가 다음 상태 점검에서 멈춘다. 즉시 실행을 끊어야 하면 Actions 실행을
취소한다. 정리 워크플로는 활성 상태가 남은 중단 실행을 정리한다. 상태 댓글에는 마지막 기록 커밋·PR·Actions
실행을 남긴다. 상태 댓글의 편집은 알림을 보내지 않으므로 `needs_human`이나 `failed`로 멈출 때 별도 중단
댓글도 남긴다.

1. 중단 댓글, 상태 댓글의 상세 사유, 필요한 경우 PR 지적 사항과 Actions 로그를 확인한다. 권한·격리 설정·CI 승인
   등 보고된 원인을 먼저 해결한다. 컨트롤러 수정이 필요하면 그 변경을 먼저 `main`에 반영한다.
2. Issue가 닫혔다면 다시 열고 `ai:stop`을 제거한다. 처음 승인한 개발 역할과 일치하는 실행 라벨 하나를 확인한다.
   **Actions → AI 자동 개발 → Run workflow**에서 **main**과 기존 Issue 번호를 입력한다. 실행 라벨만 붙이는
   동작은 이후 수동 재개를 대신하지 않는다.
3. 자동화는 원래 역할과 작업 브랜치·PR을 재사용하며 Issue 제목·본문 및 PR·HEAD의 동시 변경이나 닫힌 PR을
   확인한다. 요청 자체를 바꾸려면 새 Issue를 사용한다. 기준 변경 복구 한도는 같은 Issue를 재개해도 유지된다.
4. 커밋·브랜치 갱신·PR 게시 결과를 확인하라는 안내가 나오면 이전 실행이 종료됐는지 먼저 확인한다. GitHub에서
   작업 브랜치의 현재 커밋과 PR을 대조한 뒤, 수동 재개의 `confirmed_head`에 확인한 작업 브랜치의 전체 SHA를
   입력한다. 현재 SHA가 달라졌거나 기록한 작업으로 설명할 수 없는 변경이 있으면 자동화가 멈춘다.

탐색 한도나 결과 형식 검증으로 중단된 리뷰는 같은 이슈 번호로 수동 재개한다. API 응답을 확인할 수 없어
직접 PR 검토를 요청하는 안내가 나오면 사람이 검토한다. 실제 호출 결과를 알 수 없는 리뷰는 자동으로 다시
요청하지 않는다. 모델 API 오류는 상태 댓글에서 단계·회차·오류 분류를 확인한다.
편집 원문이 없거나 여러 곳에 일치하면 파일과 편집 번호를 알려 개발 모델이 한 번 다시 시도한다.
두 시도 모두 편집 적용이나 격리 검증에 실패하면 상태 댓글에 각 시도의 실패 단계를 기록한다.

#### 후속 실행이 시작되지 않았을 때

Actions 실행이 없거나 작업 0개로 `startup_failure`가 기록되면 그 실행을 다시 돌리기 전에 GitHub에서 실제 상태를 확인한다.
실패한 실행 수와 영향을 받은 PR 수를 따로 센다. 같은 PR의 여러 실행이나 머지 없이 닫힌 PR을 누락 건수에 합산하지 않는다.

1. PR이 이 저장소의 `main`에 머지됐는지와 머지 SHA를 확인한다. 연결 이슈의 실제 종료 상태, 후속 이슈의 **Blocked by** 관계, 각 이슈의 구조화된 자동 개발 상태를 대조한다.
2. 워크플로의 트리거를 고칠 때는 이벤트를 받는 워크플로 정의와 체크아웃할 코드의 출처를 각각 확인한다. 쓰기 권한이 있는 작업은 보호된 브랜치의 검증된 코드에서 실행한다. 같은 저장소 PR과 포크 PR의 이벤트·권한 경계도 확인한다.
3. 완료한 머지와 이슈 종료는 그대로 인정한다. 재개 조건을 충족한 열린 이슈가 있으면 기존 번호로 누락된 단계만 재개한다. 수동으로 완료된 작업에 교차 리뷰나 필수 CI 검증을 소급 기록하지 않는다.

#### 브랜치 전환 이력과 복구

[#280](https://github.com/han41858/commit-trail/issues/280)에서 GitHub 기본 브랜치와 자동 개발 기준을 `main`으로
통일했다. 과거 `dev`에 머지된 선행 PR은 같은 저장소의 머지 커밋이 `main` 이력에 포함된 경우에만 인정한다.

자동화 설정을 복구할 때는 새 실행을 동결한 뒤 보호된 `main`에 복구 PR을 반영하고, 필요한 Environment와 Ruleset
설정을 함께 확인한다. 운영 배포 복구에는 이전 정상 Vercel 배포 또는 검증한 revert PR을 사용한다.

#### 공통 엔진으로 전환하는 조건

##### 운영 설정

- 활성 `main` Ruleset은 GitHub Actions의 **테스트 및 빌드** 검사와 최신 기준 반영을 요구한다. 저장소에서 squash 머지를 허용하고, `main`은 Ruleset으로 squash만 허용한다.
- `ai-development` Environment는 기본 브랜치 `main`만 허용한다. 외부 공통 Action의 전체 SHA 실행을 Actions 정책에서 허용하는지 확인한다.
- 저장소 라벨은 `ai:develop`, `ai:develop:claude`, `ai:sequential`, `preview`, `ai:manual-merge`, `ai:stop`이다. 이전 엔진은 `ai:develop:codex`도 인식하지만 현재 저장소에 이 라벨 정의는 없다.
- 기존 모델 실행에 사용하는 `AI_CODEX_MODEL`, `AI_CLAUDE_MODEL`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`의 설정 범위와 접근 권한을 전환 전에 확인한다.
- v2는 `ai-development` Environment의 `AI_STATE_KEY`와 단일 `AI_GITHUB_TOKEN`을 사용한다. 개발과 완료 Job이 같은 PAT를 받으며, PAT 권한은 Commit Trail의 Contents와 Pull requests 읽기·쓰기로 한정한다. 필수 검사 또는 보호 규칙 우회 권한을 부여하지 않는다.

[ai-dev-workflows 도입 지침](https://github.com/han41858/ai-dev-workflows/blob/455685356c1b764e4b35feebe8ce1eebd7fbbd8300768bc7aa116ead549b3816/docs/adoption.md)을 기준으로 전환 가능 여부를 판단한다.
공통 엔진은 보호된 기본 브랜치, 격리 검사, 공급자 교차 리뷰와 HEAD별 필수 CI를 지원한다. Commit Trail에서는
다음 계약까지 함께 검증해야 실행 진입점을 교체할 수 있다.

- `preview` 이슈의 Vercel 프리뷰와 현재 PR HEAD를 대조하고, 사람이 확인한 전체 SHA에서만 머지를 재개한다.
  새 HEAD는 새 확인을 요구한다.
- 기존 엔진의 개발·머지 승인 및 순차 처리 정책을 대조한다. 공통 엔진의 별도 `ai:merge` 승인이나
  저장소별 개발 역할을 적용하려면 운영 정책 변경을 먼저 결정한다.
- 기존 댓글의 내부 상태, 작업 브랜치, PR, 예약과 누적 예산을 인계할 수 있는지 확인한다. 공통 관측용
  `common` 객체는 엔진 인계 기록으로 사용하지 않는다. 인계가 불가능한 작업은 기존 엔진에서 완료하거나 사람이 인수한다.
- 공통 엔진의 프로젝트별 검사 이미지와 잠금 파일 일치, 보호 경로, Actions 자격 증명 및 배포 트리거를 검증한다.
  실제 전환 전 신규 승인을 일시 중지하고 같은 라벨을 처리하는 실행 진입점이 하나인지 확인한다.
- 복귀 시 기존 상태와 예약을 보존하고, 사용한 엔진 커밋과 검증한 설정으로 되돌린다. 구 엔진이 읽을 수 없는
  새 엔진 기록은 담당자가 인수한다.

##### Vercel 프리뷰

Vercel Git Integration이 만드는 GitHub Deployment의 환경은 `Preview`다. 현재 PR HEAD와 SHA가 같고 최신 상태가 성공이어야 한다. Commit Trail은 Deployment와 상태의 Vercel 봇 ID를 확인하고 `commit-trail-<빌드 ID>-han41858.vercel.app` 형식으로 호스트를 제한한다. 실제 성공 배포 `8554208514`에서도 이 형식을 확인했다.

기존 CI 성공 후 또는 수동 프리뷰 검증에서, PR의 `preview` 라벨로도 프리뷰 검사와 링크를 제공한다. 기존 엔진의 머지 대기는 연결 Issue의 `preview`와 전체 `preview_approved_head`를 기준으로 한다. 공통 엔진 v2에서는 Issue의 프리뷰 라벨 제거가 승인 이벤트이며, 현재 HEAD의 배포와 링크를 기록한 뒤 쓰기 권한자가 해제해야 한다. 새 HEAD나 새 배포에서는 이전 승인을 재사용할 수 없다. `ai:manual-merge`가 활성 상태이면 프리뷰 확인 후에도 자동 머지하지 않는다.

공통 엔진 v2의 `preview.host`는 고정 호스트와 하위 도메인만 비교한다. 현재 프로젝트의 Vercel 호스트는 서로 다른 `vercel.app` 형제 호스트이므로, 한 배포의 호스트를 고정하면 다음 배포가 차단되고 `vercel.app` 전체를 허용하면 검증 범위가 넓어진다. 프로젝트 범위의 동적 호스트 및 신뢰된 배포 작성자를 검증할 수 있는 엔진 설정이 전환의 선행 조건이다.

##### v2 적용과 복귀

v2 후보 정책에서는 의존성, 잠금 파일, Vite·TypeScript 및 Vercel 설정 변경을 직접 작업으로 진행한다. 변경 허용 경로와 검사 이미지가 제한되므로 자동 개발 라벨을 붙이기 전에 완료 조건에 필요한 파일을 확인한다. 두 개발 라벨이 함께 있으면 v2에서는 Codex가 우선하며, 프리뷰 승인은 Issue 라벨 해제가 담당한다. 전환 PR에서 이 규칙을 AGENTS.md와 운영 문서에 함께 반영한다.

공통 정책 기준은 ai-native `547c8ee603024f972183b7f7cae008816f001bbf`, 엔진 기준은 ai-dev-workflows `46c266ea2d6ab3bc1511c9e19bf09ddd3c46f2c8590befa7a80b7f3470ae26c5`다.

1. 운영 설정 및 프리뷰 확인을 완료한다. 현재 Vercel Preview는 빌드마다 바뀌는 형제 호스트를 사용한다. 프로젝트 전용 고정 호스트의 실제 배포 증거를 확보하거나, 공통 엔진이 프로젝트별 동적 호스트와 신뢰된 작성자를 확인하도록 지원한 뒤 엔진 SHA를 다시 검증한다.
2. `.github/ai-development/Dockerfile`을 저장소 루트를 컨텍스트로 빌드한다. 기본 브랜치의 **AI 검증 이미지 게시** 워크플로를 수동 실행해 GHCR에 게시한다. Job Summary의 digest를 기록하고 공통 엔진의 격리 러너가 자격 증명 없이 이미지를 내려받을 수 있는지 확인한다. 잠금 파일이 바뀌면 이미지를 다시 빌드한다. 운영 엔진의 오프라인 Docker에서 후보 포맷과 전체 검사를 확인한다.
3. `node .github/ai-development/prepare-policy.mjs IMAGE@sha256:DIGEST VERIFIED_PREVIEW_HOST`로 정책을 생성하고 검토한다. `.github/ai-development.json`에 설치하고 일회성 생성기와 그 테스트를 제거해 이 JSON을 유일한 정책 원본으로 둔다. 고정한 공통 엔진의 설치기로 개발·대조·호환성 세 호출부를 한 번에 생성하고 `--check`로 검증한다. 기존 진입점은 별도 임시 스냅샷에 보관하고, 배포 및 CI 워크플로는 유지한다.
4. 새 개발 승인을 일시 중지한다. 열린 작업 PR, 라벨·실행, 예약과 누적 예산을 확인한다. 기존 상태는 v2의 서명 기록과 호환되지 않으므로 기존 엔진이 끝내거나 담당자가 인수한다. 진행 기록은 보존한다. `ai:develop:codex`를 사용한 이슈는 자동 변환 없이 검토하고, 새 승인이 필요한 작업만 `ai:develop`으로 승인한다.
5. 개발·대조·호환성 호출부를 활성화하는 커밋에서 이전 개발·CI 후속·중단 복구·의존성 워크플로의 진입점을 종료한다. 이전 호출부의 체크아웃이나 재실행이 새 정책을 시작하지 않는지 확인한다. 전환 전에는 두 엔진이 같은 이벤트를 처리하지 않도록 한다.
6. 역할 우선순위, 중단, 선행 작업, 기준 갱신 후 CI, PR HEAD별 프리뷰 승인, 수동 머지 후 종료를 확인한다. 외부 배포와 실제 이슈 쓰기는 별도 운영 확인으로 기록한다. 이상이 있으면 신규 승인을 멈추고 전환 커밋을 되돌린다. 양쪽 엔진의 상태 기록과 키는 보존하고 이관되지 않은 작업은 담당자가 직접 확인한다.

#### AI 자동화 변경 검토

Actions Job Summary는 현재 실행의 결과와 마지막으로 기록한 단계, 관련 Issue·PR·실행 시도를 먼저 보여 준다.
Issue에는 같은 상태 댓글을 갱신하고 확인된 사유와 필요한 조치를 상단에 표시한다. 선행 작업이나 CI의 자동 재개를
기다릴 때는 수동 재개를 요구하지 않는다. Job 성공 여부와 Issue의 머지·종료 결과는 각각 확인한다.

[ai-native의 자동화 지침](https://github.com/han41858/ai-native/blob/d9d2c7c77c9a03f5ae0b57bf3fc65f9e3d5656af/docs/ai-automation.md)과
[체크리스트](https://github.com/han41858/ai-native/blob/d9d2c7c77c9a03f5ae0b57bf3fc65f9e3d5656af/docs/ai-automation-checklist.md)를
참고해 영향받는 경로의 구현·설정과 테스트를 확인한다. Commit Trail의 공유 큐와 명시적 **Blocked by** 관계에 해당하는 항목을 적용한다.

- 실행 라벨, Issue 본문, 중단 요청, 선행 작업과 PR·브랜치의 기준 및 HEAD를 모델 호출·게시·머지 전에 확인하는가.
- 재실행 후에도 모델·복구 한도와 실행 상태가 유지되며, 중복 이벤트나 게시 응답 유실로 작업을 반복하지 않는가.
- 후속 워크플로가 입력의 Issue·예약·HEAD를 실제 저장 상태와 대조하는가. 오래된 이벤트가 현재 상태를 덮어쓰지
  않으며, 누락된 인계가 재개될 때 같은 HEAD에서 완료한 검증을 다시 실행하지 않는가.
- 개발과 리뷰 역할이 분리되고, 미완성 수정안이나 확인되지 않은 리뷰를 게시·승인에 사용하지 않는가. 후보 검증과
  자격 증명 사용 경계가 분리되고, 자동화·검증 정책 변경은 사람이 머지를 결정하는가.
- 현재 HEAD의 독립 리뷰·필수 CI·해당하는 프리뷰 승인과 브랜치 보호를 유지하는가. 머지와 Issue 종료를 각각 확인하고,
  오류나 사람 확인 요청이 생기면 상태 댓글·PR 검사에서 확인할 수 있는가.
- 관련 회귀 테스트를 실행했는가. 모의 테스트, 실제 격리 검사, 운영 환경에서 확인한 범위와 미확인 사항을 구분했는가.

### 문서 전용 변경 판정

`.github/scripts/change-impact.mjs`는 CI와 Vercel이 함께 사용한다. `docs/` 아래의 일반 파일과 루트의
`README.md`, `AGENTS.md`, `LICENSE.md`만 빌드에 사용하지 않는 문서 경로로 판정한다. `docs/`에는 새 가이드·
예제·이미지도 둘 수 있지만 확장자만으로 판정하지 않으며 `docs-build/` 같은 다른 디렉터리는 포함하지 않는다.
패키지·잠금 파일, TypeScript·Vite·Vercel 설정, 워크플로·Ruleset·자동화 등 다른 경로가 함께 바뀌면 전체 검사와
빌드를 유지한다.

빌드의 진입점은 `index.html`과 `src/main.tsx`이며 TypeScript는 `src`를 검사하고 Vite는 `public`을 복사한다.
`vite.config.ts`는 PWA 매니페스트와 Service Worker를 생성한다. 앱이나 빌드가 읽는 문서·템플릿은
`src/`, `public/`, `templates/` 등 위 문서 전용 경로 밖에 둔다.

CI는 전체 이력을 가져오고 PR의 기준 SHA에서 체크아웃된 병합 결과까지, 또는 push의 `before`에서 `after`까지
비교한다. 이름 변경은 이전 경로와 새 경로를 모두 검사한다. 새 브랜치·강제 push 등으로 비교가 확실하지 않거나,
이력 누락·잘못된 이벤트·빈 비교·일반 파일이 아닌 문서·판정 오류가 있으면 전체 검증으로 처리한다. 문서 전용이어도
**테스트 및 빌드** 결과를 유지해야 하므로 워크플로 수준의 `paths-ignore`를 사용하지 않는다.

Vercel은 `ignoreCommand`에서 같은 스크립트를 `--vercel`로 실행한다.
[Ignored Build Step](https://vercel.com/docs/project-configuration/vercel-json#ignorecommand)에 따라 종료 코드
0은 설치·빌드·배포 전에 취소하고, 1은 정상 진행한다. `HEAD^`가 아닌 `VERCEL_GIT_PREVIOUS_SHA`부터 비교해
마지막 문서 커밋이 앞선 앱 변경을 가리지 않도록 한다. 최초 배포·이력 부족·조상 관계 불일치·같은 SHA 재배포는
정상 빌드한다. 취소 시 현재 제공 중인 배포를 교체하거나 새 Production 릴리즈를 만들지 않는다. 실제 연동 동작은
Vercel 대시보드와 Git 배포에서 검증하며, 이 규칙은 CLI 배포 경로를 추가하지 않는다.

### main 머지와 운영 배포

필수 CI를 통과한 `main` 대상 PR을 스쿼시 머지한다. 자동화·검증 정책을 바꾸는 PR은 사람이 머지를 결정한다.

Production은 Git 연동으로 배포한다. 수동 CLI 배포는 명시적인 예외이며 같은 SHA로 중복 배포하거나 커밋하지 않은
파일이 포함될 수 있다.

### Production 릴리즈 발행과 정리

`.github/workflows/production-release.yml`은 `deployment_status`를 받아 같은 커밋의 공유 워크플로
`.github/workflows/release.yml`을 호출한다. 공유 워크플로는 수동 **프로덕션 릴리스 복구**도 제공한다.
작업 브랜치의 Preview 배포와 `ai-development` Environment를 사용하는 AI 자동화 작업의 배포 기록도 이 이벤트를
발생시키므로 건너뛴 실행이 표시될 수 있다. AI 작업 하나에 여러 건이 기록될 수 있다. 검증과 릴리즈 쓰기는
성공한 Production 배포로 제한한다.

Vercel에서 GitHub 배포 기록을 켠다(`gitProviderOptions.createDeployments: enabled`). GitHub는 배포 상태 이벤트를
받고 빌드는 여전히 Vercel Git Integration이 수행한다. Repository dispatch는 끈 상태로 둘 수 있다. 추가 Secret이나
CLI는 필요하지 않으며 게시 작업만 `contents: write`를 받는다.

워크플로는 GitHub에 저장된 Vercel 봇의 배포와 성공 상태, 팀·프로젝트 대시보드 URL, 배포 SHA가 `main`에
속하는지 검증한다. 대시보드 경로와 생성된 배포 호스트는 설정한 팀·프로젝트 이름과 정확히 일치해야 한다. 공개
Production 도메인도 배포 URL로 허용한다.

배포 서비스 식별자는 `.github/scripts/release.config.json` 한 곳에서만 관리하며, 자동 실행과 수동 복구가 같은
값을 쓴다. 검증 코드에는 값을 문자열로 넣지 않는다. 설정 파일은 검증 스크립트와 같은 `main` 커밋에서 읽으므로
이전 실행을 재실행해도 스크립트와 설정이 어긋나지 않는다.

| 설정             | 용도                                               |
| ---------------- | -------------------------------------------------- |
| `VERCEL_TEAM`    | 대시보드 경로와 생성된 배포 호스트의 팀 이름       |
| `VERCEL_PROJECT` | 대시보드 경로와 생성된 배포 호스트의 프로젝트 이름 |
| `PRODUCTION_URL` | 공개 Production 주소(릴리즈 노트와 배포 URL 허용)  |

값이 없거나 비어 있거나 형식이 맞지 않으면 기본값으로 대체하지 않고, 배포 기록을 조회하거나 태그·릴리즈를 쓰기
전에 오류로 중단한다. 팀 URL·프로젝트 이름·Production 도메인을 바꿀 때는 이 파일을 갱신한다.

배포된 커밋이 아니라 보호된 기본 브랜치 `main`에서 자동화 코드를 읽고 검증 작업이 확인한 정확한
자동화 커밋으로 게시한다.

성공한 Production의 **실제 배포 커밋**에 `rel-YYYYMMDDHHmmss` 태그와 GitHub Release를 만든다. 태그에는 확인한
배포 성공 시각을 **Asia/Seoul**로 적용하고 릴리즈 노트에는 변경 내역·커밋·Production URL·배포 링크를 포함한다.
Preview나 실패한 배포는 발행하지 않는다. 같은 커밋의 반복 이벤트·재배포는 남아 있는 릴리즈와 태그를 재사용하고,
발행 실패 후 재시도는 기존 태그를 재사용한다. 기존 태그는 옮기지 않으며 다른 커밋과 시간이 충돌하면 비어 있는 다음
초를 찾는다. 릴리즈와 태그가 이미 정리된 커밋을 새로 배포하면 그 배포 성공 시각으로 새 태그와 릴리즈를 만든다.

게시와 정리는 저장소 단위 `queue: max`(대기 최대 100개), `cancel-in-progress: false`로 직렬화한다. 지연 이벤트와
수동 dry run이 대기 중인 게시를 대체하지 않는다. 순서는 작업이 대기하기 시작한 시점 기준이므로 태그 시각도 비교해,
이전 배포 이벤트가 새 릴리즈를 대체하거나 이미 정리된 릴리즈를 다시 만들지 않도록 한다. 더 최신 릴리즈가 있는
지연 이벤트는 릴리즈와 태그를 새로 만들지 않으며, 자신의 이전 릴리즈가 남아 있으면 그 릴리즈와 태그만 정리한다.

자동 발행한 Production 릴리즈 중 최신 하나만 보존한다. `rel-` 타임스탬프 태그와 본문 자동화 표시를 함께 확인하며,
이전 Git Stream 이름으로 자동 발행된 릴리즈도 관리 대상으로 본다. 태그는 릴리즈를 따른다. 오래된 게시 릴리즈를
삭제하면 자동화가 직접 만든 태그도 삭제하며, 수동 릴리즈·초안·프리릴리즈와 그 태그, 릴리즈 없이 남아 있는 태그,
커밋·배포 기록은 삭제하지 않는다.

- 자동화가 태그를 직접 만든 실행만 릴리즈 본문에 `commit-trail-release-tag:<커밋>` 표시를 남긴다. 이미 있던 태그를
  재사용한 릴리즈에는 남기지 않는다. 정리할 때는 이 표시가 있고, 현재 태그가 표시된 커밋을 직접 가리키는 경우에만
  태그를 삭제한다. 표시가 없거나 태그가 다른 대상으로 바뀌었으면 릴리즈만 삭제하고 태그는 보존한다. 표시를
  도입하기 전에 발행한 릴리즈의 태그도 같은 이유로 보존한다.
- 태그 확인은 릴리즈 삭제 전에 하고, 릴리즈를 먼저 삭제한 후 태그를 삭제한다. 게시된 릴리즈가 태그 없이 남는 상태를
  만들지 않기 위해서다. 다른 요청이 이미 삭제한 릴리즈의 태그는 건드리지 않고, 이미 없는 태그는 정리된 것으로 본다.
  그 밖의 태그 삭제 실패는 태그 이름과 함께 오류로 보고하며, 이때 릴리즈는 이미 삭제되어 자동화가 그 태그를 다시
  찾지 못하므로 해당 태그는 직접 확인한다.
- 릴리즈 없이 남아 있는 과거 `rel-` 태그는 자동으로 삭제하지 않고 보존한다.

- 게시 또는 재사용에 성공하면 이전 목록·이번 실행이 반환받은 릴리즈·다시 조회한 목록을 합친다. 같은 릴리즈 ID는
  새 목록이 우선하므로 초안·프리릴리즈·수동 릴리즈로 바뀐 항목을 보호한다. 새 목록이 비어 있거나 늦게 갱신돼도 이번
  실행에서 받은 릴리즈는 즉시 개별 재조회하지 않고 보존 후보에 남긴다.
- 이전 목록에만 있던 나머지 관리 대상은 삭제 전에 ID로 다시 조회한다. `404` 또는 수동·초안·프리릴리즈로의 변경은
  후보에서 제외하고, 다른 조회 오류나 ID·태그 불일치는 삭제 전에 정리를 중단한다. 이미 사라진 최신 릴리즈 때문에
  마지막으로 남은 실제 릴리즈를 삭제하지 않도록 한다.
- 새 릴리즈 발행에 실패하면 기존 릴리즈를 건드리지 않는다. 정리 실패는 오류로 보고하고, 같은 배포를 재시도하면
  새 태그나 릴리즈를 더 만들지 않고 남은 릴리즈와 태그의 정리를 이어간다. 수동 dry run에서는 릴리즈와 태그를
  삭제하지 않는다.

이벤트 누락을 확인하거나 재처리하려면 기본 브랜치 `main`에서 **프로덕션 릴리스 복구**의 **Run workflow**를
열고 GitHub deployment ID를 `deployment_id`에 입력한다. `dry_run` 기본값은 `true`이며 태그나 릴리즈를 변경하지
않는다. 검증을 마친 성공 Production 배포를 실제 발행할 때만 이를 끈다. Preview ID는 검증 단계에서 건너뛰며 과거
배포를 자동으로 소급 발행하지 않는다.

<a name="before-publishing"></a>

### 배포 검증과 보안 헤더

로컬에서는 개발 절의 테스트·빌드·`npm run preview -- --port 4173`으로 산출물을 확인한다. 실제 Production은
프로젝트의 공개 도메인을 익명 브라우저 세션이나 Vercel 인증 없는 HTTP 요청으로 열어 HTTP 200 응답과 로그인
리디렉션이 없음을 확인한다. JS·CSS와 공개 저장소 그래프가 동작하는지도 확인한다. 보호된 개별 배포 URL이나
인증한 요청의 성공만으로 공개 접근을 확인할 수는 없다.

`han41858/commit-trail`, `angular/angular` 같은 공개 저장소에서 실제 커밋, 브랜치 선택, 오래된 이력 로딩, 방향
전환, 커밋 링크와 `?repo=owner%2Frepo`의 새로고침을 확인한다. 좁은 화면에서는 탭과 고정 폭 세로 스크롤을,
넓은 화면에서는 콘텐츠에 맞추되 최대 50%인 그래프 열과 최대 50%인 메시지 표시를 확인한다. 비공개 저장소는 앱에
조회용 fine-grained PAT를 적용해 확인한 뒤 토큰을 제거하고 이력이 지워지는지 확인한다. 잘못된 저장소와 API
한도 메시지도 점검한다.

API 요청은 방문자 브라우저에서 나가므로 검증 환경의 `api.github.com` 외부 접속 정책은 Vercel 배포와 별개다.
단위 테스트와 모의 브라우저 검증은 실제 GitHub API나 비공개 저장소 접근을 확인한 것이 아니다. 실제 접근, 공개
도메인과 대시보드 설정, 분석 수집과 외부 미리보기는 배포 환경에서 확인한다.

해시가 있는 Vite 자산은 불변 캐시를 사용하고 HTML은 Vercel 기본 캐시 정책을 유지한다. 보안 헤더는 프레임 삽입과
민감한 기기 권한을 차단하고 MIME 스니핑과 리퍼러 전송을 막는다. CSP는 스크립트와 PWA 셸을 같은 출처로 제한하고
네트워크 연결은 같은 출처와 GitHub API `api.github.com`에만 허용해 토큰을 임의 외부 출처로 전송하는 경로를
제한한다. 쿼리 내비게이션에 catch-all rewrite는 필요하지 않다. Vercel 프로젝트의 커밋·PR 댓글 설정과
`vercel.json`의 `github.silent`로 Vercel GitHub 봇 댓글을 끈다.

## 자동 갱신과 메타데이터

**Options**에서 자동 갱신을 켜거나 끄고 주기를 선택한다. 커밋 상세에서 태그·GitHub Release·Actions를 확인한다. 그래프의 🚀는 연결된 Release가 있다는 뜻이며 최신 버전이나 배포 성공을 뜻하지 않는다. Release가 없고 태그가 있으면 🏷️를 표시한다.

초기 로딩과 완료 시각, 비인증 갱신 예외, 기존 브랜치 HEAD 이동 뒤 7초 재확인, 메타데이터 조회와 캐시는 [자동 갱신 및 메타데이터 명세](auto-refresh-and-metadata.md)를 따른다.

## 개발자 진단

개발 서버에서는 **Ctrl + Shift + D**로 진단 패널을 연다. 배포 빌드를 포함해
`/?repo=owner%2Frepository&debug=1`로 진입 버튼을 활성화할 수 있다. 웹과 설치형 PWA 모두 저장소 입력창에
`:debug`를 입력하고 Enter 또는 **Explore**를 누르면 URL·저장소·API 요청을 바꾸지 않고 패널을 연다. 패널을
닫아도 측정은 계속하며 **Disable debug**로 중지하고 기록을 지운다.

HTTP·캐시·한도, 초기/수동/자동 갱신, DAG 배치와 Canvas 그리기를 구분해 종류별 최근 20개 표본을 메모리에
유지한다. **Copy diagnostics**는 민감 정보를 제외한 JSON을 만든다. DevTools Console에서도 집계와 갱신 요약을
확인할 수 있으며 새 API 요청·외부 전송·영속 저장은 하지 않는다. 재실행 시 활성화 조건·측정 구간·Split view의
집계 범위와 해석 한계는 [개발자 디버그 모드 명세](developer-debug-mode.md)를 확인한다.

## 설치형 웹 앱(PWA)

지원 브라우저의 설치 메뉴나 iOS 홈 화면 추가로 설치한다. 앱은 `standalone`으로 실행하며 설치 배너를 표시하지 않는다. 오프라인에는 정적 앱 셸만 제공하며, GitHub API 응답·비공개 이력·PAT는 Service Worker Cache Storage에 저장하지 않는다.

**Update app**을 누르면 동의한 창만 현재 URL에서 다시 연다. 설치 조건, 캐시·보안 경계, 업데이트 복구와 미확인 실기기 항목은 [PWA 명세](pwa.md)를 따른다.
