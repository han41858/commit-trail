# 공통 엔진 전환과 Vercel 프리뷰

Vercel Git Integration이 만드는 GitHub Deployment의 환경은 `Preview`다. 현재 PR HEAD와 SHA가 같고 최신 상태가 성공이어야 한다. Commit Trail은 Deployment와 상태의 Vercel 봇 ID를 확인하고 `commit-trail-<빌드 ID>-han41858.vercel.app` 형식으로 호스트를 제한한다. 실제 성공 배포 `8554208514`에서도 이 형식을 확인했다.

기존 CI 성공 후 또는 수동 프리뷰 검증에서, PR의 `preview` 라벨로도 프리뷰 검사와 링크를 제공한다. 기존 엔진의 머지 대기는 연결 Issue의 `preview`와 전체 `preview_approved_head`를 기준으로 한다. 공통 엔진 v2에서는 Issue의 프리뷰 라벨 제거가 승인 이벤트이며, 현재 HEAD의 배포와 링크를 기록한 뒤 쓰기 권한자가 해제해야 한다. 새 HEAD나 새 배포에서는 이전 승인을 재사용할 수 없다. `ai:manual-merge`가 활성 상태이면 프리뷰 확인 후에도 자동 머지하지 않는다.

공통 엔진 v2의 `preview.host`는 고정 호스트와 하위 도메인만 비교한다. 현재 프로젝트의 Vercel 호스트는 서로 다른 `vercel.app` 형제 호스트이므로, 한 배포의 호스트를 고정하면 다음 배포가 차단되고 `vercel.app` 전체를 허용하면 검증 범위가 넓어진다. 프로젝트 범위의 동적 호스트 및 신뢰된 배포 작성자를 검증할 수 있는 엔진 설정이 전환의 선행 조건이다.
