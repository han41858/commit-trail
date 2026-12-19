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
`commit-trail.view-options`는 표시 옵션을 필드별로 저장하며, 필드와 기본값은 `src/app/viewOptions.ts`가
기준이다. 이전 제품의 키는 읽거나 이전하지 않으므로 사용자가 토큰을 다시 입력하고 저장소와 옵션을 설정한다.
도메인이 달라져도 localStorage, Service Worker와 PWA 설치가 분리된다. 링크·리디렉션·분석을 통해 토큰이나
설정을 이전하지 않는다.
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
바꿀 때는 모든 참조를 같은 PR에서 함께 갱신한다. **Vercel 프리뷰 배포**와 **AI 후속 작업 대조**는
`workflow_run`에서 워크플로 이름 `CI`를 참조한다. 중단 복구와 실행 제목 판별은 현재 이름 **AI 자동 개발**과
`AI 자동 개발 · 이슈 #번호` 형식의 실행 제목만 인식한다. 앱의
Actions 조회와 실행 상태는 GitHub의 실행 ID·상태를 사용하며, 실행 이름은 GitHub가 반환한 그대로 표시한다.

### 요청형 PR 프리뷰

PR에만 `preview` 라벨을 붙이면 기존 CI 후속 실행이나 프리뷰 워크플로 수동 실행에서 현재 HEAD의 검증 결과와 링크를 제공한다.
머지 전 확인을 요구하려면 연결 Issue에 라벨을 붙인다.

화면 배치, 그래프 렌더링, PWA처럼 머지 전에 실제 브라우저에서 확인할 변경은 Issue에 `preview` 라벨을 붙인다.
AI 작업은 실행 라벨보다 먼저 붙인다. PR은 GitHub가 닫힐 이슈로 인식하는 방식으로 연결한다(예: `Closes #123`).
문서·CI·자동화 변경은 기본적으로 라벨 없이 검증한다.

같은 저장소에서 `main`을 대상으로 열려 있는 PR의 **테스트 및 빌드**가 통과하면 프리뷰 요청 여부를 확인한다.
PR이나 연결된 이슈에 유효한 `preview` 요청이 있을 때만 현재 HEAD의 **Vercel Preview** 검사를 게시한다.
GitHub에 기록된 Vercel 봇의 `Preview` 배포 SHA를 PR의 현재 HEAD와 대조하고, Vercel 봇의 최신 성공 상태 및
Commit Trail 프로젝트의 프리뷰 URL을 확인한다. GitHub Actions 기본 토큰의 배포 읽기 권한을 사용한다.
Vercel Git 연동에서 GitHub 배포 기록을 켜 둔다(`gitProviderOptions.createDeployments: enabled`).

Vercel 봇이 현재 커밋의 빌드 실패를 기록하면 PR 검사에도 실패를 표시한다. 제한 시간까지 유효한 배포 상태를
확인하지 못하면 PR 검사에서 조치가 필요하다고 표시한다. 서로 다른 HEAD의 확인 작업은 독립적으로 실행된다.

배포가 늦어 검사 시간이 끝났다면 Vercel에서 해당 커밋의 프리뷰 상태를 확인한 뒤 **Vercel 프리뷰 배포 → Run workflow**에서
`main`과 PR 번호를 선택한다. 오래된 작업 브랜치에 아직 Git 연동 배포가 없다면 배포를 허용하는 최신 `main`을
작업 브랜치에 반영하고, 새 HEAD에서 리뷰와 CI를 다시 진행한다.

PR의 **Vercel Preview** 검사에서 **Details**를 열어 확인한다. AI PR은 Issue 상태 댓글에 현재 HEAD의 링크가
게시된 뒤 쓰기 권한자가 프리뷰를 확인하고 Issue의 `preview` 라벨을 제거한다. HEAD나 배포가 바뀌면 이전 승인은
재사용할 수 없으며, `ai:manual-merge`가 남아 있으면 자동 머지가 보류된다.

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

현재 자동 개발은 공통 엔진 v2를 사용한다. 이전 실행의 입력, 상태와 복구 경로는
[전환 직전 운영 가이드](https://github.com/han41858/commit-trail/blob/1921632fdcd18a6074ee91cdc9705ad087422ed2/docs/technical-guide.md#ai-개발과-교차-리뷰)에 기록돼 있다.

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

#### 공통 엔진 v2 운영

`.github/ai-development.json`이 운영 정책이다. 개발·대조·호환성 워크플로는 공통 엔진 `9397517118c2a782c440b1800d04b3b60359573f9a2b9f4b4ec23c6b4ba069a5`에 고정하며,
`main` Ruleset의 필수 검사는 **테스트 및 빌드**다. `ai-development` Environment에 `AI_STATE_KEY`,
`AI_GITHUB_TOKEN`, 두 모델 API 키를 두고 Actions 모델 변수를 설정한다. PAT는 이 저장소의 Contents와 Pull requests
읽기·쓰기로 제한하고 보호 규칙 우회 권한을 부여하지 않는다.

- `ai:develop`은 Codex 개발·Claude 리뷰, `ai:develop:claude`는 반대 역할이다. 둘 다 있으면 Codex 개발을 우선한다.
  이전 별칭 `ai:develop:codex`를 사용한 작업은 기존 기록을 확인하고 새 승인에 `ai:develop`을 사용한다.
- `ai:stop`은 실행을 중단한다. `ai:sequential`은 GitHub 하위 이슈 순서와 개별 승인을 확인한다. 선행 작업이 대기하면
  다음 작업도 기다린다. 상위 이슈의 종료는 담당자가 판단한다.
- 공통 엔진은 `Preview` 환경과 현재 HEAD를 대조하고, Vercel 배포와 최신 상태의 작성자가 `vercel[bot]`인지 확인한다.
  허용 호스트는 `commit-trail-<빌드 ID>-han41858.vercel.app`이다. PR 라벨만으로는 결과 링크를 제공한다.
- 의존성·잠금 파일, Vite·TypeScript·Vercel 설정은 직접 작업으로 처리한다. 잠금 파일 변경 후 **AI 검증 이미지 게시**를
  `main`에서 실행하고 새 digest를 정책에 반영한다.
- 작업 브랜치는 `ai/issue-<번호>`다. 같은 저장소의 작업 브랜치에서 PR의 **CI**가 완료되면 **AI 후속 작업 대조**가
  현재 PR과 필수 검사 상태를 확인한다. 누락된 이벤트나 선행 작업 대기는 매시 17분과 47분에 다시 확인한다.
  필요하면 대조를 수동으로 실행한다.
- 중단 복구는 **AI 후속 작업 대조**의 상태를 확인한 뒤, 필요한 경우 **AI 자동 개발**에서 Issue 번호와 `resume=true`로
  재개한다. 상태가 없는 기존 승인 이슈는 현재 범위를 확인한 사용자의 새 라벨 부여가 필요하다.
  `needs_human`은 예약 대조에서 자동 재개되지 않는다. `input_limit`이면 Actions 로그의 `automation_halt`에서
  요청 본문 크기와 설정 상한(`inputBytes`, 바이트)을 확인한다.

독립 리뷰에는 현재 기준 커밋과 후보 HEAD에 대응하는 격리 검사 근거를 전달한다. 기준이나 HEAD가 바뀌면
기존 근거를 재사용하지 않는다. 아래 입력은 쓰기 권한자가 `resume=true`로 시작한 새 수동 실행에서만 유효하다.
기존 실행을 재실행하면 거부되며, `review_head`, `manual_ci_attempt`, `confirm_sequence`는 한 번에 하나만 지정한다.
추가 독립 리뷰와 CI 추가 수정은 모델 요청 한도가 남아 있을 때 각각 이슈당 한 번 허용된다.

- `development_note`는 개발 모델에 전달할 최대 2,000자의 메모다. 비밀이나 개인정보를 넣지 않는다.
- `review_head`는 실행 횟수 소진 후 독립 리뷰를 한 번 더 요청할 현재 PR의 전체 HEAD SHA다. 유효한 격리 검사 기록이 필요하다.
- `manual_ci_attempt`는 실패한 필수 CI의 실행 ID와 시도 번호를 `ID/시도`로 지정한다. 현재 HEAD의 최신 실패 실행에만 적용한다.
- `confirm_sequence`는 다음 하위 이슈의 순서를 `상위번호/하위번호,하위번호` 형식으로 재확인할 때 사용한다.

**`inputBytes` 같은 정책값을 바꾸면 정책 해시도 바뀐다.** 적용 전에 미결 작업을 마치거나 인계하고,
이전 정책에서 완료된 선행 작업을 새 실행이 인정하는지 확인한다.

갱신·복귀 시 신규 승인을 멈추고 미결 작업을 확인한 뒤 세 호출부를 함께 전환한다. 이번 갱신 직전 핀은
`f8fd6f8f45b740805cb4f23b97c63a03fb101f4db8637ecf7b477de2ef914aa5`이다. #344의 갱신까지 되돌리면 후속 대조는 예약·수동 실행으로 복원된다.
수동 재개 입력을 추가한 #342까지 되돌릴 때는 새 입력을 사용한 미결 작업을 현재 버전에서 마무리하거나
담당자가 인수한 뒤 복귀한다. 서명 상태, 키, 예약과 예산
기록은 보존한다. v2 전환 자체를 되돌릴 때는 최근 변경부터 역순으로 적용한다. 먼저 이전 엔진 스크립트를 제거한
커밋(#345)을 되돌려 스크립트를 복원하고, 이어서 이후 엔진 갱신, #342, #340의 머지 커밋을 차례로 되돌린다. 이
순서를 지켜야 이전 워크플로가 복원되는 시점에 필요한 스크립트가 함께 존재한다. 이전 엔진에 필요한 자격 증명은
#340을 되돌려 이전 워크플로를 다시 사용하기 전에 등록한다.

이전 엔진의 스크립트와 `AI_AUTOMATION_TOKEN`은 제거했다. 이전 엔진의 실행을 재실행하지 않는다.

#### AI 자동화 변경 검토

Actions Job Summary는 현재 실행의 결과와 마지막으로 기록한 단계, 관련 Issue·PR·실행 시도를 먼저 보여 준다.
Issue에는 같은 상태 댓글을 갱신하고 확인된 사유와 필요한 조치를 상단에 표시한다. 선행 작업이나 CI의 자동 재개를
기다릴 때는 수동 재개를 요구하지 않는다. Job 성공 여부와 Issue의 머지·종료 결과는 각각 확인한다.

독립 리뷰의 종합 판정과 검사 근거는 PR의 봇 댓글과 실행 요약에서 확인한다. 게시 전 격리 검사와 필수 CI를
구분하고, 머지 차단 지적만 자동 보완에 사용한다. 개발·리뷰가 사람 확인으로 전환되면 엔진이 세부 사유 코드에 대응하는 고정 문구를 표시한다.
보류 응답의 요약과 지적 원문은 공개 보고에 포함하지 않는다. 개발 요청에는 요약과 편집 항목의 제출 상한을 안내한다. 모델이 작업 중이라고 응답한 채 개발 턴을 소진하면 `budget_exhausted`로 표시한다.

[ai-native의 자동화 지침](https://github.com/han41858/ai-native/blob/2bf78947bacd001ac0d3c82b2490920f59232bcc/docs/ai-automation.md)과
[체크리스트](https://github.com/han41858/ai-native/blob/2bf78947bacd001ac0d3c82b2490920f59232bcc/docs/ai-automation-checklist.md)를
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
