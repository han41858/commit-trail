# 공통 엔진 v2 운영 설정

## 확인된 설정

- 기본 브랜치는 `main`이다. 활성 Ruleset은 GitHub Actions의 **테스트 및 빌드** 검사와 최신 기준 반영을 요구하며 squash 머지만 허용한다. 저장소에서도 squash 머지가 활성화돼 있다.
- `ai-development` Environment는 사용자 지정 브랜치 정책으로 `main` 브랜치만 허용한다.
- 개발 승인과 보류에 쓰는 저장소 라벨은 `ai:develop`, `ai:develop:claude`, `ai:sequential`, `preview`, `ai:manual-merge`, `ai:stop`이다. 라벨 정의와 개별 이슈에 대한 승인 부여는 별개다.

## 전환 전에 확인할 설정

| 위치                                 | 확인할 항목                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------- |
| `ai-development` Environment Secrets | `AI_STATE_KEY`, `AI_PUBLISH_TOKEN`, `AI_MERGE_TOKEN`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` |
| Actions Variables                    | `AI_CODEX_MODEL`, `AI_CLAUDE_MODEL`                                                         |
| Actions 정책                         | 선택한 전체 SHA의 공통 Action 실행 허용                                                     |

현재 통합 자격 증명으로 Secret 및 Variable 목록 API가 HTTP 403을 반환한다. 관리자는 값의 노출 없이 설정 유무와 Scope를 확인한다. 상태 서명 키는 저장소별로 생성해 보존한다. 게시 토큰과 머지 토큰은 별도 자격 증명으로 발급하고 대상 저장소로 한정한다. 필수 검사 또는 보호 규칙 우회 권한을 부여하지 않는다.
