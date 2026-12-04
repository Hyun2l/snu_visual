# hyun — 리드·통합

> 에이전트에게: 먼저 `/AGENTS.md` 를 읽어라. 사용자는 팀 리드다. 다른 팀원 작업을 막는 일(실데이터)을 가장 먼저 한다.

## 담당
실데이터 수집·검증·배포, PR 리뷰·머지, Supabase(채팅 DB) 관리. 폴더: `pipeline/`, `data/out/`, `supabase/`, 저장소 전체 머지.

## 할 일 (순서대로)
- [ ] `.env` 의 `SEOUL_API_KEY=` 에 서울 열린데이터광장 **일반 인증키** 넣고 저장 → `python3 pipeline/check_sources.py` 가 "개인 키"로 6개 OK
- [ ] 수집: `collect_stations.py` → `collect_ridership.py` → `collect_timetable.py` → `build_nbus.py` → `validate_out.py`
- [ ] 경고 정리: 못 맞춘 역 이름 → `pipeline/name_fix.json`, 지선 경고 → 지도에서 확인 (Min 과 나눠서)
- [ ] `data/out/` 커밋 → 배포 사이트에서 "예시 데이터" 표시가 사라졌는지 확인 → 단톡방에 "실데이터 올라감" 공지
- [ ] Supabase: Authentication → Rate Limits → anonymous sign-ins 200 (강의실 와이파이 대비)
- [ ] 매일 PR 리뷰: Files changed 확인 → 담당자에게 "이 부분 설명해 줘" 한 번 → 머지 → 이름 브랜치들을 main 으로 맞춰 주기
- [ ] 발표 전날: Supabase 프로젝트 살아 있는지, 테스트 한마디 정리, `JOIN_CODE=… node supabase/tests/chat_rules_test.mjs web/config.js` 14개 통과

## 끝났다는 기준
`validate_out.py` 통과 + 경고 0, 배포 사이트가 실데이터로 동작, 팀원 5명이 첫 PR 을 냄.

## 한계·주의
- `in_scope()` 는 역코드 0xxx/2xxx 로 1~8호선을 거른다. 실데이터에서 빠지는 역이 없는지 역 수(약 280)로 확인.
- 지선 처리(2호선 성수·신정, 5호선 마천)는 FR_CODE 규칙으로 추정한 것이라 지도에서 눈으로 확인해야 한다.
- 키·입장 코드는 절대 커밋·단톡방 밖 공유 금지. `web/config.js` 는 공개용 키만.

## 첫 프롬프트 (복사)
```
/AGENTS.md 와 /docs/agents/hyun.md 를 읽어 줘. 실데이터 수집을 시작하려고 해.
.env 에 키를 넣었어. check_sources.py 부터 한 단계씩 같이 돌리고, 경고가 나오면 원인과 고칠 방법을 알려 줘.
```

배경 설명: [01-lead 가이드](../guide/01-lead.md), [데이터 계약](../data-contract.md), [채팅 설정](../../supabase/README.md)
