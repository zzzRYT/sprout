## 변경 내용

<!-- 무엇을 왜 바꿨는지 -->

## As-is / To-be (시뮬레이터)

<!--
화면이나 동작이 바뀌는 PR은 `npm run evidence -- --publish`로 base와 이 브랜치를 시뮬레이터에서 찍어
"시뮬레이터 As-is / To-be" 코멘트를 게시한다(다시 실행하면 같은 코멘트가 갱신된다). 바뀐 화면이 아직
scripts/pr-evidence/scenarios.json에 없으면 시나리오를 먼저 추가한다. 사용법: docs/pr-evidence.md
-->

- [ ] As-is / To-be 코멘트 게시 (또는 화면 변화 없음: 이유를 적는다)

## 확인

- [ ] 결정·정책이 새로 생기거나 바뀌었으면 `docs/decisions/`(README · log · versions)를 갱신 (없으면 해당 없음)
- [ ] `npm run typecheck && npm run lint && npm run check:no-photo-deletion && npm test`
