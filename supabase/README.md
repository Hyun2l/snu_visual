# 채팅 설정 (Supabase)

ABS 14기 약 30명이 쓰는 익명 한마디. 무료 요금제로 충분하다.

## 방식

- **익명 로그인 + 입장 코드.** 이메일을 모으지 않는다. 저장소가 공개라 명단을 올릴 수 없기 때문.
- 입장 코드는 DB(`settings` 표)에만 있다. 코드를 넣은 사람만 `members` 에 들어가고, 멤버만 한마디를 읽고 쓴다.
- 화면에는 uid로 만든 닉네임("졸린 올빼미 #42")만 보인다. 누가 썼는지는 관리자도 uid까지만 안다.
- 서버가 막는 것: 60자 초과, 같은 사람 3초 안 재전송, 멤버 아닌 사람의 읽기·쓰기, 관리자 아닌 사람의 삭제.

## 처음 한 번 (채팅 담당)

1. [supabase.com](https://supabase.com) 에서 새 프로젝트 만들기 (지역: Northeast Asia (Seoul)).
2. **Authentication → Sign In / Providers → Anonymous sign-ins 켜기.**
3. **SQL Editor** 에 [`schema.sql`](schema.sql) 전체를 붙여 넣고 Run.
4. 같은 곳에서 입장 코드 정하기 (코드는 단톡방으로만 공유, 저장소에 적지 말 것):
   ```sql
   insert into public.settings (key, value) values ('join_code', '정한-코드')
     on conflict (key) do update set value = excluded.value;
   ```
5. **Project Settings → API** 에서 URL과 `anon` 키를 복사해 `web/config.js` 에 넣기 (`config.example.js` 복사).
   anon 키는 공개돼도 되는 키다. `service_role` 키는 절대 넣지 않는다.
6. `web/chat-test.html` 을 열어서 확인:
   ```bash
   python3 -m http.server 8000
   # 브라우저에서 http://localhost:8000/web/chat-test.html
   ```
   입장 코드 → 한마디. **다른 사람(또는 시크릿 창)과 둘이서** 서로 보이는지 확인.
7. 화면에 나온 본인 uid로 관리자 지정:
   ```sql
   update public.members set is_admin = true where uid = '본인-uid';
   ```

## 지도 화면에 붙이기 (지도 담당과 같이)

```js
import { connectChat, pacing } from "./chat.js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const chat = await connectChat({
  url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY,
  onMessage: (m, { replay }) => enqueue(m),  // 프로토타입의 enqueue 그대로
  onStatus: s => setStatusText(s),
});
// 말풍선 대기열을 꺼낼 때마다: const { show, maxOn } = pacing(queue.length);
// 대기열에서 STALE_MS(1분) 넘은 건 버린다.
```

## 🚇 실시간 열차 (Edge Function `live-trains`)

서울시 실시간 열차 위치 API 는 http 만 되고 키가 필요해서, 배포 사이트(https)가 직접 못 부른다.
그래서 Supabase Edge Function 이 키를 숨긴 채 대신 부르고, 60초 동안 결과를 재사용한다 (서울시 API 는 1분에 8번만 불림).

처음 한 번 (리드, 대시보드에서):
1. **Edge Functions → Deploy a new function → Via Editor**, 이름 `live-trains`
2. [`functions/live-trains/index.ts`](functions/live-trains/index.ts) 전체를 붙여 넣고 **Deploy**
3. 함수 설정에서 **Verify JWT (JWT 검증) 끄기** — 로그인 전 화면에서도 불러야 해서. 이 함수는 공개 열차 위치만 돌려준다
4. **Edge Functions → Secrets** 에 이름 `SEOUL_REALTIME_KEY`, 값 = 실시간 지하철 인증키 → Save (저장소·채팅에 쓰지 않기)

확인: 사이트에서 지도 오른쪽 위 **🚇 실시간 열차** → "운행 ○○ · 막차 ○ · 시각" 이 뜨면 성공. "연결 안 됨"이면 2~4번 확인.

- 범위 밖(코레일 1호선, 일산선, 과천안산선, 7호선 인천 구간) 열차는 지도에 없어서 안 그린다.
- 막차(`lstcarAt=1`)는 밤에만 나온다. 낮 발표면 "운행 중 열차"만 보이고, 막차 장면은 밤에 녹화한 시연 영상으로.

## 실명 입장 (ABS 14기 내부용)

- 입장할 때 **이름(실명) + 입장 코드**를 받는다. 말풍선에 닉네임 대신 이름이 보인다.
- 이름은 `members.name` 에 저장하고, 한마디를 쓸 때 **서버 트리거가 members 에서 복사**한다 → 화면에서 남의 이름으로 바꿔 쓸 수 없다.
- 이름이 없는 멤버(예전에 들어온 사람)는 쓰기가 막히고(`name_required`), 화면에 이름 입력칸이 뜬다.
- 이름은 멤버만 볼 수 있다 (messages 읽기 정책 그대로). 저장소에는 이름이 없다.
- **이미 만든 프로젝트는 [`update-2026-11-30.sql`](update-2026-11-30.sql) 을 SQL Editor 에서 한 번 실행.** (📍 칸 + 이름 칸 + 함수 변경이 다 들어 있다)

## 📍 현장 인증 배지

- 한마디 칸의 "📍 역 근처면 현장 인증"을 켜면, 보낼 때 브라우저가 위치를 한 번 확인해서 고른 역 300m 안이면 말풍선에 📍 가 붙는다 (`web/geo.js`).
- **좌표는 서버로 보내지 않는다.** 거리 계산은 브라우저 안에서만 하고, DB에는 `verified`(true/false)만 저장한다.
- 위치는 속일 수 있어서 **막는 용도가 아니라 배지**로만 쓴다. 권한을 거절해도 그냥 보낼 수 있다.
- 위치 권한은 https(배포 주소)나 localhost 에서만 동작한다.
- 기존 프로젝트는 SQL Editor 에서 한 줄 실행: `alter table public.messages add column if not exists verified boolean not null default false;`
  (안 돌려도 채팅은 되고, 배지만 안 붙는다)

## 꼭 알아 둘 것

- **실제로 돌려 본 결과 (2026-11-30)**: 권한 규칙 10개 전부 통과 (틀린 코드 거부, 비멤버 읽기·쓰기 차단, 3초·60자 제한, 일반 멤버 삭제 불가), 실시간 수신 확인, 30명 동시 전송은 40초 안에 지도에서 다 지나감.
- **키는 `Publishable key`(`sb_publishable_…`) 또는 legacy `anon` 키만.** `sb_secret_…`/`service_role` 은 모든 규칙을 무시하는 키라 `chat.js` 가 연결을 거부한다.
- **익명 로그인 횟수 제한**: Supabase 기본값은 IP 하나당 시간당 약 30번이다. 강의실처럼 **30명이 같은 와이파이(같은 IP)** 로 처음 접속하면 일부가 막힌다 (테스트에서 30명 중 5명 401). 발표 전에 **Authentication → Rate Limits → anonymous sign-ins** 값을 넉넉히(예: 200) 올려 둔다. 한 번 들어온 사람은 브라우저에 로그인이 남아서 다시 세지 않는다.
- 서버 규칙 자동 테스트 (14개): `JOIN_CODE=입장코드 node supabase/tests/chat_rules_test.mjs web/config.js` — 2026-11-30 실제 프로젝트에서 모두 통과 (이름 위조 불가, 이름 없으면 쓰기 차단, 📍 저장 포함)
- 테스트 한마디 지우기 (SQL Editor): `delete from public.messages where text like '%테스트%';`

- **무료 프로젝트는 일주일 동안 안 쓰면 멈춘다.** 발표 전날 대시보드에서 살아 있는지 확인하고, 멈췄으면 Restore.
- 입장 코드가 새면 4번 SQL로 바꾸면 된다. 이미 들어온 사람은 그대로 남는다. 다 내보내려면 `delete from public.members where not is_admin;`.
- 익명 로그인은 브라우저마다 따로라서, 다른 기기에서 열면 입장 코드를 다시 넣어야 한다.
- `schema.sql` 은 실제 프로젝트에서 돌려서 확인했다 (표 권한 grant 포함판). 에러가 나면 메시지 그대로 리드에게 공유.
